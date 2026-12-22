CREATE TABLE seller_purchase_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  enabled boolean NOT NULL DEFAULT false,
  discount_bps integer NOT NULL DEFAULT 3000 CHECK(discount_bps BETWEEN 0 AND 10000),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO seller_purchase_settings(id) VALUES(true);
CREATE TABLE seller_purchase_sources (
  order_id uuid PRIMARY KEY REFERENCES delivery_orders(id),
  sale_attempt_id uuid NOT NULL REFERENCES siesa_order_attempts(id),
  source jsonb NOT NULL,
  reference text NOT NULL UNIQUE,
  registered_by uuid NOT NULL REFERENCES auth_users(id)
);
CREATE TABLE seller_purchase_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES delivery_orders(id),
  trigger text NOT NULL CHECK(trigger IN ('shipment_confirmed','manual_qa')),
  discount_bps integer NOT NULL CHECK(discount_bps BETWEEN 0 AND 10000),
  source jsonb,
  state text NOT NULL CHECK(state IN ('preview','awaiting_source','queued','sending','submitted','uncertain','confirmed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  response jsonb,
  message text NOT NULL DEFAULT '',
  verified_document text
);
CREATE TABLE seller_purchase_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  actor text NOT NULL,
  event text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
