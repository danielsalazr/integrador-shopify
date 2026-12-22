import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PoolClient } from "pg";
import { createHash } from "node:crypto";
import { Database } from "../../database/database";
import { Principal } from "../auth/auth.types";
import { requireSeller } from "../auth/auth.guard";
import { SaveShipmentDto } from "./shipment.dto";
import { shipmentRequirements, validateShipmentLines } from "./shipment.policy";
import { normalizeShipmentPhoto } from "./shipment.photo";
import { enqueueShipmentPurchase } from "../purchases/purchase.queue";

type OrderRow = {
  id: string;
  number: string;
  city: string;
  status: string;
  assigned_seller_id: string | null;
  seller_name: string | null;
};
type ShipmentRow = {
  status: string;
  version: number;
  carrier: string | null;
  tracking_number: string | null;
  notes: string | null;
  draft_hash: string;
  photo_hash: string | null;
  updated_at: Date;
  confirmed_at: Date | null;
};
@Injectable()
export class ShipmentService {
  constructor(private readonly db: Database) {}

  private async order(
    client: PoolClient,
    orderId: string,
    user: Principal,
    write = false,
  ): Promise<OrderRow> {
    if (write) requireSeller(user);
    const result = await client.query<OrderRow>(
      `SELECT o.*,s.name AS seller_name FROM delivery_orders o LEFT JOIN sellers s ON s.id=o.assigned_seller_id WHERE o.id=$1 AND ($2::text IS NULL OR o.assigned_seller_id=$2) ${write ? "FOR UPDATE OF o" : ""}`,
      [orderId, user.role === "operations" ? null : (user.sellerId ?? "")],
    );
    if (!result.rowCount) throw new NotFoundException("Pedido no disponible.");
    return result.rows[0];
  }
  private async current(
    client: PoolClient,
    orderId: string,
  ): Promise<ShipmentRow | undefined> {
    return (
      await client.query<ShipmentRow>(
        "SELECT status,version,carrier,tracking_number,notes,draft_hash,photo_hash,updated_at,confirmed_at FROM order_shipments WHERE order_id=$1",
        [orderId],
      )
    ).rows[0];
  }
  private editable(order: OrderRow, shipment?: ShipmentRow): void {
    if (order.status !== "assigned" && !(order.status === "dispatched" && shipment?.status === "confirmed"))
      throw new ConflictException(
        "Solo puedes editar un pedido asignado o completar su despacho confirmado.",
      );
  }
  private version(shipment: ShipmentRow | undefined, version: number): void {
    if ((shipment?.version ?? 0) !== version)
      throw new ConflictException(
        "El despacho cambió en otra sesión. Vuelve a consultar antes de guardar.",
      );
  }
  private async audit(
    client: PoolClient,
    orderId: string,
    userId: string,
    event: string,
    details: object = {},
  ): Promise<void> {
    await client.query(
      "INSERT INTO dispatch_audit(order_id,actor,event,details) VALUES ($1,$2,$3,$4)",
      [orderId, userId, event, JSON.stringify(details)],
    );
  }

