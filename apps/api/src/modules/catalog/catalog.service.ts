import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Database } from "../../database/database";
import { ErpCatalogClient } from "../../integrations/erp-catalog/erp-catalog.client";
import { ShopifyCatalogClient, ShopifyCatalogError } from "../../integrations/shopify/shopify-catalog.client";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { buildCatalogPlan, CatalogError, CatalogPlan } from "./catalog.policy";
import { ExecuteCatalogDto, PreviewCatalogDto } from "./catalog.dto";
import { buildIdentityUpdate, identityIdsPreserved, IdentityBaseline, validateIdentityBaseline } from "./catalog.identity";
@Injectable()
export class CatalogService {
  constructor(private readonly db: Database, private readonly erp: ErpCatalogClient, private readonly shopify: ShopifyCatalogClient) {}
  async overview(user: Principal) {
    requireOperations(user);
    return { configured: this.shopify.configured(), domain: this.shopify.domain(), apiVersion: this.shopify.version(), batches: (await this.db.pool.query("SELECT id,shop_domain AS domain,price_list AS \"priceList\",created_at AS \"createdAt\" FROM catalog_batches ORDER BY created_at DESC LIMIT 30")).rows };
  }
  async connection(user: Principal) {
    requireOperations(user);
    try { return await this.shopify.inspect(); } catch (error) { throw new BadRequestException(error instanceof ShopifyCatalogError ? error.message : "No se pudo comprobar Shopify."); }
  }
  async detail(user: Principal, id: string) {
    requireOperations(user);
    const batch = (await this.db.pool.query('SELECT id,shop_domain AS domain,price_list AS "priceList",created_at AS "createdAt" FROM catalog_batches WHERE id=$1', [id])).rows[0];
    if (!batch) throw new NotFoundException("Lote no disponible.");
    const entries = (await this.db.pool.query('SELECT id,item_id AS "itemId",state,message,product_id AS "productId",plan,operation FROM catalog_entries WHERE batch_id=$1 ORDER BY item_id', [id])).rows;
    return { ...batch, entries };
  }
  async preview(user: Principal, input: PreviewCatalogDto) {
    requireOperations(user);
    const domain = this.shopify.domain();
    if (input.priceList !== '001') throw new BadRequestException('La fase actual trabaja únicamente con la lista 001.');
    const operation = input.operation ?? 'create';
    const requestHash = createHash("sha256").update(JSON.stringify({ itemIds: [...input.itemIds].sort((a, b) => a - b), priceList: input.priceList, domain, apiVersion: this.shopify.version(), operation })).digest("hex");
    const existing = (await this.db.pool.query("SELECT id,request_hash FROM catalog_batches WHERE registration_id=$1", [input.registrationId])).rows[0];
    if (existing) {
      if (existing.request_hash !== requestHash) throw new ConflictException("La solicitud cambió; genera una nueva vista previa.");
      return this.detail(user, existing.id);
    }
    const previews: { itemId: number; plan: CatalogPlan | null; message: string; baseline?: IdentityBaseline }[] = [];
    let index = 0;
    await Promise.all([0, 1].map(async () => {
      while (index < input.itemIds.length) {
        const itemId = input.itemIds[index++];
        try {
          const plan = buildCatalogPlan(itemId, input.priceList, await this.erp.item(itemId, input.priceList));
          let baseline: IdentityBaseline | undefined;
          if (operation === 'identity_upgrade') {
            const previous = (await this.db.pool.query("SELECT p.product_id,p.variants,e.plan FROM catalog_products p JOIN catalog_entries e ON e.product_id=p.product_id AND e.shop_domain=p.shop_domain AND e.item_id=p.item_id AND e.state='succeeded' AND e.plan->>'payloadHash'=p.payload_hash WHERE p.shop_domain=$1 AND p.item_id=$2 ORDER BY e.updated_at DESC LIMIT 1", [domain,itemId])).rows[0];
            if (!previous) throw new CatalogError('El ítem no tiene un borrador vinculado que pueda actualizarse.');
            const remote = await this.shopify.find(plan.handle);
            if (!remote || !['DRAFT','ACTIVE'].includes(remote.status) || remote.id !== previous.product_id) throw new CatalogError('El producto vinculado no permite actualizar su identidad.');
            baseline = { productId: previous.product_id, status: remote.status, previousPlan: previous.plan, mappings: previous.variants };
            validateIdentityBaseline(plan, baseline);
          }
          previews.push({ itemId, plan, baseline, message: "" });
        }
        catch (error) { previews.push({ itemId, plan: null, message: error instanceof CatalogError ? error.message : "No se pudo preparar el ítem." }); }
      }
    }));
    const id = await this.db.transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(42103014)");
      const replay = (await client.query("SELECT id,request_hash FROM catalog_batches WHERE registration_id=$1", [input.registrationId])).rows[0];
      if (replay) {
        if (replay.request_hash !== requestHash) throw new ConflictException("La solicitud cambió.");
        return replay.id;
      }
      const created = (await client.query("INSERT INTO catalog_batches(registration_id,request_hash,shop_domain,price_list,created_by,api_version) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [input.registrationId, requestHash, domain, input.priceList, user.id, this.shopify.version()])).rows[0];
      for (const preview of previews) await client.query("INSERT INTO catalog_entries(batch_id,item_id,shop_domain,plan,state,message,operation,baseline) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [created.id, preview.itemId, domain, preview.plan ? JSON.stringify(preview.plan) : null, preview.plan ? "preview" : "invalid", preview.message, operation, preview.baseline ? JSON.stringify(preview.baseline) : null]);
      await client.query("INSERT INTO catalog_audit(batch_id,actor,event) VALUES ($1,$2,'preview_created')", [created.id, user.id]);
      return created.id;
    });
    return this.detail(user, id);
  }
  async execute(user: Principal, batchId: string, input: ExecuteCatalogDto) {
    requireOperations(user);
    const domain = this.shopify.domain();
    if (!domain || !this.shopify.writesEnabled() || input.confirmedDomain !== domain) throw new ConflictException("Configura Shopify y confirma el dominio de destino mostrado.");
    let shop: Awaited<ReturnType<ShopifyCatalogClient["inspect"]>>;
    try { shop = await this.shopify.inspect(); } catch { throw new ConflictException("No se pudo verificar la tienda y sus permisos. No se encoló ningún producto."); }
    if (!shop.development || !shop.canRead || !shop.canWrite || shop.currency !== "COP") throw new ConflictException("La primera carga requiere tienda de desarrollo verificada, moneda COP y permisos de productos.");
    try {
      await this.db.transaction(async client => {
        const batch = (await client.query("SELECT * FROM catalog_batches WHERE id=$1 FOR UPDATE", [batchId])).rows[0];
        if (!batch || batch.shop_domain !== domain || batch.api_version !== this.shopify.version() || (batch.shop_id && batch.shop_id !== shop.id)) throw new ConflictException("El lote no corresponde a esta tienda o versión. Genera una nueva vista previa.");
        const entries = (await client.query("SELECT id,state,plan FROM catalog_entries WHERE batch_id=$1 AND id=ANY($2::uuid[]) FOR UPDATE", [batchId, input.entryIds])).rows;
        if (entries.length !== input.entryIds.length || entries.some(entry => !entry.plan || !["preview", "queued", "running", "succeeded"].includes(entry.state))) throw new ConflictException("La selección incluye ítems no preparados o resultados que requieren revisión.");
        await client.query("UPDATE catalog_batches SET shop_id=$2 WHERE id=$1", [batchId, shop.id]);
        for (const entry of entries.filter(entry => entry.state === "preview")) {
          await client.query("UPDATE catalog_entries SET state='queued',updated_at=clock_timestamp() WHERE id=$1", [entry.id]);
          await client.query("INSERT INTO catalog_audit(batch_id,entry_id,actor,event) VALUES ($1,$2,$3,'upload_requested')", [batchId, entry.id, user.id]);
        }
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new ConflictException("Ya hay una carga activa o ambigua de alguno de estos ítems; revisa su lote anterior.");
      throw error;
    }
    return this.detail(user, batchId);
  }
  private async complete(entry: any, product: any, mappings: unknown) {
    await this.db.transaction(async client => {
      const current = (await client.query("SELECT state FROM catalog_entries WHERE id=$1 FOR UPDATE", [entry.id])).rows[0];
      if (current?.state === "succeeded") return;
      await client.query("INSERT INTO catalog_products(shop_domain,item_id,product_id,payload_hash,variants) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(shop_domain,item_id) DO UPDATE SET product_id=EXCLUDED.product_id,payload_hash=EXCLUDED.payload_hash,variants=EXCLUDED.variants,updated_at=clock_timestamp()", [entry.shop_domain, entry.item_id, product.id, entry.plan.payloadHash, JSON.stringify(mappings)]);
      await client.query("UPDATE catalog_entries SET state='succeeded',product_id=$2,message='Producto borrador verificado en Shopify.',updated_at=clock_timestamp() WHERE id=$1", [entry.id, product.id]);
      await client.query("INSERT INTO catalog_audit(batch_id,entry_id,actor,event) VALUES ($1,$2,'catalog-worker','upload_verified')", [entry.batch_id, entry.id]);
    });
  }
  private async mark(entryId: string, state: string, message: string) {
    await this.db.transaction(async client => {
      const result = await client.query("UPDATE catalog_entries SET state=$2,message=$3,updated_at=clock_timestamp() WHERE id=$1 AND state<>$2 RETURNING batch_id", [entryId, state, message]);
      if (result.rowCount) await client.query("INSERT INTO catalog_audit(batch_id,entry_id,actor,event) VALUES ($1,$2,'catalog-worker',$3)", [result.rows[0].batch_id, entryId, `upload_${state}`]);
    });
  }
  async processEntry(id: string) {
    const entry = (await this.db.pool.query("UPDATE catalog_entries e SET state='running',updated_at=clock_timestamp() FROM catalog_batches b WHERE b.id=e.batch_id AND e.id=$1 AND e.state='queued' RETURNING e.*,b.shop_id,b.api_version", [id])).rows[0];
    if (!entry) return;
    let mutationAttempted = false;
    try {
      const shop = await this.shopify.inspect();
      if (entry.shop_domain !== this.shopify.domain() || entry.api_version !== this.shopify.version() || shop.id !== entry.shop_id || !shop.development || !shop.canWrite || !shop.canRead || shop.currency !== "COP") throw new Error();
      const existing = await this.shopify.find(entry.plan.handle);
      const collision = (await this.db.pool.query("SELECT p.item_id FROM catalog_products p CROSS JOIN LATERAL jsonb_array_elements(p.variants) v WHERE p.shop_domain=$1 AND p.item_id<>$2 AND v->>'sku'=ANY($3::text[]) LIMIT 1", [entry.shop_domain,entry.item_id,entry.plan.variants.map((row: any) => row.sku)])).rowCount;
      if (collision) return await this.mark(id, 'conflict', 'El SKU ya identifica otra referencia vinculada en esta tienda.');
      if (existing) {
        const mappings = this.shopify.verify(entry.plan, existing, entry.baseline?.status ?? 'DRAFT');
        if (mappings && (!entry.baseline || identityIdsPreserved(entry.baseline,mappings))) return await this.complete(entry, existing, mappings);
        if (entry.operation === 'identity_upgrade') {
          if (!entry.baseline || !this.shopify.verify(entry.baseline.previousPlan,existing,entry.baseline.status ?? 'DRAFT')) return await this.mark(id,'conflict','El borrador remoto cambió desde la referencia previa. No se sobrescribió.');
          const patch = buildIdentityUpdate(entry.plan,entry.baseline,existing);
          await this.db.pool.query("INSERT INTO catalog_audit(batch_id,entry_id,actor,event) VALUES ($1,$2,'catalog-worker','identity_write_attempt')",[entry.batch_id,id]);
          mutationAttempted = true;
          const updated = await this.shopify.updateIdentity(entry.baseline.productId,patch);
          const verified = this.shopify.verify(entry.plan,updated,entry.baseline.status ?? 'DRAFT');
          if (!verified || !identityIdsPreserved(entry.baseline,verified)) throw new Error();
          return await this.complete(entry,updated,verified);
        }
        return await this.mark(id, "conflict", "Ya existe un producto con ese handle y contenido distinto. No se sobrescribió.");
      }
      if (entry.operation === 'identity_upgrade') return await this.mark(id,'conflict','No se encontró el borrador vinculado; no se creará otro producto.');
      await this.db.pool.query("INSERT INTO catalog_audit(batch_id,entry_id,actor,event) VALUES ($1,$2,'catalog-worker','write_attempt')", [entry.batch_id, id]);
      mutationAttempted = true;
      const product = await this.shopify.create(entry.plan);
      const mappings = this.shopify.verify(entry.plan, product, entry.baseline?.status ?? 'DRAFT');
      if (!mappings) throw new Error();
      await this.complete(entry, product, mappings);
    } catch (error) {
      const rejected = error instanceof ShopifyCatalogError && error.rejected;
      await this.mark(id, mutationAttempted && !rejected ? "uncertain" : "failed", mutationAttempted && !rejected ? "Resultado ambiguo. Consultar Shopify antes de repetir; no se reintenta automáticamente." : error instanceof ShopifyCatalogError || error instanceof CatalogError ? error.message : "No se pudo verificar la carga o la tienda de destino.");
    }
  }
  async reconcile(user: Principal, id: string) {
    requireOperations(user);
    const entry = (await this.db.pool.query("SELECT e.*,b.shop_id FROM catalog_entries e JOIN catalog_batches b ON b.id=e.batch_id WHERE e.id=$1 AND e.state='uncertain'", [id])).rows[0];
    if (!entry || entry.shop_domain !== this.shopify.domain()) throw new ConflictException("La carga no está pendiente de conciliación en esta tienda.");
    try {
      const shop = await this.shopify.inspect();
      if (shop.id !== entry.shop_id) throw new Error();
      const product = await this.shopify.find(entry.plan.handle);
      const mappings = this.shopify.verify(entry.plan, product, entry.baseline?.status ?? 'DRAFT');
      if (mappings && (!entry.baseline || identityIdsPreserved(entry.baseline,mappings))) await this.complete(entry, product, mappings);
      else if (product) await this.mark(id, "conflict", "Se encontró un producto diferente. Revisar manualmente.");
      // Si no aparece, conservar incertidumbre: la mutación previa podría seguir ejecutándose.
    } catch { throw new ConflictException("No se pudo verificar el resultado remoto. Se conserva el estado ambiguo."); }
    return this.detail(user, entry.batch_id);
  }
}
