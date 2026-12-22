import 'reflect-metadata';
import { before,after,describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { INestApplication,ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Database } from '../src/database/database';
import { migrate } from '../src/database/migrate';
import { seedSellers } from '../src/database/seed';
import { AuthService } from '../src/modules/auth/auth.service';
import { SimulationService } from '../src/modules/simulation/simulation.service';
import { OrderReviewService } from '../src/modules/order-review/order-review.service';
import { OrderReviewController } from '../src/modules/order-review/order-review.controller';
import { ShopifyOrdersClient } from '../src/integrations/shopify/shopify-orders.client';
import { SafeErrorFilter } from '../src/common/safe-error.filter';
import { DispatchService } from '../src/modules/dispatch/dispatch.service';
describe('Pedidos reales aislados del motor de ofertas',()=>{
  let db:Database,app:INestApplication,service:OrderReviewService,simulation:SimulationService,ops:any,seller:any,base:string,snapshot:any,beforeState:any;
  const mapping={itemId:884,extension1Code:'9999',extension2Code:'00002',unitCode:'UND',sku:'000123',variantId:'variant-1',inventoryItemId:'inventory-1'};
  const order={id:'gid://shopify/Order/1',name:'#TEST',test:true,updatedAt:'2026-11-09',cancelledAt:null,displayFinancialStatus:'PAID',displayFulfillmentStatus:'UNFULFILLED',totalPriceSet:{shopMoney:{amount:'1000.00',currencyCode:'COP'}},lines:[{id:'line-1',sku:'000123',variantId:'variant-1',inventoryItemId:'inventory-1',quantity:99}]};
  const state=async()=>(await db.pool.query('SELECT (SELECT count(*) FROM delivery_orders) AS orders,(SELECT count(*) FROM delivery_offers) AS offers,(SELECT count(*) FROM dispatch_tasks) AS tasks')).rows[0];
  const post=(session:any,body:object)=>({method:'POST',headers:{Cookie:`eka_session=${session.token}`,Origin:'http://127.0.0.1:4210','X-CSRF-Token':session.csrfToken,'Content-Type':'application/json'},body:JSON.stringify(body)});
  before(async()=>{
    const url=new URL(process.env.TEST_DATABASE_URL!);assert.equal(url.pathname,'/eka_integrator_test');assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));process.env.DATABASE_URL=url.toString();process.env.LOCAL_DEMO_MODE='true';process.env.NODE_ENV='test';
    db=new Database();await migrate(db);await db.pool.query('TRUNCATE auth_users,auth_login_limits,sellers,delivery_orders,catalog_products RESTART IDENTITY CASCADE');await seedSellers(db);await db.pool.query("UPDATE sellers SET siesa_customer_nit='FICTICIO-ORDER' WHERE id='seller-demo'");
    const shop={catalog:{domain:()=> 'orders-test.myshopify.com',inspect:async()=>({development:true})},recent:async()=>({orders:[order]}),read:async()=>structuredClone(order)};
    const module=await Test.createTestingModule({controllers:[OrderReviewController],providers:[{provide:Database,useValue:db},{provide:ShopifyOrdersClient,useValue:shop},OrderReviewService,SimulationService,AuthService]}).compile();
    service=module.get(OrderReviewService);simulation=module.get(SimulationService);const auth=module.get(AuthService),password='Pedidos-ficticios-2026';
    await auth.createLocalAccount({email:'ops@example.test',displayName:'Operación ficticia',role:'operations',password});await auth.createLocalAccount({email:'seller@example.test',displayName:'Seller ficticio',role:'seller',sellerId:'seller-demo',password});ops=await auth.login('ops@example.test',password,'127.0.0.1',null);seller=await auth.login('seller@example.test',password,'127.0.0.1',null);
    await db.pool.query('INSERT INTO catalog_products(shop_domain,item_id,product_id,payload_hash,variants) VALUES($1,884,$2,$3,$4)',['orders-test.myshopify.com','product-1','hash',JSON.stringify([mapping])]);
    app=module.createNestApplication();app.setGlobalPrefix('api');app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));app.useGlobalFilters(new SafeErrorFilter());await app.listen(0,'127.0.0.1');base=`${await app.getUrl()}/api/operations/shopify-orders`;beforeState=await state();
  });
  after(async()=>{await app?.close();});
  it('exige sesión, operación, CSRF e identificadores válidos',async()=>{
    assert.equal((await fetch(base)).status,401);assert.equal((await fetch(base,{headers:{Cookie:`eka_session=${seller.token}`}})).status,403);
    const noCsrf=post(ops,{orderId:order.id});delete (noCsrf.headers as any)['X-CSRF-Token'];assert.equal((await fetch(`${base}/capture`,noCsrf)).status,403);
    assert.equal((await fetch(`${base}/capture`,post(ops,{orderId:'incorrecto'}))).status,400);
  });
  it('captura idempotente y evalúa incompleto cuando no hay histórico',async()=>{
    snapshot=await service.capture(ops.user,order.id);assert.equal((await service.capture(ops.user,order.id)).id,snapshot.id);
    const result=await service.evaluate(ops.user,snapshot.id);assert.ok(result.results.every((row:any)=>row.outcome==='incomplete'));assert.equal(result.assignmentChanged,false);
  });
  it('compara histórico completo por seller y conserva evidencia al cambiar la muestra',async()=>{
    const history=(rows:any[])=>Buffer.from(JSON.stringify({truncated:false,source:{query:'purchase-history',queryHash:'a'.repeat(64),capturedAt:new Date().toISOString(),company:'1',operationCenter:'001',months:6},rows:rows.map(row=>({customerNit:'FICTICIO-ORDER',quantityClass511:1,quantityClass517:0,lastDateClass511:'2026-11-01',...row}))}));
    await simulation.importHistory(ops.user,'seller-demo',history([]));const missing=await service.evaluate(ops.user,snapshot.id);assert.equal(missing.results.find((row:any)=>row.seller.id==='seller-demo')!.outcome,'missing_references');
    await simulation.importHistory(ops.user,'seller-demo',history([{itemId:884,idExt1:'9999',idExt2:'00002'}]));const match=await service.evaluate(ops.user,snapshot.id);assert.equal(match.results.find((row:any)=>row.seller.id==='seller-demo')!.outcome,'candidate');
    assert.equal((await service.detail(ops.user,missing.id)).results.find((row:any)=>row.seller.id==='seller-demo').outcome,'missing_references');
  });
  it('no modifica pedidos/ofertas/tareas y rechaza acceso a capturas de otra tienda',async()=>{
    assert.deepEqual(await state(),beforeState);await db.pool.query("UPDATE shopify_order_snapshots SET shop_domain='otra.myshopify.com' WHERE id=$1",[snapshot.id]);await assert.rejects(()=>service.evaluate(ops.user,snapshot.id));
  });
  it('inicia una única oferta histórica y permite aceptar solo al seller candidato', async () => {
    const fresh = await service.capture(ops.user, order.id);
    const started = await Promise.all([service.start(ops.user, fresh.id), service.start(ops.user, fresh.id)]);
    assert.equal(started[0].orderId, started[1].orderId);
    assert.equal(started.filter(row => row.replayed).length, 1);
    const dispatch = new DispatchService(db);
    const snapshot = await dispatch.snapshot('seller-demo');
    const offered: any = snapshot.orders.find((row: any) => row.id === started[0].orderId);
    assert.equal(offered.status, 'offered');
    assert.equal(offered.lines[0].quantity, 99);
    assert.ok(offered.offerExpiresAt - snapshot.serverNow <= 20 * 60000);
    assert.equal((await dispatch.acceptOffer(offered.offerId, 'seller-b')).accepted, false);
    assert.equal((await dispatch.acceptOffer(offered.offerId, 'seller-demo')).accepted, true);
    assert.equal((await dispatch.acceptOffer(offered.offerId, 'seller-demo')).replayed, true);
    const audit = await db.pool.query("SELECT count(*) FROM delivery_offers WHERE order_id=$1", [started[0].orderId]);
    assert.equal(Number(audit.rows[0].count), 1);
  });
});
