export class ErpInventoryError extends Error {}
export const bogotaDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit' }).format(date);
export class ErpInventoryClient {
  readonly sourceBaseUrl:string;
  constructor(private readonly baseUrl='http://127.0.0.1:9001',private readonly request:typeof fetch=fetch) {
    const url=new URL(baseUrl);
    if(url.protocol!=='http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.username || url.password || url.pathname!=='/' || url.search || url.hash) throw new Error('ERP requiere loopback para este piloto.');
    this.sourceBaseUrl=url.origin;
  }
  async snapshot(group:string) {
    const date=bogotaDate();
    const url=new URL('/v1/toc/items/stock/inventories/all-families',this.baseUrl);
    url.search=new URLSearchParams({warehouse_group:group,date:date.replaceAll('-','')}).toString();
    try {
      const response=await this.request(url,{redirect:'error',signal:AbortSignal.timeout(60000)});
      if(!response.ok) throw new Error();
      const rows=await response.json();
      if(!Array.isArray(rows) || rows.length>100000) throw new Error();
      // Un arreglo de errores/objetos incompletos nunca equivale a inventario vacío.
      if(rows.some(row=>!row || !Number.isSafeInteger(row.idItem) || row.idItem<=0 || typeof row.warehouse!=='string' || !row.warehouse.trim() || typeof row.quantityStock1!=='number' || !Number.isFinite(row.quantityStock1) || typeof row.quantityCommitted1!=='number' || !Number.isFinite(row.quantityCommitted1) || !Object.hasOwn(row,'itemBarcode') || !Object.hasOwn(row,'ext1') || !Object.hasOwn(row,'ext2') || (row.itemBarcode!==null && typeof row.itemBarcode!=='string') || (row.ext1!==null && typeof row.ext1!=='string') || (row.ext2!==null && typeof row.ext2!=='string'))) throw new Error();
      return {date,capturedAt:new Date().toISOString(),rows};
    } catch {throw new ErpInventoryError('No se obtuvo un inventario completo de ERP. No se publicarán cantidades.');}
  }
}
