import "reflect-metadata";
import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { SimulationService } from "../src/modules/simulation/simulation.service";
import { SimulationController } from "../src/modules/simulation/simulation.controller";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
describe("Simulación aislada, histórica y sin ofertas", () => {
  let db: Database, app: INestApplication, service: SimulationService, auth: AuthService, dispatch: DispatchService;
  let base: string, ops: any, seller: any, orderId: string, historyId: string, snapshotBefore: unknown;
  const source = () => ({ truncated: false, source: { query: "purchase-history", queryHash: "a".repeat(64), capturedAt: new Date().toISOString(), company: "1", operationCenter: "001", months: 6 }, rows: [{ customerNit: "FICTICIO-SIM", itemId: 101, idExt1: "01", idExt2: "", quantityClass511: "1", quantityClass517: "0", lastDateClass511: "2026-01-01" }] });
  const post = (session: any, body: unknown) => ({ method: "POST", headers: { Cookie: `eka_session=${session.token}`, Origin: "http://127.0.0.1:4210", "X-CSRF-Token": session.csrfToken, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const state = async () => (await db.pool.query("SELECT (SELECT jsonb_agg(o ORDER BY id) FROM delivery_orders o) AS orders,(SELECT jsonb_agg(o ORDER BY id) FROM delivery_offers o) AS offers,(SELECT jsonb_agg(o ORDER BY id) FROM dispatch_tasks o) AS tasks,(SELECT jsonb_agg(o ORDER BY id) FROM sellers o) AS sellers")).rows[0];
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!); assert.equal(url.pathname, "/eka_integrator_test"); assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString(); process.env.LOCAL_DEMO_MODE = "true"; process.env.NODE_ENV = "test";
    db = new Database(); await migrate(db); await db.pool.query("TRUNCATE auth_users,auth_login_limits,sellers,delivery_orders RESTART IDENTITY CASCADE"); await seedSellers(db);
    await db.pool.query("UPDATE sellers SET siesa_customer_nit='FICTICIO-SIM' WHERE id='seller-demo'");
    const module = await Test.createTestingModule({ controllers: [SimulationController], providers: [{ provide: Database, useValue: db }, SimulationService, AuthService, DispatchService] }).compile();
    service = module.get(SimulationService); auth = module.get(AuthService); dispatch = module.get(DispatchService);
    const password = "Simulacion-ficticia-2026";
    await auth.createLocalAccount({ email: "ops@example.test", displayName: "Operación test", role: "operations", password });
    await auth.createLocalAccount({ email: "seller@example.test", displayName: "Seller test", role: "seller", sellerId: "seller-demo", password });
    ops = await auth.login("ops@example.test", password, "127.0.0.1", null); seller = await auth.login("seller@example.test", password, "127.0.0.1", null);
    orderId = (await dispatch.createDemoOrder({ externalId: "simulation-order", number: "DEMO-SIM", city: "Ciudad ficticia", totalCop: 100, lines: [{ sku: "SIM-A", name: "Referencia A", quantity: 999 }, { sku: "SIM-B", name: "Referencia B", quantity: 1 }] })).orderId;
    snapshotBefore = await state();
    app = module.createNestApplication(); app.setGlobalPrefix("api"); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, validationError: { target: false, value: false } })); app.useGlobalFilters(new SafeErrorFilter());
    await app.listen(0, "127.0.0.1"); base = `${await app.getUrl()}/api/operations/simulation`;
  });
  after(async () => { await app?.close(); });
  const mappingA = { sku: "SIM-A", itemId: 101, extension1Code: "01", extension2Code: "" };
  it("exige sesión, operación, CSRF y parámetros válidos", async () => {
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(base, { headers: { Cookie: `eka_session=${seller.token}` } })).status, 403);
    assert.equal((await fetch(`${base}/mappings`, post(seller, mappingA))).status, 403);
    const noCsrf = post(ops, mappingA); delete (noCsrf.headers as any)["X-CSRF-Token"];
    assert.equal((await fetch(`${base}/mappings`, noCsrf)).status, 403);
    assert.equal((await fetch(`${base}/evaluate`, post(ops, { orderId: "bad", sellerId: "seller-demo" }))).status, 400);
  });
  it("equivalencias idempotentes y únicas, sin sobrescribir una relación diferente", async () => {
    const responses = await Promise.all([fetch(`${base}/mappings`, post(ops, mappingA)), fetch(`${base}/mappings`, post(ops, mappingA))]);
    assert.ok(responses.every(response => response.status === 201));
    assert.equal((await fetch(`${base}/mappings`, post(ops, { ...mappingA, itemId: 999 }))).status, 409);
    assert.equal((await db.pool.query("SELECT count(*) FROM reference_mappings")).rows[0].count, "1");
  });
  it("importa atómicamente, deduplica y rechaza JSON de otro seller o truncado", async () => {
    const body = Buffer.from(JSON.stringify(source()));
    const results = await Promise.all([service.importHistory(ops.user, "seller-demo", body), service.importHistory(ops.user, "seller-demo", body)]);
    historyId = results[0].id; assert.equal(results[1].id, historyId); assert.equal(results.filter(result => result.replayed).length, 1);
    const invalid = { ...source(), truncated: true };
    await assert.rejects(() => service.importHistory(ops.user, "seller-demo", Buffer.from(JSON.stringify(invalid))));
    await db.pool.query("UPDATE sellers SET siesa_customer_nit='FICTICIO-OTRO' WHERE id='seller-b'");
    await assert.rejects(() => service.importHistory(ops.user, "seller-b", body));
    await db.pool.query("UPDATE sellers SET siesa_customer_nit=NULL WHERE id='seller-b'");
    assert.equal((await db.pool.query("SELECT count(*) FROM simulation_histories")).rows[0].count, "1");
  });
  it("reporta mapeo faltante y luego referencia histórica faltante, conservando cada evidencia", async () => {
    const incomplete = await service.simulate(ops.user, { orderId, sellerId: "seller-demo", historyId });
    assert.equal(incomplete.outcome, "incomplete"); assert.equal(incomplete.lines[1].status, "unmapped");
    await service.map(ops.user, { sku: "SIM-B", itemId: 202, extension1Code: "02", extension2Code: "" });
    const missing = await service.simulate(ops.user, { orderId, sellerId: "seller-demo", historyId });
    assert.equal(missing.outcome, "missing_references"); assert.equal(missing.lines[0].status, "matched"); assert.equal(missing.lines[1].status, "missing");
    assert.equal((await service.detail(ops.user, incomplete.id)).lines[1].status, "unmapped");
  });
  it("todas las referencias producen candidato simulado con evidencia sin NIT, y no modifican ofertas", async () => {
    const data = source(); data.rows.push({ ...data.rows[0], itemId: 202, idExt1: "02" });
    const imported = await service.importHistory(ops.user, "seller-demo", Buffer.from(JSON.stringify(data)));
    const candidate = await service.simulate(ops.user, { orderId, sellerId: "seller-demo", historyId: imported.id });
    assert.equal(candidate.outcome, "candidate"); assert.equal(candidate.assignmentChanged, false); assert.ok(candidate.history?.sourceHash);
    assert.equal(JSON.stringify(candidate).includes("FICTICIO-SIM"), false);
    assert.deepEqual(await state(), snapshotBefore);
    const detail = await fetch(`${base}/evaluations/${candidate.id}`, { headers: { Cookie: `eka_session=${ops.token}` } });
    assert.equal(detail.status, 200); assert.equal((await detail.json()).outcome, "candidate");
    const overview = await service.overview(ops.user); assert.equal(overview.evaluations.length, 3);
  });
  it("sin histórico o seller inactivo no declara candidato; histórico ajeno se rechaza", async () => {
    assert.equal((await service.simulate(ops.user, { orderId, sellerId: "seller-c" })).outcome, "incomplete");
    await assert.rejects(() => service.simulate(ops.user, { orderId, sellerId: "seller-c", historyId }));
    await db.pool.query("UPDATE sellers SET active=false WHERE id='seller-demo'");
    assert.equal((await service.simulate(ops.user, { orderId, sellerId: "seller-demo" })).outcome, "incomplete");
    await db.pool.query("UPDATE sellers SET active=true WHERE id='seller-demo'");
  });
});
