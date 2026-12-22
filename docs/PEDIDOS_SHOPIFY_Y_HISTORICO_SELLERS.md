# Pedidos Shopify e histórico consolidado de sellers — 2026-11-09

> Estado de traspaso revisado el 2026-12-22. La consulta/evaluacion manual descrita abajo se amplio con recepcion automatica, recuperacion paginada, ofertas y asignacion. Ver RECEPCION_AUTOMATICA_PEDIDOS.md. El historico completo sigue importado por operacion; su refresco HTTP automatico permanece pendiente.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Alcance implementado

Operación → **Pedidos Shopify**, `/operations/shopify-orders` en el portal 4210. Consulta pedidos de prueba de la tienda configurada, captura sus líneas y contrasta todas sus referencias con la última muestra consolidada importada de cada seller. No crea ofertas, asignaciones, despachos, cobros ni documentos Siesa.

API y componente nuevos: `order-review`; cliente GraphQL `shopify-orders`. Se mantienen separadas las simulaciones con pedidos ficticios de `local-demo`. No se insertan estos pedidos en `delivery_orders` ni se llama al motor dispatch.

## Lectura de pedidos

Se usa [orders](https://shopify.dev/docs/api/admin-graphql/2026-07/queries/orders), con permiso `read_orders`, API 2026-07. La lista muestra los pedidos de prueba encontrados entre los 20 pedidos más recientes accesibles. No se proclama descarga completa de toda la tienda; los pedidos de más de 60 días requieren permisos adicionales de Shopify.

La captura admite únicamente pedidos con `test=true` de una tienda identificada por Shopify como desarrollo. Se paginan todas sus líneas de 100 en 100, hasta un máximo de 1.000 sin truncar. Se rechaza paginación incoherente, líneas duplicadas, cantidades inválidas o un pedido que cambia `updatedAt` entre páginas.

Se solicita y guarda solo ID/número del pedido, fechas, indicador de prueba, estados financieros/de preparación, IDs de líneas, SKU, cantidades originales/actuales e IDs de variante/inventory item. No se consultan nombres, direcciones, correos, teléfonos, tarjetas ni información del comprador. Se usan las cantidades actuales; las líneas con cantidad actual cero no participan en la comparación.

Migración `011_shopify_order_reviews.sql`: capturas inmutables en `shopify_order_snapshots` y evidencia en `shopify_candidate_reviews`. La captura es idempotente por dominio, ID Shopify y huella del contenido. Un cambio crea una captura distinta, sin sobrescribir evidencia previa. Una captura/validación de otro dominio no es accesible desde la tienda configurada.

## Equivalencias y comparación

La equivalencia procede de `catalog_products.variants`: deben coincidir **ID de variante + ID de inventory item + SKU**. No se adivina por descripción ni se utiliza un SKU ambiguo como sustituto de una variante eliminada. Las claves Siesa son ítem/extensión 1/extensión 2, conservando ceros iniciales y código de color independiente del nombre.

Se comprueba cada línea, aunque se repita el SKU, con una clave interna por ID de línea. Un seller solo obtiene coincidencia completa si está activo, tiene identidad Siesa, dispone de muestra y todas las referencias aparecen con su combinación exacta. Pedido cancelado, sin pago aprobado o con preparación distinta de UNFULFILLED no se presenta como candidato en este piloto. Sigue siendo simulación, no decisión de asignación.

- `candidate`: coinciden todas las referencias en la muestra.
- `missing_references`: hay equivalencias e histórico, pero faltan referencias exactas en esa muestra.
- `incomplete`: falta identidad, habilitación, histórico, equivalencia, líneas o estado apropiado del pedido.

La cantidad comprada anteriormente no se utiliza como inventario ni se compara con la cantidad pedida. Aun con coincidencia completa, el seller deberá revisar su disponibilidad en su propio sistema antes de aceptar.

## Histórico consolidado y fuente

Se reutiliza el importador validado de `simulation`: un JSON completo por seller con todos los ítems, sin filtro itemId ni TOP. Puede cargarse desde la nueva pantalla. Se comprueba que el NIT del archivo corresponda al seller registrado; la base de evidencia guarda solo claves normalizadas y metadata, no el NIT ni el JSON bruto. Repetir el mismo archivo es idempotente.

La preparación de consultas sigue en el laboratorio SQL **aislado**, autorizado para desarrollo. NestJS no ejecuta el laboratorio ni accede a SQL Server. `eureka-erp-integration` no se modificó. El endpoint Conecta de histórico completo aún está pendiente; el endpoint ERP de top 20 no garantiza cobertura y no se usa para descartar candidatos.

Alcance heredado de la consulta: compañía **1**, centro **001**, últimos **seis meses**, criterios documentales originales. Unidad histórica, devoluciones, sucursales, vigencia comercial y actualización automática necesitan definición antes de conectar ofertas. Las muestras importadas manualmente no son respuestas autenticadas de Conecta. Cada resultado conserva muestra/huellas/fecha y las correspondencias utilizadas, incluso si luego cambia el catálogo o se carga otra muestra.

## Validación real

Pedido **#1001**, pago de prueba aprobado y pendiente de preparación, con tres referencias del ítem **884**, extensión 1 **9999**. Se creó el perfil del seller de validación previamente indicado por el usuario, asociado a su identidad Siesa privada, sin alterar identidades de perfiles ficticios.

Histórico actualizado de **Cacharrería Bombay**: **2.282 variantes de 91 ítems**, sin truncamiento. El control agregado independiente coincide en referencias, ítems, cantidades y fecha. Es una lectura actualizada respecto de las muestras previas de 2.250/2.254 filas.

| SKU | Color | Cantidad del pedido | Resultado en la muestra |
|---|---|---:|---|
| 2600004973 | LATON (00093) | 20 | No aparece |
| 2600004972 | NIQUEL (00092) | 28 | Compra encontrada |
| 2600004955 | NEGRO (00002) | 24 | No aparece |

Resultado **missing_references**: no cumple la condición de todas las referencias para este pedido. La ausencia significa que no aparece en esos seis meses/centro/criterios, no que nunca haya comprado ese producto. Los otros perfiles tienen datos ficticios o información incompleta; no representan otros sellers reales evaluados con histórico validado.

Evidencia real conservada: `9015fb36-ba0e-4b30-ac72-1b1e37fce0f9`. Navegador Edge: consulta → captura → importación del JSON → validación de todos los sellers → recarga/reapertura. Pantallas desktop/móvil sin desbordamiento ni errores JavaScript. Los conteos de pedidos/ofertas/tareas del motor dispatch permanecieron iguales antes y después.

**51 pruebas backend + 59 integración + 37 frontend = 147 aprobadas**; compilaciones correctas. Cubren paginación, privacidad, equivalencias exactas, cantidades actuales, permisos/CSRF, captura idempotente, históricos faltantes/completos, evidencia inmutable y aislamiento de dispatch. Prueba externa explícita: `node scripts/check-shopify-order-review.cjs` desde `apps/portal`; no forma parte del test ordinario y guarda artefactos locales ignorados, sin credenciales ni NIT en resultados.

## API propia

Todas las rutas requieren operación, sesión y CSRF para POST:

- `GET /api/operations/shopify-orders`: capturas/validaciones recientes de esta tienda.
- `GET /api/operations/shopify-orders/recent`: lectura de pedidos recientes de prueba.
- `POST /api/operations/shopify-orders/capture`: `orderId` GID Shopify.
- `GET /api/operations/shopify-orders/snapshots/:id`: captura local.
- `POST /api/operations/shopify-orders/snapshots/:id/evaluate`: comparación con últimas muestras de cada seller.
- `GET /api/operations/shopify-orders/reviews/:id`: evidencia conservada.

El histórico se importa mediante `POST /api/operations/simulation/histories/:sellerId`, multipart `history`, desde cualquiera de las dos pantallas.

## Pendientes

Contrato real Conecta para actualizar históricos sin importación manual, reglas comerciales definitivas, ingestión de pedidos por webhooks y reevaluación tras cambios/cancelaciones, vínculo con el flujo de ofertas y coordinación de stock/pedidos Siesa. La sincronización de inventario aún puede reponer el stock descontado por una venta de prueba si Siesa no reconoce esa venta; esta comparación histórica no cambia ese comportamiento.
