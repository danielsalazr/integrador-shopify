# Compras a sellers después de confirmar despacho

> Estado de traspaso revisado el 2026-12-22. El bloqueo de calendario registrado durante la investigacion no es el estado final: el usuario resolvio permisos y se validaron OCN-35715 con descuento global 30% y CRN-42286. No ajustar calendario como solucion automatica. Automatizacion financiera integral sigue pendiente de fuentes HTTP/conciliacion; ver ENTRADAS_DESDE_OC.md y TRASPASO_PROYECTO.md.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

Implementación iniciada el 2026-11-12 por solicitud del usuario. La compra será una O.C. al seller, por todas las unidades despachadas, con descuento parametrizable inicialmente 30%. Entrada desde O.C. implementada y probada el 2026-11-13 por Conecta JSON; ver `ENTRADAS_DESDE_OC.md`.

## Implementación

Módulo NestJS purchases, cliente erp-purchases, PurchasesWorker y migraciones 014/015. Al confirmar despacho, ShipmentService registra en la misma transacción un trabajo único por pedido. Confirmaciones repetidas y actualizaciones de evidencias no duplican la compra. El descuento se congela en ese trabajo.

Pantalla Angular Operación → Compras a sellers, ruta /operations/purchases, permite editar el porcentaje y activar el envío automático. La programación inicia desactivada. Se conserva una cola durable; los pedidos sin fuente comercial quedan awaiting_source.

La fuente vincula explícitamente pedido local, venta Siesa aceptada, proveedor, sucursal, comprador, solicitante y parámetros de O.C. La API verifica referencias y cantidades contra todas las líneas del pedido. Ese registro se hace mediante POST /api/operations/seller-purchases/sources. No hay SQL Server en NestJS.

Porcentaje interpretado para esta prueba sobre el precio unitario de venta antes de IVA. Se conserva el precio original en 421. Desde el 2026-11-13 se envía un único descuento global en 420; la validación real mostró que los 422 del generador anterior no quedaron registrados, aunque WSUNOEE respondió sin errores. Para el #1002: bruto 90744 COP, descuento estimado 27223.20 COP, base estimada 63520.80 COP antes de impuestos/redondeos de Siesa. Resultado real corregido: descuento 27224, base 63520, IVA 12069 y total 75589 COP.

## Conector y transporte QA

Fuente del layout: apps/Imp-UnoEE-Docto Solicitudes, O.C. y contratos comercial.xls. O.C. requiere concepto 401, grupo 402 y clase 404.

Las pruebas del ERP rechazaron cabecera V10 para clase 404 y exigieron clase 401. Cabecera V9 exigió referencia a contrato. La cabecera V7 corresponde a la O.C. general y pasó esas validaciones; se usa con movimiento V10 y descuento V2. Longitudes 777/3152/78, más inicial y final de 18 caracteres.

El XML Importar utiliza NombreConexion UnoEE_EkaCorporacion_Pruebas2. Credenciales XML leídas de los scripts autorizados de eureka-suggested-order y guardadas en .env privado. No se persiste XML con credenciales en tablas ni archivos públicos.

Relay ERP local separado en 127.0.0.1:9002, ruta POST /v1/suggested/order. Proceso iniciado con SOAP habilitado y URL explícita https://wsekacorpru.siesacloud.com:8043/wsunoee/wsunoee.asmx. El puerto 8042 es productivo y está excluido del cliente QA. El proceso QA utiliza configuración privada de pruebas. No se modificó el repositorio ERP; su cambio preexistente en gradle.properties se conserva.

El controlador ERP imprime el XML recibido. El proceso QA se ejecuta con filtro de salida que sustituye ese bloque antes de guardarlo. La respuesta se redacta antes de persistirla.

HTTP 201 del relay no acredita éxito en Siesa. Se inspeccionan los f_detalle del diffgram: los errores se marcan rejected. Respuestas sin errores quedan submitted para conciliación. Timeouts quedan uncertain y nunca se reenvían automáticamente.

## Prueba manual autorizada del #1002

El pedido local 59b70507-f42d-4e72-af04-1f2cb5213ecb está asignado a Bombay y todavía no tiene despacho confirmado. Se preparó una prueba manual de la O.C., sin declarar un despacho ficticio. La confirmación posterior no creará otra compra para ese mismo pedido.

