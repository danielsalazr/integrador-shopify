import "reflect-metadata";
import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { AuthService } from "../src/modules/auth/auth.service";
import { ConektaOrdersClient, QA_ORDER_URL } from "../src/integrations/conekta/conekta-orders.client";
import { SiesaOrdersService } from "../src/modules/siesa-orders/siesa-orders.service";

describe("Envíos Siesa persistentes sin reintentos ambiguos", () => {
  let db: Database, service: SiesaOrdersService, user: any, calls = 0;
  let behavior = "accepted";
  const previousWarehouse = process.env.SIESA_ORDER_WAREHOUSE;
  const payload = (reference: string) => {
    const data = JSON.parse(readFileSync("test/fixtures/siesa-order.json", "utf8"));
    data.Pedidos[0].f430_referencia = reference;
    return data;
  };
  before(async () => {
    process.env.SIESA_ORDER_WAREHOUSE = "104";
    const url = new URL(process.env.TEST_DATABASE_URL!);
    assert.equal(url.pathname, "/eka_integrator_test");
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString();
    db = new Database(); await migrate(db);
    await db.pool.query("TRUNCATE auth_users RESTART IDENTITY CASCADE");
    const auth = new AuthService(db);
    await auth.createLocalAccount({ email: "siesa-qa@example.test", displayName: "Operación ficticia", role: "operations", password: "Ficticia-Conecta-2026" });
    const session = await auth.login("siesa-qa@example.test", "Ficticia-Conecta-2026", "127.0.0.1", null);
    user = session.user;
    const client = {
      endpoint: () => QA_ORDER_URL,
      configuration: () => ({ endpoint: QA_ORDER_URL }),
      send: async (data: any) => {
        assert.ok(data["Movto Pedidos comercial"].every((line: any) => line.f431_id_bodega === "104"));
        calls++;
        if (behavior === "timeout") throw new Error("timeout");
        await new Promise(resolve => setTimeout(resolve, 20));
        return { accepted: behavior === "accepted", httpStatus: 200, body: { codigo: behavior === "accepted" ? 0 : 1 } };
      },
    };
    service = new SiesaOrdersService(db, client as unknown as ConektaOrdersClient);
  });
  after(async () => {
    if (previousWarehouse === undefined) delete process.env.SIESA_ORDER_WAREHOUSE;
    else process.env.SIESA_ORDER_WAREHOUSE = previousWarehouse;
    await db?.close();
  });
  it("prepara sin enviar y ejecuta una sola vez incluso en paralelo", async () => {
    const plan = await service.preview(user, "sample-1", payload("QA-FICTICIO-1"));
    assert.equal(calls, 0);
    const results = await Promise.all([service.execute(user, plan.id, plan.reference), service.execute(user, plan.id, plan.reference)]);
    assert.equal(calls, 1);
    assert.ok(results.every(row => ["sending", "accepted"].includes(row.state)));
    assert.equal((await service.detail(user, plan.id)).state, "accepted");
    assert.equal((await service.preview(user, "sample-1", payload("QA-FICTICIO-1"))).id, plan.id);
    await assert.rejects(() => service.preview(user, "otra-clave", payload("QA-FICTICIO-1")));
    const changed = payload("QA-FICTICIO-1"); changed["Movto Pedidos comercial"][0].f431_cant_pedida_base = "501.0000";
    await assert.rejects(() => service.preview(user, "sample-1", changed));
    await service.execute(user, plan.id, plan.reference);
    assert.equal(calls, 1);
  });
  it("conserva el resultado ambiguo y bloquea la repetición", async () => {
    behavior = "timeout";
    const plan = await service.preview(user, "sample-2", payload("QA-FICTICIO-2"));
    assert.equal((await service.execute(user, plan.id, plan.reference)).state, "uncertain");
    const count = calls;
    await service.execute(user, plan.id, plan.reference);
    assert.equal(calls, count);
  });
  it("conserva errores de Conecta para revisión y exige operación y referencia correcta", async () => {
    behavior = "rejected";
    const plan = await service.preview(user, "sample-3", payload("QA-FICTICIO-3"));
    await assert.rejects(() => service.execute(user, plan.id, "OTRA-REFERENCIA"));
    await assert.rejects(() => service.detail({ ...user, role: "seller" }, plan.id));
    assert.equal((await service.execute(user, plan.id, plan.reference)).state, "requires_review");
    const count = calls;
    await service.execute(user, plan.id, plan.reference);
    assert.equal(calls, count);
  });
  it("persiste y ejecuta completo un pedido de dos líneas sin descuentos", async () => {
    behavior = "accepted";
    const data = payload("QA-FICTICIO-4");
    data["Movto Pedidos comercial"].push({ ...data["Movto Pedidos comercial"][0], f431_nro_registro: "1", f431_cant_pedida_base: "24.0000" });
    data.Impuestos.push({ ...data.Impuestos[0], F431_NRO_REGISTRO: "1" });
    delete data.Descuentos;
    const plan = await service.preview(user, "sample-4", data);
    assert.ok(plan.payload["Movto Pedidos comercial"].every((line: any) => line.f431_id_bodega === "104"));
    assert.equal(data["Movto Pedidos comercial"][0].f431_id_bodega, "001");
    assert.equal(plan.payload["Movto Pedidos comercial"].length, 2);
    assert.equal(Object.hasOwn(plan.payload, "Descuentos"), false);
    assert.equal((await service.execute(user, plan.id, plan.reference)).state, "accepted");
    const previous = calls;
    await service.execute(user, plan.id, plan.reference);
    assert.equal(calls, previous);
  });
  it("bloquea vistas previas de otra bodega sin modificarlas ni enviarlas", async () => {
    process.env.SIESA_ORDER_WAREHOUSE = "001";
    const plan = await service.preview(user, "sample-old", payload("QA-FICTICIO-OLD"));
    process.env.SIESA_ORDER_WAREHOUSE = "104";
    const previous = calls;
    await assert.rejects(() => service.execute(user, plan.id, plan.reference));
    assert.equal(calls, previous);
    assert.equal((await service.detail(user, plan.id)).payload["Movto Pedidos comercial"][0].f431_id_bodega, "001");
    process.env.SIESA_ORDER_WAREHOUSE = "INVALIDA";
    await assert.rejects(() => service.preview(user, "sample-invalid", payload("QA-INVALIDA")));
    process.env.SIESA_ORDER_WAREHOUSE = "104";
  });
});
