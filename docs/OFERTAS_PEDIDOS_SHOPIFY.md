# Ofertas para pedidos Shopify de prueba

Implementado el 2026-11-11. Operación puede iniciar la búsqueda desde la revisión de un pedido Shopify. La acción vuelve a consultar el pedido completo y evalúa todas sus referencias contra los últimos históricos importados de cada seller.

Se admiten pedidos de prueba pagados y pendientes de preparación en una tienda de desarrollo verificada. Se conserva tienda e identificador Shopify como clave única. Los reintentos devuelven el pedido existente y mantienen sus plazos.

La tabla `shopify_dispatch_sources` vincula el pedido local con su revisión y candidatos. El motor utiliza exclusivamente esos candidatos para ese pedido, además de comprobar que el seller siga activo. Los pedidos demo conservan su comportamiento.

La búsqueda empieza al iniciar esta acción manual. Cada oferta dura hasta 20 minutos y la búsqueda hasta dos horas. Se reutiliza la rotación persistida, la aceptación transaccional, la cola de vencimientos y las pantallas de despacho. Las alertas se recuperan mediante consulta cada diez segundos mientras el portal está abierto.

El total COP proviene de Shopify. La ciudad se presenta como «Por confirmar» porque esta fase conserva capturas sin datos personales del destinatario. La aceptación requiere que el seller confirme internamente las existencias.

El histórico utilizado sigue siendo la muestra importada del laboratorio. PENDIENTE el contrato Conecta completo, la ingesta automática por webhook y el tratamiento de ediciones/cancelaciones posteriores al inicio. Este piloto necesita API, PostgreSQL y Redis ejecutándose.
