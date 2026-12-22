import "reflect-metadata";
import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { ShipmentService } from "../src/modules/shipments/shipment.service";
import { PurchasesService } from "../src/modules/purchases/purchases.service";
import { ErpPurchasesClient } from "../src/integrations/erp-purchases/erp-purchases.client";
import { QA_CUSTOM_ORDER_URL } from "../src/integrations/conekta/conekta-orders.client";
import { PurchaseConfig } from "../src/modules/purchases/purchase.policy";

describe("Compra a seller desde confirmación del despacho", () => {
  let db: Database, service: PurchasesService, shipment: ShipmentService, ops: any, seller: any;
  let calls = 0, fail = false;
  const config = (reference: string): PurchaseConfig => ({
    supplierCode: "PROV-DEMO", supplierBranch: "100", buyerCode: "COMPRADOR-DEMO", requesterCode: "COMPRADOR-DEMO", operationCenter: "001",
    documentType: "OCN", warehouse: "001", businessUnit: "01", reason: "01", paymentTerms: "", reference,
  });
  const createOrder = async (reference: string) => {
    const order = (await db.pool.query("INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,status,assigned_seller_id,search_expires_at) VALUES('test',$1,$1,'Prueba',90744,'fake','assigned','seller-demo',clock_timestamp()+interval '2 hours') RETURNING id", [reference])).rows[0];
    await db.pool.query("INSERT INTO delivery_order_lines(order_id,reference_key,name,quantity) VALUES($1,'DEMO-A','Variante A',12),($1,'DEMO-B','Variante B',24)", [order.id]);
    const payload = { "Movto Pedidos comercial": [
      { f431_id_item: "38321", f431_id_ext1_detalle: "055", f431_id_ext2_detalle: "00006", f431_codigo_barras: "DEMO-A", f431_id_unidad_medida: "UND", f431_cant_pedida_base: "12.0000", f431_precio_unitario: "2636.0000" },
      { f431_id_item: "38321", f431_id_ext1_detalle: "045", f431_id_ext2_detalle: "00002", f431_codigo_barras: "DEMO-B", f431_id_unidad_medida: "UND", f431_cant_pedida_base: "24.0000", f431_precio_unitario: "2463.0000" },
    ] };
    const sale = (await db.pool.query("INSERT INTO siesa_order_attempts(source_key,reference,target,payload_hash,payload,summary,state,created_by) VALUES($1,$1,$2,'fake',$3,'{}','accepted',$4) RETURNING id", [reference, QA_CUSTOM_ORDER_URL, JSON.stringify(payload), ops.id])).rows[0];
    await service.registerSource(ops, order.id, sale.id, config(reference));
    return order.id;
  };
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    assert.equal(url.pathname, "/eka_integrator_test");
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString();
    process.env.SHIPMENT_REQUIRE_EVIDENCE = "false";
    db = new Database(); await migrate(db);
    await db.pool.query("UPDATE seller_purchase_settings SET discount_bps=3000,enabled=false WHERE id=true");
    await db.pool.query("TRUNCATE auth_users,sellers,delivery_orders RESTART IDENTITY CASCADE");
    await seedSellers(db);
    const auth = new AuthService(db), password = "Prueba-Compras-Seller-2026";
    await auth.createLocalAccount({ email: "compras@example.test", displayName: "Operación ficticia", password, role: "operations" });
    await auth.createLocalAccount({ email: "seller-compras@example.test", displayName: "Seller ficticio", password, role: "seller", sellerId: "seller-demo" });
    ops = (await auth.login("compras@example.test", password, "127.0.0.1", null)).user;
    seller = (await auth.login("seller-compras@example.test", password, "127.0.0.1", null)).user;
    const erp = { configured: () => true, configuration: () => ({}), send: async () => {
      calls++; if (fail) throw new Error("timeout"); return { httpStatus: 201, result: { responseMessage: "<NewDataSet/>" } };
    } };
    service = new PurchasesService(db, erp as unknown as ErpPurchasesClient);
    shipment = new ShipmentService(db);
  });
  after(async () => { await db?.close(); });
  it("registra una sola compra al confirmar, conserva el descuento y no duplica al actualizar evidencias", async () => {
    const orderId = await createOrder("DEMO-AUTO-1");
    const lines = (await db.pool.query("SELECT id::text AS id,quantity FROM delivery_order_lines WHERE order_id=$1", [orderId])).rows;
    const saved = await shipment.save(orderId, seller, { version: 0, lines: lines.map(line => ({ lineId: line.id, quantity: line.quantity })) });
    const confirmed = await shipment.confirm(orderId, seller, saved.version);
    assert.equal((await shipment.confirm(orderId, seller, saved.version)).replayed, true);
    const jobs = (await db.pool.query("SELECT * FROM seller_purchase_jobs WHERE order_id=$1", [orderId])).rows;
    assert.equal(jobs.length, 1); assert.equal(jobs[0].state, "queued"); assert.equal(jobs[0].discount_bps, 3000);
    await service.configure(ops, "40", true);
    assert.equal((await service.detail(ops, jobs[0].id)).plan.summary.discountPercent, "30.0000");
    await shipment.save(orderId, seller, { version: confirmed.version, carrier: "Transportista ficticio", lines: lines.map(line => ({ lineId: line.id, quantity: line.quantity })) });
    await Promise.all([service.process(jobs[0].id), service.process(jobs[0].id)]);
    assert.equal(calls, 1); assert.equal((await service.detail(ops, jobs[0].id)).state, "submitted");
    await assert.rejects(() => service.overview(seller));
  });
  it("conserva un envío ambiguo y no vuelve a enviar tras un timeout", async () => {
    const orderId = await createOrder("DEMO-AUTO-2");
    const job = await service.preview(ops, orderId);
    fail = true;
    await service.execute(ops, job.id, "DEMO-AUTO-2");
    assert.equal((await service.detail(ops, job.id)).state, "uncertain");
    const previous = calls;
    await service.process(job.id);
    assert.equal(calls, previous);
  });
});
