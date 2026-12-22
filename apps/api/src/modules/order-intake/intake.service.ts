import { Injectable, OnModuleInit, OnModuleDestroy, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Database } from '../../database/database';
import { ShopifyOrdersClient } from '../../integrations/shopify/shopify-orders.client';
import { OrderReviewService } from '../order-review/order-review.service';
import { DispatchService } from '../dispatch/dispatch.service';
import { Principal } from '../auth/auth.types';
import { requireOperations } from '../auth/auth.guard';
import { intakeDecision, validShopifySignature } from './intake.policy';

@Injectable()
export class IntakeService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(private readonly db: Database, private readonly shop: ShopifyOrdersClient, private readonly review: OrderReviewService, private readonly dispatch: DispatchService) {}
  onModuleInit() { this.timer = setInterval(() => { if (!this.running) this.running = this.tick().catch(() => {}).finally(() => { this.running = undefined; }); }, 10000); }
  async onModuleDestroy() { clearInterval(this.timer); await this.running; }
  async overview(user: Principal) {
    requireOperations(user);
    const settings = (await this.db.pool.query('SELECT * FROM shopify_intake_settings WHERE singleton')).rows[0];
    const jobs = (await this.db.pool.query('SELECT j.*,d.number FROM shopify_intake_jobs j LEFT JOIN delivery_orders d ON d.id=j.delivery_order_id WHERE j.shop_domain=$1 ORDER BY j.updated_at DESC LIMIT 100', [this.shop.catalog.domain()])).rows;
    const counts = (await this.db.pool.query('SELECT status,count(*)::integer AS count FROM shopify_intake_jobs WHERE shop_domain=$1 GROUP BY status', [this.shop.catalog.domain()])).rows;
    return { settings, jobs, counts, webhookConfigured: !!process.env.SHOPIFY_WEBHOOK_SECRET };
  }
  async configure(user: Principal, enabled: boolean, interval: number) {
    requireOperations(user);
    if (enabled && !(await this.shop.catalog.inspect()).development) throw new ServiceUnavailableException('Solo se admiten pedidos de prueba en tienda de desarrollo.');
    await this.db.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(42103019)');
      await client.query(`UPDATE shopify_intake_settings SET enabled=$1,interval_minutes=$2,processor_user_id=$3,shop_domain=$4,scanning=false,cursor=NULL,next_poll_at=clock_timestamp(),last_error=NULL WHERE singleton`, [enabled,interval,user.id,this.shop.catalog.domain()]);
      await client.query('INSERT INTO shopify_intake_settings_audit(actor_id,enabled,interval_minutes,shop_domain) VALUES($1,$2,$3,$4)',[user.id,enabled,interval,this.shop.catalog.domain()]);
    });
    return this.overview(user);
  }
  async rescan(user: Principal) {
    requireOperations(user);
    await this.db.pool.query('UPDATE shopify_intake_settings SET next_poll_at=clock_timestamp() WHERE singleton');
    await this.db.pool.query("UPDATE shopify_intake_jobs SET next_attempt_at=clock_timestamp() WHERE shop_domain=$1 AND status IN ('queued','failed','awaiting_data')", [this.shop.catalog.domain()]);
    return this.overview(user);
  }
  async receive(raw: Buffer | undefined, signature: string, domain: string, topic: string, eventId: string) {
    const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
    if (!secret) throw new ServiceUnavailableException('Receptor pendiente de configuración.');
    if (!raw || !validShopifySignature(raw,signature,secret) || domain !== this.shop.catalog.domain() || topic !== 'orders/paid' || !/^[a-zA-Z0-9-]{16,100}$/.test(eventId)) throw new UnauthorizedException();
    let payload: any;
    try { payload = JSON.parse(raw.toString('utf8')); } catch { throw new UnauthorizedException(); }
    const gid = payload.admin_graphql_api_id ?? (Number.isSafeInteger(payload.id) && payload.id > 0 ? `gid://shopify/Order/${payload.id}` : '');
    if (!/^gid:\/\/shopify\/Order\/\d+$/.test(gid)) throw new UnauthorizedException();
    await this.db.transaction(async client => {
      const event = await client.query('INSERT INTO shopify_intake_events(shop_domain,event_id,topic,body_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING event_id', [domain,eventId,topic,createHash('sha256').update(raw).digest('hex')]);
      if (event.rowCount) await client.query(`INSERT INTO shopify_intake_jobs(shop_domain,order_gid) VALUES($1,$2) ON CONFLICT(shop_domain,order_gid) DO UPDATE SET status='queued',next_attempt_at=clock_timestamp() WHERE shopify_intake_jobs.status='ignored'`, [domain,gid]);
    });
    return { received: true };
  }
  async tick() {
    const lock = await this.db.pool.connect();
    let acquired = false;
    try {
      acquired = (await lock.query('SELECT pg_try_advisory_lock(42103019) AS acquired')).rows[0].acquired;
      if (!acquired) return;
      const settings = (await lock.query('SELECT *,next_poll_at<=clock_timestamp() AS due FROM shopify_intake_settings WHERE singleton')).rows[0];
      if (!settings?.enabled) return;
      const actor = (await lock.query("SELECT id,display_name FROM auth_users WHERE id=$1 AND enabled AND role='operations'", [settings.processor_user_id])).rows[0];
      if (!actor || settings.shop_domain !== this.shop.catalog.domain()) {
        await lock.query("UPDATE shopify_intake_settings SET last_error='Revisar usuario de operación o tienda; guardar configuración nuevamente.' WHERE singleton"); return;
      }
      const user: Principal = { id:actor.id,displayName:actor.display_name,role:'operations',sellerId:null,sellerName:null };
      if (settings.due) {
        try {
          if (!(await this.shop.catalog.inspect()).development) throw new Error();
          const page = await this.shop.discoverPage(settings.scanning ? settings.cursor : null);
          await this.db.transaction(async client => {
            for (const gid of page.ids) await client.query(`INSERT INTO shopify_intake_jobs(shop_domain,order_gid) VALUES($1,$2) ON CONFLICT(shop_domain,order_gid) DO UPDATE SET status='queued',next_attempt_at=clock_timestamp() WHERE shopify_intake_jobs.status='ignored'`, [settings.shop_domain,gid]);
            await client.query(`UPDATE shopify_intake_settings SET scanning=$1,cursor=$2,next_poll_at=clock_timestamp()+($3::integer*interval '1 second'),last_success_at=CASE WHEN $1 THEN last_success_at ELSE clock_timestamp() END,last_error=NULL WHERE singleton`, [page.hasNextPage,page.cursor,page.hasNextPage?0:settings.interval_minutes*60]);
          });
        } catch {
          await lock.query("UPDATE shopify_intake_settings SET scanning=false,cursor=NULL,last_error='No se pudo completar la consulta Shopify; se reiniciará el recorrido sin duplicar pedidos.',next_poll_at=clock_timestamp()+interval '1 minute' WHERE singleton");
        }
      }
      const jobs = (await lock.query("SELECT * FROM shopify_intake_jobs WHERE shop_domain=$1 AND status IN ('queued','awaiting_data','failed') AND next_attempt_at<=clock_timestamp() ORDER BY next_attempt_at,created_at LIMIT 5", [settings.shop_domain])).rows;
      for (const job of jobs) {
        try {
          const previous = (await lock.query('SELECT id FROM delivery_orders WHERE store_key=$1 AND external_id=$2', [job.shop_domain,job.order_gid])).rows[0];
          if (previous) { await this.finish(job.id,'routed','Pedido ya registrado; sin duplicar ofertas.',previous.id); continue; }
          const snapshot = await this.review.capture(user,job.order_gid);
          const evidence = await this.review.evaluate(user,snapshot.id);
          const decision = intakeDecision(evidence);
          if (decision === 'ignored') { await this.finish(job.id,'ignored','Pedido no elegible: debe estar pagado, sin cancelar y sin preparar.'); continue; }
          if (decision === 'awaiting_data') { await this.finish(job.id,'awaiting_data','Faltan equivalencias o históricos de sellers activos con NIT.'); continue; }
          const result = await this.dispatch.createReviewedOrder(evidence.id,user.id,true);
          await this.finish(job.id,'routed','Búsqueda iniciada o pedido previamente registrado.',result.orderId);
        } catch { await this.finish(job.id,'failed','No se pudo procesar; se reintentará. Revisar conexión, datos y límites del piloto.'); }
      }
    } finally { try { if (acquired) await lock.query('SELECT pg_advisory_unlock(42103019)'); } finally { lock.release(); } }
  }
  private async finish(id: string,status: string,message: string,orderId: string|null = null) {
    await this.db.pool.query(`UPDATE shopify_intake_jobs SET status=$2,message=$3,delivery_order_id=$4,attempts=attempts+1,updated_at=clock_timestamp(),next_attempt_at=clock_timestamp()+interval '5 minutes' WHERE id=$1`, [id,status,message,orderId]);
  }
}
