export const QA_SOAP_URL = "https://wsekacorpru.siesacloud.com:8043/wsunoee/wsunoee.asmx";
export const QA_XML_CONNECTION = "UnoEE_EkaCorporacion_Pruebas2";
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export class ErpPurchasesClient {
  constructor(private readonly request: typeof fetch = fetch) {}
  configuration() {
    const endpoint = process.env.SIESA_QA_PURCHASE_ENDPOINT || "http://127.0.0.1:9002/v1/suggested/order";
    if (endpoint !== "http://127.0.0.1:9002/v1/suggested/order" || process.env.SIESA_QA_SOAP_URL !== QA_SOAP_URL)
      throw new Error("La compra requiere el relay local y WSUNOEE de pruebas 8043.");
    const user = process.env.SIESA_QA_XML_USER, password = process.env.SIESA_QA_XML_PASSWORD;
    if (!user || !password) throw new Error("Faltan credenciales privadas XML QA.");
    return { endpoint, user, password };
  }
  configured() { try { this.configuration(); return true; } catch { return false; } }
  async send(lines: string[]) {
    const config = this.configuration();
    const xml = '<?xml version="1.0" encoding="utf-8"?><Importar><NombreConexion>' + QA_XML_CONNECTION +
      "</NombreConexion><IdCia>1</IdCia><Usuario>" + escape(config.user) + "</Usuario><Clave>" +
      escape(config.password) + "</Clave><Datos>" + lines.map(line => "<Linea>" + escape(line) + "</Linea>").join("") + "</Datos></Importar>";
    const response = await this.request(config.endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(150000),
      headers: { "Content-Type": "text/plain; charset=utf-8" }, body: xml,
    });
    let body = await response.text();
    for (const secret of [config.password, escape(config.password)]) body = body.split(secret).join("[REDACTADO]");
    let result: unknown;
    try { result = JSON.parse(body); } catch { result = { unparsed: body.slice(0, 40000) }; }
    const message = result && typeof result === "object" ? (result as Record<string, unknown>).responseMessage : null;
    const validationErrors = typeof message === "string" ? [...message.matchAll(/<f_detalle>([\s\S]*?)<\/f_detalle>/g)].map(match => match[1]) : [];
    return { httpStatus: response.status, result, validationErrors };
  }
}
