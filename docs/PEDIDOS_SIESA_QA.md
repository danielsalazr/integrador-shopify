# Creación manual de pedidos Siesa desde el integrador

Implementada el 2026-11-12 por autorización del usuario. NestJS consume directamente Conecta. No depende del microservicio ERP para la escritura.

## Contrato y alcance

Destino validado del piloto: serviciosqa.siesacloud.com, ruta /api/siesa/v3/conectoresimportarestandar, idCompania 7410, idDocumento 187633 y nombreDocumento API_v1_Ventas_Comercial_PedidoVenta_DescuentoImpuesto.

Cliente en src/integrations/conekta/conekta-orders.client.ts. Credenciales privadas mediante CONEKTA_CONNI_TOKEN, CONEKTA_CLIENT_ID y CONEKTA_CONNI_KEY. Se envían como conniToken, client_id y ConniKey. CONEKTA_ORDER_URL vacío selecciona el endpoint indicado; este piloto comprueba que el valor coincida exactamente con QA.

La política conserva claves, decimales textuales y códigos con ceros iniciales. Valida compañía, fechas, documentos enlazados, referencia, precio/cantidad positivos y tasas de descuento/impuesto. Admite una cabecera y hasta 100 movimientos, con hasta un descuento y un impuesto por movimiento. Las líneas se enlazan por registro único; descuentos omitidos conservan esa ausencia en el envío. El mapeo automático general desde Shopify sigue PENDIENTE; el #1002 se preparó y verificó manualmente usando sus equivalencias reales.

Desde el 2026-11-13, por decisión del usuario, los nuevos pedidos de venta usan bodega **104** en todas sus líneas. Se parametriza con `SIESA_ORDER_WAREHOUSE` en `apps/api/.env` (valor predeterminado 104). La API aplica esta bodega al preparar la vista previa, aunque el JSON manual traiga otra; payload, resumen y hash persistidos reflejan el destino efectivo. No equivale al grupo TOC ni a la lista de precios 001.

Los documentos existentes y sus capturas permanecen intactos. Una vista previa de otra bodega no se puede ejecutar después del cambio de configuración: debe revisarse y prepararse un nuevo intento con referencia/sourceKey nuevos. No se reenvían documentos aceptados. Las menciones a bodega 001 en las pruebas históricas siguientes describen lo efectivamente ejecutado antes de esta decisión.

## Operación autenticada

- POST /api/operations/siesa-orders/preview recibe sourceKey y payload.
- GET /api/operations/siesa-orders/:id consulta el intento privado, payload y respuesta.
- POST /api/operations/siesa-orders/:id/execute recibe confirmedReference y envía la vista previa persistida.

Acceso exclusivo de operación, sesión local y CSRF. Las credenciales permanecen en backend. El contenido comercial y la respuesta requieren acceso autorizado. Esta fase se opera por API; no incluye nueva pantalla Angular.

## Persistencia y resultados

Migración 013_siesa_order_attempts.sql. Claves únicas por sourceKey y referencia externa, huella de contenido y auditoría por actor. Las solicitudes concurrentes adquieren un único derecho de envío. La persistencia local impide repetir el mismo intento desde esta aplicación; Siesa aún no tiene una garantía de idempotencia remota comprobada.

Estados preview, sending, accepted, requires_review y uncertain. Se persiste sending antes de invocar el POST. Un timeout o fallo de lectura se conserva como uncertain; un reinicio en sending mantiene el bloqueo de nuevos envíos. No hay reenvío automático, incluso ante errores HTTP o códigos de negocio.

accepted significa HTTP exitoso y codigo=0. El usuario debe comprobar el documento en Siesa QA, cuya base es distinta de la conexión SQL histórica. requires_review conserva la respuesta de negocio o HTTP para inspección. La respuesta privada se guarda y se redactan los tres secretos si el servicio los devuelve.

## Prueba autorizada

Se eligió el ejemplo suministrado por el usuario: 500 UND de 38321/012/00001, bodega 001, precio 2200, descuento 12% e impuesto 19%, cliente/sucursales del ejemplo en payload privado. Fecha 20261112. Se asignó referencia de prueba QA-261112-01 para identificarlo; no corresponde al pedido Shopify #1002.

Payload, vista previa y respuesta en archivos ignorados de apps/api/artifacts. No se consulta la base histórica para declarar que el documento existe en QA.

Intento real 29c13564-8773-4054-ace7-af26e1feee57, enviado el 2026-11-12 a las 14:39:02 America/Bogota. Conecta respondió HTTP 400, codigo 1 y mensaje «Error al importar el plano». Estado local requires_review. No se volvió a enviar.

