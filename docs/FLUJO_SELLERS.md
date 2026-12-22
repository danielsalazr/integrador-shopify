# Gestión de sellers — definición funcional del 2026-11-05

## Estado y alcance

Implementación 2026-11-13: panel **Pedidos de EKA** separado, consulta de avance en Siesa QA cada 5 minutos configurable y creación identificada por `GESTION=EKA` en bodega 104 mediante ruta específica. Disponibilidad ECM (001+104) desde fuente QA independiente; un operador traslada/compromete y Aurora remisiona/factura. El integrador bloquea su flujo seller de salida sobre fuentes EKA. Ver estado, alcance y pendientes en `GESTION_DIRECTA_EKA.md`.

Actualización 2026-11-13: el usuario distingue gestión seller y gestión directa EKA, ambas con pedido Siesa en bodega 104. El alcance EKA solicitado es crear e identificar el pedido, evaluar disponibilidad y proponer nueva fecha si hay faltante, con aceptación/cancelación del comprador. No ejecutar compra al seller ni el flujo seller de salida sobre pedidos EKA. Diseño y reglas pendientes en `GESTION_DIRECTA_EKA.md`.

Aclaración del mismo día: si el comprador no responde a la nueva fecha, el pedido continúa; no equivale a aceptación expresa y esta política podrá redefinirse. El ajuste de fechas deberá ser configurable, habilitable y programable. Fuente aún pendiente (fecha de Siesa o retraso parametrizado); 3 días es solo un ejemplo.

Actualización 2026-11-09: mientras se prepara el SQL del histórico Conecta, se desarrolla el piloto de despachos descrito en `GESTION_DESPACHOS.md`. El usuario confirmó que se permite confirmar con guía/foto pendientes, advirtiendo posibles consecuencias y solicitando completar el registro después. El seller puede actualizar las evidencias sin cambiar cantidades ni fecha de confirmación.

Definición basada en las instrucciones del usuario del 2026-11-05. Sustituye el antecedente que dejaba sellers únicamente como extensión futura. Angular está aprobado en `DECISION_FRONTEND.md` y la primera base NestJS/PostgreSQL/Redis en `DECISION_BACKEND.md`. No autoriza operaciones reales en producción.

La plataforma tiene dos frentes relacionados: integración Shopify–Siesa y gestión de entregas por sellers. Los sellers son clientes mayoristas de la empresa. La empresa realiza ventas desde Shopify y cobra una comisión al seller por la transacción que este atiende. El mecanismo comercial, fiscal y de liquidación está PENDIENTE.

## Reglas confirmadas

1. Un seller es candidato si ha comprado previamente a la empresa **todas las referencias del pedido Shopify**. Haber comprado solo algunas no cumple esta regla. No se ha definido exigir cantidades históricas equivalentes ni compras recientes.
2. La plataforma no lleva inventario de sellers ni consulta sus sistemas de inventario como parte del alcance actual. El histórico de compras es un indicio para seleccionar candidatos, no una garantía de existencias.
3. El seller recibe una alerta en la aplicación cuando es seleccionado como candidato. Consulta su inventario en su propio sistema y acepta si puede atender el pedido.
4. Cada pedido se ofrece a **un solo seller a la vez**, durante **20 minutos**. Si no acepta, se ofrece a otro seller candidato. No hay ofertas simultáneas para el mismo pedido.
5. La búsqueda dura hasta **2 horas**. Si no se consigue aceptación, la empresa asume el pedido para alistamiento y despacho.
6. Tras aceptar, el seller dispone de una vista de gestión de sus pedidos y un histórico de los realizados.
7. La empresa dispone de una vista global para controlar pedidos pendientes de despacho y gestionar su ejecución.
8. El seller aporta la relación de lo despachado, transportista/número de guía y una foto. Se permite confirmar con evidencias pendientes, con advertencia y solicitud de actualización posterior. Las cantidades completas se exigen en el piloto; sanciones, validación operativa y prueba de entrega final quedan PENDIENTES.
9. La alerta del portal será un **círculo rojo grande con animación**, indicando que hay uno o varios pedidos disponibles para aceptar.
10. Un seller puede recibir ofertas de **varios pedidos distintos** al mismo tiempo si es apto. Cada pedido conserva su exclusividad y vencimiento independiente.
11. La distribución debe ser equitativa entre sellers aptos: dar oportunidades a varios y evitar priorizar siempre al mismo. El algoritmo concreto aún no está aprobado.

