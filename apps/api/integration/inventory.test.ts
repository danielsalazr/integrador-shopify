import 'reflect-metadata';
import { after,before,describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Database } from '../src/database/database';
import { migrate } from '../src/database/migrate';
import { InventoryService } from '../src/modules/inventory/inventory.service';
import { InventoryWorker } from '../src/workers/inventory.worker';
import { Principal } from '../src/modules/auth/auth.types';
const user:Principal={id:'ops-ficticio',displayName:'Operación ficticia',role:'operations',sellerId:null,sellerName:null};
const location='gid://shopify/Location/1',domain='inventory-test.myshopify.com';
const mapping={itemId:1,sku:'000123',extension1Code:'01',extension2Code:'00002',unitCode:'UND',variantId:'variant-1',inventoryItemId:'inventory-1'};
describe('Sincronización durable de inventario por grupo',()=>{
  let db:Database,service:InventoryService,worker:InventoryWorker;let remote=0,writes=0,lost=false,development=true,captures=0;
  let sourceBaseUrl='http://127.0.0.1:9001';
  const prepare=()=>service.preview(user,randomUUID());
  const configure=async(overrides:object={})=>service.configure(user,{revision:(await service.settings()).revision,warehouseGroup:'TOC',locationId:location,quantityRule:'stock_minus_committed',undConfirmed:true,missingAsZero:false,enabled:false,intervalMinutes:15,...overrides});
  before(async()=>{
    const url=new URL(process.env.TEST_DATABASE_URL!);assert.equal(url.pathname,'/eka_integrator_test');assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));process.env.DATABASE_URL=url.toString();
    db=new Database();await migrate(db);await db.pool.query('TRUNCATE inventory_runs,inventory_audit,catalog_products CASCADE');await db.pool.query("UPDATE inventory_settings SET revision=1,warehouse_group='TOC',location_id=NULL,quantity_rule='pending',und_confirmed=false,enabled=false");
    await db.pool.query('INSERT INTO catalog_products(shop_domain,item_id,product_id,payload_hash,variants) VALUES($1,1,$2,$3,$4)',[domain,'product-1','hash',JSON.stringify([mapping])]);
    const erp={get sourceBaseUrl(){return sourceBaseUrl;},snapshot:async(group:string)=>{captures++;assert.ok(['TOC','OTHER'].includes(group));return {date:'2026-11-09',capturedAt:new Date().toISOString(),rows:[{itemBarcode:'000123',idItem:1,ext1:'01',ext2:'00002',warehouse:'001',quantityStock1:10,quantityCommitted1:2,quantityOutstanding1:1}]};}};
    const shop={catalog:{domain:()=>domain,version:()=> '2026-07',inspect:async()=>({development,canRead:true,canWrite:true})},locations:async()=>[{id:location}],level:async()=>remote,set:async(_mapping:any,_location:string,desired:number,expected:number)=>{assert.equal(remote,expected);writes++;remote=desired;if(lost){lost=false;throw new Error('Respuesta perdida ficticia');}}};
    service=new InventoryService(db,erp as any,shop as any);worker=new InventoryWorker(db,service);
  });
  after(async()=>{await worker?.onModuleDestroy();await db?.close();});
  it('persiste confirmaciones específicas de UND y del comportamiento del reporte',async()=>{
    await configure({missingAsZero:true});const settings=await service.settings();
    assert.equal(settings.und_confirmed,true);assert.equal(settings.missing_as_zero,true);
    await configure({undConfirmed:false,missingAsZero:false});
  });
  it('bloquea sellers y publica solo con cantidad, unidades y ubicación confirmadas',async()=>{
    await assert.rejects(()=>service.overview({...user,role:'seller'}));
    const initial=await prepare();assert.equal(initial.entries[0].state,'blocked');assert.equal(writes,0);
    await assert.rejects(()=>service.execute(user,initial.id,domain));
    await assert.rejects(()=>configure({quantityRule:'pending',enabled:true}));
    await configure();
  });
  it('captura sin escribir, publica neto una vez y persiste evidencias',async()=>{
    const run=await prepare();assert.equal(run.entries[0].desired,8);assert.equal(run.entries[0].expected,0);assert.equal(writes,0);
    await service.execute(user,run.id,domain);await worker.pump();assert.equal((await service.detail(user,run.id)).state,'succeeded');assert.equal(remote,8);assert.equal(writes,1);
    await service.execute(user,run.id,domain);await worker.pump();assert.equal(writes,1);
    assert.ok((await db.pool.query("SELECT 1 FROM inventory_audit WHERE run_id=$1 AND event='write_attempt'",[run.id])).rowCount);
  });
  it('no sobrescribe ventas posteriores a la captura ni vuelve a publicar cantidades iguales',async()=>{
    const same=await prepare();await service.execute(user,same.id,domain);await worker.pump();assert.equal(writes,1);assert.equal((await service.detail(user,same.id)).entries[0].state,'unchanged');
    const run=await prepare();remote=6;await service.execute(user,run.id,domain);await worker.pump();assert.equal(remote,6);assert.equal(writes,1);assert.equal((await service.detail(user,run.id)).entries[0].state,'conflict');
  });
  it('un resultado ambiguo bloquea ciclos y se concilia sin repetir escritura',async()=>{
    const run=await prepare();lost=true;await service.execute(user,run.id,domain);await worker.pump();assert.equal((await service.detail(user,run.id)).state,'uncertain');assert.equal(writes,2);
    const other=await prepare();await assert.rejects(()=>service.execute(user,other.id,domain));await assert.rejects(()=>configure({warehouseGroup:'OTHER'}));
    await worker.pump();assert.equal(writes,2);await service.reconcile(user,run.id);assert.equal((await service.detail(user,run.id)).state,'succeeded');assert.equal(writes,2);
  });
  it('invalida capturas al cambiar grupo, expirar o usar un destino no autorizado',async()=>{
    const run=await prepare();await configure({warehouseGroup:'OTHER'});await assert.rejects(()=>service.execute(user,run.id,domain));
    const old=await prepare();await db.pool.query("UPDATE inventory_runs SET captured_at=clock_timestamp()-interval '6 minutes' WHERE id=$1",[old.id]);await assert.rejects(()=>service.execute(user,old.id,domain));
    const next=await prepare();development=false;await assert.rejects(()=>service.execute(user,next.id,domain));development=true;
    await assert.rejects(()=>service.execute(user,next.id,'otra.myshopify.com'));
  });
  it('programa una captura por intervalo, respeta desactivación y recupera reinicios',async()=>{
    const previous=captures;await worker.pump();assert.equal(captures,previous);
    await configure({enabled:true});await db.pool.query("UPDATE inventory_settings SET next_run_at=clock_timestamp()-interval '1 minute'");
    await worker.pump();assert.equal(captures,previous+1);await worker.pump();await worker.pump();assert.equal(captures,previous+1);
    await configure({enabled:false});
    const run=await prepare();await service.execute(user,run.id,domain);await db.pool.query("UPDATE inventory_runs SET state='running' WHERE id=$1",[run.id]);await db.pool.query("UPDATE inventory_entries SET state='writing' WHERE run_id=$1",[run.id]);
    const recovered=new InventoryWorker(db,service);await recovered.pump();assert.equal((await service.detail(user,run.id)).state,'uncertain');await service.reconcile(user,run.id);await recovered.onModuleDestroy();
  });
  it('conserva la fuente de la captura y bloquea publicaciones tras cambiar de ambiente',async()=>{
    const run=await prepare();assert.equal(run.settings.sourceBaseUrl,'http://127.0.0.1:9001');const count=writes;
    sourceBaseUrl='http://127.0.0.1:9003';await assert.rejects(()=>service.execute(user,run.id,domain));
    await db.pool.query("UPDATE inventory_runs SET state='queued' WHERE id=$1",[run.id]);await service.process(run.id);assert.equal(writes,count);
    sourceBaseUrl='http://127.0.0.1:9001';
  });
});
