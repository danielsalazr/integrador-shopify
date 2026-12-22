# Índice de documentación — 2026-12-22

Punto de entrada para continuar: [TRASPASO_PROYECTO.md](TRASPASO_PROYECTO.md). No es necesario recuperar este chat para conocer decisiones, instalación, datos que deben trasladarse y pendientes.

## Lectura inicial

| Documento | Contenido |
|---|---|
| [README](../README.md) | Arranque y enlaces principales |
| [AGENTS](../AGENTS.md) | Restricciones para desarrollo y agentes |
| [Traspaso](TRASPASO_PROYECTO.md) | Estado al corte, migración a otro usuario/equipo y continuidad |
| [Contexto](CONTEXTO_PROYECTO.md) | Alcance y decisiones acumuladas |
| [Arquitectura](ARQUITECTURA.md) | Componentes y fronteras entre integrador/ERP |
| [Decisiones y pendientes](DECISIONES_Y_PENDIENTES.md) | Decisiones y trabajo por cerrar |
| [Backend](DECISION_BACKEND.md) / [Frontend](DECISION_FRONTEND.md) | Antecedentes de stack y reglas |
| [ORM](ORM_TYPEORM.md) | TypeORM en sellers; pg y SQL versionado en transición |
| [API](../apps/api/README.md) / [Portal](../apps/portal/README.md) | Ejecución y pruebas de cada aplicación |

## Producto y operación

| Tema | Documentos |
|---|---|
| Sellers y asignación | [Flujo](FLUJO_SELLERS.md), [registro](REGISTRO_SELLERS.md), [simulación](SIMULACION_CANDIDATURAS.md), [ofertas Shopify](OFERTAS_PEDIDOS_SHOPIFY.md) |
| Acceso y sesiones | [Autenticación local](AUTENTICACION_LOCAL.md), [revisión Eureka Security](REVISION_EUREKA_SECURITY.md) |
| Recepción y respaldo | [Recepción automática](RECEPCION_AUTOMATICA_PEDIDOS.md), [pedidos e histórico](PEDIDOS_SHOPIFY_Y_HISTORICO_SELLERS.md) |
| Evidencias y despacho | [Gestión de despachos](GESTION_DESPACHOS.md) |
| Gestión propia | [Gestión directa EKA](GESTION_DIRECTA_EKA.md) |
| Catálogo | [Carga Shopify](CARGA_CATALOGO_SHOPIFY.md), [identidad y colores](IDENTIDAD_VARIANTES_Y_COLORES.md), [MTS](CATALOGO_MAKE_TO_STOCK.md), [revisión 38321](REVISION_ITEM_38321.md) |
| Precios e inventario | [Precios regionales](PRECIOS_REGIONALES.md), [inventario por grupo](INVENTARIO_POR_GRUPO_BODEGAS.md) |

## Siesa y recursos de investigación

| Tema | Documentos |
|---|---|
| HTTP ERP existente | [Consumo histórico ERP](CONSUMO_ERP_HISTORICO.md) |
| Histórico completo | [Histórico por Conecta](HISTORICO_COMPRAS_CONECTA.md), [validación seller](VALIDACION_HISTORICO_SELLER.md) |
| Laboratorio SQL aislado | [Política y uso](LABORATORIO_SQL_SIESA.md), [README herramienta](../tools/siesa-query-lab/README.md) |
| Pedido de venta | [Pedidos Siesa QA](PEDIDOS_SIESA_QA.md), [anexo conector 255990](ANEXO_PEDIDOS_255990.md), [validación pedidos](VALIDACION_PEDIDOS_CONECTA.md) |
| Compra y entrada | [Compras a sellers](COMPRAS_A_SELLERS.md), [entradas desde O.C.](ENTRADAS_DESDE_OC.md) |
| Compromiso, remisión, factura | [Salida y facturación](SALIDA_Y_FACTURACION_SELLERS.md) |

## Evidencias de etapas

[Interfaces](VALIDACION_INTERFACES.md), [backend](VALIDACION_BACKEND.md), [portal](VALIDACION_PORTAL.md), [autenticación](VALIDACION_AUTENTICACION.md), [despachos](VALIDACION_DESPACHOS.md).

Las validaciones históricas describen el código, configuración y resultados de su fecha. Un “pendiente” antiguo puede haberse resuelto después: comprobar el estado consolidado del traspaso y la sección más reciente del documento específico. No se han vuelto a ejecutar todos los pilotos QA ni todas las suites durante esta actualización documental.
