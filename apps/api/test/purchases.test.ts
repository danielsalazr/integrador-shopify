import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPurchasePlan, discountBasisPoints, PurchaseSource } from "../src/modules/purchases/purchase.policy";
import { ErpPurchasesClient, QA_SOAP_URL } from "../src/integrations/erp-purchases/erp-purchases.client";

export const purchaseFixture = (): PurchaseSource => ({
  saleAttemptId: "00000000-0000-4000-8000-000000000001",
  config: { supplierCode: "PROV-DEMO", supplierBranch: "100", buyerCode: "COMPRADOR-DEMO", requesterCode: "COMPRADOR-DEMO",
    operationCenter: "001", documentType: "OCN", warehouse: "001", businessUnit: "01", reason: "01", paymentTerms: "", reference: "DEMO1002", headerVersion: 10 },
  lines: [
    { itemId: "38321", extension1: "055", extension2: "00006", barcode: "DEMO-A", unit: "UND", quantity: 12, unitPrice: "2636.0000" },
    { itemId: "38321", extension1: "045", extension2: "00002", barcode: "DEMO-B", unit: "UND", quantity: 24, unitPrice: "2463.0000" },
  ],
});
describe("Conector de compras a sellers", () => {
  it("construye una O.C. 404 con descuento global sin duplicarlo por línea", () => {
    const plan = buildPurchasePlan(purchaseFixture(), 3000, "20261112");
    assert.deepEqual(plan.connectorLines.map(line => line.length), [18, 782, 3152, 3152, 18]);
    assert.equal(plan.connectorLines[1].slice(7, 15), "04200010");
    assert.equal(plan.connectorLines[1].slice(45, 51), "402404");
    assert.equal(plan.connectorLines[1].slice(96, 109), "00000001.0000");
    assert.equal(plan.connectorLines[2].slice(7, 15), "04210010");
    assert.equal(plan.connectorLines[2].slice(32, 42), "0000000001");
    assert.equal(plan.connectorLines[3].slice(32, 42), "0000000002");
    assert.equal(plan.connectorLines[2].slice(2606, 2626).trim(), "00006");
    assert.ok(plan.connectorLines[1].includes("030.0000"));
    assert.equal(plan.connectorLines.filter(line => line.slice(7, 11) === "0422").length, 0);
    assert.equal(plan.summary.gross, "90744.0000");
    assert.equal(plan.summary.discount, "27223.2000");
    assert.equal(plan.summary.beforeTax, "63520.8000");
    for (const [index, line] of plan.connectorLines.entries()) assert.equal(Number(line.slice(0, 7)), index + 1);
    const v9 = purchaseFixture(); v9.config.headerVersion = 9;
    const compatible = buildPurchasePlan(v9, 3000, "20261112");
    assert.equal(compatible.connectorLines[1].length, 789);
    assert.equal(compatible.connectorLines[1].slice(7, 15), "04200009");
    assert.equal(compatible.connectorLines[2].slice(7, 15), "04210010");
    const v7 = purchaseFixture(); delete v7.config.headerVersion;
    const ordinary = buildPurchasePlan(v7, 3000, "20261112");
    assert.equal(ordinary.connectorLines[1].length, 777);
    assert.equal(ordinary.connectorLines[1].slice(7, 15), "04200007");
    v7.config.documentDate = "20261021";
    v7.config.warehouse = "104";
    const october = buildPurchasePlan(v7, 3000, "20261112");
    assert.equal(october.connectorLines[1].slice(34, 42), "20261021");
    assert.equal(october.connectorLines[2].slice(167, 175), "20261021");
    assert.equal(october.connectorLines[2].slice(97, 102).trim(), "104");
    v7.config.documentDate = "20260230";
    assert.throws(() => buildPurchasePlan(v7, 3000, "20261112"));
  });
  it("parametriza el porcentaje sin redondear silenciosamente ni recortar campos", () => {
    assert.equal(discountBasisPoints("30"), 3000);
    assert.equal(discountBasisPoints("12.34"), 1234);
    for (const value of ["-1", "100.01", "1.234", "NaN"]) assert.throws(() => discountBasisPoints(value));
    assert.equal(buildPurchasePlan(purchaseFixture(), 0, "20261112").connectorLines.length, 5);
    const long = purchaseFixture(); long.config.supplierCode = "x".repeat(16);
    assert.throws(() => buildPurchasePlan(long, 3000, "20261112"));
    const decimal = purchaseFixture(); decimal.lines[0].unitPrice = "1.23456";
    assert.throws(() => buildPurchasePlan(decimal, 3000, "20261112"));
  });
  it("limita el XML a QA, escapa valores y redacta secretos en respuestas", async () => {
    const keys = ["SIESA_QA_SOAP_URL", "SIESA_QA_XML_USER", "SIESA_QA_XML_PASSWORD", "SIESA_QA_PURCHASE_ENDPOINT"];
    const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    Object.assign(process.env, { SIESA_QA_SOAP_URL: QA_SOAP_URL, SIESA_QA_XML_USER: "demo", SIESA_QA_XML_PASSWORD: "clave-ficticia", SIESA_QA_PURCHASE_ENDPOINT: "http://127.0.0.1:9002/v1/suggested/order" });
    try {
      const client = new ErpPurchasesClient(async (url, input) => {
        assert.equal(url, "http://127.0.0.1:9002/v1/suggested/order");
        const xml = String(input?.body);
        assert.ok(xml.includes("<NombreConexion>UnoEE_EkaCorporacion_Pruebas2</NombreConexion>"));
        assert.ok(xml.includes("<Linea>A&amp;B&lt;C</Linea>"));
        return new Response(JSON.stringify({ responseMessage: "clave-ficticia" }), { status: 201 });
      });
      assert.ok(!JSON.stringify(await client.send(["A&B<C"])).includes("clave-ficticia"));
      process.env.SIESA_QA_SOAP_URL = QA_SOAP_URL.replace(":8043", ":8042");
      assert.equal(client.configured(), false);
    } finally {
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    }
  });
});
