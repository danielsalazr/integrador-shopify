import { SiesaOrderPayload } from "../siesa-orders/siesa-order.policy";
export function identifyEkaPayload(input: unknown, number: string, lines: {reference_key:string;quantity:number}[]) {
  const payload = structuredClone(input) as SiesaOrderPayload;
  const movements = payload?.["Movto Pedidos comercial"];
  if (!Array.isArray(movements) || movements.length !== lines.length || !lines.length) throw new Error("Faltan líneas del pedido.");
  const used = new Set<unknown>();
  for (const line of lines) {
    const matches = movements.filter(row=>row.f431_codigo_barras===line.reference_key);
    if (matches.length!==1 || Number(matches[0].f431_cant_pedida_base)!==line.quantity || used.has(matches[0].f431_codigo_barras))
      throw new Error("La referencia o cantidad no corresponde al pedido EKA.");
    used.add(matches[0].f431_codigo_barras);
  }
  const header=payload.Pedidos?.[0];
  if (!header || /[\x00-\x1f]/.test(number)) throw new Error("Cabecera no válida.");
  const original=header.f430_notas ?? "";
  if (typeof original!=="string" || /GESTION\s*=\s*SELLER/i.test(original)) throw new Error("El pedido tiene otra gestión indicada.");
  const marker=`GESTION=EKA; SHOPIFY=${number}`;
  header.f430_notas=original ? `${marker}; ${original}` : marker;
  if (String(header.f430_notas).length>2000) throw new Error("Observaciones fuera del límite Siesa.");
  return payload;
}
function quantity(value: unknown): number {
  if (typeof value!=="number" || !Number.isFinite(value) || value<0 || value>1e12) throw new Error("Cantidad ERP no válida.");
  return value;
}
/** Conserva solo campos operativos; nunca persistir terceros/direcciones/teléfonos del endpoint estándar. */
export function summarizeEkaOrder(rows: Record<string,unknown>[], reference: string, sale: SiesaOrderPayload) {
  if (!rows.length || rows.length!==sale["Movto Pedidos comercial"].length) throw new Error("No se obtuvo el pedido completo.");
  const first=rows[0], seen=new Set<unknown>(), variants=new Set<string>();
  if (first.f430_id_cia!==1 || String(first.f430_id_co).trim()!=="001" || !Number.isSafeInteger(first.f430_rowid) || !Number.isSafeInteger(first.f430_consec_docto))
    throw new Error("Identidad ERP no válida.");
  const orderType=String(first.f430_id_tipo_docto).trim();
  if (orderType!==sale.Pedidos[0].f430_id_tipo_docto) throw new Error("Tipo de pedido incompatible.");
  const lines=rows.map(row=>{
    if (row.f430_rowid!==first.f430_rowid || row.f430_ind_estado!==first.f430_ind_estado || row.f430_id_cia!==1 || String(row.f430_id_co).trim()!=="001" ||
        String(row.f430_id_tipo_docto).trim()!==orderType || row.f430_consec_docto!==first.f430_consec_docto || String(row.f430_referencia).trim()!==reference ||
        String(row.f150_id).trim()!=="104" || !Number.isSafeInteger(row.f431_rowid) || seen.has(row.f431_rowid))
      throw new Error("Pedido mezclado, duplicado o fuera de bodega 104.");
    seen.add(row.f431_rowid);
    const variant=JSON.stringify([row.f120_id,String(row.f121_id_ext1_detalle).trim(),String(row.f121_id_ext2_detalle).trim()]);
    if(variants.has(variant))throw new Error("Variante ERP duplicada.");
    variants.add(variant);
    const matches=sale["Movto Pedidos comercial"].filter(line=>String(row.f120_id)===line.f431_id_item && String(row.f121_id_ext1_detalle).trim()===line.f431_id_ext1_detalle && String(row.f121_id_ext2_detalle).trim()===line.f431_id_ext2_detalle);
    if (matches.length!==1 || String(row.f431_id_unidad_medida).trim()!==matches[0].f431_id_unidad_medida) throw new Error("Variante o unidad incompatible.");
    const ordered=quantity(row.f431_cant_pedida_base), committed=quantity(row.f431_cant_comprometida_base), remitted=quantity(row.f431_cant_remisionada_base), invoiced=quantity(row.f431_cant_facturada_base);
    if (ordered<=0 || ordered!==Number(matches[0].f431_cant_pedida_base) || committed+remitted>ordered+0.000001 || invoiced>remitted+0.000001)
      throw new Error("Cantidades inconsistentes con la venta.");
    const deliveryDate=String(row.f431_fecha_entrega ?? "").slice(0,10);
    return {itemId:String(row.f120_id),extension1:String(row.f121_id_ext1_detalle).trim(),extension2:String(row.f121_id_ext2_detalle).trim(),warehouse:"104",unit:String(row.f431_id_unidad_medida).trim(),ordered,committed,remitted,invoiced,deliveryDate:/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)?deliveryDate:null};
  });
  const all=(key:"committed"|"remitted"|"invoiced")=>lines.every(line=>line[key]===line.ordered);
  const any=(key:"committed"|"remitted"|"invoiced")=>lines.some(line=>line[key]>0);
  const state=first.f430_ind_estado===9?"cancelled":all("invoiced")?"invoiced":any("invoiced")?"partially_invoiced":all("remitted")?"remitted":any("remitted")?"partially_remitted":all("committed")?"committed":any("committed")?"partially_committed":"awaiting_commitment";
  return {document:`001-${orderType}-${first.f430_consec_docto}`,reference,state,erpStateCode:first.f430_ind_estado,lines};
}