Trabajo ff861989-ffa8-4bb0-9631-1d0d33d2cc89, referencia SC1002, proveedor Bombay sucursal 100 confirmado en t200/t202. Comprador y solicitante tomados de O.C. reales de QA. El proveedor no tenía condición de pago; se usó 01C para el piloto, documentado al usuario.

Bodega corregida a 104 por indicación expresa del usuario. Se comprobó que está activa y corresponde a instalación 001 y centro 001.

Rechazos y revisiones guardados en seller_purchase_audit, incluyendo fuente y respuesta anteriores. Solo se permite revisar un rechazo explícito después de que operación confirme ausencia del documento en QA. Antes de las correcciones se consultó t420 por SC1002, siempre con resultado cero.

## Antecedente de fecha y permisos, resuelto por el usuario

El usuario identificó y corrigió permisos del usuario WSUNOEE. Las pruebas posteriores del 2026-11-13 ya crean O.C. con la fecha actual; las observaciones de calendario siguientes son antecedentes del diagnóstico, no un bloqueo vigente. No se aplicaron cambios SQL al calendario.

El XML enviaba 20261112 en cabecera y movimientos. WSUNOEE respondió «La fecha del documento no está hábil para compra. Tipo calendario: S».

En la conexión QA facilitada, t100 para compañía 1 configura calendario S. t081 no contiene 2026 para instalación 001: S llega a 2021 y M a 2019.

El usuario autorizó un ajuste excepcional exclusivamente en QA para crear/habilitar 20261112 en calendario S e instalación 001. La transacción fue rechazada y revertida. La cuenta SQL tiene SELECT=1, INSERT=0 y UPDATE=0 sobre t081. No se cambió el calendario.

El usuario informó que en la pantalla veía días habilitados. Se revalidó el envío con fecha 20261112 y bodega 104: persistió el rechazo del calendario. Debe contrastarse el ambiente y la selección de calendario/instalación/fecha en la interfaz.

Por solicitud posterior, se intentó 20261021, fecha de una O.C. existente en QA, conservando bodega 104 y descuento 30%. WSUNOEE rechazó ahora «La fecha del documento debe ser igual a la fecha del sistema». SQL GETDATE confirmó 2026-11-12. Esta validación de fecha impide concluir si el calendario habría aceptado el día de octubre.

El trabajo original quedó rejected, fuente con documentDate=20261021 y warehouse=104, sin O.C. con referencia SC1002. Se conserva ese historial. Las pruebas adicionales autorizadas posteriores usan referencias distintas y se vinculan mediante auditoría, sin desactivar la unicidad de compra por pedido ni fingir un despacho.

## Comprobaciones y pendientes

60 pruebas unitarias y 10 de integración de compras/despachos aprobadas antes del ajuste de fecha. El cambio de fecha histórica/bodega tiene prueba focalizada aprobada. Angular compiló y la aplicación corre en puerto 4210; API 3010 y relay QA 9002.

## Prueba QA del 2026-11-13

Usuario autorizó repetir la compra aun existiendo otra igual. Se generó 001-OCN-35714, referencia SC1002R1113, y se descubrió que el 30% no quedó registrado. Esa O.C. se dejó sin entrada; no se anuló ni modificó automáticamente.

Tras corregir el generador a descuento global, se creó 001-OCN-35715, referencia SC1002D1113, aprobada, proveedor y sucursal 100 verificados, 12 y 24 UND del ítem 38321, bodega 104. Descuento global 30% comprobado en cabecera y movimientos, con total 75589 COP.

Desde NestJS se preparó y envió una sola entrada por el conector Conecta 142948: 001-CRN-42286. Se verificaron t350/t451/t470 y cantidades recibidas en t421: 36 UND, bodega 104, vínculo a las dos líneas de OCN-35715, mismos importes, descuento e IVA, sin doble descuento. El registro quedó confirmed y auditado en PostgreSQL. SQL de comprobación usado exclusivamente en el laboratorio aislado.

Sigue pendiente activar la automatización completa: obtener y conciliar documentos/pendientes mediante una interfaz HTTP real. No se publicó inventario Shopify como parte de esta prueba. Operación → Compras a sellers muestra las entradas y su documento verificado.