## Flujo funcional

Pedido Shopify elegible → buscar candidatos por compras históricas → ofrecer y alertar → esperar aceptación dentro de la oportunidad → asignar al aceptar o continuar buscando dentro del límite global → si se agota el límite sin aceptación, atención propia → gestión del despacho y evidencias → seguimiento hasta el cierre.

Ser candidato no equivale a tener el pedido asignado. Una aceptación válida debe producir una única asignación del pedido completo. La regla descrita busca un seller que atienda todas las referencias; no se ha definido reparto de un pedido entre varios sellers ni despachos parciales.

La guía, relación de mercancía y foto de lo despachado acreditan una declaración de despacho. No bastan por sí solas para confirmar recepción por el comprador. PENDIENTE definir si la acción denominada «confirmar entrega» significa registrar despacho o confirmar entrega final y qué evidencia exige cada una.

## Vistas previstas

| Vista | Contenido funcional |
|---|---|
| Oportunidades del seller | Ofertas vigentes, referencias/cantidades necesarias para revisar disponibilidad, plazo restante y aceptación. Datos visibles del comprador y rechazo explícito PENDIENTES de definir. |
| Gestión del seller | Pedidos asignados, estado y registro de información/evidencias del despacho. |
| Histórico del seller | Pedidos realizados y sus evidencias/estados; definición de cierre PENDIENTE. |
| Operación global | Pedidos en búsqueda, asignados, asumidos por la empresa y pendientes de despacho; intentos, vencimientos y evidencias para seguimiento. |

### Diseño propuesto de la alerta

Representar un círculo rojo grande con pulsación suave, contador de ofertas vigentes y texto como «Tienes 3 pedidos por revisar». Al pulsarlo, abrir una lista de oportunidades, cada una con su propio plazo restante, referencias/cantidades, detalle y aceptación individual. Ver una alerta no acepta pedidos ni modifica plazos.

El contador muestra ofertas vigentes pendientes de aceptación; no suma pedidos ya aceptados. Disminuye al aceptar o vencer una oferta y desaparece la alerta al quedar en cero. Ordenar la lista por vencimiento más cercano es una propuesta de presentación.

La animación evita destellos rápidos, respeta la preferencia de movimiento reducido y conserva texto/contador para comunicar el estado sin depender solo del color o movimiento. El portal Angular en `apps/portal` ya usa autenticación propia; no tiene todavía integración operativa Shopify/Conecta.

### Distribución equitativa — implementada para evaluación en el piloto

La base de `apps/api` aplica la política siguiente con datos ficticios. Su uso operativo, límites y excepciones siguen por validar. Ver `DECISION_BACKEND.md` para los supuestos de plazos y agotamiento de candidatos aplicados al piloto.

Recomendar una rotación por **última oportunidad ofrecida**, calculada únicamente entre los sellers aptos para cada pedido:

1. Obtener candidatos por la regla confirmada de todas las referencias compradas históricamente. No ofrecer a un seller no apto para equilibrar el reparto.
2. Propuesta: excluir a quienes ya recibieron oferta de ese mismo pedido; confirmar tratamiento cuando se agota la lista antes del límite global.
3. Priorizar a quien lleve más tiempo sin recibir una oferta. Los sellers sin ofertas previas van primero; resolver empates con un orden de rotación persistido, no por un ID fijo que siempre favorezca al mismo.
4. Registrar y actualizar el turno al crear la oferta, no al aceptarla. Así, aceptar, rechazar o dejar vencer no concede prioridad inmediata para nuevas oportunidades.
5. Para pedidos que llegan simultáneamente, seleccionar y actualizar la rotación de forma atómica; evitar que todos elijan al mismo seller a partir de un turno antiguo. Un seller puede volver a recibir otra oferta cuando corresponda o cuando sea el único apto.

