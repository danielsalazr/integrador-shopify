# Compromiso, remisión interna y factura de ventas de sellers

Implementación iniciada el 2026-11-13 en NestJS, usando como referencia el código existente de `Aurora/aurora wms outbound`. No se modificaron Aurora ni eureka-erp-integration. El integrador continúa sin SQL Server; las comprobaciones SQL del piloto se ejecutan únicamente desde `tools/siesa-query-lab`.

## Decisiones y alcance

Nuevo pedido de prueba basado en Shopify #1002 a nombre de Bombay/100, bodega 104. Repetición autorizada por el usuario, con referencia nueva S1002W104; no se alteró PC-222934 ni se simuló una confirmación de despacho del seller.

La confirmación del seller debe ser el evento comercial del despacho. No representa un despacho físico desde nuestras instalaciones. Con los contratos disponibles se genera una remisión interna para registrar la salida de inventario y después se factura esa remisión. No se presupone que la factura desde remisión vuelva a descontar mercancía ni que este mismo conector pueda facturar directamente un pedido. La interfaz de factura directa desde pedido no se ha identificado.

Cajas, peso, guía y datos logísticos deben proceder del seller. No se copian datos ficticios de transporte desde Aurora. Conecta QA aceptó cajas y peso en cero para la remisión interna del piloto, sin transportador. La regla de seguridad de facturas exige transportador; se requiere un perfil de transporte Siesa parametrizado y validado, distinto de un nombre libre del transportista.

La prueba de documentos y sus verificaciones se limita a QA. El encadenamiento remisión-factura existe en un endpoint explícito de operaciones; todavía no se conecta automáticamente al worker de confirmación del seller. Antes de esa activación debe completarse la correlación HTTP de compra/entrada/pedido, homologación del transportador y reglas comerciales de facturación por cliente.

## Contratos identificados

- Compromiso: XML `Importar`, WSUNOEE QA 8043, conexión `UnoEE_EkaCorporacion_Pruebas2`, por el relay local existente 9002. Credenciales privadas de `.env`, nunca constantes del código Aurora.
- Aurora utiliza 405 V9 para cantidades por remisionar sobre compromisos existentes. La prueba sobre un pedido sin compromiso fue rechazada explícitamente y no produjo efectos. Para crear el compromiso se utiliza 405 V6, documentado en el recurso existente `Imp-UnoEE-Pedidos Compromisos.xls`, hoja `Compromisos v.6`, y su ejemplo Python. Longitud 273, incluye cantidad base, adicional, rowid de movimiento, cantidad por remisionar y adicional por remisionar. El rowid de t431 no es el ordinal 0/1 del JSON comercial.
- Remisión: `https://apiqa.siesacloud.com/connekta/siesa/estandar/conector/v3?idCompania=7410&idDocumento=142945&nombreDocumento=API_v1_Ventas_Comercial_RemisionPedido`. Secciones `Inicial`, `Remision`, `Final`; nombres y mayúsculas conservados según DTOs de Aurora. El conector toma las cantidades por remisionar del compromiso; no se inventó una sección de movimientos.
- Factura desde remisión: `https://apiqa.siesacloud.com/connekta/siesa/dinamico/conector/v3.1?idCompania=7410&idSistema=247416&idDocumento=247416&nombreDocumento=API_v1_Ventas_Comercial_FacturaRemision`. Secciones `Doctoventascomercial`, `RelacionDoctos`, `CuotasCxC`.
- Consultas HTTP QA copiadas de interfaces reales de Aurora: `ekacorporacion_ultima_remision_de_pedido`, `ekacorporacion_remision`, `ekacorporacion_relacion_documentos_remision_factura` y `ekacorporacion_factura`, ruta `/connekta/siesa/dinamico/consulta/v4.1`, compañía 7410. Se verifican respuesta como arreglo, vínculos al pedido/remisión, tipos y aprobación. HTTP 204 significa consulta vacía.

El tipo de factura se obtiene de la relación remisión-factura; para el piloto RM → FVN. Los terceros y sucursales proceden del pedido aceptado; el vendedor y plazo proceden de la remisión consultada. Se conserva la regla de vencimiento de Aurora: fecha de factura + días de pago + 1. Para 45C se consultaron 45 días; el ajuste de un día queda explícitamente PENDIENTE de validación comercial general. No se debe deducir el plazo a partir del texto del código de condición.

## Implementación y API

`modules/siesa-outbound`: política de mapeo, servicio y controlador. Cliente `conekta-outbound` con URLs fijas QA. Migración `017_siesa_outbound.sql` para pasos y auditoría en PostgreSQL del integrador. Vista de resultados en Operación → Compras a sellers.

Todas las rutas requieren operación, sesión, CSRF en escrituras y entorno local:

