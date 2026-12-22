import "reflect-metadata";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { ReceiptsService, ReceiptPreview } from "../src/modules/purchase-receipts/receipts.service";
import { ConektaReceiptsClient } from "../src/integrations/conekta/conekta-receipts.client";

describe("Entrada O.C. persistente e idempotente", () => {
  let db: Database, service: ReceiptsService, ops: any, seller: any, jobId: string;
  let calls = 0, fail = false;
  const date = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replaceAll("-", "");
  const input = (sequence: string): ReceiptPreview => ({ purchaseJobId: jobId, confirmedPurchaseAndPricing: true,
    config: { purchaseDocument: "001-OCN-" + sequence, reference: "DEMO" + sequence, documentType: "CRN", date: date() },
    lines: [{ itemId: "38321", extension1: "055", extension2: "00006", unit: "UND", warehouse: "104", ordered: 12, received: 0, deliveryDate: date() }],
  });
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    assert.equal(url.pathname, "/eka_integrator_test"); assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString(); db = new Database(); await migrate(db);
    await db.pool.query("TRUNCATE auth_users,sellers,delivery_orders RESTART IDENTITY CASCADE"); await seedSellers(db);
    const auth = new AuthService(db), password = "Prueba-Entradas-2026!";
    await auth.createLocalAccount({ email: "entradas@example.test", displayName: "Operación ficticia", password, role: "operations" });
    await auth.createLocalAccount({ email: "seller-entrada@example.test", displayName: "Seller ficticio", password, role: "seller", sellerId: "seller-demo" });
    ops = (await auth.login("entradas@example.test", password, "127.0.0.1", null)).user;
    seller = (await auth.login("seller-entrada@example.test", password, "127.0.0.1", null)).user;
    const order = (await db.pool.query("INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,status,assigned_seller_id,search_expires_at) VALUES('test','entrada','entrada','Prueba',31632,'fake','assigned','seller-demo',clock_timestamp()+interval '2 hours') RETURNING id")).rows[0];
    const source = { saleAttemptId: "demo", config: { supplierCode: "PROV-DEMO", supplierBranch: "100", buyerCode: "COMPRADOR-DEMO", operationCenter: "001", documentType: "OCN", warehouse: "104" },
      lines: [{ itemId: "38321", extension1: "055", extension2: "00006", barcode: "DEMO", unit: "UND", quantity: 12, unitPrice: "2636.0000" }] };
    jobId = (await db.pool.query("INSERT INTO seller_purchase_jobs(order_id,trigger,discount_bps,source,state) VALUES($1,'manual_qa',3000,$2,'submitted') RETURNING id", [order.id, JSON.stringify(source)])).rows[0].id;
    const mock = { configuration: () => ({}), send: async () => { calls++; if (fail) throw new Error("timeout"); return { accepted: true, httpStatus: 200, body: { codigo: 0 } }; } };
    service = new ReceiptsService(db, mock as unknown as ConektaReceiptsClient);
  });
  after(async () => { await db?.close(); });
  it("exige verificación y permisos, reserva una sola entrada y emite una sola vez ante concurrencia", async () => {
    const data = input("111");
    await assert.rejects(() => service.preview(seller, data));
    await assert.rejects(() => service.preview(ops, { ...data, confirmedPurchaseAndPricing: false }));
    const [first, second] = await Promise.all([service.preview(ops, data), service.preview(ops, data)]);
    assert.equal(first.id, second.id);
    await assert.rejects(() => service.preview(ops, { ...data, config: { ...data.config, reference: "OTRA" } }));
    await Promise.all([service.execute(ops, first.id, data.config.reference), service.execute(ops, first.id, data.config.reference)]);
    assert.equal(calls, 1); assert.equal((await service.detail(ops, first.id)).state, "submitted");
    await assert.rejects(() => service.verify(ops, first.id, "001-OTR-22"));
    await service.verify(ops, first.id, "001-CRN-22");
    await service.execute(ops, first.id, data.config.reference); assert.equal(calls, 1);
    await assert.rejects(() => service.verify(ops, first.id, "001-CRN-23"));
  });
  it("conserva incertidumbre tras timeout y no permite reenvío ni capturas vencidas", async () => {
    fail = true; const data = input("112"), row = await service.preview(ops, data);
    await service.execute(ops, row.id, data.config.reference); assert.equal(calls, 2);
    assert.equal((await service.execute(ops, row.id, data.config.reference)).state, "uncertain"); assert.equal(calls, 2);
    const stale = await service.preview(ops, input("113"));
    await db.pool.query("UPDATE seller_purchase_receipts SET created_at=clock_timestamp()-interval '11 minutes' WHERE id=$1", [stale.id]);
    await assert.rejects(() => service.execute(ops, stale.id, stale.reference)); assert.equal(calls, 2);
  });
});
