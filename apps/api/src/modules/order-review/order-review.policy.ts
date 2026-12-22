import { evaluateReferences,VariantKey } from '../simulation/simulation.policy';
export function matchOrderLines(lines:any[],catalogMappings:any[]){
  return lines.filter(line=>line.quantity>0).map(line=>{
    const found=catalogMappings.filter(mapping=>mapping.variantId===line.variantId && mapping.inventoryItemId===line.inventoryItemId && mapping.sku===line.sku);
    return {...line,mapping:found.length===1?found[0]:null};
  });
}
export function evaluateOrderSeller(lines:any[],refs:VariantKey[]|null,active:boolean,orderUsable:boolean){
  // Clave por línea, no por SKU: un pedido puede repetir SKU o contener líneas sin variante.
  const mappings=lines.filter(line=>line.mapping).map(line=>({...line.mapping,id:line.mapping.variantId,sku:line.id}));
  const result=evaluateReferences(lines.map(line=>({sku:line.id,quantity:line.quantity})),mappings,refs,active && orderUsable);
  return {...result,lines:result.lines.map((line,index)=>({...lines[index],status:line.status}))};
}
