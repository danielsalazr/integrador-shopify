import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { matchOrderLines,evaluateOrderSeller } from '../src/modules/order-review/order-review.policy';
import { ShopifyOrdersClient } from '../src/integrations/shopify/shopify-orders.client';
const mapping={itemId:884,extension1Code:'9999',extension2Code:'00002',unitCode:'UND',sku:'000123',variantId:'variant-1',inventoryItemId:'inventory-1'};
const line={id:'line-1',sku:'000123',variantId:'variant-1',inventoryItemId:'inventory-1',quantity:99};
describe('Revisión de pedidos Shopify contra histórico',()=>{
  it('exige coincidencia de IDs y SKU, sin adivinar equivalencias por SKU',()=>{
    assert.ok(matchOrderLines([line],[mapping])[0].mapping);
    assert.equal(matchOrderLines([{...line,variantId:'otra'}],[mapping])[0].mapping,null);
    assert.equal(matchOrderLines([line],[mapping,mapping])[0].mapping,null);
    assert.equal(matchOrderLines([{...line,quantity:0}],[mapping]).length,0);
  });
  it('evalúa todas las líneas y extensiones sin tratar compras como existencias',()=>{
    const lines=matchOrderLines([line,{...line,id:'line-2'}],[mapping]);
    assert.equal(evaluateOrderSeller(lines,[mapping],true,true).outcome,'candidate');
    assert.equal(evaluateOrderSeller(lines,[{...mapping,extension2Code:'00003'}],true,true).outcome,'missing_references');
    assert.equal(evaluateOrderSeller(lines,null,true,true).outcome,'incomplete');
    assert.equal(evaluateOrderSeller(lines,[mapping],true,false).outcome,'incomplete');
  });
  it('pagina líneas completas, conserva cantidades actuales y excluye PII',async()=>{
    const client=new ShopifyOrdersClient({graph:async(_q:string,v:any)=>({order:{id:v.id,name:'#TEST',test:true,updatedAt:'2026-11-09',email:'no-guardar@example.test',lineItems:{nodes:[{id:v.cursor?'line-2':'line-1',sku:'000123',quantity:5,currentQuantity:3,variant:null}],pageInfo:{hasNextPage:!v.cursor,endCursor:v.cursor?null:'next'}}}})} as any);
    const result=await client.read('gid://shopify/Order/1');assert.equal(result.lines.length,2);assert.equal(result.lines[0].quantity,3);assert.equal('email' in result,false);
  });
  it('rechaza pedidos no de prueba y paginación incoherente',async()=>{
    const client=new ShopifyOrdersClient({graph:async()=>({order:{id:'gid://shopify/Order/1',test:false}})} as any);
    await assert.rejects(()=>client.read('gid://shopify/Order/1'));
    await assert.rejects(()=>client.read('id-invalido'));
  });
});
