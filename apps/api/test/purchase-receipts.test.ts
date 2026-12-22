import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildReceiptPayload, ReceiptConfig, VerifiedReceiptLine } from "../src/modules/purchase-receipts/receipt.policy";
import { PurchaseSource } from "../src/modules/purchases/purchase.policy";
import { ConektaReceiptsClient, QA_RECEIPT_URL } from "../src/integrations/conekta/conekta-receipts.client";

const source: PurchaseSource = {
  saleAttemptId: "demo",
  config: { supplierCode: "PROV-DEMO", supplierBranch: "100", buyerCode: "COMPRADOR-DEMO", operationCenter: "001",
    documentType: "OCN", warehouse: "104", businessUnit: "01", reason: "01", paymentTerms: "01C", reference: "DEMO" },
  lines: [{ itemId: "38321", extension1: "055", extension2: "00006", barcode: "DEMO", unit: "UND", quantity: 12, unitPrice: "2636.0000" }],
};
const config: ReceiptConfig = { purchaseDocument: "001-OCN-123", documentType: "CRN", date: "20261113", reference: "EN-DEMO" };
const lines: VerifiedReceiptLine[] = [{ itemId: "38321", extension1: "055", extension2: "00006", unit: "UND", warehouse: "104", ordered: 12, received: 0, deliveryDate: "20261113" }];

describe("Entrada desde O.C. por Conecta", () => {
  it("conserva variantes, vínculo O.C., cantidades y hereda valores sin duplicar descuentos", () => {
    const payload = buildReceiptPayload(source, config, lines, 3000);
    assert.deepEqual(Object.keys(payload), ["Inicial", "Documentos", "Movimientos", "Final"]);
    assert.equal(payload.Documentos[0].f420_consec_docto, "123");
    assert.equal(payload.Documentos[0].f451_tasa_dscto_global1, "030.0000");
    assert.equal(payload.Movimientos[0].f470_cant_base, "000000000000012.0000");
    assert.equal(payload.Movimientos[0].f470_id_ext2_detalle, "00006");
    assert.equal(payload.Movimientos[0].f470_id_bodega, "104");
    assert.equal(payload.Movimientos[0].f470_rowid, "0000000");
    assert.equal("f470_precio_uni" in payload.Movimientos[0], false);
  });
  it("bloquea cantidades ya recibidas, MT, otras bodegas, variantes ajenas y fechas inexistentes", () => {
    for (const change of [{ received: 1 }, { ordered: 13 }, { ordered: 1.5 }, { warehouse: "001" }, { unit: "MT" }, { extension2: "6" }, { deliveryDate: "20260230" }])
      assert.throws(() => buildReceiptPayload(source, config, [{ ...lines[0], ...change }], 3000));
    assert.throws(() => buildReceiptPayload(source, { ...config, purchaseDocument: "002-OCN-123" }, lines, 3000));
    assert.throws(() => buildReceiptPayload(source, { ...config, date: "20260230" }, lines, 3000));
    assert.throws(() => buildReceiptPayload(source, { ...config, documentType: "C.*" }, lines, 3000));
    assert.throws(() => buildReceiptPayload(source, config, [], 3000));
  });
  it("envía JSON al endpoint QA exacto con credenciales redactadas y no acepta HTTP 200 sin código cero", async () => {
    const keys = ["CONEKTA_RECEIPT_URL", "CONEKTA_CLIENT_ID", "CONEKTA_CONNI_KEY", "CONEKTA_CONNI_TOKEN"];
    const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    Object.assign(process.env, { CONEKTA_RECEIPT_URL: QA_RECEIPT_URL, CONEKTA_CLIENT_ID: "cliente-demo", CONEKTA_CONNI_KEY: "llave-demo", CONEKTA_CONNI_TOKEN: "token-demo" });
    try {
      const client = new ConektaReceiptsClient(async (url, options) => {
        assert.equal(url, QA_RECEIPT_URL); assert.equal(options?.redirect, "error");
        assert.deepEqual(JSON.parse(String(options?.body)), buildReceiptPayload(source, config, lines, 3000));
        return new Response(JSON.stringify({ codigo: 0, message: "token-demo" }));
      });
      const result = await client.send(buildReceiptPayload(source, config, lines, 3000));
      assert.equal(result.accepted, true); assert.ok(!JSON.stringify(result).includes("token-demo"));
      const ambiguous = new ConektaReceiptsClient(async () => new Response("{}"));
      assert.equal((await ambiguous.send({})).accepted, false);
      process.env.CONEKTA_RECEIPT_URL = QA_RECEIPT_URL.replace("apiqa", "api");
      assert.throws(() => client.configuration());
    } finally { for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } }
  });
});
