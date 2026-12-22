# TypeORM en NestJS — 2026-12-22

El usuario solicitó incorporar un ORM. Se adopta TypeORM 1.1.4 para PostgreSQL del integrador y se inicia la transición por el módulo de sellers.

## Implementado

- `Database`, proveedor inyectable de NestJS, administra el DataSource y su cierre. `await db.orm()` comparte una inicialización entre llamadas concurrentes y permite reintentar si falla la conexión.
- Entidades `SellerEntity` y `SellerAuditEntity` mapean las tablas existentes. Columnas `bigint` se representan como texto para conservar precisión; columnas de identidad y fecha calculadas por PostgreSQL no se escriben desde las entidades.
- Listado, creación, asociación de cliente y lectura de identidad para histórico utilizan repositorios. El NIT tiene `select:false` y solo se solicita explícitamente para estas operaciones; el listado público sigue devolviendo identidad enmascarada.
- Creación y asociación mantienen idempotencia, índices únicos, bloqueos PostgreSQL y auditoría. Dentro de una transacción ORM se utilizan exclusivamente el `EntityManager` recibido y sus repositorios.
- `synchronize:false`, `dropSchema:false`, `migrationsRun:false` y logging SQL desactivado. No hay modificación automática del esquema ni registro de parámetros sensibles.

## Migraciones y ejecución

Se conserva el único ejecutor de migraciones SQL ya existente y su tabla `schema_migrations`. No se habilita un segundo historial de migraciones TypeORM. Para una base PostgreSQL creada y configurada en `apps/api/.env`:

```powershell
cd apps/api
npm run build
npm run db:migrate
npm start
```

El ORM utiliza `DATABASE_URL`, tanto con PostgreSQL local como con contenedor. El arranque raíz `npm run dev` sigue levantando dependencias Docker y aplicando las migraciones antes de iniciar. Incorporar el ORM no crea la base de datos ni instala PostgreSQL/Redis.

## Transición y límites

Los módulos restantes continúan con `pg`; no se han convertido todas las tablas en entidades. Las consultas del motor de ofertas conservan su comportamiento anterior. La infraestructura mantiene un pool `pg` de hasta ocho conexiones y uno TypeORM de hasta dos, inicializado al utilizarlo: máximo diez conexiones por instancia durante esta transición.

No mezclar `db.pool.query()` o `db.transaction()` dentro de una transacción TypeORM esperando compartir su atomicidad: pertenecen a conexiones distintas. Las futuras conversiones deben incluir toda la unidad de trabajo y sus pruebas de concurrencia. Ningún DataSource del ORM apunta a Siesa; el ERP continúa por HTTP/Conecta.

## Validación

Compilación y pruebas de integración de sellers y asignación sobre `eka_integrator_test`, con ERP simulado. Se comprueban deduplicación concurrente, conflictos de identidad, auditoría, NIT oculto por defecto, tipos `bigint`, inicialización compartida y rollback cuando la auditoría falla. No se recrearon tablas de la base operativa.

Referencias: [DataSource de TypeORM](https://typeorm.io/docs/data-source/data-source/) y [transacciones](https://typeorm.io/docs/advanced-topics/transactions/).
