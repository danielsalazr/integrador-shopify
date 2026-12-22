import "reflect-metadata";
import { before,after,describe,it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { seedSellers } from "../src/database/seed";
import { AuthService } from "../src/modules/auth/auth.service";
import { EkaOrdersService } from "../src/modules/eka-orders/eka-orders.service";
import { EkaOrdersWorker } from "../src/workers/eka-orders.worker";
import { SiesaOrdersService } from "../src/modules/siesa-orders/siesa-orders.service";
import { QA_ORDER_URL } from "../src/integrations/conekta/conekta-orders.client";
import { OutboundService } from "../src/modules/siesa-outbound/outbound.service";
describe("Gestión EKA y consulta periódica de solo lectura",()=>{
  let db:Database,eka:EkaOrdersService,ops:any,orderId:string,assignedId:string,writes=0,reads=0,fail=false,committed=0,remitted=0;
  const previous=process.env.SIESA_ORDER_WAREHOUSE;
  const payload=()=>{const data=JSON.parse(readFileSync("test/fixtures/siesa-order.json","utf8"));data.Pedidos[0].f430_referencia="EKA-DEMO01";data["Movto Pedidos comercial"][0].f431_codigo_barras="DEMO-A";return data;};
  before(async()=>{
    const url=new URL(process.env.TEST_DATABASE_URL!);assert.equal(url.pathname,"/eka_integrator_test");assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname));
    process.env.DATABASE_URL=url.toString();process.env.SIESA_ORDER_WAREHOUSE="104";
    db=new Database();await migrate(db);await db.pool.query("TRUNCATE auth_users,sellers,delivery_orders RESTART IDENTITY CASCADE");await seedSellers(db);
    await db.pool.query("UPDATE eka_order_monitor_settings SET enabled=false,revision=1,interval_minutes=5 WHERE id=true");
    await db.pool.query("UPDATE inventory_settings SET warehouse_group='ECM' WHERE id=true");
    const auth=new AuthService(db);await auth.createLocalAccount({email:"eka-ops@example.test",displayName:"Operación ficticia",password:"Prueba-Gestion-EKA-2026!",role:"operations"});
    ops=(await auth.login("eka-ops@example.test","Prueba-Gestion-EKA-2026!","127.0.0.1",null)).user;
    orderId=(await db.pool.query("INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,status,created_at,search_expires_at) VALUES('test','EKA-DEMO','EKA-DEMO','Prueba',1100000,'fake','in_house',clock_timestamp()-interval '3 hours',clock_timestamp()-interval '1 hour') RETURNING id")).rows[0].id;
    assignedId=(await db.pool.query("INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,status,assigned_seller_id,search_expires_at) VALUES('test','SELLER-DEMO','SELLER-DEMO','Prueba',1100000,'fake','assigned','seller-demo',clock_timestamp()+interval '2 hours') RETURNING id")).rows[0].id;
    await db.pool.query("INSERT INTO delivery_order_lines(order_id,reference_key,name,quantity) VALUES($1,'DEMO-A','Variante ficticia',500)",[orderId]);
    const conekta={endpoint:()=>QA_ORDER_URL,configuration:()=>({}),send:async()=>{writes++;return {accepted:true,httpStatus:200,body:{codigo:0}};}};
    const sales=new SiesaOrdersService(db,conekta as any);
    const reader={configured:()=>{},byReference:async(reference:string)=>{reads++;if(fail)throw Error('NO_PERSISTIR');return [{f430_rowid:100,f430_id_cia:1,f430_id_co:"001",f430_id_tipo_docto:"PC ",f430_consec_docto:123,f430_ind_estado:2,f430_referencia:reference,
      f150_id:"104 ",f431_rowid:200,f120_id:38321,f121_id_ext1_detalle:"012",f121_id_ext2_detalle:"00001",f431_id_unidad_medida:"UND",f431_cant_pedida_base:500,f431_cant_comprometida_base:committed,f431_cant_remisionada_base:remitted,f431_cant_facturada_base:0,f431_fecha_entrega:"2026-11-13T00:00:00",f200_nit_pedido_fact:"NO_PERSISTIR"}];}};
    eka=new EkaOrdersService(db,sales,reader as any);
  });
  after(async()=>{if(previous===undefined)delete process.env.SIESA_ORDER_WAREHOUSE;else process.env.SIESA_ORDER_WAREHOUSE=previous;await db?.close();});
  it("separa gestión EKA, prepara la identificación y crea una sola venta en 104",async()=>{
    await assert.rejects(()=>eka.prepare({...ops,role:"seller"},orderId,payload()));
    await assert.rejects(()=>eka.prepare(ops,assignedId,payload()));
    const first=await eka.prepare(ops,orderId,payload());assert.equal((await eka.prepare(ops,orderId,payload())).sale_attempt_id,first.sale_attempt_id);
    const attempt=(await db.pool.query("SELECT payload FROM siesa_order_attempts WHERE id=$1",[first.sale_attempt_id])).rows[0];
    assert.ok(attempt.payload.Pedidos[0].f430_notas.startsWith("GESTION=EKA"));assert.equal(attempt.payload["Movto Pedidos comercial"][0].f431_id_bodega,"104");
    await Promise.all([eka.execute(ops,orderId,"EKA-DEMO01"),eka.execute(ops,orderId,"EKA-DEMO01")]);
    assert.equal(writes,1);const result=await eka.detail(ops,orderId);assert.equal(result.snapshot.state,"awaiting_commitment");
    assert.ok(!JSON.stringify(result.snapshot).includes("NO_PERSISTIR"));
    const panel=await eka.overview(ops);assert.equal(panel.availabilityGroup,"ECM");assert.equal(panel.orders.length,1);assert.equal(panel.orders[0].owner,"EKA");
    const outbound=new OutboundService(db,{} as any,{} as any);
    await assert.rejects(()=>outbound.preview(ops,first.sale_attempt_id,"commitment",{},true));assert.equal(writes,1);
  });
  it("conserva el último estado ante error y actualiza solo desde datos completos de Siesa",async()=>{
    const before=await eka.detail(ops,orderId);fail=true;await eka.refresh(ops,orderId);const failed=await eka.detail(ops,orderId);
    assert.deepEqual(failed.snapshot,before.snapshot);assert.equal(new Date(failed.last_success_at).getTime(),new Date(before.last_success_at).getTime());assert.ok(failed.last_error);assert.ok(!failed.last_error.includes("NO_PERSISTIR"));
    fail=false;committed=500;const fresh=await eka.refresh(ops,orderId);assert.equal(fresh.snapshot.state,"committed");assert.equal(fresh.last_error,"");assert.equal(writes,1);
  });
  it("consulta al vencer el intervalo, respeta desactivación y no escribe documentos",async()=>{
    const panel=await eka.overview(ops);await eka.configure(ops,{enabled:true,intervalMinutes:5,revision:panel.settings.revision});
    await assert.rejects(()=>eka.configure(ops,{enabled:true,intervalMinutes:5,revision:panel.settings.revision}));
    await db.pool.query("UPDATE eka_orders SET next_check_at=clock_timestamp()-interval '1 minute' WHERE order_id=$1",[orderId]);
    committed=0;remitted=500;const worker=new EkaOrdersWorker(db,eka);await worker.pump();assert.equal((await eka.detail(ops,orderId)).snapshot.state,"remitted");
    const current=await eka.overview(ops);await eka.configure(ops,{enabled:false,intervalMinutes:10,revision:current.settings.revision});
    const count=reads;await db.pool.query("UPDATE eka_orders SET next_check_at=clock_timestamp()-interval '1 minute' WHERE order_id=$1",[orderId]);await worker.pump();assert.equal(reads,count);assert.equal(writes,1);
  });
});
