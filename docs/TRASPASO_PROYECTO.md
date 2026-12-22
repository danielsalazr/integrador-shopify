# Traspaso técnico — Shopify ↔ Siesa EKA

Fecha de corte: **2026-12-22**. Este documento consolida la continuidad del proyecto para otra persona, usuario de Windows o sesión de desarrollo. Leer primero este archivo, [AGENTS.md](../AGENTS.md), [contexto](CONTEXTO_PROYECTO.md), [arquitectura](ARQUITECTURA.md) y [decisiones](DECISIONES_Y_PENDIENTES.md). Los apartados fechados de documentos anteriores son antecedentes; no sustituyen el estado de este traspaso.

## 1. Objetivo y reglas del negocio confirmadas

Una tienda Shopify vende productos EKA; Siesa registra catálogo, precios, disponibilidad comercial y documentos ERP. La plataforma puede encargar la entrega a un seller mayorista o asumirla como EKA.

- Seller: cliente mayorista con NIT asociado en PostgreSQL. Debe haber comprado históricamente **todas las referencias/variantes** del pedido para ser candidato; no se deduce su inventario actual ni se publica stock de sellers.
- La oferta es exclusiva para un solo seller durante 20 minutos. Puede aceptar varios pedidos si es candidato. La selección rota entre aptos para repartir oportunidades.
- Búsqueda máxima de dos horas; después el pedido queda a cargo de EKA. Con datos completos y cero candidatos también se espera ese plazo. Si faltan históricos o equivalencias, recepción queda pendiente de datos y reintenta: no equivale a descartar candidatos.
- Al aceptar, el seller verifica su inventario en su propio sistema. Gestiona sus pedidos, relación de lo despachado, guía, fotografía y confirmación. Se permite confirmar con evidencias incompletas, mostrando advertencia y solicitando completarlas; cantidades y fecha de confirmación quedan fijas.
- Pedido comercial Siesa en **bodega 104**, configurable. Esto aplica tanto a seller como a EKA. Se distingue responsable en PostgreSQL; las fuentes EKA incorporan identificación en notas y restricciones para no ejecutarles el flujo financiero seller.
- Disponibilidad propia: grupo **ECM**, bodegas 001 y 104; fórmula existencia menos comprometido. Siesa reduce disponibilidad al comprometer. Las ausencias del reporte completo equivalen a cero. No descontar compromisos dos veces.
- Si EKA tiene mercancía en 001, un operador realiza traslado a 104 y compromiso; Aurora WMS gestiona remisión/factura. El alcance del integrador para EKA es crear/identificar el pedido y consultar avance.
- UND = una unidad. MT se venderá por rollo, pero el factor sigue pendiente: publicación MT bloqueada.
- Lista de precios inicial 001, parametrizable. Se aplazan otras listas y la aplicación por región del comprador.
- Catálogo objetivo: solo ESTADO 1-MAKE TO STOCK. Una referencia por ítem con sus extensiones como variantes; SKU/código de barras por combinación. Extensión 1 = medida y extensión 2 = color; código de color de cinco dígitos conservado como texto, nombre y código visibles.
- Flujo seller previsto: compra al seller con descuento parametrizable, inicialmente 30%, entrada de inventario en 104 y salida comercial. No confundir validaciones manuales exitosas con automatización completa desde la confirmación del seller.
- Cambios de fecha por faltantes EKA: fuente y reglas pendientes. Deben ser parametrizables y programables. Si comprador no responde, continuar el pedido, sin registrar aceptación expresa. Tres días fue un ejemplo y no es una regla activa.

## 2. Estado implementado y límites