  async detail(orderId: string, user: Principal) {
    return this.db.transaction(async (client) => {
      await client.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      );
      const order = await this.order(client, orderId, user);
      const shipment = await this.current(client, orderId);
      const lines = await client.query(
        "SELECT l.id::text AS id,l.reference_key AS sku,l.name,l.quantity,sl.quantity AS dispatched_quantity FROM delivery_order_lines l LEFT JOIN shipment_lines sl ON sl.order_line_id=l.id AND sl.order_id=l.order_id WHERE l.order_id=$1 ORDER BY l.id",
        [orderId],
      );
      return {
        order: {
          id: order.id,
          number: order.number,
          city: order.city,
          status: order.status,
          sellerName: order.seller_name,
        },
        shipment: {
          status: shipment?.status ?? "none",
          version: shipment?.version ?? 0,
          carrier: shipment?.carrier ?? "",
          trackingNumber: shipment?.tracking_number ?? "",
          notes: shipment?.notes ?? "",
          hasPhoto: !!shipment?.photo_hash,
          photoUrl: shipment?.photo_hash
            ? `/api/orders/${orderId}/shipment/photo?v=${shipment.version}`
            : null,
          updatedAt: shipment?.updated_at?.getTime() ?? null,
          confirmedAt: shipment?.confirmed_at?.getTime() ?? null,
        },
        lines: lines.rows.map((line) => ({
          id: line.id,
          sku: line.sku,
          name: line.name,
          quantity: line.quantity,
          dispatchedQuantity: line.dispatched_quantity ?? 0,
        })),
        canEdit:
          user.role === "seller" &&
          (order.status === "assigned" ||
            (order.status === "dispatched" && shipment?.status === "confirmed")),
        requirements: shipmentRequirements(),
      };
    });
  }

  async save(orderId: string, user: Principal, input: SaveShipmentDto) {
    return this.db.transaction(async (client) => {
      const order = await this.order(client, orderId, user, true),
        shipment = await this.current(client, orderId);
      this.editable(order, shipment);
      const required = (
        await client.query<{ id: string; quantity: number }>(
          "SELECT id::text AS id,quantity FROM delivery_order_lines WHERE order_id=$1",
          [orderId],
        )
      ).rows;
      validateShipmentLines(required, input.lines, shipment?.status === "confirmed");
      const values = {
        carrier: input.carrier?.trim() || null,
        trackingNumber: input.trackingNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        lines: [...input.lines].sort((a, b) =>
          a.lineId.localeCompare(b.lineId),
        ),
      };
      const hash = createHash("sha256")
        .update(JSON.stringify(values))
        .digest("hex");
      if (shipment?.draft_hash === hash)
        return { version: shipment.version, replayed: true };
      this.version(shipment, input.version);
      const result = await client.query<{ version: number }>(
        `INSERT INTO order_shipments(order_id,carrier,tracking_number,notes,draft_hash,updated_by) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT(order_id) DO UPDATE SET carrier=EXCLUDED.carrier,tracking_number=EXCLUDED.tracking_number,notes=EXCLUDED.notes,draft_hash=EXCLUDED.draft_hash,version=order_shipments.version+1,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp() RETURNING version`,
        [
          orderId,
          values.carrier,
          values.trackingNumber,
          values.notes,
          hash,
          user.id,
        ],
      );
      await client.query("DELETE FROM shipment_lines WHERE order_id=$1", [
        orderId,
      ]);
      for (const line of input.lines)
        await client.query(
          "INSERT INTO shipment_lines(order_id,order_line_id,quantity) VALUES ($1,$2,$3)",
          [orderId, line.lineId, line.quantity],
        );
      const version = result.rows[0].version;
      await this.audit(client, orderId, user.id, shipment?.status === "confirmed" ? "shipment_evidence_updated" : "shipment_draft_saved", {
        version,
      });
      return { version, replayed: false };
    });
  }

  async uploadPhoto(
    orderId: string,
    user: Principal,
    version: number,
    buffer: Buffer,
    mime: string,
  ) {
    return this.db.transaction(async (client) => {
      const order = await this.order(client, orderId, user, true),
        shipment = await this.current(client, orderId);
      this.editable(order, shipment);
      if (!shipment)
        throw new ConflictException("Guarda primero el borrador del despacho.");
      const photo = await normalizeShipmentPhoto(buffer, mime);
      const hash = createHash("sha256").update(photo).digest("hex");
      if (shipment.photo_hash === hash)
        return { version: shipment.version, replayed: true };
      this.version(shipment, version);
      const updated = await client.query<{ version: number }>(
        "UPDATE order_shipments SET photo=$2,photo_hash=$3,photo_uploaded_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=$4,version=version+1 WHERE order_id=$1 RETURNING version",
        [orderId, photo, hash, user.id],
      );
      await this.audit(client, orderId, user.id, "shipment_photo_saved", {
        version: updated.rows[0].version,
        photoHash: hash,
      });
      return { version: updated.rows[0].version, replayed: false };
    });
  }

  async photo(orderId: string, user: Principal): Promise<Buffer> {
    return this.db.transaction(async (client) => {
      await this.order(client, orderId, user);
      const row = (
        await client.query(
          "SELECT photo FROM order_shipments WHERE order_id=$1",
          [orderId],
        )
      ).rows[0];
      if (!row?.photo) throw new NotFoundException("Fotografía no disponible.");
      return row.photo as Buffer;
    });
  }

  async confirm(orderId: string, user: Principal, version: number) {
    return this.db.transaction(async (client) => {
      const order = await this.order(client, orderId, user, true),
        shipment = await this.current(client, orderId);
      if (order.status === "dispatched" && shipment?.status === "confirmed")
        return { version: shipment.version, replayed: true };
      if (order.status !== "assigned")
        throw new ConflictException("El pedido no está pendiente de despacho.");
      this.editable(order, shipment);
      this.version(shipment, version);
      if (!shipment)
        throw new BadRequestException(
          "Guarda el despacho antes de confirmarlo.",
        );
      const requirements = shipmentRequirements();
      if (
        (requirements.carrier && !shipment.carrier) ||
        (requirements.trackingNumber && !shipment.tracking_number) ||
        (requirements.photo && !shipment.photo_hash)
      )
        throw new BadRequestException(
          "Completa transportista, número de guía y fotografía antes de confirmar.",
        );
      const lines = await client.query(
        "SELECT l.id::text AS id,l.quantity,s.quantity AS dispatched FROM delivery_order_lines l LEFT JOIN shipment_lines s ON s.order_line_id=l.id AND s.order_id=l.order_id WHERE l.order_id=$1",
        [orderId],
      );
      validateShipmentLines(
        lines.rows,
        lines.rows.map((line) => ({
          lineId: line.id,
          quantity: line.dispatched,
        })),
        true,
      );
      await client.query(
        "UPDATE delivery_orders SET status='dispatched' WHERE id=$1",
        [orderId],
      );
      const updated = await client.query<{ version: number }>(
        "UPDATE order_shipments SET status='confirmed',confirmed_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=$2,version=version+1 WHERE order_id=$1 RETURNING version",
        [orderId, user.id],
      );
      await this.audit(client, orderId, user.id, "shipment_confirmed", {
        version: updated.rows[0].version,
        photoHash: shipment.photo_hash,
        missingEvidence: [!shipment.carrier && "carrier", !shipment.tracking_number && "trackingNumber", !shipment.photo_hash && "photo"].filter(Boolean),
      });
      await enqueueShipmentPurchase(client, orderId, user.id);
      return { version: updated.rows[0].version, replayed: false };
    });
  }
}
