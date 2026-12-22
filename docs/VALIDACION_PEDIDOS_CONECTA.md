# Validación de creación de pedidos por Conecta

> Estado de traspaso revisado el 2026-12-22. Estos resultados son evidencias historicas. Para el estado final de pedidos en 104 y flujo seller ver PEDIDOS_SIESA_QA.md, SALIDA_Y_FACTURACION_SELLERS.md y TRASPASO_PROYECTO.md. No reenviar pilotos ya existentes por seguir comandos antiguos.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

Revisión del 2026-11-12 sobre el código existente y el ejemplo proporcionado por el usuario. Se inspeccionó el servicio sin modificarlo ni enviar pedidos a Siesa.

## Interfaces identificadas

Entrada local existente de ERP: POST /v1/sales-orders. SalesOrderApi recibe un Map y lo entrega a ConnektaOrderUseCase.

| Parámetro | Código actual ERP | Endpoint proporcionado |
|---|---|---|
| Host por defecto | serviciosqa.siesacloud.com | serviciosqa.siesacloud.com |
| Ruta | /api/siesa/v3.1/conectoresimportar | /api/siesa/v3/conectoresimportarestandar |
| idCompania | 7410 | 7410 |
| idSistema | 7410 | Ausente |
| idDocumento | 255990 | 187633 |
| nombreDocumento | API_v1_Ventas_Comercial_PedidoVenta_DescuentoImpuesto | Mismo nombre |

El nombre común no acredita equivalencia de los dos contratos. El código actual fija ruta y parámetros. La propiedad conekta-service.link configura la base, por lo que cambiar solo el host no selecciona el conector estándar.

Headers observados en el código: conniToken, client_id y ConniKey. Credenciales mediante variables CONEKTA_CONNI_TOKEN, CONEKTA_CLIENT_ID y CONEKTA_CONNI_KEY, con posibles propiedades Spring que tienen precedencia. No se copian valores a este documento.

## Estructura del ejemplo

Secciones Inicial, Pedidos, Movto Pedidos comercial, Descuentos, Impuestos y Final. Las claves contienen espacios y las claves de impuestos usan mayúsculas. Deben conservarse según el contrato recibido.

El ejemplo contiene una cabecera, una línea, un descuento y un impuesto. Los enlaces comparten compañía 1, centro 001, tipo PC y consecutivo 0. Descuento e impuesto apuntan a la línea de registro 0. La numeración para varias líneas queda PENDIENTE de confirmar con el contrato real.

La variante es 38321 / 012 / 00001, unidad UND. Ítem, extensiones, sucursales, centro, bodega y códigos comerciales deben conservar sus ceros iniciales como texto. La cantidad del ejemplo equivale a 500 y el precio a 2200. Las fechas son 20260914; requieren decisión antes de reutilizar el ejemplo para una prueba nueva.

Datos comerciales presentes: clase 502, estado 2, concepto 501, motivo 01, unidad de negocio 02, condición de pago 01C, descuento 12%, impuesto 19% y llave 0001. Su validez depende de la configuración de esa compañía y ambiente.

El ejemplo utiliza bodega 001. El usuario definió que la bodega del pedido será configurable y planteó 104 como posibilidad. Ese valor sigue PENDIENTE de confirmación para la primera prueba. El grupo de disponibilidad TOC y la lista 001 son parámetros distintos.

No se reproduce la identidad del cliente del ejemplo. Debe definirse el tercero de facturación/remisión y sus sucursales para la prueba. La candidatura de un seller no determina por sí sola quién será el tercero del pedido Siesa.

## Descuento e impuesto

Comprobación aritmética orientativa si el precio unitario es antes de impuestos y el descuento reduce la base:

- Valor bruto: 500 × 2200 = 1100000 COP.
- Descuento: 132000 COP.
- Base después del descuento: 968000 COP.
- IVA al 19% sobre esa base: 183920 COP.
- Total: 1151920 COP.

Este cálculo no verifica cómo el conector interpreta F_LIQUIDA_IMPUESTO=0, F433_IND_CALCULO=1 y F433_IND_ACCION=1. PENDIENTE contrastar la liquidación real en Siesa y determinar si los precios Shopify incluyen impuestos antes de construir un mapeo.

## Comportamiento observado en ERP

ConnektaOrderUseCase reenvía el Map sin transformación ni validación de cabecera, líneas, descuentos o impuestos. Exige las tres credenciales. Usa RestTemplate sin configurar timeouts explícitos en este caso de uso.

Considera éxito únicamente cuando el campo superior codigo equivale al texto 0. El contrato de una respuesta exitosa real, el identificador documental devuelto y la persistencia efectiva del pedido todavía no están comprobados.

No implementa en este flujo una clave durable de idempotencia, conciliación por referencia Shopify ni bloqueo contra solicitudes duplicadas. La referencia externa del ejemplo no constituye por sí misma una garantía de unicidad. Ante timeout o respuesta ambigua se debe consultar el resultado antes de repetir.

El controlador devuelve HTTP 409 y el cuerpo Conecta ante ConnektaOrderException. Otras excepciones de configuración o transporte no se tratan ahí. La validación debe conservar resultados privados y emitir resúmenes redactados.

## Primera prueba pendiente

Preparar un payload privado revisable con el endpoint estándar indicado, tercero/sucursales y bodega de QA confirmados, fechas elegidas, referencias y cantidades explícitas. Ejecutar una sola creación, conservar la respuesta privada y comprobar en Siesa número de documento, cliente, variantes, cantidades, precios, descuentos, impuestos, bodega y efectos en compromiso.

Para adaptar el ERP será necesaria una rama nueva desde AIIntegration. En la inspección existía una modificación local en gradle.properties; debe preservarse. Este documento no cambia ERP ni conecta SQL Server al integrador.
