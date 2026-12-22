import { createHash } from "node:crypto";
export class CatalogError extends Error {}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function money(value: unknown): string {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "number" && !Number.isFinite(value))) throw new CatalogError("Precio ausente o inválido.");
  const match = /^(\d{1,10})(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw new CatalogError("Precio fuera de formato; no se redondea automáticamente.");
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > 2) throw new CatalogError("Precio con más de dos decimales; revisar la lista.");
  const cents = BigInt(match[1]) * 100n + BigInt(fraction.padEnd(2, "0") || "0");
  if (cents <= 0n || cents > 900000000000n) throw new CatalogError("El precio debe ser positivo y estar dentro del rango del piloto.");
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}
export interface CatalogVariant { sku: string; itemId: number; extension1Code: string; extension2Code: string; colorName?: string; unitCode: string; barcode: string; price: string; optionValues: { optionName: string; name: string }[]; }
export interface CatalogPlan {
  itemId: number; title: string; handle: string; sourceKey: string; unitCode: string; priceList: string;
  capturedAt: string; payloadHash: string; variants: CatalogVariant[]; input: Record<string, unknown>;
  schemaVersion?: number;
}
export function buildCatalogPlan(itemId: number, priceList: string, rows: unknown): CatalogPlan {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw new CatalogError("El ítem no devolvió variantes o excede el límite de lectura.");
  const text = (value: unknown, max: number, required = false) => {
    if ((value === null || value === undefined) && !required) return "";
    if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) throw new CatalogError("Datos de catálogo incompletos o fuera de formato.");
    return value.trim();
  };
  const normalized = rows.map(row => {
    if (!row || typeof row !== "object" || row.idItem !== itemId) throw new CatalogError("Respuesta fuera del ítem solicitado.");
    const extension2Code = text(row.ext2IdDetalle, 5);
    if (extension2Code && !/^[a-z0-9]{5}$/i.test(extension2Code)) throw new CatalogError("El código de color debe tener cinco caracteres alfanuméricos, conservando sus ceros iniciales.");
    const colorName = extension2Code ? text(row.ext2DescCorta, 100, true) : "";
    return { itemId, title: text(row.description, 255, true), extension1Code: text(row.idExt1, 60), extension2Code, colorName, unitCode: text(row.salesUnit, 20, true), barcode: text(row.codigoBarras, 100, true), price: money(row.precio) };
  });
  const unique = new Map<string, typeof normalized[number]>();
  for (const row of normalized) {
    const key = JSON.stringify([row.extension1Code, row.extension2Code]);
    const previous = unique.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) throw new CatalogError("Una variante tiene datos o precios contradictorios en ERP.");
    unique.set(key, row);
  }
  const values = [...unique.values()].sort((a, b) => JSON.stringify([a.extension1Code, a.extension2Code]).localeCompare(JSON.stringify([b.extension1Code, b.extension2Code])));
  if (values.length > 250) throw new CatalogError("El piloto admite hasta 250 variantes completas por ítem; no se recortan resultados.");
  if (new Set(values.map(row => row.title)).size !== 1 || new Set(values.map(row => row.unitCode)).size !== 1) throw new CatalogError("El ítem tiene varias descripciones o unidades; revisar su agrupación.");
  const barcodes = values.map(row => row.barcode).filter(Boolean);
  if (new Set(barcodes).size !== barcodes.length) throw new CatalogError("El código de barras está repetido entre variantes.");
  const colors = new Map<string, string>();
  for (const row of values) {
    if (colors.has(row.extension2Code) && colors.get(row.extension2Code) !== row.colorName) throw new CatalogError("Un mismo código de color tiene nombres contradictorios.");
    colors.set(row.extension2Code, row.colorName);
  }
  const axes = [1, 2].filter(axis => values.some(row => (axis === 1 ? row.extension1Code : row.extension2Code) !== ""));
  const optionName = (axis: number) => axis === 2 ? "Color" : "Extensión 1";
  const label = (row: typeof values[number], axis: number) => axis === 2 ? (row.extension2Code ? `${row.colorName} (${row.extension2Code})` : "Sin color") : (row.extension1Code || "Sin extensión");
  const variants: CatalogVariant[] = values.map(row => ({ ...row,
    sku: row.barcode,
    optionValues: axes.length ? axes.map(axis => ({ optionName: optionName(axis), name: label(row, axis) })) : [{ optionName: "Title", name: "Default Title" }],
  }));
  const sourceKey = `siesa:1:item:${itemId}`;
  const input = {
    title: values[0].title, handle: `eka-siesa-1-${itemId}`, status: "DRAFT", vendor: "EKA",
    productOptions: axes.length ? axes.map((axis, index) => ({ name: optionName(axis), position: index + 1, values: [...new Set(values.map(row => label(row, axis)))].map(name => ({ name })) })) : [{ name: "Title", position: 1, values: [{ name: "Default Title" }] }],
    variants: variants.map(row => ({ sku: row.sku, ...(row.barcode ? { barcode: row.barcode } : {}), price: row.price, optionValues: row.optionValues, inventoryPolicy: "DENY", inventoryItem: { tracked: true } })),
  };
  const payloadHash = hash({ input, unitCode: values[0].unitCode, priceList });
  return { schemaVersion: 2, itemId, title: values[0].title, handle: input.handle, sourceKey, unitCode: values[0].unitCode, priceList, capturedAt: new Date().toISOString(), payloadHash, variants,
    input: { ...input, metafields: [{ namespace: "eka_integrator", key: "source_key", type: "single_line_text_field", value: sourceKey }, { namespace: "eka_integrator", key: "payload_hash", type: "single_line_text_field", value: payloadHash }] } };
}
