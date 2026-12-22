import { SiesaOrderPayload } from "../siesa-orders/siesa-order.policy";
import { orderWarehouse } from "../siesa-orders/order-warehouse";

export type OutboundStage = "commitment" | "remission" | "invoice";
export interface CommitmentLine { rowId: string; itemId: string; extension1: string; extension2: string; warehouse: string; unit: string; quantity: number; }
export interface CommitmentSource { orderDocument: string; orderRowId: number; lines: CommitmentLine[]; }
export function documentParts(document: string) {
  const match = /^([A-Za-z0-9]{1,3})-([A-Za-z0-9]{1,3})-([1-9]\d{0,7})$/.exec(document);
  if (!match) throw new Error("Documento Siesa inválido.");
  return { co: match[1], type: match[2], number: match[3] };
}
function alpha(value: unknown, size: number, required = true): string {
  if (typeof value !== "string" || value.length > size || /[\x00-\x1f]/.test(value) || (required && !value.trim())) throw new Error("Texto fuera del contrato.");
  return value;
}
function numeric(value: unknown, size: number) {
  const text = String(value);
  if (!/^\d+$/.test(text) || text.length > size) throw new Error("Entero fuera del contrato.");
  return text.padStart(size, "0");
}
export function outboundDate(value: string) {
  if (!/^\d{8}$/.test(value)) throw new Error("Fecha inválida.");
  const iso = `${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6)}`;
  const parsed = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== iso) throw new Error("Fecha inexistente.");
  return value;
}
export function buildCommitment(source: CommitmentSource, sale: SiesaOrderPayload) {
  const doc = documentParts(source.orderDocument);
  if (doc.co !== "001" || doc.type !== sale.Pedidos[0].f430_id_tipo_docto || !Number.isSafeInteger(source.orderRowId) || source.orderRowId <= 0)
    throw new Error("Pedido incompatible.");
  if (!Array.isArray(source.lines) || source.lines.length !== sale["Movto Pedidos comercial"].length || !source.lines.length || source.lines.length > 100)
    throw new Error("Deben verificarse todas las líneas del pedido.");
  const seenRows = new Set<string>(), seenVariants = new Set<string>();
  const records = source.lines.map((line, i) => {
    if (!/^[1-9]\d{0,9}$/.test(line.rowId) || seenRows.has(line.rowId)) throw new Error("Rowid de movimiento inválido o duplicado.");
    seenRows.add(line.rowId);
    const key = JSON.stringify([line.itemId,line.extension1,line.extension2]);
    if (seenVariants.has(key)) throw new Error("Variante duplicada.");
    seenVariants.add(key);
    const matches = sale["Movto Pedidos comercial"].filter(row => row.f431_id_item === line.itemId && row.f431_id_ext1_detalle === line.extension1 && row.f431_id_ext2_detalle === line.extension2);
    if (matches.length !== 1 || matches[0].f431_id_bodega !== line.warehouse || line.warehouse !== orderWarehouse() ||
        matches[0].f431_id_unidad_medida !== line.unit || line.unit !== "UND" || Number(matches[0].f431_cant_pedida_base) !== line.quantity ||
        !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > 100000)
      throw new Error("Cantidad, variante, unidad o bodega no corresponde al pedido verificado.");
    if (!/^[A-Za-z0-9]{5}$/.test(line.extension2)) throw new Error("Color inválido.");
    return numeric(i + 2,7) + "04050006" + "001" + doc.co.padEnd(3) + doc.type.padEnd(3) + numeric(doc.number,8) +
      numeric(line.itemId,7) + " ".repeat(70) + alpha(line.extension1,20).padEnd(20) + line.extension2.padEnd(20) +
      alpha(line.warehouse,5).padEnd(5) + " ".repeat(25) + line.unit.padEnd(4) + numeric(line.quantity,15) + ".0000" +
      "000000000000000.0000" + numeric(line.rowId,10) + numeric(line.quantity,15) + ".0000" + "000000000000000.0000";
  });
  return ["000000100000001001", ...records, numeric(records.length + 2,7) + "99990001001"];
}

