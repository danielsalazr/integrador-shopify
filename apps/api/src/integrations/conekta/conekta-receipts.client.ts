import { ConektaOrdersClient } from "./conekta-orders.client";

export const QA_RECEIPT_URL = "https://apiqa.siesacloud.com/connekta/siesa/estandar/conector/v3?idCompania=7410&idDocumento=142948&nombreDocumento=API_v1_Compras_Comercial_EntradaOC";

export class ConektaReceiptsClient extends ConektaOrdersClient {
  override endpoint() {
    const endpoint = process.env.CONEKTA_RECEIPT_URL || QA_RECEIPT_URL;
    if (endpoint !== QA_RECEIPT_URL) throw new Error("Solo se permite el conector de entradas QA validado.");
    return endpoint;
  }
}
