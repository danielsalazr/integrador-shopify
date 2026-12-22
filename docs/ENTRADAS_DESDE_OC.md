# Entradas desde O.C. mediante Conecta

Decisión confirmada el 2026-11-13: implementar en NestJS y consumir JSON por Conecta, separado del XML/WSUNOEE usado para crear la O.C. Sin SQL Server desde API, portal ni workers.

## Contrato QA

Endpoint autorizado: `https://apiqa.siesacloud.com/connekta/siesa/estandar/conector/v3?idCompania=7410&idDocumento=142948&nombreDocumento=API_v1_Compras_Comercial_EntradaOC`.

Cliente `integrations/conekta/conekta-receipts.client.ts`. Reutiliza las cabeceras privadas `conniToken`, `client_id` y `ConniKey`, presentes en la colección Postman. No usa las credenciales del XML. `CONEKTA_RECEIPT_URL` permite configurar únicamente esa URL QA exacta. No admite redirecciones ni producción.

El JSON contiene `Inicial`, `Documentos`, `Movimientos` y `Final`, con los nombres y tamaños suministrados por el usuario. Compañía 1, consecutivo automático, fechas AAAAMMDD, COP y tasas de conversión 1. Se preservan extensiones como texto, especialmente los cinco caracteres del color. `f470_rowid` se envía como `0000000`, no como rowid de la línea de O.C.

La entrada referencia centro/tipo/consecutivo de O.C. y cada variante por ítem/extensiones/unidad/fecha de entrega. Los precios proceden de la O.C.; el descuento global de la compra se conserva en la cabecera de entrada, sin otro registro de descuento por línea. La conciliación debe comprobar que no se aplique dos veces.

Piloto limitado a entrada completa UND, misma bodega de la compra y cantidades todavía no recibidas. La bodega 104 está parametrizada en la fuente de compra; en QA se comprobó que no exige ubicación ni lote. Estos campos se pueden informar para otras bodegas, previa verificación de sus exigencias. MT, parcialidades, sobrecostos, consignación y nuevos escenarios contables quedan PENDIENTES.

## API y conciliación

Todas las rutas requieren sesión de operación, CSRF para escrituras y entorno local.

- `GET /api/operations/purchase-receipts`: últimos registros, también visibles en Compras a sellers.
- `POST /api/operations/purchase-receipts/preview`: `purchaseJobId`, `config` con `purchaseDocument`, `documentType`, `date`, `reference`; `lines` verificadas y `confirmedPurchaseAndPricing: true`.
- `GET /api/operations/purchase-receipts/:id`: captura, JSON y respuesta privados.
- `POST /api/operations/purchase-receipts/:id/execute-qa`: confirma `reference` y realiza el único envío.
- `POST /api/operations/purchase-receipts/:id/verify`: registra `document` después de comprobar entrada, vínculo O.C., cantidades recibidas, bodega y valores en QA.

Cada línea de la captura contiene `itemId`, `extension1`, `extension2`, `unit`, `warehouse`, `ordered`, `received`, `deliveryDate` y, si corresponde, `location`/`lot`. La API compara variantes y cantidades con la fuente comercial del trabajo de compra. La comprobación de que la O.C. existe, está aprobada, pertenece al proveedor/sucursal/comprador correctos, tiene el descuento esperado y conserva sus cantidades pendientes es **manual y explícita** en este piloto. Puede asociarse una O.C. adicional de prueba al trabajo original tras esa verificación. No se afirma que NestJS lea por sí mismo la O.C.

La captura vence después de diez minutos y solo se emite con fecha actual de Bogotá. Se puede refrescar una vista previa idéntica mediante nueva comprobación explícita; no se alteran envíos realizados. Una O.C. y una referencia tienen restricciones únicas, con bloqueo transaccional y auditoría. No se permiten entradas parciales sucesivas sobre esa O.C. en esta fase.

Estados: `preview`, `sending`, `submitted`, `uncertain`, `confirmed`. HTTP exitoso sin `codigo=0`, rechazo o excepción se conserva para conciliación, sin reintentos. `submitted` significa aceptación del conector, no inventario comprobado. Tras caída durante envío, se concilia el registro `sending`; nunca se reenvía. La verificación espera al menos tres minutos si el envío sigue en curso.

Migración `016_purchase_receipts.sql` en PostgreSQL propio. No se guardan tokens ni XML con contraseñas en esas tablas. Capturas y respuestas con información comercial permanecen privadas y restringidas a operación.

## Automatización pendiente

La creación de la compra al confirmar despacho conserva su cola existente. La entrada no se dispara automáticamente todavía: falta una consulta HTTP real para recuperar O.C. creada, cantidades pendientes, descuento y documento de entrada, y reconciliar resultados ambiguos sin intervención. No se inventó ese endpoint ni se incorporó SQL a NestJS. El envío y la conciliación manuales permiten validar primero el contrato real.

Pruebas: mapeo, formatos, variantes, cantidades, preservación del descuento, endpoint QA y redacción de credenciales; integración PostgreSQL con Conecta simulado para permisos, captura, concurrencia, timeout y no reenvío.

## Resultado real del piloto

2026-11-13: O.C. corregida `001-OCN-35715`, entrada `001-CRN-42286`, aprobada (clase 409). Dos movimientos ligados a las líneas de la O.C., 12 + 24 UND en bodega 104, estado inventario 3 y naturaleza 1. Las cantidades recibidas en t421 coinciden con las pedidas. Bruto 90744, descuento 27224, IVA 12069 y neto 75589 COP; entrada y O.C. coinciden, sin doble descuento.

Registro PostgreSQL `00247570-9d53-4cfe-a52d-a7ea806fcf4f`, estado `confirmed`. Conecta devolvió HTTP 200 y código 0, seguido de conciliación independiente en el laboratorio QA y confirmación mediante API autenticada. La O.C. anterior `001-OCN-35714` quedó sin entrada por no aplicar el descuento.

Validación final: 63 pruebas unitarias de API y 4 de integración focalizadas compras/entradas aprobadas; compilación Angular aprobada. API local 3010 y portal 4210.
