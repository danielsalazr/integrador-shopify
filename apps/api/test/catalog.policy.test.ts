import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCatalogPlan, money } from "../src/modules/catalog/catalog.policy";
import { ShopifyCatalogClient } from "../src/integrations/shopify/shopify-catalog.client";
const row = (extra = {}) => ({ idItem: 1, description: "Ítem ficticio", idExt1: "01", ext2IdDetalle: "00002", ext2DescCorta: 'Azul', salesUnit: "UND", codigoBarras: "1234567890123", precio: "123.4500", ...extra });
describe("Mapeo de catálogo y cliente Shopify", () => {
  const previous = { domain: process.env.SHOPIFY_STORE_DOMAIN, token: process.env.SHOPIFY_ADMIN_ACCESS_TOKEN, version: process.env.SHOPIFY_API_VERSION };
  before(() => { process.env.SHOPIFY_STORE_DOMAIN = "catalog-test.myshopify.com"; process.env.SHOPIFY_ADMIN_ACCESS_TOKEN = "token-ficticio"; process.env.SHOPIFY_API_VERSION = "2026-07"; });
  after(() => { for (const [key, value] of Object.entries({ SHOPIFY_STORE_DOMAIN: previous.domain, SHOPIFY_ADMIN_ACCESS_TOKEN: previous.token, SHOPIFY_API_VERSION: previous.version })) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  it("conserva variantes reales, SKU estable, unidad y precio sin publicar stock", () => {
    const a = row(), b = row({ idExt1: "03", codigoBarras: "2345678901234" });
    const plan = buildCatalogPlan(1, "001", [a, b]);
    assert.equal(plan.variants.length, 2); assert.equal(plan.input.status, "DRAFT");
    assert.equal(plan.payloadHash, buildCatalogPlan(1, "001", [b, a]).payloadHash);
    assert.equal(plan.variants[0].price, "123.45"); assert.equal(plan.unitCode, "UND");
    assert.notEqual(plan.variants[0].sku, plan.variants[1].sku);
    assert.equal(JSON.stringify(plan.input).includes("inventoryQuantities"), false);
    assert.equal(plan.variants[0].extension1Code, "01");
    assert.equal(plan.variants[0].extension2Code, '00002'); assert.equal(plan.variants[0].sku,plan.variants[0].barcode);
    assert.deepEqual(plan.variants[0].optionValues[1], { optionName: 'Color', name: 'Azul (00002)' });
  });
  it('admite colores alfanuméricos de cinco caracteres y exige nombre y código de barras', () => {
    for (const extra of [{ ext2IdDetalle: '2' }, { ext2IdDetalle: '000002' }, { ext2IdDetalle: '00-02' }, { ext2DescCorta: null }, { codigoBarras: '' }, { codigoBarras: null }]) assert.throws(() => buildCatalogPlan(1,'001',[row(extra)]));
    assert.equal(buildCatalogPlan(1,'001',[row({ ext2IdDetalle: '00A19' })]).variants[0].extension2Code,'00A19');
    assert.equal(buildCatalogPlan(1,'001',[row({ codigoBarras: '0001234500012' })]).variants[0].sku,'0001234500012');
  });
  it("rechaza precio cero, redondeo no acordado y variantes ambiguas sin recortarlas", () => {
    for (const value of [0, -1, "1.234", "NaN", Infinity, "0.00"]) assert.throws(() => money(value));
    assert.equal(money("1.2300"), "1.23");
    const large = Array.from({ length: 251 }, (_, index) => row({ idExt1: String(index), codigoBarras: String(index) }));
    assert.equal(buildCatalogPlan(1, "001", large.slice(0, 250)).variants.length, 250);
    for (const rows of [[row({ precio: 0 })], [row(), row({ precio: 99 })], [row(), row({ idExt1: "03", salesUnit: "MET", codigoBarras: "other" })], [row(), row({ idExt1: "03" })], large]) assert.throws(() => buildCatalogPlan(1, "001", rows));
    assert.equal(buildCatalogPlan(1, "001", [row(), row()]).variants.length, 1);
  });
  it("soporta variante única sin extensiones y no mezcla otro ítem", () => {
    const plan = buildCatalogPlan(1, "001", [row({ idExt1: null, ext2IdDetalle: "" })]);
    assert.deepEqual(plan.variants[0].optionValues, [{ optionName: "Title", name: "Default Title" }]);
    assert.throws(() => buildCatalogPlan(2, "001", [row()]));
  });
  it("limita destino a myshopify.com, versión efectiva y errores redactados", async () => {
    const client = new ShopifyCatalogClient(async (input, init) => {
      assert.equal(String(input), "https://catalog-test.myshopify.com/admin/api/2026-07/graphql.json");
      assert.equal(init?.redirect, "error");
      return new Response(JSON.stringify({ errors: [{ message: "token-ficticio NO-PUBLICAR" }] }), { headers: { "X-Shopify-API-Version": "2026-07" } });
    });
    await assert.rejects(() => client.inspect(), error => error instanceof Error && !error.message.includes("NO-PUBLICAR"));
    process.env.SHOPIFY_STORE_DOMAIN = "localhost:3000"; assert.equal(client.configured(), false);
    process.env.SHOPIFY_STORE_DOMAIN = "catalog-test.myshopify.com";
    const fallback = new ShopifyCatalogClient(async () => new Response(JSON.stringify({ data: {} }), { headers: { "X-Shopify-API-Version": "2026-10" } }));
    await assert.rejects(() => fallback.inspect());
  });
});
