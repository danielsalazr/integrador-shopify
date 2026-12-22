# Anexo de pedidos 255990

Fuente: definición aportada por el usuario el 2026-11-12 para API_v1_Ventas_Comercial_PedidoVenta_DescuentoImpuesto. Se consolidan nombres repetidos y bloques de cabecera que llegaron intercalados con el movimiento. No se atribuyen posiciones a campos cuyo detalle quedó incompleto.

El anexo describe el registro plano que produce Conecta. El JSON personalizado probado tiene menos propiedades porque parte de los valores proviene del diseño del conector. Los campos documentados en el plano no se convierten automáticamente en nuevos campos obligatorios del JSON reducido.

## Registros

| Sección | Tipo | Subtipo | Versión | Datos |
|---|---|---|---|---|
| Inicial | 0000 | 00 | 01 | F_CIA |
| Pedidos | 430 | 00 | 02 | Cabecera, identificador de sección 850942 |
| Movto Pedidos comercial | 431 | 00 | 04 | Movimiento, identificador de sección 850943 |
| Descuentos | 432 | 00 | 01 | Descuento por línea |
| Impuestos | 433 | 00 | 01 | Impuesto por línea |
| Final | 9999 | 00 | 01 | F_CIA |

Campos comunes del plano: número de registro, inicio 1 y longitud 7; tipo, inicio 8 y longitud 4; subtipo, inicio 12 y longitud 2; versión, inicio 14 y longitud 2; compañía, inicio 16 y longitud 3. En el texto se alternan guiones y guiones bajos para algunos nombres técnicos. El JSON exitoso incluyó F_CIA=001 en Inicial y Final.

## Cabecera

| Campo | Inicio | Longitud | Regla |
|---|---:|---:|---|
| F_LIQUIDA_IMPUESTO | 19 | 1 | 0 respeta impuestos enviados, 1 calcula según sistema; excepción para paquetes |
| F_CONSEC_AUTO_REG | 20 | 1 | 0 manual, 1 automático |
| F_IND_CONTACTO | 21 | 1 | 0 usa datos enviados, 1 lee contacto del punto de envío |
| f430_id_co | 22 | 3 | Centro de operación |
| f430_id_tipo_docto | 25 | 3 | Tipo documental |
| f430_consec_docto | 28 | 8 | Consecutivo |
| f430_id_fecha | 36 | 8 | AAAAMMDD |
| f430_id_clase_docto | 44 | 3 | 502 directo, 506 no facturable |
| f430_ind_estado | 47 | 1 | 0 elaboración, 1 aprobado cartera, 2 aprobado, 9 anulado |
| f430_ind_backorder | 48 | 1 | Valores 0 a 5 |
| f430_id_tercero_fact | 49 | 15 | Cliente de facturación |
| f430_id_sucursal_fact | 64 | 3 | Sucursal de facturación |
| f430_id_tercero_rem | 67 | 15 | Cliente de despacho |
| f430_id_sucursal_rem | 82 | 3 | Sucursal de despacho |
| f430_id_tipo_cli_fact | 85 | 4 | Vacío toma el tipo del cliente |
| f430_id_co_fact | 89 | 3 | Centro de factura |
| f430_fecha_entrega | 92 | 8 | AAAAMMDD |
| f430_num_dias_entrega | 100 | 3 | Días previstos |
| f430_num_docto_referencia | 103 | 15 | O.C.; la prueba detectó rechazo de duplicados |
| f430_referencia | 118 | 10 | Referencia de identificación |
| f430_id_moneda_docto | 138 | 3 | Moneda del documento |
| f430_id_moneda_conv | 141 | 3 | Moneda base |
| f430_tasa_conv | 144 | 13 | 8 enteros y 4 decimales |
| f430_id_moneda_local | 157 | 3 | Moneda local |
| f430_tasa_local | 160 | 13 | 8 enteros y 4 decimales |
| f430_ind_impresion | 176 | 1 | 0 sin imprimir, 1 impreso |
| f430_notas | 177 | 2000 | Observaciones |
| f430_id_punto_envio | 2192 | 3 | Punto de envío |
| f430_id_tercero_vendedor | 2195 | 15 | Vacío toma vendedor del cliente |
| f419_contacto | 2210 | 50 | Obligatorio con F_IND_CONTACTO=0 |
| f419_direccion1 | 2260 | 40 | Obligatorio con F_IND_CONTACTO=0 |
| f419_direccion2 | 2300 | 40 | Opcional |
| f419_direccion3 | 2340 | 40 | Opcional |
| f419_id_pais | 2380 | 3 | Maestro país |
| f419_id_depto | 2383 | 2 | Dependiente de contacto y país |
| f419_id_ciudad | 2385 | 3 | Dependiente de contacto y departamento |
| f419_id_barrio | 2388 | 40 | Opcional |
| f419_telefono | 2428 | 20 | Opcional |
| f419_fax | 2448 | 20 | Opcional |
| f419_cod_postal | 2468 | 10 | Opcional |
| f419_email | 2478 | 50 | Opcional |

