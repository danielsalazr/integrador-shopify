# Contexto consolidado: ecommerce EKA, Shopify y Siesa

> Estado de traspaso revisado el 2026-12-22. El estado de continuidad al 2026-12-22 esta consolidado en TRASPASO_PROYECTO.md. Ya existen recepcion automatica de pedidos de prueba cada cinco minutos, asignacion idempotente, pilotos financieros QA, gestion EKA y TypeORM en sellers. Las restricciones y cortes anteriores que siguen abajo son antecedentes, no una lista vigente de funciones ausentes.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

**Fecha de corte:** 2026-11-09. Consolidado de esta conversación y antecedentes recuperados. No es copia literal de todos los chats.

## Objetivo confirmado (noviembre 2026)
Crear una aplicación de integración Shopify–Siesa Enterprise para:
- Obtener pedidos de Shopify, incluyendo datos de cliente y líneas; crear clientes/asociarlos y registrar pedidos en Siesa mediante interfaces autorizadas.
- Cargar ítems y variantes de Siesa hacia Shopify.
- Publicar existencias disponibles de Siesa en Shopify y mantenerlas sincronizadas.
- Actualizar listas de precio Siesa en Shopify.
- Permitir reprocesos y auditoría sin duplicar documentos ni sobrescribir stock con estados antiguos.
- Gestionar sellers mayoristas que entregan ventas realizadas por la empresa desde Shopify, con comisión cobrada al seller. Candidaturas por historial de compras de todas las referencias del pedido, aceptación de 20 minutos y búsqueda máxima de 2 horas; después asume la empresa. Ver `FLUJO_SELLERS.md` para reglas confirmadas y pendientes.

