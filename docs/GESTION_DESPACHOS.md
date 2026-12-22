# Gestión de despachos — piloto del 2026-11-09

## Alcance

Mientras el usuario prepara la consulta del histórico Conecta, se implementa un flujo independiente con pedidos ficticios: detalle del pedido aceptado, borrador de despacho, transportista/guía, relación de cantidades, fotografía privada y confirmación de despacho. No se consulta Siesa ni se escribe fulfillment en Shopify.

El seller gestiona únicamente pedidos asignados a su empresa. Operación consulta el detalle y las evidencias de todos los pedidos, sin editar o confirmar en nombre del seller en esta fase.

## Estados y reglas

1. **Pedido aceptado / por despachar:** el seller abre «Gestionar despacho» desde Mis pedidos.
2. **Borrador:** registra cantidades de cada línea, transportista, guía y observaciones. Puede guardar campos incompletos y cantidades de cero hasta lo pedido; esto no cambia el estado comercial del pedido.
3. **Foto:** tras guardar el borrador puede adjuntar una fotografía. No se sube una imagen si existen cambios de formulario aún sin guardar.
4. **Confirmación:** el seller declara explícitamente que despachó todas las referencias y cantidades. Pedido y registro pasan a despachado/confirmado en una sola transacción, con fecha del servidor y auditoría del usuario.
5. **Histórico:** el pedido sale de pendientes y aparece en el histórico del seller. Operación accede a guía, cantidades, foto y fecha desde la vista global.

Confirmar el despacho **no confirma la recepción por el comprador**. No se introduce un estado Entregado ni se dispara un movimiento de stock en Siesa/Shopify.

Reglas del piloto (decisión de evidencias confirmada por el usuario el 2026-11-09):

- Un despacho completo por pedido. Se permiten borradores parciales, pero no confirmaciones de entregas parciales, múltiples guías o división del pedido.
- Se permite confirmar sin transportista, guía o foto. El portal identifica los faltantes, advierte que la información incompleta puede generar consecuencias en la gestión y validación del despacho y solicita completarla actualizando el registro. La advertencia aparece en el detalle seller/operación y se repite antes de confirmar. No se inventan sanciones ni se aplican penalizaciones automáticas; su definición queda PENDIENTE.
- Después de confirmar, el seller asignado puede actualizar transportista, guía, observaciones y fotografía desde el mismo registro enlazado en su histórico. Las cantidades completas y la fecha de confirmación permanecen fijas; la actualización no vuelve a confirmar ni reabre el pedido. Operación conserva acceso de lectura.
- Predeterminado y configuración local: `SHIPMENT_REQUIRE_EVIDENCE=false` (también si se omite). Se conserva `true` como opción técnica para exigir evidencias; no corresponde a la decisión operativa vigente. Las cantidades completas se exigen en ambos modos.
- El flujo de despacho propio de EKA para pedidos in-house no se implementa todavía; operación puede consultar esos pedidos, pero las escrituras del módulo corresponden al seller asignado.

## Persistencia y consistencia

Migración `003_shipments.sql` en PostgreSQL del integrador:

- `order_shipments`: un registro por pedido, estado, versión, datos del envío, foto normalizada y su hash, usuario/fecha de actualización y confirmación.
- `shipment_lines`: relación con las líneas reales del pedido mediante FK compuesta; ninguna línea de otro pedido puede incorporarse.
- Auditoría en `dispatch_audit`: `shipment_draft_saved`, `shipment_evidence_updated`, `shipment_photo_saved` y `shipment_confirmed`; la confirmación registra qué evidencias estaban pendientes. No se copian observaciones ni datos de la guía al log.

Todas las mutaciones bloquean la fila del pedido y comprueban pertenencia/estado. Control de versión optimista: dos ediciones diferentes basadas en la misma versión no se sobrescriben; una recibe 409 y debe consultar el estado actual. Un guardado de contenido idéntico es un replay sin nueva auditoría; una carga idéntica de foto también se deduplica.

Dos confirmaciones simultáneas producen una única transición y un único evento; reintentar después de una respuesta perdida devuelve el registro confirmado. No hay reintentos ciegos en el portal.

## Tratamiento de fotografías

- Carga autenticada con CSRF, máximo una foto por registro, 5 MiB por solicitud y hasta 16 megapíxeles.
- Entradas JPG/PNG/WebP, verificadas por firma y decodificación; no se acepta SVG, contenido arbitrario renombrado ni imagen animada.
- Sharp genera JPEG con orientación aplicada, límite de 1600 × 1600 conservando proporción y sin ampliación; elimina metadatos EXIF/GPS. El hash de auditoría corresponde a esta representación normalizada, no al archivo original.
- El nombre enviado por el usuario no se usa para construir rutas ni se persiste.
- En este piloto la foto se guarda en `bytea` privado dentro de PostgreSQL. Se evita habilitar una carpeta estática pública. El binario se sirve solo tras validar la sesión y permisos sobre el pedido, con tipo fijo JPEG, no-store y nosniff.
- El seller puede adjuntar o sustituir su foto con versión vigente antes y después de confirmar, con auditoría del hash y usuario. No se conserva un archivo original ni todas las revisiones binarias. Política de retención, prueba legal, almacenamiento privado externo y escala de fotos están PENDIENTES antes de uso real.

La foto y los datos usados en pruebas son ficticios. No adjuntar documentos o etiquetas de clientes reales al piloto.

## API propia

Todas estas rutas son del integrador, no endpoints Conecta o Shopify. Requieren cookie de sesión; las escrituras también CSRF y origen permitido.

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/orders/:orderId/shipment` | Detalle, versión, líneas, requisitos y permisos de edición. |
| POST | `/api/orders/:orderId/shipment/draft` | Guardar datos y cantidades con versión esperada. |
| POST | `/api/orders/:orderId/shipment/photo` | Multipart con `version` y `photo`. |
| GET | `/api/orders/:orderId/shipment/photo` | Fotografía privada del pedido. |
| POST | `/api/orders/:orderId/shipment/confirm` | Confirmar con versión esperada. |

Un seller ajeno recibe 404 para evitar revelar el pedido o su fotografía. Operación puede leer pero sus escrituras reciben 403. Errores de validación son 400; fotos demasiado grandes 413; versión/estado no editable 409.

## Pantallas

- `/seller/orders/:orderId`: borrador mientras esté asignado y actualización de evidencias tras confirmar, con cantidades bloqueadas.
- `/operations/orders/:orderId`: lectura del detalle/evidencias para operación.
- Mis pedidos e Histórico enlazan el registro; la tabla global indica si hay borrador, evidencias y guía.

## Comprobación

Pruebas unitarias de cantidades, imágenes, validación HTTP y permisos con mocks. Integración contra `eka_integrator_test` para borradores idempotentes, versiones concurrentes, privacidad, fotos inválidas, requisitos configurables, confirmación exclusiva y actualización posterior de evidencias sin cambiar cantidades/fecha. Frontend verifica advertencias, actualización posterior y consulta de operación de solo lectura.

La prueba Playwright del portal incluye aceptación → borrador → foto ficticia → confirmación → recarga → histórico seller → consulta operación, con captura de escritorio y móvil. Resultados finales en `VALIDACION_DESPACHOS.md` al completar la comprobación.

Fuentes técnicas: [carga de archivos NestJS](https://docs.nestjs.com/techniques/file-upload), [límites de decodificación Sharp](https://sharp.pixelplumbing.com/api-constructor/).