El anexo recibido no detalla f430_id_cond_pago ni f430_id_cargue, aunque están en el JSON personalizado. Tampoco identifica el campo de posiciones 2528–2529 que produjo error en el primer intento del conector estándar. Esos puntos quedan PENDIENTES.

Backorder de cabecera: 0 despacha disponible y deja pendiente; 1 despacha disponible y cancela el resto; 2 despacha líneas completas y deja pendientes; 3 despacha líneas completas y cancela el resto; 4 exige pedido completo; 5 define por línea.

## Movimientos

| Campo | Inicio | Longitud | Regla |
|---|---:|---:|---|
| f431_id_co | 19 | 3 | Centro del documento |
| f431_id_tipo_docto | 22 | 3 | Tipo del pedido |
| f431_consec_docto | 25 | 8 | Consecutivo del pedido |
| f431_nro_registro | 33 | 10 | Número de línea |
| f431_id_item | 43 | 7 | Uno entre ítem, referencia o barcode |
| f431_referencia_item | 50 | 50 | Identificación alternativa |
| f431_codigo_barras | 100 | 20 | Identificación alternativa |
| f431_id_ext1_detalle | 120 | 20 | Si el ítem maneja extensión 1 |
| f431_id_ext2_detalle | 140 | 20 | Si el ítem maneja extensión 2 |
| f431_id_bodega | 160 | 5 | Maestro de bodegas |
| f431_id_concepto | 165 | 3 | 501 venta, 502 devolución, 511 remisión no facturable |
| f431_id_motivo | 168 | 2 | Maestro de motivos |
| f431_ind_obsequio | 170 | 1 | 0 no, 1 sí |
| f431_id_co_movto | 171 | 3 | Centro del movimiento |
| f431_id_un_movto | 174 | 20 | Vacío permite cálculo del sistema |
| f431_id_ccosto_movto | 194 | 15 | Obligatorio si lo exige la cuenta |
| f431_id_proyecto | 209 | 15 | Opcional |
| f431_fecha_entrega | 224 | 8 | AAAAMMDD |
| f431_num_dias_entrega | 232 | 3 | Días previstos |
| f431_id_lista_precio | 235 | 3 | Requerida si indicador de precio es 1 o 2 |
| f431_id_unidad_medida | 238 | 4 | Unidad de captura |
| f431_cant_pedida_base | 242 | 20 | 15 enteros y 4 decimales |
| f431_cant2_pedida | 262 | 20 | Si usa unidad adicional |
| f431_precio_unitario | 282 | 20 | 15 enteros y 4 decimales |
| f431_ind_impto_asumido | 302 | 1 | 0 no liquida, 1 compañía, 2 cliente; depende del motivo |
| f431_notas | 303 | 255 | Notas de línea |
| f431_detalle | 558 | 2000 | Descripción |
| f431_ind_backorder | 2558 | 1 | 0 disponible/resto pendiente, 1 disponible/resto cancelado, 5 por línea |
| f431_ind_precio | 2559 | 1 | 0 lista cliente, 1 lista enviada, 2 precio enviado |
| f431_id_punto_envio | 2560 | 3 | Depende de parámetros comerciales del cliente |

