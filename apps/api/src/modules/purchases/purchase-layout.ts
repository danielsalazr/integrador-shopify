// Extra?do del conector suministrado: cabeceras V7/V9/V10, movimiento V10 y descuento V2.
export interface LayoutField { name: string; start: number; size: number; kind: "text" | "number"; decimals?: number; }
export const PURCHASE_LAYOUT: Record<"header" | "header7" | "header9" | "movement" | "discount", LayoutField[]> = {
  "header": [
    {
      "name": "F_NUMERO-REG",
      "start": 1,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "F_TIPO-REG",
      "start": 8,
      "size": 4,
      "kind": "number"
    },
    {
      "name": "F_SUBTIPO-REG",
      "start": 12,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_VERSION-REG",
      "start": 14,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_CIA",
      "start": 16,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "F_LIQUIDA_IMPUESTO",
      "start": 19,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "F_CONSEC_AUTO_REG",
      "start": 20,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_co",
      "start": 21,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_tipo_docto",
      "start": 24,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_consec_docto",
      "start": 27,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f420_fecha",
      "start": 35,
      "size": 8,
      "kind": "text"
    },
    {
      "name": "f420_id_concepto",
      "start": 43,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_grupo_clase_docto",
      "start": 46,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_clase_docto",
      "start": 49,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_ind_estado",
      "start": 52,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_ind_impresion",
      "start": 53,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_tercero_sol_comp",
      "start": 54,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_tercero_prov",
      "start": 69,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_sucursal_prov",
      "start": 84,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_cond_pago",
      "start": 87,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_ind_tasa",
      "start": 90,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_moneda_docto",
      "start": 91,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_moneda_conv",
      "start": 94,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_conv",
      "start": 97,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_id_moneda_local",
      "start": 110,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_local",
      "start": 113,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_tasa_dscto_global1",
      "start": 126,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_tasa_dscto_global2",
      "start": 134,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_notas",
      "start": 142,
      "size": 255,
      "kind": "text"
    },
    {
      "name": "F_IND_CONTACTO",
      "start": 397,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f419_contacto",
      "start": 398,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f419_direccion1",
      "start": 448,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion2",
      "start": 488,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion3",
      "start": 528,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_id_pais",
      "start": 568,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_depto",
      "start": 571,
      "size": 2,
      "kind": "text"
    },
    {
      "name": "f419_id_ciudad",
      "start": 573,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_barrio",
      "start": 576,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_telefono",
      "start": 616,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_fax",
      "start": 636,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_cod_postal",
      "start": 656,
      "size": 10,
      "kind": "text"
    },
    {
      "name": "f419_email",
      "start": 666,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f420_num_docto_referencia",
      "start": 716,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_mandato",
      "start": 731,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_ind_consignacion",
      "start": 746,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_tercero_solicit",
      "start": 747,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_ind_importacion",
      "start": 762,
      "size": 1,
      "kind": "text"
    },
    {
      "name": "f420_id_proyecto",
      "start": 763,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f4206_id",
      "start": 778,
      "size": 5,
      "kind": "text"
    }
  ],
  "movement": [
    {
      "name": "F_NUMERO-REG",
      "start": 1,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "F_TIPO-REG",
      "start": 8,
      "size": 4,
      "kind": "number"
    },
    {
      "name": "F_SUBTIPO-REG",
      "start": 12,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_VERSION-REG",
      "start": 14,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_CIA",
      "start": 16,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f421_id_co",
      "start": 19,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f421_id_tipo_docto",
      "start": 22,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f421_consec_docto",
      "start": 25,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f421_nro_registro",
      "start": 33,
      "size": 10,
      "kind": "number"
    },
    {
      "name": "F_CAMPO",
      "start": 43,
      "size": 55,
      "kind": "text"
    },
    {
      "name": "f421_id_bodega",
      "start": 98,
      "size": 5,
      "kind": "text"
    },
    {
      "name": "f421_id_concepto",
      "start": 103,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f421_id_motivo",
      "start": 106,
      "size": 2,
      "kind": "text"
    },
    {
      "name": "f421_ind_obsequio",
      "start": 108,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f421_id_co_movto",
      "start": 109,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "F_CAMPO",
      "start": 112,
      "size": 2,
      "kind": "text"
    },
    {
      "name": "f421_id_ccosto_movto",
      "start": 114,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f421_id_proyecto",
      "start": 129,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f421_id_unidad_medida",
      "start": 144,
      "size": 4,
      "kind": "text"
    },
    {
      "name": "f421_cant_pedida_base",
      "start": 148,
      "size": 20,
      "kind": "number",
      "decimals": 15
    },
    {
      "name": "f421_fecha_entrega",
      "start": 168,
      "size": 8,
      "kind": "text"
    },
    {
      "name": "f421_cod_item_prov",
      "start": 176,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f421_precio_unitario",
      "start": 191,
      "size": 20,
      "kind": "number",
      "decimals": 15
    },
    {
      "name": "f421_notas",
      "start": 211,
      "size": 255,
      "kind": "text"
    },
    {
      "name": "f421_detalle",
      "start": 466,
      "size": 2000,
      "kind": "text"
    },
    {
      "name": "F_DESC_ITEM",
      "start": 2466,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "F_ID_UM_INVENTARIO",
      "start": 2506,
      "size": 4,
      "kind": "text"
    },
    {
      "name": "f421_id_item",
      "start": 2510,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "f421_referencia_item",
      "start": 2517,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f421_codigo_barras",
      "start": 2567,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f421_id_ext1_detalle",
      "start": 2587,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f421_id_ext2_detalle",
      "start": 2607,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f421_id_un_movto",
      "start": 2627,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f421_tasa_dscto_condicionado",
      "start": 2647,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f850_id_tipo_docto_op",
      "start": 2655,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f850_consec_docto_op",
      "start": 2658,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f865_id_item_op",
      "start": 2666,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "f865_referencia_item_op",
      "start": 2673,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f865_codigo_barras_item_op",
      "start": 2723,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f851_id_ext1_detalle_item_op",
      "start": 2743,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f851_id_ext2_detalle_item_op",
      "start": 2763,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f865_numero_operacion",
      "start": 2783,
      "size": 10,
      "kind": "number"
    },
    {
      "name": "c0820_id_tipo_docto",
      "start": 2793,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "c0820_consec_docto",
      "start": 2796,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "c0821_id_equipo",
      "start": 2804,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "c0811_id",
      "start": 2811,
      "size": 60,
      "kind": "text"
    },
    {
      "name": "c0808_id",
      "start": 2871,
      "size": 120,
      "kind": "text"
    },
    {
      "name": "c0819_descripcion_trabajo",
      "start": 2991,
      "size": 60,
      "kind": "text"
    },
    {
      "name": "c0830_fecha_garantia",
      "start": 3051,
      "size": 8,
      "kind": "text"
    },
    {
      "name": "f4923_id_actividad",
      "start": 3059,
      "size": 30,
      "kind": "text"
    },
    {
      "name": "f421_precio_unitario_min",
      "start": 3089,
      "size": 20,
      "kind": "number",
      "decimals": 15
    },
    {
      "name": "f421_precio_unitario_max",
      "start": 3109,
      "size": 20,
      "kind": "number",
      "decimals": 15
    },
    {
      "name": "f421_co_req",
      "start": 3129,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f421_tipo_docto_req",
      "start": 3132,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f421_consec_docto_req",
      "start": 3135,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f421_codigo_interno_req",
      "start": 3143,
      "size": 10,
      "kind": "number"
    }
  ],
  "discount": [
    {
      "name": "F_NUMERO-REG",
      "start": 1,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "F_TIPO-REG",
      "start": 8,
      "size": 4,
      "kind": "number"
    },
    {
      "name": "F_SUBTIPO-REG",
      "start": 12,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_VERSION-REG",
      "start": 14,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_CIA",
      "start": 16,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f422_id_co",
      "start": 19,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f422_id_tipo_docto",
      "start": 22,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f422_consec_docto",
      "start": 25,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f422_nro_registro",
      "start": 33,
      "size": 10,
      "kind": "number"
    },
    {
      "name": "f422_orden",
      "start": 43,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "f422_ind_tipo_dscto",
      "start": 45,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f422_tasa",
      "start": 46,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f422_vlr_uni",
      "start": 54,
      "size": 20,
      "kind": "number",
      "decimals": 15
    },
    {
      "name": "f422_id_dscto",
      "start": 74,
      "size": 5,
      "kind": "number"
    }
  ],
  "header9": [
    {
      "name": "F_NUMERO-REG",
      "start": 1,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "F_TIPO-REG",
      "start": 8,
      "size": 4,
      "kind": "number"
    },
    {
      "name": "F_SUBTIPO-REG",
      "start": 12,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_VERSION-REG",
      "start": 14,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_CIA",
      "start": 16,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "F_LIQUIDA_IMPUESTO",
      "start": 19,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "F_CONSEC_AUTO_REG",
      "start": 20,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_co",
      "start": 21,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_tipo_docto",
      "start": 24,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_consec_docto",
      "start": 27,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f420_fecha",
      "start": 35,
      "size": 8,
      "kind": "text"
    },
    {
      "name": "f420_id_concepto",
      "start": 43,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_grupo_clase_docto",
      "start": 46,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_clase_docto",
      "start": 49,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_ind_estado",
      "start": 52,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_ind_impresion",
      "start": 53,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_tercero_sol_comp",
      "start": 54,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_tercero_prov",
      "start": 69,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_sucursal_prov",
      "start": 84,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_cond_pago",
      "start": 87,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_ind_tasa",
      "start": 90,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_moneda_docto",
      "start": 91,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_moneda_conv",
      "start": 94,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_conv",
      "start": 97,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_id_moneda_local",
      "start": 110,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_local",
      "start": 113,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_tasa_dscto_global1",
      "start": 126,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_tasa_dscto_global2",
      "start": 134,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_notas",
      "start": 142,
      "size": 255,
      "kind": "text"
    },
    {
      "name": "F_IND_CONTACTO",
      "start": 397,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f419_contacto",
      "start": 398,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f419_direccion1",
      "start": 448,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion2",
      "start": 488,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion3",
      "start": 528,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_id_pais",
      "start": 568,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_depto",
      "start": 571,
      "size": 2,
      "kind": "text"
    },
    {
      "name": "f419_id_ciudad",
      "start": 573,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_barrio",
      "start": 576,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_telefono",
      "start": 616,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_fax",
      "start": 636,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_cod_postal",
      "start": 656,
      "size": 10,
      "kind": "text"
    },
    {
      "name": "f419_email",
      "start": 666,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f420_num_docto_referencia",
      "start": 716,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_mandato",
      "start": 731,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_tercero_solicit",
      "start": 746,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_proyecto",
      "start": 761,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_co_cto",
      "start": 776,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_tipo_docto_cto",
      "start": 779,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_consec_docto_cto",
      "start": 782,
      "size": 8,
      "kind": "number"
    }
  ],
  "header7": [
    {
      "name": "F_NUMERO-REG",
      "start": 1,
      "size": 7,
      "kind": "number"
    },
    {
      "name": "F_TIPO-REG",
      "start": 8,
      "size": 4,
      "kind": "number"
    },
    {
      "name": "F_SUBTIPO-REG",
      "start": 12,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_VERSION-REG",
      "start": 14,
      "size": 2,
      "kind": "number"
    },
    {
      "name": "F_CIA",
      "start": 16,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "F_LIQUIDA_IMPUESTO",
      "start": 19,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "F_CONSEC_AUTO_REG",
      "start": 20,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_co",
      "start": 21,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_tipo_docto",
      "start": 24,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_consec_docto",
      "start": 27,
      "size": 8,
      "kind": "number"
    },
    {
      "name": "f420_fecha",
      "start": 35,
      "size": 8,
      "kind": "text"
    },
    {
      "name": "f420_id_concepto",
      "start": 43,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_grupo_clase_docto",
      "start": 46,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_id_clase_docto",
      "start": 49,
      "size": 3,
      "kind": "number"
    },
    {
      "name": "f420_ind_estado",
      "start": 52,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_ind_impresion",
      "start": 53,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_tercero_sol_comp",
      "start": 54,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_tercero_prov",
      "start": 69,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_sucursal_prov",
      "start": 84,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_cond_pago",
      "start": 87,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_ind_tasa",
      "start": 90,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_moneda_docto",
      "start": 91,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_id_moneda_conv",
      "start": 94,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_conv",
      "start": 97,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_id_moneda_local",
      "start": 110,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f420_tasa_local",
      "start": 113,
      "size": 13,
      "kind": "number",
      "decimals": 8
    },
    {
      "name": "f420_tasa_dscto_global1",
      "start": 126,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_tasa_dscto_global2",
      "start": 134,
      "size": 8,
      "kind": "number",
      "decimals": 3
    },
    {
      "name": "f420_notas",
      "start": 142,
      "size": 255,
      "kind": "text"
    },
    {
      "name": "F_IND_CONTACTO",
      "start": 397,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f419_contacto",
      "start": 398,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f419_direccion1",
      "start": 448,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion2",
      "start": 488,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_direccion3",
      "start": 528,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_id_pais",
      "start": 568,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_depto",
      "start": 571,
      "size": 2,
      "kind": "text"
    },
    {
      "name": "f419_id_ciudad",
      "start": 573,
      "size": 3,
      "kind": "text"
    },
    {
      "name": "f419_id_barrio",
      "start": 576,
      "size": 40,
      "kind": "text"
    },
    {
      "name": "f419_telefono",
      "start": 616,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_fax",
      "start": 636,
      "size": 20,
      "kind": "text"
    },
    {
      "name": "f419_cod_postal",
      "start": 656,
      "size": 10,
      "kind": "text"
    },
    {
      "name": "f419_email",
      "start": 666,
      "size": 50,
      "kind": "text"
    },
    {
      "name": "f420_num_docto_referencia",
      "start": 716,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_id_mandato",
      "start": 731,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_ind_consignacion",
      "start": 746,
      "size": 1,
      "kind": "number"
    },
    {
      "name": "f420_id_tercero_solicit",
      "start": 747,
      "size": 15,
      "kind": "text"
    },
    {
      "name": "f420_ind_importacion",
      "start": 762,
      "size": 1,
      "kind": "text"
    },
    {
      "name": "f420_id_proyecto",
      "start": 763,
      "size": 15,
      "kind": "text"
    }
  ]
};
