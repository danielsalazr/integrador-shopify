import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateReferences, parseHistory, ReferenceMapping } from "../src/modules/simulation/simulation.policy";
const mapping: ReferenceMapping = { id: "map-a", sku: "A", itemId: 1, extension1Code: "01", extension2Code: "", unitCode: null };
const ref = { itemId: 1, extension1Code: "01", extension2Code: "" };
const history = () => ({ truncated: false, rows: [{ customerNit: "FICTICIO", itemId: 1, idExt1: "01", idExt2: null, quantityClass511: "2.5", quantityClass517: "-1", lastDateClass511: "2026-01-01" }], source: { query: "purchase-history", queryHash: "a".repeat(64), capturedAt: new Date().toISOString(), company: "1", operationCenter: "001", months: 6 } });
describe("Simulación de referencias y archivos de histórico", () => {
  it("requiere todas las referencias y compara extensiones exactas sin exigir cantidades históricas", () => {
    assert.equal(evaluateReferences([{ sku: "A", quantity: 999 }], [mapping], [ref], true).outcome, "candidate");
    const b = { ...mapping, id: "map-b", sku: "B", extension1Code: "02" };
    const result = evaluateReferences([{ sku: "A", quantity: 1 }, { sku: "B", quantity: 1 }], [mapping, b], [ref], true);
    assert.equal(result.outcome, "missing_references"); assert.equal(result.lines[1].status, "missing");
    assert.equal(evaluateReferences([{ sku: "A", quantity: 1 }], [mapping], [{ ...ref, extension1Code: "1" }], true).outcome, "missing_references");
  });
  it("datos ausentes o seller inactivo producen validación incompleta", () => {
    for (const result of [evaluateReferences([{ sku: "A", quantity: 1 }], [], [ref], true), evaluateReferences([{ sku: "A", quantity: 1 }], [mapping], null, true), evaluateReferences([{ sku: "A", quantity: 1 }], [mapping], [ref], false), evaluateReferences([], [mapping], [ref], true)]) assert.equal(result.outcome, "incomplete");
    assert.equal(evaluateReferences([{ sku: "A", quantity: 1 }], [mapping], [], true).outcome, "missing_references");
  });
  it("normaliza solo espacios externos y no conserva NIT en referencias importadas", () => {
    const source = history(); source.rows[0].idExt1 = " 01 ";
    const parsed = parseHistory(Buffer.from(JSON.stringify(source)), "FICTICIO");
    assert.deepEqual(parsed.refs, [ref]); assert.equal(JSON.stringify(parsed).includes("FICTICIO"), false);
  });
  it("rechaza histórico de otro cliente, duplicado, parcial o sin origen/fecha", () => {
    const variants: any[] = [{ ...history(), truncated: true }, { ...history(), source: null }, { ...history(), rows: [...history().rows, ...history().rows] }];
    for (const field of ["customerNit", "quantityClass511", "idExt1", "itemId", "lastDateClass511"]) {
      const source: any = history(); source.rows[0][field] = field === "customerNit" ? "OTRO" : field === "idExt1" ? 10 : null; variants.push(source);
    }
    const future = history(); future.source.capturedAt = "2099-01-01T00:00:00Z"; variants.push(future);
    for (const source of variants) assert.throws(() => parseHistory(Buffer.from(JSON.stringify(source)), "FICTICIO"));
    assert.throws(() => parseHistory(Buffer.from("{invalid"), "FICTICIO"));
  });
});
