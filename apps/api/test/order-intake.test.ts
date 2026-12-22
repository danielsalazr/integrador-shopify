import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { intakeDecision, validShopifySignature } from '../src/modules/order-intake/intake.policy';
import { ShopifyOrdersClient } from '../src/integrations/shopify/shopify-orders.client';

test('firma del cuerpo original, no del JSON serializado; rechaza firmas inválidas',()=>{
  const raw=Buffer.from('{ "id": 123 }'),secret='ficticio';
  const signature=createHmac('sha256',secret).update(raw).digest('base64');
  assert.equal(validShopifySignature(raw,signature,secret),true);
  assert.equal(validShopifySignature(Buffer.from('{"id":123}'),signature,secret),false);
  for(const value of ['', 'a', signature.slice(1)])assert.equal(validShopifySignature(raw,value,secret),false);
  assert.equal(validShopifySignature(raw,signature,''),false);
});
test('distingue falta de datos de ausencia real de candidatos',()=>{
  const review={orderUsable:true,matchedLines:[{mapping:{itemId:1}}],results:[] as any[]};
  assert.equal(intakeDecision(review),'ready');
  review.results=[{seller:{active:true,hasIdentity:true},history:null}];
  assert.equal(intakeDecision(review),'awaiting_data');
  review.results[0].history={id:'history'};assert.equal(intakeDecision(review),'ready');
  assert.equal(intakeDecision({...review,matchedLines:[{mapping:null}]}),'awaiting_data');
  assert.equal(intakeDecision({...review,orderUsable:false}),'ignored');
});
test('descubrimiento pagina sin limitarse a los últimos 20 y detecta cursores rotos',async()=>{
  let variables:any,query='';
  const client=new ShopifyOrdersClient({graph:async(q:string,v:any)=>{query=q;variables=v;return {orders:{nodes:[{id:'gid://shopify/Order/1',test:true},{id:'gid://shopify/Order/2',test:false}],pageInfo:{hasNextPage:true,endCursor:'next'}}};}} as any);
  assert.deepEqual(await client.discoverPage(null),{ids:['gid://shopify/Order/1'],hasNextPage:true,cursor:'next'});
  assert.equal(variables.cursor,null);assert.match(query,/first:100/);
  await assert.rejects(()=>client.discoverPage('next'));
});
