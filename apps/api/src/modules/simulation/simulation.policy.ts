import { BadRequestException } from "@nestjs/common";
export interface VariantKey { itemId: number; extension1Code: string; extension2Code: string; }
export interface ReferenceMapping extends VariantKey { id: string; sku: string; unitCode: string | null; }
export const variantKey = (value: VariantKey) => JSON.stringify([value.itemId, value.extension1Code, value.extension2Code]);

export function parseHistory(buffer: Buffer, expectedNit: string) {
  const fail = (): never => { throw new BadRequestException("El archivo no es un histórico completo y válido del seller seleccionado. Regenera el JSON con el laboratorio actualizado."); };
  let data: any;
  try { data = JSON.parse(buffer.toString("utf8")); } catch { return fail(); }
  const source = data?.source;
  if (!data || data.truncated !== false || !Array.isArray(data.rows) || data.rows.length > 50000 ||
    !source || source.query !== "purchase-history" || source.company !== "1" || source.operationCenter !== "001" || source.months !== 6 ||
    typeof source.queryHash !== "string" || !/^[a-f0-9]{64}$/.test(source.queryHash) ||
    typeof source.capturedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|\+00:00)$/.test(source.capturedAt) ||
    !Number.isFinite(Date.parse(source.capturedAt)) || Date.parse(source.capturedAt) > Date.now() + 60000) return fail();
  const refs: VariantKey[] = [], seen = new Set<string>();
  for (const row of data.rows) {
    if (!row || typeof row.customerNit !== "string" || row.customerNit.trim() !== expectedNit ||
      !Number.isInteger(row.itemId) || row.itemId < 1 || row.itemId > 2147483647 ||
      ![row.idExt1, row.idExt2].every(value => value === null || (typeof value === "string" && value.trim().length <= 60 && !/\s/.test(value.trim()))) ||
      !["string", "number"].includes(typeof row.quantityClass511) || !Number.isFinite(Number(row.quantityClass511)) || Number(row.quantityClass511) <= 0 ||
      !["string", "number"].includes(typeof row.quantityClass517) || !Number.isFinite(Number(row.quantityClass517)) ||
      typeof row.lastDateClass511 !== "string" || !Number.isFinite(Date.parse(row.lastDateClass511))) return fail();
    const ref = { itemId: row.itemId, extension1Code: (row.idExt1 ?? "").trim(), extension2Code: (row.idExt2 ?? "").trim() };
    const key = variantKey(ref);
    if (seen.has(key)) return fail();
    seen.add(key); refs.push(ref);
  }
  return { refs, capturedAt: new Date(source.capturedAt), queryHash: source.queryHash as string };
}

export function evaluateReferences(
  lines: { sku: string; quantity: number }[], mappings: ReferenceMapping[], refs: VariantKey[] | null, sellerActive: boolean,
) {
  const history = new Set((refs ?? []).map(variantKey));
  const mapped = new Map(mappings.map(mapping => [mapping.sku, mapping]));
  const evidence = lines.map(line => {
    const mapping = mapped.get(line.sku);
    return { ...line, mapping: mapping ?? null, status: !mapping ? "unmapped" : refs === null ? "no_history" : history.has(variantKey(mapping)) ? "matched" : "missing" };
  });
  const outcome = !sellerActive || refs === null || !lines.length || evidence.some(line => line.status === "unmapped")
    ? "incomplete" : evidence.some(line => line.status === "missing") ? "missing_references" : "candidate";
  return { outcome, lines: evidence, sellerActive };
}