| Frente | Implementado / validado | Pendiente o límite |
|---|---|---|
| Portal | Angular, colores EKA, operación/seller, alerta roja animada, ofertas, pedidos e históricos | Actualiza vistas por consulta periódica; SSE/Web Push pendientes |
| Autenticación | NestJS, BCrypt compatible con Spring, sesiones PostgreSQL, CSRF, rol y membresía seller | No depende de eureka-security; híbrido, recuperación y administración completa pendientes |
| Sellers | Alta, NIT asociado, identidad enmascarada, auditoría, deduplicación | Históricos completos aún importados por operación |
| ORM | TypeORM 1.1.4 en sellers y auditoría, repositorios y transacciones | Otros módulos siguen con pg; sin sincronización automática del esquema |
| Catálogo | Carga unitaria/masiva, equivalencias Shopify/Siesa, precios 001, colores y SKU | Clasificación MTS validada en laboratorio y usada en piloto específico; su fuente HTTP y filtro general deben completarse |
| Inventario | Captura y publicación UND, grupo y ubicación configurables, conciliación y programador | MT/rollos y estrategia final de reservas por pedidos pendientes |
| Recepción Shopify | Pedidos de prueba pagados/no cancelados/sin preparar, cola PostgreSQL, búsqueda automática, deduplicación, recuperación paginada cada 5/10 min | Producción y ciclo de modificaciones/cancelaciones posteriores pendientes |
| Webhook | Receptor firmado, cuerpo original, evento y cola persistidos antes de 200 | Sin suscripción real conectada: faltan secreto y URL HTTPS pública |
| Ofertas | Exclusividad, rotación, 20 minutos, dos horas, aceptación persistente, fallback EKA | No usar resultados incompletos como ausencia real de candidatos |
| Despachos | Borrador, cantidades, foto privada, guía, confirmación y actualización posterior de evidencias | Confirmación de despacho no demuestra por sí sola entrega final al comprador |
| Venta Siesa | Preview, envío y conciliación idempotentes por Conecta QA; bodega 104 | Homologación completa de comprador final y automatización integral pendientes |
| Compra seller | Conector XML/WSUNOEE por relay, descuento, revisiones explícitas y auditoría | Fuente HTTP completa para reconciliar documentos/pendientes y automatismo completo |
| Entrada O.C. | Conecta JSON QA 142948, preview, envío, conciliación y panel | No asumir que queda encadenada automáticamente en toda confirmación seller |
| Salida seller | Compromiso XML y remisión/factura Conecta con secuencia y conciliación HTTP | Activación completa desde despacho y transportador real homologado pendientes |
| Gestión EKA | Panel separado, fuente identificada, creación en 104 y consulta periódica | Datos fiscales completos, creación automática y fechas Shopify pendientes |

## 3. Stack, carpetas y fronteras

- Node: ramas 22 (desde 22.12) o 24 según `engines`. npm 11.6.2 es la versión validada para instalar con los lockfiles.
- `apps/api`: NestJS/TypeScript, PostgreSQL, `pg`, TypeORM y Redis/BullMQ. Ver `package.json` y `package-lock.json` para versiones exactas.
- `apps/portal`: Angular/TypeScript, componentes standalone y proxy `/api` hacia 3010. Puerto 4210.
- `apps/api/src/database/migrations`: **20 migraciones SQL**, de 001 a 020, registradas en `schema_migrations`. Son el único mecanismo de actualización del esquema.
- `apps/api/src/database/orm.ts` y `entities/`: DataSource y entidades seller/auditoría. Pool ORM hasta dos conexiones, pg hasta ocho. No mezclar operaciones de ambos pools esperando una transacción común.
- `apps/api/src/modules`: auth, sellers, simulation, catalog, inventory, order-review, order-intake, dispatch, shipments, siesa-orders, purchases, purchase-receipts, siesa-outbound y eka-orders.
- `apps/api/src/integrations`: clientes Shopify, Conecta y adaptadores ERP HTTP. `src/workers`: programadores y tareas persistentes.
- `tools/siesa-query-lab`: herramienta aislada para SELECT directos a SQL Server, exclusivamente para desarrollar/validar consultas. No importar en API, workers ni portal.
- La app regional React Router es otro frente; no fusionarla ni reescribirla.
- Se trabajó además en un proyecto separado llamado `nuevo-proyecto-siesa` y un recurso Python de O.C. dentro de suggested-order. No figuran como carpetas de esta raíz revisada: su entrega y estado deben verificarse por separado.