## Restricciones confirmadas
- 2026-11-13: disponibilidad propia por ECM, incluye 001 y 104. Usuario eligió inventario QA separado de histórico/catálogo; adaptador de lectura QA 9003 validado, 5671 filas. Panel EKA muestra pedidos asumidos, creación en 104 y avance ERP por consulta Conecta cada 5 minutos configurable. Operador traslada/compromete; Aurora remisiona/factura. El integrador no ejecuta esos pasos sobre fuentes EKA. Exportación automática y datos fiscales del comprador final pendientes; no se crearon documentos EKA reales en esta fase. Ver `GESTION_DIRECTA_EKA.md`.
- 2026-11-13: gestión directa EKA en bodega 104, limitada a crear/identificar el pedido en Siesa y controlar disponibilidad/fecha. Si el comprador no responde a la nueva fecha, continuar el pedido sin marcar aceptación expresa; política revisable. Actualización de fechas habilitable y programable con intervalo configurable. Fuente aún por definir entre fecha gestionada en Siesa y regla de retraso; tres días es un ejemplo, no una regla activa. Diseño documentado, sin cambios de fechas/notificaciones/cancelaciones reales. Ver `GESTION_DIRECTA_EKA.md`.
- 2026-11-13: flujo de salida en NestJS tomado de Aurora WMS Outbound: compromiso inicial requiere 405 V6; V9 ajusta cantidades por remisionar de compromisos existentes. Verificados PC-222935, RM-597986 y FVN-317526, 36 UND en 104 con salida completa, total venta 107985 COP. Conecta aceptó remisión sin cajas/peso; factura exige transportador. Perfil 9999/001 del maestro autorizado solo para prueba QA. Encadenamiento y conciliación HTTP implementados, activación desde confirmación del seller y homologación de transporte pendientes. Ver `SALIDA_Y_FACTURACION_SELLERS.md`.
- 2026-11-13: entrada desde O.C. implementada en NestJS por Conecta JSON QA 142948. Verificadas 001-OCN-35715 y 001-CRN-42286, 36 UND en 104, descuento global 30% y total 75589 COP. O.C. 35714 quedó como prueba sin entrada al descubrirse ausencia del descuento anterior. Entrada manual auditada y visible en Compras a sellers; automatización sujeta a lectura HTTP real de documentos/pendientes. Ver `ENTRADAS_DESDE_OC.md`.
- 2026-11-12: usuario autorizó validar creación de pedidos con consumo directo del endpoint Conecta QA desde el integrador. Su base de pruebas difiere de la conexión histórica; el usuario verificará el documento allí. Implementado módulo manual con preview y envío auditado. Ver `PEDIDOS_SIESA_QA.md`.
- Catálogo vendible Shopify: únicamente ESTADO 1-MAKE TO STOCK, independiente de pedidos/facturas y sus filtros. Consulta nueva validada en laboratorio desde v121/maestro 3, sin tablas 430/431. Para 38321 quedan 189 variantes, todas activas y con precio válido, frente a las 2.831 previas; precio constante por medida en ese subconjunto. Integración HTTP de esta clasificación y adaptación del módulo todavía pendientes. Ver `CATALOGO_MAKE_TO_STOCK.md`.
- Aclaración del flujo ERP: los pedidos Shopify se convertirán en pedidos Siesa con bodega del pedido configurable, distinta de 001 (104 es el ejemplo indicado, no un valor ya implementado). El grupo de disponibilidad podría incluir 001 y 104. Siesa reduce disponibilidad al comprometer inventario; no asumir que crear el documento implica compromiso. Falta verificar el contrato que permita reconocer ese compromiso por pedido/línea y su inclusión en una captura de inventario. Estrategia de reserva temporal del integrador propuesta, no implementada.
- Pedido de prueba Shopify #1001 consultado y comparado con histórico consolidado de Cacharrería Bombay: 2.282 variantes/91 ítems, control coincidente. Solo coincide NIQUEL (00092); faltan LATON (00093) y NEGRO (00002) en el alcance de seis meses. Nueva pantalla Pedidos Shopify con capturas/evidencia, sin ofertas ni asignaciones. Histórico completo todavía se importa desde laboratorio; Conecta pendiente. Ver `PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md`.
- Inventario propio por grupo de bodegas configurable, inicialmente TOC (incluye hoy bodega 001), independiente de lista de precios 001. Fórmula confirmada: existencia menos comprometido, sin restar pendiente por salir. Destino Shop location; UND=una unidad y ausentes del reporte completo=cero. MT se venderá por rollo: factor pendiente, publicación MT bloqueada. Módulo Inventario permite sincronizar UND independientemente. Ver `INVENTARIO_POR_GRUPO_BODEGAS.md`.
- Aclaración posterior: aplazar listas regionales y trabajar solo con 001. Extensión 2 es color con código de cinco dígitos conservado como texto; mostrar nombre y código, manteniendo campos separados para integración. Implementado SKU=barcode, opción Color y actualización de productos vinculados conservando IDs/precios/estado. Migradas y verificadas 81 variantes de los tres productos del piloto; 120 pruebas aprobadas. Ver `IDENTIDAD_VARIANTES_Y_COLORES.md`.
- Precios por región del comprador confirmados el 2026-11-09: hasta tres listas Siesa, solo 001 existente y reemplazable. Deben configurarse códigos y regiones sin valores inventados. La aplicación regional en storefront/checkout requiere diseño/prueba compatible con Standard antes de alterar variantes/precios existentes. Ver `PRECIOS_REGIONALES.md`.
- Carga de catálogo autorizada el 2026-11-09 hacia la tienda Shopify de desarrollo facilitada por el usuario. Agrupación confirmada: un producto por ítem con extensiones como variantes. Implementadas cargas unitaria/masiva con preview, validación y resultados; tres borradores reales (81 variantes) verificados mediante API 2026-07. ERP HTTP existente como fuente temporal, sin modificarlo; Conecta final pendiente. Ver `CARGA_CATALOGO_SHOPIFY.md`.
- Simulación autorizada e implementada en Operación → Simulación: equivalencias manuales SKU/ítem/extensiones, importación del JSON completo del laboratorio por seller, comparación de todas las líneas y evidencia persistida. Sin ofertas ni cambios de asignación; seis meses/unidades/reglas comerciales provisionales. Ver `SIMULACION_CANDIDATURAS.md`.
- Histórico consolidado solicitado por seller sin consultar por cada ítem: `purchase-history.sql` probado en laboratorio con 91 ítems y 2.250 variantes, sin truncamiento ni diferencias con control agregado. Alcance original de seis meses aún sujeto a validación comercial. Ver `VALIDACION_HISTORICO_SELLER.md`.
- Excepción de desarrollo confirmada el 2026-11-09: laboratorio aislado `tools/siesa-query-lab` con acceso SQL directo para construir/validar SELECT. La ejecución del integrador continúa prevista por Conecta/HTTP; sin dependencia SQL Server en API/portal/workers. Ver `LABORATORIO_SQL_SIESA.md`.
- NIT propio de cada seller en la base del integrador al crearlo/asociarlo; se consulta histórico de ese cliente por el ítem Siesa de cada referencia del pedido. Alta y asociación en Operación → Sellers. Ver `REGISTRO_SELLERS.md`.
- El 2026-11-09 el usuario agregó `../eureka-erp-integration` y autorizó ejecutarlo/consumirlo sin modificarlo. Cualquier cambio futuro requiere rama nueva desde `AIIntegration`. Evaluación HTTP local del endpoint existente de variantes históricas; no activa candidaturas ni sustituye aún la integración Conecta prevista. Ver `CONSUMO_ERP_HISTORICO.md`.
- Evidencias de despacho (2026-11-09): permitir confirmación con información pendiente, advertir posibles consecuencias y solicitar completar el registro. El seller puede actualizar datos del envío y foto después, manteniendo cantidades/fecha de confirmación. Sin sanciones automáticas definidas.
- Frontend Angular + TypeScript para el portal seller y operación, confirmado el 2026-11-05. App regional React Router separada. Ver `DECISION_FRONTEND.md`.
- Antecedente inicial: no se disponía de acceso a base de datos de Siesa. Se comprobó después acceso mediante la configuración existente de ERP y se autorizó su uso directo exclusivamente en el laboratorio de desarrollo.
- Se dispone de la aplicación **Conecta**, cuya documentación/API y funcionalidades exactas deben verificarse.
- Aclaración del usuario el 2026-11-09: los endpoints Conecta pueden ejecutar consultas SQL sobre Siesa. Se preparará una consulta de histórico de ventas a clientes mayoristas para exponerla por Conecta; no se abre acceso SQL directo desde el integrador. Faltan esquema y muestras para escribirla. Ver `HISTORICO_COMPRAS_CONECTA.md`.
- El inventario de **una bodega o un conjunto de bodegas Siesa** será consolidado para su publicación en Shopify. Se parte de **una ubicación lógica ecommerce** en Shopify como propuesta técnica, no una imposición definitiva.
- Los sellers forman parte del alcance funcional confirmado el 2026-11-05. Son clientes mayoristas de la empresa. Su inventario se gestiona fuera de esta plataforma; el histórico de compras es un indicio de disponibilidad, no stock verificable ni publicable.
- PostgreSQL será persistencia propia del integrador, no fuente oficial de inventario/ítems/precios Siesa.
- Tras comparar opciones, el usuario autorizó iniciar NestJS + PostgreSQL + Redis/BullMQ. Implementación local en `apps/api`, conectada a Angular con pedidos ficticios y persistencia real. Ver `DECISION_BACKEND.md`. Catálogo Shopify de desarrollo operativo; Conecta final todavía no conectado.
- El 2026-11-08 se revisó `../eureka-security`. Debido a sus consumidores, el usuario optó por autenticación propia, con BCrypt compatible con Spring y separación de identidades para combinar/migrar en el futuro. Login y sesiones locales implementados; híbrido externo no activado. Ver `AUTENTICACION_LOCAL.md`.
- El 2026-11-09 el usuario indicó que preparará el SQL del histórico y autorizó continuar con otro frente. Se implementó el piloto de despachos con borrador, cantidades, guía, foto privada e histórico; no confirma entrega al comprador ni escribe en sistemas externos. Reglas provisionales en `GESTION_DESPACHOS.md`.

