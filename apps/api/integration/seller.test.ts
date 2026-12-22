import "reflect-metadata";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { SellerController } from "../src/modules/sellers/seller.controller";
import { SellerService } from "../src/modules/sellers/seller.service";
import { ErpHistoryClient } from "../src/integrations/erp-history/erp-history.client";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
import { SellerEntity } from '../src/database/entities/seller.entity';

describe("Identidad del cliente asociada al seller", () => {
  let db: Database, app: INestApplication, base: string, ops: any, seller: any;
  const calls: { nit: string; itemId: number }[] = [];
  const input = { registrationId: randomUUID(), name: "Mayorista de prueba", customerNit: "FICTICIO-001" };
  const post = (session: any, body: unknown, csrf = true) => ({
    method: "POST", headers: { Cookie: `eka_session=${session.token}`, Origin: "http://127.0.0.1:4210", "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": session.csrfToken } : {}) }, body: JSON.stringify(body),
  });
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    assert.equal(url.pathname, "/eka_integrator_test");
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString(); process.env.LOCAL_DEMO_MODE = "true"; process.env.NODE_ENV = "test";
    db = new Database(); await migrate(db);
    await db.pool.query("TRUNCATE auth_users,auth_login_limits,sellers,delivery_orders RESTART IDENTITY CASCADE");
    await seedSellers(db);
    const module = await Test.createTestingModule({ controllers: [SellerController], providers: [
      { provide: Database, useValue: db }, AuthService, SellerService,
      { provide: ErpHistoryClient, useValue: { topVariants: async (nit: string, itemId: number) => {
        calls.push({ nit, itemId }); return { variants: [{ itemId, extension1Code: "01", extension2Code: "02" }], coverage: "partial", limitReached: false, scope: { company: "1", operationCenter: "001", months: 6, top: 20 } };
      } } },
    ] }).compile();
    const auth = module.get(AuthService);
    const password = "Seller-test-solo-ficticio";
    await auth.createLocalAccount({ email: "ops@example.test", displayName: "Operación prueba", role: "operations", password });
    await auth.createLocalAccount({ email: "seller@example.test", displayName: "Seller prueba", role: "seller", sellerId: "seller-demo", password });
    ops = await auth.login("ops@example.test", password, "127.0.0.1", null);
    seller = await auth.login("seller@example.test", password, "127.0.0.1", null);
    app = module.createNestApplication(); app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, validationError: { target: false, value: false } }));
    app.useGlobalFilters(new SafeErrorFilter()); await app.listen(0, "127.0.0.1"); base = `${await app.getUrl()}/api/operations/sellers`;
  });
  after(async () => { await app?.close(); });
  it("exige operación, sesión y CSRF, y valida NIT obligatorio sin filtrar datos", async () => {
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(base, { headers: { Cookie: `eka_session=${seller.token}` } })).status, 403);
    assert.equal((await fetch(base, post(seller, input))).status, 403);
    assert.equal((await fetch(base, post(ops, input, false))).status, 403);
    for (const body of [{ registrationId: randomUUID(), name: "Sin NIT" }, { ...input, customerNit: "con espacios" }, { ...input, active: true }])
      assert.equal((await fetch(base, post(ops, body))).status, 400);
  });
  it("persiste NIT al crear, deduplica concurrencia y audita sin copiar NIT", async () => {
    const responses = await Promise.all([fetch(base, post(ops, input)), fetch(base, post(ops, input))]);
    assert.ok(responses.every(response => response.status === 201));
    const results = await Promise.all(responses.map(response => response.json()));
    assert.equal(results.filter(row => row.replayed).length, 1);
    const row = (await db.pool.query("SELECT siesa_customer_nit FROM sellers WHERE id=$1", [input.registrationId])).rows[0];
    assert.equal(row.siesa_customer_nit, input.customerNit);
    const audit = (await db.pool.query("SELECT * FROM seller_audit WHERE seller_id=$1", [input.registrationId])).rows;
    assert.equal(audit.length, 1); assert.equal(JSON.stringify(audit).includes(input.customerNit), false);
    assert.equal((await fetch(base, post(ops, { ...input, registrationId: randomUUID() }))).status, 409);
    assert.equal((await fetch(base, post(ops, { ...input, name: "Otro nombre" }))).status, 409);
    assert.equal((await db.pool.query("SELECT count(*) FROM seller_purchase_references WHERE seller_id=$1", [input.registrationId])).rows[0].count, "0");
  });
  it("lista identidad enmascarada sin exponer NIT completo ni a sellers", async () => {
    const response = await fetch(base, { headers: { Cookie: `eka_session=${ops.token}` } });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const rows = await response.json();
    assert.equal(JSON.stringify(rows).includes(input.customerNit), false);
    assert.equal(rows.find((row: any) => row.id === input.registrationId).hasCustomerIdentity, true);
    assert.equal(rows.find((row: any) => row.id === "seller-demo").hasCustomerIdentity, false);
  });
  it("asocia sellers existentes, impide reemplazo silencioso y registra un solo evento", async () => {
    const path = `${base}/seller-demo/customer`, body = { customerNit: "FICTICIO-002" };
    const results = await Promise.all([fetch(path, post(ops, body)), fetch(path, post(ops, body))]);
    assert.ok(results.every(response => response.status === 200));
    assert.equal((await fetch(path, post(ops, { customerNit: "FICTICIO-003" }))).status, 409);
    assert.equal((await fetch(`${base}/seller-b/customer`, post(ops, body))).status, 409);
    assert.equal((await db.pool.query("SELECT count(*) FROM seller_audit WHERE seller_id='seller-demo'")).rows[0].count, "1");
  });
  it("consulta por NIT de base de datos e itemId del pedido; no acepta suplantarlo ni cambia candidaturas", async () => {
    const path = `${base}/${input.registrationId}/history-check`;
    const response = await fetch(path, post(ops, { itemId: 123 }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.at(-1), { nit: input.customerNit, itemId: 123 });
    const body = await response.json(); assert.equal(body.coverage, "partial");
    assert.equal(JSON.stringify(body).includes(input.customerNit), false);
    assert.equal((await fetch(path, post(ops, { itemId: 123, customerNit: "OTRO" }))).status, 400);
    assert.equal((await fetch(path, post(seller, { itemId: 123 }))).status, 403);
    assert.equal((await fetch(`${base}/seller-b/history-check`, post(ops, { itemId: 123 }))).status, 409);
    assert.equal((await fetch(`${base}/no-existe/history-check`, post(ops, { itemId: 123 }))).status, 404);
    assert.equal((await fetch(path, post(ops, { itemId: 0 }))).status, 400);
  });
  it('ORM comparte inicialización, oculta identidad y conserva bigint sin perder precisión', async () => {
    const [first,second]=await Promise.all([db.orm(),db.orm()]);
    assert.equal(first,second);
    const row=await first.getRepository(SellerEntity).findOneByOrFail({id:input.registrationId});
    assert.equal(row.customerNit,undefined);
    assert.equal(typeof row.rotationPosition,'string');
    assert.equal(typeof row.lastOfferTurn,'string');
    assert.equal(first.options.synchronize,false);
  });
  it('si falla auditoría, revierte también la creación del seller en la transacción ORM', async () => {
    const registrationId=randomUUID();
    await assert.rejects(()=>app.get(SellerService).create({...ops.user,id:randomUUID()},{registrationId,name:'Ficticio rollback',customerNit:'FICTICIO-ROLLBACK'}));
    assert.equal((await db.pool.query('SELECT count(*) FROM sellers WHERE id=$1',[registrationId])).rows[0].count,'0');
  });
});
