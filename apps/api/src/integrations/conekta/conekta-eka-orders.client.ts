import { ConektaOrdersClient } from "./conekta-orders.client";
export class ConektaEkaOrdersClient {
  constructor(private readonly request: typeof fetch = fetch) {}
  configured() { new ConektaOrdersClient(this.request).configuration(); }
  async byReference(reference: string): Promise<Record<string, unknown>[]> {
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(reference)) throw new Error("Referencia no válida.");
    const { headers } = new ConektaOrdersClient(this.request).configuration();
    const all: Record<string, unknown>[] = [];
    // El piloto de pedidos admite como máximo 100 líneas. Una segunda página detecta truncamiento.
    for (let page = 1; page <= 2; page++) {
      const url = new URL("https://apiqa.siesacloud.com/connekta/siesa/estandar/consulta/v3");
      url.searchParams.set("idCompania","7410"); url.searchParams.set("descripcion","API_v2_Ventas_Pedidos");
      url.searchParams.set("paginacion",`numPag=${page}|tamPag=100`);
      url.searchParams.set("parametros",`(f430_referencia=''${reference}'') and (f430_id_cia=1) and (f430_id_co=''001'')`);
      const response = await this.request(url,{headers,redirect:"error",signal:AbortSignal.timeout(30000)});
      if (response.status === 204) return all;
      if (!response.ok) throw new Error("No se pudo consultar el pedido QA.");
      const body = await response.json() as any;
      if (![0,"0"].includes(body?.codigo) || !Array.isArray(body?.detalle?.Table) || body.detalle.Table.length > 100)
        throw new Error("Respuesta de pedidos no reconocida.");
      all.push(...body.detalle.Table);
      if (all.length > 100) throw new Error("Pedido fuera del límite del piloto; captura incompleta rechazada.");
      if (body.detalle.Table.length < 100) return all;
    }
    return all;
  }
}
