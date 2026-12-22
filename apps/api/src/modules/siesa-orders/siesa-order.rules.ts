import type { SiesaOrderPayload } from "./siesa-order.policy";

// Anexo 255990 aportado por el usuario. Los campos omitidos por el JSON
// personalizado pueden tener valores configurados en Conecta.
const widths: Record<string, number> = {
  F_CIA: 3, F_LIQUIDA_IMPUESTO: 1, F_CONSEC_AUTO_REG: 1, F_IND_CONTACTO: 1,
  f430_id_co: 3, f430_id_tipo_docto: 3, f430_consec_docto: 8, f430_id_fecha: 8,
  f430_id_clase_docto: 3, f430_ind_estado: 1, f430_ind_backorder: 1,
  f430_id_tercero_fact: 15, f430_id_sucursal_fact: 3, f430_id_tercero_rem: 15,
  f430_id_sucursal_rem: 3, f430_id_tipo_cli_fact: 4, f430_id_co_fact: 3,
  f430_fecha_entrega: 8, f430_num_dias_entrega: 3, f430_num_docto_referencia: 15,
  f430_referencia: 10, f430_id_moneda_docto: 3, f430_id_moneda_conv: 3,
  f430_id_moneda_local: 3, f430_ind_impresion: 1, f430_notas: 2000,
  f430_id_punto_envio: 3, f430_id_tercero_vendedor: 15,
  f419_contacto: 50, f419_direccion1: 40, f419_direccion2: 40, f419_direccion3: 40,
  f419_id_pais: 3, f419_id_depto: 2, f419_id_ciudad: 3, f419_id_barrio: 40,
  f419_telefono: 20, f419_fax: 20, f419_cod_postal: 10, f419_email: 50,
  f431_id_co: 3, f431_id_tipo_docto: 3, f431_consec_docto: 8, f431_nro_registro: 10,
  f431_id_item: 7, f431_referencia_item: 50, f431_codigo_barras: 20,
  f431_id_ext1_detalle: 20, f431_id_ext2_detalle: 20, f431_id_bodega: 5,
  f431_id_concepto: 3, f431_id_motivo: 2, f431_ind_obsequio: 1, f431_id_co_movto: 3,
  f431_id_un_movto: 20, f431_id_ccosto_movto: 15, f431_id_proyecto: 15,
  f431_fecha_entrega: 8, f431_num_dias_entrega: 3, f431_id_lista_precio: 3,
  f431_id_unidad_medida: 4, f431_ind_impto_asumido: 1, f431_notas: 255,
  f431_detalle: 2000, f431_ind_backorder: 1, f431_ind_precio: 1, f431_id_punto_envio: 3,
  f432_orden: 2, f432_ind_tipo_dscto: 1,
  F430_ID_CO: 3, F430_ID_TIPO_DOCTO: 3, F430_CONSEC_DOCTO: 8, F431_NRO_REGISTRO: 10,
  F433_ID_LLAVE_IMPUESTO: 4, F433_IND_DESCONTABLE: 1, F433_IND_ACCION: 1,
  F433_IND_CALCULO: 1, F433_ID_LLAVE_IMPUESTO_DESC: 4,
};
const decimals: Record<string, number> = {
  f430_tasa_conv: 8, f430_tasa_local: 8,
  f431_cant_pedida_base: 15, f431_cant2_pedida: 15, f431_precio_unitario: 15,
  f432_vlr_uni: 15, f432_tasa: 3, F433_VLR_UNI: 15, F433_TASA: 3,
  F433_PORCENTAJE_BASE: 3, F433_PORCENTAJE_BASE_DESC: 3, F433_TASA_DESC: 3,
  F433_PORC_IMP_VALOR_DESC: 3,
};
const choices: Record<string, string[]> = {
  F_LIQUIDA_IMPUESTO: ["0", "1"], F_CONSEC_AUTO_REG: ["0", "1"], F_IND_CONTACTO: ["0", "1"],
  f430_id_clase_docto: ["502", "506"], f430_ind_estado: ["0", "1", "2", "9"],
  f430_ind_backorder: ["0", "1", "2", "3", "4", "5"], f430_ind_impresion: ["0", "1"],
  f431_ind_backorder: ["0", "1", "5"], f431_ind_precio: ["0", "1", "2"],
  f431_ind_obsequio: ["0", "1"], f431_ind_impto_asumido: ["0", "1", "2"],
  f432_ind_tipo_dscto: ["1"], F433_IND_DESCONTABLE: ["0", "1"],
  F433_IND_ACCION: ["0", "1", "2", "3", "4"], F433_IND_CALCULO: ["1", "2"],
};

