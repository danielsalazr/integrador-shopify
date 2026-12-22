import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { planInventory } from '../src/modules/inventory/inventory.policy';
import { bogotaDate,ErpInventoryClient } from '../src/integrations/erp-inventory/erp-inventory.client';
import { ShopifyInventoryClient } from '../src/integrations/shopify/shopify-inventory.client';
const mapping={itemId:1,sku:'000123',extension1Code:'01',extension2Code:'00002',unitCode:'UND',variantId:'variant-1',inventoryItemId:'inventory-1'};
const row={itemBarcode:'000123',idItem:1,ext1:'01 ',ext2:'00002 ',warehouse:'001 ',quantityStock1:10,quantityCommitted1:2,quantityOutstanding1:1};
describe('Inventario por grupo y disponibilidad',()=>{
  it('publica UND ausente en cero solo cuando se confirmó el reporte completo',()=>{
    assert.equal(planInventory([mapping],[],'stock_minus_committed',true,true)[0].desired,0);
    assert.equal(planInventory([mapping],[],'stock_minus_committed',true,false)[0].desired,null);
    assert.equal(planInventory([mapping],[],'stock_minus_committed',false,true)[0].state,'blocked');
  });
  it('bloquea MT por rollos sin conversión incluso si está ausente o hay confirmación UND',()=>{
    for(const rows of [[],[row]]){
      const result=planInventory([{...mapping,unitCode:'MT'}],rows,'stock_minus_committed',true,true)[0];
      assert.equal(result.state,'blocked');assert.equal(result.desired,null);assert.match(result.message,/rollo/);
    }
    assert.equal(planInventory([{...mapping,unitCode:'KG'}],[row],'stock_minus_committed',true,true)[0].state,'blocked');
  });
  it('consolida bodegas distintas y descuenta solo comprometido, sin restar pendiente por salir',()=>{
    const rows=[row,{...row,warehouse:'002',quantityStock1:5}];
    assert.equal(planInventory([mapping],rows,'stock_minus_committed',true)[0].desired,11);
    assert.equal(planInventory([mapping],[{...row,quantityOutstanding1:1000}],'stock_minus_committed',true)[0].desired,8);
    assert.equal(planInventory([mapping],rows,'pending',true)[0].state,'blocked');
    assert.equal(planInventory([mapping],rows,'stock_minus_committed',false)[0].state,'blocked');
  });
  it('no convierte ausentes en cero ni suma duplicados en la misma bodega',()=>{
    assert.equal(planInventory([mapping],[],'stock_minus_committed',true)[0].desired,null);
    assert.equal(planInventory([mapping],[row,row],'stock_minus_committed',true)[0].state,'blocked');
    assert.throws(()=>planInventory([mapping,mapping],[row],'stock_minus_committed',true));
  });
  it('valida identidad física y conserva cinco dígitos y SKU con ceros',()=>{
    const result=planInventory([mapping],[row],'stock_minus_committed',true)[0];assert.equal(result.mapping.sku,'000123');assert.equal(result.mapping.extension2Code,'00002');
    for(const change of [{idItem:2},{ext2:'2'},{ext1:'99'}])assert.equal(planInventory([mapping],[{...row,...change}],'stock_minus_committed',true)[0].state,'blocked');
  });
  it('consolida decimales exactamente y bloquea fracciones o valores inválidos',()=>{
    assert.equal(planInventory([mapping],[{...row,quantityStock1:'0.1',quantityCommitted1:0},{...row,warehouse:'002',quantityStock1:'0.9',quantityCommitted1:0}],'stock_minus_committed',true)[0].desired,1);
    for(const value of [null,NaN,Infinity,'1.0000001','1e3','0.5'])assert.equal(planInventory([mapping],[{...row,quantityStock1:value,quantityCommitted1:0}],'stock_minus_committed',true)[0].state,'blocked');
    assert.equal(planInventory([mapping],[{...row,quantityStock1:-1}],'stock_minus_committed',true)[0].desired,0);
  });
  it('consulta el endpoint existente con grupo y fecha Bogotá sin lista de precios',async()=>{
    assert.equal(bogotaDate(new Date('2026-11-10T02:00:00Z')),'2026-11-09');
    const client=new ErpInventoryClient(undefined,async(url)=>{const target=new URL(String(url));assert.equal(target.pathname,'/v1/toc/items/stock/inventories/all-families');assert.equal(target.searchParams.get('warehouse_group'),'TOC');assert.match(target.searchParams.get('date')!,/^\d{8}$/);assert.equal(target.searchParams.has('listPriceId'),false);return Response.json([row]);});
    assert.equal((await client.snapshot('TOC')).rows.length,1);
    assert.deepEqual((await new ErpInventoryClient(undefined,async()=>Response.json([])).snapshot('TOC')).rows,[]);
    await assert.rejects(()=>new ErpInventoryClient(undefined,async()=>Response.json({error:'Fallo ficticio'})).snapshot('TOC'));
    await assert.rejects(()=>new ErpInventoryClient(undefined,async()=>Response.json([{error:'Fallo ficticio'}])).snapshot('TOC'));
    assert.throws(()=>new ErpInventoryClient('https://externo.example.test'));
  });
  it('envía inventario absoluto con CAS e idempotencia en API 2026-07',async()=>{
    const client=new ShopifyInventoryClient({graph:async(query:string,variables:any)=>{
      assert.ok(query.includes('@idempotent(key:$key)'));assert.equal(variables.key,'key-1');
      assert.deepEqual(variables.input.quantities,[{inventoryItemId:'inventory-1',locationId:'location-1',quantity:7,changeFromQuantity:2}]);
      assert.equal(variables.input.name,'available');return {inventorySetQuantities:{inventoryAdjustmentGroup:{createdAt:'2026-11-09'},userErrors:[]}};
    }} as any);await client.set(mapping,'location-1',7,2,'key-1','run-1');
  });
});
