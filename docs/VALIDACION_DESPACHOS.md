# Validación del piloto de despachos — 2026-11-09

## Resultado

- Compilaciones NestJS y Angular de producción correctas.
- **22 pruebas backend** aprobadas: incluyen cantidades, contenido/tamaño de imágenes y rutas con servicios simulados, además de autenticación y asignación previas.
- **29 pruebas de integración** aprobadas en la base local aislada: incluyen 8 casos de despacho, además de las regresiones de autenticación y asignación.
- **23 pruebas frontend** aprobadas: incluyen guardado de relación, preservación de cambios ante conflicto, advertencia de faltantes, actualización posterior con cantidades bloqueadas y detalle de operación sin edición. Total automatizado: **74**.
- Edge/Playwright: flujo actualizado a login → aceptar → guardar borrador → confirmar sin guía/foto con advertencia → recargar → histórico seller → actualizar datos y subir fotografía ficticia → consulta de evidencias por operación. Incluye escritorio y móvil de 390 px.

## Comprobaciones relevantes

- Un borrador incompleto no marca el pedido como despachado.
- Dos ediciones diferentes con igual versión no se sobrescriben; se informa conflicto y se conserva el formulario local.
- No se permiten cantidades mayores a lo pedido ni líneas de otro pedido. Cantidades parciales se guardan, pero no se confirman como despacho completo.
- Fotografías inválidas, renombradas o excesivas se rechazan. La imagen válida se normaliza a JPEG y se eliminan metadatos.
- Otro seller no puede leer detalle/foto ni editar. Operación consulta pero no edita o confirma por el seller.
- Repetir el mismo borrador o foto no duplica auditoría. Confirmaciones simultáneas producen una sola transición y un evento de confirmación.
- El despacho confirmado permite actualizar datos del envío y foto; cantidades y fecha de confirmación quedan fijas. Las pruebas verifican permisos, conflicto de versiones y un único evento de confirmación incluso tras completar evidencias. No se marca entrega final al comprador.
- Se probaron ambos modos de evidencia: exigida al confirmar y pendiente permitida por configuración.

## Ejecución

Desde `apps/api`: `npm test`, `npm run test:integration`.

Desde `apps/portal`: `npm test`, `npm run build`, `npm run test:e2e`.

Los tests SQL solo reinician tablas de `eka_integrator_test`, nunca el piloto o Siesa. La prueba de navegador crea pedidos ficticios y no borra su histórico. No registra credenciales ni cookies en consola.

Capturas locales en `apps/portal/artifacts/shipment-operation-desktop.png` y `shipment-seller-mobile.png`. La fotografía de prueba es un bloque de color generado específicamente para el test, no una evidencia real.

## Pendientes

El usuario confirmó que se permiten evidencias pendientes con advertencia y solicitud de actualización; no se definen sanciones automáticas. No se implementan despachos parciales, múltiples guías, corrección de cantidades confirmadas, entrega final, despachos propios de EKA ni escrituras en Shopify/Siesa. Retención y almacenamiento de fotos para uso real quedan pendientes. Ver `GESTION_DESPACHOS.md`.
