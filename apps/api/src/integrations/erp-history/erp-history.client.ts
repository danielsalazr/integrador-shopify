export interface PurchasedVariant {
  itemId: number;
  extension1Code: string;
  extension2Code: string;
}

/** Adaptador de diagnóstico. Un top de variantes no constituye un histórico completo. */
export class ErpHistoryClient {
  constructor(
    private readonly baseUrl = "http://127.0.0.1:9001",
    private readonly request: typeof fetch = fetch,
  ) {
    const url = new URL(baseUrl);
    if (
      url.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || url.pathname !== "/"
    ) throw new Error("ERP de diagnóstico requiere una URL HTTP local sin credenciales ni ruta.");
  }

  async topVariants(customerNit: string, itemId: number, top = 20) {
    if (!customerNit.trim() || customerNit.length > 100 || !Number.isSafeInteger(itemId) || itemId <= 0 || !Number.isInteger(top) || top < 1 || top > 20)
      throw new Error("Parámetros de consulta ERP inválidos.");
    const url = new URL("/v1/items/top-variants", this.baseUrl);
    url.search = new URLSearchParams({ customerNit: customerNit.trim(), itemId: String(itemId), top: String(top) }).toString();
    let response: Response;
    try {
      response = await this.request(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(15000) });
    } catch {
      // No propagar URLs, NIT, respuestas ni errores del driver a los logs del integrador.
      throw new Error("ERP no disponible o tiempo de espera agotado.");
    }
    if (!response.ok) throw new Error(`Consulta ERP rechazada: HTTP ${response.status}.`);
    let data: unknown;
    try { data = await response.json(); }
    catch { throw new Error("Respuesta ERP inválida."); }
    if (!Array.isArray(data) || data.length > top) throw new Error("Respuesta ERP inválida.");
    const variants: PurchasedVariant[] = data.map((row: unknown) => {
      if (!row || typeof row !== "object") throw new Error("Respuesta ERP inválida.");
      const value = row as Record<string, unknown>;
      if (value.customerNit !== customerNit.trim() || value.itemId !== itemId ||
        ![value.idExt1, value.idExt2].every(code => code === null || typeof code === "string"))
        throw new Error("Respuesta ERP fuera del alcance solicitado o inválida.");
      return { itemId, extension1Code: (value.idExt1 as string | null)?.trim() ?? "", extension2Code: (value.idExt2 as string | null)?.trim() ?? "" };
    });
    return {
      variants,
      coverage: "partial" as const,
      limitReached: variants.length === top,
      scope: { company: "1", operationCenter: "001", months: 6, top },
    };
  }
}
