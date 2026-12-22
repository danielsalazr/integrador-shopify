import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalogPlan } from '../src/modules/catalog/catalog.policy';
import { buildIdentityUpdate, identityIdsPreserved, validateIdentityBaseline, IdentityBaseline } from '../src/modules/catalog/catalog.identity';
function fixture() {
  const plan=buildCatalogPlan(1,'001',[{ idItem:1,description:'Ítem ficticio',idExt1:'01',ext2IdDetalle:'00048',ext2DescCorta:'Azul',salesUnit:'UND',codigoBarras:'0001234500012',precio:100 }]);
  const previous=structuredClone(plan);previous.schemaVersion=1;previous.variants[0].sku='EKA-LEGACY';previous.variants[0].optionValues[1]={ optionName:'Extensión 2',name:'00048' };
  const options:any[]=previous.input.productOptions as any[];options[1].name='Extensión 2';options[1].values=[{name:'00048'}];
  const mappings=[{itemId:1,extension1Code:'01',extension2Code:'00048',unitCode:'UND',variantId:'gid://shopify/ProductVariant/1',inventoryItemId:'gid://shopify/InventoryItem/1',sku:'EKA-LEGACY'}];
  const baseline:IdentityBaseline={productId:'gid://shopify/Product/1',previousPlan:previous,mappings};
  const product={id:baseline.productId,status:'DRAFT',options:options.map((o,i)=>({id:`option-${i}`,name:o.name,optionValues:o.values.map((v:any,j:number)=>({id:`value-${i}-${j}`,name:v.name}))})),metafields:{nodes:[{namespace:'eka_integrator',key:'source_key'},{namespace:'eka_integrator',key:'payload_hash'}],pageInfo:{hasNextPage:false}}};
  return {plan,baseline,product};
}
describe('Actualización segura de SKU y colores',()=>{
  it('conserva IDs de opciones y variantes, cinco dígitos y solo modifica identidad',()=>{
    const {plan,baseline,product}=fixture();const patch=buildIdentityUpdate(plan,baseline,product);
    assert.equal(patch.variants[0].id,baseline.mappings[0].variantId);assert.equal(patch.variants[0].sku,'0001234500012');
    assert.equal(patch.productOptions[1].id,'option-1');assert.equal(patch.productOptions[1].values[0].id,'value-1-0');assert.equal(patch.productOptions[1].values[0].name,'Azul (00048)');
    assert.equal('price' in patch.variants[0],false);assert.equal('inventoryItem' in patch.variants[0],false);assert.equal('inventoryQuantities' in patch.variants[0],false);
  });
  it('rechaza cambios de precio, barcode, combinaciones y metadatos ajenos',()=>{
    for(const field of ['price','barcode','extension2Code'] as const){const {plan,baseline}=fixture();plan.variants[0][field]='diferente';assert.throws(()=>validateIdentityBaseline(plan,baseline));}
    const {plan,baseline,product}=fixture();product.metafields.nodes.push({namespace:'otra_app',key:'dato'});assert.throws(()=>buildIdentityUpdate(plan,baseline,product));
  });
  it('la verificación final exige conservar IDs de variante e inventory item',()=>{
    const {baseline}=fixture();assert.equal(identityIdsPreserved(baseline,baseline.mappings),true);
    assert.equal(identityIdsPreserved(baseline,[{...baseline.mappings[0],variantId:'otro'}]),false);
    assert.equal(identityIdsPreserved(baseline,[{...baseline.mappings[0],inventoryItemId:'otro'}]),false);
  });
  it('actualiza un producto activo sin enviar cambios de estado y detecta un cambio posterior',()=>{
    const {plan,baseline,product}=fixture();baseline.status='ACTIVE';product.status='ACTIVE';
    const patch=buildIdentityUpdate(plan,baseline,product);
    assert.equal('status' in patch,false);
    product.status='DRAFT';assert.throws(()=>buildIdentityUpdate(plan,baseline,product));
  });
});
