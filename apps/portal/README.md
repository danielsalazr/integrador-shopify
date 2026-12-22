# Portal EKA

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
