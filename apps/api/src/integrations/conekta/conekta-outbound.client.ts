import { ConektaOrdersClient } from "./conekta-orders.client";
export const QA_REMISSION_URL = "https://apiqa.siesacloud.com/connekta/siesa/estandar/conector/v3?idCompania=7410&idDocumento=142945&nombreDocumento=API_v1_Ventas_Comercial_RemisionPedido";
export const QA_INVOICE_URL = "https://apiqa.siesacloud.com/connekta/siesa/dinamico/conector/v3.1?idCompania=7410&idSistema=247416&idDocumento=247416&nombreDocumento=API_v1_Ventas_Comercial_FacturaRemision";
class FixedClient extends ConektaOrdersClient {
  constructor(private readonly url: string, request: typeof fetch) { super(request); }
  override endpoint() { return this.url; }
}
export class ConektaOutboundClient {
  constructor(private readonly request: typeof fetch = fetch) {}
  configuration() { return new ConektaOrdersClient(this.request).configuration(); }
  send(stage: "remission" | "invoice", payload: object) {
    return new FixedClient(stage === "remission" ? QA_REMISSION_URL : QA_INVOICE_URL, this.request).send(payload);
  }
  async query(description: "ekacorporacion_ultima_remision_de_pedido" | "ekacorporacion_remision" | "ekacorporacion_relacion_documentos_remision_factura" | "ekacorporacion_factura", parameters: string): Promise<Record<string, any>[]> {
    const {headers} = this.configuration();
    const url = new URL("https://apiqa.siesacloud.com/connekta/siesa/dinamico/consulta/v4.1");
    url.searchParams.set("idCompania","7410"); url.searchParams.set("descripcion",description); url.searchParams.set("parametros",parameters);
    const response = await this.request(url,{headers,redirect:"error",signal:AbortSignal.timeout(30000)});
    if (response.status === 204) return [];
    if (!response.ok) throw new Error("No se pudo conciliar Conecta QA.");
    const result = await response.json();
    if (!Array.isArray(result) || result.length > 100 || result.some(row => !row || typeof row !== "object" || Array.isArray(row)))
      throw new Error("Respuesta de consulta Conecta no reconocida.");
    return result;
  }
}
