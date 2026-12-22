# Histórico consolidado por seller — 2026-11-09

## Solicitud e implementación

El usuario solicita obtener las referencias vendidas al seller sin filtrar `itemId`, evitando consultas independientes por cada ítem, y comprobar la información. Se implementa en el laboratorio SQL autorizado, sin modificar `erp-integration` ni la ejecución de la aplicación.

Consulta: `tools/siesa-query-lab/queries/purchase-history.sql`.

- Único parámetro: NIT del cliente/seller, enlazado mediante ODBC `?`.
- Se retiran el `TOP` y el filtro por ítem.
- Una fila por ítem/extensiones y descripciones del histórico; el validador detecta si varias descripciones producen una misma clave ítem/extensiones duplicada.
- Se mantienen compañía 1, centro `001`, últimos seis meses hasta hoy inclusive, estados 4/5, clases 511/517 y el HAVING positivo de clase 511 de la consulta original. Estos filtros heredados no constituyen una nueva decisión comercial sobre vigencia/devoluciones.
- Se añaden `quantityClass511`, `quantityClass517` y `lastDateClass511`. Las cantidades se mantienen separadas, sin asumir compra neta ni semántica de la clase 517.
- Orden por ítem y códigos de extensiones. No se pierde la identidad de variante agrupando solo por ítem.

Este resultado es una relación consolidada de referencias compradas dentro del alcance, no un extracto documento por documento ni inventario del seller.

## Resultado real

Se ejecutó contra Siesa con el cliente indicado por el usuario; su identidad se conserva únicamente en `.private/history-validation.parameters.json` y en el JSON privado de resultados.

| Comprobación | Resultado |
|---|---|
| Ítems distintos | 91 |
| Variantes ítem/extensiones | 2.250 |
| Tiempo de la consulta principal | Aproximadamente 5,6 segundos |
| Descarga truncada | No |
| Filas de otro cliente o con formato inválido | 0 |
| Claves de variante duplicadas | 0 |
| Columnas esperadas faltantes | 0 |
| Validación técnica | Aprobada |

La consulta principal trae todos esos ítems en **una ejecución SQL**, sin llamadas por cada `itemId`. Los límites de protección se ampliaron solo para este histórico: hasta 50.000 filas; si se alcanza un excedente, la descarga se marca incompleta y la validación no aprueba. Las consultas anteriores conservan su límite máximo de 500 filas.

## Contraste agregado

`queries/purchase-history-control.sql` usa los mismos filtros, agrupando las referencias desde ventas/ítems/clientes **sin unir las tablas de descripciones de extensiones**. Retorna una sola fila agregada. Es una comprobación adicional de desarrollo, no una consulta por ítem.

Comparación mediante `--compare-private-history`:

- Cantidad de variantes: coincide.
- Cantidad de ítems: coincide.
- Suma de cantidades de clase 511: coincide.
- Suma de cantidades de clase 517: coincide.
- Última fecha de clase 511: coincide.
- Integridad del histórico: aprobada.

Las sumas se comparan con aritmética decimal para detectar diferencias de joins; no representan un total comercial de unidades homogéneas, ya que la unidad de medida sigue pendiente. Este contraste avala la muestra ejecutada; no demuestra por sí solo la cardinalidad de todos los joins ni la validez comercial de cada documento.

Principal y control son lecturas separadas: si cambian ventas entre ambas o se cruza medianoche, pueden diferir y debe revisarse el corte/snapshot. La comparación debe usar el mismo cliente y período. El validador comprueba que el JSON principal pertenece al cliente parametrizado.

## Validaciones y pruebas

**15 pruebas unitarias aprobadas**, incluidas las nueve anteriores y casos de:

- Un solo parámetro, ausencia de TOP y de filtro de ítem.
- Varios ítems con variantes diferentes, conservando códigos.
- Cliente incorrecto, duplicados normalizados, cantidades no positivas en clase 511, valores no numéricos y fecha ausente.
- Columnas faltantes o descarga truncada: no aprueban.
- Lista vacía: consulta técnicamente válida, señalada como sin filas; no prueba una compra positiva.
- Más de 500 filas en una ejecución del histórico, con tope de protección.
- Contraste que detecta cantidades infladas, variantes faltantes, fecha diferente o identidad incorrecta.

Consola: solo resumen, sin NIT ni detalle de ventas. JSON privado: `tools/siesa-query-lab/.private/results/purchase-history.json`. Control y su comparación: `.private/results/purchase-history-control.json`. Ambos excluidos de Git. Comandos en el [README del laboratorio](../tools/siesa-query-lab/README.md).

## Pendientes para la aplicación

No se cargó este resultado a candidaturas ni se modificó el seller del piloto. Falta validar comercialmente estados/documentos/devoluciones, período, centro/sucursal y unidad, y definir el refresco/completitud del histórico. Después se registra la consulta en Conecta, se adapta al mecanismo real de parámetros y se valida el contrato JSON del endpoint. La aplicación continuará consumiendo HTTP, sin acceso SQL directo.