function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function demand(value: unknown, field: string) {
  if (!present(value)) throw new Error("Falta el campo condicionado: " + field);
}

export function validateCustomOrderRules(payload: SiesaOrderPayload) {
  for (const records of Object.values(payload)) {
    for (const row of records) {
      for (const [field, value] of Object.entries(row)) {
        if (!present(value)) continue;
        if (widths[field] !== undefined && (typeof value !== "string" || value.length > widths[field]))
          throw new Error("Longitud o tipo inválido: " + field);
        if (decimals[field] !== undefined &&
          (typeof value !== "string" || !new RegExp("^\\d{1," + decimals[field] + "}(\\.\\d{1,4})?$").test(value)))
          throw new Error("Formato decimal inválido: " + field);
        if (choices[field] && !choices[field].includes(String(value)))
          throw new Error("Indicador inválido: " + field);
      }
    }
  }
  const header = payload.Pedidos[0], line = payload["Movto Pedidos comercial"][0];
  const tax = payload.Impuestos[0];
  if (["1", "2"].includes(String(line.f431_ind_precio)))
    demand(line.f431_id_lista_precio, "f431_id_lista_precio");
  if (present(header.f430_ind_backorder) && present(line.f431_ind_backorder) &&
    header.f430_ind_backorder !== "5" && line.f431_ind_backorder !== "5")
    throw new Error("El backorder del movimiento debe ser 5 cuando la cabecera es diferente de 5.");
  for (const discount of payload.Descuentos) {
    if (present(discount.f432_orden) && !/^[1-9]$/.test(String(discount.f432_orden)))
      throw new Error("El orden del descuento debe estar entre 1 y 9.");
    if (Number(discount.f432_tasa) > 0 && Number(discount.f432_vlr_uni) > 0)
      throw new Error("El descuento debe utilizar tasa o valor unitario.");
    if (Number(discount.f432_tasa) === 0 && Number(discount.f432_vlr_uni) === 0)
      throw new Error("Omite el registro de descuento cuando su tasa y valor sean cero.");
  }
  if (Number(tax.F433_VLR_UNI) > 0 && (Number(tax.F433_TASA) > 0 || Number(tax.F433_PORCENTAJE_BASE) > 0))
    throw new Error("El impuesto por valor requiere tasa y porcentaje base en cero.");
  if (tax.F433_IND_DESCONTABLE === "1") {
    demand(tax.F433_ID_LLAVE_IMPUESTO_DESC, "F433_ID_LLAVE_IMPUESTO_DESC");
    for (const field of ["F433_PORCENTAJE_BASE_DESC", "F433_TASA_DESC", "F433_PORC_IMP_VALOR_DESC"])
      if (!(Number(tax[field]) > 0)) throw new Error("El impuesto descontable requiere valor positivo: " + field);
  }
  if (header.F_IND_CONTACTO === "0") {
    demand(header.f419_contacto, "f419_contacto");
    demand(header.f419_direccion1, "f419_direccion1");
    if (present(header.f419_id_pais)) demand(header.f419_id_depto, "f419_id_depto");
    if (present(header.f419_id_depto)) demand(header.f419_id_ciudad, "f419_id_ciudad");
  }
}