Cuando la cabecera tiene backorder distinto de 5, el movimiento debe llevar 5. Con indicador de precio 2, el precio debe ser positivo salvo obsequio. La equivalencia UND y las conversiones de MT siguen las reglas del proyecto, sin inferir factor de rollos.

Para preservar el precio vendido en Shopify se propone utilizar f431_ind_precio=2 y lista 001. Esa elección comercial debe confirmarse junto con precios con/sin impuestos y descuentos del ecommerce.

## Descuentos

Claves de enlace: f430_id_co (19,3), f430_id_tipo_docto (22,3), f430_consec_docto (25,8), f431_nro_registro (33,10).

| Campo | Inicio | Longitud | Regla |
|---|---:|---:|---|
| f432_orden | 43 | 2 | Consecutivo entre 1 y 9 por tipo |
| f432_ind_tipo_dscto | 45 | 1 | 1 descuento por línea |
| f432_tasa | 46 | 8 | 3 enteros y 4 decimales; cero si hay valor unitario |
| f432_vlr_uni | 54 | 20 | 15 enteros y 4 decimales; cero si hay tasa |

## Impuestos

Claves de enlace: F430_ID_CO (19,3), F430_ID_TIPO_DOCTO (22,3), F430_CONSEC_DOCTO (25,8), F431_NRO_REGISTRO (33,10).

| Campo | Inicio | Longitud | Regla |
|---|---:|---:|---|
| F433_ID_LLAVE_IMPUESTO | 43 | 4 | Maestro de impuestos |
| F433_PORCENTAJE_BASE | 47 | 8 | 3 enteros y 4 decimales; cero si hay valor unitario |
| F433_TASA | 55 | 8 | 3 enteros y 4 decimales; cero si hay valor unitario |
| F433_VLR_UNI | 63 | 20 | 15 enteros y 4 decimales; cero si hay tasa |
| F433_IND_DESCONTABLE | 83 | 1 | 0 no, 1 sí |
| F433_IND_ACCION | 84 | 1 | 0 no aplica, 1 aumenta CxP, 2 disminuye CxP, 3 aplica/contabiliza sin afectar CxP, 4 aplica sin contabilizar ni afectar CxP |
| F433_IND_CALCULO | 85 | 1 | 1 tasa, 2 valor |
| F433_ID_LLAVE_IMPUESTO_DESC | 86 | 4 | Requerida si descontable=1 |
| F433_PORCENTAJE_BASE_DESC | 90 | 8 | Positivo si descontable=1 |
| F433_TASA_DESC | 98 | 8 | Positivo si descontable=1 |
| F433_PORC_IMP_VALOR_DESC | 106 | 8 | Positivo si descontable=1 |

## Alcance de validación implementado

El integrador valida los campos presentes contra longitudes, formatos decimales, indicadores y dependencias documentadas. Conserva el JSON reducido que ya fue aceptado por el documento personalizado. Los decimales se manejan como texto, hasta la precisión documentada; no se truncan ni redondean silenciosamente. El anexo muestra relleno a la izquierda para el plano, mientras el JSON reducido probado admitió tasas sin ese relleno.

El piloto admite hasta 100 movimientos y requiere ítem/extensiones, cantidades y precio positivos. La prueba #1002 validó registros 0 y 1 y la omisión completa de Descuentos cuando la venta carece de ellos. Una sección vacía todavía activa validaciones de Conecta. Identificación alternativa por referencia/barcode, obsequios, múltiples descuentos/impuestos por movimiento y unidad adicional siguen PENDIENTES como ampliación funcional.

El pedido de referencia QA26111206 tuvo respuesta de importación exitosa. El JSON reducido enviado omitió los indicadores técnicos de precio y liquidación de impuestos. Debe comprobarse en Siesa QA el precio final, descuentos, base, IVA y total para conocer los valores efectivos configurados en Conecta.
