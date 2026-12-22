# Precios según región del comprador — diseño por validar, 2026-11-09

**Alcance posterior del usuario:** aplazar este diseño hasta disponer de datos/reglas más estructurados y trabajar por ahora solo con la lista `001`. No activar ni implementar selección regional en esta fase.

## Decisiones confirmadas

El usuario solicita hasta tres listas Siesa, aplicadas según región del comprador. Solo existe actualmente `001`; las otras dos no se han creado y el código `001` también puede cambiar. No se codifican identificadores 002/003 ni se adopta una lista única intercambiable para toda la tienda.

Pendientes: regiones comerciales y departamentos que las componen; condición de dirección de entrega frente a otros conceptos de región; política cuando falta región/lista/precio; mecanismo final de carrito/checkout, y coordinación con la app regional React Router planteada anteriormente.

## Modelo propuesto

1. Identidad interna estable para cada lista y cada región; código Siesa como configuración editable con versión/auditoría. Cambiar el código exige regenerar y revisar las propuestas de precio; no cambia snapshots históricos.
2. Departamento de entrega → región comercial → lista configurada. No usar IP como regla definitiva ni asignar departamentos arbitrariamente. No aplicar 001 automáticamente a regiones sin configuración.
3. Lectura Siesa mediante HTTP del adaptador autorizado; consultas por ítem/lista y comparación con las claves SKU/ítem/extensiones/unidad ya vinculadas. Mostrar precio anterior/propuesto y errores antes de sincronizar.
4. Solo la lista de cada contexto debe actualizar su precio correspondiente. No recorrer tres listas sobrescribiendo sucesivamente el `price` base de la misma variante.
5. Storefront/carrito separados del portal Angular. Revisar el estado de la app regional React Router antes de modificarla o fusionarla.

## Límite de Shopify relevante

El soporte actual de hasta tres asignaciones activas de catálogos B2B en Basic/Grow/Advanced corresponde a contextos B2B. No demuestra que el checkout minorista aplique tres listas por departamentos dentro de Colombia. Los mercados por subregión heredan el catálogo del mercado padre y actualmente solo personalizan envíos. Fuentes: [catálogos B2B](https://help.shopify.com/en/manual/b2b/catalogs/index), [tipos de mercado y subregiones](https://help.shopify.com/en/manual/markets/getting-started/market-types).

No se supondrá que un selector JavaScript puede establecer el precio que Shopify cobra. Además, una Function desarrollada en una app de distribución personalizada no debe asumirse disponible en planes no Plus: [disponibilidad de Functions](https://shopify.dev/docs/api/functions/latest).

## Alternativa que requiere prueba en desarrollo

El antecedente del proyecto propone variantes regionales: ítem/extensión 1/extensión 2/región → variante Shopify con precio real de esa lista. Un selector de departamento resuelve la región y el carrito usa el ID de variante correspondiente. Cambiar región debe revisar/reemplazar todas las líneas y recalcular sus importes antes de seguir.

Esta alternativa **todavía no está aprobada como solución final ni implementada**. Antes de adoptarla se debe demostrar que el checkout impide comprar con la variante de una región barata para una dirección de otra región. Se evaluarán las restricciones de entrega disponibles o una aplicación compatible con el plan; no se promete una validación privada de Functions en Standard. También debe resolverse el inventario compartido: tres variantes regionales no deben multiplicar artificialmente el stock de una referencia Siesa.

No se modifican los tres productos borrador actuales, sus precios, variantes ni perfiles de envío durante este diseño. La carga de catálogo implementada sigue funcionando como antes; la actualización regional de precios requiere esta definición y una prueba de checkout antes de conectarse.
