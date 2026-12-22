import "reflect-metadata";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import sharp from "sharp";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { AuthService } from "../src/modules/auth/auth.service";
import { ShipmentService } from "../src/modules/shipments/shipment.service";
import { ShipmentController } from "../src/modules/shipments/shipment.controller";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
describe("Despachos persistentes y acceso a evidencias", () => {
  let db: Database,
    dispatch: DispatchService,
    auth: AuthService,
    shipments: ShipmentService,
    app: INestApplication,
    origin: string,
    orderId: string;
  let a: any, b: any, ops: any, image: Buffer, initial: any;
  let count = 0;
  const post = (session: any, body: unknown) => ({
    method: "POST",
    headers: {
      Cookie: `eka_session=${session.token}`,
      Origin: "http://127.0.0.1:4210",
      "X-CSRF-Token": session.csrfToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    assert.equal(url.pathname, "/eka_integrator_test");
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString();
    process.env.LOCAL_DEMO_MODE = "true";
    process.env.NODE_ENV = "test";
    db = new Database();
    await migrate(db);
    await db.pool.query(
      "TRUNCATE auth_users,auth_login_limits,sellers,delivery_orders RESTART IDENTITY CASCADE",
    );
    await seedSellers(db);
    const module = await Test.createTestingModule({
      controllers: [ShipmentController],
      providers: [
        { provide: Database, useValue: db },
        DispatchService,
        ShipmentService,
        AuthService,
      ],
    }).compile();
    dispatch = module.get(DispatchService);
    auth = module.get(AuthService);
    shipments = module.get(ShipmentService);
    const password = "Despachos-ficticios-solo-tests";
    for (const account of [
      {
        email: "a@example.test",
        displayName: "Seller A prueba",
        role: "seller" as const,
        sellerId: "seller-demo",
      },
      {
        email: "b@example.test",
        displayName: "Seller B prueba",
        role: "seller" as const,
        sellerId: "seller-b",
      },
      {
        email: "ops@example.test",
        displayName: "Operación prueba",
        role: "operations" as const,
      },
    ])
      await auth.createLocalAccount({ ...account, password });
    a = await auth.login("a@example.test", password, "127.0.0.1", null);
    b = await auth.login("b@example.test", password, "127.0.0.1", null);
    ops = await auth.login("ops@example.test", password, "127.0.0.1", null);
    app = module.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        validationError: { target: false, value: false },
      }),
    );
    app.useGlobalFilters(new SafeErrorFilter());
    await app.listen(0, "127.0.0.1");
    origin = await app.getUrl();
    image = await sharp({
      create: { width: 20, height: 10, channels: 3, background: "#004a8e" },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Artist: "Prueba ficticia" } } })
      .toBuffer();
  });
  beforeEach(async () => {
    process.env.SHIPMENT_REQUIRE_EVIDENCE = "true";
    await db.pool.query("TRUNCATE delivery_orders CASCADE");
    await db.pool.query("UPDATE sellers SET last_offer_turn=0");
    const created = await dispatch.createDemoOrder({
      externalId: `shipment-${++count}`,
      number: `DEMO-SHIP-${count}`,
      city: "Ciudad ficticia",
      totalCop: 100,
      lines: [
        { sku: "DEMO-001", name: "Referencia A ficticia", quantity: 2 },
        { sku: "DEMO-002", name: "Referencia B ficticia", quantity: 3 },
      ],
    });
    orderId = created.orderId;
    const offer = (
      await db.pool.query(
        "SELECT * FROM delivery_offers WHERE order_id=$1 AND status='offered'",
        [orderId],
      )
    ).rows[0];
    assert.equal(offer.seller_id, "seller-demo");
    await dispatch.acceptOffer(offer.id, "seller-demo", a.user.id);
    const detail = await shipments.detail(orderId, a.user);
    initial = {
      version: 0,
      carrier: "Transportista ficticio",
      trackingNumber: "GUIA-FICTICIA",
      notes: "Prueba sin datos reales",
      lines: detail.lines.map((line) => ({
        lineId: line.id,
        quantity: line.quantity,
      })),
    };
  });
  after(async () => {
    delete process.env.SHIPMENT_REQUIRE_EVIDENCE;
    await app?.close();
  });
  const endpoint = () => `${origin}/api/orders/${orderId}/shipment`;
  async function upload(
    session = a,
    version = 1,
    buffer = image,
    mime = "image/jpeg",
  ) {
    const body = new FormData();
    body.append("version", String(version));
    body.append(
      "photo",
      new Blob([new Uint8Array(buffer)], { type: mime }),
      "../../untrusted.jpg",
    );
    return fetch(`${endpoint()}/photo`, {
      method: "POST",
      headers: {
        Cookie: `eka_session=${session.token}`,
        Origin: "http://127.0.0.1:4210",
        "X-CSRF-Token": session.csrfToken,
      },
      body,
    });
  }
  it("guarda borrador incompleto sin marcar despacho e impide duplicar el mismo guardado", async () => {
    const draft = {
      ...initial,
      carrier: "",
      trackingNumber: "",
      lines: initial.lines.map((line: any) => ({ ...line, quantity: 0 })),
    };
    const first = await fetch(`${endpoint()}/draft`, post(a, draft));
    assert.equal(first.status, 200);
    const replay = await fetch(`${endpoint()}/draft`, post(a, draft));
    assert.equal((await replay.json()).replayed, true);
    assert.equal(
      (
        await db.pool.query("SELECT status FROM delivery_orders WHERE id=$1", [
          orderId,
        ])
      ).rows[0].status,
      "assigned",
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM dispatch_audit WHERE event='shipment_draft_saved'",
        )
      ).rows[0].count,
      "1",
    );
  });
  it("dos ediciones diferentes con la misma versión no se sobrescriben", async () => {
    await shipments.save(orderId, a.user, initial);
    const responses = await Promise.all([
      fetch(
        `${endpoint()}/draft`,
        post(a, { ...initial, version: 1, notes: "Cambio A" }),
      ),
      fetch(
        `${endpoint()}/draft`,
        post(a, { ...initial, version: 1, notes: "Cambio B" }),
      ),
    ]);
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 409],
    );
    assert.equal((await shipments.detail(orderId, a.user)).shipment.version, 2);
  });
  it("normaliza fotografía privada, permite lectura a operación y deduplica carga", async () => {
    await shipments.save(orderId, a.user, initial);
    assert.equal((await upload()).status, 200);
    assert.equal((await (await upload()).json()).replayed, true);
    const response = await fetch(`${endpoint()}/photo`, {
      headers: { Cookie: `eka_session=${ops.token}` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    const metadata = await sharp(
      Buffer.from(await response.arrayBuffer()),
    ).metadata();
    assert.equal(metadata.exif, undefined);
    const recreated = new ShipmentService(db);
    assert.equal(
      (await recreated.detail(orderId, a.user)).shipment.hasPhoto,
      true,
    );
  });
  it("rechaza acceso de otro seller y edición de operación", async () => {
    await shipments.save(orderId, a.user, initial);
    await upload();
    for (const path of ["", "/photo"])
      assert.equal(
        (
          await fetch(endpoint() + path, {
            headers: { Cookie: `eka_session=${b.token}` },
          })
        ).status,
        404,
      );
    assert.equal(
      (await fetch(`${endpoint()}/draft`, post(b, initial))).status,
      404,
    );
    assert.equal((await upload(b)).status, 404);
    assert.equal(
      (await fetch(`${endpoint()}/draft`, post(ops, initial))).status,
      403,
    );
    assert.equal(
      (
        await fetch(endpoint(), {
          headers: { Cookie: `eka_session=${ops.token}` },
        })
      ).status,
      200,
    );
  });
  it("exige evidencia en modo estricto y no confirma cantidades parciales", async () => {
    await shipments.save(orderId, a.user, {
      ...initial,
      lines: initial.lines.map((line: any) => ({ ...line, quantity: 0 })),
    });
    assert.equal(
      (await fetch(`${endpoint()}/confirm`, post(a, { version: 1 }))).status,
      400,
    );
    await upload();
    assert.equal(
      (await fetch(`${endpoint()}/confirm`, post(a, { version: 2 }))).status,
      400,
    );
    assert.equal(
      (
        await db.pool.query("SELECT status FROM delivery_orders WHERE id=$1", [
          orderId,
        ])
      ).rows[0].status,
      "assigned",
    );
  });
  it("confirmaciones concurrentes producen un despacho y un evento; las cantidades quedan fijas", async () => {
    await shipments.save(orderId, a.user, initial);
    await upload();
    const results = await Promise.all([
      fetch(`${endpoint()}/confirm`, post(a, { version: 2 })),
      fetch(`${endpoint()}/confirm`, post(a, { version: 2 })),
    ]);
    assert.ok(results.every((response) => response.status === 200));
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM dispatch_audit WHERE event='shipment_confirmed'",
        )
      ).rows[0].count,
      "1",
    );
    assert.equal(
      (
        await db.pool.query("SELECT status FROM delivery_orders WHERE id=$1", [
          orderId,
        ])
      ).rows[0].status,
      "dispatched",
    );
    assert.equal(
      (await fetch(`${endpoint()}/draft`, post(a, { ...initial, version: 3, lines: initial.lines.map((line: any) => ({ ...line, quantity: 0 })) })))
        .status,
      400,
    );
    assert.equal((await upload(a, 3)).status, 200);
    const snapshot = await dispatch.snapshot("seller-demo");
    assert.equal((snapshot.orders[0] as any).tracking, "GUIA-FICTICIA");
    assert.equal((snapshot.orders[0] as any).status, "dispatched");
  });
  it("una foto dañada o un ID de línea ajeno no alteran el registro", async () => {
    await shipments.save(orderId, a.user, initial);
    assert.equal((await upload(a, 1, Buffer.from("not a photo"))).status, 400);
    const wrong = {
      ...initial,
      version: 1,
      lines: initial.lines.map((line: any, index: number) =>
        index ? line : { ...line, lineId: "99999999" },
      ),
    };
    assert.equal(
      (await fetch(`${endpoint()}/draft`, post(a, wrong))).status,
      400,
    );
    assert.equal((await shipments.detail(orderId, a.user)).shipment.version, 1);
  });
  it("puede dejar evidencias pendientes cuando la configuración lo permite", async () => {
    delete process.env.SHIPMENT_REQUIRE_EVIDENCE;
    await shipments.save(orderId, a.user, {
      ...initial,
      carrier: "",
      trackingNumber: "",
    });
    assert.equal(
      (await fetch(`${endpoint()}/confirm`, post(a, { version: 1 }))).status,
      200,
    );
    const detail = await shipments.detail(orderId, ops.user);
    assert.equal(detail.shipment.status, "confirmed");
    assert.equal(detail.shipment.hasPhoto, false);
    assert.equal(detail.requirements.photo, false);
    assert.equal(detail.canEdit, false);
    assert.equal((await shipments.detail(orderId, a.user)).canEdit, true);
    const confirmedAt = detail.shipment.confirmedAt;
    assert.equal((await fetch(`${endpoint()}/draft`, post(b, { ...initial, version: 2 }))).status, 404);
    assert.equal((await fetch(`${endpoint()}/draft`, post(ops, { ...initial, version: 2 }))).status, 403);
    const updates = await Promise.all([
      fetch(`${endpoint()}/draft`, post(a, { ...initial, version: 2 })),
      fetch(`${endpoint()}/draft`, post(a, { ...initial, version: 2, trackingNumber: 'OTRA-GUIA-FICTICIA' })),
    ]);
    assert.deepEqual(updates.map(response => response.status).sort(), [200, 409]);
    assert.equal((await upload(a, 2)).status, 409);
    assert.equal((await upload(a, 3)).status, 200);
    const completed = await shipments.detail(orderId, ops.user);
    assert.equal(completed.shipment.hasPhoto, true);
    assert.ok(completed.shipment.trackingNumber);
    assert.equal(completed.shipment.confirmedAt, confirmedAt);
    assert.equal(completed.order.status, 'dispatched');
    assert.equal((await fetch(`${endpoint()}/confirm`, post(a, { version: 1 }))).status, 200);
    const audit = (await db.pool.query("SELECT event,details FROM dispatch_audit WHERE order_id=$1", [orderId])).rows;
    assert.equal(audit.filter(row => row.event === 'shipment_confirmed').length, 1);
    assert.deepEqual(audit.find(row => row.event === 'shipment_confirmed').details.missingEvidence, ['carrier', 'trackingNumber', 'photo']);
    assert.equal(audit.filter(row => row.event === 'shipment_evidence_updated').length, 1);
  });
});
