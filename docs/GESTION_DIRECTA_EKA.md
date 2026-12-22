# Gestión directa de pedidos por EKA

Requerimientos confirmados por el usuario el 2026-11-13, posteriores al piloto seller de compra/entrada/compromiso/remisión/factura. Este documento separa decisiones confirmadas de diseño propuesto; no habilita cancelaciones, reembolsos ni notificaciones reales.

## Confirmado

- Si no se logra asignar el pedido a un seller dentro de la búsqueda, EKA lo asume. Se conserva la regla anterior de búsqueda máxima de dos horas.
- Tanto los pedidos gestionados por seller como los despachados por EKA se crean en Siesa por bodega 104. La bodega no sirve como discriminador del responsable.
- Grupo de disponibilidad confirmado: **ECM**, con bodegas **001 y 104**. Si la mercancía está en 001, un operador realiza el traslado a 104 y el compromiso. Remisión y facturación corresponden a Aurora WMS, otra aplicación. El integrador debe crear/identificar el pedido EKA y consultar su avance, sin ejecutar esas operaciones de despacho.
- El usuario eligió inventario **QA con ECM**, separado de histórico y catálogo. Configuración local `ERP_INVENTORY_BASE_URL=http://127.0.0.1:9003`; se conservó `ERP_HISTORY_BASE_URL` y la fuente de catálogo. La instancia 9003 usa conexión QA explícita, solo lectura y SOAP deshabilitado.
- Para la atención directa de EKA, el alcance solicitado al integrador es generar el pedido de venta en Siesa e indicar que EKA despacha. No corresponde crear una compra al seller ni una entrada para legalizar inventario ajeno. Tampoco se debe ejecutar automáticamente el flujo seller de remisión/factura sobre pedidos asumidos por EKA.
- Se requiere comprobar disponibilidad comercial propia para cumplir la entrega. Si no alcanza, el cliente debe recibir una propuesta de nueva fecha y poder aceptarla o elegir cancelar.
- La nueva fecha no debe tratarse como aceptada por el silencio del cliente.
- Aclaración posterior del usuario: si el comprador no responde, **continuar con el pedido**. Conservar esa política como una decisión revisable; no bloquear la operación, cancelar ni registrar aceptación expresa por silencio.
- El origen definitivo de la nueva fecha sigue sin definir. Posibles fuentes indicadas por el usuario: fechas gestionadas internamente en Siesa o una regla de retraso configurable cuando el ítem no tiene inventario. Tres días es un ejemplo, no un valor aprobado para activar.
- La funcionalidad de actualización de fechas debe poder activarse/desactivarse y ejecutarse con una periodicidad configurable. No se ha definido el intervalo ni se ha activado un proceso real.

## Estado actual observado

Dispatch asigna `delivery_orders.status='in_house'` al agotarse la búsqueda. La aceptación de seller conserva `assigned_seller_id` y usa estado `assigned`. La API ahora expone `fulfillmentOwner` derivado; el panel global identifica EKA y enlaza su panel propio. Se conserva la distinción sin introducir una bodega alternativa. La marca EKA se añade al preparar la exportación mediante la ruta específica; no se modifica retrospectivamente la clasificación de documentos existentes.

La creación de pedidos de venta usa `SIESA_ORDER_WAREHOUSE=104`, independientemente de TOC y de la lista de precios 001. El mapeo admite `f430_notas`, campo real documentado de los conectores validados. No se ha confirmado un campo estructurado o criterio Siesa dedicado a responsable del despacho.

El acceso Shopify a pedidos consulta pedidos de prueba; todavía no incluye propuestas de fecha, decisiones del comprador, cancelaciones ni reembolsos. El encadenamiento seller continúa siendo QA por operaciones y no está conectado automáticamente al evento de confirmación del seller. Se bloquea ese encadenamiento para fuentes identificadas como gestión EKA.

## Diseño propuesto

Separar responsable y estado:

