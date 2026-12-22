# Simulación de candidaturas — piloto 2026-11-09

## Alcance autorizado

Actualización: los pedidos reales de prueba se consultan ahora en **Operación → Pedidos Shopify**, con equivalencias verificadas del catálogo y el mismo importador de histórico consolidado. La pantalla de este documento conserva sus pedidos ficticios local-demo. Ver [PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md](PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md).

El usuario autorizó implementar equivalencias SKU Shopify → ítem/extensiones Siesa y revisar todas las líneas de un pedido contra el histórico del seller, desde operación y guardando evidencia, **sin activar ofertas ni modificar asignaciones**.

Pantalla: `/operations/simulation`, menú Operación → Simulación, Angular en 4210. API NestJS en 3010; módulo `simulation`. Solo operación, sesión y CSRF. No se consulta SQL Server desde la API.

El histórico completo todavía no está registrado en un endpoint Conecta confirmado. Por ello el piloto importa manualmente el JSON del laboratorio validado; no se inventa una ruta externa. Sustituir esta carga por HTTP Conecta es el siguiente trabajo de integración.

## Uso

1. Crear/asociar el NIT del seller desde Sellers.
2. En Simulación, registrar el SKU exacto del pedido, ítem Siesa y códigos de extensiones. Vacío significa sin extensión; no usar descripciones como códigos. Unidad opcional, aún no contrastada con el histórico.
3. Seleccionar pedido y seller. Importar el JSON `purchase-history.json` del laboratorio actualizado; su NIT debe coincidir con el seller seleccionado.
4. Elegir una muestra histórica explícita o usar la última importada. Pulsar Simular pedido.
5. Revisar líneas, faltantes, fecha/huella de la muestra y limitaciones. El resultado queda en Simulaciones recientes y se puede abrir después de recargar.

El piloto conserva la tienda `local-demo` existente: todavía no representa pedidos obtenidos de Shopify real. Se asume un SKU único por referencia en esa tienda; SKUs repetidos/ambiguos de Shopify requieren resolver el identificador de variante antes de una integración real. Las equivalencias son manuales y no se proclaman verificadas contra el catálogo por el solo hecho de registrarlas.

## Reglas de comparación

- **Candidato simulado:** todas las líneas tienen equivalencia y aparecen exactamente por ítem + extensión 1 + extensión 2 en la muestra del seller activo y con identidad asociada.
- **Referencias faltantes en la muestra:** existen equivalencias para todas las líneas, pero alguna clave no aparece en el histórico importado.
- **Validación incompleta:** falta equivalencia, histórico, identidad, líneas o habilitación del seller.
- La cantidad histórica no se compara contra la cantidad pedida: el histórico es evidencia de compras, no inventario. Incluso un candidato simulado deberá verificar existencias fuera del sistema antes de aceptar un pedido.
- No se mezclan extensiones diferentes ni se eliminan ceros iniciales; se conserva comparación exacta. Espacios externos se normalizan al importar, NULL de extensión equivale a código vacío.
- La unidad no viene en la consulta actual: todos los resultados advierten que falta validar esa dimensión. Nunca se presenta la simulación como candidatura definitiva.
- Escenario de seis meses, compañía 1 y centro `001`, heredado de la consulta. Vigencia definitiva, devoluciones, sucursales/unidades y reglas comerciales siguen PENDIENTES; una ausencia solo describe esa muestra y alcance.

## Histórico y privacidad

El laboratorio ahora añade `source` al JSON: nombre de consulta, SHA-256 del SQL, captura UTC, compañía, centro y meses. Regenerar archivos antiguos que no incluyan esos datos con el comando documentado en `tools/siesa-query-lab/README.md`.

Importación multipart de hasta 20 MiB. La API no confía en un simple `validation: true`: vuelve a comprobar alcance, fecha de captura válida/no futura, no truncamiento, pertenencia al NIT guardado, claves, duplicados, cantidades y fecha de cada fila. Un archivo incompleto, de otro seller o sin metadata se rechaza por completo. La asociación del NIT no se modifica desde este módulo.

