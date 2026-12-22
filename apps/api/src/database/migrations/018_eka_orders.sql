-- ECM confirmado: disponibilidad comercial conjunta 001 + 104.
ALTER TABLE inventory_settings ALTER COLUMN warehouse_group SET DEFAULT 'ECM';
CREATE TABLE eka_order_monitor_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  enabled boolean NOT NULL DEFAULT false,
  interval_minutes integer NOT NULL DEFAULT 5 CHECK(interval_minutes BETWEEN 1 AND 1440),
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO eka_order_monitor_settings(id) VALUES(true);
CREATE TABLE eka_orders (
  order_id uuid PRIMARY KEY REFERENCES delivery_orders(id),
  sale_attempt_id uuid NOT NULL UNIQUE REFERENCES siesa_order_attempts(id),
  snapshot jsonb,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  next_check_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE eka_order_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid REFERENCES delivery_orders(id),
  actor text NOT NULL,
  event text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
