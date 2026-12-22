# Portal EKA

## Estado vigente para traspaso — 2026-12-22

Ver [guía de traspaso](../../docs/TRASPASO_PROYECTO.md). El portal incluye operación real del piloto Shopify/QA a través de NestJS; las referencias a “sin conexión” o “solo ficticios” en los antecedentes no describen todos los módulos actuales. El navegador nunca recibe credenciales de Shopify/Siesa.

Rutas añadidas al conjunto inicial: `/operations/shopify-orders` (recepción automática, pendientes y evaluación), `/operations/eka-orders` (gestión EKA), `/operations/purchases` (compras/entradas), `/operations/sellers` y `/operations/simulation`, además de catálogo e inventario. La lista completa está en `src/app/app.routes.ts`.

Recepción e inventario programados funcionan en API aunque no haya una pestaña abierta. La alerta seller y los monitores del portal se actualizan por consultas periódicas. El grupo de inventario vigente es ECM y la actualización propia no representa inventario del seller.

El traspaso debe conservar la BD y proporcionar cuentas por canal privado. `auth:bootstrap` crea usuarios locales ficticios; no recrea automáticamente cuentas reales como Bombay ni recupera contraseñas anteriores. El backend debe reiniciarse después de cambiar configuración o compilar cambios; Angular recarga cambios del portal durante desarrollo.

Operación → Inventario (`/operations/inventory`) permite configurar grupo de bodegas, destino Shopify, captura, publicación UND y sincronización periódica. Muestra los bloqueos MT pendientes de conversión a rollos. Ver [INVENTARIO_POR_GRUPO_BODEGAS.md](../../docs/INVENTARIO_POR_GRUPO_BODEGAS.md).

Operación → Catálogo Shopify permite carga unitaria o masiva (hasta 20 ítems), vista previa, selección, confirmación de borradores y resultados por ítem. Validado contra tienda de desarrollo real; instrucciones en [CARGA_CATALOGO_SHOPIFY.md](../../docs/CARGA_CATALOGO_SHOPIFY.md).

Frontend Angular 21 LTS, TypeScript estricto y componentes standalone. Requiere la API local iniciada en el puerto 3010 y PostgreSQL/Redis; preparar primero [el backend](../api/README.md). Ejecutar desde esta carpeta:

```powershell
npx --yes npm@11.6.2 ci
npm start
```

Abrir `http://127.0.0.1:4210`. Para comprobar cambios:

```powershell
npm run build
npm test
npm run test:e2e
```

## Rutas

- `/login`: acceso propio y redirección por rol, sin registro público.
- `/seller/opportunities`: ofertas ficticias servidas por la API, alerta y aceptación persistente.
- `/seller/orders`: pedidos aceptados por el seller de demostración.
- `/seller/orders/:orderId`: borrador, guía, foto y confirmación de despacho propio.
- `/seller/history`: despachos ficticios; no equivalen a entregas confirmadas.
- `/operations/orders`: vista global de demostración.
- `/operations/orders/:orderId`: consulta del detalle/evidencias sin edición por operación.

Los datos provienen de nuestra API mediante proxy `/api` y se guardan en PostgreSQL; recargar no reinicia plazos ni asignaciones. El servidor valida la aceptación y decide los vencimientos. El reloj del portal se ajusta con la hora de servidor y solo informa. Se consulta cada 10 segundos; SSE/Web Push siguen pendientes.

El proveedor local anterior se conserva únicamente como fixture. Si la API falla se muestra un error, sin reemplazar pedidos por datos locales. Login propio con sesiones HttpOnly y permisos en servidor; no se utiliza `X-Demo-Actor`. Las cuentas se consultan en `apps/api/.local-accounts.json`. Las fotografías de despacho se sirven con autenticación; no hay conexión con Shopify/Siesa.

La prueba `test:e2e` requiere servicios y cuentas preparados. Inicia sesión como operación y seller en navegadores separados, crea pedidos ficticios respetando rotación, acepta/despacha uno con foto ficticia y deja otro ofrecido. Comprueba recarga, histórico, consulta de evidencias, permisos y logout; no borra pedidos. Usa Sharp desde las dependencias del backend para generar la imagen de prueba. En Windows utiliza Edge instalado; en otros sistemas preparar Chromium con `npx playwright install chromium`. Capturas en `artifacts/`; no imprime contraseñas ni cookies.

No incluir tokens ni credenciales en archivos del portal. Los modelos de `core/orders` son internos y no definen endpoints de proveedores externos. La selección de vistas no constituye autorización de acceso.

Consultar el [README del proyecto](../../README.md) y la [decisión de frontend](../../docs/DECISION_FRONTEND.md).
