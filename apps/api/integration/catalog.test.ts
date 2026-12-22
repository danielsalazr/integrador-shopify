import "reflect-metadata";
import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { CatalogService } from "../src/modules/catalog/catalog.service";
import { CatalogController } from "../src/modules/catalog/catalog.controller";
import { CatalogWorker } from "../src/workers/catalog.worker";
import { ErpCatalogClient } from "../src/integrations/erp-catalog/erp-catalog.client";
import { ShopifyCatalogClient } from "../src/integrations/shopify/shopify-catalog.client";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
describe("Carga unitaria y masiva durable con Shopify simulado", () => {
  let db: Database, app: INestApplication, service: CatalogService, shopify: ShopifyCatalogClient, ops: any, seller: any, base: string;
  const products = new Map<string, any>(); let mutations = 0, development = true, ambiguous = false;
  const post = (session: any, body: unknown) => ({ method: "POST", headers: { Cookie: `eka_session=${session.token}`, Origin: "http://127.0.0.1:4210", "X-CSRF-Token": session.csrfToken, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const preview = (ids: number[]) => service.preview(ops.user, { registrationId: randomUUID(), itemIds: ids, priceList: "001" });
  const execute = (batch: any, ids = batch.entries.filter((entry: any) => entry.state === "preview").map((entry: any) => entry.id)) => service.execute(ops.user, batch.id, { entryIds: ids, confirmedDomain: "catalog-test.myshopify.com" });
  before(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!); assert.equal(url.pathname, "/eka_integrator_test"); assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    process.env.DATABASE_URL = url.toString(); process.env.LOCAL_DEMO_MODE = "true"; process.env.NODE_ENV = "test";
    process.env.SHOPIFY_STORE_DOMAIN = "catalog-test.myshopify.com"; process.env.SHOPIFY_ADMIN_ACCESS_TOKEN = "token-ficticio-test"; process.env.SHOPIFY_API_VERSION = "2026-07";
    db = new Database(); await migrate(db); await db.pool.query("TRUNCATE auth_users,auth_login_limits,sellers,delivery_orders RESTART IDENTITY CASCADE"); await seedSellers(db);
    shopify = new ShopifyCatalogClient(async (_url, options) => {
      const { query, variables } = JSON.parse(String(options?.body)); let data;
      if (query.includes("currentAppInstallation")) data = { shop: { id: "gid://shopify/Shop/1", name: "Tienda ficticia", myshopifyDomain: "catalog-test.myshopify.com", currencyCode: "COP", plan: { partnerDevelopment: development } }, currentAppInstallation: { accessScopes: [{ handle: "write_products" }] } };
      else if (query.includes("productByIdentifier")) data = { productByIdentifier: products.get(variables.identifier.handle) ?? null };
      else {
        assert.ok(query.includes("productSet")); mutations++;
        const input = variables.input;
        if(variables.identifier){
          const product=[...products.values()].find(value=>value.id===variables.identifier.id);assert.ok(product);
          for(const variant of input.variants){const old=product.variants.nodes.find((value:any)=>value.id===variant.id);assert.ok(old);assert.equal(variant.price,undefined);old.sku=variant.sku;old.selectedOptions=variant.optionValues.map((value:any)=>({name:value.optionName,value:value.name}));}
          product.options=input.productOptions.map((option:any)=>({id:option.id,name:option.name,position:option.position,optionValues:option.values}));product.payloadHash={value:input.metafields[1].value};
          return Response.json({data:{productSet:{product,userErrors:[]}}},{headers:{'X-Shopify-API-Version':'2026-07'}});
        }
        assert.equal(input.status, "DRAFT"); assert.equal(JSON.stringify(input).includes("inventoryQuantities"), false);
        const product = { id: `gid://shopify/Product/${mutations}`, handle: input.handle, title: input.title, status: input.status, sourceKey: { value: input.metafields[0].value }, payloadHash: { value: input.metafields[1].value }, variants: { nodes: input.variants.map((variant: any, index: number) => ({ id: `gid://shopify/ProductVariant/${mutations * 100 + index}`, sku: variant.sku, price: variant.price, barcode: variant.barcode ?? null, selectedOptions: variant.optionValues.map((value: any) => ({ name: value.optionName, value: value.name })), inventoryItem: { id: `gid://shopify/InventoryItem/${mutations * 100 + index}`, tracked: true } })), pageInfo: { hasNextPage: false } } };
        products.set(input.handle, product);
        (product as any).options=input.productOptions.map((option:any,index:number)=>({id:`option-${mutations}-${index}`,name:option.name,position:option.position,optionValues:option.values.map((value:any,j:number)=>({id:`value-${mutations}-${index}-${j}`,name:value.name}))}));
        (product as any).metafields={nodes:input.metafields,pageInfo:{hasNextPage:false}};
        if (ambiguous) { ambiguous = false; throw new Error("Respuesta perdida NO-PUBLICAR"); }
        data = { productSet: { product, userErrors: [] } };
      }
      return Response.json({ data }, { headers: { "X-Shopify-API-Version": "2026-07" } });
    });
    const erp = { item: async (id: number) => [{ idItem: id, description: `Ítem ficticio ${id}`, idExt1: "01", ext2IdDetalle: "00002", ext2DescCorta: 'Azul', salesUnit: "UND", codigoBarras: String(100000 + id), precio: id === 999 ? 0 : 12000 }] };
    const module = await Test.createTestingModule({ controllers: [CatalogController], providers: [{ provide: Database, useValue: db }, { provide: ShopifyCatalogClient, useValue: shopify }, { provide: ErpCatalogClient, useValue: erp }, CatalogService, AuthService] }).compile();
    service = module.get(CatalogService); const auth = module.get(AuthService); const password = "Catalogo-ficticio-test-2026";
    await auth.createLocalAccount({ email: "ops@example.test", displayName: "Operación test", role: "operations", password });
    await auth.createLocalAccount({ email: "seller@example.test", displayName: "Seller test", role: "seller", sellerId: "seller-demo", password });
    ops = await auth.login("ops@example.test", password, "127.0.0.1", null); seller = await auth.login("seller@example.test", password, "127.0.0.1", null);
    app = module.createNestApplication(); app.setGlobalPrefix("api"); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, validationError: { target: false, value: false } })); app.useGlobalFilters(new SafeErrorFilter()); await app.listen(0, "127.0.0.1"); base = `${await app.getUrl()}/api/operations/catalog`;
  });
  after(async () => { await app?.close(); });
  it("protege permisos, CSRF y límites; preview no escribe en Shopify", async () => {
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(base, { headers: { Cookie: `eka_session=${seller.token}` } })).status, 403);
    assert.equal((await fetch(`${base}/preview`, post(seller, { registrationId: randomUUID(), itemIds: [1], priceList: "001" }))).status, 403);
    const noCsrf = post(ops, {}); delete (noCsrf.headers as any)["X-CSRF-Token"]; assert.equal((await fetch(`${base}/preview`, noCsrf)).status, 403);
    assert.equal((await fetch(`${base}/preview`, post(ops, { registrationId: randomUUID(), itemIds: Array.from({ length: 21 }, (_, i) => i + 1), priceList: "001" }))).status, 400);
    const input = { registrationId: randomUUID(), itemIds: [1], priceList: "001" };
    const first = await service.preview(ops.user, input), replay = await service.preview(ops.user, input);
    assert.equal(first.id, replay.id); assert.equal(first.entries[0].state, "preview"); assert.equal(mutations, 0);
    await assert.rejects(() => service.preview(ops.user, { ...input, itemIds: [2] }));
  });
  it("rechaza una tienda no desarrollo, selección inválida y destino distinto sin encolar", async () => {
    const batch = await preview([2]); development = false;
    await assert.rejects(() => execute(batch)); development = true;
    await assert.rejects(() => service.execute(ops.user, batch.id, { entryIds: [batch.entries[0].id], confirmedDomain: "otra.myshopify.com" }));
    await assert.rejects(() => execute(batch, [randomUUID()]));
    assert.equal((await service.detail(ops.user, batch.id)).entries[0].state, "preview"); assert.equal(mutations, 0);
  });
  it("carga unitaria y mapeo durable; repetir ejecución no vuelve a crear", async () => {
    const batch = await preview([3]); await execute(batch); await service.processEntry(batch.entries[0].id);
    const completed = await service.detail(ops.user, batch.id); assert.equal(completed.entries[0].state, "succeeded"); assert.equal(mutations, 1);
    await execute(batch, [batch.entries[0].id]); await service.processEntry(batch.entries[0].id); assert.equal(mutations, 1);
    const mapping = (await db.pool.query("SELECT variants FROM catalog_products WHERE item_id=3")).rows[0].variants[0];
    assert.equal(mapping.itemId, 3); assert.ok(mapping.variantId); assert.ok(mapping.inventoryItemId); assert.equal(mapping.extension1Code, "01");
  });
  it("lote masivo procesa ítems válidos y conserva errores por ítem; recupera cola desde PostgreSQL", async () => {
    const batch = await preview([4, 5, 999]); assert.equal(batch.entries.find((entry: any) => entry.itemId === 999).state, "invalid");
    await assert.rejects(() => execute(batch, batch.entries.map((entry: any) => entry.id)));
    await execute(batch); const worker = new CatalogWorker(db, service, shopify); await worker.pump(); await worker.pump();
    const detail = await service.detail(ops.user, batch.id); assert.equal(detail.entries.filter((entry: any) => entry.state === "succeeded").length, 2); assert.equal(mutations, 3);
  });
  it("reconoce producto ya cargado y detecta cambios manuales o productos ajenos sin sobrescribir", async () => {
    const batch = await preview([3]); await execute(batch); await service.processEntry(batch.entries[0].id); assert.equal(mutations, 3);
    const product = products.get("eka-siesa-1-3"); product.title = "Cambio manual";
    const changed = await preview([3]); await execute(changed); await service.processEntry(changed.entries[0].id);
    assert.equal((await service.detail(ops.user, changed.id)).entries[0].state, "conflict"); assert.equal(mutations, 3);
    products.set("eka-siesa-1-6", { id: "gid://shopify/Product/900", handle: "eka-siesa-1-6", title: "Producto ajeno" });
    const foreign = await preview([6]); await execute(foreign); await service.processEntry(foreign.entries[0].id); assert.equal((await service.detail(ops.user, foreign.id)).entries[0].state, "conflict"); assert.equal(mutations, 3);
  });
  it("respuesta perdida queda ambigua; bloquea duplicados y concilia solo por lectura", async () => {
    const batch = await preview([7]); await execute(batch); ambiguous = true; await service.processEntry(batch.entries[0].id);
    assert.equal((await service.detail(ops.user, batch.id)).entries[0].state, "uncertain"); const count = mutations;
    const duplicate = await preview([7]); await assert.rejects(() => execute(duplicate));
    await service.reconcile(ops.user, batch.entries[0].id); assert.equal(mutations, count);
    assert.equal((await service.detail(ops.user, batch.id)).entries[0].state, "succeeded");
    const audit = (await db.pool.query("SELECT event FROM catalog_audit WHERE entry_id=$1", [batch.entries[0].id])).rows.map(row => row.event);
    assert.equal(audit.filter(event => event === "write_attempt").length, 1); assert.ok(audit.includes("upload_uncertain")); assert.ok(audit.includes("upload_verified"));
  });
  it("reinicio con carga en curso no reenvía mutación ni libera resultado desconocido", async () => {
    const batch = await preview([8]); await execute(batch);
    await db.pool.query("UPDATE catalog_entries SET state='running' WHERE id=$1", [batch.entries[0].id]);
    const count = mutations; await new CatalogWorker(db, service, shopify).pump();
    assert.equal((await service.detail(ops.user, batch.id)).entries[0].state, "uncertain");
    await service.reconcile(ops.user, batch.entries[0].id);
    assert.equal((await service.detail(ops.user, batch.id)).entries[0].state, "uncertain"); assert.equal(mutations, count);
  });
  it('migra identidad heredada conservando producto, variantes, inventory items y precio; repetir no escribe',async()=>{
    const initial=await preview([9]);await execute(initial);await service.processEntry(initial.entries[0].id);
    const legacy=structuredClone(initial.entries[0].plan);legacy.schemaVersion=1;legacy.payloadHash='b'.repeat(64);legacy.variants[0].sku='EKA-LEGACY-9';legacy.variants[0].optionValues[1]={optionName:'Extensión 2',name:'00002'};legacy.input.productOptions[1].name='Extensión 2';legacy.input.productOptions[1].values=[{name:'00002'}];
    const remote=products.get('eka-siesa-1-9');const ids={productId:remote.id,variantId:remote.variants.nodes[0].id,inventoryId:remote.variants.nodes[0].inventoryItem.id,price:remote.variants.nodes[0].price};
    remote.payloadHash.value=legacy.payloadHash;remote.variants.nodes[0].sku='EKA-LEGACY-9';remote.variants.nodes[0].selectedOptions[1]={name:'Extensión 2',value:'00002'};remote.options[1].name='Extensión 2';remote.options[1].optionValues[0].name='00002';
    const maps=(await db.pool.query('SELECT variants FROM catalog_products WHERE item_id=9')).rows[0].variants;maps[0].sku='EKA-LEGACY-9';
    await db.pool.query('UPDATE catalog_products SET payload_hash=$1,variants=$2 WHERE item_id=9',[legacy.payloadHash,JSON.stringify(maps)]);await db.pool.query('UPDATE catalog_entries SET plan=$2 WHERE id=$1',[initial.entries[0].id,JSON.stringify(legacy)]);
    const input={registrationId:randomUUID(),itemIds:[9],priceList:'001',operation:'identity_upgrade' as const};
    const batch=await service.preview(ops.user,input);assert.equal(batch.entries[0].state,'preview');await execute(batch);await service.processEntry(batch.entries[0].id);
    assert.equal((await service.detail(ops.user,batch.id)).entries[0].state,'succeeded');assert.equal(remote.id,ids.productId);assert.equal(remote.variants.nodes[0].id,ids.variantId);assert.equal(remote.variants.nodes[0].inventoryItem.id,ids.inventoryId);assert.equal(remote.variants.nodes[0].price,ids.price);assert.equal(remote.variants.nodes[0].sku,'100009');assert.equal(remote.variants.nodes[0].selectedOptions[1].value,'Azul (00002)');
    const count=mutations;const replay=await service.preview(ops.user,{...input,registrationId:randomUUID()});await execute(replay);await service.processEntry(replay.entries[0].id);assert.equal(mutations,count);
  });
});