## Historial Shopify relevante
- Se ha trabajado con **Shopify Advanced** para ecommerce en Colombia.
- Antecedente: Market Colombia activo, moneda COP; en sesiones anteriores se compartió el ID de mercado `gid://shopify/Market/64639533209` y handle `colombia`. Verificar estado actual antes de usar.
- Se exploraron consultas y mutaciones de **Admin GraphQL API** mediante Postman; preferencia por entregar ejemplos de Postman como JSON con la consulta completa dentro de `query`.
- Antecedentes operativos tratados: `productSet(synchronous: true)`, publicación de productos en tienda, creación de SKU, tracking de inventario, `inventoryItemUpdate`, `inventoryActivate`, cantidades por location y errores de validación/idempotencia. Confirmar versión de API y esquema actual antes de implementar.
- Se exploraron **Draft Orders** sin captura inmediata de pago, órdenes pendientes de pago, consulta de pedidos y clientes. No asumir que esta modalidad es la norma operativa definitiva.
- Se planteó una **app Shopify de precios regionales**: departamento colombiano → zona Norte/Centro/Sur → variante regional correcta en carrito. Se discutió Shopify CLI + TypeScript + React Router + Prisma/PostgreSQL + Theme App Extension/App Proxy/Cart AJAX. Este frente podría existir de forma separada de la nueva integración NestJS y no debe reescribirse sin revisar el repositorio real.
- Antecedente del modelo B2C: fletes/precios por ciudad, asignación por cobertura/SLA, tracking y devoluciones. La gestión de candidaturas, aceptación y despacho por sellers se confirmó el 2026-11-05 en `FLUJO_SELLERS.md`; no se confirma gestión de stock de sellers ni reglas de cobertura/SLA por ese antecedente.

