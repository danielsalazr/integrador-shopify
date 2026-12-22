# Decisión e implementación inicial de backend — 2026-11-05

> Estado de traspaso revisado el 2026-12-22. La decision inicial de pg sin ORM fue ampliada a peticion del usuario el 2026-12-22: TypeORM 1.1.4 en sellers/auditoria; pg sigue en otros modulos. No se adopta Prisma ni sincronizacion automatica. Tambien se implementaron recepcion automatica y pilotos financieros QA posteriores al alcance inicial de este documento. Ver ORM_TYPEORM.md y TRASPASO_PROYECTO.md.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Decisión confirmada

El usuario autorizó comenzar después de la propuesta concreta de NestJS + PostgreSQL + Redis/BullMQ. Se adopta ese stack para el integrador y el motor de ofertas, con Docker Compose para las dependencias locales. Angular permanece en el puerto 4210 y la app regional Shopify React Router sigue separada.

La API está en `apps/api`. En esta fase se usa `pg` y migraciones SQL versionadas sobre PostgreSQL **del integrador**. No se adopta Prisma ni se consulta la base de datos de Siesa. La elección de un ORM puede revisarse después sin inventar contratos externos.

## Primera entrega

- Modelos persistentes de sellers, referencias históricamente compradas, pedidos/líneas, ofertas, tareas pendientes y auditoría.
- Ingreso de pedidos exclusivamente ficticios con clave externa única y hash de contenido; repetir el mismo contenido no duplica ni reinicia plazos. Otro contenido para la misma clave devuelve conflicto.
- Selección entre sellers activos que hayan comprado todas las referencias. El histórico demo usa claves normalizadas ficticias (`DEMO-001`, etc.). La homologación real ítem/extensiones/unidad y la lectura Conecta siguen PENDIENTES.
- Rotación por última oportunidad ofrecida, desempate por posición estable. Actualización del turno en la misma transacción que crea la oferta. Un mismo seller puede recibir varios pedidos distintos.
- Una oferta vigente por pedido, 20 minutos y un máximo global de 2 horas. La aceptación usa el ID inmutable de oferta; una notificación antigua no puede aceptar un turno posterior.
- Aceptación persistente e idempotente: dos solicitudes válidas para la misma oferta devuelven la misma asignación; una única transición/auditoría. Una oferta ajena, vencida o reemplazada devuelve conflicto.
- Vencimientos procesados con BullMQ. Tareas registradas en PostgreSQL junto con las transiciones y reconstruidas en Redis al iniciar o durante el barrido periódico.
- Portal conectado mediante proxy `/api` y consultas de respaldo cada 10 segundos. No usa datos ficticios locales como sustituto silencioso de una API caída.

## Reglas explícitas del piloto — sujetas a validación operativa

1. La búsqueda comienza al ingresar el pedido ficticio a la API.
2. No se repite un seller para el mismo pedido. Si se agotan los candidatos, el pedido sigue en búsqueda hasta el límite global; al vencer, pasa a atención propia.
3. La última ventana se recorta si quedan menos de 20 minutos dentro de las 2 horas. La oferta debe ser aceptada estrictamente antes de ambos vencimientos.
4. Se implementa la rotación propuesta para revisar equidad de oportunidades, no igualdad de montos o pedidos aceptados. Sin máximo de carga ni filtros geográficos inventados.
5. Las cantidades demo son enteras positivas y el total se almacena como pesos COP enteros en `bigint`, con límite dentro del rango seguro de JavaScript. No se calculan precios, impuestos ni comisiones. Precisión/unidades reales PENDIENTES antes de importar ventas reales.
6. No existe todavía alta administrativa de sellers, importación del histórico ni actualización de candidatos durante una búsqueda; solo seed local idempotente. Son siguientes funcionalidades.

## Consistencia y recuperación

Las mutaciones de ofertas toman un advisory lock transaccional global en PostgreSQL. Esto serializa rotación y aceptación/vencimiento para el volumen inicial. Índices parciales impiden más de una oferta activa o aceptada por pedido; la asignación tiene un único seller en la fila del pedido. Aceptación y tarea concurrentes revalidan estado tras esperar el lock.

El servidor compara plazos con `clock_timestamp()` en la escritura de aceptación, nunca con la hora enviada por el navegador. El contador frontend se ajusta a la hora recibida del servidor y solo informa.

La tabla `dispatch_tasks` actúa como registro durable de trabajos. El publicador consulta hasta 250 tareas pendientes cada 2 segundos y usa su UUID como ID de BullMQ. El procesamiento marca la tarea completada junto con la transición de negocio, en una única transacción. Repetir un trabajo ya aplicado no vuelve a ofrecer ni asignar. Reiniciar API o perder tareas de Redis no borra el registro PostgreSQL.

Los trabajos delayed pueden ejecutarse después de la hora prevista; no garantizan puntualidad exacta. Aun con worker retrasado, la API rechaza aceptaciones vencidas. El traspaso efectivo al siguiente seller/atención propia puede demorarse si el worker o los servicios están caídos. Deben añadirse monitorización/alertas antes de producción.

API y worker son proveedores separados de NestJS, ejecutados en un proceso en este piloto. Separación de procesos, throughput y paginación/filtrado de consultas quedan para medir y escalar. Un lock global y consultas sin paginación no se presentan como diseño final de alta concurrencia.

## Acceso y límites

Actualización 2026-11-08: se implementó autenticación propia mediante cuentas locales, BCrypt compatible con Spring, sesiones HttpOnly en PostgreSQL y permisos vinculados a la membresía del usuario. `X-Demo-Actor` ya no concede acceso. Ver `AUTENTICACION_LOCAL.md`. Todavía no se admite despliegue de producción.

La API exige `LOCAL_DEMO_MODE=true`, rechaza `NODE_ENV=production`, escucha en loopback y restringe origen/remoto. PostgreSQL y Redis deben estar en el equipo local; Compose publica sus puertos solo en loopback y usa credenciales ficticias. El proxy Angular también sirve solo en loopback. No se habilita CORS abierto.

Autenticación local, roles y sesiones están implementados. Desde el 2026-11-09 también existen borradores, fotografía privada y confirmación de despacho; ver `GESTION_DESPACHOS.md`. Administración de cuentas, recuperación de acceso y controles de despliegue seguro siguen pendientes antes de exposición externa. No hay webhook Shopify, escrituras Conecta, PII real, comisiones, SSE ni Web Push implementados.

Referencias: [transacciones node-postgres](https://node-postgres.com/features/transactions), [colas NestJS](https://docs.nestjs.com/techniques/queues), [puntualidad de trabajos delayed](https://docs.bullmq.io/guide/jobs/delayed).


## TypeORM incorporado el 2026-12-22
Por solicitud del usuario se incorpora TypeORM 1.1.4, con entidades, repositorios y transacciones en sellers. Los otros modulos conservan pg durante la transicion. Las migraciones SQL existentes siguen siendo el unico ejecutor; no hay sincronizacion automatica del esquema. Ver [ORM_TYPEORM.md](ORM_TYPEORM.md).
