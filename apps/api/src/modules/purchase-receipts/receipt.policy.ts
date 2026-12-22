import { PurchaseSource } from "../purchases/purchase.policy";

export interface ReceiptConfig {
  purchaseDocument: string;
  documentType: string;
  date: string;
  reference: string;
}
export interface VerifiedReceiptLine {
  itemId: string;
  extension1: string;
  extension2: string;
  unit: string;
  warehouse: string;
  ordered: number;
  received: number;
  deliveryDate: string;
  location?: string;
  lot?: string;
}
function text(value: unknown, size: number, required = true): string {
  if (typeof value !== "string" || value.length > size || /[\x00-\x1f]/.test(value) || (required && !value.trim()))
    throw new Error("Campo de entrada inválido.");
  return value;
}
function date(value: string): string {
  if (!/^\d{8}$/.test(value)) throw new Error("Fecha inválida.");
  const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
  const parsed = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) throw new Error("Fecha inexistente.");
  return value;
}
const key = (line: { itemId: string; extension1: string; extension2: string }) => JSON.stringify([line.itemId, line.extension1, line.extension2]);

/** Piloto: entrada completa de UND; la captura verificada procede de una interfaz externa, nunca SQL del runtime. */
export function buildReceiptPayload(source: PurchaseSource, config: ReceiptConfig, lines: VerifiedReceiptLine[], discountBps: number) {
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10000) throw new Error("Descuento inválido.");
  const discount = String(Math.floor(discountBps / 100)).padStart(3, "0") + "." + String(discountBps % 100).padStart(2, "0") + "00";
  const match = /^(\w{1,3})-([A-Za-z0-9]{1,3})-([1-9]\d{0,7})$/.exec(config.purchaseDocument);
  if (!match || match[1] !== source.config.operationCenter || match[2] !== source.config.documentType)
    throw new Error("La O.C. no corresponde a la fuente de compra.");
  if (!/^[A-Za-z0-9_-]{1,12}$/.test(config.reference)) throw new Error("Referencia inválida.");
  if (!Array.isArray(lines) || lines.length !== source.lines.length || !lines.length || lines.length > 100)
    throw new Error("La entrada debe cubrir todas las líneas de la compra.");
  if (!/^[A-Za-z0-9]{1,3}$/.test(config.documentType)) throw new Error("Tipo de entrada inválido.");
  date(config.date);
  const used = new Set<string>();
  const movements = lines.map((line, index) => {
    const identity = key(line);
    const originals = source.lines.filter(item => key(item) === identity);
    if (used.has(identity) || originals.length !== 1) throw new Error("Variante duplicada o ajena a la O.C.");
    used.add(identity);
    const original = originals[0];
    if (line.unit !== "UND" || original.unit !== "UND" || !Number.isSafeInteger(line.ordered) || line.ordered <= 0 || line.ordered > 100000 ||
        line.ordered !== original.quantity || line.received !== 0 || line.warehouse !== source.config.warehouse)
      throw new Error("Cantidad, unidad o bodega incompatible; las entradas parciales requieren conciliación.");
    if (!/^\d{1,7}$/.test(line.itemId) || !/^[A-Za-z0-9]{5}$/.test(line.extension2)) throw new Error("Variante inválida.");
    return {
      F_CIA: "1", f470_id_co: text(source.config.operationCenter, 3), f470_id_tipo_docto: config.documentType,
      f470_consec_docto: "0", f470_nro_registro: String(index + 1),
      f470_id_bodega: text(line.warehouse, 5), f470_id_ubicacion_aux: text(line.location ?? "", 10, false),
      f470_id_lote: text(line.lot ?? "", 15, false), f470_id_unidad_medida: "UND",
      f421_fecha_entrega: date(line.deliveryDate), f470_cant_base: String(line.ordered).padStart(15, "0") + ".0000",
      f470_cant_2: "000000000000000.0000", f470_notas: "Entrada seller " + config.reference,
      f470_id_item: line.itemId, f470_referencia_item: "", f470_codigo_barras: "",
      f470_id_ext1_detalle: text(line.extension1, 20), f470_id_ext2_detalle: line.extension2,
      f470_id_ccosto_movto: "", f470_id_proyecto: "", f470_rowid: "0000000",
    };
  });
  return {
    Inicial: [{ F_CIA: "1" }],
    Documentos: [{
      F_CIA: "1", F_CONSEC_AUTO_REG: "1", f350_id_co: source.config.operationCenter,
      f350_id_tipo_docto: config.documentType, f350_consec_docto: "0", f350_fecha: config.date,
      f350_id_tercero: text(source.config.supplierCode, 15), f350_ind_estado: "1", f350_ind_impresion: "0",
      f350_notas: "Entrada seller " + config.reference, f451_id_sucursal_prov: text(source.config.supplierBranch, 3),
      f451_id_tercero_comprador: text(source.config.buyerCode, 15), f451_num_docto_referencia: config.reference,
      f451_id_moneda_docto: "COP", f451_id_moneda_conv: "COP", f451_tasa_conv: "00000001.0000",
      f451_id_moneda_local: "COP", f451_tasa_local: "00000001.0000", f451_tasa_dscto_global1: discount,
      f451_tasa_dscto_global2: "000.0000", f462_id_vehiculo: "", f462_id_tercero_transp: "",
      f462_id_sucursal_transp: "", f462_id_tercero_conductor: "", f462_nombre_conductor: "",
      f462_identif_conductor: "", f462_numero_guia: "", f462_cajas: "0000000000.0000",
      f462_peso: "000000000000000.0000", f462_volumen: "000000000000000.0000",
      f462_valor_seguros: "000000000000000.0000", f462_notas: "", f451_ind_consignacion: "0",
      f420_id_co_docto: match[1], f420_id_tipo_docto: match[2], f420_consec_docto: match[3], f420_ind_modo_sobrecosto: "0",
    }],
    Movimientos: movements,
    Final: [{ F_CIA: "1" }],
  };
}
