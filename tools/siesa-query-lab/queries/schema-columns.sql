-- Solo metadatos de los objetos ya referenciados por la consulta aportada.
SELECT o.name AS objectName, c.name AS columnName, t.name AS dataType,
       c.max_length AS maxLength, c.is_nullable AS isNullable
FROM sys.objects AS o
INNER JOIN sys.schemas AS s ON s.schema_id = o.schema_id
INNER JOIN sys.columns AS c ON c.object_id = o.object_id
INNER JOIN sys.types AS t ON t.user_type_id = c.user_type_id
WHERE s.name = 'dbo'
  AND o.name IN ('v470_ventas', 't460_cm_docto_remision_venta',
    't350_co_docto_contable', 't121_mc_items_extensiones', 't120_mc_items',
    't200_mm_terceros', 't117_mc_extensiones1_detalle', 't119_mc_extensiones2_detalle')
ORDER BY o.name, c.column_id;
