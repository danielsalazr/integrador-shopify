import { BadGatewayException,ConflictException,Injectable,NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Database } from '../../database/database';
import { ShopifyOrdersClient } from '../../integrations/shopify/shopify-orders.client';
import { requireOperations } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { evaluateOrderSeller,matchOrderLines } from './order-review.policy';
import { DispatchService } from '../dispatch/dispatch.service';
@Injectable()
export class OrderReviewService {
  constructor(private readonly db:Database,private readonly shop:ShopifyOrdersClient){}
  async start(user: Principal, snapshotId: string) {
    requireOperations(user);
    const previous = await this.snapshot(user, snapshotId);
    const fresh = await this.capture(user, previous.data.id);
    const review = await this.evaluate(user, fresh.id);
    return new DispatchService(this.db).createReviewedOrder(review.id, user.id);
  }
  async overview(user:Principal){
    requireOperations(user);
    return {domain:this.shop.catalog.domain(),snapshots:(await this.db.pool.query('SELECT id,data->>\'name\' AS name,captured_at FROM shopify_order_snapshots WHERE shop_domain=$1 ORDER BY captured_at DESC LIMIT 20',[this.shop.catalog.domain()])).rows,reviews:(await this.db.pool.query('SELECT r.id,r.created_at,s.data->>\'name\' AS name FROM shopify_candidate_reviews r JOIN shopify_order_snapshots s ON s.id=r.snapshot_id WHERE s.shop_domain=$1 ORDER BY r.created_at DESC LIMIT 20',[this.shop.catalog.domain()])).rows};
  }
  async recent(user:Principal){requireOperations(user);try{return await this.shop.recent();}catch{throw new BadGatewayException('No se pudieron consultar pedidos Shopify. Revisar conexión y permiso read_orders.');}}
  async capture(user:Principal,id:string){
    requireOperations(user);let data;
    try{const store=await this.shop.catalog.inspect();if(!store.development)throw new Error();data=await this.shop.read(id);}catch{throw new BadGatewayException('No se pudo capturar un pedido completo de prueba en la tienda de desarrollo. No se importaron líneas parciales.');}
    const domain=this.shop.catalog.domain(),hash=createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const result=await this.db.pool.query('INSERT INTO shopify_order_snapshots(shop_domain,order_gid,payload_hash,data,captured_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(shop_domain,order_gid,payload_hash) DO NOTHING RETURNING id',[domain,id,hash,JSON.stringify(data),user.id]);
    const saved = result.rows[0] ?? (await this.db.pool.query('SELECT id FROM shopify_order_snapshots WHERE shop_domain=$1 AND order_gid=$2 AND payload_hash=$3', [domain,id,hash])).rows[0];
    return this.snapshot(user,saved.id);
  }
  async snapshot(user:Principal,id:string){
    requireOperations(user);const row=(await this.db.pool.query('SELECT id,data,captured_at FROM shopify_order_snapshots WHERE id=$1 AND shop_domain=$2',[id,this.shop.catalog.domain()])).rows[0];
    if(!row)throw new NotFoundException('Captura no disponible en esta tienda.');
    return row;
  }
  async evaluate(user:Principal,id:string){
    requireOperations(user);
    return this.db.transaction(async client=>{
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const snapshot=(await client.query('SELECT * FROM shopify_order_snapshots WHERE id=$1 AND shop_domain=$2',[id,this.shop.catalog.domain()])).rows[0];
      if(!snapshot)throw new NotFoundException('Captura no disponible.');
      const order=snapshot.data;
      const catalog=(await client.query('SELECT variants FROM catalog_products WHERE shop_domain=$1',[snapshot.shop_domain])).rows.flatMap(row=>row.variants);
      const lines=matchOrderLines(order.lines,catalog);
      const sellers=(await client.query('SELECT id,name,active,siesa_customer_nit IS NOT NULL AS has_identity FROM sellers ORDER BY name')).rows;
      const orderUsable=order.test===true && !order.cancelledAt && order.displayFinancialStatus==='PAID' && order.displayFulfillmentStatus==='UNFULFILLED';
      const results=[];
      for(const seller of sellers){
        const history=(await client.query('SELECT id,source_hash,query_hash,captured_at,variant_count FROM simulation_histories WHERE seller_id=$1 ORDER BY imported_at DESC,id DESC LIMIT 1',[seller.id])).rows[0];
        const refs=history?(await client.query('SELECT item_id AS "itemId",extension1_code AS "extension1Code",extension2_code AS "extension2Code" FROM simulation_history_references WHERE history_id=$1',[history.id])).rows:null;
        results.push({seller:{id:seller.id,name:seller.name,active:seller.active,hasIdentity:seller.has_identity},history:history?{id:history.id,capturedAt:history.captured_at,variantCount:history.variant_count,sourceHash:history.source_hash,queryHash:history.query_hash,source:'manual_lab'}:null,...evaluateOrderSeller(lines,refs,seller.active && seller.has_identity,!!orderUsable)});
      }
      const evidence={order:{...order,domain:snapshot.shop_domain,snapshotId:id,capturedAt:snapshot.captured_at},orderUsable:!!orderUsable,matchedLines:lines,results,scope:{company:'1',operationCenter:'001',months:6},warnings:['Validación histórica provisional; no confirma existencias del seller.','Histórico consolidado importado desde laboratorio; endpoint Conecta completo pendiente.','Reglas temporales/documentales y unidad histórica pendientes de validar.','El resultado pertenece a esta captura; recapturar si Shopify cambia el pedido.'],assignmentChanged:false};
      const saved=(await client.query('INSERT INTO shopify_candidate_reviews(snapshot_id,actor_id,evidence) VALUES($1,$2,$3) RETURNING id,created_at',[id,user.id,JSON.stringify(evidence)])).rows[0];
      return {...saved,...evidence};
    });
  }
  async detail(user:Principal,id:string){
    requireOperations(user);const row=(await this.db.pool.query('SELECT r.id,r.created_at,r.evidence FROM shopify_candidate_reviews r JOIN shopify_order_snapshots s ON s.id=r.snapshot_id WHERE r.id=$1 AND s.shop_domain=$2',[id,this.shop.catalog.domain()])).rows[0];
    if(!row)throw new NotFoundException('Validación no disponible.');return {id:row.id,created_at:row.created_at,...row.evidence};
  }
}
