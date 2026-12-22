import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Database } from "../database/database";
import { CatalogService } from "../modules/catalog/catalog.service";
import { ShopifyCatalogClient } from "../integrations/shopify/shopify-catalog.client";
@Injectable()
export class CatalogWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout; private pumping = false; private initialized = false;
  constructor(private readonly db: Database, private readonly catalog: CatalogService, private readonly shopify: ShopifyCatalogClient) {}
  onModuleInit() { this.timer = setInterval(() => { void this.pump(); }, 1500); }
  async pump() {
    if (this.pumping || !this.shopify.writesEnabled()) return;
    this.pumping = true;
    let client;
    let locked = false;
    try {
      client = await this.db.pool.connect();
      locked = (await client.query("SELECT pg_try_advisory_lock(42103015) AS locked")).rows[0].locked;
      if (!locked) return;
      if (!this.initialized) {
        await client.query("WITH recovered AS (UPDATE catalog_entries SET state='uncertain',message='La API se reinició durante una carga. Conciliar antes de repetir.' WHERE state='running' RETURNING id,batch_id) INSERT INTO catalog_audit(batch_id,entry_id,actor,event) SELECT batch_id,id,'catalog-worker','restart_reconciliation_required' FROM recovered");
        this.initialized = true;
      }
      const entry = (await client.query("SELECT id FROM catalog_entries WHERE state='queued' ORDER BY updated_at LIMIT 1")).rows[0];
      if (entry) await this.catalog.processEntry(entry.id);
    } catch { console.error("Carga de catálogo pendiente; revisar servicios. Sin datos ni credenciales."); }
    finally {
      try { if (locked && client) await client.query("SELECT pg_advisory_unlock(42103015)"); }
      finally { client?.release(); this.pumping = false; }
    }
  }
  async onModuleDestroy() { if (this.timer) clearInterval(this.timer); while (this.pumping) await new Promise(resolve => setTimeout(resolve, 50)); }
}
