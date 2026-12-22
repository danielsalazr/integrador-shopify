import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { ErpPurchasesClient } from "../../integrations/erp-purchases/erp-purchases.client";
import { ConektaOutboundClient } from "../../integrations/conekta/conekta-outbound.client";
import { Principal } from "../auth/auth.types";
import { requireOperations } from "../auth/auth.guard";
import { buildCommitment, buildInvoice, buildRemission, documentParts, OutboundStage, OutboundFlowConfig, InvoiceTransport, invoiceTransportFields } from "./outbound.policy";

@Injectable()
export class OutboundService {
  constructor(private readonly db: Database, private readonly soap: ErpPurchasesClient, private readonly conekta: ConektaOutboundClient) {}
  async overview(user: Principal) {
    requireOperations(user);
    return (await this.db.pool.query("SELECT id,stage,order_document,state,verified_document,created_at FROM siesa_outbound_steps ORDER BY created_at DESC LIMIT 100")).rows;
  }
  async detail(user: Principal, id: string) {
    requireOperations(user);
    const row = (await this.db.pool.query("SELECT * FROM siesa_outbound_steps WHERE id=$1", [id])).rows[0];
    if (!row) throw new NotFoundException("Paso no disponible.");
    return row;
  }
  async preview(user: Principal, saleAttemptId: string, stage: OutboundStage, source: any, confirmedSource: boolean) {
    requireOperations(user);
    if (confirmedSource !== true) throw new ConflictException("Verifica documento, líneas, saldo y parámetros comerciales en Siesa QA.");
    const id = await this.db.transaction(async client => {
      const sale = (await client.query("SELECT * FROM siesa_order_attempts WHERE id=$1 AND state='accepted' FOR UPDATE", [saleAttemptId])).rows[0];
      if (!sale) throw new ConflictException("Falta pedido de venta aceptado.");
      if (String(sale.source_key).startsWith("eka:") || /GESTION\s*=\s*EKA/i.test(String(sale.payload?.Pedidos?.[0]?.f430_notas ?? "")))
        throw new ConflictException("Los pedidos EKA se comprometen, remisionan y facturan fuera del integrador, mediante operación y Aurora.");
      const parentStage = stage === "invoice" ? "remission" : "commitment";
      const parent = stage === "commitment" ? null : (await client.query("SELECT * FROM siesa_outbound_steps WHERE sale_attempt_id=$1 AND stage=$2 AND state='confirmed'", [saleAttemptId,parentStage])).rows[0];
      if (stage !== "commitment" && !parent) throw new ConflictException("Primero concilia el paso anterior.");
      let request: any, orderDocument: string, prefix: string;
      try {
        orderDocument = parent?.order_document ?? source.orderDocument;
        const doc = documentParts(orderDocument);
        if (stage === "commitment") request = { connectorLines: buildCommitment(source, sale.payload), orderRowId: source.orderRowId };
        else if (stage === "remission") request = { payload: buildRemission(orderDocument, source, sale.payload), date: source.date };
        else if (stage === "invoice") request = { payload: buildInvoice(parent.verified_document, source, sale.payload), date: source.date };
        else throw new Error("Paso inválido.");
        prefix = stage === "commitment" ? `${doc.co}-${doc.type}-` : `${doc.co}-${source.type}-`;
      } catch { throw new BadRequestException("Datos incompatibles con el contrato o el pedido de venta."); }
      const previous = (await client.query("SELECT id,request=$3::jsonb AS same FROM siesa_outbound_steps WHERE sale_attempt_id=$1 AND stage=$2", [saleAttemptId,stage,JSON.stringify(request)])).rows[0];
      if (previous) {
        if (!previous.same) throw new ConflictException("El paso ya está registrado con otro contenido; concilia antes de corregir.");
        return previous.id;
      }
      const row = (await client.query(`INSERT INTO siesa_outbound_steps(sale_attempt_id,stage,parent_id,order_document,expected_prefix,request,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [saleAttemptId,stage,parent?.id,orderDocument,prefix,JSON.stringify(request),user.id])).rows[0];
      await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event) VALUES($1,$2,'source_verified_preview')", [row.id,user.id]);
      return row.id;
    });
    return this.detail(user,id);
  }
  async execute(user: Principal, id: string, confirmedOrderDocument: string) {
    requireOperations(user);
    const current = await this.detail(user,id);
    if (current.stage === "commitment") this.soap.configuration(); else this.conekta.configuration();
    const row = await this.db.transaction(async client => {
      const job = (await client.query("SELECT * FROM siesa_outbound_steps WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (job.order_document !== confirmedOrderDocument) throw new ConflictException("Confirma el pedido Siesa.");
      if (job.state !== "preview") return null;
      if (Date.now() - new Date(job.created_at).getTime() > 10 * 60 * 1000) throw new ConflictException("Captura vencida; concilia nuevamente antes de emitir.");
      if (job.request.date && job.request.date !== new Intl.DateTimeFormat("en-CA", {timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()).replaceAll("-",""))
        throw new ConflictException("La fecha debe ser la actual de Bogotá.");
      await client.query("UPDATE siesa_outbound_steps SET state='sending',sent_at=clock_timestamp() WHERE id=$1", [id]);
      await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event) VALUES($1,$2,'send_requested')", [id,user.id]);
      return job;
    });
    if (!row) return this.detail(user,id);
    try {
      const result = row.stage === "commitment" ? await this.soap.send(row.request.connectorLines) : await this.conekta.send(row.stage,row.request.payload);
      let state: string;
      if ("validationErrors" in result) state = result.validationErrors.length ? "rejected" : result.httpStatus >= 200 && result.httpStatus < 300 ? "submitted" : "uncertain";
      else state = result.accepted ? "submitted" : "uncertain";
      await this.db.pool.query("UPDATE siesa_outbound_steps SET state=$2,response=$3 WHERE id=$1 AND state='sending'",[id,state,JSON.stringify(result)]);
    } catch {
      await this.db.pool.query("UPDATE siesa_outbound_steps SET state='uncertain' WHERE id=$1 AND state='sending'",[id]);
    }
    return this.detail(user,id);
  }
  async verify(user: Principal, id: string, document: string, confirmedErpState: boolean) {
    requireOperations(user);
    if (confirmedErpState !== true) throw new ConflictException("Verifica las cantidades, estado y vínculo al documento anterior en QA.");
    await this.db.transaction(async client => {
      const row = (await client.query("SELECT * FROM siesa_outbound_steps WHERE id=$1 FOR UPDATE",[id])).rows[0];
      if (!row || !["sending","submitted","uncertain","rejected","confirmed"].includes(row.state)) throw new ConflictException("No hay envío que conciliar.");
      documentParts(document);
      if (!document.startsWith(row.expected_prefix) || (row.stage === "commitment" && document !== row.order_document) ||
          (row.verified_document && row.verified_document !== document)) throw new ConflictException("Documento incompatible con el paso.");
      if (row.state === "sending" && Date.now()-new Date(row.sent_at).getTime()<180000) throw new ConflictException("El envío sigue en curso.");
      await client.query("UPDATE siesa_outbound_steps SET state='confirmed',verified_document=$2 WHERE id=$1",[id,document]);
      await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event,details) VALUES($1,$2,'erp_state_verified',$3)",[id,user.id,JSON.stringify({document})]);
    });
    return this.detail(user,id);
  }
  async reviseCommitment(user: Principal, id: string, source: any, confirmedNoEffect: boolean) {
    requireOperations(user);
    if (confirmedNoEffect !== true) throw new ConflictException("Primero comprueba que no hubo compromiso parcial ni otro efecto en QA.");
    await this.db.transaction(async client => {
      const row = (await client.query("SELECT * FROM siesa_outbound_steps WHERE id=$1 FOR UPDATE",[id])).rows[0];
      if (!row || row.stage !== "commitment" || row.state !== "rejected" || !row.response?.validationErrors?.length || source.orderDocument !== row.order_document || source.orderRowId !== row.request.orderRowId)
        throw new ConflictException("Solo se puede revisar un compromiso explícitamente rechazado del mismo pedido.");
      const sale = (await client.query("SELECT payload FROM siesa_order_attempts WHERE id=$1",[row.sale_attempt_id])).rows[0];
      let request;
      try { request = {connectorLines:buildCommitment(source,sale.payload),orderRowId:source.orderRowId}; }
      catch { throw new BadRequestException("La revisión no corresponde al pedido."); }
      const same = (await client.query("SELECT request=$2::jsonb AS same FROM siesa_outbound_steps WHERE id=$1",[id,JSON.stringify(request)])).rows[0].same;
      if (same) throw new ConflictException("La revisión debe corregir el contrato.");
      await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event,details) VALUES($1,$2,'rejected_commitment_revised',$3)",[id,user.id,JSON.stringify({previousRequest:row.request,previousResponse:row.response,confirmedNoEffect:true})]);
      await client.query("UPDATE siesa_outbound_steps SET request=$2,state='preview',response=NULL,sent_at=NULL,created_at=clock_timestamp() WHERE id=$1",[id,JSON.stringify(request)]);
    });
    return this.detail(user,id);
  }
  /** Orquestación QA: solo continúa con documentos conciliados por las consultas reales de Aurora. */
  async remitAndInvoice(user: Principal, saleAttemptId: string, source: OutboundFlowConfig, confirmedSource: boolean) {
    requireOperations(user);
    const remission = await this.preview(user,saleAttemptId,"remission",source,confirmedSource);
    const commitment = (await this.db.pool.query("SELECT request FROM siesa_outbound_steps WHERE id=$1",[remission.parent_id])).rows[0];
    const orderRowId = commitment.request.orderRowId;
    if (!Number.isSafeInteger(orderRowId) || orderRowId <= 0) throw new ConflictException("Falta vínculo interno del pedido.");
    let adopted = false;
    if (remission.state === "preview") {
      const previous = await this.conekta.query("ekacorporacion_ultima_remision_de_pedido",`rowidDocumento=${orderRowId}`);
      if (previous.length > 1) throw new ConflictException("Hay varias remisiones; concilia antes de emitir.");
      if (previous.length === 1) {
        const found = previous[0], order = documentParts(remission.order_document);
        if (String(found.tipo_remision ?? found.remissionType ?? "").trim() !== source.type || Number(found.row_id_pedido ?? found.rowIdOrder) !== orderRowId ||
            String(found.tipo_pedido ?? found.orderType ?? "").trim() !== order.type || String(found.numero_pedido ?? found.orderConsecutive ?? "") !== order.number ||
            !(found.fecha_aprobacion ?? found.approvalDate)) throw new ConflictException("La remisión existente no corresponde al pedido o no está aprobada.");
        await this.db.transaction(async client => {
          const changed = await client.query("UPDATE siesa_outbound_steps SET state='submitted',response=$2 WHERE id=$1 AND state='preview' RETURNING id",[remission.id,JSON.stringify({reconciledExisting:true})]);
          if (changed.rowCount) await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event) VALUES($1,$2,'existing_remission_found_no_write')",[remission.id,user.id]);
        });
        adopted = true;
      }
    }
    const sent = adopted ? await this.detail(user,remission.id) : await this.execute(user,remission.id,remission.order_document);
    if (["preview","sending","rejected"].includes(sent.state)) throw new ConflictException("La remisión aún no puede facturarse.");
    const rows = await this.conekta.query("ekacorporacion_ultima_remision_de_pedido",`rowidDocumento=${orderRowId}`);
    const doc = documentParts(sent.order_document);
    if (rows.length !== 1) throw new ConflictException("Concilia la remisión antes de facturar; no se repetirá su envío.");
    const rem = rows[0];
    const remType = String(rem.tipo_remision ?? rem.remissionType ?? "").trim();
    const remNumber = String(rem.numero_remision ?? rem.remissionConsecutive ?? "");
    const orderType = String(rem.tipo_pedido ?? rem.orderType ?? "").trim();
    const orderNumber = String(rem.numero_pedido ?? rem.orderConsecutive ?? "");
    const rowId = Number(rem.row_id_pedido ?? rem.rowIdOrder);
    const remDocument = `${doc.co}-${remType}-${remNumber}`;
    if (orderType !== doc.type || orderNumber !== doc.number || rowId !== orderRowId || remType !== source.type || !(rem.fecha_aprobacion ?? rem.approvalDate))
      throw new ConflictException("La remisión consultada no corresponde al pedido o no está aprobada.");
    await this.verify(user,sent.id,remDocument,true);
    const detailRows = await this.conekta.query("ekacorporacion_remision",`tipo='${remType}'|consecutivo ='${documentParts(remDocument).number}'`);
    if (detailRows.length !== 1) throw new ConflictException("Falta el detalle comercial verificado de remisión.");
    const detail = detailRows[0];
    if (String(detail.tipo_remision ?? detail.remissionType ?? "").trim() !== remType || Number(detail.numero_remision ?? detail.remissionConsecutive) !== Number(remNumber) ||
        Number(detail.row_id_pedido ?? detail.rowIdOrder) !== orderRowId)
      throw new ConflictException("Detalle de remisión incompatible.");
    const types = await this.conekta.query("ekacorporacion_relacion_documentos_remision_factura",`tipo_remision='${remType}'`);
    if (types.length !== 1 || String(types[0].documento_origen ?? types[0].originDocument ?? "").trim() !== remType)
      throw new ConflictException("Falta una única relación remisión-factura validada.");
    const invoiceType = String(types[0].documento_destino ?? types[0].destinyDocument ?? "").trim();
    const days = Number(detail.dias_pago ?? detail.paymentDays);
    if (!Number.isSafeInteger(days) || days < 0 || days > 3650) throw new ConflictException("Plazo de pago no reconocido.");
    const date = source.date;
    const due = new Date(`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T00:00:00Z`);
    // Misma regla de Aurora: días de pago + 1. Se conserva explícita para validación comercial.
    due.setUTCDate(due.getUTCDate()+days+1);
    const invoice = await this.preview(user,saleAttemptId,"invoice",{type:invoiceType,date,dueDate:due.toISOString().slice(0,10).replaceAll("-",""),sellerCode:String(detail.identificacion_vendedor ?? detail.sellerIdentification ?? "").trim(),transport:source.invoiceTransport},true);
    const existing = await this.conekta.query("ekacorporacion_factura",`tipo='${remType}'|consecutivo ='${remNumber}'`);
    if (existing.length > 1) throw new ConflictException("Hay varias facturas relacionadas; concilia antes de continuar.");
    if (existing.length === 1) {
      const found = existing[0];
      if (String(found.tipo_remision ?? found.typeDocumentRemission ?? "").trim() !== remType || Number(found.consecutivo_remision ?? found.consecutiveDocumentRemission) !== Number(remNumber) ||
          String(found.tipo_factura ?? found.typeDocumentInvoice ?? "").trim() !== invoiceType)
        throw new ConflictException("La factura existente no corresponde al flujo esperado.");
      await this.db.transaction(async client => {
        const changed = await client.query("UPDATE siesa_outbound_steps SET state='submitted',response=$2 WHERE id=$1 AND state='preview' RETURNING id",[invoice.id,JSON.stringify({reconciledExisting:true})]);
        if (changed.rowCount) await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event) VALUES($1,$2,'existing_invoice_found_no_write')",[invoice.id,user.id]);
      });
    }
    const result = existing.length ? await this.detail(user,invoice.id) : await this.execute(user,invoice.id,sent.order_document);
    if (["preview","sending","rejected"].includes(result.state)) return {remission:await this.detail(user,sent.id),invoice:result};
    const invoices = existing.length ? existing : await this.conekta.query("ekacorporacion_factura",`tipo='${remType}'|consecutivo ='${remNumber}'`);
    if (invoices.length !== 1) return {remission:await this.detail(user,sent.id),invoice:result};
    const found = invoices[0];
    if (String(found.tipo_remision ?? found.typeDocumentRemission ?? "").trim() !== remType || Number(found.consecutivo_remision ?? found.consecutiveDocumentRemission) !== Number(remNumber))
      throw new ConflictException("La factura consultada no corresponde a la remisión.");
    const foundType = String(found.tipo_factura ?? found.typeDocumentInvoice ?? "").trim();
    const foundNumber = String(found.consecutivo_factura ?? found.consecutiveDocumentInvoice ?? "");
    if (foundType !== invoiceType) throw new ConflictException("Tipo de factura incompatible.");
    await this.verify(user,result.id,`${doc.co}-${foundType}-${foundNumber}`,true);
    await this.db.pool.query("INSERT INTO siesa_outbound_audit(step_id,actor,event,details) VALUES($1,$2,'conekta_documents_reconciled',$3)",[result.id,user.id,JSON.stringify({remission:remDocument,invoice:`${doc.co}-${foundType}-${foundNumber}`,paymentDays:days,dueDate:invoice.request.payload.CuotasCxC[0].F353_FECHA_VCTO})]);
    return {remission:await this.detail(user,sent.id),invoice:await this.detail(user,result.id)};
  }
  async reviseInvoiceTransport(user: Principal, id: string, transport: InvoiceTransport, confirmedNoEffect: boolean) {
    requireOperations(user);
    if (confirmedNoEffect !== true) throw new ConflictException("Primero comprueba que no existe factura en QA.");
    let fields;
    try { fields = invoiceTransportFields(transport); } catch { throw new BadRequestException("Perfil de transporte inválido."); }
    await this.db.transaction(async client => {
      const row = (await client.query("SELECT * FROM siesa_outbound_steps WHERE id=$1 FOR UPDATE",[id])).rows[0];
      const body = row?.response?.body;
      if (!row || row.stage !== "invoice" || !["rejected","uncertain"].includes(row.state) || !Array.isArray(body?.detalle) ||
          !body.detalle.some((item:any)=>typeof item?.f_detalle === "string") || body.codigo === 0 || body.codigo === "0")
        throw new ConflictException("Solo se puede corregir un rechazo explícito de Conecta, nunca un timeout.");
      const request = structuredClone(row.request);
      Object.assign(request.payload.Doctoventascomercial[0],fields);
      const same = (await client.query("SELECT request=$2::jsonb AS same FROM siesa_outbound_steps WHERE id=$1",[id,JSON.stringify(request)])).rows[0].same;
      if (same) throw new ConflictException("Debes corregir el perfil de transporte.");
      await client.query("INSERT INTO siesa_outbound_audit(step_id,actor,event,details) VALUES($1,$2,'rejected_invoice_transport_revised',$3)",[id,user.id,JSON.stringify({previousRequest:row.request,previousResponse:row.response,confirmedNoEffect:true})]);
      await client.query("UPDATE siesa_outbound_steps SET request=$2,state='preview',response=NULL,sent_at=NULL,created_at=clock_timestamp() WHERE id=$1",[id,JSON.stringify(request)]);
    });
    return this.detail(user,id);
  }
}
