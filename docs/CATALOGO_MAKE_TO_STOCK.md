# Catálogo vendible MAKE TO STOCK — 2026-11-09

## Regla confirmada

El usuario indica que Shopify debe ofrecer únicamente referencias **ESTADO 1-MAKE TO STOCK**. La clasificación se aplica al catálogo elegible y a su disponibilidad; no debe depender de que exista una factura o pedido aprobado. No cambia la naturaleza del histórico de compras de los sellers.

La consulta adjunta del usuario relaciona `v121.v121_rowid_entidad_item_ext` con `t753_mm_movto_entidad_columna` y `t741_mm_maestro_detalle`. El **maestro 3** contiene `ESTADO 1` / `MAKE TO STOCK`; el maestro 1051 define otro atributo, estado de manufactura. Se confirmaron por metadatos los campos usados.

`f_20_00000014_M121` es el nombre de la columna en la salida de inventario y está mapeado por ERP a `itemStatus`. No se asume que esa columna sea un campo directo de v121. La consulta de catálogo obtiene la clasificación desde los maestros efectivamente inspeccionados.

## Consulta preparada

Archivo: `tools/siesa-query-lab/queries/catalog-make-to-stock.sql`, consulta registrada en el laboratorio como `catalog-make-to-stock`. Compañía 1; único parámetro `itemId`, destinado a revisar un ítem completo. Para una futura consulta global deberá retirarse ese filtro técnico y comprobarse su volumen/completitud antes de registrarla en Conecta.

No consulta tablas 430/431, facturas ni ventas. No utiliza aprobaciones, remisión, facturación, tipos documentales, centro del documento, fechas de creación/entrega, manufactura SEM ni exclusión por instalación 100. Conserva ítem/extensiones/código de barras, descripción, estado comercial y bandera de activo. La bandera activa se expone sin convertirla en condición comercial adicional en esta consulta.

Agrupa los valores del maestro 3 por entidad y exige un solo código distinto. Estados contradictorios quedan excluidos; no se elige uno ordenando alfabéticamente con ROW_NUMBER o MAX. Los códigos de color se conservan como texto, incluyendo alfanuméricos de cinco caracteres. No se presupone herencia desde la entidad del ítem: se mantiene la relación por entidad de extensión de la consulta aportada.

## Validación del ítem 38321

Consulta real de solo lectura, desde el laboratorio aislado, no desde API/portal/workers:

- **189 variantes únicas ESTADO 1**, sin truncamiento, todas con bandera activa 1.
- Las 189 coinciden por ítem, extensiones y barcode con las filas del endpoint HTTP existente `/v1/items/info`, lista 001.
- **Ninguna tiene precio cero**. Las 30 filas con precio cero del conjunto anterior de 2.831 no pertenecen a este subconjunto.
- **16 medidas**; máximo 49 colores por medida. No hay diferencias de precio entre colores de una misma medida en este subconjunto.
- Incluye color alfanumérico `00A19`, que la validación numérica actual del catálogo aún rechaza.

Por tanto, el conjunto comercial pertinente para este ítem queda dentro del límite efectivo de Shopify de 2.048 variantes por producto. No se necesita cambiar el SKU ni agrupar productos por medida por ese límite para este caso. El límite interno de 100 y la lectura/verificación paginada del módulo actual deben ajustarse antes de crear el producto de 189 variantes.

**18 pruebas del laboratorio aprobadas**, incluidas tres nuevas para parámetros, dependencias de tablas, lectura exclusiva, detección de estados contradictorios y separación de bandera activa. La consulta real devuelve 189 filas; el contraste HTTP confirma identidades y precios.

## Ejecución

Desde `tools/siesa-query-lab`, con un JSON de parámetros local `{"itemId":38321}` en `.private/`:

```powershell
.venv/Scripts/python.exe lab.py --query catalog-make-to-stock --parameters .private/catalog-38321.parameters.json --save-private --trust-server-certificate --erp-config ../../../eureka-erp-integration/src/main/resources/application-local.yml
```

Resultados solo en archivos ignorados del laboratorio y `apps/api/artifacts/catalog-38321-mts-validation.json`. La consola no imprime credenciales ni información de clientes.

## Estado de implementación

Consulta y validación **completadas en laboratorio**. **PENDIENTE:** exponer la clasificación completa mediante una interfaz HTTP real —Conecta o una nueva interfaz ERP aprobada en rama desde AIIntegration— e incorporarla a la carga y sincronización. No se modificó ERP ni se conectó SQL Server al integrador.

No se crearon, borraron, despublicaron ni modificaron productos/inventario Shopify durante esta revisión. La consulta validada todavía **no cambia el comportamiento del módulo en ejecución**. Debe definirse el tratamiento de referencias ya publicadas que dejen de ser ESTADO 1 para no conservar disponibilidad antigua, y distinguir ausencia por saldo cero de clasificación desconocida/error de fuente.
