# Registro de sellers y cliente Siesa — 2026-11-09

> Estado de traspaso revisado el 2026-12-22. Desde 2026-12-22 SellerService usa entidades/repositorios/transacciones TypeORM para sellers y auditoria, manteniendo comportamiento y privacidad. La creacion de tablas sigue por migraciones SQL. Ver ORM_TYPEORM.md.
> Guia principal: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). Indice: [INDICE_DOCUMENTACION.md](INDICE_DOCUMENTACION.md).

## Decisión confirmada

El cliente consultado por el histórico es el seller mayorista. Su NIT debe almacenarse en PostgreSQL del integrador al crear el seller o asociarse a un seller existente. El `itemId` corresponde al ítem Siesa de la referencia comprada en el pedido. No se configura un NIT único para todos los sellers ni se solicita al seller que lo envíe en cada consulta.

El NIT se **registra** como identidad del cliente ya existente en Siesa; no se crea un NIT tributario ni un cliente nuevo en el ERP. Las credenciales de acceso de los usuarios son una entidad separada del seller/empresa.

## Piloto implementado

- Migración `004_seller_customer_identity.sql`: `sellers.siesa_customer_nit`, unicidad y auditoría `seller_audit` sin copiar el NIT. Los sellers demo existentes conservan NULL hasta asociarlos explícitamente. No se inventan NIT para las semillas.
- Operación → Sellers (`/operations/sellers`): alta con nombre y NIT obligatorios, lista de identidades enmascaradas, asociación a existentes y consulta de compras por ítem.
- El alta es idempotente con `registrationId`; reintentar la misma solicitud no duplica empresa ni auditoría. Misma clave con otros datos o NIT ya registrado devuelve 409.
- Solo operación tiene acceso; sesión, CSRF y origen del piloto en todas las escrituras. NIT completo únicamente en el formulario de captura y en la petición privada al servidor; no se devuelve en listados ni resultados, no se registra en consola/auditoría, ni se copia al historial de pedidos. `Cache-Control: no-store`.
- Se almacena el texto sin espacios externos, tal como debe consultar Siesa. No se elimina puntuación ni dígito de verificación automáticamente, porque el endpoint compara literalmente con `f200_nit`. La validación comprueba formato técnico, no validez tributaria ni existencia en ERP. Definición de formato/DV y validación de pertenencia comercial PENDIENTES.
- Un seller tiene una identidad para la compañía 1 del endpoint actual. NIT único exacto en este piloto: agrupación por sucursales, compañías adicionales y equivalencias de formato quedan PENDIENTES. La asociación inicial admite replay; cambiar una identidad ya guardada requiere un flujo de revisión todavía no implementado para evitar mezclar históricos.
- Crear el seller no crea una cuenta ni añade compras ficticias. No se activa candidatura por el solo hecho de registrar NIT.

## API

| Método | Ruta | Datos |
|---|---|---|
| GET | `/api/operations/sellers` | Lista con NIT enmascarado y estado de asociación. |
| POST | `/api/operations/sellers` | `registrationId` UUID, `name`, `customerNit`. |
| POST | `/api/operations/sellers/:sellerId/customer` | `customerNit` para asociación inicial. |
| POST | `/api/operations/sellers/:sellerId/history-check` | Solo `itemId`; backend obtiene el NIT del seller guardado. |

El endpoint de comprobación retorna variantes sin NIT y cobertura parcial. Su fallo no cambia candidaturas. No hay conexión SQL Server desde NestJS ni cambios en `erp-integration`.

## Flujo de selección previsto

1. Pedido Shopify → equivalencias de cada SKU a ítem/extensiones/unidad Siesa.
2. Seller habilitado → NIT almacenado en su registro.
3. Consulta HTTP con ese NIT y cada ítem distinto.
4. Validación de todas las referencias del pedido, incluidas extensiones y unidad acordadas, contra un histórico suficiente.
5. Rotación y oferta exclusiva de 20 minutos entre candidatos válidos.

Los pasos de registro y consulta manual están implementados. El mapeo automático SKU/variante y publicación de resultados en el motor de candidaturas están PENDIENTES. El `itemId` del diagnóstico se introduce manualmente hasta disponer de esas equivalencias. El endpoint ERP actual limita a seis meses y 20 variantes; una ausencia no equivale a que el seller nunca compró la referencia. Ver `CONSUMO_ERP_HISTORICO.md`.

## Validación

Pruebas con datos ficticios: creación con NIT obligatorio, validación HTTP, permisos, CSRF, registros concurrentes, NIT duplicado, auditoría sin identidad, asociación idempotente, listado enmascarado y consulta usando exclusivamente el NIT persistido. Frontend: alta, limpieza del NIT, asociación pendiente y consulta por seller/ítem con advertencia de cobertura parcial. Integración ERP simulada en las pruebas; el navegador puede comprobar lectura local real con un NIT ficticio.

Resultado: **26 pruebas backend + 34 de integración + 26 frontend = 86 aprobadas**. Compilaciones NestJS/Angular correctas y migración aplicada al piloto. Navegador Edge/Playwright: alta ficticia → limpieza del formulario → NIT enmascarado → consulta por `itemId` usando NIT persistido → HTTP 200/lista vacía desde ERP local → recarga y móvil 390 px sin desbordamiento. No se modificó `erp-integration` ni se crearon compras/candidaturas para el seller de prueba. Capturas locales ignoradas: `apps/portal/artifacts/sellers-desktop.png` y `sellers-mobile.png`.

Comandos: `npm test` y `npm run test:integration` desde `apps/api`; `npm test`, `npm run build` y `npm run test:e2e:sellers` desde `apps/portal`. La comprobación de navegador necesita ERP en loopback 9001 y crea un seller ficticio nuevo; no elimina registros del piloto.
