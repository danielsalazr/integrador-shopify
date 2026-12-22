# Inventario Shopify por grupo de bodegas — 2026-11-09

> Estado de traspaso revisado el 2026-12-22. Estado comprobado del origen el 2026-12-22: grupo ECM (001 y 104), programacion habilitada cada 15 minutos y fuente QA separada. TOC es antecedente del piloto. UND publica sin conversion; MT sigue bloqueado. Revisar configuracion restaurada antes de activar otra copia.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Decisiones confirmadas

Actualización 2026-11-13: grupo vigente **ECM**, con **001 y 104**. El usuario eligió inventario QA separado del histórico/catálogo. Fuente local de lectura `ERP_INVENTORY_BASE_URL=http://127.0.0.1:9003`, sin cambios al ERP existente; SOAP deshabilitado en esa instancia. Captura ECM validada con 5671 filas y ambas bodegas: 217 variantes listas, 53 MT bloqueadas. La programación previa quedó restaurada cada 15 minutos. Las capturas nuevas conservan la fuente y no pueden publicarse tras cambiarla. Ver `GESTION_DIRECTA_EKA.md`.

- El grupo de bodegas es configurable. **TOC** (bodega **001**) fue el valor inicial; **ECM** (001 + 104) lo sustituye para el piloto QA actual. Es independiente de la lista de precios **001**.
- Cantidad vendible confirmada por el usuario: **existencia menos comprometido**. No se descuenta pendiente por salir ni se inventa una regla de stock de seguridad.
- Destino confirmado: **Shop location**, de la tienda Shopify de desarrollo ya configurada. No se crea otra ubicación ni se desactiva inventario en otras ubicaciones.
- Solo inventario propio. No se publica inventario de sellers.
- **UND = una unidad vendida**. **MT se vende por rollo**, con metros por rollo pendientes de definir; las variantes MT quedan bloqueadas para publicación, incluso si su saldo sería cero.
- Las referencias ausentes del reporte completo de TOC equivalen a cero. Se aplica a UND; no se usa esta regla para evitar la validación de conversión de MT.

## Implementación

Pantalla **Operación → Inventario**, `/operations/inventory`, puerto 4210. Permite editar grupo, elegir ubicación, revisar equivalencia de unidades, preparar capturas, publicar referencias listas, consultar resultados y configurar frecuencia periódica (15 minutos iniciales, editable entre 5 y 1.440).

Fuente temporal inspeccionada y probada: `GET /v1/toc/items/stock/inventories/all-families?warehouse_group=TOC&date=YYYYMMDD`. Se envía la fecha actual en America/Bogota. Con `date` presente, el ERP existente ejecuta `findInventoriesToDateByWarehouseSPAllFamilies`, que contiene la llamada al procedimiento compartida por el usuario. No se modificó `eureka-erp-integration`; sigue aplicando crear una rama desde AIIntegration si más adelante hicieran falta cambios. Conecta definitivo continúa pendiente de contrato real. El integrador no abre conexión SQL Server.

Se consulta el grupo completo una sola vez por captura, sin consultas independientes por ítem, paginación ficticia ni filtros por lista de precios. Una respuesta HTTP fallida, JSON inválido, respuesta que no sea un arreglo o superior al límite de 100.000 filas no se utiliza para publicar ceros. Un arreglo vacío válido del reporte completo sí representa todas las referencias ausentes; solo produce ceros para UND si la regla de ausencias está confirmada para ese grupo.

Las correspondencias persistidas en `catalog_products` determinan qué variantes se sincronizan. Se cruza por SKU/código de barras y se comprueba ítem/extensión 1/extensión 2; se conserva el código de color de cinco dígitos. El grupo determina las bodegas participantes mediante la respuesta ERP, sin una lista paralela inventada en el integrador. Se suman las filas de bodegas distintas para cada referencia; duplicados de una misma referencia/bodega se bloquean.

Se consolidan cantidades con seis decimales exactos, sin aritmética de punto flotante para sumas/restas. Shopify recibe enteros. Los saldos negativos se proponen como cero; cantidades fraccionarias, compromisos negativos, datos ausentes o identidades contradictorias se bloquean. No se redondean cantidades silenciosamente.

## Durabilidad y concurrencia

Migraciones `008_inventory_sync.sql`, `009_inventory_confirmed_quantity.sql` y `010_inventory_units_and_missing.sql`: configuración con revisión, confirmación específica `und_confirmed`, regla `missing_as_zero`, capturas, referencias, expectativas Shopify, claves de idempotencia y auditoría. La migración 010 invalida la confirmación global anterior y desactiva automatización; no infiere conversiones. Los snapshots pertenecen al integrador y no sustituyen a Siesa como fuente oficial. Al cambiar de grupo en la pantalla se desmarca la confirmación de ausentes=cero para revisarla con el reporte correspondiente.

La programación usa configuración persistida y worker con exclusión global, siguiendo la cola durable PostgreSQL del catálogo. Una sola publicación activa/ambigua a la vez. Cambiar grupo/destino/reglas invalida capturas previas y requiere terminar o conciliar ejecuciones activas. La vista previa tiene cinco minutos de vigencia. Si no hay datos publicables, no se envían mutaciones.

