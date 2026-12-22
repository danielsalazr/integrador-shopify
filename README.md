# EKA — Shopify, Siesa y red de entregas

Plataforma para integrar Shopify con Siesa mediante Conecta y gestionar entregas por clientes mayoristas (sellers). El inventario de sellers permanece fuera del sistema.

## Estado actual

**Corte de traspaso: 2026-12-22.** Empezar por [TRASPASO_PROYECTO.md](docs/TRASPASO_PROYECTO.md) y el [índice documental](docs/INDICE_DOCUMENTACION.md). Incluyen instalación nueva, respaldo/restauración, configuración privada, reglas de negocio y pendientes. Las descripciones de fases iniciales conservadas abajo son antecedentes; para el estado vigente usar este resumen y el traspaso.

- Recepción automática de pedidos Shopify de prueba, paginada, con respaldo cada cinco minutos configurable a diez; ofertas exclusivas y asignación idempotente activas. Webhook implementado y probado, pendiente de suscripción real/secreto/HTTPS.
- Flujos de compra, entrada, compromiso, remisión y factura validados en Siesa QA; distinguir esos pilotos y endpoints manuales de la automatización completa aún pendiente. Gestión EKA separada del flujo seller, con panel y seguimiento.
- TypeORM 1.1.4 incorporado en sellers/auditoría. Otros módulos siguen con `pg`. Las 20 migraciones SQL siguen siendo el único ejecutor del esquema; sincronización automática ORM desactivada.
- El puerto PostgreSQL de Compose es configurable por `POSTGRES_PORT` en `.env` raíz. Predeterminado 55432; el origen utiliza 15432 tras reserva de Windows. Ajustar ambas URLs de `apps/api/.env` al mismo puerto.
- Ejecución sin Docker posible con PostgreSQL/Redis locales y arranque manual de cada aplicación. El comando raíz todavía inicia Docker; no existe aún `dev:local`.

### Antecedentes de la primera fase (no describen todas las funciones actuales)

Pedidos Shopify: consulta de pruebas, capturas y comparación de todas sus referencias contra históricos consolidados por seller, con evidencia y sin activar asignaciones. Validado el pedido #1001 con el histórico de Cacharrería Bombay. Ver [PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md](docs/PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md).

Inventario propio: sincronización cada 15 minutos de UND desde el grupo ECM (001 y 104) en QA hacia Shop location en Shopify de desarrollo. Existencia menos comprometido; referencias ausentes del reporte completo equivalen a cero. MT se venderá por rollo y permanece bloqueado hasta definir la conversión. Ver [INVENTARIO_POR_GRUPO_BODEGAS.md](docs/INVENTARIO_POR_GRUPO_BODEGAS.md).

Frontend Angular 21 con TypeScript en `apps/portal`: navegación seller/operación, alerta roja animada y pedidos. Backend NestJS en `apps/api` con PostgreSQL del integrador, Redis/BullMQ, ofertas exclusivas de 20 minutos, búsqueda de 2 horas, rotación y auditoría. Los pedidos son ficticios; las aceptaciones se guardan y sobreviven a recargas/reinicios.

Login propio con BCrypt compatible con Spring, sesiones en PostgreSQL y permisos seller/operación. Despachos, registro de sellers y simulación de candidaturas. Catálogo Shopify: carga unitaria y masiva desde el ERP HTTP existente hacia tienda de desarrollo verificada; tres productos reales creados como borradores. Ver [CARGA_CATALOGO_SHOPIFY.md](docs/CARGA_CATALOGO_SHOPIFY.md). SSE/Web Push, comisiones, entrega final y conexión Conecta definitiva siguen pendientes. El portal/API solo admiten ejecución local; los pedidos siguen siendo ficticios. La app regional React Router permanece separada.

## Preparar backend y dependencias

### Arranque con un solo comando desde la raíz

```powershell
npm run dev
```

También puedes usar `npm start`. Requiere Node 22.12+ de la rama 22, o Node 24, y Docker Desktop instalado. En Windows, el comando intenta iniciar Docker Desktop si su motor está detenido.

El arranque instala dependencias faltantes de ambas aplicaciones con npm 11.6.2, crea `apps/api/.env` desde el ejemplo solo si no existe, levanta PostgreSQL/Redis, compila la API, aplica las migraciones locales y ejecuta API y Angular en la misma terminal:

- Portal: `http://127.0.0.1:4210/login`.
- API: `http://127.0.0.1:3010/api`.
- **Ctrl+C** detiene API y portal, incluidos sus procesos hijos. Los contenedores y datos se conservan; para detener también los contenedores, usa `docker compose stop`.

