import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ErpHistoryClient } from "../src/integrations/erp-history/erp-history.client";

describe("Consumo HTTP de variantes históricas ERP", () => {
  it("codifica parámetros, valida el cliente y conserva códigos de extensión sin persistir NIT", async () => {
    const request: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/v1/items/top-variants");
      assert.equal(url.searchParams.get("customerNit"), "FICTICIO & prueba");
      assert.equal(url.searchParams.get("top"), "20");
      assert.equal(init?.method, "GET");
      assert.equal(init?.redirect, "error");
      return Response.json([{ customerNit: "FICTICIO & prueba", itemId: 1, idExt1: " 01 ", idExt2: null }]);
    };
    const result = await new ErpHistoryClient(undefined, request).topVariants(" FICTICIO & prueba ", 1);
    assert.deepEqual(result.variants, [{ itemId: 1, extension1Code: "01", extension2Code: "" }]);
    assert.equal(result.coverage, "partial");
    assert.equal(JSON.stringify(result).includes("FICTICIO"), false);
  });
  it("lista vacía o tope alcanzado nunca se interpretan como histórico completo", async () => {
    const empty = new ErpHistoryClient(undefined, async () => Response.json([]));
    assert.equal((await empty.topVariants("FICTICIO", 1)).coverage, "partial");
    const full = new ErpHistoryClient(undefined, async () => Response.json([{ customerNit: "FICTICIO", itemId: 1, idExt1: "01", idExt2: "01" }]));
    assert.equal((await full.topVariants("FICTICIO", 1, 1)).limitReached, true);
  });
  it("rechaza hosts remotos, credenciales y parámetros fuera de rango", async () => {
    assert.throws(() => new ErpHistoryClient("http://example.test"));
    assert.throws(() => new ErpHistoryClient("http://secret@localhost:9001"));
    const client = new ErpHistoryClient();
    await assert.rejects(() => client.topVariants("", 1));
    await assert.rejects(() => client.topVariants("FICTICIO", 0));
    await assert.rejects(() => client.topVariants("FICTICIO", 1, 21));
  });
  it("descarta datos ajenos, errores y respuestas malformadas sin exponer su contenido", async () => {
    for (const response of [Response.json([{ customerNit: "OTRO", itemId: 1, idExt1: "01", idExt2: "01" }]), Response.json({ secret: "no-publicar" }), new Response("no-publicar", { status: 500 }), new Response("no-publicar")]) {
      const client = new ErpHistoryClient(undefined, async () => response);
      await assert.rejects(() => client.topVariants("FICTICIO", 1), error => error instanceof Error && !error.message.includes("no-publicar"));
    }
    const client = new ErpHistoryClient(undefined, async () => { throw new Error("NIT-no-publicar"); });
    await assert.rejects(() => client.topVariants("FICTICIO", 1), /ERP no disponible/);
  });
});
