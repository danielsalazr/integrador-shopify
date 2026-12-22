import { describe,it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { identifyEkaPayload,summarizeEkaOrder } from "../src/modules/eka-orders/eka-order.policy";
import { ConektaEkaOrdersClient } from "../src/integrations/conekta/conekta-eka-orders.client";
const sale=()=>{const data=JSON.parse(readFileSync("test/fixtures/siesa-order.json","utf8"));data["Movto Pedidos comercial"][0].f431_id_bodega="104";data["Movto Pedidos comercial"][0].f431_codigo_barras="DEMO-A";return data;};
const row=()=>({f430_rowid:100,f430_id_cia:1,f430_id_co:"001",f430_id_tipo_docto:"PC ",f430_consec_docto:123,f430_ind_estado:2,f430_referencia:"EKA-DEMO01",
  f150_id:"104  ",f431_rowid:200,f120_id:38321,f121_id_ext1_detalle:"012 ",f121_id_ext2_detalle:"00001 ",f431_id_unidad_medida:"UND ",
  f431_cant_pedida_base:500,f431_cant_comprometida_base:0,f431_cant_remisionada_base:0,f431_cant_facturada_base:0,f431_fecha_entrega:"2026-11-13T00:00:00",f200_nit_pedido_fact:"NO_PERSISTIR"});
describe("Pedidos de gestión EKA",()=>{
  it("identifica EKA en notas sin cambiar comprador ni cantidades y valida todas las referencias",()=>{
    const data=sale(),before=JSON.stringify(data);
    const result=identifyEkaPayload(data,"#DEMO",[{reference_key:"DEMO-A",quantity:500}]);
    assert.ok(String(result.Pedidos[0].f430_notas).startsWith("GESTION=EKA; SHOPIFY=#DEMO"));
    assert.equal(result.Pedidos[0].f430_id_tercero_fact,data.Pedidos[0].f430_id_tercero_fact);assert.equal(JSON.stringify(data),before);
    assert.throws(()=>identifyEkaPayload(data,"#DEMO",[{reference_key:"DEMO-A",quantity:501}]));
    data.Pedidos[0].f430_notas="GESTION=SELLER";assert.throws(()=>identifyEkaPayload(data,"#DEMO",[{reference_key:"DEMO-A",quantity:500}]));
  });
  it("muestra avance real por cantidades y no confunde facturación con entrega al cliente",()=>{
    const data=sale();const current=row();
    assert.equal(summarizeEkaOrder([current],"EKA-DEMO01",data).state,"awaiting_commitment");
    current.f431_cant_comprometida_base=200;assert.equal(summarizeEkaOrder([current],"EKA-DEMO01",data).state,"partially_committed");
    current.f431_cant_comprometida_base=500;assert.equal(summarizeEkaOrder([current],"EKA-DEMO01",data).state,"committed");
    current.f431_cant_comprometida_base=0;current.f431_cant_remisionada_base=500;assert.equal(summarizeEkaOrder([current],"EKA-DEMO01",data).state,"remitted");
    current.f431_cant_facturada_base=500;const snapshot=summarizeEkaOrder([current],"EKA-DEMO01",data);
    assert.equal(snapshot.state,"invoiced");assert.ok(!JSON.stringify(snapshot).includes("NO_PERSISTIR"));assert.equal(snapshot.lines[0].deliveryDate,"2026-11-13");
    current.f430_ind_estado=9;assert.equal(summarizeEkaOrder([current],"EKA-DEMO01",data).state,"cancelled");
  });
  it("rechaza capturas incompletas, otra bodega, cantidades inconsistentes y documentos ajenos",()=>{
    assert.throws(()=>summarizeEkaOrder([],"EKA-DEMO01",sale()));
    for(const change of [{f150_id:"001"},{f430_referencia:"OTRA"},{f431_cant_comprometida_base:501},{f431_cant_facturada_base:500},{f431_cant_pedida_base:1}])
      assert.throws(()=>summarizeEkaOrder([{...row(),...change}],"EKA-DEMO01",sale()));
  });
  it("consulta solo QA con paginación y rechaza truncamiento o filtros no válidos",async()=>{
    const keys=["CONEKTA_CONNI_TOKEN","CONEKTA_CLIENT_ID","CONEKTA_CONNI_KEY","CONEKTA_ORDER_URL"];
    const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));delete process.env.CONEKTA_ORDER_URL;
    Object.assign(process.env,{CONEKTA_CONNI_TOKEN:"token-demo",CONEKTA_CLIENT_ID:"client-demo",CONEKTA_CONNI_KEY:"key-demo"});
    try {
      let calls=0;const client=new ConektaEkaOrdersClient(async(url,options)=>{calls++;const parsed=new URL(String(url));assert.equal(parsed.host,"apiqa.siesacloud.com");assert.ok(parsed.searchParams.get("parametros")!.includes("f430_referencia=''EKA-DEMO01''"));assert.equal(options?.method,undefined);return calls===1?new Response(JSON.stringify({codigo:0,detalle:{Table:Array(100).fill(row())}})):new Response(null,{status:204});});
      assert.equal((await client.byReference("EKA-DEMO01")).length,100);assert.equal(calls,2);
      await assert.rejects(()=>client.byReference("' OR 1=1"));
      const tooMany=new ConektaEkaOrdersClient(async()=>new Response(JSON.stringify({codigo:0,detalle:{Table:Array(100).fill(row())}})));
      await assert.rejects(()=>tooMany.byReference("EKA-DEMO01"));
    }finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
  });
});
