# Arquitectura técnica — base confirmada y extensiones propuestas

> Estado de traspaso revisado el 2026-12-22. Arquitectura vigente: NestJS/Angular, PostgreSQL y Redis/BullMQ; TypeORM 1.1.4 en sellers/auditoria, pg en los otros modulos. Migraciones SQL 001-020 como unico ejecutor. Order-intake aporta receptor firmado y cola PostgreSQL con consulta paginada 5/10 min; webhook publico aun pendiente. Runtime sin SQL Server. Ver TRASPASO_PROYECTO.md y ORM_TYPEORM.md para fronteras, transacciones, pools y despliegue local.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Sistema
Actualización 2026-11-13: `eka-orders` separa la atención propia (`in_house`) de la gestión seller. Creación QA en 104 identificada en notas y seguimiento periódico de solo lectura mediante Conecta `API_v2_Ventas_Pedidos`. Operación/Aurora ejecutan traslado, compromiso, remisión y factura. Inventario QA ECM (001+104) usa adaptador local 9003 separado por `ERP_INVENTORY_BASE_URL`; histórico/catálogo no cambian de fuente. Ver `GESTION_DIRECTA_EKA.md`.
Actualización 2026-11-13: `siesa-outbound` incorpora compromiso XML QA por relay existente y remisión/factura Conecta QA. Cada paso tiene captura, bloqueo de envío único y auditoría. El endpoint encadenado concilia documentos por consultas HTTP reales de Aurora, sin duplicar remisiones/facturas existentes. Ver `SALIDA_Y_FACTURACION_SELLERS.md`.
Actualización 2026-11-13: `purchase-receipts` implementa entrada desde O.C. mediante cliente Conecta JSON QA 142948, con captura verificada, envío único, auditoría y conciliación manual. Separado del XML/WSUNOEE de compras; sin SQL en runtime. Piloto real validado, automatización pendiente de interfaz HTTP de lectura. Ver `ENTRADAS_DESDE_OC.md`.
Herramienta interna de desarrollo independiente: `tools/siesa-query-lab` accede a SQL Server solo para preparar/validar SELECT que luego se registrarán en Conecta. No se importa ni se despliega con los procesos siguientes. Ver `LABORATORIO_SQL_SIESA.md`.
Frontend confirmado: Angular + TypeScript en `apps/portal`, separado de integraciones y de la app regional React Router; puerto 4210. Backend confirmado: NestJS en `apps/api`, PostgreSQL propio y Redis/BullMQ; puerto 3010. Ver `DECISION_FRONTEND.md` y `DECISION_BACKEND.md`.

`Shopify Admin GraphQL/Webhooks ↔ API y workers NestJS ↔ Conecta/Siesa`, con `PostgreSQL` (estado, equivalencias, auditoría), `Redis/BullMQ` (trabajos), Docker.

Actualización funcional del 2026-11-05: primer módulo `dispatch` implementado para pedidos ficticios, ofertas exclusivas, vencimientos y aceptación persistente. Las conexiones Shopify/Conecta del diagrama aún no están implementadas. Las reglas confirmadas están en `FLUJO_SELLERS.md`; las entidades de integración recomendadas abajo siguen siendo propuestas, salvo el esquema real de `apps/api/src/database/migrations`.