## Historial Siesa/operación relevante
- Siesa Enterprise es el ERP de EKA; existen servicios internos previos como `erp-integration` (Spring Boot), pero no se ha confirmado que esta nueva aplicación pueda reutilizarlos ni que expongan los endpoints requeridos de Conecta.
- Siesa suele identificar ítems por código de ítem + extensiones; mapear con precisión SKU/variante de Shopify y unidades de medida.
- Es importante diferenciar existencia física, compromisos y disponibilidad comercial y evitar doble descuento.
- Antecedente histórico (septiembre 2026) de otro flujo comercial: facturar mercancía almacenada y despachada por tercero sin afectar inventario propio en Siesa. **Puede entrar en conflicto con el flujo actual de pedidos y stock consolidado**; se debe definir explícitamente qué tipo de documento Siesa aplica a cada canal y quién despacha.
- Otros antecedentes: flujo de cotizaciones/pedidos Siesa desde chat, ERP conectado mediante servicios, y WMS Aurora; no asumir que estos proyectos son dependencias obligatorias.

## Riesgos de integración
1. Límites de API Shopify/Conecta, paginación y operaciones masivas.
2. Eventos duplicados, fuera de orden o perdidos y reintentos.
3. Siesa puede crear un pedido y perderse la respuesta: resolver por referencia externa antes de reintentar.
4. Carrera entre ventas Shopify, reservas Siesa y publicaciones de cantidades.
5. Clientes duplicados y requisitos tributarios de Colombia (identificación, sucursales, dirección, condiciones).
6. Precios regionales y listas de precios: definir precedencia, moneda y vigencia.
7. Inventarios de varias bodegas: disponibilidad, logística, unidades de medida y despacho.
8. Seguridad de tokens/credenciales y datos personales; pruebas antes de producción.

## Fuera de alcance del MVP, salvo indicación posterior
- Gestión de inventario de sellers y cálculo de fletes multi-origen. La candidatura, aceptación y gestión de pedidos por sellers sí forman parte del alcance actualizado; las fases de implementación quedan por acordar.
- Reescritura de app regional de Shopify ya existente.
- Conexión SQL directa a Siesa en la ejecución del integrador; el laboratorio de desarrollo autorizado queda separado.
- Facturación automática sin validar reglas fiscales y documentos reales de Siesa.


## Actualizacion 2026-11-23: recepcion automatica
Implementados receptor firmado orders/paid, cola persistente PostgreSQL, consulta Shopify paginada cada 5/10 minutos y asignacion automatica idempotente. Monitor y configuracion en Operacion > Pedidos Shopify. Piloto solo de pedidos de prueba; historicos aun importados manualmente. Suscripcion webhook pendiente de secreto y URL HTTPS. Ver [RECEPCION_AUTOMATICA_PEDIDOS.md](RECEPCION_AUTOMATICA_PEDIDOS.md).


## TypeORM incorporado el 2026-12-22
Por solicitud del usuario se incorpora TypeORM 1.1.4, con entidades, repositorios y transacciones en sellers. Los otros modulos conservan pg durante la transicion. Las migraciones SQL existentes siguen siendo el unico ejecutor; no hay sincronizacion automatica del esquema. Ver [ORM_TYPEORM.md](ORM_TYPEORM.md).
