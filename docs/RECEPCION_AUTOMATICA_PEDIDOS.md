# Recepción automática de pedidos Shopify

> Estado de traspaso revisado el 2026-12-22. Configuracion del origen comprobada el 2026-12-22: recepcion habilitada cada cinco minutos y ultimo recorrido sin error. No se conecto una suscripcion webhook real: siguen pendientes secreto y HTTPS. Una instalacion nueva empieza pausada; una restauracion conserva las programaciones y el usuario procesador debe seguir habilitado. Ver TRASPASO_PROYECTO.md.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

Implementado el 2026-11-23 en NestJS y Angular. Alcance del piloto: una tienda de desarrollo y pedidos **de prueba, pagados, no cancelados y sin preparar**. No activa ventas reales ni ejecuta escrituras financieras en Siesa.

## Funcionamiento

1. Receptor `POST /api/webhooks/shopify/orders-paid`: valida HMAC-SHA256 sobre el cuerpo original, dominio, tema `orders/paid` e identificador de entrega. Guarda el evento y coloca el pedido en una cola PostgreSQL en la misma transacción, antes de responder 200. No guarda el cuerpo con datos personales. Duplicados no crean trabajos adicionales.
2. Respaldo programado cada 5 o 10 minutos: GraphQL `orders`, 100 registros por página, con filtros `status:any financial_status:paid fulfillment_status:unfulfilled test:true`. Recorre todos los pedidos elegibles **accesibles con los permisos y ventana histórica del token**, no solamente los últimos 20. No depende de una marca de última actualización que pueda dejar atrás pedidos antiguos.
3. Cada página se registra junto con su cursor en una transacción. Un reinicio conserva el avance. Si falla la consulta se reinicia el recorrido al minuto siguiente, deduplicando lo ya recibido; evita quedar detenido por un cursor inválido.
4. El procesador revisa la cola cada 10 segundos, hasta cinco trabajos por ciclo. Un bloqueo PostgreSQL compartido entre instancias evita procesadores concurrentes. La cola sobrevive al cierre de la API; no depende de la pestaña del navegador.
5. Captura y evaluación frescas reutilizan las equivalencias y los históricos completos importados. Si faltan equivalencias o histórico de un seller activo con NIT, queda `awaiting_data` y reintenta cada cinco minutos. Los históricos todavía NO se refrescan automáticamente desde Conecta.
6. Con datos completos inicia la búsqueda existente: una oferta exclusiva de 20 minutos, selección equitativa entre candidatos, búsqueda máxima de dos horas. Sin candidatos también conserva ese plazo; al vencer asume EKA. No se consulta inventario del seller.
7. Clave única tienda + ID Shopify y deduplicación transaccional de `delivery_orders` impiden repetir el pedido o sus ofertas. Si la API cae después de asignar y antes de cerrar el trabajo, el siguiente intento enlaza el pedido existente. Los errores de lectura se reintentan; no implica reintentar escrituras ambiguas en Siesa.

## Configuración y seguimiento

En **Operación → Pedidos Shopify → Recepción automática y recuperación**:

- Activar/pausar y escoger 5 o 10 minutos. La configuración queda auditada con el usuario que la guardó. Por defecto, una instalación nueva empieza pausada.
- El usuario de operación que habilitó el proceso debe seguir habilitado y tener ese rol. No requiere mantener su sesión abierta. Si se deshabilita, otro operador debe guardar la configuración.
- “Solicitar revisión ahora” adelanta consulta y reintentos; requiere recepción activa para ejecutarse.
- Contadores completos y últimos 100 trabajos: en cola, pendiente de datos, error con reintento, en gestión o no elegible. El monitor se refresca cada 15 segundos.
- Ofertas y responsable: **Operación → Pedidos**. Pedidos asumidos por la empresa: **Operación → Gestión EKA**.

API de operación con sesión, rol y CSRF:

- `GET /api/operations/order-intake`
- `POST /api/operations/order-intake/settings` con `{ "enabled": true, "intervalMinutes": 5 }`
- `POST /api/operations/order-intake/rescan`

Los pedidos recibidos que ya no cumplan condiciones quedan como no elegibles. Si una consulta posterior los encuentra elegibles, vuelven a cola. Los pedidos ya registrados nunca vuelven a ofertarse por este proceso.

## Webhook pendiente de conexión pública

El receptor está implementado y probado, pero tener la ruta no crea una suscripción Shopify. Configurar `SHOPIFY_WEBHOOK_SECRET` en `apps/api/.env` con el secreto correspondiente a la suscripción (no el token Admin), reiniciar API, disponer de HTTPS público y registrar `orders/paid` apuntando a esa ruta. No se ha registrado automáticamente una suscripción ni abierto un túnel. Publicar exclusivamente el receptor; no exponer las rutas locales de administración por el mismo túnel sin control de acceso.

La consulta funciona sin webhook. Para ejecución continua el equipo/API/PostgreSQL/Redis deben permanecer disponibles; al reiniciar recupera la cola persistida y vuelve a recorrer Shopify. El intervalo se cuenta desde el final de cada recorrido; con muchas páginas o cola acumulada habrá latencia adicional.

## Pendientes

- Habilitar y verificar extremo a extremo la suscripción real cuando existan secreto y URL HTTPS.
- Fuente HTTP completa y actualización automática del histórico por seller.
- Ampliación a pedidos reales y reglas para pedidos parcialmente preparados, en espera, modificados o cancelados después de asignados. Esta recepción no cancela automáticamente documentos Siesa ni emite reembolsos.
- Observabilidad externa y alertas de caída de infraestructura; el monitor actual es interno.

## Validación

Pruebas unitarias de firma, datos incompletos y paginación; integración con PostgreSQL de deduplicación, webhook HTTP con cuerpo original, recuperación de fallos, dos procesadores, caída posterior a asignación, falta de históricos, plazo sin candidatos y paso a EKA. Shopify y Siesa simulados en las pruebas automatizadas; lectura adicional contra Shopify de desarrollo, sin escrituras Shopify/Siesa.

Referencias oficiales: [consulta orders](https://shopify.dev/docs/api/admin-graphql/2026-07/queries/orders) y [verificación de webhooks](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries).
