import "reflect-metadata";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { DispatchWorker } from "../src/workers/dispatch.worker";
import { Queue } from "bullmq";

describe("Persistencia y concurrencia en PostgreSQL aislado", () => {
  let db: Database;
  let dispatch: DispatchService;
  let counter = 0;
  const input = (sku = "DEMO-001") => ({
    externalId: `test-${++counter}`,
    number: `DEMO-${counter}`,
    city: "Ciudad ficticia",
    totalCop: 96000,
    lines: [{ sku, name: "Referencia ficticia", quantity: 2 }],
  });
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL ?? "");
    assert.equal(
      url.pathname,
      "/eka_integrator_test",
      "Las pruebas solo pueden usar la base local aislada del proyecto.",
    );
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString();
    db = new Database();
    dispatch = new DispatchService(db);
    await migrate(db);
  });
  beforeEach(async () => {
    await db.pool.query(
      "TRUNCATE sellers,delivery_orders,dispatch_audit,dispatch_tasks,delivery_offers,delivery_order_lines,seller_purchase_references RESTART IDENTITY CASCADE",
    );
    await db.pool.query("ALTER SEQUENCE offer_rotation RESTART WITH 1");
    await seedSellers(db);
  });
  after(async () => {
    await db?.close();
  });

  async function active(orderId: string) {
    return (
      await db.pool.query(
        "SELECT * FROM delivery_offers WHERE order_id=$1 AND status='offered'",
        [orderId],
      )
    ).rows[0];
  }
  async function expireOffer(orderId: string) {
    await db.pool.query(
      "UPDATE delivery_offers SET created_at=clock_timestamp()-interval '21 minutes',expires_at=clock_timestamp()-interval '1 second' WHERE order_id=$1 AND status='offered'",
      [orderId],
    );
    await db.pool.query(
      "UPDATE dispatch_tasks SET due_at=clock_timestamp()-interval '1 second' WHERE order_id=$1 AND completed_at IS NULL",
      [orderId],
    );
    return (
      await db.pool.query(
        "SELECT id FROM dispatch_tasks WHERE order_id=$1 AND completed_at IS NULL",
        [orderId],
      )
    ).rows[0].id as string;
  }

  it("rota entre aptos al ingresar varios pedidos concurrentes", async () => {
    await Promise.all([
      dispatch.createDemoOrder(input()),
      dispatch.createDemoOrder(input()),
      dispatch.createDemoOrder(input()),
    ]);
    const rows = (
      await db.pool.query(
        "SELECT seller_id,count(*) FROM delivery_offers GROUP BY seller_id",
      )
    ).rows;
    assert.equal(rows.length, 3);
    assert.ok(rows.every((row) => row.count === "1"));
  });
  it("la ingesta repetida conserva el pedido y rechaza otro contenido para la misma referencia", async () => {
    const dto = input();
    const [a, b] = await Promise.all([
      dispatch.createDemoOrder(dto),
      dispatch.createDemoOrder(dto),
    ]);
    assert.equal(a.orderId, b.orderId);
    assert.equal(Number(a.replayed) + Number(b.replayed), 1);
    await assert.rejects(() =>
      dispatch.createDemoOrder({ ...dto, totalCop: 1 }),
    );
    assert.equal(
      (await db.pool.query("SELECT count(*) FROM delivery_offers")).rows[0]
        .count,
      "1",
    );
  });
  it("aceptaciones simultáneas producen una asignación y una auditoría", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    const results = await Promise.all([
      dispatch.acceptOffer(offer.id, offer.seller_id),
      dispatch.acceptOffer(offer.id, offer.seller_id),
    ]);
    assert.ok(results.every((result) => result.accepted));
    assert.equal(results.filter((result) => result.replayed).length, 1);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM dispatch_audit WHERE event='offer_accepted'",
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
      "assigned",
    );
  });
  it("rechaza otro seller y no filtra su oferta en la lectura", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    assert.equal(
      (await dispatch.acceptOffer(offer.id, "seller-b")).accepted,
      false,
    );
    assert.equal((await dispatch.snapshot("seller-b")).orders.length, 0);
    assert.equal((await dispatch.snapshot(offer.seller_id)).orders.length, 1);
  });
  it("al vencer ofrece a otro candidato una sola vez pese a tareas duplicadas", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const original = await active(orderId);
    const taskId = await expireOffer(orderId);
    const restarted = new DispatchService(db);
    await Promise.all([
      restarted.processTask(taskId),
      restarted.processTask(taskId),
    ]);
    const next = await active(orderId);
    assert.notEqual(next.seller_id, original.seller_id);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM delivery_offers WHERE order_id=$1",
          [orderId],
        )
      ).rows[0].count,
      "2",
    );
    assert.equal(
      (await restarted.acceptOffer(original.id, original.seller_id)).accepted,
      false,
    );
  });
  it("resuelve carrera entre aceptación tardía y vencimiento sin asignar el pedido al anterior", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    const taskId = await expireOffer(orderId);
    const [accepted] = await Promise.all([
      dispatch.acceptOffer(offer.id, offer.seller_id),
      dispatch.processTask(taskId),
    ]);
    assert.equal(accepted.accepted, false);
    assert.notEqual((await active(orderId)).seller_id, offer.seller_id);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM delivery_offers WHERE status='offered'",
        )
      ).rows[0].count,
      "1",
    );
  });
  it("no ofrece a un seller sin todas las referencias y espera hasta el límite global", async () => {
    const { orderId } = await dispatch.createDemoOrder(input("NO-COMPRADA"));
    assert.equal(await active(orderId), undefined);
    assert.equal(
      (
        await db.pool.query("SELECT status FROM delivery_orders WHERE id=$1", [
          orderId,
        ])
      ).rows[0].status,
      "searching",
    );
  });
  it("al límite global asigna a atención propia una sola vez y bloquea aceptación", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    await db.pool.query(
      "UPDATE delivery_orders SET created_at=clock_timestamp()-interval '3 hours',search_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [orderId],
    );
    const taskId = await expireOffer(orderId);
    await Promise.all([
      dispatch.processTask(taskId),
      dispatch.processTask(taskId),
    ]);
    assert.equal(
      (
        await db.pool.query("SELECT status FROM delivery_orders WHERE id=$1", [
          orderId,
        ])
      ).rows[0].status,
      "in_house",
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*) FROM dispatch_audit WHERE event='in_house_after_search_deadline'",
        )
      ).rows[0].count,
      "1",
    );
    assert.equal(
      (await dispatch.acceptOffer(offer.id, offer.seller_id)).accepted,
      false,
    );
  });
  it("la asignación aceptada sigue disponible en una nueva instancia", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    await dispatch.acceptOffer(offer.id, offer.seller_id);
    const snapshot = await new DispatchService(db).snapshot(offer.seller_id);
    assert.equal(snapshot.orders.length, 1);
    assert.equal((snapshot.orders[0] as { status: string }).status, "accepted");
  });

  it("reconstruye desde PostgreSQL una tarea ausente de Redis y procesa el vencimiento", async () => {
    const { orderId } = await dispatch.createDemoOrder(input());
    const offer = await active(orderId);
    await expireOffer(orderId);
    const name = `eka-test-dispatch-${process.pid}`;
    process.env.DISPATCH_QUEUE_NAME = name;
    const queue = new Queue(name, {
      connection: {
        host: process.env.REDIS_HOST!,
        port: Number(process.env.REDIS_PORT),
      },
    });
    const worker = new DispatchWorker(db, new DispatchService(db));
    try {
      await queue.waitUntilReady();
      assert.equal(
        await queue
          .getJobCounts()
          .then((counts) =>
            Object.values(counts).reduce((sum, value) => sum + value, 0),
          ),
        0,
      );
      await worker.onModuleInit();
      const deadline = Date.now() + 10000;
      while (
        Date.now() < deadline &&
        (await active(orderId))?.seller_id === offer.seller_id
      )
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual((await active(orderId))?.seller_id, offer.seller_id);
      assert.equal(
        (
          await db.pool.query(
            "SELECT count(*) FROM delivery_offers WHERE order_id=$1",
            [orderId],
          )
        ).rows[0].count,
        "2",
      );
    } finally {
      await worker.onModuleDestroy();
      // Exclusivamente esta cola temporal de prueba, jamás la cola del piloto.
      assert.ok(name.startsWith("eka-test-dispatch-"));
      await queue.obliterate({ force: true });
      await queue.close();
      delete process.env.DISPATCH_QUEUE_NAME;
    }
  });
});
