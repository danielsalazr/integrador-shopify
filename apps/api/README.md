# API local EKA

## Estado vigente para traspaso — 2026-12-22

Consultar [guía de traspaso](../../docs/TRASPASO_PROYECTO.md) e [índice](../../docs/INDICE_DOCUMENTACION.md) antes de utilizar los antecedentes de esta página. La API ya incluye recepción automática Shopify, ofertas, gestión EKA y pilotos financieros QA; no se limita a pedidos ficticios ingresados manualmente.

- TypeORM 1.1.4 en sellers/auditoría, coexistiendo con `pg`; ver [ORM_TYPEORM.md](../../docs/ORM_TYPEORM.md). Sin `synchronize`, `dropSchema` ni migraciones automáticas del ORM.
- 20 migraciones SQL 001–020 con historial `schema_migrations`. Crear primero la base PostgreSQL; después `npm run build` y `npm run db:migrate`. Una restauración conserva el historial: no ejecutar seeds para recuperar datos existentes.
- Docker es opcional para ejecutar la API si PostgreSQL/Redis ya están instalados. `npm start` en esta carpeta inicia únicamente NestJS; `npm run dev` desde la raíz también prepara Docker y portal.
- PostgreSQL Compose: 55432 por defecto, configurable en `.env` raíz con `POSTGRES_PORT`; origen en 15432. Las URLs `DATABASE_URL` y `TEST_DATABASE_URL` deben coincidir con el puerto elegido. Mantener la base de pruebas separada.
- Grupo vigente ECM (001 + 104), fuente de inventario QA separada, pedido comercial en 104. Históricos completos siguen siendo importados; MT continúa bloqueado.
- `GET /api/operations/order-intake`, `POST /settings` y `POST /rescan` bajo ese prefijo permiten seguimiento/configuración de recepción. Requieren operación/sesión y CSRF para escrituras.
- `POST /api/webhooks/shopify/orders-paid` usa firma Shopify y cuerpo original, no sesión del portal. La suscripción pública sigue pendiente; la consulta de respaldo no depende de ella.
- Se guardan fotos, usuarios, históricos y documentos conciliados en PostgreSQL: trasladar solo código/migraciones no conserva la operación. Credenciales y respaldos se entregan por canal privado.

Los apartados siguientes conservan la preparación y contratos de etapas anteriores. Para restricciones actuales y flujo financiero consultar los documentos especializados del índice.

Inventario por grupo configurable: módulo `inventory`, migraciones 008–010 y programación persistente. Piloto TOC → Shop location, UND sincronizado y MT bloqueado hasta definir metros por rollo. Ver [INVENTARIO_POR_GRUPO_BODEGAS.md](../../docs/INVENTARIO_POR_GRUPO_BODEGAS.md).

Registro de sellers: migración `004_seller_customer_identity.sql`, API protegida de operación y NIT persistido por mayorista. El histórico toma esa identidad desde la BD. Ver [REGISTRO_SELLERS.md](../../docs/REGISTRO_SELLERS.md).

Diagnóstico autorizado del servicio ERP existente: `npm run check:erp-history` consulta su endpoint HTTP local sin modificarlo ni incorporar SQL Server a NestJS. Preparación, variables privadas, resultado y límites en [CONSUMO_ERP_HISTORICO.md](../../docs/CONSUMO_ERP_HISTORICO.md). No altera candidaturas ni carga el histórico real.

NestJS + PostgreSQL del integrador + Redis/BullMQ. Pedidos ficticios y catálogo real en Shopify de desarrollo, con lecturas del ERP HTTP existente. No accede directamente a SQL Server. Carga unitaria/masiva, migración `006_catalog_uploads.sql`, configuración privada y validación en [CARGA_CATALOGO_SHOPIFY.md](../../docs/CARGA_CATALOGO_SHOPIFY.md). Requiere Node 22.17 o compatible, npm 11.6.2 y Docker Desktop con contenedores Linux.

## Preparación

Desde la raíz del proyecto:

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

Copiar `.env` solo si no existe; no sobrescribir configuraciones locales. `demo:seed` agrega datos ficticios sin borrar pedidos ni reiniciar plazos existentes. No ejecutar contra sistemas reales. Las credenciales de Compose y `.env.example` son ficticias de desarrollo local.

API: `http://127.0.0.1:3010`. PostgreSQL: puerto local 55432; Redis: 56379. Migraciones en `src/database/migrations`. El usuario/puertos/volúmenes están aislados en el proyecto Compose `eka-integrator-local`. Para detener dependencias sin borrar datos: `docker compose stop` desde la raíz.