No ejecuta seeds, no crea/reemplaza cuentas ni credenciales, ni lanza pruebas de pedidos/compra/remisión/factura. Conserva las programaciones habilitadas en la base local: al iniciar la API, sus workers funcionan según esa configuración. Angular recarga sus cambios; para recompilar cambios del backend, detén y vuelve a ejecutar el comando.

Las conexiones ERP externas permanecen separadas: el arranque no inicia ni modifica `eureka-erp-integration`, no abre SQL Server y respeta `ERP_HISTORY_BASE_URL` y `ERP_INVENTORY_BASE_URL`. Para catálogo/inventario/histórico, esos adaptadores y la VPN deben estar disponibles. Si no lo están, el portal/API pueden iniciarse, pero las consultas correspondientes informarán el fallo.

Comprobación de requisitos sin iniciar servicios ni modificar archivos:

```powershell
npm run dev:check
```

Si 3010 o 4210 están ocupados, el comando avisa y conserva la instancia existente. En una instalación nueva, el alta inicial de usuarios sigue siendo `npm --prefix apps/api run auth:bootstrap` después de preparar dependencias y migraciones.

### Preparación manual alternativa

Con Docker Desktop iniciado, desde la raíz:

```powershell
docker compose up -d --wait
cd apps/api
npx --yes npm@11.6.2 ci
Copy-Item .env.example .env
npm run build
npm run db:migrate
npm run demo:seed
npm run auth:bootstrap
npm start
```

Copiar `.env` solo en la primera preparación, sin sobrescribir configuraciones existentes. El seed es idempotente y no reinicia plazos de pedidos anteriores. API en `http://127.0.0.1:3010`, PostgreSQL local en 55432 y Redis en 56379. Son servicios del integrador, no Siesa. Para detener dependencias sin borrar datos: `docker compose stop`.

## Ejecutar el portal (otra terminal, desde la raíz)

Requisitos: Node 22.17.0 (versión usada en esta fase) y npm 11.6.2. Las cuentas de prueba y contraseñas generadas están únicamente en `apps/api/.local-accounts.json`, excluido de Git. No se utilizan credenciales de Eureka, Shopify o Siesa.

```powershell
cd apps/portal
npx --yes npm@11.6.2 ci
npm start
```

Abrir `http://127.0.0.1:4210/login`. En una instalación con dependencias ya presentes basta `npm start`. npm 10.9.2 presentó un error interno de resolución (`edgesOut`) al instalar; se utiliza npm 11.6.2 mediante npx sin modificar la instalación global.

```powershell
npm run build
npm test
```

## Organización

- `apps/api/src/modules/dispatch`: ofertas, candidaturas, pedidos y aceptación.
- `apps/api/src/modules/auth`: contraseñas, sesiones, CSRF y autorización.
- `apps/api/src/modules/shipments`: borradores, fotografía privada y confirmación de despacho.
- `apps/api/src/database`: migraciones, transacciones y seed ficticio.
- `apps/api/src/workers`: publicación durable de tareas y procesamiento BullMQ.
- `apps/portal/src/app/core/orders`: modelos internos y proveedor HTTP.
- `apps/portal/src/app/features/seller`: oportunidades, pedidos e histórico.
- `apps/portal/src/app/features/operations`: seguimiento global.
- `docs/`: contexto, reglas, decisiones y validación de interfaces.

Antes de cambiar arquitectura, leer `AGENTS.md`, `docs/CONTEXTO_PROYECTO.md`, `docs/ARQUITECTURA.md` y `docs/DECISIONES_Y_PENDIENTES.md`. Ver `docs/DECISION_FRONTEND.md` y `docs/FLUJO_SELLERS.md` para el alcance del portal.

Ver [API local](apps/api/README.md), [portal](apps/portal/README.md), [decisión de backend](docs/DECISION_BACKEND.md) y [autenticación/compatibilidad](docs/AUTENTICACION_LOCAL.md). No se ha habilitado integración de identidad con Spring ni despliegue de producción.

El flujo de despacho está en [GESTION_DESPACHOS.md](docs/GESTION_DESPACHOS.md). Se permite confirmar con guía/foto pendientes, mostrando una advertencia y solicitando completar el registro después. El seller puede actualizar evidencias tras confirmar, con cantidades y fecha fijas. `SHIPMENT_REQUIRE_EVIDENCE=false` es el valor predeterminado y la configuración local.

Las colecciones/entornos Postman originales están excluidos de Git por precaución de credenciales y datos personales. No copiar sus valores al frontend, ejemplos ni logs. No se dispone de acceso directo a la base de datos de Siesa.
