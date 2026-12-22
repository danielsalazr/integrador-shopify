import "reflect-metadata";
import { before,after,describe,it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Database } from "../src/database/database";
import { migrate } from "../src/database/migrate";
import { AuthService } from "../src/modules/auth/auth.service";
import { OutboundService } from "../src/modules/siesa-outbound/outbound.service";
import { QA_ORDER_URL } from "../src/integrations/conekta/conekta-orders.client";

describe("Secuencia de salida idempotente",()=>{
  let db: Database,service: OutboundService,ops: any,saleId: string,calls=0;
  let fail=false; const warehouse=process.env.SIESA_ORDER_WAREHOUSE;
  const source={orderDocument:"001-PC-123",orderRowId:1234,lines:[{rowId:"123456",itemId:"38321",extension1:"012",extension2:"00001",warehouse:"104",unit:"UND",quantity:500}]};
  const date=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()).replaceAll("-","");
  before(async()=>{
    process.env.SIESA_ORDER_WAREHOUSE="104";
    const url=new URL(process.env.TEST_DATABASE_URL!);assert.equal(url.pathname,"/eka_integrator_test");assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname));
    process.env.DATABASE_URL=url.toString();db=new Database();await migrate(db);await db.pool.query("TRUNCATE auth_users RESTART IDENTITY CASCADE");
    const auth=new AuthService(db);await auth.createLocalAccount({email:"salida@example.test",displayName:"Operación ficticia",password:"Prueba-Salida-2026!",role:"operations"});
    ops=(await auth.login("salida@example.test","Prueba-Salida-2026!","127.0.0.1",null)).user;
    const payload=JSON.parse(readFileSync("test/fixtures/siesa-order.json","utf8"));payload["Movto Pedidos comercial"][0].f431_id_bodega="104";
    payload.Pedidos[0].f430_id_tercero_fact="CLIENTE-DEMO";payload.Pedidos[0].f430_id_tercero_rem="CLIENTE-DEMO";payload.Pedidos[0].f430_id_punto_envio="000";
    saleId=(await db.pool.query("INSERT INTO siesa_order_attempts(source_key,reference,target,payload_hash,payload,summary,state,created_by) VALUES('DEMO-OUT','DEMO-OUT',$1,'fake',$2,'{}','accepted',$3) RETURNING id",[QA_ORDER_URL,JSON.stringify(payload),ops.id])).rows[0].id;
    const soap={configuration:()=>({}),send:async()=>{calls++;return {httpStatus:201,validationErrors:[]};}};
    const conekta={configuration:()=>({}),send:async()=>{calls++;if(fail)throw new Error('timeout');return {httpStatus:200,accepted:true};},query:async(description:string)=>{
      if(description==="ekacorporacion_relacion_documentos_remision_factura")return [{documento_origen:"RM ",documento_destino:"FVN"}];
      if(description==="ekacorporacion_factura")return calls>=3?[{tipo_remision:"RM ",consecutivo_remision:456,tipo_factura:"FVN",consecutivo_factura:789}]:[];
      return [{tipo_remision:"RM ",numero_remision:456,tipo_pedido:"PC ",numero_pedido:123,row_id_pedido:1234,fecha_aprobacion:"2026-11-13T10:00:00",dias_pago:45,identificacion_vendedor:"VEND-DEMO"}];
    }};
    service=new OutboundService(db,soap as any,conekta as any);
  });
  after(async()=>{if(warehouse===undefined)delete process.env.SIESA_ORDER_WAREHOUSE;else process.env.SIESA_ORDER_WAREHOUSE=warehouse;await db?.close();});
  it("bloquea saltos y confirma compromiso antes de remisión, sin envíos duplicados",async()=>{
    await assert.rejects(()=>service.preview({...ops,role:"seller"},saleId,"commitment",source,true));
    await assert.rejects(()=>service.preview(ops,saleId,"remission",{type:"RM",date:date()},true));
    const [one,two]=await Promise.all([service.preview(ops,saleId,"commitment",source,true),service.preview(ops,saleId,"commitment",source,true)]);assert.equal(one.id,two.id);
    await Promise.all([service.execute(ops,one.id,source.orderDocument),service.execute(ops,one.id,source.orderDocument)]);assert.equal(calls,1);
    await assert.rejects(()=>service.preview(ops,saleId,"remission",{type:"RM",date:date()},true));
    await assert.rejects(()=>service.verify(ops,one.id,"001-PC-999",true));
    await service.verify(ops,one.id,source.orderDocument,true);
    await service.execute(ops,one.id,source.orderDocument);assert.equal(calls,1);
  });
  it("no repite remisión tras timeout ni habilita factura antes de conciliar",async()=>{
    const remission=await service.preview(ops,saleId,"remission",{type:"RM",date:date()},true);fail=true;
    await service.execute(ops,remission.id,source.orderDocument);assert.equal(calls,2);
    assert.equal((await service.execute(ops,remission.id,source.orderDocument)).state,"uncertain");assert.equal(calls,2);
    await assert.rejects(()=>service.preview(ops,saleId,"invoice",{type:"FVN",date:date(),dueDate:"20261229"},true));
    await assert.rejects(()=>service.verify(ops,remission.id,"001-RM-456",false));
    await service.verify(ops,remission.id,"001-RM-456",true);
    await assert.rejects(()=>service.verify(ops,remission.id,"001-RM-457",true));
  });
  it("encadena la factura desde la remisión conciliada por HTTP y no repite documentos",async()=>{
    fail=false;
    const result=await service.remitAndInvoice(ops,saleId,{type:"RM",date:date()},true);
    assert.equal(result.invoice.state,"confirmed");assert.equal(result.invoice.verified_document,"001-FVN-789");assert.equal(calls,3);
    await service.remitAndInvoice(ops,saleId,{type:"RM",date:date()},true);assert.equal(calls,3);
  });
  it("revisa solo rechazos explícitos y conserva la solicitud anterior en auditoría",async()=>{
    const payload=(await db.pool.query("SELECT payload FROM siesa_order_attempts WHERE id=$1",[saleId])).rows[0].payload;
    const second=(await db.pool.query("INSERT INTO siesa_order_attempts(source_key,reference,target,payload_hash,payload,summary,state,created_by) VALUES('DEMO-OUT-2','DEMO-OUT-2',$1,'fake',$2,'{}','accepted',$3) RETURNING id",[QA_ORDER_URL,JSON.stringify(payload),ops.id])).rows[0].id;
    const nextSource={...source,orderDocument:"001-PC-124",orderRowId:1235};const row=await service.preview(ops,second,"commitment",nextSource,true);
    const old={...row.request,connectorLines:row.request.connectorLines.map((line:string,i:number)=>i===1?line.replace("04050006","04050009").slice(0,233):line)};
    await db.pool.query("UPDATE siesa_outbound_steps SET state='rejected',request=$2,response=$3 WHERE id=$1",[row.id,JSON.stringify(old),JSON.stringify({validationErrors:["Error ficticio"]})]);
    await assert.rejects(()=>service.reviseCommitment(ops,row.id,nextSource,false));
    assert.equal((await service.reviseCommitment(ops,row.id,nextSource,true)).state,"preview");
    assert.equal((await db.pool.query("SELECT COUNT(*)::int AS n FROM siesa_outbound_audit WHERE step_id=$1 AND event='rejected_commitment_revised'",[row.id])).rows[0].n,1);
  });
  it("corrige transportador solo tras rechazo explícito y comprobación de ausencia de factura",async()=>{
    const row=(await db.pool.query("SELECT * FROM siesa_outbound_steps WHERE sale_attempt_id=$1 AND stage='invoice'",[saleId])).rows[0];
    const transport={carrier:"TRANS-DEMO",carrierBranch:"100",driver:"DRIVER-DEMO"};
    await assert.rejects(()=>service.reviseInvoiceTransport(ops,row.id,transport,true));
    await db.pool.query("UPDATE siesa_outbound_steps SET state='uncertain',response=$2 WHERE id=$1",[row.id,JSON.stringify({httpStatus:400,body:{codigo:1,detalle:[{f_detalle:"Transportador obligatorio"}]}})]);
    await assert.rejects(()=>service.reviseInvoiceTransport(ops,row.id,transport,false));
    const corrected=await service.reviseInvoiceTransport(ops,row.id,transport,true);
    assert.equal(corrected.state,"preview");assert.equal(corrected.request.payload.Doctoventascomercial[0].f462_id_tercero_transp,"TRANS-DEMO");
  });
});