En otra terminal ejecutar `npm start` desde `apps/portal`; abrir `http://127.0.0.1:4210`.

## Contratos propios del piloto

Todas estas rutas pertenecen a **nuestra API**, no a Shopify/Conecta. Requieren sesión propia; `X-Demo-Actor` no concede acceso. Roles y seller se obtienen de la cuenta y membresía persistidas.

| Método | Ruta | Comportamiento |
|---|---|---|
| POST | `/api/auth/login` | JSON email/password; origen permitido. Emite cookie HttpOnly y responde user/csrfToken. |
| GET | `/api/auth/session` | Restaura usuario y CSRF de una sesión vigente. |
| POST | `/api/auth/logout` | Requiere sesión, CSRF y origen; revoca y borra cookie. |

Las cuentas ficticias y sus contraseñas aleatorias se consultan en `.local-accounts.json`, excluido de Git. No se imprimen ni se cambian al repetir `auth:bootstrap`. No existe endpoint de autorregistro. Ver [autenticación y compatibilidad](../../docs/AUTENTICACION_LOCAL.md).

| Método | Ruta | Actor y comportamiento |
|---|---|---|
| GET | `/api/seller/orders` | Seller: únicamente ofertas propias vigentes y pedidos asignados propios. |
| GET | `/api/operations/orders` | Operations: vista global. |
| POST | `/api/seller/offers/:offerId/accept` | Seller: acepta oferta vigente propia; repetición segura. |
| POST | `/api/demo/orders` | Operations: ingresa un pedido ficticio idempotente. |

Las lecturas de pedidos devuelven `{ serverNow, orders }`, con fechas en milisegundos Unix. `offerId` identifica el turno, no el pedido. Las escrituras exigen `X-CSRF-Token` recibido al iniciar/restaurar sesión y Origin del portal. Códigos: 401 sin sesión válida, 403 rol/origen/CSRF no permitido, 409 conflicto de oferta/contenido, 400 payload inválido y 429 exceso de intentos de login.

Ejemplo ficticio de cuerpo para crear un pedido:

```json
{
  "externalId": "local-example-001",
  "number": "DEMO-EXAMPLE-001",
  "city": "Ciudad de prueba",
  "totalCop": 96000,
  "lines": [{ "sku": "DEMO-001", "name": "Referencia ficticia", "quantity": 2 }]
}
```

Referencias únicas por pedido, máximo 100 líneas, cantidades enteras de 1 a 100000. `sku` es una clave normalizada ficticia, no una homologación Siesa ya validada. La condición de candidato depende del histórico, no de stock actual.

## Pruebas

```powershell
npm test
npm run test:integration
npm run test:spring-compat
```

La primera suite usa lógica pura y una API Nest con servicio simulado, sin infraestructura. La segunda exige los servicios Docker y usa exclusivamente la base local `eka_integrator_test`; reinicia sus tablas entre casos y crea/elimina una cola temporal `eka-test-dispatch-*`. No reinicia la base ni la cola del piloto. La base de pruebas se crea en el primer arranque del volumen PostgreSQL.

La prueba de compatibilidad requiere Java 11+ y descarga dos librerías aisladas de Maven Central a `artifacts/spring-compat` cuando no existen; no inicia ni modifica Eureka. Comprueba BCrypt Node → Spring Security Crypto 5.2.0 y Spring → Node.

Revisar [DECISION_BACKEND.md](../../docs/DECISION_BACKEND.md) para reglas de piloto, recuperación y límites. Esta fase no admite despliegue de producción.

## Despachos

Aplicar también la migración `003_shipments.sql` con `npm run db:migrate` antes de iniciar esta versión. La lectura de pedidos incluye estado de borrador, guía y existencia de foto.

Rutas autenticadas bajo `/api/orders/:orderId/shipment`: GET detalle, POST `/draft`, POST/GET `/photo` y POST `/confirm`. Solo el seller asignado escribe; operación consulta. Las escrituras exigen CSRF/origen y versión vigente. Ver [GESTION_DESPACHOS.md](../../docs/GESTION_DESPACHOS.md) para contrato y reglas provisionales.

Fotos JPG/PNG/WebP de hasta 5 MiB y 16 megapíxeles, normalizadas a JPEG y guardadas en `bytea` privado del PostgreSQL local. No se usa carpeta pública ni el nombre original del archivo. No cargar imágenes con datos reales en el piloto. `SHIPMENT_REQUIRE_EVIDENCE=false` por defecto permite evidencias pendientes. El seller puede completarlas después de confirmar, con control de versión y auditoría; cantidades/fecha de confirmación no cambian. Reiniciar la API tras cambiar `.env`.
