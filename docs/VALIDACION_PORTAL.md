# Validación de la primera fase Angular — 2026-11-05

Informe histórico. El portal ahora usa autenticación propia; ver `VALIDACION_AUTENTICACION.md` y `AUTENTICACION_LOCAL.md` para el estado del 2026-11-08.

## Resultado

- `npm run build`: correcto, compilación de producción sin advertencias; bundle inicial de aproximadamente 251 kB antes de compresión.
- `npm test`: correcto, 3 archivos y 9 pruebas; ejecución finalizada con código 0.
- Revisión visual en Microsoft Edge mediante Playwright: escritorio 1440 px y móvil 390 px. Alerta circular, tarjetas, navegación y contadores visibles sin desbordamiento horizontal apreciable en las capturas.
- Capturas locales en `apps/portal/artifacts/portal-desktop.png` y `apps/portal/artifacts/portal-mobile.png`.

## Casos comprobados

- Vigencia antes del vencimiento y rechazo en el instante exacto del límite individual.
- Límite global aunque quede tiempo individual; reloj negativo mostrado como cero.
- Rechazo de ofertas de otro seller, desconocidas o ya aceptadas.
- Aceptación individual sin modificar otra oferta y rechazo de aceptación duplicada.
- Actualización del contador al vencer las ofertas.
- Navegación desde oportunidades a pedidos asignados y vista global usando el mismo proveedor local. Confirmar disponibilidad es un paso previo a la aceptación.

## Entorno y límites

Node 22.17.0, npm 11.6.2 ejecutado mediante npx para la instalación, Angular 21 LTS y TypeScript 5.9. Las versiones resueltas están en `apps/portal/package-lock.json`. npm 10.9.2 falló al resolver dependencias con `Cannot read properties of null (reading 'edgesOut')`; npm 11.6.2 completó la instalación sin modificar npm global.

Los comandos `npm start` y `npm test` contienen las opciones necesarias en los scripts para evitar problemas de reenvío de argumentos desde PowerShell. El servidor de desarrollo escucha en loopback.

Las pruebas usan proveedor local y datos ficticios. No demuestran concurrencia real, autorización, persistencia, reasignación automática, alertas fuera de la página ni contratos Shopify/Conecta. El estado se reinicia al recargar. No se hicieron solicitudes a Shopify/Siesa ni escrituras de producción.
