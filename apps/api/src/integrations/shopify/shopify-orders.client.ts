import { ShopifyCatalogClient } from './shopify-catalog.client';
const HEADER='id name test createdAt updatedAt cancelledAt displayFinancialStatus displayFulfillmentStatus totalPriceSet{shopMoney{amount currencyCode}}';
export class ShopifyOrdersClient {
  constructor(readonly catalog:ShopifyCatalogClient){}
  async discoverPage(cursor: string|null) {
    const data = await this.catalog.graph(`query($cursor:String){orders(first:100,after:$cursor,sortKey:CREATED_AT,query:"status:any financial_status:paid fulfillment_status:unfulfilled test:true"){nodes{id test} pageInfo{hasNextPage endCursor}}}`,{cursor});
    const page = data.orders;
    if (!Array.isArray(page?.nodes) || typeof page.pageInfo?.hasNextPage !== 'boolean') throw new Error('Respuesta incompleta.');
    const next = page.pageInfo;
    if (next.hasNextPage && (!next.endCursor || next.endCursor === cursor || !page.nodes.length)) throw new Error('Paginación incompleta.');
    if (page.nodes.some((row:any) => !/^gid:\/\/shopify\/Order\/\d+$/.test(row.id))) throw new Error('Pedido inválido.');
    return {ids:page.nodes.filter((row:any)=>row.test===true).map((row:any)=>row.id as string),hasNextPage:next.hasNextPage as boolean,cursor:next.hasNextPage?next.endCursor as string:null};
  }
  async recent(){
    const data=await this.catalog.graph(`query{orders(first:20,sortKey:CREATED_AT,reverse:true){nodes{${HEADER}} pageInfo{hasNextPage}}}`);
    return {orders:data.orders.nodes.filter((row:any)=>row.test===true),hasMore:data.orders.pageInfo.hasNextPage,limit:20};
  }
  async read(id:string){
    if(!/^gid:\/\/shopify\/Order\/\d+$/.test(id))throw new Error('Identificador de pedido inválido.');
    let cursor:string|null=null,header:any=null;const lines:any[]=[],ids=new Set<string>();
    do{
      const data=await this.catalog.graph(`query($id:ID!,$cursor:String){order(id:$id){${HEADER} lineItems(first:100,after:$cursor){nodes{id sku quantity currentQuantity variant{id inventoryItem{id}}} pageInfo{hasNextPage endCursor}}}}`,{id,cursor});
      const row=data.order;
      if(!row || row.id!==id || row.test!==true || (header && row.updatedAt!==header.updatedAt))throw new Error('El pedido no es de prueba o cambió durante la lectura.');
      header??=Object.fromEntries(['id','name','test','createdAt','updatedAt','cancelledAt','displayFinancialStatus','displayFulfillmentStatus','totalPriceSet'].map(key=>[key,row[key]]));
      for(const line of row.lineItems.nodes){
        if(!line.id || ids.has(line.id) || !Number.isSafeInteger(line.quantity) || line.quantity<0 || !Number.isSafeInteger(line.currentQuantity) || line.currentQuantity<0 || line.currentQuantity>line.quantity || (line.sku!==null && typeof line.sku!=='string'))throw new Error('Líneas incompletas o contradictorias.');
        ids.add(line.id);lines.push({id:line.id,sku:line.sku??'',quantity:line.currentQuantity,originalQuantity:line.quantity,variantId:line.variant?.id??null,inventoryItemId:line.variant?.inventoryItem?.id??null});
      }
      if(lines.length>1000)throw new Error('El piloto admite hasta 1.000 líneas sin truncar.');
      const next=row.lineItems.pageInfo;
      if(next.hasNextPage && (!next.endCursor || next.endCursor===cursor || !row.lineItems.nodes.length))throw new Error('Paginación incompleta.');
      cursor=next.hasNextPage?next.endCursor:null;
    }while(cursor);
    return {...header,lines};
  }
}
