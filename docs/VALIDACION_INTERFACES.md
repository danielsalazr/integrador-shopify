# Validación de interfaces — revisión local del 2026-11-04

## Alcance y evidencia

Se inspeccionaron `Conekta.postman_collection.json`, `Shopify.postman_collection.json`, `Conekta.postman_environment.json` y `shopify.postman_environment.json`.

Estado: **solicitudes observadas en archivos; ejecución y resultados PENDIENTES de validar**. El usuario indica que se han consumido con Postman. Ninguna solicitud contiene respuestas guardadas que permitan verificar éxito, contratos de respuesta o errores. No se ejecutaron solicitudes ni se modificaron las colecciones originales.

Las rutas siguientes son las presentes en los archivos; no constituyen una especificación completa del proveedor. Se omiten hosts, valores operativos y datos personales. No se ha contrastado el esquema Shopify con documentación oficial en esta revisión local.

## Conecta

Las cinco solicitudes utilizan los headers `client_id`, `ConniKey` y `ConniToken`, referenciados mediante variables de entorno.

| Solicitud | Método y ruta observados | Evidencia y límites |
|---|---|---|
| `pedidos` / `pedidos 2` | POST `/connekta/siesa/estandar/conector/v3` | Dos ejemplos para `API_v1_Ventas_Comercial_PedidoVenta`, con parámetros `idCompania`, `idDocumento` y `nombreDocumento`. No demuestran creación exitosa. |
| `pedidos` | GET `/connekta/siesa/estandar/consulta/v3` | Consulta `API_v2_Ventas_Pedidos`; paginación configurada como `numPag=1\|tamPag=100`. Filtro activo por `f430_consec_docto` y `f430_id_tipo_docto`. Falta comprobar respuesta y aislamiento por compañía/centro de operación. |
| `Clientes` | POST `/connekta/siesa/estandar/conector/v3` | Documento `API_v1_Clientes`; cuerpo con `Inicial`, `Clientes`, `Final`. Aparecen tercero, sucursal, condiciones comerciales y contacto. No demuestra que cree el tercero maestro si no existe. |
| `Consulta solicitudes de compras` | GET `/connekta/siesa/dinamico/consulta/v4.1` | Consulta `ekacorporacion_Consulta_Solicitutdes_de_compra`. El parámetro de filtros de fecha/tipo de documento está deshabilitado. Su relación con el MVP está PENDIENTE. |

### Campos observados para pedidos

- Bloques `Inicial`, `Pedidos`, `MovtoPedidoscomercial` y `Final`.
- Cabecera: centro de operación, tipo/consecutivo de documento, terceros, sucursales, condiciones de pago, fechas y moneda.
- Líneas: `f431_id_item`, `f431_referencia_item`, extensiones `f431_id_ext1_detalle` y `f431_id_ext2_detalle`, `f431_id_unidad_medida`, bodega, cantidades, lista y precio unitario.
- Campos candidatos para correlación: `f430_referencia` y `f430_num_docto_referencia`. **PENDIENTE:** significado, longitud, persistencia, búsqueda y unicidad. Su presencia no garantiza idempotencia.
- Aparecen indicadores como `F_CONSEC_AUTO_REG` y `F_LIQUIDA_IMPUESTO`; sus efectos y valores permitidos requieren documentación.

### Lo que falta en esta colección

No se encontraron solicitudes específicas para leer catálogo/variantes/unidades, disponibilidad comercial por bodega, listas de precios ni búsqueda de terceros/clientes. Esto describe la colección disponible, no una limitación demostrada de Conecta.

Tampoco se encontró una consulta demostrada por referencia externa que permita resolver una creación de pedido con respuesta perdida. Consultar por un consecutivo conocido no cubre por sí solo ese caso.

## Shopify

Se encontraron 18 entradas: 17 solicitudes con URL y una entrada `New Request` vacía. Las solicitudes configuradas usan POST GraphQL y el header `X-Shopify-Access-Token` con `{{api_token_admin}}`.

| Área | Operaciones observadas | Pendiente |
|---|---|---|
| Identificación | `shop { name }` | Confirmar acceso y tienda objetivo. |
| Catálogo | `products`, `productCreate`, `productSet`, `productUpdate` | Respuestas, paginación completa, equivalencias y comportamiento al actualizar productos existentes. |
| Publicación | `publications`, `publishablePublish` | Permisos y canal objetivo. |
| Inventario | `locations`, `inventoryItemUpdate`, `inventoryActivate`, `inventorySetQuantities` | Compatibilidad con versión, permisos, ubicación y protección frente a estados antiguos. |
| Pedidos | `orders`, `draftOrders` | La consulta `orders` solo incluye ID, nombre, fechas y estados; faltan líneas, cliente, direcciones, impuestos, descuentos y envío para importar el pedido completo. |
| Markets | Consulta de mercados y `marketCreate` | Tratar como frente relacionado; no ejecutar estas mutaciones para validar el integrador. |

