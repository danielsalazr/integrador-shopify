import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { ConektaOrdersClient } from "../../integrations/conekta/conekta-orders.client";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { validateSiesaOrder } from "./siesa-order.policy";
import { applyOrderWarehouse, orderWarehouse } from "./order-warehouse";

@Injectable()
export class SiesaOrdersService {
  constructor(private readonly db: Database, private readonly conekta: ConektaOrdersClient) {}

  async detail(user: Principal, id: string) {
    requireOperations(user);
    const row = (await this.db.pool.query("SELECT * FROM siesa_order_attempts WHERE id=$1", [id])).rows[0];
    if (!row) throw new NotFoundException("Intento no disponible.");
    return row;
  }

  async preview(user: Principal, sourceKey: string, input: unknown) {
    requireOperations(user);
    const target = this.conekta.endpoint();
    let plan;
    try { plan = validateSiesaOrder(applyOrderWarehouse(input), target); } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Pedido inválido.");
    }
    return this.db.transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(42103020)");
      const previous = (await client.query("SELECT * FROM siesa_order_attempts WHERE source_key=$1 OR reference=$2", [sourceKey, plan.summary.reference])).rows[0];
      if (previous) {
        if (previous.source_key !== sourceKey || previous.payload_hash !== plan.hash || previous.target !== target)
          throw new ConflictException("La referencia ya corresponde a otro contenido. Revisar el intento existente.");
        return previous;
      }
      const row = (await client.query("INSERT INTO siesa_order_attempts(source_key,reference,target,payload_hash,payload,summary,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [sourceKey, plan.summary.reference, target, plan.hash, JSON.stringify(plan.payload), JSON.stringify(plan.summary), user.id])).rows[0];
      await client.query("INSERT INTO siesa_order_audit(attempt_id,actor,event) VALUES($1,$2,'preview_created')", [row.id, user.id]);
      return row;
    });
  }

  async execute(user: Principal, id: string, confirmedReference: string) {
    requireOperations(user);
    try { this.conekta.configuration(); } catch { throw new ConflictException("Revisa la configuración privada del conector QA."); }
    const claimed = await this.db.transaction(async client => {
      const row = (await client.query("SELECT * FROM siesa_order_attempts WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!row || row.target !== this.conekta.endpoint() || row.reference !== confirmedReference)
        throw new ConflictException("El destino o la referencia no corresponde al intento.");
      if (row.state !== "preview") return null;
      if (String(row.source_key).startsWith("eka:") && !(await client.query("SELECT 1 FROM eka_orders k JOIN delivery_orders o ON o.id=k.order_id WHERE k.sale_attempt_id=$1 AND o.status='in_house' AND o.assigned_seller_id IS NULL",[id])).rowCount)
        throw new ConflictException("El pedido debe estar vinculado a la gestión EKA antes de crear la venta.");
      if (row.payload["Movto Pedidos comercial"].some((line: Record<string, unknown>) => line.f431_id_bodega !== orderWarehouse()))
        throw new ConflictException("La vista previa utiliza otra bodega. Prepara un nuevo intento con la bodega configurada antes de enviar.");
      if (validateSiesaOrder(row.payload, row.target).hash !== row.payload_hash) throw new ConflictException("Cambió la vista previa.");
      await client.query("UPDATE siesa_order_attempts SET state='sending',sent_at=clock_timestamp() WHERE id=$1", [id]);
      await client.query("INSERT INTO siesa_order_audit(attempt_id,actor,event) VALUES($1,$2,'write_attempt')", [id, user.id]);
      return row;
    });
    if (!claimed) return this.detail(user, id);
    try {
      const result = await this.conekta.send(validateSiesaOrder(claimed.payload, claimed.target).payload);
      await this.db.transaction(async client => {
        await client.query("UPDATE siesa_order_attempts SET state=$2,http_status=$3,response=$4,message=$5 WHERE id=$1",
          [id, result.accepted ? "accepted" : "requires_review", result.httpStatus, JSON.stringify(result.body),
            result.accepted ? "Conecta respondió codigo=0. Pendiente validación del documento en Siesa QA." : "Respuesta pendiente de revisión. No se reenvía automáticamente."]);
        await client.query("INSERT INTO siesa_order_audit(attempt_id,actor,event) VALUES($1,$2,$3)", [id, user.id, result.accepted ? "response_accepted" : "response_requires_review"]);
      });
    } catch {
      // También cubre respuesta recibida cuyo guardado falló. Nunca volver a enviar.
      await this.db.pool.query("UPDATE siesa_order_attempts SET state='uncertain',message='Resultado ambiguo. Consultar Siesa QA antes de repetir.' WHERE id=$1 AND state='sending'", [id]);
    }
    return this.detail(user, id);
  }
}