- Responsable: `PENDING`, `SELLER`, `EKA`; seller asociado solo cuando corresponda.
- Estado operativo de EKA: disponibilidad por verificar, listo para gestión de EKA, fecha por definir/actualizar y seguimiento de despacho.
- Estado de respuesta del comprador, separado del operativo: pendiente/sin respuesta, nueva fecha aceptada expresamente o cancelación solicitada. Estar pendiente de respuesta no bloquea el pedido con la política actual.

Nombres de campos y migración PENDIENTES de implementar. Mantener auditoría de responsable, motivo y momento de asignación; no deducirlo del tercero facturado ni de la bodega. Los estados de decisión del cliente deben ser independientes del estado financiero y del estado de asignación.

Identificación EKA implementada en preparación: marca legible `GESTION=EKA; SHOPIFY=...` en `f430_notas`, conservando observaciones originales y límite de 2000 caracteres. La vista previa conserva tercero y condiciones validados, comprueba referencias/cantidades locales y aplica bodega 104. No se creó un documento real EKA con un comprador inventado durante esta implementación. La marca equivalente seller y un criterio estructurado de reportes Siesa siguen pendientes; no se modifica la bodega para distinguir responsables.

Identificación Shopify propuesta: metadato del responsable y, opcionalmente, etiqueta para operación. Un metadato o etiqueta administrativa no constituye por sí solo un aviso visible ni una solicitud de aceptación al comprador. La presentación en la cuenta/estado de pedido o un enlace seguro requiere una integración de interfaz y un canal de aviso por definir.

## Disponibilidad y entrega

Validar todas las variantes, cantidades y unidades contra una captura vigente de disponibilidad comercial propia del grupo parametrizado: existencia menos comprometido, con las reglas de participación y conversión ya confirmadas. No sumar nuevamente el stock 104 si ya está incluido en el consolidado. MT permanece bloqueado mientras no exista factor de metros por rollo.

Separar saldo comercial ECM y saldo operable en 104. Si hay mercancía en 001 pero no en 104, puede existir disponibilidad comercial. El usuario confirmó que un operador realiza el traslado y el compromiso. No interpretar ese caso como faltante ni ejecutar la transferencia desde el integrador. Su tiempo operativo y efecto sobre la fecha siguen PENDIENTES.

Con disponibilidad suficiente, generar/vincular el pedido en 104 y dejarlo para la gestión de EKA según el alcance solicitado. Una lectura de stock no reserva mercancía: preservar la distinción entre disponibilidad consultada, pedido creado y compromiso ERP efectivo. Coordinación de reservas y actualización Shopify continúa pendiente de su contrato operativo.

Con faltante real, registrar referencias/cantidades faltantes y abrir la actualización/propuesta de fecha. Mantener el pedido en gestión aunque el comprador no responda; esa continuidad no significa que exista inventario ni autoriza un compromiso sin disponibilidad. Momento exacto de creación del documento Siesa y estado ERP permitido durante el faltante: PENDIENTE de definir; no se condiciona por defecto a una aceptación expresa del comprador ni se asume el estado aprobado del piloto.

Cada propuesta debe conservar fecha prometida original, nueva fecha, motivo, autor, versión, momento de envío y decisión del comprador. La aceptación debe corresponder al comprador y a una versión vigente; un enlace antiguo no puede aceptar una propuesta reemplazada. Nunca hacer una escritura financiera mediante una visita GET: la decisión debe ser una acción explícita y autenticada.

Al aceptar, registrar la aceptación expresa de la fecha comunicada y continuar. Sin respuesta, continuar y conservar el estado de respuesta pendiente, sin aceptación ficticia ni cancelación automática. El usuario puede redefinir esta política más adelante; conservar la versión aplicada y no reinterpretar retroactivamente decisiones ya procesadas.

Al elegir cancelar, iniciar un flujo idempotente que concilie estado Shopify, pago/reembolso, documento Siesa y reservas existentes. No limitarse a cambiar un estado local. No cancelar ni reponer inventario dos veces si una operación queda con resultado incierto. Como la operación puede avanzar mientras se espera respuesta, comprobar el estado vigente del despacho antes de ejecutar una solicitud de cancelación.

## Configuración y ejecución de fechas — diseño por implementar

Separar la activación de la regla y su programación. Propuesta de parámetros:

