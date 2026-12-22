-- Control independiente de los joins de descripciones: un resumen por seller.
-- Parámetro único: customerNit. Mismo alcance y HAVING que purchase-history.
WITH purchased AS (
    SELECT
        I.f120_id AS itemId,
        LTRIM(RTRIM(EXT.f121_id_ext1_detalle)) AS idExt1,
        LTRIM(RTRIM(EXT.f121_id_ext2_detalle)) AS idExt2,
        SUM(CASE WHEN D.f350_id_clase_docto = 511 THEN V.v470_cant_1 ELSE 0 END) AS quantityClass511,
        SUM(CASE WHEN D.f350_id_clase_docto = 517 THEN V.v470_cant_1 ELSE 0 END) AS quantityClass517,
        MAX(CASE WHEN D.f350_id_clase_docto = 511 THEN R.f460_id_fecha ELSE NULL END) AS lastDateClass511
    FROM dbo.v470_ventas V
    INNER JOIN dbo.t460_cm_docto_remision_venta R ON R.f460_rowid_docto = V.v470_rowid_docto
    INNER JOIN dbo.t350_co_docto_contable D ON D.f350_rowid = V.v470_rowid_docto
    INNER JOIN dbo.t121_mc_items_extensiones EXT ON EXT.f121_rowid = V.v470_rowid_item_ext
    INNER JOIN dbo.t120_mc_items I ON I.f120_rowid = EXT.f121_rowid_item
    INNER JOIN dbo.t200_mm_terceros T ON T.f200_rowid = R.f460_rowid_tercero_fact
    WHERE D.f350_id_cia = 1 AND D.f350_id_co = '001'
        AND LTRIM(RTRIM(T.f200_nit)) = LTRIM(RTRIM(?))
        AND R.f460_id_fecha >= DATEADD(MONTH, -6, CAST(GETDATE() AS date))
        AND R.f460_id_fecha < DATEADD(DAY, 1, CAST(GETDATE() AS date))
        AND V.v470_ind_estado_cm IN (4, 5) AND D.f350_id_clase_docto IN (511, 517)
    GROUP BY I.f120_id, LTRIM(RTRIM(EXT.f121_id_ext1_detalle)), LTRIM(RTRIM(EXT.f121_id_ext2_detalle))
    HAVING SUM(CASE WHEN D.f350_id_clase_docto = 511 THEN V.v470_cant_1 ELSE 0 END) > 0
)
SELECT COUNT(*) AS variantCount, COUNT(DISTINCT itemId) AS itemCount,
    COALESCE(SUM(quantityClass511), 0) AS quantityClass511,
    COALESCE(SUM(quantityClass517), 0) AS quantityClass517,
    MAX(lastDateClass511) AS lastDateClass511
FROM purchased;