export interface RemissionConfig {
  type: string; date: string; boxes?: string; weight?: string;
  guide?: string; vehicle?: string; carrier?: string; carrierBranch?: string; driver?: string; driverName?: string; driverIdentification?: string;
}
function type(value: string) { if (!/^[A-Za-z0-9]{1,3}$/.test(value)) throw new Error("Tipo documental inválido."); return value; }
function quantity(value: string | undefined) {
  const text = value ?? "0";
  if (!/^\d{1,10}(\.\d{1,4})?$/.test(text)) throw new Error("Dato logístico inválido.");
  return text;
}
export function buildRemission(orderDocument: string, config: RemissionConfig, sale: SiesaOrderPayload) {
  const doc = documentParts(orderDocument);
  if (doc.co !== "001" || doc.type !== sale.Pedidos[0].f430_id_tipo_docto) throw new Error("Pedido incompatible.");
  return { Inicial: [{ F_CIA: "1" }], Remision: [{
    F_CIA: "1", F_CONSEC_AUTO_REG: "1", F350_ID_CO: doc.co, F350_ID_TIPO_DOCTO: type(config.type), F350_CONSEC_DOCTO: "0",
    F350_FECHA: outboundDate(config.date), F350_IND_ESTADO: "1", F350_IND_IMPRESION: "0",
    F430_ID_TIPO_DOCTO: doc.type, F430_CONSEC_DOCTO: doc.number,
    f462_id_vehiculo: alpha(config.vehicle ?? "",10,false), f462_id_tercero_transp: alpha(config.carrier ?? "",15,false),
    f462_id_sucursal_transp: alpha(config.carrierBranch ?? "",3,false), f462_id_tercero_conductor: alpha(config.driver ?? "",15,false),
    f462_nombre_conductor: alpha(config.driverName ?? "",50,false), f462_identif_conductor: alpha(config.driverIdentification ?? "",15,false),
    f462_numero_guia: alpha(config.guide ?? "",30,false), f462_cajas: quantity(config.boxes), f462_peso: quantity(config.weight),
    f462_volumen: "0", f462_valor_seguros: "0", f462_notas: "Integrador " + String(sale.Pedidos[0].f430_referencia),
    f460_id_cond_pago: sale.Pedidos[0].f430_id_cond_pago,
  }], Final: [{ F_CIA: "1" }] };
}
export interface InvoiceTransport { vehicle?: string; carrier: string; carrierBranch: string; driver?: string; driverIdentification?: string; }
export interface OutboundFlowConfig extends RemissionConfig { invoiceTransport?: InvoiceTransport; }
export interface InvoiceConfig { type: string; date: string; dueDate: string; sellerCode?: string; transport?: InvoiceTransport; }
export function invoiceTransportFields(transport?: InvoiceTransport) {
  return {
    f462_id_vehiculo: alpha(transport?.vehicle ?? "",10,false),
    f462_id_tercero_transp: alpha(transport?.carrier ?? "",15,!!transport),
    f462_id_sucursal_transp: alpha(transport?.carrierBranch ?? "",3,!!transport),
    f462_id_tercero_conductor: alpha(transport?.driver ?? "",15,false),
    f462_identif_conductor: alpha(transport?.driverIdentification ?? "",15,false),
  };
}
export function buildInvoice(remissionDocument: string, config: InvoiceConfig, sale: SiesaOrderPayload) {
  const doc = documentParts(remissionDocument), header = sale.Pedidos[0];
  if (doc.co !== "001" || ["RF","RX"].includes(doc.type)) throw new Error("La remisión requiere validación especial antes de facturar.");
  const invoiceType = type(config.type), date = outboundDate(config.date), dueDate = outboundDate(config.dueDate);
  if (dueDate < date) throw new Error("Vencimiento anterior a la factura.");
  return { Doctoventascomercial: [{
    F350_ID_TIPO_DOCTO: invoiceType, F350_FECHA: date, F350_ID_TERCERO: alpha(header.f430_id_tercero_fact,15),
    f461_id_tercero_rem: alpha(header.f430_id_tercero_rem,15), f461_id_tercero_vendedor: alpha(config.sellerCode ?? "",15,false),
    f461_id_cond_pago: alpha(header.f430_id_cond_pago,3), f461_id_moneda_docto: "COP", f461_id_moneda_conv: "COP", f461_id_moneda_local: "COP",
    f461_notas: "Integrador " + String(header.f430_referencia), ...invoiceTransportFields(config.transport),
    f461_num_docto_referencia: alpha(header.f430_num_docto_referencia ?? "",15,false),
    f461_id_sucursal_fact: alpha(header.f430_id_sucursal_fact,3), f461_id_sucursal_rem: alpha(header.f430_id_sucursal_rem,3),
    f461_id_punto_envio: alpha(header.f430_id_punto_envio,3),
  }], RelacionDoctos: [{ F350_ID_TIPO_DOCTO: invoiceType, F460_ID_TIPO_DOCTO: doc.type, F460_CONSEC_DOCTO: doc.number }],
    CuotasCxC: [{ F350_ID_TIPO_DOCTO: invoiceType, F353_FECHA_VCTO: dueDate, F353_FECHA_DSCTO_PP: date }] };
}
