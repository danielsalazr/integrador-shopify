import { describe,it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCommitment,buildInvoice,buildRemission,CommitmentSource } from "../src/modules/siesa-outbound/outbound.policy";
import { ConektaOutboundClient,QA_REMISSION_URL,QA_INVOICE_URL } from "../src/integrations/conekta/conekta-outbound.client";
const sale = () => {
  const data = JSON.parse(readFileSync("test/fixtures/siesa-order.json","utf8"));
  data["Movto Pedidos comercial"][0].f431_id_bodega="104";
  data.Pedidos[0].f430_id_tercero_fact="CLIENTE-DEMO";
  data.Pedidos[0].f430_id_tercero_rem="CLIENTE-DEMO";
  return data;
};
const source = (): CommitmentSource => ({orderDocument:"001-PC-123",orderRowId:1234,lines:[{rowId:"123456",itemId:"38321",extension1:"012",extension2:"00001",warehouse:"104",unit:"UND",quantity:500}]});
describe("Compromiso, remisión interna y factura desde Aurora",()=>{
  it("compromete mediante XML 405 V6 usando rowid real y cantidades completas en 104",()=>{
    const previous=process.env.SIESA_ORDER_WAREHOUSE;process.env.SIESA_ORDER_WAREHOUSE="104";
    try {
      const lines=buildCommitment(source(),sale());
      assert.deepEqual(lines.map(x=>x.length),[18,273,18]);
      assert.equal(lines[1].slice(7,15),"04050006");
      assert.equal(lines[1].slice(129,149).trim(),"00001");
      assert.equal(lines[1].slice(149,154).trim(),"104");
      assert.equal(lines[1].slice(183,203),"000000000000500.0000");
      assert.equal(lines[1].slice(223,233),"0000123456");
      assert.equal(lines[1].slice(233,253),"000000000000500.0000");
      const wrong=source();wrong.lines[0].quantity=501;assert.throws(()=>buildCommitment(wrong,sale()));
      wrong.lines[0].quantity=500;wrong.lines[0].warehouse="001";assert.throws(()=>buildCommitment(wrong,sale()));
      assert.throws(()=>buildCommitment({...source(),lines:[]},sale()));
    } finally {if(previous===undefined)delete process.env.SIESA_ORDER_WAREHOUSE;else process.env.SIESA_ORDER_WAREHOUSE=previous;}
  });
  it("genera remisión sin inventar transportador, cajas, peso o guía",()=>{
    const payload=buildRemission("001-PC-123",{type:"RM",date:"20261113"},sale());
    assert.equal(payload.Remision[0].F430_CONSEC_DOCTO,"123");
    assert.equal(payload.Remision[0].f462_cajas,"0");assert.equal(payload.Remision[0].f462_peso,"0");
    assert.equal(payload.Remision[0].f462_id_tercero_transp,"");
    const reported=buildRemission("001-PC-123",{type:"RM",date:"20261113",boxes:"2",weight:"3.5",guide:"GUIA-DEMO"},sale());
    assert.equal(reported.Remision[0].f462_numero_guia,"GUIA-DEMO");
    assert.throws(()=>buildRemission("001-PC-123",{type:"RM",date:"20260230"},sale()));
  });
  it("factura la remisión y preserva cliente/sucursal/condición sin duplicar líneas o precios",()=>{
    const data=sale();data.Pedidos[0].f430_id_punto_envio="000";
    const payload=buildInvoice("001-RM-456",{type:"FVN",date:"20261113",dueDate:"20261229"},data);
    assert.equal(payload.RelacionDoctos[0].F460_CONSEC_DOCTO,"456");
    assert.equal(payload.Doctoventascomercial[0].f461_id_sucursal_fact,data.Pedidos[0].f430_id_sucursal_fact);
    assert.equal(payload.CuotasCxC[0].F353_FECHA_VCTO,"20261229");
    const withTransport=buildInvoice("001-RM-456",{type:"FVN",date:"20261113",dueDate:"20261229",transport:{carrier:"TRANS-DEMO",carrierBranch:"100",driver:"DRIVER-DEMO"}},data);
    assert.equal(withTransport.Doctoventascomercial[0].f462_id_tercero_transp,"TRANS-DEMO");
    assert.throws(()=>buildInvoice("001-RM-456",{type:"FVN",date:"20261113",dueDate:"20261229",transport:{carrier:"",carrierBranch:"100"}},data));
    assert.throws(()=>buildInvoice("001-RF-456",{type:"FVN",date:"20261113",dueDate:"20261229"},data));
    assert.throws(()=>buildInvoice("001-RM-456",{type:"FVN",date:"20261113",dueDate:"20261112"},data));
  });
  it("envía cada JSON al conector QA correspondiente",async()=>{
    const keys=["CONEKTA_ORDER_URL","CONEKTA_CONNI_TOKEN","CONEKTA_CLIENT_ID","CONEKTA_CONNI_KEY"];
    const previous=Object.fromEntries(keys.map(x=>[x,process.env[x]]));
    delete process.env.CONEKTA_ORDER_URL;
    Object.assign(process.env,{CONEKTA_CONNI_TOKEN:"token-demo",CONEKTA_CLIENT_ID:"cliente-demo",CONEKTA_CONNI_KEY:"key-demo"});
    try {const urls: string[]=[];const client=new ConektaOutboundClient(async(url,options)=>{urls.push(String(url));assert.equal(options?.redirect,"error");return new Response('{"codigo":0}');});
      assert.equal((await client.send("remission",{})).accepted,true);assert.equal((await client.send("invoice",{})).accepted,true);
      assert.deepEqual(urls,[QA_REMISSION_URL,QA_INVOICE_URL]);
    }finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
  });
});
