import { createHash } from "node:crypto";
import { QA_ORDER_URL, QA_CUSTOM_ORDER_URL } from "../../integrations/conekta/conekta-orders.client";
import { validateCustomOrderRules } from "./siesa-order.rules";

type Row = Record<string, unknown>;
export type SiesaOrderPayload = Record<string, Row[]>;
const SECTIONS = ["Inicial", "Pedidos", "Movto Pedidos comercial", "Descuentos", "Impuestos", "Final"];
interface OrderSummary {
  reference: string;
  date: unknown;
  quantity: number;
  lineCount?: number;
  lines?: OrderSummary[];
  warehouse?: unknown;
  itemId?: unknown;
  extension1?: unknown;
  extension2?: unknown;
  unit?: unknown;
  unitPrice?: number;
}

function required(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 255)
    throw new Error("Campo requerido o inválido: " + field);
  return value;
}

function date(value: unknown, field: string) {
  const text = required(value, field);
  if (!/^\d{8}$/.test(text)) throw new Error("Fecha inválida: " + field);
  const iso = text.slice(0, 4) + "-" + text.slice(4, 6) + "-" + text.slice(6);
  const parsed = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso)
    throw new Error("Fecha inexistente: " + field);
}

function positive(value: unknown, field: string) {
  if (typeof value !== "string" || !/^\d{1,18}(\.\d{1,4})?$/.test(value) || Number(value) <= 0)
    throw new Error("Cantidad o precio inválido: " + field);
}

function payloadHash(payload: SiesaOrderPayload) {
  const canonical = Object.fromEntries(SECTIONS.map(section => [section,
    payload[section]?.map(row => Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))))]));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

// El piloto admite hasta un descuento y un impuesto por movimiento.
export function validateSiesaOrder(input: unknown, target = QA_ORDER_URL): { payload: SiesaOrderPayload; summary: OrderSummary; hash: string } {
  const payload = input as SiesaOrderPayload;
  if (input && typeof input === "object" && !Array.isArray(input) && !Object.hasOwn(input, "Descuentos")) {
    const plan = validateSiesaOrder({ ...payload, Descuentos: [] }, target);
    return { ...plan, payload: structuredClone(payload), hash: payloadHash(payload) };
  }
  const lines = payload?.["Movto Pedidos comercial"];
  if (!Array.isArray(lines) || lines.length <= 1) return validateSingleSiesaOrder(input, target);
  if (lines.length > 100) throw new Error("El piloto admite hasta 100 movimientos completos.");
  const registers = lines.map(line => line?.f431_nro_registro);
  if (new Set(registers).size !== lines.length) throw new Error("Hay números de movimiento duplicados.");
  for (const section of ["Descuentos", "Impuestos"]) {
    const records = payload[section], key = section === "Impuestos" ? "F431_NRO_REGISTRO" : "f431_nro_registro";
    if (!Array.isArray(records) || (section === "Impuestos" ? records.length !== lines.length : records.length > lines.length) ||
      records.some(row => !row || !registers.includes(row[key])) ||
      new Set(records.map(row => row[key])).size !== records.length)
      throw new Error("Enlaces duplicados, huérfanos o cantidad de registros inválida en " + section);
  }
  const summaries = lines.map(line => validateSingleSiesaOrder({
    ...payload,
    "Movto Pedidos comercial": [line],
    Descuentos: payload.Descuentos.filter(row => row.f431_nro_registro === line.f431_nro_registro),
    Impuestos: payload.Impuestos.filter(row => row.F431_NRO_REGISTRO === line.f431_nro_registro),
  }, target).summary);
  return {
    payload: structuredClone(payload),
    summary: { reference: summaries[0].reference, date: summaries[0].date, lineCount: lines.length,
      quantity: summaries.reduce((total, row) => total + row.quantity, 0), lines: summaries },
    hash: payloadHash(payload),
  };
}

