-- Exclusivamente PostgreSQL del integrador; sin acceso a tablas de Siesa.
CREATE SEQUENCE offer_rotation;
CREATE TABLE sellers (
  id text PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  rotation_position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  last_offer_turn bigint NOT NULL DEFAULT 0
);
CREATE TABLE seller_purchase_references (
  seller_id text NOT NULL REFERENCES sellers(id),
  reference_key text NOT NULL,
  PRIMARY KEY (seller_id, reference_key)
);
CREATE TABLE delivery_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_key text NOT NULL,
  external_id text NOT NULL,
  number text NOT NULL,
  city text NOT NULL,
  total_cop bigint NOT NULL CHECK (total_cop >= 0 AND total_cop <= 9000000000000),
  payload_hash text NOT NULL,
  status text NOT NULL DEFAULT 'searching' CHECK (status IN ('searching','assigned','in_house','dispatched')),
  assigned_seller_id text REFERENCES sellers(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  search_expires_at timestamptz NOT NULL,
  UNIQUE (store_key, external_id),
  CHECK ((status IN ('assigned','dispatched')) = (assigned_seller_id IS NOT NULL)),
  CHECK (search_expires_at > created_at)
);
CREATE TABLE delivery_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  reference_key text NOT NULL,
  name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100000)
);
CREATE INDEX order_lines_by_order ON delivery_order_lines(order_id);
CREATE TABLE delivery_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  seller_id text NOT NULL REFERENCES sellers(id),
  status text NOT NULL DEFAULT 'offered' CHECK (status IN ('offered','accepted','expired')),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  UNIQUE (order_id, seller_id),
  CHECK (expires_at > created_at),
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_active_offer_per_order ON delivery_offers(order_id) WHERE status = 'offered';
CREATE UNIQUE INDEX one_accepted_offer_per_order ON delivery_offers(order_id) WHERE status = 'accepted';
CREATE TABLE dispatch_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  due_at timestamptz NOT NULL,
  completed_at timestamptz
);
CREATE INDEX pending_dispatch_tasks ON dispatch_tasks(due_at) WHERE completed_at IS NULL;
CREATE UNIQUE INDEX one_pending_task_per_order ON dispatch_tasks(order_id) WHERE completed_at IS NULL;
CREATE TABLE dispatch_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  offer_id uuid REFERENCES delivery_offers(id),
  actor text NOT NULL,
  event text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  details jsonb NOT NULL DEFAULT '{}'
);
