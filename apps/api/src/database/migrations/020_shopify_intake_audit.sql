CREATE TABLE shopify_intake_settings_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  enabled boolean NOT NULL,
  interval_minutes integer NOT NULL,
  shop_domain text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