function validateSingleSiesaOrder(input: unknown, target = QA_ORDER_URL) {
  if (![QA_ORDER_URL, QA_CUSTOM_ORDER_URL].includes(target)) throw new Error("Contrato QA no reconocido.");
  const custom = target === QA_CUSTOM_ORDER_URL;
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Se requiere un objeto JSON.");
  const payload = input as SiesaOrderPayload;
  if (Object.keys(payload).sort().join("|") !== [...SECTIONS].sort().join("|"))
    throw new Error("Las secciones no corresponden al conector validado.");
  for (const section of SECTIONS) {
    if (!Array.isArray(payload[section]) ||
      (section === "Descuentos" ? payload[section].length > 1 : payload[section].length !== 1) ||
      payload[section].some(row => !row || typeof row !== "object" || Array.isArray(row)))
      throw new Error("Cantidad o formato de registros inválido: " + section);
    if (!custom || section === "Inicial" || section === "Final") {
      if (payload[section].some(row => !["1", "001"].includes(String(row.F_CIA)))) throw new Error("La compañía interna debe ser 1 o 001.");
    }
  }
  if (custom) validateCustomOrderRules(payload);
  const header = payload.Pedidos[0], line = payload["Movto Pedidos comercial"][0];
  for (const field of ["f430_id_tipo_docto", "f430_id_tercero_fact", "f430_id_sucursal_fact",
    "f430_id_tercero_rem", "f430_id_sucursal_rem", "f430_id_cond_pago"])
    required(header[field], field);
  if (!custom && (header.F_CONSEC_AUTO_REG !== "1" || header.f430_consec_docto !== "0" ||
    header.f430_id_moneda_docto !== "COP" || header.f430_id_clase_docto !== "502")
    )
    throw new Error("Se requiere pedido comercial COP con consecutivo automático.");
  date(header.f430_id_fecha, "f430_id_fecha");
  date(header.f430_fecha_entrega, "f430_fecha_entrega");
  date(line.f431_fecha_entrega, "f431_fecha_entrega");
  const reference = required(header.f430_referencia, "f430_referencia");
  const maxReferenceLength = custom ? 10 : 20;
  if (!/^[A-Za-z0-9_-]+$/.test(reference) || reference.length > maxReferenceLength)
    throw new Error("Usa una referencia externa única de hasta " + maxReferenceLength + " caracteres.");
  const register = required(line.f431_nro_registro, "f431_nro_registro");
  if (!/^(0|[1-9]\d{0,9})$/.test(register)) throw new Error("Número de movimiento inválido.");
  for (const [section, prefix] of [["Movto Pedidos comercial", "f431"], ["Descuentos", "f430"], ["Impuestos", "F430"]]) {
    for (const row of payload[section]) {
      for (const suffix of custom ? ["id_tipo_docto"] : ["id_co", "id_tipo_docto", "consec_docto"]) {
        const field = prefix + "_" + (prefix === "F430" ? suffix.toUpperCase() : suffix);
        if (row[field] !== header["f430_" + suffix]) throw new Error("Cabecera y detalle no coinciden: " + field);
      }
    }
  }
  if (payload.Descuentos.some(row => row.f431_nro_registro !== register) || payload.Impuestos[0].F431_NRO_REGISTRO !== register)
    throw new Error("Descuento o impuesto apunta a otra línea.");
  for (const field of ["f431_id_item", "f431_id_ext1_detalle", "f431_id_ext2_detalle", "f431_id_bodega",
    "f431_id_unidad_medida"])
    required(line[field], field);
  if (!custom) {
    required(header.f430_id_co, "f430_id_co");
    for (const field of ["f431_id_concepto", "f431_id_motivo", "f431_id_un_movto"]) required(line[field], field);
  }
  if (!/^[a-z0-9]{5}$/i.test(String(line.f431_id_ext2_detalle))) throw new Error("El color requiere cinco caracteres.");
  positive(line.f431_cant_pedida_base, "f431_cant_pedida_base");
  positive(line.f431_precio_unitario, "f431_precio_unitario");
  const percentages: [Row, string][] = payload.Descuentos.map(row => [row, "f432_tasa"]);
  percentages.push([payload.Impuestos[0], "F433_TASA"]);
  for (const [row, field] of percentages) {
    const value = row[field];
    if (typeof value !== "string" || !/^\d{1,3}(\.\d{1,4})?$/.test(value) || Number(value) > 100)
      throw new Error("Porcentaje inválido: " + field);
  }
  const summary = {
    reference, date: header.f430_id_fecha, warehouse: line.f431_id_bodega,
    itemId: line.f431_id_item, extension1: line.f431_id_ext1_detalle, extension2: line.f431_id_ext2_detalle,
    unit: line.f431_id_unidad_medida, quantity: Number(line.f431_cant_pedida_base), unitPrice: Number(line.f431_precio_unitario),
  };
  // Ordenar claves evita que una diferencia de serialización genere otro contenido lógico.
  const hash = payloadHash(payload);
  return { payload: structuredClone(payload), summary, hash };
}
