# Identidad de variantes y colores — revisión 2026-11-09

El usuario aplaza precios regionales y solicita trabajar únicamente con lista 001. Confirma que extensión 2 es color y solicita separar su código de integración de la presentación al comprador. Se implementa el código de barras Siesa como SKU por combinación.

## Antecedente inspeccionado

Antes del ajuste, `catalog.policy.ts` creaba un producto por ítem y una variante por combinación activa devuelta por ERP; rechazaba datos ambiguos, precios inválidos o más de 100 variantes, sin truncar. El SKU era `EKA-<itemId>-<huella>` y `codigoBarras` se enviaba al campo barcode separado. Las opciones mostraban códigos como Extensión 1/Extensión 2, sin nombres de color.

Lectura de comprobación: los tres productos cargados tienen 81 variantes, 81 códigos de barras completos y sin duplicados; ningún SKU actual coincide con el barcode. Para el ítem 842, las 18 filas consultadas incluyen código y nombre de extensión 2. No se alteraron productos Shopify durante esta revisión.

## Implementación y validación completadas

- Conservar `codigoBarras` como texto y usarlo tanto en SKU como en barcode, después de validar presencia/unicidad. No convertirlo a número ni perder ceros iniciales.
- Conservar identidad Siesa ítem/extensiones/unidad y correspondencias con IDs Shopify, independientemente de las etiquetas visibles.
- Obtener el código de color de `ext2IdDetalle` y el nombre de `ext2DescCorta`; opción Shopify denominada Color con etiqueta `Nombre (00048)`. El código debe contener exactamente cinco dígitos cuando existe; se preservan ceros iniciales sin rellenar ni convertir a número.
- No extraer el código posteriormente analizando la etiqueta; usar los campos de código persistidos. Un cambio en el nombre no debe cambiar la referencia Siesa.
- Se rechazan colores con código pero sin descripción y códigos con nombres contradictorios. La actualización conserva los IDs de producto, opciones, valores de opción, variantes e inventory items; no recrea productos.
- Alcance temporal de precios: únicamente lista 001; no crear listas regionales ficticias ni asignaciones por departamento.

Operación → Catálogo Shopify permite elegir **Actualizar SKU y colores de productos vinculados**, además de crear borradores nuevos. La migración `007_catalog_identity_upgrade.sql` guarda la operación y la referencia previa de cada entrada. El plan nuevo utiliza `schemaVersion: 2`; las correspondencias guardan `extension2Code` separado de `colorName` y de las etiquetas visibles.

Se exige el mismo ítem completo, título, unidad, combinaciones, códigos de barras y precios de la lista 001. Se verifica el contenido remoto contra la referencia previa antes de escribir. El estado DRAFT/ACTIVE se captura en la vista previa y se exige sin cambios al ejecutar. Se rechazan metadatos adicionales que el reemplazo de listas de `productSet` pudiera afectar. La mutación envía todos los IDs existentes y los cambios de identidad; omite precios, cantidades, estado y publicación. Un resultado ambiguo exige conciliación por lectura, sin reintento automático. El destino sigue limitado a tiendas identificadas por Shopify como desarrollo.

Validación: **39 pruebas backend + 48 integración + 33 frontend = 120 aprobadas**; compilaciones correctas. Cubren cinco dígitos, ceros iniciales, barcode como SKU, datos inválidos, conservación de IDs/precios, idempotencia y cambios de estado.

Prueba real desde portal: lote `9a52f3c7-eaff-487c-ae2e-712c5cbcf04d`, ítems 842 (18 variantes), 870 (35) y 884 (28). **81 variantes actualizadas**, mismas identidades Shopify y precios, todas verificadas por lectura posterior. Los tres productos permanecen DRAFT después de que el usuario devolvió el 870 a borrador. El proceso no envió cambios de estado, publicación ni existencias. Las vistas desktop y móvil de 390 px no presentan desbordamiento ni errores JavaScript.

La comprobación externa se ejecuta desde `apps/api` con `node --env-file=.env scripts/check-catalog-identity.cjs --write-dev`; no forma parte del test ordinario. Respaldo, vista previa y resultados se guardan en `artifacts/` local ignorado. Revisar el lote antes de repetir una ejecución.

Referencias: [productSet](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/productSet), [OptionSetInput](https://shopify.dev/docs/api/admin-graphql/2026-07/input-objects/OptionSetInput) y [OptionValueSetInput](https://shopify.dev/docs/api/admin-graphql/2026-07/input-objects/OptionValueSetInput).
