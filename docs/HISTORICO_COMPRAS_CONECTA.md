# Histórico de compras de mayoristas mediante Conecta — 2026-11-09

**Herramienta de preparación autorizada:** `tools/siesa-query-lab` permite probar SELECT directamente en Siesa exclusivamente durante desarrollo, separada del integrador. Ya se verificaron conexión, metadatos de los objetos de la consulta y ejecución con cliente ficticio. Luego se registra la consulta preparada en Conecta y se valida su contrato HTTP/JSON real. Ver `LABORATORIO_SQL_SIESA.md`.

**Actualización posterior del mismo día:** el usuario aportó SQL real ya implementado en `eureka-erp-integration` y autorizó ejecutar/consumir ese servicio sin modificarlo. Endpoint HTTP local y consulta ficticia comprobados. Ver `CONSUMO_ERP_HISTORICO.md` para alcance, resultados y restricción de rama desde `AIIntegration`. Las carencias descritas abajo representan la investigación inicial; ahora hay tablas/joins reales de referencia, pero siguen pendientes suficiencia del histórico y registro de esta consulta en Conecta. No confundir la prueba HTTP del ERP con una conexión Conecta ya implementada.

## Decisión confirmada

El usuario confirma que Conecta permite consumir endpoints respaldados por consultas SQL sobre la base de Siesa. Prepararemos la consulta con el esquema real y se registrará/configurará en Conecta por el mecanismo disponible. El integrador consumirá HTTP; no tendrá conexión, credenciales ni driver de acceso directo a la base de Siesa.

Desde el punto de vista del mayorista son **compras a EKA**; desde Siesa son ventas de EKA a ese cliente. No confundir con solicitudes de compra o compras de EKA a sus proveedores.

## Evidencia disponible y límites

La colección `Conekta.postman_collection.json` contiene:

- GET `/connekta/siesa/estandar/consulta/v3`, consulta de pedidos, con `idCompania`, `descripcion`, `paginacion` y `parametros`.
- GET `/connekta/siesa/dinamico/consulta/v4.1`, una consulta de solicitudes de compras, con `idCompania`, `descripcion` y un parámetro de filtros deshabilitado.

Ninguna solicitud incluye el SQL registrado ni respuestas guardadas. La segunda consulta no demuestra que sirva para identificar compras del mayorista a EKA. No se conocen tablas, joins, significado de estados, parámetros seguros ni formato de respuesta para el histórico requerido.

No se ha escrito SQL ejecutable de Siesa, creado un endpoint externo ni realizado consultas reales. No se inventarán nombres de tablas o campos para suplir esa información. El motor/dialecto SQL también está PENDIENTE de confirmar.

## Secuencia funcional

1. Identificar los clientes/sucursales Siesa que corresponden a sellers habilitados.
2. Obtener mediante el endpoint Conecta las referencias que esos clientes han comprado a EKA conforme a los documentos y estados acordados.
3. Validar integridad, compañía, claves, extensiones y unidad; homologar a las referencias internas usadas por el pedido.
4. Completar y validar la carga del histórico antes de habilitarlo para selección de candidatos.
5. Para cada pedido, exigir coincidencia de **todas** sus referencias con el histórico del seller. Después aplicar la rotación de ofertas y el plazo de 20 minutos.
6. El seller verifica existencias y cantidades en su propio sistema antes de aceptar. La consulta del histórico no representa stock actual ni debe incrementar inventario publicado en Shopify.

## Datos necesarios para diseñar la consulta

| Dato de negocio | Qué necesitamos confirmar en el esquema real |
|---|---|
| Compañía | Campo y condición que aíslan las ventas de la empresa correcta. |
| Cliente mayorista | Identificador estable de tercero/cliente y relación entre cabecera y cliente. Preferir códigos técnicos; no necesitamos nombres, direcciones ni NIT reales. |
| Sucursal | Si la pertenencia del seller y el histórico se evalúan por sucursal o agrupando varias. |
| Documento | Tablas de cabecera/movimiento, clave completa, tipo, estado válido y relación entre ellas. |
| Referencia | Identificador/código de ítem, extensiones y unidad de medida; equivalencia con SKU Shopify. |
| Fecha | Fecha que representa la compra efectiva y, si existe, fecha/versión de modificación para actualizar el histórico. |
| Correcciones | Tratamiento de documentos anulados, devoluciones y notas. |

