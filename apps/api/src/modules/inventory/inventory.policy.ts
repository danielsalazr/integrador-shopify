export type QuantityRule='pending'|'stock_minus_committed';
export class InventoryPolicyError extends Error {}
// Seis decimales exactos para consolidar; Shopify recibe únicamente cantidades enteras.
const SCALE=1000000n;
function decimal(value:unknown):bigint {
  if(typeof value!=='number' && typeof value!=='string') throw new InventoryPolicyError('Cantidad ausente.');
  const text=String(value).trim();
  if(!/^-?\d{1,12}(\.\d{1,6})?$/.test(text)) throw new InventoryPolicyError('Cantidad inválida o precisión no admitida.');
  const [whole,fraction='']=text.replace('-','').split('.');
  return (BigInt(whole)*SCALE+BigInt(fraction.padEnd(6,'0')))*(text.startsWith('-')?-1n:1n);
}
const text=(value:unknown)=>typeof value==='string'?value.trim():'';
export function planInventory(mappings:any[], rows:any[], rule:QuantityRule, undConfirmed:boolean, missingAsZero=false) {
  if(new Set(mappings.map(m=>m.inventoryItemId)).size!==mappings.length || new Set(mappings.map(m=>m.sku)).size!==mappings.length) throw new InventoryPolicyError('Correspondencias Shopify ambiguas.');
  const index=new Map<string,any[]>();
  for(const row of rows) {const barcode=text(row?.itemBarcode); if(barcode) {const list=index.get(barcode)??[];list.push(row);index.set(barcode,list);}}
  return mappings.map(mapping=>{
    const source=index.get(mapping.sku)??[];
    const base={mapping,source:source.map(row=>({warehouse:text(row.warehouse),stock:row.quantityStock1,committed:row.quantityCommitted1,outstanding:row.quantityOutstanding1})),desired:null as number|null,state:'blocked',message:''};
    try {
      if(rule==='pending') throw new InventoryPolicyError('Pendiente confirmar qué cantidad de Siesa es vendible.');
      if(mapping.unitCode==='MT') throw new InventoryPolicyError('Venta por rollo: pendiente definir metros por rollo. No se publica inventario MT.');
      if(mapping.unitCode!=='UND') throw new InventoryPolicyError('Unidad sin equivalencia comercial confirmada.');
      if(!undConfirmed) throw new InventoryPolicyError('Pendiente confirmar UND = una unidad vendida.');
      if(!source.length) {
        if(missingAsZero) return {...base,desired:0,state:'ready',message:'Referencia ausente del reporte completo: saldo cero confirmado.'};
        throw new InventoryPolicyError('Referencia ausente en la respuesta; no se interpreta como cero.');
      }
      if(new Set(source.map(row=>text(row.warehouse))).size!==source.length) throw new InventoryPolicyError('Referencia repetida en una bodega; no se suma dos veces.');
      if(source.some(row=>!text(row.warehouse) || Number(row.idItem)!==mapping.itemId || text(row.ext1)!==mapping.extension1Code || text(row.ext2)!==mapping.extension2Code)) throw new InventoryPolicyError('La identidad del inventario no coincide con la variante vinculada.');
      const quantities=source.map(row=>({stock:decimal(row.quantityStock1),committed:decimal(row.quantityCommitted1)}));
      if(quantities.some(q=>q.committed<0n)) throw new InventoryPolicyError('Compromisos negativos requieren revisión.');
      const total=quantities.reduce((sum,q)=>sum+q.stock-q.committed,0n);
      const safe=total<0n?0n:total;
      if(safe%SCALE!==0n) throw new InventoryPolicyError('Cantidad fraccionaria: definir conversión de unidad antes de publicar.');
      if(safe/SCALE>2147483647n) throw new InventoryPolicyError('Cantidad superior al límite admitido.');
      return {...base,desired:Number(safe/SCALE),state:'ready',message:total<0n?'Saldo negativo: disponible propuesto cero.':''};
    } catch(error) {return {...base,message:error instanceof InventoryPolicyError?error.message:'No se pudo validar la referencia.'};}
  });
}
