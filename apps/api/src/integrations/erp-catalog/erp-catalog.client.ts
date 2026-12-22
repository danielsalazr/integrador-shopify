import { CatalogError } from "../../modules/catalog/catalog.policy";
export class ErpCatalogClient {
  constructor(private readonly baseUrl = "http://127.0.0.1:9001", private readonly request: typeof fetch = fetch) {
    const url = new URL(baseUrl);
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("La fuente ERP del piloto requiere HTTP en loopback.");
  }
  async item(itemId: number, priceList: string): Promise<unknown[]> {
    const url = new URL("/v1/items/info", this.baseUrl); url.search = new URLSearchParams({ idItem: String(itemId), listPriceId: priceList }).toString();
    try {
      const response = await this.request(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      const result = await response.json(); if (!Array.isArray(result) || result.length > 5000) throw new Error();
      return result;
    } catch { throw new CatalogError("No fue posible consultar el ítem en ERP; no se creó ningún producto."); }
  }
}