## Módulos
- `purchases` / `erp-purchases`: cola transaccional al confirmar despacho, fuente comercial explícita y descuento congelado por pedido. XML de O.C. por HTTP al ERP relay local QA; sin SQL Server en NestJS. Porcentaje configurable en Angular, estados auditados y sin reenvíos ambiguos. Ver `COMPRAS_A_SELLERS.md`.
- `siesa-orders` y `integrations/conekta`: vista previa y creación manual directa de pedidos en Conecta QA, con persistencia de intentos, bloqueo de duplicados y resultados ambiguos. Primera fase con una línea comercial. Sin SQL directo ni dependencia ERP para el envío. Ver `PEDIDOS_SIESA_QA.md`.
- `order-review`/`shopify-orders`: lectura de pedidos de prueba con paginación completa de líneas, snapshots sin PII, equivalencias de catálogo y revisión histórica de todos los sellers. Tablas separadas de dispatch; no genera ofertas. Ver `PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md`.
- `inventory` y adaptadores `erp-inventory`/`shopify-inventory`: capturas por grupo configurable, existencia menos comprometido y publicación absoluta con CAS e idempotencia a ubicación Shopify elegida. Programación persistente y conciliación, solo desarrollo; UND sin conversión y ausentes=cero confirmados, MT bloqueado hasta definir metros por rollo. Ver `INVENTARIO_POR_GRUPO_BODEGAS.md`.
- `catalog` y adaptadores `erp-catalog`/`shopify`: consulta por ítem/lista del ERP HTTP existente, preview y carga unitaria/masiva en Shopify de desarrollo, con cola durable PostgreSQL y conciliación. Solo borradores, sin stock/publicación ni acceso SQL directo. Ver `CARGA_CATALOGO_SHOPIFY.md`.
- `simulation`: equivalencias manuales SKU → ítem/extensiones por tienda; muestras históricas importadas del laboratorio y resultados auditables de comparación de todas las líneas. Separado de dispatch y de SQL Server; no genera ofertas. Ver `SIMULACION_CANDIDATURAS.md`.
- `sellers`: alta de mayoristas y asociación de NIT del cliente Siesa en PostgreSQL, auditoría sin identidad y diagnóstico HTTP por seller/ítem. Pantalla de operación y acceso restringido; todavía sin homologaciones ni activación de candidatura real. Ver `REGISTRO_SELLERS.md`.
- Diagnóstico 2026-11-09: adaptador HTTP `integrations/erp-history` consume el endpoint local existente de ERP solo para evaluación autorizada, sin acceso SQL Server desde NestJS ni cambios al motor de candidaturas. Ver `CONSUMO_ERP_HISTORICO.md`.
- Actualización 2026-11-09: `shipments` implementa borrador, cantidades, foto privada y confirmación transaccional de despacho; operación consulta evidencias. Las fotos del piloto se almacenan normalizadas en PostgreSQL propio; no hay storage público. Ver `GESTION_DESPACHOS.md` para reglas provisionales y límites.
- Actualización 2026-11-08: `auth` implementa credenciales BCrypt, sesiones opacas persistentes, CSRF y permisos derivados de la cuenta/membresía. El frontend incorpora login y guards. Ver `AUTENTICACION_LOCAL.md`; no se depende de Spring ni se aceptan identidades demo por header.
- Implementado: `dispatch` (pedidos demo, candidatura y aceptación), `database`, autenticación local y worker BullMQ. API y worker separados lógicamente en el mismo proceso por ahora. El resto de módulos listados son próximos frentes, no código existente.
- `shopify`: cliente GraphQL autenticado, webhooks HMAC, límites/costos API, lectura por lotes.
- `siesa`: adaptador Conecta (interfaces sujetas a validación), normalización de datos y errores.
- `catalog`: publicación de productos/variantes, SKU, homologaciones, categorías, unidad.
- `pricing`: listas, condiciones de publicación, reglas regionales si aplica.
- Extensiones futuras de `inventory`: contrato Conecta definitivo, conversiones comerciales y coordinación con reconocimiento de pedidos/reservas antes de producción.
- `orders`: webhook/inbox, recuperación de orden completa, cliente, impuestos, documento Siesa, idempotencia.
- `sync`: jobs, cursores/checkpoints, reintentos y comparaciones.
- `monitoring`: errores/reproceso manual, métricas y trazas sin PII.
- Propuesta adicional: gestión de sellers y usuarios, historial de compras, candidaturas/ofertas con vencimiento, asignación exclusiva, evidencias de despacho e histórico. Portal seller y vista global de operación; sin inventario seller.

## Entidades recomendadas
- `store`: shop/domain, estado y configuración de acceso (secretos fuera de tablas no cifradas).
- `inventory_source`: fuente Siesa activa. Un tipo `SELLER` sería una extensión futura y no debe habilitarse para los sellers definidos actualmente.
- `source_warehouse`: bodega y fuente; participación en consolidación.
- `inventory_group`, `inventory_group_source`, `shopify_location_mapping`.
- `product`, `product_variant`, `external_product_mapping` con claves únicas por tienda/sistema/ID.
- `price_list`, `price_list_item`, `price_publication_rule`.
- `inventory_snapshot` (fuente+bodega+SKU+cantidad+fecha+versión), `inventory_aggregate`, `inventory_publication` (desired/published/version/resultado), `inventory_reservation` (solo si hay necesidad confirmada).
- `customer_mapping`, `order_mapping`, `order_line_mapping`, `webhook_inbox`, `sync_job`, `sync_checkpoint`, `integration_error`.