Se lee Shopify antes de consultar ERP. Al escribir, la cantidad debe seguir siendo la esperada desde esa lectura. [`inventorySetQuantities`](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/inventorySetQuantities) recibe `changeFromQuantity` e `@idempotent(key: ...)`, según la API 2026-07, no los campos antiguos compareQuantity/ignoreCompareQuantity. Solo se cambia `available` en la ubicación elegida y se verifica por lectura posterior. No se actualizan precios, productos, publicación ni otras ubicaciones.

La variante debe tener inventario rastreado y activo en el destino; no se activan ubicaciones automáticamente. Se comprueba SKU/barcode e ID de inventory item antes de escribir. Una respuesta perdida o un reinicio durante una escritura bloquea nuevas publicaciones hasta conciliar por lectura. No hay reintento automático de una mutación ambigua; una cantidad distinta al conciliar conserva la incertidumbre para revisión.

## Validación y pendientes del piloto

Lecturas reales TOC: **5.872 registros** en la primera comprobación y **5.863** en la captura posterior desde el portal; bodega `001` después de quitar espacios. Son capturas de una fuente que cambia durante la operación. `quantityAvailable` llega nulo; se usan `quantityStock1` y `quantityCommitted1` para la fórmula confirmada. `quantityOutstanding1` queda visible para revisión, sin restarlo.

El catálogo vinculado tiene **81 variantes**, unidades **MT** y **UND**. El reporte inicial incluye **23** de sus códigos de barras; **58** no aparecen. El usuario confirmó posteriormente que las ausencias significan saldo cero en este reporte completo.

**Confirmado:** cada UND corresponde a una unidad vendida. **PENDIENTE:** definir cuántos metros contiene un rollo y si esa equivalencia depende del ítem/variante; el usuario aplaza esta definición. No hay factor por defecto ni opción global que habilite MT. Las variantes MT permanecen bloqueadas y se podrá sincronizar UND independientemente. Conversión comercial de precios/presentación por rollo también requiere validación antes de publicar esos productos para venta.

Las pruebas cubren consolidación, fórmula sin restar pendientes, cantidades decimales, UND ausente en cero tras confirmación, bloqueo de MT con saldo o ausente, duplicados, permisos de operación, captura sin mutación, CAS, idempotencia, respuestas perdidas, cambio de grupo, caducidad, programación y reinicios. Los servicios externos se simulan en las pruebas ordinarias.

Resultado actualizado: **47 pruebas backend + 55 integración + 36 frontend = 138 aprobadas**, compilaciones correctas. Se repitieron las ocho pruebas de política/adaptadores de inventario tras reforzar la validación del reporte completo: un arreglo con objetos de error o campos estructurales inválidos no se interpreta como referencias ausentes.

Comprobación de navegador real: `node scripts/check-inventory-pilot.cjs` desde `apps/portal`. Configura el grupo/regla/destino confirmados, UND=una unidad y ausentes=cero. No activa automatización por su cuenta. Usa credenciales locales privadas y guarda artefactos en `artifacts/` ignorado. La opción explícita `--publish-dev` publica solo UND con automatización desactivada; nunca pertenece al test ordinario.

Captura real desde portal `be89c86d-96a1-47aa-ab4b-c25bc3dead5a`: 81 cantidades Shopify verificadas por lectura, 23 referencias presentes y 58 ausentes. Se comprobaron vistas desktop/móvil sin errores JavaScript ni desbordamiento. No se envió ningún ajuste de inventario; unidades sin confirmar y automatización desactivada.

Después de las confirmaciones del usuario se ejecutó el lote **538edc9f-6b68-470c-b509-3f1d86162406** con una captura nueva de 5.850 filas. **28 variantes UND verificadas: 3 cantidades actualizadas y 25 ya coincidentes en cero**. **53 variantes MT bloqueadas**, sin alterar sus cantidades. El resultado global es `partial` por esos bloqueos previstos, sin conflictos ni escrituras ambiguas. Una lectura posterior independiente comprobó las 81 cantidades: UND con su valor deseado y MT con su valor previo.

Automatización **activada para UND cada 15 minutos** en TOC → Shop location. Primera ejecución periódica programada para el 2026-11-09 a las **18:00 America/Bogota**; la primera publicación manual ya se verificó. La API/ERP/PostgreSQL locales deben permanecer ejecutándose para que se procese el ciclo. Se conserva la configuración tras reinicios. La selección por vencimiento y exclusión de ciclos fue validada con servicios simulados; el primer ciclo periódico real queda pendiente a la hora de esta comprobación.

Activación y verificación independiente realizadas con `node scripts/check-inventory-auto.cjs --enable-dev`; requiere el resultado local del primer lote y nunca pertenece al test ordinario. El script verifica destino de desarrollo, cantidades UND y conservación de MT antes de activar la programación.

Antes de producción falta conectar los pedidos/reservas Shopify con Siesa y conciliar sus tiempos de reconocimiento. CAS evita sobrescribir cambios posteriores a la lectura Shopify; no resuelve por sí solo que Siesa aún no haya registrado una venta de un ciclo anterior. El piloto bloquea escrituras en tiendas no identificadas por Shopify como desarrollo.
