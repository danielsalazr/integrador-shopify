import { CatalogError, CatalogPlan, CatalogVariant } from "./catalog.policy";
export const physicalKey = (row: Pick<CatalogVariant, 'itemId' | 'extension1Code' | 'extension2Code' | 'unitCode'>) => JSON.stringify([row.itemId, row.extension1Code, row.extension2Code, row.unitCode]);
export interface IdentityBaseline { productId: string; status?: 'DRAFT' | 'ACTIVE'; previousPlan: CatalogPlan; mappings: { itemId: number; extension1Code: string; extension2Code: string; unitCode: string; variantId: string; inventoryItemId: string; sku: string }[]; }
export function validateIdentityBaseline(plan: CatalogPlan, baseline: IdentityBaseline) {
  const previous = baseline.previousPlan;
  if (plan.priceList !== '001' || previous.priceList !== '001' || previous.itemId !== plan.itemId || previous.title !== plan.title || previous.unitCode !== plan.unitCode || previous.variants.length !== plan.variants.length || baseline.mappings.length !== plan.variants.length)
    throw new CatalogError('La actualización de identidad requiere el mismo ítem completo, unidad, título y lista 001.');
  const byKey = new Map(previous.variants.map(row => [physicalKey(row), row]));
  const ids = new Map(baseline.mappings.map(row => [physicalKey(row), row]));
  if (byKey.size !== plan.variants.length || ids.size !== plan.variants.length || new Set(baseline.mappings.map(row => row.variantId)).size !== plan.variants.length) throw new CatalogError('La correspondencia previa de variantes es ambigua.');
  for (const row of plan.variants) {
    const old = byKey.get(physicalKey(row)), mapping = ids.get(physicalKey(row));
    if (!old || !mapping || old.barcode !== row.barcode || old.price !== row.price || old.sku !== mapping.sku) throw new CatalogError('Cambió el precio, código de barras o combinación. Revisar antes de migrar la identidad.');
  }
}
export function buildIdentityUpdate(plan: CatalogPlan, baseline: IdentityBaseline, product: any) {
  validateIdentityBaseline(plan, baseline);
  if (product?.id !== baseline.productId || product?.status !== (baseline.status ?? 'DRAFT') || !Array.isArray(product.options) || product.metafields?.pageInfo?.hasNextPage !== false || product.metafields?.nodes?.length !== 2 || product.metafields.nodes.some((field: any) => field.namespace !== 'eka_integrator' || !['source_key','payload_hash'].includes(field.key)))
    throw new CatalogError('El borrador cambió o tiene metadatos adicionales. No se sobrescribirá.');
  const oldOptions: any[] = baseline.previousPlan.input.productOptions as any[];
  const newOptions: any[] = plan.input.productOptions as any[];
  if (oldOptions.length !== newOptions.length || product.options.length !== oldOptions.length) throw new CatalogError('No se puede cambiar la estructura de opciones en esta actualización.');
  const previousByKey = new Map(baseline.previousPlan.variants.map(row => [physicalKey(row), row]));
  const productOptions = newOptions.map((option, index) => {
    const oldOption = oldOptions[index], remote = product.options.find((value: any) => value.name === oldOption.name);
    if (!remote?.id || remote.optionValues.length !== oldOption.values.length) throw new CatalogError('Las opciones remotas cambiaron.');
    const values = option.values.map((value: any) => {
      const variant = plan.variants.find(row => row.optionValues.some(entry => entry.optionName === option.name && entry.name === value.name))!;
      const previous = previousByKey.get(physicalKey(variant))!;
      const oldValue = previous.optionValues.find(entry => entry.optionName === oldOption.name)?.name;
      const remoteValue = remote.optionValues.find((entry: any) => entry.name === oldValue);
      if (!remoteValue?.id) throw new CatalogError('No se encontró la identidad del valor de opción previo.');
      return { id: remoteValue.id, name: value.name };
    });
    if (new Set(values.map((value: any) => value.id)).size !== remote.optionValues.length) throw new CatalogError('La relación de opciones no es uno a uno.');
    return { id: remote.id, name: option.name, position: option.position, values };
  });
  const mappings = new Map(baseline.mappings.map(row => [physicalKey(row), row]));
  return {
    productOptions,
    variants: plan.variants.map(row => ({ id: mappings.get(physicalKey(row))!.variantId, sku: row.sku, optionValues: row.optionValues })),
    metafields: plan.input.metafields,
  };
}
export function identityIdsPreserved(baseline: IdentityBaseline, mappings: any[]) {
  return mappings.length === baseline.mappings.length && mappings.every(row => baseline.mappings.some(old => physicalKey(old) === physicalKey(row) && old.variantId === row.variantId && old.inventoryItemId === row.inventoryItemId));
}
