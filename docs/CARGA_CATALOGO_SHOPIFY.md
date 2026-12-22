# Carga unitaria y masiva de catálogo — 2026-11-09

## Decisiones y alcance

El usuario autoriza cargar una muestra de ítems reales Siesa en la tienda Shopify de desarrollo para validaciones, con ambas modalidades. Confirma **un producto por ítem, extensiones como variantes** y facilita el dominio de desarrollo y el token por configuración privada.

Implementado: Operación → Catálogo Shopify, `/operations/catalog` en el portal 4210, API propia `/api/operations/catalog`. Solo operación, con sesión, CSRF y origen local. Token únicamente en `.env` del backend, nunca en Angular, código, ejemplos ni logs. No se modificó `eureka-erp-integration`.

Primera fase: **productos DRAFT** con precio de la lista seleccionada y variantes completas. No se publican al canal web ni se envían cantidades de inventario. Esto permite revisar contenido/unidades/precios en Shopify antes de acordar impuestos, disponibilidad comercial, ubicación y publicación. El precio `001` es el valor inicial observado en ERP, no una lista comercial definitiva aprobada.

## Configuración y destino verificado

En `apps/api/.env` privado:

```dotenv
SHOPIFY_STORE_DOMAIN=nombre-de-la-tienda.myshopify.com
SHOPIFY_ADMIN_ACCESS_TOKEN=
SHOPIFY_API_VERSION=2026-07
```

Reiniciar la API después de cambiar estas variables. La versión `2026-07` corresponde a la URL aportada por el usuario; el cliente acepta también `2026-10` y rechaza versiones no revisadas o una versión efectiva distinta en la respuesta. Los lotes conservan su versión y dominio; si se cambia el destino/versión, preparar un lote nuevo.

Se verificó por lectura la tienda `tienda-prueba-pz4dum8x.myshopify.com`: `partnerDevelopment=true`, moneda COP, acceso a productos e inventario. Antes de encolar y antes de procesar cada ítem se revalidan identidad, desarrollo, moneda y permisos de productos. La aplicación bloquea las tiendas no identificadas por Shopify como desarrollo; no interpreta «tema en construcción» como autorización para escribir en producción.

