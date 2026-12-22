import { PoolClient } from "pg";

export async function enqueueShipmentPurchase(client: PoolClient, orderId: string, actor: string) {
  const result = await client.query(
    "INSERT INTO seller_purchase_jobs(order_id,trigger,discount_bps,source,state) " +
    "SELECT $1,'shipment_confirmed',p.discount_bps,s.source," +
    "CASE WHEN s.order_id IS NULL THEN 'awaiting_source' ELSE 'queued' END " +
    "FROM seller_purchase_settings p LEFT JOIN seller_purchase_sources s ON s.order_id=$1 " +
    "WHERE p.id=true ON CONFLICT(order_id) DO NOTHING RETURNING id", [orderId]);
  if (result.rowCount) await client.query("INSERT INTO seller_purchase_audit(order_id,actor,event) VALUES($1,$2,'shipment_purchase_registered')", [orderId, actor]);
}
