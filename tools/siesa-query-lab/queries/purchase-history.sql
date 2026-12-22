-- Histórico consolidado por seller: todos los ítems, sin TOP ni filtro itemId.
-- Parámetro ODBC único: customerNit. Alcance original conservado: seis meses, cia 1, CO 001.
-- Las clases 511/517 se muestran por separado; no se calcula compra neta sin validar su semántica.
SELECT
    LTRIM(RTRIM(T.f200_nit)) AS customerNit,
    I.f120_id AS itemId,
    LTRIM(RTRIM(EXT.f121_id_ext1_detalle)) AS idExt1,
    LTRIM(RTRIM(E1.f117_descripcion_corta)) AS extension1,
    LTRIM(RTRIM(EXT.f121_id_ext2_detalle)) AS idExt2,
    LTRIM(RTRIM(E2.f119_descripcion_corta)) AS extension2,
    SUM(CASE WHEN D.f350_id_clase_docto = 511 THEN V.v470_cant_1 ELSE 0 END) AS quantityClass511,
    SUM(CASE WHEN D.f350_id_clase_docto = 517 THEN V.v470_cant_1 ELSE 0 END) AS quantityClass517,
    MAX(CASE WHEN D.f350_id_clase_docto = 511 THEN R.f460_id_fecha ELSE NULL END) AS lastDateClass511
FROM dbo.v470_ventas V
INNER JOIN dbo.t460_cm_docto_remision_venta R ON R.f460_rowid_docto = V.v470_rowid_docto
INNER JOIN dbo.t350_co_docto_contable D ON D.f350_rowid = V.v470_rowid_docto
INNER JOIN dbo.t121_mc_items_extensiones EXT ON EXT.f121_rowid = V.v470_rowid_item_ext
INNER JOIN dbo.t120_mc_items I ON I.f120_rowid = EXT.f121_rowid_item
INNER JOIN dbo.t200_mm_terceros T ON T.f200_rowid = R.f460_rowid_tercero_fact
LEFT JOIN dbo.t117_mc_extensiones1_detalle E1
    ON E1.f117_id_cia = EXT.f121_id_cia AND E1.f117_id_extension1 = EXT.f121_id_extension1
    AND E1.f117_id = EXT.f121_id_ext1_detalle
LEFT JOIN dbo.t119_mc_extensiones2_detalle E2
    ON E2.f119_id_cia = EXT.f121_id_cia AND E2.f119_id_extension2 = EXT.f121_id_extension2
    AND E2.f119_id = EXT.f121_id_ext2_detalle
WHERE D.f350_id_cia = 1 AND D.f350_id_co = '001'
    AND LTRIM(RTRIM(T.f200_nit)) = LTRIM(RTRIM(?))
    AND R.f460_id_fecha >= DATEADD(MONTH, -6, CAST(GETDATE() AS date))
    AND R.f460_id_fecha < DATEADD(DAY, 1, CAST(GETDATE() AS date))
    AND V.v470_ind_estado_cm IN (4, 5) AND D.f350_id_clase_docto IN (511, 517)
GROUP BY T.f200_nit, I.f120_id, EXT.f121_id_ext1_detalle, E1.f117_descripcion_corta,
    EXT.f121_id_ext2_detalle, E2.f119_descripcion_corta
HAVING SUM(CASE WHEN D.f350_id_clase_docto = 511 THEN V.v470_cant_1 ELSE 0 END) > 0
ORDER BY I.f120_id, EXT.f121_id_ext1_detalle, EXT.f121_id_ext2_detalle;
