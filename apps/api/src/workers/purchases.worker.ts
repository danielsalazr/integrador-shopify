import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Database } from "../database/database";
import { PurchasesService } from "../modules/purchases/purchases.service";
import { ErpPurchasesClient } from "../integrations/erp-purchases/erp-purchases.client";

@Injectable()
export class PurchasesWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(private readonly db: Database, private readonly purchases: PurchasesService, private readonly erp: ErpPurchasesClient) {}
  onModuleInit() { this.timer = setInterval(() => void this.pump(), 3000); }
  async pump() {
    if (this.busy || !this.erp.configured()) return;
    this.busy = true;
    let client;
    let locked = false;
    try {
      client = await this.db.pool.connect();
      locked = (await client.query("SELECT pg_try_advisory_lock(42103021) AS locked")).rows[0].locked;
      if (!locked) return;
      await client.query("UPDATE seller_purchase_jobs SET state='uncertain',message='Envío interrumpido. Conciliar O.C. antes de repetir.' WHERE state='sending' AND sent_at<clock_timestamp()-interval '3 minutes'");
      const job = (await client.query("SELECT j.id FROM seller_purchase_jobs j CROSS JOIN seller_purchase_settings s WHERE j.state='queued' AND s.id=true AND s.enabled ORDER BY j.created_at LIMIT 1")).rows[0];
      if (job) await this.purchases.process(job.id);
    } catch { console.error("Compra pendiente de revisión; se omiten XML y credenciales."); }
    finally {
      try { if (locked && client) await client.query("SELECT pg_advisory_unlock(42103021)"); }
      finally { client?.release(); this.busy = false; }
    }
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    while (this.busy) await new Promise(resolve => setTimeout(resolve, 50));
  }
}
