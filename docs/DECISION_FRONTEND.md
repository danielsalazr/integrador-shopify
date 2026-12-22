# Decisión de frontend — Angular

## Decisión confirmada — 2026-11-05

El usuario elige Angular porque el equipo lo maneja. El portal de sellers y la vista global de operación se construyen en Angular con TypeScript. La app regional Shopify en React Router sigue siendo un frente distinto; no se reemplaza ni fusiona.

Angular permite implementar las rutas, formularios, alertas, contadores y vistas requeridas. Los límites de entrega de notificaciones, permisos de navegador y concurrencia de asignación no se resuelven eligiendo un framework frontend: necesitan diseño de backend y validación de dispositivos.

## Primera implementación

- Workspace independiente en `apps/portal`, con componentes standalone, rutas y configuración estricta.
- Angular 21 LTS: compatible con Node 22.17.0 disponible. Angular 22 requiere una versión más reciente de Node; no se modifica la instalación global. Las versiones efectivas quedan fijadas por `package-lock.json`.
- Vistas de oportunidades, pedidos asignados, histórico y operación global.
- Alerta circular roja con pulsación suave y preferencia de movimiento reducido.
- Datos ficticios servidos por nuestra API NestJS, con aceptación persistida en PostgreSQL. No se envían solicitudes a Shopify/Conecta.
- Modelos internos y proveedor HTTP separados de los componentes. El proveedor demo anterior se conserva como fixture de pruebas; el portal no lo utiliza como respaldo. No se exponen credenciales al navegador.

## Límites de esta fase

El portal ya utiliza login propio, cookie HttpOnly y restauración de sesión. Menús y rutas se restringen por rol; NestJS valida permisos y seller en cada petición. Las cuentas del piloto son ficticias. La aceptación se valida en servidor y persiste tras recargar, con garantías transaccionales. El reloj frontend solo informa.

La carga privada de fotografías y el registro de despachos están implementados en el piloto desde el 2026-11-09; ver `GESTION_DESPACHOS.md`. SSE, Web Push y liquidación de comisiones siguen pendientes. La rotación se aplica en el piloto y las reglas operativas pendientes se mantienen identificadas.

## Fases siguientes propuestas

1. Revisar navegación y flujo del portal con datos ficticios; aceptar si las oportunidades tienen plazos individuales y aceptar una no modifica las otras.
2. Base backend y login por roles ya implementados; continuar con administración de cuentas y validar interfaces Conecta pendientes y reglas operativas.
3. Ofertas exclusivas, vencimientos durables, auditoría y rotación ya implementados en piloto; validar su operación antes de conectar sistemas reales.
4. Completar alertas y validar dispositivos de sellers; el registro de evidencias ya cuenta con piloto y pruebas de restricciones de acceso.

Fuentes consultadas: [compatibilidad de versiones](https://angular.dev/reference/versions), [Angular CLI](https://angular.dev/cli/new). La elección de Angular está confirmada; el alcance restante conserva sus pendientes.
