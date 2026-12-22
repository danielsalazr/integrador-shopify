CREATE TABLE shopify_intake_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  interval_minutes integer NOT NULL DEFAULT 5 CHECK(interval_minutes IN (5,10)),
  processor_user_id uuid,
  shop_domain text,
  scanning boolean NOT NULL DEFAULT false,
  cursor text,
  next_poll_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_success_at timestamptz,
  last_error text
);
INSERT INTO shopify_intake_settings(singleton) VALUES(true);
CREATE TABLE shopify_intake_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_domain text NOT NULL,
  order_gid text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','awaiting_data','failed','routed','ignored')),
  attempts integer NOT NULL DEFAULT 0,
  message text,
  delivery_order_id uuid REFERENCES delivery_orders(id),
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(shop_domain,order_gid)
);
CREATE INDEX shopify_intake_pending ON shopify_intake_jobs(next_attempt_at) WHERE status IN ('queued','awaiting_data','failed');
CREATE TABLE shopify_intake_events (
  shop_domain text NOT NULL,
  event_id text NOT NULL,
  topic text NOT NULL,
  body_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(shop_domain,event_id)
);