La procedencia se declara **manual_lab**. Es una evidencia cargada por operación, no una firma criptográfica del ERP ni prueba de integridad comercial de la fuente. La huella permite identificar el archivo recibido, pero no autentica su contenido; la fecha procede del exportador local y la vigencia comercial no se decide automáticamente.

Solo se persisten referencias normalizadas, identificación/fecha/huellas de la muestra y actor de importación. No se guarda el JSON bruto, NIT, nombres de archivos, cantidades de ventas ni descripciones en las tablas de simulación. En la base solo permanece el NIT ya autorizado del registro seller. No se imprime contenido en logs.

## Persistencia y API

Migración `005_candidate_simulation.sql`:

- `reference_mappings`: SKU único por tienda, claves Siesa, unidad opcional, actor/fecha. Repetir el mismo mapeo es idempotente; un mapeo diferente para el mismo SKU devuelve 409. Corrección/revisión futura PENDIENTE.
- `simulation_histories` y `simulation_history_references`: muestras sin sobreescritura por la API, huellas, fechas y referencias. Repetir el mismo archivo para el seller devuelve la muestra existente. La inserción de cabecera y todas las referencias es transaccional.
- `candidate_simulations`: resultado con pedido/seller/muestra/usuario y evidencia completa de líneas/equivalencias al ejecutar. Una ejecución nueva crea un registro nuevo; no altera resultados previos ni es una orden de asignación.

| Método | Ruta propia | Uso |
|---|---|---|
| GET | `/api/operations/simulation` | Equivalencias, últimos 100 pedidos, últimas 100 muestras y 20 simulaciones. |
| POST | `/api/operations/simulation/mappings` | SKU, itemId, extension1Code, extension2Code, unitCode opcional. |
| POST | `/api/operations/simulation/histories/:sellerId` | Archivo `history` multipart. |
| POST | `/api/operations/simulation/evaluate` | orderId, sellerId, historyId opcional. |
| GET | `/api/operations/simulation/evaluations/:id` | Evidencia conservada de una simulación. |

La lectura de pedido, mappings y muestra ocurre con snapshot transaccional consistente; las claves de la muestra seleccionada no cambian por la API. La evidencia conserva las equivalencias usadas incluso si posteriormente se desarrolla un flujo de corrección. Un histórico de otro seller se rechaza. No se llama al servicio dispatch, a sus escrituras ni a SQL Server.

## Validación ejecutada

- **30 pruebas backend + 40 de integración + 29 frontend = 99 aprobadas**.
- **15 pruebas del laboratorio aprobadas**. El formato actualizado de una lectura real de 2.254 variantes se comprobó con el importador sin cargar esa información a PostgreSQL del piloto. El histórico se había actualizado respecto a la muestra previa de 2.250 variantes; las capturas son lecturas en momentos distintos.
- Compilaciones NestJS/Angular correctas y migración aplicada al piloto.
- Integración en base aislada: permisos, CSRF, equivalencias concurrentes, conflictos, importación atómica/idempotente, cliente incorrecto, truncamiento, líneas faltantes, extensiones, ausencia de histórico, seller inactivo y evidencia recuperable.
- Se compararon pedidos, ofertas, tareas y rotación de sellers antes/después de simular: sin cambios.
- Edge/Playwright con datos ficticios: importación → incompleto → guardar equivalencias → referencias faltantes → completar muestra → candidato simulado → recarga/reapertura de evidencia → escritorio y móvil 390 px. El pedido conserva su estado original.

Ejecución: `npm test` y `npm run test:integration` en `apps/api`; `npm test`, `npm run build` y `npm run test:e2e:simulation` en `apps/portal`. Capturas locales ignoradas en `apps/portal/artifacts/simulation-desktop.png` y `simulation-mobile.png`.

## Próximos pasos

Confirmar reglas temporales/documentales y unidad; validar equivalencias con catálogo real; registrar/consumir el histórico desde Conecta con contrato real; acordar vigencia y publicación atómica. Solo después conectar la decisión validada con la rotación de ofertas. No se modificó `erp-integration`; cualquier cambio suyo requerirá rama nueva desde `AIIntegration`.
