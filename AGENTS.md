# Instrucciones persistentes para Codex — Shopify ↔ Siesa EKA

## Continuidad y traspaso (2026-12-22)
Antes de continuar en otro usuario/equipo/sesion, leer `docs/TRASPASO_PROYECTO.md` y `docs/INDICE_DOCUMENTACION.md`. Alli esta el estado vigente, instalacion con/sin Docker, restauracion de datos y lista de pendientes; prevalece sobre descripciones de fases iniciales. No dar por transferidos archivos privados ni servicios ERP externos. Mantener separados los datos operativos y `eka_integrator_test`.

## Propósito
Construir un integrador seguro, auditable e idempotente entre Shopify y Siesa Enterprise (EKA). Lee `docs/CONTEXTO_PROYECTO.md`, `docs/ARQUITECTURA.md` y `docs/DECISIONES_Y_PENDIENTES.md` antes de proponer cambios de arquitectura.

## Reglas obligatorias
- ERP existente: usuario autorizó el 2026-11-09 ejecutar y consumir por HTTP `../eureka-erp-integration` para evaluar su consulta histórica. Evitar modificarlo; si fuera necesario, crear primero una rama nueva desde `AIIntegration`. No editar esa rama directamente. No añadir conexiones SQL Server al integrador. Ver `docs/CONSUMO_ERP_HISTORICO.md`.
- Responder y documentar en español; nombres de código en inglés.
- Ejecución del integrador: **sin acceso SQL directo a Siesa**; consumir **Conecta** y las interfaces efectivamente disponibles, sin inventar endpoints, esquemas ni capacidades. Excepción autorizada por el usuario el 2026-11-09: `tools/siesa-query-lab` puede consultar directamente solo para desarrollar/validar SELECT antes de registrarlos en Conecta. Es una herramienta separada, sin rutas HTTP, importaciones ni dependencias en API/portal/workers. Ver `docs/LABORATORIO_SQL_SIESA.md`.
- PostgreSQL es la BD **del integrador**, no sustituto de Siesa. No abrir conexiones SQL directas desde el integrador a Siesa. Aclaración confirmada el 2026-11-09: se permite preparar consultas SELECT para que Conecta las ejecute y exponga por sus endpoints, usando únicamente esquema, parámetros y capacidades reales documentados. Ver `docs/HISTORICO_COMPRAS_CONECTA.md`.
- Alcance actualizado el 2026-11-05: **una tienda Shopify**, stock propio consolidado desde Siesa y gestión activa de sellers mayoristas para entregar pedidos. Leer `docs/FLUJO_SELLERS.md`. No gestionar ni publicar inventario de sellers: su historial de compras permite proponer candidatos y ellos verifican disponibilidad internamente antes de aceptar.
- Sistema de registro: Siesa para catálogo, precios y disponibilidad comercial propia; Shopify para pedidos de ecommerce. Los detalles de reglas fiscales, comerciales y de descuento de stock permanecen por validar.
- Stack **confirmado para iniciar** el 2026-11-05: TypeScript/NestJS, PostgreSQL del integrador, Redis/BullMQ y Docker local. Ver `docs/DECISION_BACKEND.md`. API en `apps/api`; TypeORM incorporado el 2026-12-22 por solicitud del usuario, inicialmente en sellers; `pg` permanece en los otros m?dulos. Migraciones SQL propias como ?nico ejecutor; `synchronize` y `dropSchema` desactivados. Ver `docs/ORM_TYPEORM.md`. No cambiar stack sin decisión explícita del usuario.
- Frontend **confirmado** el 2026-11-05: Angular + TypeScript en `apps/portal`, para sellers y operación; puerto 4210. Ver `docs/DECISION_FRONTEND.md`. La app regional React Router permanece separada.
- Autenticación **confirmada** el 2026-11-08: propia en NestJS, contraseñas BCrypt compatibles con Spring Security, sesiones en PostgreSQL y membresía usuario–seller. No modificar ni depender de `eureka-security` por ahora; el modelo híbrido queda como extensión futura. Leer `docs/AUTENTICACION_LOCAL.md`. `X-Demo-Actor` no concede acceso.
- Considerar la app regional Shopify existente/planteada en React Router como un frente relacionado pero distinto; no fusionarla o reescribirla sin validar su estado actual.
- Nunca guardar claves de Shopify, credenciales Siesa, NIT de clientes, tokens ni datos personales reales en Git, ejemplos o logs. Usar `.env.example`, datos ficticios y redacción de PII.
- Para webhooks Shopify: verificar firma, persistir evento antes de confirmar, deduplicar e introducir en cola. Para escrituras en Siesa: idempotencia y reconciliación de resultados ambiguos; nunca reintentar a ciegas.
- No asumir que los stocks de varias bodegas son libremente sumables: usar disponibilidad comercial, reglas de participación y unidad de medida; no restar doble compromisos que ya descuenta Siesa.
- Crear pruebas unitarias para cálculos y mapeos; pruebas de integración con mocks; no hacer operaciones reales de escritura en producción sin autorización explícita.
- Documentar supuestos como `PENDIENTE` y diferenciar decisiones confirmadas de antecedentes o propuestas.
- Implementar por fases pequeñas, con criterios de aceptación, tests y comprobación de cambios.

## Organización de referencia (propuesta)
- `src/modules/{catalog,inventory,pricing,orders,customers,synchronization,monitoring}`
- `src/integrations/{shopify,siesa,sellers}`
- `src/workers/`
- `prisma/` y `docs/`

## Prioridad de implementación
1. Investigar interfaces reales de Conecta y configuración/API Shopify.
2. Modelo de equivalencias SKU Siesa (ítem/extensiones/unidad) ↔ variantes Shopify.
3. Catálogo inicial + diferencial; stocks consolidados + conciliación; precios por lista.
4. Ingesta y creación idempotente de pedidos/clientes en Siesa.
5. Gestión de sellers, candidaturas y asignación, alertas, evidencias de despacho y vistas de operación. Secuencia de implementación PENDIENTE de acordar; sellers forman parte del alcance confirmado.

## Antes de escribir código
Revisar el repositorio actual, versiones y decisiones ya implementadas. Presentar un plan corto con archivos afectados, riesgos y pruebas. No dar por existente código que no se haya inspeccionado.
