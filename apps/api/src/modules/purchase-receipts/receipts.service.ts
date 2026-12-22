import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { ConektaReceiptsClient } from "../../integrations/conekta/conekta-receipts.client";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { buildReceiptPayload, ReceiptConfig, VerifiedReceiptLine } from "./receipt.policy";

export interface ReceiptPreview {
  purchaseJobId: string;
  config: ReceiptConfig;
  lines: VerifiedReceiptLine[];
  confirmedPurchaseAndPricing: boolean;
}
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replaceAll("-", "");

@Injectable()
export class ReceiptsService {
  constructor(private readonly db: Database, private readonly conekta: ConektaReceiptsClient) {}

  async preview(user: Principal, input: ReceiptPreview) {
    requireOperations(user);
    if (input.confirmedPurchaseAndPricing !== true)
      throw new ConflictException("Primero verifica la O.C. aprobada, proveedor, sucursal, cantidades pendientes y descuento en QA.");
    const id = await this.db.transaction(async client => {
      const job = (await client.query("SELECT * FROM seller_purchase_jobs WHERE id=$1 FOR UPDATE", [input.purchaseJobId])).rows[0];
      if (!job?.source) throw new ConflictException("Falta la fuente de la compra.");
      let payload;
      try { payload = buildReceiptPayload(job.source, input.config, input.lines, job.discount_bps); }
      catch { throw new BadRequestException("La entrada no corresponde a la fuente o contiene datos inválidos."); }
      // Se reserva una entrada completa por O.C.; no se permite cambiar una captura ya reservada.
      const old = (await client.query("SELECT id,payload=$2::jsonb AS same,purchase_job_id FROM seller_purchase_receipts WHERE purchase_document=$1", [input.config.purchaseDocument, JSON.stringify(payload)])).rows[0];
      if (old) {
        if (!old.same || old.purchase_job_id !== input.purchaseJobId) throw new ConflictException("La O.C. ya tiene otra entrada preparada.");
        await client.query("UPDATE seller_purchase_receipts SET created_at=clock_timestamp() WHERE id=$1 AND state='preview'", [old.id]);
        await client.query("INSERT INTO seller_purchase_receipt_audit(receipt_id,actor,event) VALUES($1,$2,'purchase_snapshot_reverified')", [old.id, user.id]);
        return old.id;
      }
      const record = (await client.query(`INSERT INTO seller_purchase_receipts
        (purchase_job_id,purchase_document,reference,config,source_snapshot,payload,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [input.purchaseJobId, input.config.purchaseDocument, input.config.reference,
        JSON.stringify(input.config), JSON.stringify({ purchase: job.source, discountBps: job.discount_bps, lines: input.lines, confirmedPurchaseAndPricing: true }), JSON.stringify(payload), user.id])).rows[0];
      await client.query("INSERT INTO seller_purchase_receipt_audit(receipt_id,actor,event) VALUES($1,$2,'purchase_and_pricing_verified_preview')", [record.id, user.id]);
      return record.id;
    });
    return this.detail(user, id);
  }

  async overview(user: Principal) {
    requireOperations(user);
    return (await this.db.pool.query("SELECT id,purchase_job_id,purchase_document,reference,state,verified_document,created_at FROM seller_purchase_receipts ORDER BY created_at DESC LIMIT 100")).rows;
  }
  async detail(user: Principal, id: string) {
    requireOperations(user);
    const row = (await this.db.pool.query("SELECT * FROM seller_purchase_receipts WHERE id=$1", [id])).rows[0];
    if (!row) throw new NotFoundException("Entrada no disponible.");
    return row;
  }
  async execute(user: Principal, id: string, reference: string) {
    requireOperations(user);
    this.conekta.configuration();
    const row = await this.db.transaction(async client => {
      const record = (await client.query("SELECT * FROM seller_purchase_receipts WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!record || record.reference !== reference) throw new ConflictException("Confirma la referencia de la entrada.");
      if (record.state !== "preview") return null;
      if (record.config.date !== today() || Date.now() - new Date(record.created_at).getTime() > 10 * 60 * 1000)
        throw new ConflictException("La captura está vencida; concilia nuevamente la O.C. antes de emitir.");
      await client.query("UPDATE seller_purchase_receipts SET state='sending',sent_at=clock_timestamp() WHERE id=$1", [id]);
      await client.query("INSERT INTO seller_purchase_receipt_audit(receipt_id,actor,event) VALUES($1,$2,'send_requested')", [id, user.id]);
      return record;
    });
    if (!row) return this.detail(user, id);
    try {
      const response = await this.conekta.send(row.payload);
      await this.db.transaction(async client => {
        // Aceptación del conector no sustituye la conciliación del movimiento de inventario.
        await client.query("UPDATE seller_purchase_receipts SET state=$2,response=$3 WHERE id=$1 AND state='sending'",
          [id, response.accepted ? "submitted" : "uncertain", JSON.stringify(response)]);
        await client.query("INSERT INTO seller_purchase_receipt_audit(receipt_id,actor,event) VALUES($1,$2,'response_received')", [id, user.id]);
      });
    } catch {
      await this.db.pool.query("UPDATE seller_purchase_receipts SET state='uncertain' WHERE id=$1 AND state='sending'", [id]);
    }
    return this.detail(user, id);
  }
  async verify(user: Principal, id: string, document: string) {
    requireOperations(user);
    await this.db.transaction(async client => {
      const row = (await client.query("SELECT * FROM seller_purchase_receipts WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!row || !["sending", "submitted", "uncertain", "confirmed"].includes(row.state)) throw new ConflictException("No hay envío que conciliar.");
      const [co, type] = row.purchase_document.split("-");
      if (!new RegExp(`^${co}-${row.config.documentType}-[1-9]\\d{0,7}$`).test(document) || !type)
        throw new BadRequestException("Documento de entrada incompatible.");
      if (row.verified_document && row.verified_document !== document) throw new ConflictException("La entrada ya se vinculó a otro documento.");
      if (row.state === "sending" && Date.now() - new Date(row.sent_at).getTime() < 3 * 60 * 1000)
        throw new ConflictException("El envío sigue en curso; espera su respuesta antes de conciliar.");
      await client.query("UPDATE seller_purchase_receipts SET state='confirmed',verified_document=$2 WHERE id=$1", [id, document]);
      await client.query("INSERT INTO seller_purchase_receipt_audit(receipt_id,actor,event,details) VALUES($1,$2,'inventory_and_oc_verified',$3)", [id, user.id, JSON.stringify({ document })]);
    });
    return this.detail(user, id);
  }
}