La consulta [`Shop.plan.partnerDevelopment`](https://shopify.dev/docs/api/admin-graphql/latest/objects/ShopPlan) identifica tiendas de desarrollo. Los permisos se consultan mediante `currentAppInstallation`, según la [documentación de scopes](https://shopify.dev/docs/api/usage/access-scopes).

## Consulta y vista previa

1. Elegir Unitaria (un ID) o Masiva (hasta 20 IDs separados por comas/saltos de línea).
2. Elegir creación o actualización de SKU y colores; la lista queda fijada temporalmente en 001.
3. Preparar vista previa. No se escribe en Shopify en este paso.
4. Revisar descripción, unidad, extensiones, precio, códigos de barras y SKU propuestos; seleccionar ítems válidos.
5. Confirmar la carga de borradores en el dominio mostrado.
6. Consultar estados automáticos por ítem, abrir producto en Shopify y recuperar lotes después de recargar.

Fuente temporal autorizada: `GET /v1/items/info?idItem=...&listPriceId=...` del ERP local en `ERP_HISTORY_BASE_URL` (por defecto `http://127.0.0.1:9001`). Endpoint y SQL existentes inspeccionados: sin TOP/paginación en la lectura de ese ítem. Dos consultas de ítems en paralelo como máximo, timeout 15 s. No se usa el endpoint `/info/bulk`, porque filtra por códigos de barras y no garantiza por sí solo un ítem completo.

Es la evaluación HTTP del servicio existente; el adaptador Conecta de catálogo continúa pendiente de contrato real. NestJS no conecta SQL Server. El inventario físico de bodega 001 que devuelve ERP se descarta: no equivale automáticamente a disponibilidad comercial publicable.

## Mapeo y validaciones

- Producto `eka-siesa-1-<itemId>`; título desde `description`, vendor EKA.
- SKU y barcode iguales al `codigoBarras` obligatorio del origen, conservado como texto. Las correspondencias físicas siguen usando ítem/extensiones/unidad.
- Opciones «Extensión 1» con su código y «Color» con `Nombre (00048)`: extensión 2 conserva cinco dígitos y ceros iniciales. Código y nombre se almacenan separados. Sin extensiones se utiliza la variante predeterminada de Shopify. No se inventan combinaciones cartesianas ausentes en Siesa.
- Se exige una descripción y unidad coherentes por ítem. Duplicados idénticos del origen se deduplican; datos/precios contradictorios para la misma variante se rechazan.
- Precios positivos, hasta dos decimales significativos después de quitar ceros finales; no se redondea silenciosamente. No se reemplaza precio ausente por cero.
- Máximo **100 variantes por ítem en este piloto**, sin recortar un ítem mayor. Es un límite propio, no el límite general de Shopify. Códigos de barras repetidos entre variantes se rechazan.
- Inventario rastreado (`tracked=true`) y política DENY. No se incluyen `inventoryQuantities`, activación de ubicaciones ni movimientos de stock. Unidad de venta, tratamiento fiscal, moneda de cada lista y conversiones siguen sujetos a validación antes de publicar.

Creación con [`productSet(synchronous: true)`](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/productSet). Este método puede reemplazar listas; por eso este piloto no actualiza automáticamente un producto remoto diferente. Se crea sin identificador de upsert y solo después de comprobar el handle. La operación explícita de actualización de identidad requiere correspondencias previas y conserva los IDs, precios y estado; ver [Identidad de variantes y colores](IDENTIDAD_VARIANTES_Y_COLORES.md). No se eliminan variantes ni productos existentes.

## Durabilidad, idempotencia y conciliación

Migración `006_catalog_uploads.sql`: `catalog_batches`, `catalog_entries`, `catalog_products` y `catalog_audit`.

- Vista previa persistida con actor, lista, dominio, versión, captura del origen y payload inmutable del lote. `registrationId` deduplica la misma petición; reutilizarlo con otro contenido genera conflicto.
- Un lote masivo utiliza la misma ruta de un ítem y guarda errores individualmente. Solo los ítems válidos seleccionados se encolan.
- Cola durable en PostgreSQL, worker local secuencial cada 1,5 s y advisory lock global; el volumen inicial es de hasta 20 productos. Redis/BullMQ sigue manejando el motor de ofertas existente. El catálogo no depende de mantener una solicitud del navegador abierta.
- Restricción única impide dos cargas en cola/en ejecución/ambiguas del mismo ítem y tienda. La reclamación de una entrada es atómica.
- Antes de crear se consulta [`productByIdentifier(handle)`](https://shopify.dev/docs/api/admin-graphql/latest/queries/productByIdentifier). Si existe y coincide exactamente en fuente/hash/título/estado/variantes/precios/barcodes/opciones/inventory items, se registra éxito sin nueva creación. Si difiere, conflicto y revisión manual; no se sobrescribe.
- Las correspondencias producto/variante/inventory item ↔ SKU/ítem/extensiones/unidad quedan en `catalog_products.variants`. No se mezclan con mappings manuales de simulación ni con pedidos ficticios de `local-demo`.
- Si una respuesta se pierde después de enviar la mutación, el estado queda `uncertain`; no hay reintento automático. «Conciliar con Shopify» hace solo lecturas. Si no aparece aún un producto verificable, conserva la incertidumbre porque la mutación podría seguir en curso.
- Tras reinicio, una entrada `running` se marca ambigua antes de continuar otras cargas. Se auditan petición de carga, intento de escritura, resultado verificado, conflicto/error/incertidumbre y recuperación tras reinicio.
- No se implementa retry automático de throttling/errores. Leer y revisar el estado remoto precede a cualquier nueva ejecución. Los límites de API y el crecimiento masivo requieren ampliar esta estrategia antes de producción.

## API propia

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/operations/catalog` | Configuración pública sin token y últimos 30 lotes. |
| POST | `/api/operations/catalog/connection` | Verificar tienda/scopes por lectura. |
| POST | `/api/operations/catalog/preview` | registrationId, itemIds (1–20), priceList 001 y operation opcional (create/identity_upgrade). |
| GET | `/api/operations/catalog/batches/:id` | Vista previa/estados y resultados. |
| POST | `/api/operations/catalog/batches/:id/execute` | entryIds seleccionados y confirmedDomain. |
| POST | `/api/operations/catalog/entries/:id/reconcile` | Conciliación de resultado ambiguo, solo lectura remota. |

## Validación ejecutada

- **39 pruebas backend + 48 de integración + 33 frontend = 120 aprobadas**. Compilaciones API/Angular correctas, incluida actualización de identidad.
- Integración con Shopify/ERP simulados: permisos, CSRF, validaciones, preview sin mutaciones, carga unitaria y masiva, persistencia de correspondencias, idempotencia, colisiones/cambios manuales, respuesta perdida y reinicio sin reenvío. Tras completar la auditoría se repitieron las siete pruebas específicas de catálogo, todas correctas.
- Navegador Edge real con cuenta operación: consulta de conexión, vista previa unitaria, creación, vista previa masiva con ítem inválido, carga de válidos, resultados, recarga y pantallas desktop/móvil 390 px sin desbordamiento ni errores JavaScript.
- Lectura posterior independiente desde Shopify verificó otra vez los tres productos, sus precios/opciones/SKU y sus 81 variantes/inventory items.

| Modalidad | Ítem Siesa | Producto | Variantes | Shopify |
|---|---:|---|---:|---|
| Unitaria | 842 | CADENA COBRE 4.5 | 18 | [Ver borrador](https://tienda-prueba-pz4dum8x.myshopify.com/admin/products/15489888387225) |
| Masiva | 870 | CADENA POLIESTER 3 TIL | 35 | [Ver borrador](https://tienda-prueba-pz4dum8x.myshopify.com/admin/products/15489888551065) |
| Masiva | 884 | DESLIZ DELRIN 5 NONL EKA | 28 | [Ver borrador](https://tienda-prueba-pz4dum8x.myshopify.com/admin/products/15489888485529) |

El ítem 121 quedó inválido en la vista previa por precio no positivo en la lista 001 y no se cargó. Los productos 842/870/884 fueron actualizados posteriormente a SKU=barcode y Color con nombre/código de cinco dígitos, manteniendo sus 81 identidades y precios. Permanecen en DRAFT después de que el usuario devolvió el 870 a borrador. La actualización no envió cambios de publicación ni existencias. No se realizaron escrituras en Siesa ni cambios en ERP.

Comandos habituales: `npm test` / `npm run test:integration` en `apps/api`, y `npm test` / `npm run build` en `apps/portal`.

La comprobación externa **no está en el test normal**: `npm run test:shopify-dev` en `apps/portal` ejecuta explícitamente escrituras de borradores en desarrollo y usa la muestra local ignorada `apps/api/artifacts/catalog-sample.json`. Requiere servicios, credenciales y destino verificado. Resultados locales en `apps/portal/artifacts/catalog-dev-result.json`; capturas `catalog-desktop.png` y `catalog-mobile.png`. No se guardan tokens.

## Pendientes

Publicación al canal de la tienda, imágenes, categorías, impuestos, validación comercial de lista/unidad/moneda, stock propio comercial, location y conexión Conecta definitiva. Actualización general de contenido/precios, cambios de agrupación, corrección de resultados ambiguos no localizados y cargas de mayor volumen necesitan su fase propia. La actualización de SKU y colores sí está implementada. Este lote masivo es una cola controlada de la aplicación; no implementa todavía Shopify Bulk Operations/JSONL.