## 4. Integraciones externas y entornos

El integrador en ejecución **no conecta SQL Server directamente**. Usa Conecta y HTTP real disponible; no inventar endpoints, tablas ni capacidades.

| Servicio | Papel en el piloto | Consideración |
|---|---|---|
| ERP HTTP 9001 | Histórico parcial y catálogo | Fuente separada de inventario QA; comprobar configuración privada, permisos y VPN |
| ERP relay 9002 | Ejecuta XML de compras/compromisos por WSUNOEE QA | No asumir que sus consultas SQL apuntan a QA; está reservado al relay |
| ERP HTTP 9003 | Lectura de inventario QA con ECM | Se configura con `ERP_INVENTORY_BASE_URL`, sin cambiar histórico/catálogo |
| Shopify | Tienda de desarrollo configurada en `.env` | Credenciales y dominio se entregan por canal privado; no hardcodear |
| Conecta QA | Pedidos, entradas y salida comercial | Credenciales privadas; resultados ambiguos requieren conciliación, nunca reenvío ciego |
| WSUNOEE QA | `https://wsekacorpru.siesacloud.com:8043/wsunoee/wsunoee.asmx` | XML debe seleccionar la base QA correcta y usuario con permisos |
| WSUNOEE productivo | Mismo host, puerto **8042** | No habilitar escrituras reales sin autorización explícita |

9001/9002/9003 son instancias locales de apoyo del piloto, no servicios iniciados por el comando raíz. Su configuración y proyectos deben entregarse aparte. Siesa puede requerir VPN. Si una consulta falla por conectividad, consultar primero si la VPN está activa.

`../eureka-erp-integration` está autorizado para ejecutar/consumir HTTP. Evitar modificarlo; si hace falta, crear **una rama nueva desde AIIntegration**, no editar directamente esa rama. `eureka-security`, `eureka-suggested-order` y Aurora WMS fueron referencias; no son dependencias que el arranque raíz prepare automáticamente.

## 5. Instalación nueva con Docker

Desde la raíz, instalar Node compatible y Docker Desktop con contenedores Linux. Copiar código, lockfiles, SQL, `infra`, `scripts` y documentación. Los archivos `.env` se preparan por separado.

```powershell
npm run dev
```

El comando instala dependencias faltantes con npm 11.6.2, crea `.env` API desde el ejemplo solo si falta, inicia PostgreSQL/Redis, compila API, aplica migraciones y ejecuta API/portal. **No crea cuentas automáticamente ni levanta adaptadores ERP.** Usa Ctrl+C para detener aplicaciones; los volúmenes se conservan. `docker compose stop` detiene dependencias sin borrar datos.

- Portal: `http://127.0.0.1:4210/login`.
- API: `http://127.0.0.1:3010/api`.
- PostgreSQL: puerto predeterminado 55432, configurable con `POSTGRES_PORT` en `.env` de la raíz.
- En el equipo de origen Windows reservó 55432: se cambió a **15432**. `.env` API tiene sus dos URLs PostgreSQL ajustadas a ese puerto. Estas configuraciones privadas no viajarán en Git.
- Redis: loopback 56379.

Para reproducir el puerto alternativo en destino, crear `.env` raíz con `POSTGRES_PORT=15432` y ajustar los puertos de `DATABASE_URL` y `TEST_DATABASE_URL` en `apps/api/.env`. No cambiar el puerto interno 5432 del contenedor. No corregir problemas de arranque borrando volúmenes.

En instalación vacía, después de migrar, ejecutar desde `apps/api`:

```powershell
npm run auth:bootstrap
```

Crea cuentas locales de operación y tres sellers ficticios, y guarda contraseñas aleatorias en `.local-accounts.json`, ignorado por Git. **No crea automáticamente el usuario del seller real Bombay**. Repetir no cambia contraseñas de cuentas ya existentes; si falta el archivo local pero la cuenta existe en la BD, este comando no recupera la contraseña anterior. No ejecutar `demo:seed` en una restauración esperando recuperar datos reales: solo añade demostraciones.