Errores del registro 430, versión 2, línea 2:

- Posiciones 2528–2529: dato obligatorio vacío y debe ser numérico.
- Posiciones 144–157 y 160–173: se recibió OP00000001.00 donde se esperaba un dato numérico.

No se ha identificado el nombre de los campos de esas posiciones en el diseño específico del documento 187633. PENDIENTE obtener su anexo o JSON actual del Documentador y contrastar el formato. No se sustituye el endpoint por el documento 255990 del ERP existente.

El Documentador de Conecta permite consultar el anexo por sección y el detalle de campos. Fuente consultada para localizar el diseño, sin extrapolar nombres de campos: [Guía del módulo de conectividad](https://interfaces-y-soluciones-interno.github.io/Documentacion/si_mc_guia.html).

Pruebas nuevas: tres unitarias para política, identidad/ceros y cliente HTTP, y tres de integración con mocks para persistencia, concurrencia, ambigüedad, permisos y conflictos. Todas aprobadas antes del envío real.

## Contraste con JSON reducido de creación

El usuario compartió después un JSON con cuatro secciones y campos comerciales. Se preparó y ejecutó una segunda prueba con ese formato, manteniendo los valores comerciales y usando referencia QA-261112-02. Intento b1bdb11e-8aad-4db3-9867-1c24c41cb5c6, enviado el 2026-11-12 a las 17:09:31 America/Bogota.

Resultado HTTP 400, codigo 1, «Error en la Estructura». El documento 187633 exigió explícitamente Inicial y Final, F_CIA y campos técnicos de centro, consecutivo, clase, monedas/tasas y controles en cabecera y detalles. La respuesta completa quedó privada en artifacts/siesa-order-result-qa-261112-02.json.

Esta evidencia acredita que el JSON reducido no coincide con el contrato efectivo del endpoint estándar 187633. Se conserva una copia ficticia como test/fixtures/siesa-order-create-template.json y una prueba impide aceptarlo como payload completo de ese endpoint. La validación de ejecución conserva las secciones técnicas exigidas por la respuesta real. Los datos recibidos se mantienen en el JSON de transporte y se ordenan solo para calcular su huella.

PENDIENTE que el usuario confirme el endpoint/documento al que corresponde ese JSON reducido o aporte el anexo completo del 187633. No se envió a otro documento por suposición. Ambos intentos quedaron para revisión.

## Documento personalizado 255990

Confirmación posterior del usuario: el JSON reducido corresponde al documento 255990; aportó además los registros Inicial y Final con campo de compañía. El integrador admite ahora ese destino exacto, siguiendo la ruta existente en ConnektaOrderUseCase: /api/siesa/v3.1/conectoresimportar, idCompania 7410, idSistema 7410 e idDocumento 255990.

CONEKTA_ORDER_URL selecciona explícitamente uno de los dos contratos conocidos. Cada intento conserva su destino; cambiar la configuración no permite enviar una vista previa preparada para otro endpoint. El contrato personalizado admite el JSON comercial reducido con Inicial y Final. Para esta prueba se envía F_CIA como texto 001 en ambos registros. El centro operativo no se incluye en ese JSON reducido y depende de la configuración del documento en Conecta; debe contrastarse en QA.

Intento 49b50974-bc88-4f81-aead-3c31c4911d3b, referencia QA-261112-03, enviado a las 17:14:40. HTTP 400, codigo 1: la referencia supera la longitud máxima 10. Se incorporó ese límite a la validación del contrato personalizado.

Se preparó una prueba corregida con referencia QA26111204 y el mismo contenido comercial. Su resultado queda en artifacts/siesa-order-result-qa-261112-04.json. Los errores estructurales anteriores se conservan para auditoría.

La prueba QA26111204 fue rechazada por O.C. duplicada: el valor 992 del ejemplo ya existía. Se cambió a una O.C. de prueba identificable. La prueba QA26111205 con O.C. 26111205 fue rechazada por lista de precios inexistente; el campo recibido en el ejemplo estaba vacío.

Se preparó QA26111206 con O.C. 26111206 y lista de precios 001, valor confirmado para el piloto. Se conservan fecha, cliente/sucursales, cantidad, precio, descuento, impuesto y bodega 001. Los intentos con referencias diferentes responden a errores de negocio explícitos y tienen registros independientes; no se reintentaron solicitudes ambiguas.

**Resultado exitoso recibido:** intento 480068b3-3c18-431f-8fab-2a6ea55b4cf3, enviado el 2026-11-12 a las 17:16:51 America/Bogota. HTTP 200, codigo 0, detalle «Importacion exitosa», mensaje «Transacción Exitosa». El integrador conserva estado accepted. La respuesta no contiene número documental; el usuario debe validar el pedido en Siesa QA mediante referencia QA26111206 y O.C. 26111206.

Comprobaciones aprobadas: 55 pruebas unitarias y tres de integración para el consumo persistente, además de compilación y prueba focalizada del límite de referencia. La consulta y verificación de efectos en compromiso de stock y liquidación del documento QA siguen pendientes del usuario.

Anexo completo recibido después de la prueba: ver `ANEXO_PEDIDOS_255990.md`. Se reforzó la validación de los campos presentes del contrato personalizado con longitudes, formatos de tasas/importes e interdependencias. El JSON aceptado omitía f431_ind_precio y F_LIQUIDA_IMPUESTO; los valores efectivos provienen del diseño del conector y deben contrastarse en QA antes de transformar pedidos Shopify automáticamente.

Verificación posterior al anexo: 56 pruebas unitarias y tres de integración aprobadas. El payload de QA26111206 supera la validación reforzada y conserva su hash. La incorporación del anexo no ejecutó nuevas creaciones en Siesa.

Validación SQL QA autorizada después: la referencia QA26111206 corresponde al documento 001-PC-222933, estado 1. Las líneas confirman cantidad 500, precio 2200, bruto 1100000, descuento 132000, impuesto 183920, neto 1151920 COP y compromiso cero. La consulta se ejecutó desde el laboratorio con la conexión privada de pruebas y VPN.

Preparación de Shopify #1002: captura completa con dos variantes del ítem 38321, cantidades 12 y 24; precios 2636 y 2463 COP. Total Shopify 90744 COP, sin descuentos, impuestos ni flete. El usuario confirmó después crear a nombre de Bombay, sucursal 100, y permitir que Siesa liquide IVA con un total diferente.

## Shopify #1002 creado y verificado en QA

Documento **001-PC-222934**, referencia **SHOP1002D**, O.C. **SHOP1002**, sucursales de facturación y despacho **100**, condición de pago **45C** tomada de t201, bodega **001**. Se comprobó el tercero por código de t200 y las variantes por t121/t120. Son datos de la base de pruebas, consultados desde el laboratorio SQL.

| Ítem | Extensión 1 | Color | Cantidad | Precio unitario | Bruto | IVA Siesa | Neto |
|---|---|---|---:|---:|---:|---:|---:|
| 38321 | 055 | 00006 | 12 | 2636 | 31632 | 6010 | 37642 |
| 38321 | 045 | 00002 | 24 | 2463 | 59112 | 11231 | 70343 |

Total base 90744 COP, descuentos cero, IVA liquidado 17241 COP, total **107985 COP**. Los valores de IVA se verificaron en t431 y reflejan el redondeo de Siesa. Estado de cabecera 2 (aprobado), cantidad comprometida cero.

Se envió f431_ind_precio=2, lista 001 y F_LIQUIDA_IMPUESTO=1. Los impuestos se enlazaron a los registros de movimiento 0 y 1 con tasa 19. La importación confirmó HTTP 200 y codigo 0 el 2026-11-12 a las 17:42:24 America/Bogota. Intento exitoso 561c9a6f-43da-43b6-b3c8-d0f7cd801d0f.

Correcciones verificadas antes del éxito:

- SHOP1002 fue rechazado porque el punto de envío 001 está inactivo para Bombay/100. t215 confirmó un único punto activo, 000, que se usó en el documento final.
- SHOP1002B fue rechazado por descuentos con tasa y valor cero. No se añadieron descuentos a la compra.
- SHOP1002C fue rechazado porque la sección Descuentos vacía seguía disparando validación de campos. El envío exitoso omitió completamente esa sección.

Cada rechazo explícito tiene un intento separado y referencia propia. La O.C. enlaza el documento al pedido Shopify, y las claves de origen contienen el identificador de tienda y pedido. Las respuestas privadas quedan en apps/api/artifacts/siesa-order-result-shop1002*.json. Las lecturas QA se guardan en tools/siesa-query-lab/.private/results/qa-shopify-1002-*.json.

Verificación de código: 57 pruebas unitarias y cuatro de integración aprobadas, incluidos dos movimientos, enlaces huérfanos/duplicados, validación de la segunda línea, ausencia de descuentos, persistencia y bloqueo de reenvíos. El microservicio ERP y los maestros comerciales de Siesa permanecen fuera de estos cambios.
