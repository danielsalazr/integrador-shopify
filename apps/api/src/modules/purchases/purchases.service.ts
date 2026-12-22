import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { Principal } from "../auth/auth.types";
import { requireOperations } from "../auth/auth.guard";
import { ErpPurchasesClient } from "../../integrations/erp-purchases/erp-purchases.client";
import { buildPurchasePlan, discountBasisPoints, PurchaseConfig, PurchaseSource } from "./purchase.policy";

const dateInBogota = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(date).replaceAll("-", "");
interface PurchaseRevision {
  headerVersion: 7 | 9 | 10;
  confirmedNoDocument: boolean;
  requesterCode?: string;
  paymentTerms?: string;
  warehouse?: string;
  documentDate?: string;
}

@Injectable()
export class PurchasesService {
  constructor(private readonly db: Database, private readonly erp: ErpPurchasesClient) {}
  async overview(user: Principal) {
    requireOperations(user);
    const settings = (await this.db.pool.query("SELECT * FROM seller_purchase_settings WHERE id=true")).rows[0];
    const jobs = (await this.db.pool.query("SELECT j.id,j.order_id,o.number,j.state,j.discount_bps,j.trigger,j.message,j.verified_document,j.created_at FROM seller_purchase_jobs j JOIN delivery_orders o ON o.id=j.order_id ORDER BY j.created_at DESC LIMIT 50")).rows;
    return { settings, jobs, configured: this.erp.configured() };
  }
  async configure(user: Principal, discountPercent: string, enabled: boolean) {
    requireOperations(user);
    let points;
    try { points = discountBasisPoints(discountPercent); } catch { throw new BadRequestException("Descuento inválido."); }
    await this.db.pool.query("UPDATE seller_purchase_settings SET enabled=$1,discount_bps=$2,updated_at=clock_timestamp() WHERE id=true", [enabled, points]);
    return this.overview(user);
  }
  async registerSource(user: Principal, orderId: string, saleAttemptId: string, config: PurchaseConfig) {
    requireOperations(user);
    return this.db.transaction(async client => {
      const order = (await client.query("SELECT * FROM delivery_orders WHERE id=$1 FOR UPDATE", [orderId])).rows[0];
      if (!order?.assigned_seller_id) throw new ConflictException("El pedido debe estar asignado al seller.");
      const sale = (await client.query("SELECT * FROM siesa_order_attempts WHERE id=$1 AND state='accepted'", [saleAttemptId])).rows[0];
      if (!sale) throw new ConflictException("La venta Siesa debe estar aceptada.");
      const orderLines = (await client.query("SELECT reference_key,quantity FROM delivery_order_lines WHERE order_id=$1 ORDER BY id", [orderId])).rows;
      const salesLines = sale.payload["Movto Pedidos comercial"];
      if (!Array.isArray(salesLines) || salesLines.length !== orderLines.length) throw new ConflictException("La venta no corresponde a todas las líneas del pedido.");
      const source: PurchaseSource = {
        config, saleAttemptId,
        lines: orderLines.map(line => {
          const matches = salesLines.filter((item: any) => item.f431_codigo_barras === line.reference_key);
          if (matches.length !== 1 || Number(matches[0].f431_cant_pedida_base) !== line.quantity)
            throw new ConflictException("Las cantidades o equivalencias de venta no corresponden al despacho.");
          const item = matches[0];
          return { itemId: item.f431_id_item, extension1: item.f431_id_ext1_detalle, extension2: item.f431_id_ext2_detalle,
            barcode: item.f431_codigo_barras, unit: item.f431_id_unidad_medida, quantity: line.quantity, unitPrice: item.f431_precio_unitario };
        }),
      };
      try { buildPurchasePlan(source, 3000, dateInBogota(new Date())); }
      catch { throw new BadRequestException("La fuente o los parámetros de la O.C. no son válidos."); }
      const old = (await client.query("SELECT source FROM seller_purchase_sources WHERE order_id=$1", [orderId])).rows[0];
      if (old) {
        const equal = (await client.query("SELECT source=$2::jsonb AS equal FROM seller_purchase_sources WHERE order_id=$1", [orderId, JSON.stringify(source)])).rows[0].equal;
        if (!equal) throw new ConflictException("La fuente de compra ya está registrada con otros datos.");
        return { registered: true, replayed: true };
      }
      await client.query("INSERT INTO seller_purchase_sources(order_id,sale_attempt_id,source,reference,registered_by) VALUES($1,$2,$3,$4,$5)", [orderId, saleAttemptId, JSON.stringify(source), config.reference, user.id]);
      await client.query("UPDATE seller_purchase_jobs SET source=$2,state='queued' WHERE order_id=$1 AND state='awaiting_source'", [orderId, JSON.stringify(source)]);
      await client.query("INSERT INTO seller_purchase_audit(order_id,actor,event) VALUES($1,$2,'source_registered')", [orderId, user.id]);
      return { registered: true, replayed: false };
    });
  }
  async detail(user: Principal, id: string) {
    requireOperations(user);
    const job = (await this.db.pool.query("SELECT * FROM seller_purchase_jobs WHERE id=$1", [id])).rows[0];
    if (!job) throw new NotFoundException("Compra no disponible.");
    return { ...job, plan: job.source ? buildPurchasePlan(job.source, job.discount_bps, dateInBogota(job.created_at)) : null };
  }
  async preview(user: Principal, orderId: string) {
    requireOperations(user);
    const id = await this.db.transaction(async client => {
      await client.query("SELECT id FROM delivery_orders WHERE id=$1 FOR UPDATE", [orderId]);
      const old = (await client.query("SELECT id FROM seller_purchase_jobs WHERE order_id=$1", [orderId])).rows[0];
      if (old) return old.id;
      const source = (await client.query("SELECT source FROM seller_purchase_sources WHERE order_id=$1", [orderId])).rows[0];
      if (!source) throw new ConflictException("Falta registrar la fuente de la compra.");
      const job = (await client.query("INSERT INTO seller_purchase_jobs(order_id,trigger,discount_bps,source,state) SELECT $1,'manual_qa',discount_bps,$2,'preview' FROM seller_purchase_settings WHERE id=true RETURNING id", [orderId, JSON.stringify(source.source)])).rows[0];
      await client.query("INSERT INTO seller_purchase_audit(order_id,actor,event) VALUES($1,$2,'manual_qa_preview')", [orderId, user.id]);
      return job.id;
    });
    return this.detail(user, id);
  }
  async execute(user: Principal, id: string, reference: string) {
    requireOperations(user);
    const job = await this.detail(user, id);
    if (!job.source || job.source.config.reference !== reference) throw new ConflictException("Confirma la referencia de compra.");
    this.erp.configuration();
    await this.db.pool.query("UPDATE seller_purchase_jobs SET state='queued' WHERE id=$1 AND state='preview'", [id]);
    await this.db.pool.query("INSERT INTO seller_purchase_audit(order_id,actor,event) VALUES($1,$2,'manual_qa_execution_requested')", [job.order_id, user.id]);
    await this.process(id);
    return this.detail(user, id);
  }
  async process(id: string) {
    this.erp.configuration();
    const job = (await this.db.pool.query("UPDATE seller_purchase_jobs SET state='sending',sent_at=clock_timestamp() WHERE id=$1 AND state='queued' AND source IS NOT NULL RETURNING *", [id])).rows[0];
    if (!job) return;
    try {
      const plan = buildPurchasePlan(job.source, job.discount_bps, dateInBogota(job.created_at));
      const result = await this.erp.send(plan.connectorLines);
      const rejected = result.validationErrors?.length > 0;
      await this.db.pool.query("UPDATE seller_purchase_jobs SET state=$2,response=$3,message=$4 WHERE id=$1", [
        id, rejected ? "rejected" : "submitted", JSON.stringify(result),
        rejected ? result.validationErrors.join(" ") : "Respuesta recibida. Revisar resultado WSUNOEE y conciliar documento QA antes de repetir.",
      ]);
    } catch {
      await this.db.pool.query("UPDATE seller_purchase_jobs SET state='uncertain',message='Resultado ambiguo. Consultar la O.C. en Siesa QA antes de repetir.' WHERE id=$1", [id]);
    }
  }
  async reviseQa(user: Principal, id: string, revision: PurchaseRevision) {
    requireOperations(user);
    if (!revision.confirmedNoDocument) throw new ConflictException("Primero comprueba en Siesa QA que no se creó el documento.");
    await this.db.transaction(async client => {
      const job = (await client.query("SELECT * FROM seller_purchase_jobs WHERE id=$1 FOR UPDATE", [id])).rows[0];
      const message = job?.response?.result?.responseMessage;
      if (!job?.source || !["submitted", "rejected"].includes(job.state) || typeof message !== "string" || !message.includes("<f_detalle>"))
        throw new ConflictException("Solo puede corregirse una validación rechazada explícitamente por WSUNOEE.");
      const changes = Object.fromEntries(Object.entries(revision).filter(([key, value]) => key !== "confirmedNoDocument" && value !== undefined && value !== null));
      const config = { ...job.source.config, ...changes };
      const same = (await client.query("SELECT source->'config'=$2::jsonb AS same FROM seller_purchase_jobs WHERE id=$1", [id, JSON.stringify(config)])).rows[0].same;
      if (same)
        throw new ConflictException("La revisión debe cambiar un parámetro comercial o la versión.");
      await client.query("INSERT INTO seller_purchase_audit(order_id,actor,event,details) VALUES($1,$2,'qa_rejected_layout_revised',$3)", [
        job.order_id, user.id, JSON.stringify({ previousSource: job.source, previousResponse: job.response, revision }),
      ]);
      const source = { ...job.source, config };
      buildPurchasePlan(source, job.discount_bps, dateInBogota(job.created_at));
      await client.query("UPDATE seller_purchase_jobs SET source=$2,state='preview',response=NULL,sent_at=NULL,message='Diseño corregido tras verificar ausencia de documento QA.' WHERE id=$1", [id, JSON.stringify(source)]);
      await client.query("UPDATE seller_purchase_sources SET source=$2 WHERE order_id=$1", [job.order_id, JSON.stringify(source)]);
    });
    return this.detail(user, id);
  }
  async verify(user: Principal, id: string, document: string) {
    requireOperations(user);
    await this.db.transaction(async client => {
      const job = (await client.query("SELECT * FROM seller_purchase_jobs WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!job || !["submitted", "uncertain", "confirmed"].includes(job.state)) throw new ConflictException("La compra aún no tiene un envío que pueda verificarse.");
      if (job.state === "confirmed" && job.verified_document !== document) throw new ConflictException("La compra ya se verificó con otro documento.");
      await client.query("UPDATE seller_purchase_jobs SET state='confirmed',verified_document=$2,message='Documento QA verificado por operación.' WHERE id=$1", [id, document]);
      await client.query("INSERT INTO seller_purchase_audit(order_id,actor,event,details) VALUES($1,$2,'qa_document_verified',$3)", [job.order_id, user.id, JSON.stringify({ document })]);
    });
    return this.detail(user, id);
  }
}