## 6. Ejecución sin Docker

Es posible instalar PostgreSQL y Redis localmente (Redis puede ejecutarse mediante WSL). Crear previamente `eka_integrator` y `eka_integrator_test`, propietario y permisos correspondientes. Ajustar conexiones privadas a puertos reales y mantener loopback y `LOCAL_DEMO_MODE=true`.

En `apps/api`:

```powershell
npx --yes npm@11.6.2 ci
npm run build
npm run db:migrate
npm start
```

En otra terminal, `apps/portal`:

```powershell
npx --yes npm@11.6.2 ci
npm start
```

Las migraciones crean tablas/índices/funciones, no el servidor ni la base PostgreSQL. **No existen aún comandos `dev:local` o `dev:docker`: fueron una propuesta.** El `npm run dev` raíz todavía intenta iniciar Docker.

## 7. Traspaso conservando información

### Código y archivos privados

La copia del repositorio debe incluir los cambios y lockfiles recientes. No dar por hecho que cambios locales ya están publicados en un remoto. Revisar el mecanismo de entrega con la persona receptora.

Por canal privado y con acceso restringido, entregar o regenerar según corresponda:

- `apps/api/.env`: conexiones, Shopify, Conecta y credenciales del relay. `.env` raíz: puerto Compose alternativo.
- `apps/api/.local-accounts.json`: solo si se conservarán las cuentas locales del entorno. La base conserva hashes de contraseñas; el JSON es un recurso privado con contraseñas en claro.
- Configuración privada de los adaptadores ERP y acceso VPN.
- `tools/siesa-query-lab/.private/` y exportaciones de `apps/api/artifacts/` **solo si son necesarias**, por contener datos reales/respuestas privadas. Las colecciones Postman también son entrega privada.

No incluir secretos, NIT, tokens, contraseñas, dumps ni PII en Markdown/Git o frontend. No copiar `node_modules`, `dist` ni caches; reconstruir desde lockfiles.

### Base PostgreSQL

Es esencial transferir la base si se quieren conservar sellers, NIT asociados, usuarios, membresías, históricos, equivalencias Shopify, pedidos, ofertas, evidencias/fotografías, auditoría, documentos ERP conciliados y programaciones. Las migraciones por sí solas no reconstruyen esos datos.

Antes de la copia final, detener API y portal en origen y destino; conservar PostgreSQL disponible. Esto evita dos receptores creando ofertas/operaciones sobre copias distintas del mismo piloto y permite tomar un corte consistente. Revisar qué programaciones se reactivarán al iniciar la copia. No reenviar documentos ya emitidos en QA.

Ejemplo de respaldo Docker en origen, desde la raíz (no ejecutado como parte de esta actualización documental):

```powershell
New-Item -ItemType Directory -Force apps/api/artifacts | Out-Null
docker compose exec -T postgres pg_dump -U eka_local -d eka_integrator -Fc -f /tmp/eka_integrator.dump
docker compose cp postgres:/tmp/eka_integrator.dump ./apps/api/artifacts/eka_integrator.dump
```

Transferir el archivo por canal seguro. En destino preparar PostgreSQL y una base **vacía** compatible antes de aplicar las migraciones de aplicación. Si el arranque ya creó tablas, no restaurar encima ni borrarlas automáticamente: preparar una base vacía y ajustar la conexión.

```powershell
docker compose up -d --wait postgres redis
docker compose cp ./apps/api/artifacts/eka_integrator.dump postgres:/tmp/eka_integrator.dump
docker compose exec -T postgres pg_restore --exit-on-error --no-owner -U eka_local -d eka_integrator /tmp/eka_integrator.dump
```

Comprobar éxito y revisar tablas/configuración. Después ejecutar `npm run dev`; `schema_migrations` restaurada evita repetir SQL aplicado. Los ejemplos usan el usuario ficticio de Compose; si se cambió, adaptar el comando y permisos. Para PostgreSQL nativo, utilizar sus herramientas equivalentes `pg_dump`/`pg_restore` sin publicar credenciales en el comando.

