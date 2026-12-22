-- Catálogo elegible por estado comercial, independiente de ventas y pedidos.
-- Compañía confirmada: 1. Parámetro ODBC: itemId.
-- El maestro 3 define ESTADO 1 / MAKE TO STOCK; 1051 es otro atributo.
-- No se aplica filtro de activo aquí: se expone para revisión separada.
WITH itemStates AS (
    SELECT
        M.f753_rowid_movto_entidad AS entityId,
        MIN(LTRIM(RTRIM(S.f741_id))) AS statusCode,
        MIN(LTRIM(RTRIM(S.f741_descripcion))) AS statusDescription,
        COUNT(DISTINCT LTRIM(RTRIM(S.f741_id))) AS statusCount
    FROM dbo.t753_mm_movto_entidad_columna M
    INNER JOIN dbo.t741_mm_maestro_detalle S
        ON S.f741_rowid = M.f753_rowid_maestro_detalle
    WHERE S.f741_rowid_maestro = 3
    GROUP BY M.f753_rowid_movto_entidad
)
SELECT
    V.v121_rowid_item_ext AS itemExtensionId,
    V.v121_id_item AS itemId,
    LTRIM(RTRIM(V.v121_descripcion)) AS description,
    LTRIM(RTRIM(V.v121_id_ext1_detalle)) AS extension1Code,
    LTRIM(RTRIM(V.v121_ext1_det_desc_corta)) AS extension1,
    LTRIM(RTRIM(V.v121_id_ext2_detalle)) AS extension2Code,
    LTRIM(RTRIM(V.v121_ext2_det_desc_corta)) AS colorName,
    LTRIM(RTRIM(V.v121_id_barras_principal)) AS barcode,
    V.v121_estado_item_ext AS activeFlag,
    S.statusCode AS itemStatusCode,
    S.statusDescription AS itemStatusDescription
FROM dbo.v121 V
INNER JOIN itemStates S
    ON S.entityId = V.v121_rowid_entidad_item_ext
WHERE V.v121_id_cia = 1
    AND V.v121_id_item = ?
    AND S.statusCount = 1
    AND S.statusCode = 'ESTADO 1'
ORDER BY V.v121_id_ext1_detalle, V.v121_id_ext2_detalle;