- Funcionalidad habilitada/deshabilitada.
- Fuente de fecha por definir: fecha absoluta de Siesa o regla de retraso ante faltante; el campo y endpoint Siesa reales no están identificados.
- Cantidad de días de retraso configurable. El valor 3 se conserva únicamente como ejemplo aportado por el usuario.
- Fecha base y tipo de días (calendario/hábiles): PENDIENTES. No inventar un calendario laboral ni sumar desde cada ejecución.
- Ejecución bajo demanda y revisión periódica con intervalo configurable; frecuencia, rango permitido y primera activación PENDIENTES de implementación/definición.
- Política actual sin respuesta: continuar el pedido. Su modificación futura debe ser explícita, versionada y auditada; no habilitar una cancelación automática que el usuario no ha aprobado.

La programación debe comparar la fecha efectiva calculada con la última publicada y actuar solo ante un cambio. No sumar otros tres días cada vez que se ejecuta el proceso ni repetir el aviso al comprador si no cambió la propuesta. Conservar fecha original/base, fecha informada por Siesa cuando exista, regla y versión, fecha resultante y estado de publicación.

Un resultado incierto al actualizar Shopify se concilia antes de repetir. La cadencia del proceso no determina por sí sola la fecha de entrega. La ausencia de una fecha ERP válida tampoco puede convertirse silenciosamente en un plazo prometido por una regla no configurada.

Estos parámetros y el programador aún no existen en runtime; se registran como requisitos/diseño. Todavía no se escriben fechas en Shopify ni se envían mensajes al comprador.

## Reglas y fuentes pendientes

1. Origen definitivo de la nueva fecha: probablemente fecha gestionada en Siesa o regla de retraso configurable ante faltante; campo/endpoint, fecha base y días calendario/hábiles pendientes. No calcular una fecha garantizada únicamente desde la existencia.
2. Parámetros y ejecución manual/periódica por implementar; intervalo y activación real pendientes. La política sin respuesta ya está confirmada: continuar el pedido, conservándola como una decisión revisable.
3. Fuente de la fecha prometida original y canal/interfaz Shopify para mostrar propuesta y registrar aceptación/cancelación.
4. Tiempo operativo del traslado 001→104 y su efecto sobre la fecha. Participación ECM y ejecución manual de traslado/compromiso ya confirmadas.
5. Criterio/campo estructurado Siesa para gestión EKA/seller, si las observaciones no bastan para el reporte operativo.
6. Estado y momento de creación del pedido ERP si se necesita renegociar fecha; tercero/sucursal del comprador final y correspondencias comerciales, sin reutilizar automáticamente los datos de Bombay del piloto.
7. Alcance y reconciliación de cancelación/reembolso y reversión del pedido/compromiso ERP; permisos y capacidades reales de cada interfaz.