No es necesario trasladar la base de pruebas, que las suites reinician. Redis contiene trabajos/cache; las tareas de ofertas se reconstruyen desde PostgreSQL, pero no declarar que todo estado de Redis es prescindible sin revisar sus consumidores. Para una copia fiel completa considerar también el volumen Redis. No ejecutar `docker compose down -v`.

Cambiar el usuario Windows no reasigna automáticamente volúmenes de Docker Desktop, permisos de carpetas, VPN ni procesos del usuario anterior. Preferir respaldo/restauración verificados.

## 8. Configuración privada por grupos

El inventario exacto de variables y ejemplos está en `apps/api/.env.example`; no copiar valores reales a este documento.

| Grupo | Variables / configuración |
|---|---|
| Local | `NODE_ENV`, `LOCAL_DEMO_MODE`, `PORT`, `DATABASE_URL`, `TEST_DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT` |
| Puerto Compose | `.env` raíz: `POSTGRES_PORT`; debe coincidir con ambas URLs de PostgreSQL |
| ERP HTTP | `ERP_HISTORY_BASE_URL`, `ERP_INVENTORY_BASE_URL`; las variables de diagnóstico `ERP_HISTORY_SELLER_ID`/`ERP_HISTORY_ITEM_ID` no sustituyen la identidad del seller en BD |
| Shopify | `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_ACCESS_TOKEN`, `SHOPIFY_API_VERSION` |
| Webhook | `SHOPIFY_WEBHOOK_SECRET`, URL HTTPS pública y suscripción real `orders/paid` |
| Conecta | `CONEKTA_CONNI_TOKEN`, `CONEKTA_CLIENT_ID`, `CONEKTA_CONNI_KEY`, URLs QA admitidas de pedidos/entradas |
| Siesa | `SIESA_ORDER_WAREHOUSE`, `SIESA_QA_PURCHASE_ENDPOINT`, `SIESA_QA_SOAP_URL`, `SIESA_QA_XML_USER`, `SIESA_QA_XML_PASSWORD` |
| Evidencias | `SHIPMENT_REQUIRE_EVIDENCE=false` permite confirmar con advertencia |

Intervalos/habilitación de recepción, inventario, seguimiento EKA y porcentaje de compras son configuraciones **persistidas en PostgreSQL**, no exclusivamente variables de entorno.

## 9. Seguimiento y estado verificado en origen

Revisión de solo lectura del 2026-12-22: migraciones 001–020 aplicadas; recepción Shopify habilitada cada cinco minutos, último recorrido sin error; inventario habilitado cada 15 minutos con ECM; seguimiento EKA habilitado cada cinco minutos. Son datos del origen, no valores garantizados para una instalación nueva.

Rutas para continuar:

| Ruta portal | Uso |
|---|---|
| `/operations/shopify-orders` | Recepción automática, errores, datos pendientes, consulta/captura/evaluación |
| `/operations/orders` | Monitor global, ofertas y responsable |
| `/operations/eka-orders` | Pedidos EKA y evolución ERP |
| `/operations/sellers` | Alta e identidad de sellers |
| `/operations/simulation` | Equivalencias/históricos y validación provisional |
| `/operations/catalog` | Productos y carga Shopify |
| `/operations/inventory` | Capturas, publicación y programación |
| `/operations/purchases` | Compras y entradas de sellers |
| `/seller/opportunities` | Alarma, oferta y aceptación |
| `/seller/orders`, `/seller/history` | Gestión y registro de despachos |

El receptor `POST /api/webhooks/shopify/orders-paid` está implementado; no implica suscripción activa. Verifica firma sobre cuerpo original, dominio/tema, persiste evento+cola antes de 200. La consulta paginada de respaldo es independiente y recupera los pedidos elegibles accesibles al token. Tras reiniciar API se recupera la cola; no depende de mantener navegador abierto. No publicar toda la API local para exponer ese receptor.