No se exige que estos datos se llamen así en la respuesta actual. Son información que debe poder resolverse mediante SQL y/o mapeo validado; no constituyen columnas reales de Siesa ni un esquema externo confirmado.

## Contrato interno propuesto, aún no mapeado a Conecta

La unidad de información es una relación: compañía + cliente/sucursal + ítem/extensiones/unidad comprado. Puede acompañarse de fecha de última compra y referencia documental de respaldo, si están disponibles y hacen falta para auditoría.

Se propone normalizar a nombres internos en inglés: `companyCode`, `customerCode`, `branchCode`, `itemCode`, `extension1`, `extension2`, `unitCode` y opcionalmente `lastPurchasedAt`. Son nombres del integrador, no nombres asumidos de columnas/respuesta Conecta. Claves vacías, extensiones opcionales y equivalencias se validarán con muestras.

La tabla demo actual `seller_purchase_references` solo guarda seller + referencia ficticia. Antes de cargar datos reales hacen falta el vínculo seller–cliente/sucursal Siesa y metadatos de origen, alcance, integridad y actualización. No se deben mezclar relaciones demo con un histórico real sin una transición explícita.

## Reglas SQL y de publicación propuestas

- SELECT de solo lectura, con joins basados en claves completas verificadas. No inferir que un pedido abierto equivale a una compra efectuada.
- Aplicar compañía y clientes habilitados mediante parámetros con la sintaxis realmente soportada por la consulta registrada. No concatenar filtros de clientes recibidos del navegador ni asumir que `parametros` tiene binding seguro.
- Devolver únicamente los datos necesarios; evitar PII y grandes volúmenes de detalle no utilizados.
- La deduplicación final depende de la clave comercial acordada; no reducir a código de ítem perdiendo variantes o unidad.
- Orden/paginación/corte temporal deben permitir demostrar que la carga está completa. No asumir que las rutas estándar y dinámica tienen el mismo mecanismo ni que Conecta ofrece cursores/deltas.
- Propuesta: carga inicial completa en staging y publicación atómica por alcance confirmado, con estado y fecha de éxito. Error o carga parcial no debe borrar el histórico anterior ni habilitar candidatos con información incompleta.
- La política de vigencia y actuación ante datos antiguos está PENDIENTE. No considerar apto automáticamente un seller cuyo histórico esté ausente o incompleto.
- No agregar un filtro de compras recientes ni un mínimo de cantidades históricas: no son reglas confirmadas por el usuario.

## Información que falta para escribir SQL ejecutable

1. SQL existente anonimizado de ventas/facturas por cliente o diccionario con tablas, columnas, claves y joins.
2. Documentos/estados que representan compras válidas; tratamiento de anulaciones/devoluciones y alcance por compañía/sucursal.
3. Ejemplo anonimizado de una consulta SQL registrada en Conecta, su configuración de parámetros y una respuesta HTTP de muestra, incluida paginación si aplica.

Con esa evidencia se preparará una consulta concreta de solo lectura para revisión, luego se validará en Conecta y se implementará el consumidor/mapeo con mocks. No se registrará ni ejecutará SQL supuesto para probar a ciegas.

## Criterios de aceptación siguientes

- Un cliente con compras válidas de A y B resulta candidato para A+B; uno con solo A no.
- Dos compañías/sucursales/referencias con claves distintas no se mezclan por coincidencias parciales.
- Se respeta el tratamiento acordado de documentos anulados/devueltos.
- Una consulta paginada incompleta o fallida no se publica como carga completa ni elimina datos vigentes.
- Se conserva trazabilidad de la carga utilizada para determinar la candidatura, sin almacenar PII innecesaria.

**Estado:** vía SQL a través de Conecta confirmada. SQL, mapeo, endpoint del histórico y sincronización real PENDIENTES de evidencia. El piloto conserva su histórico ficticio.