Ejemplo con A, B y C aptos para todos los pedidos nuevos y sin otros eventos intercalados: pedido 1 → A; pedido 2 → B; pedido 3 → C; pedido 4 → A. Si únicamente A cumple para un pedido, ofrecerlo a A aunque ya tenga otras oportunidades.

Esta política busca equidad de **oportunidades ofrecidas**. No garantiza igual cantidad de pedidos aceptados, facturación o carga: dependen de elegibilidad y aceptación. Medir ofertas recibidas, veces que cada seller fue apto, aceptaciones, vencimientos y pedidos pendientes de despacho; conservar el motivo de selección. Límites de carga y balance por valor comercial quedan PENDIENTES, sin umbrales inventados.

## Decisiones pendientes

- **Elegibilidad del pedido:** evento/estado Shopify que inicia el flujo, tratamiento de pago pendiente, cambios y cancelaciones. Inicio exacto de las 2 horas.
- **Ofertas:** confirmado un seller por turno de 20 minutos. Pendientes prioridad, desempates, rechazo explícito, repetición de candidatos y actuación cuando no hay candidatos o se agotan antes de las 2 horas. No asumir seis turnos exactos.
- **Equidad y capacidad:** confirmar la rotación propuesta, incorporación de nuevos sellers y eventual límite de ofertas simultáneas/pedidos por despachar. No hay un máximo numérico aprobado. Equidad es requisito confirmado; rotación y métricas son propuestas.
- **Tiempo:** inicio de los 20 minutos, reglas en el instante exacto de vencimiento y horario de operación. Propuesta: ningún vencimiento individual supera el límite global de búsqueda; queda por confirmar.
- **Histórico:** interfaces Conecta reales para consultar compras del mayorista a la empresa; tipos de documento válidos, antigüedad, devoluciones/anulaciones y actualización. La colección revisada no acredita todavía esta lectura. No confundir con compras del mayorista a otros proveedores.
- **Identidad:** seller ↔ tercero/sucursal Siesa; referencia Shopify ↔ ítem/extensiones/unidad Siesa; equivalencias, kits y unidades diferentes. Cobertura geográfica y restricciones de transporte pendientes; no se añaden como filtros confirmados.
- **Comercial:** base/tasa de comisión, descuentos, flete, recaudo y pago al seller. Quién factura a quién, documentos Siesa y cuándo afectan inventario propio. No deducir ese flujo del histórico de compras.
- **Operación:** plazo para despachar después de aceptar, incumplimiento, reasignación, intervención manual y pedidos modificados/cancelados. El límite de 2 horas descrito corresponde a búsqueda, no a entrega.
- **Evidencias:** consecuencias concretas de no completar el registro, validación de evidencias, varias guías, cantidades parciales y prueba de entrega final. Guía/foto pendientes y actualización posterior ya permitidas por decisión del usuario.
- **Acceso:** alta de sellers/usuarios, datos del comprador visibles antes y después de asignar, canales de alerta adicionales a la aplicación y permisos de operación. Cada seller debe acceder solo a la información autorizada.

## Propuestas técnicas para revisar antes de implementar

- Separar registro de candidatura, oferta con vencimiento, asignación y despacho. Conservar motivo y evidencia del histórico que originó la candidatura sin copiar PII innecesaria.
- Persistir plazos y procesarlos de forma recuperable tras reinicios; un contador en pantalla no decide la validez de una aceptación.
- Resolver aceptación y vencimiento mediante una transición atómica que compruebe estado, vigencia de oferta y plazo global. Impedir dos sellers asignados, aceptación tardía o aceptación posterior a atención propia.
- Hacer idempotentes alertas, tareas de vencimiento y atención propia; revalidar estado al ejecutar trabajos retrasados o duplicados.
- Guardar evidencias con autorización por seller/pedido, almacenamiento privado y registro de cambios. No incluir fotos ni datos personales reales en Git/logs.
- Mantener separado el stock propio publicado desde Siesa de las candidaturas de sellers. El histórico no incrementa disponibilidad Shopify ni reserva existencias del seller.