Referencia técnica consultada: [Shopify orderCancel](https://shopify.dev/docs/api/admin-graphql/latest/mutations/orderCancel), que contempla cancelación, política de reembolso, reposición y aviso al comprador. La implementación debe usar el contrato de la versión configurada y conciliar su resultado; no se ha ejecutado esta mutación.

## Panel y seguimiento implementados

Ruta Angular `/operations/eka-orders`, enlace **Pedidos de EKA** en navegación y en la vista global. Lista los pedidos `in_house` sin seller asignado, muestra documento Siesa, avance por cantidades, última verificación y errores. Ofrece consulta manual e intervalo de seguimiento configurable entre 1 y 1440 minutos. Valor inicial de 5 minutos; en el piloto quedó habilitado cada 5 minutos. La tabla visible se refresca cada 15 segundos sin sobrescribir cambios no guardados en configuración.

Módulo `modules/eka-orders`, cliente `conekta-eka-orders`, `EkaOrdersWorker` y migración `018_eka_orders.sql`. PostgreSQL conserva vínculo pedido local–intento comercial, última captura normalizada, fechas de consulta, próximo vencimiento y auditoría. El responsable se deriva de la asignación local; la evolución ERP se mantiene separada del estado de asignación.

Consulta real de solo lectura: `https://apiqa.siesacloud.com/connekta/siesa/estandar/consulta/v3`, descripción `API_v2_Ventas_Pedidos`, filtros por referencia única, compañía 1 y centro 001. Se comprobó contra PC-222935 ya facturado: devuelve todas las líneas con comprometido/remisionado/facturado. Se soporta respuesta `codigo=0`, `detalle.Table` y paginación; se rechazan resultados que excedan 100 líneas en el piloto. No se persisten ni se muestran NIT, teléfonos, direcciones ni nombres de terceros retornados por ese endpoint.

Estados observados: pendiente de compromiso, compromiso parcial/completo, remisión parcial/completa, facturación parcial/completa y anulado. Son cantidades/estado Siesa, no una prueba de recepción por el comprador. No se presume que la falta de saldo 104 implique un traslado pendiente: el panel muestra pendiente de compromiso y la operación revisa si necesita traslado.

API protegida por operación, sesión/CSRF y entorno local:

- `GET /api/operations/eka-orders`, `GET /:id`: panel y detalle.
- `PUT /api/operations/eka-orders/settings`: `enabled`, `intervalMinutes`, `revision`, con control de concurrencia.
- `POST /api/operations/eka-orders/:id/preview`: `payload` comercial con cliente y condiciones Siesa validados. Fuente idempotente `eka:<orderId>`, comparación de todas las líneas y marca EKA. Preparar no escribe en Siesa.
- `POST /api/operations/eka-orders/:id/create-qa`: `confirmedReference`, único envío por Conecta a través del módulo de pedidos existente y consulta posterior.
- `POST /api/operations/eka-orders/:id/refresh`: consulta de avance, sin escritura ERP.

La API genérica de creación exige que las fuentes `eka:` estén vinculadas a un pedido todavía gestionado por EKA. El módulo de salida rechaza estas fuentes y la marca `GESTION=EKA`, para reservar compromiso/remisión/facturación a operación/Aurora. Las compras a seller ya exigen seller asignado y no corresponden a estos pedidos.

El programador consulta hasta diez pedidos vencidos por ciclo, solo si están vinculados a una creación aceptada; usa bloqueo distribuido y bloqueo por pedido para evitar consultas solapadas. El intervalo es objetivo, no garantía ante caídas o atrasos. Un error o lectura incompleta conserva el último estado y su fecha; nunca equivale a pedido cancelado/terminado. Los pedidos sin vínculo ERP se muestran **pendientes de crear**, sin consultar un documento supuesto.

La preparación/creación EKA está disponible en API. No se automatiza todavía la construcción de datos fiscales del comprador final ni la exportación al vencer las dos horas; requiere la fuente comercial/homologación validada. Tampoco se cambian fechas en Shopify como efecto del seguimiento.

## Validación ECM del piloto

Se comprobó en laboratorio SELECT que ECM existe en QA con 001 y 104; en la base productiva consultada solo estaba TOC. Por decisión del usuario, se aisló la lectura QA en una instancia 9003 sin modificar el ERP existente ni la fuente de histórico/catálogo. El relay SOAP 9002 se conserva para el piloto seller; no se supone que sus rutas de lectura usen QA por el nombre o una configuración genérica.

La fuente QA confirmada devuelve 5671 filas para ECM, con ambas bodegas. La vista previa del integrador produjo 217 variantes listas y 53 bloqueadas, conservando reglas de unidad y controles existentes. Se concilió por lectura una ejecución anterior incierta antes de cambiar el grupo, sin reenviarla. Se restauró la programación de inventario previamente activa, cada 15 minutos, después de validar la captura. El origen HTTP queda congelado en cada captura nueva y un cambio de origen impide publicar esa captura.

No se crearon pedidos EKA reales ni se ejecutaron traslados, compromisos, remisiones o facturas EKA en esta fase.

Comprobaciones: 71 pruebas unitarias API; 21 de integración focalizadas (EKA, pedidos Siesa, salida y cambios de fuente de inventario); Angular compilado. ERP existente sin modificaciones adicionales: se conserva el cambio preexistente de usuario en `gradle.properties`.