## 10. Pruebas y comprobaciones de entrega

Validación más reciente de la incorporación ORM: compilación API, **74 pruebas unitarias y 17 de integración** de sellers/asignación aprobadas. La suite completa anterior a ORM pasó 83 casos; posteriormente se añadió un caso HTTP de webhook y dos casos ORM. No presentar esos antecedentes como una nueva ejecución completa de todas las integraciones. Compilación Angular y validaciones QA de documentos tienen fechas en sus documentos específicos.

```powershell
# Desde apps/api
npm test
npm run test:integration

# Desde apps/portal
npm run build
```

Integración usa exclusivamente `eka_integrator_test` en loopback y reinicia tablas de esa base. Mantener distinta de la base operativa. ERP/Shopify se simulan en las suites; ejecutar las suites no debe implicar crear documentos financieros reales. `test:spring-compat` requiere Java y puede descargar dependencias aisladas. E2E del portal sí añade datos ficticios al piloto preparado: revisar su README antes de ejecutarlo.

Checklist receptor:

- [ ] Código, lockfiles, documentación y migraciones disponibles; dependencias reinstaladas.
- [ ] Entornos/configuración privada recibidos o regenerados sin subir secretos.
- [ ] Origen detenido antes de habilitar copia; respaldo/restauración comprobados si se conservan datos.
- [ ] Bases y puertos correctos; contenedores o servicios locales saludables.
- [ ] Migraciones aplicadas; ORM sin synchronize/dropSchema.
- [ ] Login operación y seller probado sin alterar asignaciones previas.
- [ ] Históricos/equivalencias presentes; cuenta del procesador automático habilitada con rol operación.
- [ ] Programaciones revisadas: solo una instancia activa sobre la copia elegida.
- [ ] VPN y adaptadores comprobados, con QA/productivo separados.
- [ ] Pedidos y documentos existentes reconocidos sin duplicarlos; errores y pendientes visibles.
- [ ] Pruebas ejecutadas en base aislada y resultados registrados con fecha.

## 11. Pilotos realizados y siguiente trabajo

Antecedentes reproducibles, no instrucciones para reenviar: Shopify #1002 se evaluó apto para Bombay; venta QA 001-PC-222935 en 104, compra con descuento 001-OCN-35715, entrada 001-CRN-42286, remisión 001-RM-597986 y factura 001-FVN-317526. La O.C. 35714 quedó como prueba sin entrada al descubrirse ausencia del descuento. Repetir documentos requiere autorización y referencias distintas, no borrar la idempotencia.

El rechazo de compra atribuido inicialmente al calendario resultó relacionado con permisos de usuario, según confirmó el usuario. No asumir que debe cambiarse el calendario ni repetir escrituras SQL para resolverlo. El transportador 9999/001 y perfil genérico usados en facturación fueron autorización **solo QA**, no valores productivos predeterminados.

Prioridades para quien continúa:

1. Completar recepción segura del entorno y validar datos, cuentas, puertos y adaptadores.
2. Conectar webhook cuando estén disponibles secreto/HTTPS/suscripción; conservar conciliación cada cinco minutos.
3. Exponer histórico completo y clasificación MTS por interfaces HTTP reales y retirar dependencia operativa de archivos de laboratorio.
4. Homologar comprador, transportador y contratos de lectura/conciliación para automatizar de extremo a extremo el flujo seller.
5. Cerrar reservas y reconciliación de inventario al ingresar/comprometer pedidos, y conversión MT/rollos.
6. Completar gestión EKA, faltantes/fechas y seguimiento; no trasladar a su flujo las compras al seller.
7. Continuar ORM por unidades de trabajo completas, conservando migraciones, auditoría, bloqueos y pruebas. Decidir aparte cualquier transición a migraciones TypeORM.
8. Preparar pedidos reales y despliegue productivo mediante decisión explícita, permisos, observabilidad, gestión de cuentas y pruebas adicionales.

Para encontrar documentos especializados y código, consultar [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).
