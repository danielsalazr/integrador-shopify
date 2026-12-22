-- Lecturas y evidencias: no alimentan el motor de ofertas.
CREATE TABLE shopify_order_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_domain text NOT NULL,
  order_gid text NOT NULL,
  payload_hash text NOT NULL,
  data jsonb NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  captured_by uuid NOT NULL REFERENCES auth_users(id),
  UNIQUE(shop_domain,order_gid,payload_hash)
);
CREATE TABLE shopify_candidate_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES shopify_order_snapshots(id),
  actor_id uuid NOT NULL REFERENCES auth_users(id),
  evidence jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
