import "reflect-metadata";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthController } from "../src/modules/auth/auth.controller";
import { AuthService } from "../src/modules/auth/auth.service";
import { DispatchController } from "../src/modules/dispatch/dispatch.controller";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
import { scryptSync } from "node:crypto";

describe("Autenticación local y permisos con PostgreSQL", () => {
  let db: Database, auth: AuthService, app: INestApplication, origin: string;
  const password = "Clave-ficticia-solo-para-tests";
  const browserOrigin = "http://127.0.0.1:4210";
  const post = (body: unknown, extra: Record<string, string> = {}) => ({
    method: "POST",
    headers: {
      Origin: browserOrigin,
      "Content-Type": "application/json",
      ...extra,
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
      "TRUNCATE auth_users,auth_sessions,auth_login_limits,sellers,delivery_orders RESTART IDENTITY CASCADE",
    );
    await seedSellers(db);
    const module = await Test.createTestingModule({
      controllers: [AuthController, DispatchController],
      providers: [
        { provide: Database, useValue: db },
        AuthService,
        DispatchService,
      ],
    }).compile();
    auth = module.get(AuthService);
    for (const account of [
      {
        email: "ops@example.test",
        displayName: "Operación prueba",
        role: "operations" as const,
      },
      {
        email: "a@example.test",
        displayName: "Seller prueba A",
        role: "seller" as const,
        sellerId: "seller-demo",
      },
      {
        email: "b@example.test",
        displayName: "Seller prueba B",
        role: "seller" as const,
        sellerId: "seller-b",
      },
    ])
      await auth.createLocalAccount({ ...account, password });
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
  });
  beforeEach(async () => {
    await db.pool.query(
      "TRUNCATE auth_sessions,auth_login_limits,delivery_orders CASCADE",
    );
    await db.pool.query("UPDATE auth_users SET enabled=true");
    await db.pool.query("UPDATE auth_seller_memberships SET active=true");
    await db.pool.query("UPDATE sellers SET active=true,last_offer_turn=0");
  });
  after(async () => {
    await app?.close();
  });
  async function login(email = "a@example.test", previousCookie?: string) {
    const response = await fetch(
      `${origin}/api/auth/login`,
      post(
        { email, password },
        previousCookie ? { Cookie: previousCookie } : {},
      ),
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    const setCookie = response.headers.get("set-cookie")!;
    return { ...data, cookie: setCookie.split(";")[0], setCookie };
  }
  const sessionHeaders = (session: { cookie: string; csrfToken: string }) => ({
    Cookie: session.cookie,
    "X-CSRF-Token": session.csrfToken,
  });
  it('rechaza altas con contraseña corta o truncable por BCrypt',async()=>{
    const account={email:'invalid@example.test',displayName:'Cuenta ficticia',role:'operations' as const};
    await assert.rejects(()=>auth.createLocalAccount({...account,password:'corta'}));
    await assert.rejects(()=>auth.createLocalAccount({...account,password:'á'.repeat(37)}));
  });
  it("emite cookie HttpOnly y guarda solo hash del identificador de sesión", async () => {
    const session = await login();
    assert.ok(
      /HttpOnly/i.test(session.setCookie) &&
        /SameSite=Lax/i.test(session.setCookie) &&
        /Path=\/api/i.test(session.setCookie),
    );
    const record = (await db.pool.query("SELECT token_hash FROM auth_sessions"))
      .rows[0];
    assert.ok(
      record.token_hash.length === 64 &&
        !session.cookie.includes(record.token_hash),
    );
    assert.equal(session.token, undefined);
    assert.equal(session.user.password, undefined);
    const response = await fetch(`${origin}/api/auth/session`, {
      headers: { Cookie: session.cookie },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).user.sellerId, "seller-demo");
  });
  it("devuelve el mismo error para cuenta desconocida o contraseña incorrecta", async () => {
    const unknown = await fetch(
      `${origin}/api/auth/login`,
      post({ email: "missing@example.test", password }),
    );
    const wrong = await fetch(
      `${origin}/api/auth/login`,
      post({ email: "a@example.test", password: "incorrecta" }),
    );
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(await unknown.json(), await wrong.json());
  });
  it("actualiza el formato local transitorio a BCrypt sin cambiar la contraseña", async () => {
    const salt = "0".repeat(32);
    const derived = scryptSync(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString("hex");
    await db.pool.query(
      "UPDATE auth_credentials SET password_hash=$1 WHERE user_id=(SELECT id FROM auth_users WHERE email='a@example.test')",
      [`scrypt$32768$8$3$${salt}$${derived}`],
    );
    await login();
    const stored = (
      await db.pool.query(
        "SELECT password_hash FROM auth_credentials WHERE user_id=(SELECT id FROM auth_users WHERE email='a@example.test')",
      )
    ).rows[0].password_hash;
    assert.ok(stored.startsWith("$2b$12$"));
  });
  it("bloquea el acceso deshabilitado y membresías inactivas aun con sesión emitida", async () => {
    const session = await login();
    await db.pool.query(
      "UPDATE auth_users SET enabled=false WHERE email='a@example.test'",
    );
    assert.equal(
      (
        await fetch(`${origin}/api/seller/orders`, {
          headers: { Cookie: session.cookie },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(
          `${origin}/api/auth/login`,
          post({ email: "a@example.test", password }),
        )
      ).status,
      401,
    );
    await db.pool.query(
      "UPDATE auth_users SET enabled=true WHERE email='a@example.test'",
    );
    await db.pool.query(
      "UPDATE auth_seller_memberships SET active=false WHERE seller_id='seller-demo'",
    );
    assert.equal(
      (
        await fetch(`${origin}/api/seller/orders`, {
          headers: { Cookie: session.cookie },
        })
      ).status,
      401,
    );
  });
  it("no permite elevar permisos por body ni por X-Demo-Actor", async () => {
    const invalid = await fetch(
      `${origin}/api/auth/login`,
      post({ email: "a@example.test", password, role: "operations" }),
    );
    assert.equal(invalid.status, 400);
    const session = await login();
    assert.equal(
      (
        await fetch(`${origin}/api/operations/orders`, {
          headers: { Cookie: session.cookie, "X-Demo-Actor": "operations" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${origin}/api/seller/orders`, {
          headers: { "X-Demo-Actor": "seller-demo" },
        })
      ).status,
      401,
    );
  });
  it("aísla ofertas y aceptación entre sellers y registra el usuario real de la sesión", async () => {
    const a = await login(),
      b = await login("b@example.test"),
      ops = await login("ops@example.test");
    const created = await fetch(
      `${origin}/api/demo/orders`,
      post(
        {
          externalId: "auth-order",
          number: "DEMO-AUTH",
          city: "Ciudad ficticia",
          totalCop: 1,
          lines: [
            { sku: "DEMO-001", name: "Referencia ficticia", quantity: 1 },
          ],
        },
        sessionHeaders(ops),
      ),
    );
    assert.equal(created.status, 201);
    const { orderId } = await created.json();
    const offer = (
      await db.pool.query(
        "SELECT id FROM delivery_offers WHERE order_id=$1 AND status='offered'",
        [orderId],
      )
    ).rows[0];
    const listB = await fetch(`${origin}/api/seller/orders`, {
      headers: { Cookie: b.cookie },
    });
    assert.equal((await listB.json()).orders.length, 0);
    assert.equal(
      (
        await fetch(
          `${origin}/api/seller/offers/${offer.id}/accept`,
          post({}, sessionHeaders(b)),
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(
          `${origin}/api/seller/offers/${offer.id}/accept`,
          post({}, sessionHeaders(a)),
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT actor FROM dispatch_audit WHERE event='offer_accepted'",
        )
      ).rows[0].actor,
      a.user.id,
    );
  });
  it("rechaza CSRF ausente o ajeno y revoca la sesión al salir", async () => {
    const a = await login(),
      b = await login("b@example.test");
    assert.equal(
      (await fetch(`${origin}/api/auth/logout`, post({}, { Cookie: a.cookie })))
        .status,
      403,
    );
    assert.equal(
      (
        await fetch(
          `${origin}/api/auth/logout`,
          post({}, { Cookie: a.cookie, "X-CSRF-Token": b.csrfToken }),
        )
      ).status,
      403,
    );
    assert.equal(
      (await fetch(`${origin}/api/auth/logout`, post({}, sessionHeaders(a))))
        .status,
      204,
    );
    assert.equal(
      (
        await fetch(`${origin}/api/auth/session`, {
          headers: { Cookie: a.cookie },
        })
      ).status,
      401,
    );
  });
  it("rota la sesión en un nuevo login e impide reutilizar la anterior", async () => {
    const first = await login();
    const second = await login("a@example.test", first.cookie);
    assert.ok(first.cookie !== second.cookie);
    assert.equal(
      (
        await fetch(`${origin}/api/auth/session`, {
          headers: { Cookie: first.cookie },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(`${origin}/api/auth/session`, {
          headers: { Cookie: second.cookie },
        })
      ).status,
      200,
    );
  });
  it("rechaza sesiones vencidas y conserva las vigentes en otra instancia del servicio", async () => {
    const session = await login();
    const token = session.cookie.split("=")[1];
    assert.equal(
      (await new AuthService(db).authenticate(token)).id,
      session.user.id,
    );
    await db.pool.query(
      "UPDATE auth_sessions SET created_at=clock_timestamp()-interval '9 hours',expires_at=clock_timestamp()-interval '1 second'",
    );
    assert.equal(
      (
        await fetch(`${origin}/api/auth/session`, {
          headers: { Cookie: session.cookie },
        })
      ).status,
      401,
    );
  });
  it("limita intentos persistentes y no expone un registro público", async () => {
    for (let i = 0; i < 10; i++)
      assert.equal(
        (
          await fetch(
            `${origin}/api/auth/login`,
            post({ email: "missing@example.test", password }),
          )
        ).status,
        401,
      );
    assert.equal(
      (
        await fetch(
          `${origin}/api/auth/login`,
          post({ email: "missing@example.test", password }),
        )
      ).status,
      429,
    );
    assert.equal(
      (
        await fetch(
          `${origin}/api/auth/register`,
          post({ email: "new@example.test", password }),
        )
      ).status,
      404,
    );
  });
});
