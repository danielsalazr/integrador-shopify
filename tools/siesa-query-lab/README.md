# Laboratorio SQL Siesa

Herramienta interna de desarrollo autorizada por el usuario. Solo prepara/prueba SELECT; no forma parte de NestJS, Angular ni workers y no sustituye el consumo HTTP de Conecta. No modifica `eureka-erp-integration`.

## Preparación

Desde la raíz del workspace, con Python 3.13 y Microsoft ODBC Driver 18 para SQL Server:

```powershell
python -m venv tools/siesa-query-lab/.venv
& tools/siesa-query-lab/.venv/Scripts/python.exe -m pip install -r tools/siesa-query-lab/requirements.txt
```

## Consultas

`catalog-make-to-stock`: catálogo por ítem y estado comercial ESTADO 1, sin pedidos/facturas ni filtros documentales. Parámetro único `itemId`; ejemplo en `catalog.parameters.example.json`. Hasta 5.000 filas, sin recortar para aprobar. Consulta y validación de 38321 en [CATALOGO_MAKE_TO_STOCK.md](../../docs/CATALOGO_MAKE_TO_STOCK.md). No se incorpora a la API ni sustituye un endpoint Conecta.

Para obtener las referencias de un seller en una sola consulta, usar **`purchase-history`**. Su único parámetro es `customerNit`: no filtra `itemId` ni aplica TOP. Conserva los seis meses, compañía 1, centro 001 y criterios documentales de la base original; no representa aún todo el histórico de la vida del cliente. Ver [validación del histórico](../../docs/VALIDACION_HISTORICO_SELLER.md).

```powershell
# Ejemplo ficticio predeterminado; para el cliente de validación, pasar su archivo privado
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py `
  --query purchase-history --save-private --trust-server-certificate `
  --parameters tools/siesa-query-lab/history.parameters.example.json `
  --erp-config ../eureka-erp-integration/src/main/resources/application-local.yml

# Control agregado independiente de los joins de descripciones, con los mismos parámetros
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py `
  --query purchase-history-control --save-private --trust-server-certificate `
  --parameters tools/siesa-query-lab/history.parameters.example.json `
  --compare-private-history tools/siesa-query-lab/.private/results/purchase-history.json `
  --erp-config ../eureka-erp-integration/src/main/resources/application-local.yml
```

Para compras reales, usar `--parameters tools/siesa-query-lab/.private/history-validation.parameters.json` en ambos comandos. No poner el NIT en ejemplos o argumentos. `purchase-variants` sigue disponible para comparar la consulta original por ítem.

El JSON de `purchase-history` incluye ahora `source` con consulta, hash del SQL, captura UTC y alcance. Puede importarse manualmente en Operación → Simulación para el seller con ese NIT asociado. Los archivos anteriores sin metadata deben regenerarse; la API no ejecuta el laboratorio ni accede a SQL Server. Ver [SIMULACION_CANDIDATURAS.md](../../docs/SIMULACION_CANDIDATURAS.md).

```powershell
# Analizar la consulta sin conexión ni credenciales
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py --query purchase-variants --validate-only

# Probar conexión usando la configuración ERP existente, leída solo en memoria
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py --query connection-check --erp-config ../eureka-erp-integration/src/main/resources/application-local.yml

# Consultar metadatos y guardar JSON local privado
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py --query schema-columns --row-limit 500 --save-private --erp-config ../eureka-erp-integration/src/main/resources/application-local.yml

# Consulta base con parámetros ficticios predeterminados
& tools/siesa-query-lab/.venv/Scripts/python.exe tools/siesa-query-lab/lab.py --query purchase-variants --erp-config ../eureka-erp-integration/src/main/resources/application-local.yml
```

El servidor actual usa certificado interno no confiable para este equipo. Para la prueba local se utilizó explícitamente `--trust-server-certificate`; la herramienta no lo acepta por defecto ni desactiva el cifrado. Si se utiliza una configuración con `encrypt`/`trustServerCertificate` explícitos, se conservan esos valores salvo la opción de confianza solicitada. No reutilizar esa excepción como configuración de despliegue.

Para parámetros reales, copiar `parameters.example.json` dentro de `.private/`, editarlo localmente y pasar `--parameters tools/siesa-query-lab/.private/parameters.json`. No poner valores en argumentos ni en archivos versionados. `?` se enlaza por ODBC en orden `top`, `customerNit`, `itemId`; nunca se concatenan valores.

La consola imprime solo nombre/hash de consulta, columnas, cantidad, tiempo y truncamiento. `--save-private` guarda filas JSON en `.private/results/<consulta>.json`, excluido de Git. Esos archivos pueden contener datos reales; no copiarlos a ejemplos ni logs. No se guardan credenciales ni SQL con parámetros interpolados.

## Límites y pruebas

- Catálogo explícito `QUERIES` en `lab.py`; los archivos SQL se editan/revisan en `queries/`.
- Parser T-SQL: una sola consulta SELECT/UNION; rechaza escrituras, SELECT INTO, bloqueos de actualización, ejecución externa y funciones personalizadas. Es una defensa de desarrollo; no es un sandbox completo para SQL hostil.
- Intención read-only, timeout de conexión 5 s y consulta 15 s, espera de locks 5 s, sin commit y rollback al salir. Consultas habituales: límite predeterminado 200, máximo 500 filas. `purchase-history`: límite predeterminado y máximo 50.000 filas, configurable hacia abajo con `--row-limit`; obtiene las referencias de todos los ítems en una ejecución SQL. `truncated=true` impide aprobar su validación técnica (salida 2). Estos límites no garantizan un costo pequeño de escaneo/ordenamiento.
- La garantía de permisos de solo lectura corresponde a un usuario SQL con permisos limitados. El laboratorio no crea usuarios ni cambia permisos; no afirma que las credenciales ERP existentes sean exclusivamente lectoras. `ApplicationIntent=ReadOnly` y rollback no reemplazan esos permisos.
- `purchase-variants.sql` reproduce la base del usuario: compañía 1, centro 001, seis meses, máximo 20 variantes. Esas condiciones observadas todavía no definen el histórico definitivo para candidaturas.

```powershell
Push-Location tools/siesa-query-lab
& .venv/Scripts/python.exe -m unittest -v
Pop-Location
```

## Paso a Conecta

El archivo `.sql` y el esquema de su respuesta son la base revisable para registrar la consulta en Conecta. Los marcadores ODBC `?` deben adaptarse al mecanismo real de parámetros del endpoint configurado; no se supone que Conecta acepte esa sintaxis ni SQL arbitrario recibido desde el navegador. Faltan un ejemplo de registro/configuración, su mecanismo de parámetros y una respuesta del endpoint final para validar el contrato JSON.

Detalle y resultados: [LABORATORIO_SQL_SIESA.md](../../docs/LABORATORIO_SQL_SIESA.md).
