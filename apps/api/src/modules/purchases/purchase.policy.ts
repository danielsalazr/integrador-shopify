import { PURCHASE_LAYOUT, LayoutField } from "./purchase-layout";

export interface PurchaseConfig {
  supplierCode: string;
  supplierBranch: string;
  buyerCode: string;
  requesterCode?: string;
  operationCenter: string;
  documentType: string;
  warehouse: string;
  businessUnit: string;
  reason: string;
  paymentTerms: string;
  reference: string;
  headerVersion?: 7 | 9 | 10;
  documentDate?: string;
}
export interface PurchaseSaleLine {
  itemId: string;
  extension1: string;
  extension2: string;
  barcode: string;
  unit: string;
  quantity: number;
  unitPrice: string;
}
export interface PurchaseSource { config: PurchaseConfig; lines: PurchaseSaleLine[]; saleAttemptId: string; }

export function discountBasisPoints(value: string): number {
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) throw new Error("Descuento inválido.");
  const [whole, fraction = ""] = value.split(".");
  const points = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (points > 10000) throw new Error("El descuento debe estar entre 0 y 100.");
  return points;
}

function scaled(value: string): bigint {
  const match = /^(\d{1,15})(?:\.(\d{1,4}))?$/.exec(value);
  if (!match) throw new Error("Importe fuera del formato decimal del conector.");
  return BigInt(match[1]) * 10000n + BigInt((match[2] ?? "").padEnd(4, "0"));
}
function decimalText(value: bigint) {
  return (value / 10000n).toString() + "." + (value % 10000n).toString().padStart(4, "0");
}
function fieldValue(field: LayoutField, value: unknown): string {
  if (field.name === "F_CAMPO") return " ".repeat(field.size);
  if (field.kind === "text") {
    const text = value === undefined ? "" : String(value);
    if (text.length > field.size || /[\r\n\u0000-\u001f]/.test(text))
      throw new Error("Texto fuera del tamaño del conector: " + field.name);
    return text.padEnd(field.size, " ");
  }
  const text = value === undefined ? "0" : String(value);
  if (field.decimals) {
    const normalized = decimalText(scaled(text));
    const [whole, fraction] = normalized.split(".");
    if (whole.length > field.decimals) throw new Error("Decimal demasiado grande: " + field.name);
    return whole.padStart(field.decimals, "0") + "." + fraction;
  }
  if (!/^\d+$/.test(text) || text.length > field.size) throw new Error("Entero fuera de formato: " + field.name);
  return text.padStart(field.size, "0");
}
function record(kind: "header" | "header7" | "header9" | "movement" | "discount", values: Record<string, unknown>) {
  const fields = PURCHASE_LAYOUT[kind];
  const size = Math.max(...fields.map(field => field.start + field.size - 1));
  const buffer = Array<string>(size).fill(" ");
  for (const field of fields) {
    const value = fieldValue(field, values[field.name]);
    if (value.length !== field.size) throw new Error("Tamaño de campo inconsistente.");
    for (let i = 0; i < value.length; i++) buffer[field.start - 1 + i] = value[i];
  }
  return buffer.join("");
}