La solicitud llamada `Borrador de ordenes` contiene una consulta de borradores; su nombre no acredita creación de borradores. La solicitud `COP como moneda principal` contiene `marketCreate`; no demuestra cambio de moneda principal de la tienda.

### Versiones y configuración

- 14 solicitudes apuntan a `/admin/api/2026-01/graphql.json`; las tres de Markets apuntan a `/admin/api/2026-07/graphql.json`.
- Existe la variable de entorno `api-version`, pero las URLs tienen versiones literales; cambiar esa variable no cambia dichas URLs.
- `inventoryActivate` incluye la directiva `@idempotent` y una variable de clave. **PENDIENTE:** comprobar soporte en la versión elegida y garantías reales.
- `inventorySetQuantities` incluye `changeFromQuantity` dentro de `quantities`. **PENDIENTE:** comprobar su compatibilidad con el esquema de la versión elegida antes de usarlo; no se declara válido ni inválido con esta revisión.
- No se encontraron solicitudes de configuración de webhooks ni de consulta de permisos concedidos.

## Variables de entorno

Se registran solo nombres y presencia de valores, nunca su contenido.

| Entorno | Variables y estado local |
|---|---|
| Conecta | `client_id` con valor; `ConniKey` y `ConniToken` vacíos. `sessionID` y `token` vacíos y sin referencias en las solicitudes revisadas. |
| Shopify | `api_token_admin`, `api_key`, `api_secret`, `store` y `api-version` vacíos. Las solicitudes referencian `store` y `api_token_admin`; las otras variables no están referenciadas. |

Los entornos exportados no bastan para ejecutar las solicitudes tal como están. Los ejemplos de cuerpos contienen campos de identificación y contacto que deben tratarse como sensibles hasta confirmar su anonimización. No incluir las colecciones originales en Git sin revisar y sanear su contenido.

## Hallazgos de formato

- Los cuatro archivos son JSON válido como exportaciones de Postman.
- Los cuerpos raw de `pedidos` y `pedidos 2` no son JSON estricto: fallan respectivamente en línea 90, columna 7 y línea 7, columna 3. El primer error coincide con una línea comentada. **PENDIENTE:** confirmar qué normalización aplica Postman al enviarlos y preparar ejemplos estrictos anonimizados antes de reutilizarlos en código.
- El cuerpo raw de `Borrador de ordenes`, configurado como JSON, tampoco es JSON estricto; el primer error está en línea 1, columna 1 y coincide con un comentario. Revisar además el envoltorio `query` esperado por el transporte GraphQL.
- El filtro activo de consulta de pedidos contiene comillas simples consecutivas. **PENDIENTE:** confirmar con la especificación y la solicitud efectivamente enviada si ese escape es necesario. No corregirlo a partir de una suposición.

## Validación siguiente y criterios de aceptación

1. **Evidencia de lectura:** obtener respuestas anonimizadas de las consultas existentes, incluyendo estado HTTP, estructura, errores y paginación. Registrar fecha, ambiente y versión efectiva sin headers de autenticación ni PII.
2. **Completar lecturas Conecta:** solicitar documentación o solicitudes para catálogo, unidades/extensiones, disponibilidad por bodega, precios y búsqueda de terceros. Aceptar cada operación cuando exista contrato y una respuesta comprobada en el ambiente objetivo.
3. **Shopify:** elegir versión, contrastar solicitudes con documentación oficial y verificar permisos reales mediante lecturas. Corregir ejemplos en una colección saneada separada, con variables para host, versión e identificadores.
4. **Equivalencia:** seguir un producto con variantes desde Siesa hasta Shopify y registrar ítem, extensiones, unidad, variante, inventory item y location. Aceptar cuando el mapeo sea inequívoco.
5. **Reglas operativas:** confirmar bodegas participantes, significado de disponibilidad, listas de precios y momento/tipo de documento Siesa. Aceptar cuando operación valide un ejemplo con cantidades e importes esperados.
6. **Escrituras de prueba:** solo en ambiente de pruebas y con autorización explícita. Verificar creación de tercero/cliente/pedido, repetición del mismo evento y respuesta perdida. Aceptar cuando la correlación permita demostrar un único documento o dejar el caso ambiguo detenido para conciliación, sin reintento ciego.

No se aprueba el stack ni se modifica la arquitectura a partir de estas colecciones. La prioridad es completar contratos y evidencia de las interfaces reales.
