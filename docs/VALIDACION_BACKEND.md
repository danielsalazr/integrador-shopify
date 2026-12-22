# Validación de la primera base persistente — 2026-11-05

Informe histórico de la primera fase. La autenticación y sus resultados actualizados se documentan en `VALIDACION_AUTENTICACION.md` (2026-11-08).

## Resultado

- API NestJS: compilación TypeScript estricta correcta.
- Backend sin infraestructura: **11 pruebas aprobadas**, lógica pura y API HTTP con servicio simulado.
- PostgreSQL/Redis locales: **10 pruebas de integración aprobadas** en la base `eka_integrator_test` y una cola temporal aislada.
- Angular: compilación de producción correcta, bundle inicial aproximado de 275 kB sin compresión; **13 pruebas aprobadas**.
- Flujo completo con Edge/Playwright: creación de pedido ficticio respetando rotación, aceptación por API, navegación a Mis pedidos, persistencia tras recargar y estado Por despachar en la vista global. Móvil 390 px sin desbordamiento y sin excepciones JavaScript.

## Garantías comprobadas

- Seller candidato solo si tiene histórico de todas las referencias; excluye inactivos y ya intentados para el mismo pedido.
- Ingreso repetido crea una sola orden/oferta y rechaza reutilización de la referencia externa con contenido distinto.
- Pedidos concurrentes se reparten entre los sellers aptos según rotación; el único apto puede recibir otros pedidos.
- Dos aceptaciones simultáneas producen una sola asignación y un solo evento de aceptación; la repetición devuelve el resultado previo.
- Ofertas ajenas no son aceptables ni aparecen en la consulta de otro seller.
- Oferta vencida y tarea de vencimiento concurrentes no asignan al seller anterior ni generan dos ofertas activas.
- Tareas repetidas son idempotentes; el vencimiento global produce atención propia una sola vez y bloquea aceptación.
- Reconstrucción de una tarea ausente de Redis a partir de PostgreSQL, con procesamiento real por BullMQ.
- Error de API visible en el portal, sin fallback silencioso a datos locales; resultado de aceptación ambiguo provoca consulta del estado, sin repetir automáticamente la escritura.

## Reproducción

Preparación en `apps/api/README.md`. Con dependencias locales en ejecución:

```powershell
cd apps/api
npm test
npm run test:integration
```

En `apps/portal`:

```powershell
npm run build
npm test
npm run test:e2e
```

El último comando requiere API y portal iniciados, crea pedidos ficticios y acepta uno, sin limpiar su historial. Las pruebas SQL reinician exclusivamente tablas de la base local `eka_integrator_test`, nunca la base ni la cola del piloto.

Capturas locales: `apps/portal/artifacts/persistent-operation-desktop.png` y `apps/portal/artifacts/persistent-seller-mobile.png`.

## Límites prácticos

No se validaron todavía interfaces externas de Shopify/Conecta, homologaciones reales ni datos personales. No hay autenticación de producción, evidencias, impuestos/comisiones, cancelaciones ni carga real de alta concurrencia. Las identidades manipulables del piloto solo sirven para desarrollo local. El lock global, lotes de 250 tareas y lecturas sin paginación requieren revisión al medir volumen.

Los trabajos delayed no garantizan puntualidad exacta. Las pruebas comprueban consistencia y recuperación; los tiempos de 20 minutos y 2 horas se verifican con fechas de prueba en la base aislada, sin esperar dos horas ni alterar el reloj del sistema. No se realizaron escrituras Shopify/Siesa ni operaciones en producción.
