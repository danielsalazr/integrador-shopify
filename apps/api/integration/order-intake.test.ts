import 'reflect-metadata';
import { before,after,describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Database } from '../src/database/database';
import { migrate } from '../src/database/migrate';
import { AuthService } from '../src/modules/auth/auth.service';
import { OrderReviewService } from '../src/modules/order-review/order-review.service';
import { SimulationService } from '../src/modules/simulation/simulation.service';
import { DispatchService } from '../src/modules/dispatch/dispatch.service';
import { IntakeService } from '../src/modules/order-intake/intake.service';
import { Test } from '@nestjs/testing';
import { ShopifyWebhookController } from '../src/modules/order-intake/intake.controller';

describe('Recepción durable Shopify con recuperación',()=>{
  let db:Database,service:IntakeService,user:any,dispatch:DispatchService;
  let fail=false,pages=0;
  const domain='intake-test.myshopify.com';
  const mapping={itemId:884,extension1Code:'012',extension2Code:'00001',unitCode:'UND',sku:'fake-sku',variantId:'variant-1',inventoryItemId:'inventory-1'};
  const order=(id:string)=>({id,name:'#TEST',test:true,updatedAt:'2026-11-23',cancelledAt:null,displayFinancialStatus:'PAID',displayFulfillmentStatus:'UNFULFILLED',totalPriceSet:{shopMoney:{amount:'1000',currencyCode:'COP'}},lines:[{id:'line-1',sku:'fake-sku',variantId:'variant-1',inventoryItemId:'inventory-1',quantity:2}]});
  const shop:any={catalog:{domain:()=>domain,inspect:async()=>({development:true})},read:async(id:string)=>{if(fail)throw new Error('fake');return order(id);},discoverPage:async(cursor:string|null)=>{pages++;return cursor?{ids:['gid://shopify/Order/2'],hasNextPage:false,cursor:null}:{ids:['gid://shopify/Order/1'],hasNextPage:true,cursor:'page-2'};}};
  const job=async(id:string)=>(await db.pool.query('SELECT * FROM shopify_intake_jobs WHERE order_gid=$1',[id])).rows[0];
  before(async()=>{
    const url=new URL(process.env.TEST_DATABASE_URL!);assert.equal(url.pathname,'/eka_integrator_test');assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));process.env.DATABASE_URL=url.toString();
    db=new Database();await migrate(db);
    await db.pool.query('TRUNCATE auth_users,sellers,delivery_orders,catalog_products,shopify_intake_events,shopify_intake_jobs CASCADE');
    await db.pool.query("UPDATE shopify_intake_settings SET enabled=false,processor_user_id=NULL,scanning=false,cursor=NULL");
    await db.pool.query("INSERT INTO sellers(id,name,siesa_customer_nit) VALUES('seller-intake','Mayorista ficticio','FICTICIO-INTAKE')");
    const auth=new AuthService(db);await auth.createLocalAccount({email:'intake@example.test',displayName:'Operación ficticia',role:'operations',password:'Intake-ficticio-2026'});
    user=(await auth.login('intake@example.test','Intake-ficticio-2026','127.0.0.1',null)).user;
    await db.pool.query('INSERT INTO catalog_products(shop_domain,item_id,product_id,payload_hash,variants) VALUES($1,884,$2,$3,$4)',[domain,'product-1','hash',JSON.stringify([mapping])]);
    dispatch=new DispatchService(db);service=new IntakeService(db,shop,new OrderReviewService(db,shop),dispatch);
    process.env.SHOPIFY_WEBHOOK_SECRET='ficticio-intake';
  });
  after(async()=>{delete process.env.SHOPIFY_WEBHOOK_SECRET;await db?.close();});
  it('persiste y deduplica webhooks antes de procesar; rechaza firmas o tiendas falsas',async()=>{
    const raw=Buffer.from(JSON.stringify({id:1})),signature=createHmac('sha256','ficticio-intake').update(raw).digest('base64');
    await assert.rejects(()=>service.receive(raw,'invalid',domain,'orders/paid','test-webhook-0001'));
    await assert.rejects(()=>service.receive(raw,signature,'otra.myshopify.com','orders/paid','test-webhook-0001'));
    await service.receive(raw,signature,domain,'orders/paid','test-webhook-0001');await service.receive(raw,signature,domain,'orders/paid','test-webhook-0001');
    assert.equal((await job('gid://shopify/Order/1')).status,'queued');
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM shopify_intake_events')).rows[0].count),1);
    await service.tick();assert.equal(pages,0);
  });
  it('activa consulta, conserva paginación y bloquea pedidos sin histórico',async()=>{
    await service.configure(user,true,5);await service.tick();
    assert.equal((await job('gid://shopify/Order/1')).status,'awaiting_data');
    assert.equal((await service.overview(user)).settings.cursor,'page-2');
    await service.tick();assert.ok(await job('gid://shopify/Order/2'));
    assert.ok((await service.overview(user)).settings.last_success_at);
  });
  it('HTTP verifica el cuerpo original y confirma únicamente después de guardar',async()=>{
    const module=await Test.createTestingModule({controllers:[ShopifyWebhookController],providers:[{provide:IntakeService,useValue:{receive:service.receive.bind(service)}}]}).compile();
    const app=module.createNestApplication({rawBody:true,logger:false});await app.listen(0,'127.0.0.1');
    try {
      const raw='{ "id": 2 }',signature=createHmac('sha256','ficticio-intake').update(raw).digest('base64');
      const url=`${await app.getUrl()}/webhooks/shopify/orders-paid`;
      const headers={'Content-Type':'application/json','X-Shopify-Hmac-Sha256':signature,'X-Shopify-Shop-Domain':domain,'X-Shopify-Topic':'orders/paid','X-Shopify-Webhook-Id':'test-webhook-http-0002'};
      assert.equal((await fetch(url,{method:'POST',headers,body:raw})).status,200);
      assert.ok(await job('gid://shopify/Order/2'));
      assert.equal((await fetch(url,{method:'POST',headers,body:'{"id":2}'})).status,401);
    } finally { await app.close(); }
  });
  it('reintenta después de fallar y crea una sola oferta incluso con dos workers',async()=>{
    const history=Buffer.from(JSON.stringify({truncated:false,source:{query:'purchase-history',queryHash:'a'.repeat(64),capturedAt:new Date().toISOString(),company:'1',operationCenter:'001',months:6},rows:[{customerNit:'FICTICIO-INTAKE',itemId:884,idExt1:'012',idExt2:'00001',quantityClass511:1,quantityClass517:0,lastDateClass511:'2026-11-01'}]}));
    await new SimulationService(db).importHistory(user,'seller-intake',history);
    fail=true;await service.rescan(user);await service.tick();assert.equal((await job('gid://shopify/Order/1')).status,'failed');
    fail=false;await service.rescan(user);await Promise.all([service.tick(),service.tick()]);
    const saved=await job('gid://shopify/Order/1');assert.equal(saved.status,'routed');
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM delivery_offers WHERE order_id=$1',[saved.delivery_order_id])).rows[0].count),1);
    // Simula caída después del commit de asignación y antes del cierre del job.
    await db.pool.query("UPDATE shopify_intake_jobs SET status='queued',delivery_order_id=NULL,next_attempt_at=clock_timestamp() WHERE id=$1",[saved.id]);
    await service.tick();assert.equal((await job(saved.order_gid)).delivery_order_id,saved.delivery_order_id);
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM delivery_offers WHERE order_id=$1',[saved.delivery_order_id])).rows[0].count),1);
  });
  it('sin candidatos y con datos completos conserva plazo y luego pasa a EKA',async()=>{
    await db.pool.query('UPDATE sellers SET active=false');
    await db.pool.query('INSERT INTO shopify_intake_jobs(shop_domain,order_gid) VALUES($1,$2)',[domain,'gid://shopify/Order/3']);
    await service.tick();const saved=await job('gid://shopify/Order/3');assert.equal(saved.status,'routed');
    await db.pool.query("UPDATE delivery_orders SET created_at=clock_timestamp()-interval '3 hours',search_expires_at=clock_timestamp()-interval '1 hour' WHERE id=$1",[saved.delivery_order_id]);
    await db.pool.query("UPDATE dispatch_tasks SET due_at=clock_timestamp()-interval '1 second' WHERE order_id=$1",[saved.delivery_order_id]);
    for(const task of (await db.pool.query('SELECT id FROM dispatch_tasks WHERE order_id=$1 AND completed_at IS NULL',[saved.delivery_order_id])).rows)await dispatch.processTask(task.id);
    assert.equal((await db.pool.query('SELECT status FROM delivery_orders WHERE id=$1',[saved.delivery_order_id])).rows[0].status,'in_house');
  });
  it('usuario deshabilitado pausa procesamiento con advertencia visible',async()=>{
    await db.pool.query('UPDATE auth_users SET enabled=false WHERE id=$1',[user.id]);const before=pages;await service.rescan(user);await service.tick();assert.equal(pages,before);assert.match((await service.overview(user)).settings.last_error,/usuario/);
    await service.configure(user,false,10);
  });
});