- `GET /api/operations/siesa-outbound`: lista resumida.
- `POST /api/operations/siesa-outbound/preview`: `saleAttemptId`, `stage` (`commitment`, `remission`, `invoice`), `source`, `confirmedSource`.
- `GET /api/operations/siesa-outbound/:id`: captura y respuesta privadas.
- `POST /api/operations/siesa-outbound/:id/execute-qa`: `confirmedOrderDocument`.
- `POST /api/operations/siesa-outbound/:id/verify`: `document`, `confirmedErpState`. Comprobación explícita externa de cantidades/estado/vínculos antes de habilitar el siguiente paso.
- `POST /api/operations/siesa-outbound/:id/revise-qa`: exclusivamente compromiso rechazado explícitamente, mismo pedido y `confirmedNoEffect: true`. Se archivan solicitud y respuesta anteriores y se valida un contrato corregido.
- `POST /api/operations/siesa-outbound/:id/revise-invoice-transport-qa`: perfil `transport` y `confirmedNoEffect: true`, solo tras error de negocio explícito de Conecta y ausencia de factura comprobada. No permite revisar un timeout sin respuesta ni una factura confirmada.
- `POST /api/operations/siesa-outbound/remit-and-invoice-qa`: `saleAttemptId`, `source` de remisión y `confirmedSource`. Encadena remisión, consulta de aprobación, detalle comercial, relación de tipos, factura y conciliación HTTP. Admite `source.invoiceTransport` con `carrier`, `carrierBranch` y, si corresponden, `vehicle`, `driver`, `driverIdentification`. No tiene transportador predeterminado.

Fuente de compromiso: documento Siesa, rowid de cabecera y todas las líneas verificadas con rowid interno, ítem, extensiones, bodega, unidad y cantidad. Se comparan con el pedido comercial aceptado. El runtime no inventa ni calcula los rowids de Siesa. Piloto UND enteras y compromiso completo; seriales, lotes, ubicaciones, MT y compromisos parciales requieren contratos adicionales.

Fuentes de remisión y factura se construyen con los DTOs reales. La remisión toma los datos logísticos opcionales de `source`. La factura conserva valores de la remisión; no se envían otra vez cantidades/precios que dupliquen la salida o el descuento de la compra.

## Idempotencia y resultados ambiguos

Un solo paso por venta/etapa y por documento de pedido/etapa. Bloqueo transaccional al reservar/enviar, vistas previas congeladas, captura de diez minutos y fecha fiscal actual de Bogotá. Etapas posteriores solo después de conciliar la anterior. HTTP 201 del relay no prueba compromiso: se inspecciona diffgram y se verifican cantidades reales. HTTP 200/código 0 de Conecta se concilia con consulta de documento.

Timeouts o respuestas sin aceptación inequívoca quedan `uncertain`, sin reenvíos. Remisión y factura existentes se buscan antes de emitir desde el endpoint encadenado. Solo se adoptan documentos cuyo vínculo y tipo coincidan, guardando auditoría sin repetir la escritura. Un envío `sending` no se confirma mientras está en curso; una caída requiere conciliación, nunca reinicio ciego del paso.

## Resultado del piloto

- Pedido 001-PC-222935, referencia S1002W104, aprobado, dos líneas 12 y 24 UND en 104. Intento de venta `6017813b-4c24-4706-9301-36a0f8ebe31e`.
- Primer 405 V9 rechazado explícitamente, con ausencia de efectos comprobada. Revisión a V6 auditada. Compromiso confirmado: existencias 12/24 y comprometidas 12/24, sin salida física todavía.
- Remisión 001-RM-597986 aprobada, clase 511, total 107985 COP (base 90744 e IVA 17241). Cajas/peso cero aceptados. Las 36 UND fueron remisionadas; existencia y compromiso de esas variantes en 104 quedaron en cero.
- Primeras facturas rechazadas por seguridad de transportador obligatorio. El usuario autorizó 9999/001 únicamente para QA. Se comprobó ausencia de factura antes de cada corrección explícita y se archivaron solicitudes/respuestas. El código/sucursal solos no bastaron: se utilizó el perfil genérico de vehículo `*`, activo y asociado a ese transportador en el maestro QA, sin inventar placa o conductor. No se configuró como valor predeterminado global.
- Factura aprobada **001-FVN-317526**, clase 520, vinculada a RM-597986. La aplicación la obtuvo y concilió automáticamente por HTTP tras emitirla. Comprobación independiente en laboratorio: cliente coincide con la remisión, sucursal 100, base 90744, IVA 17241 y neto 107985 COP. Cantidades facturadas 12 + 24; existencia y compromiso permanecen en cero en 104, sin un segundo descuento de inventario.
- Pasos registrados: compromiso `97a4fca0-f550-4fb1-8ad8-6d502b3d9c0e`, remisión `ff417863-12f8-472d-b64a-d237c151dfdb`, factura `9412bf2f-ea83-4dc0-b879-b32cea7e1bc3`, todos `confirmed`.

Las capturas completas y lecturas de QA contienen información privada y están excluidas de Git. No se publicaron cambios de inventario Shopify como parte de esta prueba.

Validación: 67 pruebas unitarias API, 5 de integración de salida con SOAP/Conecta simulados y compilación Angular aprobadas. Se probaron secuencia, permisos, concurrentes, timeout sin reenvío, encadenamiento/conciliación HTTP y revisiones explícitas auditadas.
