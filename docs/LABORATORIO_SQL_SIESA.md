# Laboratorio SQL Siesa — decisión y validación del 2026-11-09

> Estado de traspaso revisado el 2026-12-22. El laboratorio sigue aislado y no forma parte del runtime. Para trasladar proyecto, sus archivos privados y configuracion VPN requieren entrega separada y segura. No copiar credenciales SQL al integrador ni a Markdown; ver TRASPASO_PROYECTO.md.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Conexión de pruebas confirmada el 2026-11-12

El usuario facilitó una conexión a Siesa QA, independiente de la conexión histórica del ERP. Configuración privada en `tools/siesa-query-lab/.private/qa-connection.yml`. Requiere VPN corporativa activa. Ante fallos de conectividad al usar ese destino, consultar al usuario si la VPN está activa.

La conexión y las lecturas funcionaron. Se verificó la referencia QA26111206 en el documento 001-PC-222933 de pruebas: 500 UND, precio 2200, descuento de línea 132000, IVA 183920 y total 1151920 COP; cantidad comprometida cero. El acceso permanece en el laboratorio de desarrollo y no se incorpora a NestJS/portal/workers.

La consulta de Bombay en QA encontró sucursales 001 y 100. La 100 está activa y marcada bloqueada; la 001 está inactiva y bloqueada. Estos datos comerciales de QA deben considerarse al elegir el tercero de la prueba del pedido Shopify #1002; ser candidato logístico no define el tercero de facturación.

## Decisión confirmada

El usuario solicita una herramienta interna para consultar directamente Siesa **solo en desarrollo**, construir el SQL y validarlo antes de utilizarlo en Conecta. La ejecución normal del proyecto consume endpoints Conecta que ejecutan la consulta preparada y retornan JSON. No se añade conexión SQL Server a NestJS ni Angular; tampoco se modifica ERP.

Se implementa en `tools/siesa-query-lab` como utilidad local de consola, con entorno Python y dependencias propios. No cambia el stack confirmado de la aplicación. No tiene endpoint HTTP ni editor SQL expuesto en el portal, ni carga sus resultados a las tablas de candidatos.

## Archivos

Actualización posterior: `purchase-history.sql` elimina TOP/filtro de ítem y obtiene todas las referencias del seller dentro de los filtros originales; `purchase-history-control.sql` permite contrastar conteos/cantidades sin joins de descripciones. **15 pruebas aprobadas**, muestra real de 91 ítems y 2.250 variantes sin incidencias. Ver `VALIDACION_HISTORICO_SELLER.md`.

- `lab.py`: validación T-SQL, parámetros ODBC, conexión, ejecución limitada y resumen redactado.
- `queries/connection-check.sql`: `SELECT 1` tipado.
- `queries/schema-columns.sql`: metadatos de los ocho objetos ya utilizados por la consulta aportada, a través de `sys.objects`, `sys.schemas`, `sys.columns` y `sys.types`.
- `queries/purchase-variants.sql`: SQL base real del usuario, convertido a marcadores ODBC sin modificar su alcance comercial.
- `parameters.example.json`: valores ficticios.
- `test_lab.py`: nueve pruebas de validación, parámetros, límites, rollback, errores y credenciales redactadas.
- `.venv/` y `.private/`: excluidos de Git; resultados JSON solo se guardan cuando se solicita `--save-private`.

Instrucciones reproducibles en [README del laboratorio](../tools/siesa-query-lab/README.md).

## Validación ejecutada

- **9 pruebas unitarias aprobadas**.
- Conexión directa real con configuración local de ERP leída en memoria: **1 fila**, `connectionOk`, sin truncar.
- Metadatos de los ocho objetos: **301 columnas**, sin truncar; JSON privado local para revisar el esquema. No se consultaron datos de clientes en esta lectura.
- Consulta base con cliente ficticio e ítem 1: **0 filas**, con seis columnas de respuesta esperadas, sin truncar. Comprueba sintaxis/ejecución, no un caso positivo de compras.
- No se realizaron escrituras en Siesa, ni cambios de permisos, ni cambios en el código/configuración versionados de ERP.
- El primer intento ODBC con validación del certificado falló por cadena no confiable. La comprobación se completó manteniendo cifrado y utilizando explícitamente `--trust-server-certificate` para aceptar el certificado interno en esta prueba. La opción no es predeterminada.

La consola muestra solo resumen técnico, nunca NIT, valores de parámetros, credenciales o mensaje original del driver. Se conservó el JSON de metadatos en `tools/siesa-query-lab/.private/results/schema-columns.json`.

## Límites de seguridad y negocio

La herramienta rechaza operaciones distintas de lectura y cierra sin commit; aun así, el parser, rollback y la intención read-only **no sustituyen una cuenta SQL con permisos exclusivamente de lectura**. No se han modificado ni certificado los permisos de la cuenta existente. No es un servicio para ejecutar SQL de usuarios no confiables. Los topes de filas/tiempo tampoco garantizan consultas de bajo costo: revisar planes y filtros antes de ampliar volumen.

No se usa el histórico parcial del laboratorio para descartar sellers. Siguen pendientes el alcance temporal/documental aprobado, devolución/anulación, equivalencias de unidades y SKU/variantes, integridad del histórico y validación con compras conocidas. El laboratorio permite investigar esas reglas sobre esquema real sin inventarlo.

## Siguiente paso

Preparar y revisar la consulta definitiva de compras y la consulta de equivalencias de referencias, usando los metadatos comprobados. Después registrarlas en Conecta con su mecanismo real de parámetros y validar el JSON del endpoint. No se ha inventado ni publicado un endpoint nuevo de Conecta.

Fuentes técnicas: [parser SQLGlot](https://sqlglot.com/sqlglot.html) y [opciones de conexión SQL Server: intención de lectura](https://github.com/MicrosoftDocs/sql-docs/blob/live/docs/connect/ado-net/connection-options.md). `ApplicationIntent` solicita intención/enrutamiento de lectura, no convierte instrucciones SQL en solo lectura.
