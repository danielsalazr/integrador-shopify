export const QA_ORDER_URL = "https://serviciosqa.siesacloud.com/api/siesa/v3/conectoresimportarestandar?idCompania=7410&idDocumento=187633&nombreDocumento=API_v1_Ventas_Comercial_PedidoVenta_DescuentoImpuesto";
export const QA_CUSTOM_ORDER_URL = "https://serviciosqa.siesacloud.com/api/siesa/v3.1/conectoresimportar?idCompania=7410&idSistema=7410&idDocumento=255990&nombreDocumento=API_v1_Ventas_Comercial_PedidoVenta_DescuentoImpuesto";

export class ConektaOrdersClient {
  constructor(private readonly request: typeof fetch = fetch) {}

  endpoint() {
    const endpoint = process.env.CONEKTA_ORDER_URL || QA_ORDER_URL;
    if (![QA_ORDER_URL, QA_CUSTOM_ORDER_URL].includes(endpoint)) throw new Error("El piloto requiere un conector de pedidos QA validado.");
    return endpoint;
  }

  configuration() {
    const endpoint = this.endpoint();
    const headers = {
      "Content-Type": "application/json",
      conniToken: process.env.CONEKTA_CONNI_TOKEN ?? "",
      client_id: process.env.CONEKTA_CLIENT_ID ?? "",
      ConniKey: process.env.CONEKTA_CONNI_KEY ?? "",
    };
    if (!headers.conniToken || !headers.client_id || !headers.ConniKey)
      throw new Error("Faltan credenciales privadas de Conecta.");
    return { endpoint, headers };
  }

  async send(payload: object) {
    const { endpoint, headers } = this.configuration();
    const response = await this.request(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(90000),
      headers,
      body: JSON.stringify(payload),
    });
    let text = await response.text();
    for (const secret of [headers.conniToken, headers.client_id, headers.ConniKey])
      text = text.split(secret).join("[REDACTADO]");
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = { unparsedResponse: text.slice(0, 20000) }; }
    const code = body && typeof body === "object" ? (body as Record<string, unknown>).codigo : undefined;
    return {
      httpStatus: response.status,
      accepted: response.ok && (code === 0 || code === "0"),
      body,
    };
  }
}