export function buildPurchasePlan(source: PurchaseSource, basisPoints: number, date: string) {
  date = source.config.documentDate ?? date;
  const isoDate = date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6, 8);
  const parsedDate = new Date(isoDate + "T00:00:00Z");
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== isoDate)
    throw new Error("Fecha de compra inexistente.");
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) throw new Error("Descuento fuera de rango.");
  if (!/^\d{8}$/.test(date) || !source.lines.length || source.lines.length > 100) throw new Error("Fecha o movimientos inválidos.");
  const c = source.config;
  const headerVersion = c.headerVersion ?? 7;
  if (![7, 9, 10].includes(headerVersion)) throw new Error("Versión de cabecera no soportada.");
  if (headerVersion === 7 && !c.requesterCode?.trim()) throw new Error("Falta parametrizar el solicitante de la O.C.");
  for (const key of ["supplierCode", "supplierBranch", "buyerCode", "operationCenter", "documentType", "warehouse", "businessUnit", "reason", "reference"] as const)
    if (!c[key]?.trim()) throw new Error("Falta parametrizar la compra: " + key);
  let number = 2;
  const common = (type: number, version: number) => ({
    "F_NUMERO-REG": number++, "F_TIPO-REG": type, "F_SUBTIPO-REG": 0, "F_VERSION-REG": version, F_CIA: 1,
  });
  const lines = ["0000001" + "0000" + "00" + "01" + "001"];
  const headerKind = headerVersion === 7 ? "header7" : headerVersion === 9 ? "header9" : "header";
  lines.push(record(headerKind, {
    ...common(420, headerVersion), F_LIQUIDA_IMPUESTO: 1, F_CONSEC_AUTO_REG: 1,
    f420_id_co: c.operationCenter, f420_id_tipo_docto: c.documentType, f420_consec_docto: 0,
    f420_fecha: date, f420_id_concepto: 401, f420_id_grupo_clase_docto: 402, f420_id_clase_docto: 404,
    f420_ind_estado: 1, f420_ind_impresion: 0, f420_id_tercero_sol_comp: c.buyerCode,
    f420_id_tercero_prov: c.supplierCode, f420_id_sucursal_prov: c.supplierBranch,
    f420_id_cond_pago: c.paymentTerms, f420_ind_tasa: 1,
    f420_id_moneda_docto: "COP", f420_id_moneda_conv: "COP", f420_id_moneda_local: "COP",
    f420_tasa_conv: "1.0000", f420_tasa_local: "1.0000", F_IND_CONTACTO: 1,
    f420_notas: "Compra seller " + c.reference, f420_num_docto_referencia: c.reference,
    f420_ind_consignacion: 0, f420_ind_importacion: "0",
    f420_tasa_dscto_global1: decimalText(BigInt(basisPoints) * 100n),
    f420_id_tercero_solicit: c.requesterCode ?? "",
  }));
  let gross = 0n, discount = 0n;
  for (const [index, line] of source.lines.entries()) {
    if (line.unit !== "UND" || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > 100000)
      throw new Error("La prueba de compra requiere cantidades UND completas.");
    if (!line.itemId || !line.extension1 || !/^[a-z0-9]{5}$/i.test(line.extension2))
      throw new Error("Variante de compra incompleta.");
    const price = scaled(line.unitPrice);
    if (price <= 0n) throw new Error("Precio de compra sin base positiva.");
    const amount = price * BigInt(line.quantity);
    gross += amount;
    discount += (amount * BigInt(basisPoints) + 5000n) / 10000n;
    lines.push(record("movement", {
      ...common(421, 10), f421_id_co: c.operationCenter, f421_id_tipo_docto: c.documentType,
      f421_consec_docto: 0, f421_nro_registro: index + 1, f421_id_bodega: c.warehouse,
      f421_id_concepto: 401, f421_id_motivo: c.reason, f421_ind_obsequio: 0,
      f421_id_co_movto: c.operationCenter, f421_id_un_movto: c.businessUnit,
      f421_id_unidad_medida: line.unit, f421_cant_pedida_base: String(line.quantity),
      f421_fecha_entrega: date, f421_precio_unitario: line.unitPrice,
      f421_notas: c.reference + " linea " + (index + 1), f421_id_item: line.itemId,
      f421_codigo_barras: line.barcode, f421_id_ext1_detalle: line.extension1, f421_id_ext2_detalle: line.extension2,
    }));
  }
  lines.push(String(number).padStart(7, "0") + "9999" + "00" + "01" + "001");
  return {
    connectorLines: lines,
    summary: { reference: c.reference, date, headerVersion, movementVersion: 10, lineCount: source.lines.length,
      quantity: source.lines.reduce((sum, line) => sum + line.quantity, 0),
      discountPercent: decimalText(BigInt(basisPoints) * 100n), gross: decimalText(gross),
      discount: decimalText(discount), beforeTax: decimalText(gross - discount) },
  };
}
