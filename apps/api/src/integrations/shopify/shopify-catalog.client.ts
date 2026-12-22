import { CatalogPlan, money } from "../../modules/catalog/catalog.policy";
export class ShopifyCatalogError extends Error { constructor(message: string, readonly rejected = false) { super(message); } }
const FIELDS = `id handle title status options{id name position optionValues{id name}} metafields(first:250){nodes{id namespace key type value} pageInfo{hasNextPage}} sourceKey:metafield(namespace:"eka_integrator",key:"source_key"){value} payloadHash:metafield(namespace:"eka_integrator",key:"payload_hash"){value} variants(first:250){nodes{id sku price barcode selectedOptions{name value} inventoryItem{id tracked}} pageInfo{hasNextPage}}`;
export class ShopifyCatalogClient {
  constructor(private readonly request: typeof fetch = fetch) {}
  domain(): string | null { const value = process.env.SHOPIFY_STORE_DOMAIN ?? ""; return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value) ? value : null; }
  configured() { return !!(this.domain() && process.env.SHOPIFY_ADMIN_ACCESS_TOKEN); }
  version() { const version = process.env.SHOPIFY_API_VERSION ?? "2026-07"; if (!["2026-07", "2026-10"].includes(version)) throw new ShopifyCatalogError("Versión Shopify no validada para este piloto."); return version; }
  writesEnabled() { return this.configured(); }
  async graph(query: string, variables: object = {}) {
    if (!this.configured()) throw new ShopifyCatalogError("Faltan dominio o token Admin de Shopify en la configuración privada.");
    try {
      const version = this.version();
      const response = await this.request(`https://${this.domain()}/admin/api/${version}/graphql.json`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": process.env.SHOPIFY_ADMIN_ACCESS_TOKEN! }, body: JSON.stringify({ query, variables }) });
      if (!response.ok || response.headers.get("X-Shopify-API-Version") !== version) throw new Error();
      const result = await response.json(); if (result.errors?.length || !result.data) throw new Error(); return result.data;
    } catch { throw new ShopifyCatalogError("Shopify no confirmó la solicitud; se omiten respuesta y credenciales."); }
  }
  async inspect() {
    const data = await this.graph(`query { shop { id name myshopifyDomain currencyCode plan { partnerDevelopment } } currentAppInstallation { accessScopes { handle } } }`);
    const shop = data.shop, scopes: string[] = data.currentAppInstallation?.accessScopes?.map((value: any) => value.handle) ?? [];
    if (!shop?.id || shop.myshopifyDomain !== this.domain()) throw new ShopifyCatalogError("La identidad de la tienda no coincide con el dominio configurado.");
    return { id: shop.id as string, name: shop.name as string, domain: shop.myshopifyDomain as string, currency: shop.currencyCode as string, development: shop.plan?.partnerDevelopment === true, canRead: scopes.includes("read_products") || scopes.includes("write_products"), canWrite: scopes.includes("write_products") };
  }
  async find(handle: string) { return (await this.graph(`query($identifier:ProductIdentifierInput!){productByIdentifier(identifier:$identifier){${FIELDS}}}`, { identifier: { handle } })).productByIdentifier ?? null; }
  async create(plan: CatalogPlan) {
    const data = await this.graph(`mutation($input:ProductSetInput!){productSet(input:$input,synchronous:true){product{${FIELDS}} userErrors{code}}}`, { input: plan.input });
    if (data.productSet?.userErrors?.length && !data.productSet?.product) throw new ShopifyCatalogError("Shopify rechazó la creación del producto. Revisar la vista previa y los permisos.", true);
    if (!data.productSet?.product || data.productSet?.userErrors?.length) throw new ShopifyCatalogError("Shopify no devolvió una confirmación completa del producto.");
    return data.productSet.product;
  }
  async updateIdentity(productId: string, input: object) {
    const data = await this.graph(`mutation($identifier:ProductSetIdentifiers!,$input:ProductSetInput!){productSet(identifier:$identifier,input:$input,synchronous:true){product{${FIELDS}} userErrors{code}}}`, { identifier: { id: productId }, input });
    if (data.productSet?.userErrors?.length && !data.productSet?.product) throw new ShopifyCatalogError("Shopify rechazó la actualización de identidad.", true);
    if (!data.productSet?.product || data.productSet?.userErrors?.length) throw new ShopifyCatalogError("Shopify no confirmó la actualización completa.");
    return data.productSet.product;
  }
  verify(plan: CatalogPlan, product: any, status: 'DRAFT' | 'ACTIVE' = 'DRAFT') {
    if (!product?.id || product.handle !== plan.handle || product.title !== plan.title || product.status !== status || product.sourceKey?.value !== plan.sourceKey || product.payloadHash?.value !== plan.payloadHash || product.variants?.pageInfo?.hasNextPage !== false || product.variants?.nodes?.length !== plan.variants.length) return null;
    const mappings = [];
    for (const variant of plan.variants) {
      const remote = product.variants.nodes.find((value: any) => value.sku === variant.sku);
      if (!remote?.id || !remote.inventoryItem?.id || remote.inventoryItem.tracked !== true || (remote.barcode ?? "") !== variant.barcode) return null;
      try { if (money(remote.price) !== variant.price) return null; } catch { return null; }
      if (JSON.stringify([...remote.selectedOptions].map((value: any) => [value.name, value.value]).sort()) !== JSON.stringify(variant.optionValues.map(value => [value.optionName, value.name]).sort())) return null;
      mappings.push({ sku: variant.sku, barcode: variant.barcode, colorName: variant.colorName, itemId: variant.itemId, extension1Code: variant.extension1Code, extension2Code: variant.extension2Code, unitCode: variant.unitCode, variantId: remote.id, inventoryItemId: remote.inventoryItem.id });
    }
    return mappings;
  }
}
