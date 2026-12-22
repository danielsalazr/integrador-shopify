import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Database } from "../../database/database";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { CreateReferenceMappingDto, SimulateCandidateDto } from "./simulation.dto";
import { evaluateReferences, parseHistory, ReferenceMapping, VariantKey } from "./simulation.policy";
const STORE = "local-demo";
@Injectable()
export class SimulationService {
  constructor(private readonly db: Database) {}
  async overview(user: Principal) {
    requireOperations(user);
    return this.db.transaction(async client => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const mappings = (await client.query('SELECT id,sku,item_id AS "itemId",extension1_code AS "extension1Code",extension2_code AS "extension2Code",unit_code AS "unitCode" FROM reference_mappings WHERE store_key=$1 ORDER BY sku', [STORE])).rows;
      const orders = (await client.query('SELECT id,number FROM delivery_orders WHERE store_key=$1 ORDER BY created_at DESC LIMIT 100', [STORE])).rows;
      const histories = (await client.query('SELECT h.id,h.seller_id AS "sellerId",s.name AS "sellerName",h.captured_at AS "capturedAt",h.variant_count AS "variantCount",h.source_hash AS "sourceHash" FROM simulation_histories h JOIN sellers s ON s.id=h.seller_id ORDER BY h.imported_at DESC LIMIT 100')).rows;
      const evaluations = (await client.query('SELECT e.id,e.outcome,e.created_at AS "createdAt",o.number AS "orderNumber",s.name AS "sellerName" FROM candidate_simulations e JOIN delivery_orders o ON o.id=e.order_id JOIN sellers s ON s.id=e.seller_id ORDER BY e.created_at DESC LIMIT 20')).rows;
      return { mappings, orders, histories, evaluations };
    });
  }
  async map(user: Principal, input: CreateReferenceMappingDto) {
    requireOperations(user);
    const unit = input.unitCode ?? null;
    return this.db.transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(42103013)");
      const previous = (await client.query("SELECT * FROM reference_mappings WHERE store_key=$1 AND sku=$2", [STORE, input.sku])).rows[0];
      if (previous) {
        if (previous.item_id !== input.itemId || previous.extension1_code !== input.extension1Code || previous.extension2_code !== input.extension2Code || previous.unit_code !== unit)
          throw new ConflictException("El SKU ya tiene otra equivalencia. Su corrección requiere revisión.");
        return { id: previous.id, replayed: true };
      }
      const result = await client.query("INSERT INTO reference_mappings(store_key,sku,item_id,extension1_code,extension2_code,unit_code,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [STORE, input.sku, input.itemId, input.extension1Code, input.extension2Code, unit, user.id]);
      return { id: result.rows[0].id, replayed: false };
    });
  }
  async importHistory(user: Principal, sellerId: string, buffer: Buffer) {
    requireOperations(user);
    return this.db.transaction(async client => {
      const seller = (await client.query("SELECT siesa_customer_nit FROM sellers WHERE id=$1 FOR SHARE", [sellerId])).rows[0];
      if (!seller) throw new NotFoundException("Seller no disponible.");
      if (!seller.siesa_customer_nit) throw new ConflictException("Asocia primero el NIT del seller.");
      const parsed = parseHistory(buffer, seller.siesa_customer_nit);
      const hash = createHash("sha256").update(buffer).digest("hex");
      const inserted = await client.query("INSERT INTO simulation_histories(seller_id,source_hash,query_hash,captured_at,imported_by,company,operation_center,months,variant_count) VALUES ($1,$2,$3,$4,$5,'1','001',6,$6) ON CONFLICT(seller_id,source_hash) DO NOTHING RETURNING id", [sellerId, hash, parsed.queryHash, parsed.capturedAt, user.id, parsed.refs.length]);
      if (!inserted.rowCount) {
        const previous = (await client.query("SELECT id FROM simulation_histories WHERE seller_id=$1 AND source_hash=$2", [sellerId, hash])).rows[0];
        return { id: previous.id, replayed: true };
      }
      const id = inserted.rows[0].id;
      if (parsed.refs.length) await client.query("INSERT INTO simulation_history_references(history_id,item_id,extension1_code,extension2_code) SELECT $1,x.item_id,x.extension1_code,x.extension2_code FROM jsonb_to_recordset($2::jsonb) AS x(item_id integer,extension1_code text,extension2_code text)", [id, JSON.stringify(parsed.refs.map(ref => ({ item_id: ref.itemId, extension1_code: ref.extension1Code, extension2_code: ref.extension2Code })))]);
      return { id, replayed: false };
    });
  }
  async simulate(user: Principal, input: SimulateCandidateDto) {
    requireOperations(user);
    return this.db.transaction(async client => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const order = (await client.query("SELECT id,number,store_key FROM delivery_orders WHERE id=$1 AND store_key=$2", [input.orderId, STORE])).rows[0];
      const seller = (await client.query("SELECT id,name,active,siesa_customer_nit IS NOT NULL AS has_identity FROM sellers WHERE id=$1", [input.sellerId])).rows[0];
      if (!order || !seller) throw new NotFoundException("Pedido o seller no disponible.");
      const history = (await client.query("SELECT id,source_hash,captured_at,variant_count FROM simulation_histories WHERE seller_id=$1 AND ($2::uuid IS NULL OR id=$2) ORDER BY imported_at DESC LIMIT 1", [seller.id, input.historyId ?? null])).rows[0];
      if (input.historyId && !history) throw new NotFoundException("El histórico no corresponde al seller.");
      const lines = (await client.query('SELECT reference_key AS sku,quantity FROM delivery_order_lines WHERE order_id=$1 ORDER BY id', [order.id])).rows;
      const mappings = (await client.query<ReferenceMapping>('SELECT id,sku,item_id AS "itemId",extension1_code AS "extension1Code",extension2_code AS "extension2Code",unit_code AS "unitCode" FROM reference_mappings WHERE store_key=$1 AND sku=ANY($2::text[])', [order.store_key, lines.map(line => line.sku)])).rows;
      const refs = history ? (await client.query<VariantKey>('SELECT item_id AS "itemId",extension1_code AS "extension1Code",extension2_code AS "extension2Code" FROM simulation_history_references WHERE history_id=$1', [history.id])).rows : null;
      const evaluated = evaluateReferences(lines, mappings, refs, seller.active && seller.has_identity);
      const evidence = { ...evaluated, order: { id: order.id, number: order.number }, seller: { id: seller.id, name: seller.name },
        history: history ? { id: history.id, sourceHash: history.source_hash, capturedAt: history.captured_at, variantCount: history.variant_count, source: "manual_lab" } : null,
        scope: { company: "1", operationCenter: "001", months: 6 },
        warnings: [...(!evaluated.sellerActive ? ["El seller está inactivo o no tiene identidad Siesa asociada."] : []), "Simulación provisional: el histórico se cargó manualmente; reglas comerciales y vigencia pendientes.", "Se comparan ítem y extensiones. La unidad de medida está pendiente de validar.", "Las compras históricas no garantizan inventario disponible del seller."],
        assignmentChanged: false };
      const saved = await client.query("INSERT INTO candidate_simulations(order_id,seller_id,history_id,actor_id,outcome,evidence) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,created_at", [order.id, seller.id, history?.id ?? null, user.id, evaluated.outcome, JSON.stringify(evidence)]);
      return { id: saved.rows[0].id, createdAt: saved.rows[0].created_at, ...evidence };
    });
  }
  async detail(user: Principal, id: string) {
    requireOperations(user);
    const row = (await this.db.pool.query("SELECT id,created_at,evidence FROM candidate_simulations WHERE id=$1", [id])).rows[0];
    if (!row) throw new NotFoundException("Simulación no disponible.");
    return { id: row.id, createdAt: row.created_at, ...row.evidence };
  }
}
