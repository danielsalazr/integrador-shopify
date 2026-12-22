import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateSiesaOrder } from "../src/modules/siesa-orders/siesa-order.policy";
import { ConektaOrdersClient, QA_ORDER_URL, QA_CUSTOM_ORDER_URL } from "../src/integrations/conekta/conekta-orders.client";

const sample = () => JSON.parse(readFileSync(resolve("test/fixtures/siesa-order.json"), "utf8"));
describe("Pedidos Conecta QA", () => {
  it("valida cada movimiento y sus descuentos e impuestos sin truncar el pedido", () => {
    const data = sample();
    data["Movto Pedidos comercial"].push({ ...data["Movto Pedidos comercial"][0], f431_nro_registro: "1", f431_id_ext1_detalle: "045", f431_cant_pedida_base: "24.0000" });
    data.Descuentos.push({ ...data.Descuentos[0], f431_nro_registro: "1" });
    data.Impuestos.push({ ...data.Impuestos[0], F431_NRO_REGISTRO: "1" });
    const plan = validateSiesaOrder(data);
    assert.equal(plan.summary.quantity, 524);
    assert.equal(plan.payload["Movto Pedidos comercial"].length, 2);
    const badQuantity = structuredClone(data); badQuantity["Movto Pedidos comercial"][1].f431_cant_pedida_base = "-1";
    assert.throws(() => validateSiesaOrder(badQuantity));
    const orphan = structuredClone(data); orphan.Impuestos[1].F431_NRO_REGISTRO = "2";
    assert.throws(() => validateSiesaOrder(orphan));
    const duplicate = structuredClone(data); duplicate["Movto Pedidos comercial"][1].f431_nro_registro = "0";
    assert.throws(() => validateSiesaOrder(duplicate));
    data.Descuentos = [];
    assert.equal(validateSiesaOrder(data).payload.Descuentos.length, 0);
    delete data.Descuentos;
    assert.equal(Object.hasOwn(validateSiesaOrder(data).payload, "Descuentos"), false);
  });
  it("aplica las longitudes, formatos y dependencias del anexo 255990", () => {
    const make = () => {
      const reduced = JSON.parse(readFileSync(resolve("test/fixtures/siesa-order-create-template.json"), "utf8"));
      reduced.Pedidos[0].f430_referencia = "QA26111200";
      return { Inicial: [{ F_CIA: "001" }], ...reduced, Final: [{ F_CIA: "001" }] };
    };
    for (const [section, field, value] of [
      ["Pedidos", "f430_num_docto_referencia", "1234567890123456"],
      ["Pedidos", "f430_tasa_conv", "123456789.0000"],
      ["Pedidos", "f430_tasa_local", 1],
      ["Movto Pedidos comercial", "f431_cant_pedida_base", "1234567890123456.0000"],
      ["Movto Pedidos comercial", "f431_notas", "x".repeat(256)],
      ["Movto Pedidos comercial", "f431_ind_precio", "3"],
      ["Movto Pedidos comercial", "f431_ind_precio", "2"],
      ["Movto Pedidos comercial", "f431_ind_backorder", "0"],
      ["Descuentos", "f432_orden", "10"],
      ["Descuentos", "f432_vlr_uni", "000000000000001.0000"],
      ["Descuentos", "f432_tasa", "0.0000"],
      ["Impuestos", "F433_VLR_UNI", "000000000000001.0000"],
      ["Pedidos", "F_IND_CONTACTO", "0"],
    ]) {
      const data = make(); data[section][0][field] = value;
      assert.throws(() => validateSiesaOrder(data, QA_CUSTOM_ORDER_URL), String(field));
    }
    const valid = make();
    valid.Pedidos[0].f430_tasa_conv = "00000001.0000";
    valid.Pedidos[0].f430_tasa_local = "00000001.0000";
    valid["Movto Pedidos comercial"][0].f431_ind_precio = "2";
    valid["Movto Pedidos comercial"][0].f431_id_lista_precio = "001";
    assert.equal(validateSiesaOrder(valid, QA_CUSTOM_ORDER_URL).summary.unitPrice, 2200);
  });
  it("distingue el documento personalizado 255990 y sus registros inicial y final", () => {
    const reduced = JSON.parse(readFileSync(resolve("test/fixtures/siesa-order-create-template.json"), "utf8"));
    reduced.Pedidos[0].f430_referencia = "QA26111200";
    const input = { Inicial: [{ F_CIA: "001" }], ...reduced, Final: [{ F_CIA: "001" }] };
    assert.equal(validateSiesaOrder(input, QA_CUSTOM_ORDER_URL).summary.quantity, 500);
    assert.throws(() => validateSiesaOrder(input, QA_ORDER_URL));
    assert.throws(() => validateSiesaOrder(reduced, QA_CUSTOM_ORDER_URL));
    input.Pedidos[0].f430_referencia = "QA261112000";
    assert.throws(() => validateSiesaOrder(input, QA_CUSTOM_ORDER_URL));
    input.Pedidos[0].f430_referencia = "QA26111200";
    input.Final[0].F_CIA = "002";
    assert.throws(() => validateSiesaOrder(input, QA_CUSTOM_ORDER_URL));
  });
  it("conserva ceros, claves y decimales e identifica el contenido sin depender del orden de claves", () => {
    const input = sample(), plan = validateSiesaOrder(input);
    assert.equal(plan.summary.quantity, 500);
    assert.equal(plan.summary.unitPrice, 2200);
    assert.equal(plan.summary.extension1, "012");
    assert.equal(plan.summary.extension2, "00001");
    assert.deepEqual(plan.payload, input);
    assert.equal(validateSiesaOrder(Object.fromEntries(Object.entries(input).reverse())).hash, plan.hash);
    input["Movto Pedidos comercial"][0].f431_id_bodega = "104";
    assert.notEqual(validateSiesaOrder(input).hash, plan.hash);
  });
  it("rechaza enlaces contradictorios, fechas inexistentes, importes negativos y porcentajes fuera de rango", () => {
    for (const [section, field, value] of [
      ["Impuestos", "F431_NRO_REGISTRO", "1"], ["Descuentos", "f430_id_tipo_docto", "OTRO"],
      ["Pedidos", "f430_id_fecha", "20260230"], ["Pedidos", "f430_id_tercero_fact", ""],
      ["Movto Pedidos comercial", "f431_cant_pedida_base", "-500"],
      ["Movto Pedidos comercial", "f431_precio_unitario", "0"],
      ["Descuentos", "f432_tasa", "101"],
    ]) {
      const input = sample(); input[section][0][field] = value;
      assert.throws(() => validateSiesaOrder(input));
    }
    const multi = sample(); multi["Movto Pedidos comercial"].push(multi["Movto Pedidos comercial"][0]);
    assert.throws(() => validateSiesaOrder(multi));
    const reduced = JSON.parse(readFileSync(resolve("test/fixtures/siesa-order-create-template.json"), "utf8"));
    assert.throws(() => validateSiesaOrder(reduced));
  });
  it("usa exactamente el endpoint estándar y redacta credenciales de la respuesta", async () => {
    const previous = { ...process.env };
    Object.assign(process.env, { CONEKTA_ORDER_URL: QA_ORDER_URL, CONEKTA_CONNI_TOKEN: "token-ficticio", CONEKTA_CLIENT_ID: "client-ficticio", CONEKTA_CONNI_KEY: "key-ficticia" });
    try {
      const client = new ConektaOrdersClient(async (url, init) => {
        assert.equal(url, QA_ORDER_URL);
        assert.equal(init?.redirect, "error");
        assert.equal((init?.headers as Record<string, string>).conniToken, "token-ficticio");
        assert.deepEqual(JSON.parse(String(init?.body)), sample());
        return new Response(JSON.stringify({ codigo: 0, detalle: "token-ficticio" }), { status: 200 });
      });
      const response = await client.send(sample());
      assert.equal(response.accepted, true);
      assert.ok(!JSON.stringify(response).includes("token-ficticio"));
      process.env.CONEKTA_ORDER_URL = "https://otro.example/api";
      assert.throws(() => client.configuration());
    } finally {
      for (const key of ["CONEKTA_ORDER_URL", "CONEKTA_CONNI_TOKEN", "CONEKTA_CLIENT_ID", "CONEKTA_CONNI_KEY"]) {
        if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
      }
    }
  });
});
