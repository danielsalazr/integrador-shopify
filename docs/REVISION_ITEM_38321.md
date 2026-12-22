# Revisión de carga del ítem 38321 — 2026-11-09

**Actualización posterior:** el usuario confirma vender solo ESTADO 1-MAKE TO STOCK. Ese subconjunto contiene **189 variantes**, todas activas y con precio positivo en lista 001: sí cabe en un producto Shopify. La restricción de 2.831 variantes descrita abajo corresponde a la lectura previa sin ese filtro comercial. Ver [CATALOGO_MAKE_TO_STOCK.md](CATALOGO_MAKE_TO_STOCK.md); todavía no se creó el producto.

Solicitud del usuario: cargar el ítem en Shopify de desarrollo. Se reinició el ERP HTTP local, sin modificar su código, y se consultó `/v1/items/info?idItem=38321&listPriceId=001` tras recuperar la conectividad con Siesa.

Resultado: **SEP POLIESTER 6 AUTO**, unidad UND, **2.831 filas y 2.831 combinaciones únicas** de extensiones, sin duplicados de código de barras ni códigos ausentes. Hay 131 valores de extensión 1 y 218 colores; 30 variantes tienen precio cero en la lista 001. Los códigos de color incluyen cinco caracteres alfanuméricos, como `00A19`, además de códigos numéricos. Debe corregirse la validación exclusivamente numérica antes de cargar combinaciones que los utilicen.

La consulta real `shop.resourceLimits` devuelve **maxProductVariants=2048**, maxProductOptions=3. Por tanto, aumentar el límite propio de 100 no basta para cargar el ítem completo como un solo producto. El catálogo actual solo almacena un producto por ítem y no implementa todavía agrupación por medida ni muestras parciales.

Alternativa concreta de piloto: extensión 1 `025`, **25 CM**, con **92 variantes**, todas con precio positivo. Sería una muestra parcial explícita, no el ítem completo. Alternativa para cubrir el ítem: agrupar productos por medida, cambiando el modelo confirmado de un producto por ítem; los precios cero requieren corrección o una exclusión aprobada, sin inventar precios.

**PENDIENTE de elección del usuario:** muestra de 25 CM o agrupación completa por medida. No se creó ni modificó ningún producto Shopify durante esta revisión. Se comprobó que aún no existe el handle `eka-siesa-1-38321`. No se recortaron variantes ni se publicaron precios cero. La consulta ERP completa se conserva únicamente en `apps/api/artifacts/catalog-38321-source.json`, ignorado.

Referencia: [productSet y límite de variantes](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/productSet).