### Propuesta de alertas — pendiente de aprobación

- Guardar primero la oferta, seller destinatario, estado y vencimiento; registrar un evento de notificación durable. La alerta es un medio de aviso y no la fuente de verdad del pedido.
- Para el portal abierto, recomendar **Server-Sent Events (SSE)**: el servidor comunica nuevas oportunidades y cambios de estado; la aceptación se realiza mediante una solicitud HTTPS autenticada. WebSocket también es válido, especialmente si se necesitan funciones bidireccionales adicionales, pero no es necesario para esta alerta.
- Al abrir o reconectar el portal, consultar las ofertas vigentes persistidas. La recuperación no debe depender de haber recibido cada evento. Propuesta: consulta periódica de respaldo si falla la conexión de eventos, con intervalo por definir.
- Complementar con **Web Push**, sujeto a permiso y compatibilidad de dispositivos/navegadores, para notificar cuando la página no está abierta. No garantizar recepción inmediata ni sonido: permisos, red y sistema operativo influyen. Validar dispositivos reales de los sellers, especialmente requisitos de instalación en iPhone/iPad.
- Mostrar alerta persistente, cantidad de oportunidades y tiempo restante; sonido opcional habilitado por el usuario y sujeto a restricciones del navegador. Evitar datos personales en notificaciones de pantalla bloqueada.
- El servidor decide los vencimientos y valida la aceptación contra la oferta activa del seller. Ni desconexiones ni lectura de notificaciones reinician el plazo. Inicio exacto del plazo y comportamiento ante fallo de notificación continúan PENDIENTES.
- Al vencer o cambiar de destinatario, invalidar la oferta anterior. Un clic en una notificación tardía debe abrir el estado actual y no permitir aceptar la oferta caducada.
- Registrar intentos y resultados de envío, y recepción/lectura cuando puedan observarse, como hechos distintos de la aceptación. Correo/SMS/WhatsApp como respaldo requieren una decisión adicional; no están aprobados ni configurados.

Referencias técnicas consultadas el 2026-11-05: [SSE y reconexión](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events), [EventSource unidireccional](https://developer.mozilla.org/en-US/docs/Web/API/EventSource), [Web Push en aplicaciones web](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/push), [Web Push en Safari y aplicaciones web Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers). Estas referencias no implican aprobación de stack.

## Criterios de aceptación y pruebas futuras

- Un seller con historial de todas las referencias puede ser candidato; si falta una, no. Casos de extensiones/unidades se prueban una vez acordadas las equivalencias.
- El vencimiento de una oferta sin aceptación permite continuar conforme a la política elegida. Probar límites de 20 minutos y 2 horas con reloj controlado, reinicios y tareas tardías.
- Solo existe una oferta activa por pedido. Una aceptación válida asigna una sola vez; probar solicitudes duplicadas desde varias pestañas/dispositivos y carreras entre aceptación, cambio al siguiente seller y atención propia.
- Un seller puede ver varias ofertas de pedidos distintos con plazos independientes. El contador y la lista reflejan únicamente ofertas vigentes; aceptar una no acepta las restantes.
- Una vez aprobado el algoritmo, probar rotación entre aptos, único candidato, sellers nuevos, empates, vencimientos y selección concurrente de varios pedidos; verificar que ningún reparto equitativo incluya sellers no aptos.
- Probar reconexión y recuperación de ofertas sin evento recibido, permisos push denegados, alertas duplicadas/tardías y aceptación desde una alerta vencida. Ninguno de estos casos reinicia plazos ni crea otra asignación.
- Sin aceptación al límite global, el pedido pasa una sola vez a atención propia. Una oferta vencida no puede recuperarlo.
- El seller ve sus oportunidades autorizadas, pedidos asignados e histórico; no accede a pedidos/evidencias de otros sellers.
- La vista global permite distinguir búsqueda, asignación y pendientes de despacho. Registrar guía/foto no marca automáticamente entrega final sin la regla acordada.
- Las pruebas de integración usarán mocks y datos ficticios; las escrituras reales requieren autorización explícita.
