import { ConflictException, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PoolClient } from "pg";
import { Database } from "../../database/database";
import { CreateDemoOrderDto } from "./create-demo-order.dto";
import {
  offerDeadline,
  SEARCH_DURATION_MS,
  selectCandidate,
  Candidate,
} from "./dispatch.policy";

interface OrderRow {
  id: string;
  status: string;
  search_expires_at: Date;
  assigned_seller_id: string | null;
}
interface OfferRow {
  id: string;
  order_id: string;
  seller_id: string;
  status: string;
  expires_at: Date;
}

@Injectable()
export class DispatchService {
  constructor(private readonly db: Database) {}

  async createReviewedOrder(reviewId: string, actorId: string, allowNoCandidates = false) {
    return this.db.transaction(async client => {
      const now = await this.lock(client);
      const review = (await client.query("SELECT evidence,created_at FROM shopify_candidate_reviews WHERE id=$1", [reviewId])).rows[0];
      if (!review || now.getTime() - review.created_at.getTime() > 300000)
        throw new ConflictException("Actualiza la revisión antes de iniciar la oferta.");
      const evidence = review.evidence;
      const order = evidence.order;
      if (!evidence.orderUsable || !order.test || !order.domain || !order.lines.length)
        throw new ConflictException("El pedido debe ser de prueba, pagado y pendiente de preparación.");
      const existing = (await client.query("SELECT id FROM delivery_orders WHERE store_key=$1 AND external_id=$2", [order.domain, order.id])).rows[0];
      if (existing) return { orderId: existing.id, replayed: true };
      const candidates = evidence.results.filter((result: any) => result.outcome === "candidate").map((result: any) => result.seller.id);
      if (!candidates.length && !allowNoCandidates) throw new ConflictException("No hay sellers con todas las referencias verificadas.");
      const amount = order.totalPriceSet?.shopMoney;
      if (amount?.currencyCode !== "COP" || !/^\d+(\.0+)?$/.test(amount.amount) || !Number.isSafeInteger(Number(amount.amount)))
        throw new ConflictException("El total del pedido requiere revisión.");
      const total = Number(amount.amount);
      if (total > 9000000000000 || order.lines.some((line: any) => !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 100000))
        throw new ConflictException("El pedido excede los límites del piloto.");
      const created = (await client.query("INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,created_at,search_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [order.domain, order.id, order.name, "Por confirmar", total, createHash("sha256").update(JSON.stringify(order)).digest("hex"), now, new Date(now.getTime() + SEARCH_DURATION_MS)])).rows[0];
      const sample = evidence.results.find((result: any) => result.outcome === "candidate");
      const lines = sample?.lines ?? evidence.matchedLines;
      if (!lines?.length) throw new ConflictException("Faltan líneas verificadas.");
      for (const line of lines) {
        const mapping = line.mapping;
        if (!mapping) throw new ConflictException("Falta una equivalencia de catálogo.");
        const name = `${mapping.itemId} · ${mapping.extension1Code} · ${mapping.colorName ?? mapping.extension2Code} (${mapping.extension2Code})`;
        await client.query("INSERT INTO delivery_order_lines(order_id,reference_key,name,quantity) VALUES($1,$2,$3,$4)", [created.id, line.sku, name, line.quantity]);
      }
      await client.query("INSERT INTO shopify_dispatch_sources(order_id,review_id,candidate_ids) VALUES($1,$2,$3)", [created.id, reviewId, candidates]);
      await this.audit(client, created.id, "shopify_order_started", actorId, null, { reviewId, candidateIds: candidates });
      await this.advance(client, created.id, now);
      return { orderId: created.id, replayed: false };
    });
  }

  private async lock(client: PoolClient): Promise<Date> {
    // Serialización global inicial: protege la rotación entre pedidos concurrentes.
    // Reemplazar solo tras medir volumen, manteniendo las garantías de exclusividad.
    await client.query("SELECT pg_advisory_xact_lock(42103010)");
    return (
      await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")
    ).rows[0].now;
  }

  private async audit(
    client: PoolClient,
    orderId: string,
    event: string,
    actor = "system",
    offerId: string | null = null,
    details: object = {},
  ): Promise<void> {
    await client.query(
      "INSERT INTO dispatch_audit(order_id,event,actor,offer_id,details) VALUES ($1,$2,$3,$4,$5)",
      [orderId, event, actor, offerId, JSON.stringify(details)],
    );
  }

  async createDemoOrder(
    input: CreateDemoOrderDto,
    actorId = "operations",
  ): Promise<{ orderId: string; replayed: boolean }> {
    const hash = createHash("sha256")
      .update(
        JSON.stringify({
          externalId: input.externalId,
          number: input.number,
          city: input.city,
          totalCop: input.totalCop,
          lines: input.lines.map((line) => ({
            sku: line.sku,
            name: line.name,
            quantity: line.quantity,
          })),
        }),
      )
      .digest("hex");
    return this.db.transaction(async (client) => {
      const now = await this.lock(client);
      const existing = await client.query(
        "SELECT id,payload_hash FROM delivery_orders WHERE store_key=$1 AND external_id=$2",
        ["local-demo", input.externalId],
      );
      if (existing.rowCount) {
        if (existing.rows[0].payload_hash !== hash)
          throw new ConflictException(
            "La referencia externa ya existe con otro contenido.",
          );
        return { orderId: existing.rows[0].id as string, replayed: true };
      }
      const order = await client.query<{ id: string }>(
        "INSERT INTO delivery_orders(store_key,external_id,number,city,total_cop,payload_hash,created_at,search_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [
          "local-demo",
          input.externalId,
          input.number,
          input.city,
          input.totalCop,
          hash,
          now,
          new Date(now.getTime() + SEARCH_DURATION_MS),
        ],
      );
      const orderId = order.rows[0].id;
      for (const line of input.lines) {
        await client.query(
          "INSERT INTO delivery_order_lines(order_id,reference_key,name,quantity) VALUES ($1,$2,$3,$4)",
          [orderId, line.sku, line.name, line.quantity],
        );
      }
      await this.audit(client, orderId, "order_created", actorId);
      await this.advance(client, orderId, now);
      return { orderId, replayed: false };
    });
  }

  private async advance(
    client: PoolClient,
    orderId: string,
    now: Date,
  ): Promise<void> {
    const order = (
      await client.query<OrderRow>(
        "SELECT * FROM delivery_orders WHERE id=$1 FOR UPDATE",
        [orderId],
      )
    ).rows[0];
    if (!order || order.status !== "searching") return;
    const active = (
      await client.query<OfferRow>(
        "SELECT * FROM delivery_offers WHERE order_id=$1 AND status='offered'",
        [orderId],
      )
    ).rows[0];
    if (active && now < active.expires_at && now < order.search_expires_at)
      return;
    if (active) {
      await client.query(
        "UPDATE delivery_offers SET status='expired' WHERE id=$1",
        [active.id],
      );
      await this.audit(client, orderId, "offer_expired", "system", active.id);
    }
    await client.query(
      "UPDATE dispatch_tasks SET completed_at=$2 WHERE order_id=$1 AND completed_at IS NULL",
      [orderId, now],
    );
    if (now >= order.search_expires_at) {
      await client.query(
        "UPDATE delivery_orders SET status='in_house' WHERE id=$1",
        [orderId],
      );
      await this.audit(client, orderId, "in_house_after_search_deadline");
      return;
    }

    const lines = await client.query<{ reference_key: string }>(
      "SELECT DISTINCT reference_key FROM delivery_order_lines WHERE order_id=$1",
      [orderId],
    );
    const sellers = await client.query<{
      id: string;
      active: boolean;
      last_offer_turn: string;
      rotation_position: string;
      refs: string[];
    }>(
      `SELECT s.id,s.active,s.last_offer_turn,s.rotation_position,COALESCE(array_agg(h.reference_key) FILTER (WHERE h.reference_key IS NOT NULL),'{}') AS refs FROM sellers s LEFT JOIN seller_purchase_references h ON h.seller_id=s.id GROUP BY s.id`,
    );
    const tried = await client.query<{ seller_id: string }>(
      "SELECT seller_id FROM delivery_offers WHERE order_id=$1",
      [orderId],
    );
    const candidates: Candidate[] = sellers.rows.map((seller) => ({
      id: seller.id,
      active: seller.active,
      purchasedReferences: seller.refs,
      lastOfferTurn: Number(seller.last_offer_turn),
      rotationPosition: Number(seller.rotation_position),
    }));
    const source = (await client.query("SELECT candidate_ids FROM shopify_dispatch_sources WHERE order_id=$1", [orderId])).rows[0];
    if (source) {
      for (const seller of candidates) {
        seller.active = seller.active && source.candidate_ids.includes(seller.id);
        seller.purchasedReferences = seller.active ? lines.rows.map(line => line.reference_key) : [];
      }
    }
    const candidate = selectCandidate(
      lines.rows.map((line) => line.reference_key),
      candidates,
      tried.rows.map((offer) => offer.seller_id),
    );
    if (!candidate) {
      await client.query(
        "INSERT INTO dispatch_tasks(order_id,due_at) VALUES ($1,$2)",
        [orderId, order.search_expires_at],
      );
      await this.audit(client, orderId, "waiting_without_untried_candidates");
      return;
    }

    const expiresAt = offerDeadline(now, order.search_expires_at);
    const offer = await client.query<{ id: string }>(
      "INSERT INTO delivery_offers(order_id,seller_id,created_at,expires_at) VALUES ($1,$2,$3,$4) RETURNING id",
      [orderId, candidate.id, now, expiresAt],
    );
    await client.query(
      "UPDATE sellers SET last_offer_turn=nextval('offer_rotation') WHERE id=$1",
      [candidate.id],
    );
    await client.query(
      "INSERT INTO dispatch_tasks(order_id,due_at) VALUES ($1,$2)",
      [orderId, expiresAt],
    );
    await this.audit(
      client,
      orderId,
      "offer_created",
      "system",
      offer.rows[0].id,
      {
        sellerId: candidate.id,
        policy: "least_recent_offer",
        reason: "all_references_in_purchase_history",
      },
    );
  }

  async acceptOffer(
    offerId: string,
    sellerId: string,
    actorId = sellerId,
  ): Promise<{ accepted: boolean; replayed: boolean }> {
    return this.db.transaction(async (client) => {
      await this.lock(client);
      const offer = (
        await client.query<OfferRow>(
          "SELECT * FROM delivery_offers WHERE id=$1 AND seller_id=$2 FOR UPDATE",
          [offerId, sellerId],
        )
      ).rows[0];
      if (!offer) return { accepted: false, replayed: false };
      if (offer.status === "accepted")
        return { accepted: true, replayed: true };
      const order = (
        await client.query<OrderRow>(
          "SELECT * FROM delivery_orders WHERE id=$1 FOR UPDATE",
          [offer.order_id],
        )
      ).rows[0];
      if (offer.status !== "offered" || order.status !== "searching")
        return { accepted: false, replayed: false };

      // La hora se comprueba dentro de la escritura, después de esperar los locks.
      const accepted = await client.query(
        `WITH moment AS (SELECT clock_timestamp() AS now)
        UPDATE delivery_offers f SET status='accepted',accepted_at=moment.now FROM moment
        WHERE f.id=$1 AND f.status='offered' AND f.expires_at>moment.now
        AND EXISTS(SELECT 1 FROM delivery_orders o WHERE o.id=f.order_id AND o.status='searching' AND o.search_expires_at>moment.now)
        RETURNING f.id`,
        [offerId],
      );
      if (!accepted.rowCount) {
        const now = (
          await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")
        ).rows[0].now;
        await this.advance(client, offer.order_id, now);
        return { accepted: false, replayed: false };
      }
      await client.query(
        "UPDATE delivery_orders SET status='assigned',assigned_seller_id=$2 WHERE id=$1",
        [offer.order_id, sellerId],
      );
      await client.query(
        "UPDATE dispatch_tasks SET completed_at=clock_timestamp() WHERE order_id=$1 AND completed_at IS NULL",
        [offer.order_id],
      );
      await this.audit(
        client,
        offer.order_id,
        "offer_accepted",
        actorId,
        offerId,
      );
      return { accepted: true, replayed: false };
    });
  }

  async processTask(taskId: string): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const now = await this.lock(client);
      const task = (
        await client.query(
          "SELECT * FROM dispatch_tasks WHERE id=$1 FOR UPDATE",
          [taskId],
        )
      ).rows[0];
      if (!task || task.completed_at) return true;
      if (now < task.due_at) return false;
      await this.advance(client, task.order_id as string, now);
      await client.query(
        "UPDATE dispatch_tasks SET completed_at=$2 WHERE id=$1",
        [taskId, now],
      );
      return true;
    });
  }

  async snapshot(
    sellerId?: string,
  ): Promise<{ serverNow: number; orders: unknown[] }> {
    return this.db.transaction(async (client) => {
      await client.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      );
      const now: Date = (await client.query("SELECT clock_timestamp() AS now"))
        .rows[0].now;
      const result = await client.query(
        `SELECT o.*, f.id AS offer_id, f.seller_id AS candidate_id, f.expires_at AS offer_expires_at,
        sh.status AS shipment_status,sh.tracking_number,sh.photo_hash,
        s.name AS seller_name,
        (SELECT json_agg(json_build_object('sku',l.reference_key,'name',l.name,'quantity',l.quantity) ORDER BY l.id) FROM delivery_order_lines l WHERE l.order_id=o.id) AS lines
        FROM delivery_orders o
        LEFT JOIN order_shipments sh ON sh.order_id=o.id
        LEFT JOIN LATERAL (SELECT * FROM delivery_offers WHERE order_id=o.id AND status IN ('offered','accepted') ORDER BY created_at DESC LIMIT 1) f ON true
        LEFT JOIN sellers s ON s.id=COALESCE(o.assigned_seller_id,f.seller_id)
        WHERE ($1::text IS NULL OR o.assigned_seller_id=$1 OR (f.seller_id=$1 AND f.status='offered' AND f.expires_at>$2 AND o.search_expires_at>$2))
        ORDER BY o.created_at DESC,o.id`,
        [sellerId ?? null, now],
      );
      return {
        serverNow: now.getTime(),
        orders: result.rows.map((row) => ({
          id: row.id,
          number: row.number,
          city: row.city,
          totalCop: Number(row.total_cop),
          tracking: row.tracking_number ?? undefined,
          shipmentStatus: row.shipment_status ?? null,
          hasShipmentPhoto: !!row.photo_hash,
          status:
            row.status === "assigned"
              ? "accepted"
              : row.status === "searching"
                ? row.offer_id
                  ? "offered"
                  : "searching"
                : row.status,
          sellerId: row.assigned_seller_id ?? row.candidate_id ?? null,
          sellerName: row.seller_name ?? null,
          fulfillmentOwner: row.status === "in_house" ? "eka" : row.assigned_seller_id ? "seller" : "pending",
          offerId: row.offer_id ?? null,
          offerExpiresAt:
            row.status === "searching" && row.offer_expires_at
              ? (row.offer_expires_at as Date).getTime()
              : null,
          searchExpiresAt: (row.search_expires_at as Date).getTime(),
          lines: row.lines ?? [],
        })),
      };
    });
  }
}
