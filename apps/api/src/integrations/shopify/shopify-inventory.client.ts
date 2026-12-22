import { ShopifyCatalogClient } from './shopify-catalog.client';
export class InventoryRejected extends Error {}
export class ShopifyInventoryClient {
  constructor(readonly catalog:ShopifyCatalogClient) {}
  async locations() {
    const data=await this.catalog.graph('query{locations(first:100){nodes{id name isActive fulfillsOnlineOrders} pageInfo{hasNextPage}}}');
    if(data.locations.pageInfo.hasNextPage) throw new Error('Paginación de ubicaciones pendiente.');
    return data.locations.nodes.filter((row:any)=>row.isActive && row.fulfillsOnlineOrders);
  }
  async level(mapping:any,location:string) {
    const data=await this.catalog.graph('query($id:ID!,$location:ID!){productVariant(id:$id){id sku barcode inventoryItem{id tracked inventoryLevel(locationId:$location){id quantities(names:["available"]){name quantity}}}}}',{id:mapping.variantId,location});
    const row=data.productVariant,level=row?.inventoryItem?.inventoryLevel;
    if(!row || row.sku!==mapping.sku || row.barcode!==mapping.sku || row.inventoryItem?.id!==mapping.inventoryItemId || !row.inventoryItem.tracked || !level?.id) throw new InventoryRejected('Variante modificada o sin inventario activo en la ubicación elegida.');
    const quantity=level.quantities.find((q:any)=>q.name==='available')?.quantity;
    if(!Number.isInteger(quantity)) throw new InventoryRejected('Shopify no devolvió una cantidad verificable.');
    return quantity as number;
  }
  async set(mapping:any,location:string,quantity:number,expected:number,key:string,runId:string) {
    const data=await this.catalog.graph('mutation($input:InventorySetQuantitiesInput!,$key:String!){inventorySetQuantities(input:$input) @idempotent(key:$key){inventoryAdjustmentGroup{createdAt} userErrors{code}}}',{key,input:{name:'available',reason:'correction',referenceDocumentUri:`eka-integrator://inventory/${runId}`,quantities:[{inventoryItemId:mapping.inventoryItemId,locationId:location,quantity,changeFromQuantity:expected}]}});
    if(data.inventorySetQuantities?.userErrors?.length) throw new InventoryRejected('Shopify rechazó el ajuste; pudo cambiar la cantidad desde su lectura. Preparar una nueva captura.');
    if(!data.inventorySetQuantities?.inventoryAdjustmentGroup) throw new Error('Resultado no confirmado.');
  }
}