## Flujo de existencias
1. Consultar Conecta por disponibilidades (verificar si soporta batch/delta) de bodegas habilitadas.
2. Normalizar SKU, unidad y significado de disponibilidad; registrar snapshot por origen/bodega.
3. Calcular stock consolidado comercial para cada SKU.
4. Comparar con última publicación confirmada; encolar solo cambios.
5. Serializar por variante/location, comprobar versión antes de publicar y evitar tareas obsoletas.
6. Registrar respuesta y efectuar conciliaciones programadas contra Shopify.
7. Evitar doble contabilización de pedidos Shopify si Siesa ya refleja compromisos.

## Flujo de pedidos
1. Webhook Shopify verificado; registrar ID de evento y payload mínimo de forma duradera.
2. Confirmar recepción y programar trabajo; deduplicar por identificador de tienda/pedido/evento.
3. Leer pedido completo desde GraphQL, con datos de cliente, líneas, pagos, impuestos, descuentos, fletes y direcciones según permisos.
4. Resolver tercero/sucursal de Siesa y equivalencias de ítems.
5. Validar tipo de documento, estado de pago, condiciones y regla de reconocimiento/reserva.
6. Crear documento a través de Conecta; guardar correlación externa y documento Siesa.
7. Si resultado ambiguo: consultar Siesa por clave de correlación antes de reintentar.
8. Tratar cancelaciones/devoluciones/modificaciones en flujos propios, después de definir reglas.

## Procesos
- API/webhooks separado lógicamente de workers. Colas distintas para pedidos, catálogo, precios, inventario.
- Reintentos exponenciales con jitter y dead-letter/reproceso controlado.
- Concurrencia medida según límites reales de APIs y seguridad de stock.
- Índices/constraints de unicidad para idempotencia; transacciones SQL para actualizar mappings/estados y patrón outbox cuando aporte garantías.
- Pruebas de contract/mock para Conecta y Shopify, tests de consolidación y escenarios de fallas.

## Ejemplo de contrato para fuentes extensibles
Ejemplo previo para una extensión futura. No describe la gestión de sellers confirmada el 2026-11-05: sus compras históricas no son inventario disponible y no deben implementar este contrato como sustituto de existencias reales.

```typescript
export interface InventoryProvider {
  getSourceId(): string;
  getAvailableStock(sku: string): Promise<InventoryAvailability[]>;
  getBulkAvailability(skus: string[]): Promise<InventoryAvailability[]>;
}
export interface InventoryAvailability {
  sourceId: string;
  sku: string;
  warehouseCode?: string;
  availableQuantity: string; // decimal exacto, no Float
  measuredAt: string;
}
```

## Nota
La tienda Shopify y el proyecto regional React Router pueden necesitar coordinación de variantes y reglas de precio, pero esta arquitectura NO presupone reemplazarlos por NestJS.


## Actualizacion 2026-11-23: recepcion automatica
Implementados receptor firmado orders/paid, cola persistente PostgreSQL, consulta Shopify paginada cada 5/10 minutos y asignacion automatica idempotente. Monitor y configuracion en Operacion > Pedidos Shopify. Piloto solo de pedidos de prueba; historicos aun importados manualmente. Suscripcion webhook pendiente de secreto y URL HTTPS. Ver [RECEPCION_AUTOMATICA_PEDIDOS.md](RECEPCION_AUTOMATICA_PEDIDOS.md).


## TypeORM incorporado el 2026-12-22
Por solicitud del usuario se incorpora TypeORM 1.1.4, con entidades, repositorios y transacciones en sellers. Los otros modulos conservan pg durante la transicion. Las migraciones SQL existentes siguen siendo el unico ejecutor; no hay sincronizacion automatica del esquema. Ver [ORM_TYPEORM.md](ORM_TYPEORM.md).
