-- Solo evidencia de simulación. Ninguna de estas tablas alimenta dispatch.
CREATE TABLE reference_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_key text NOT NULL,
  sku text NOT NULL CHECK (length(sku) BETWEEN 1 AND 100),
  item_id integer NOT NULL CHECK (item_id > 0),
  extension1_code text NOT NULL,
  extension2_code text NOT NULL,
  unit_code text,
  created_by uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (store_key, sku)
);
CREATE TABLE simulation_histories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id text NOT NULL REFERENCES sellers(id),
  source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
  query_hash text NOT NULL CHECK (query_hash ~ '^[a-f0-9]{64}$'),
  captured_at timestamptz NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  imported_by uuid NOT NULL REFERENCES auth_users(id),
  source text NOT NULL DEFAULT 'manual_lab' CHECK (source='manual_lab'),
  company text NOT NULL CHECK (company='1'),
  operation_center text NOT NULL CHECK (operation_center='001'),
  months integer NOT NULL CHECK (months=6),
  variant_count integer NOT NULL CHECK (variant_count BETWEEN 0 AND 50000),
  UNIQUE (seller_id, source_hash)
);
CREATE TABLE simulation_history_references (
  history_id uuid NOT NULL REFERENCES simulation_histories(id),
  item_id integer NOT NULL CHECK (item_id > 0),
  extension1_code text NOT NULL,
  extension2_code text NOT NULL,
  PRIMARY KEY (history_id, item_id, extension1_code, extension2_code)
);
CREATE TABLE candidate_simulations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES delivery_orders(id),
  seller_id text NOT NULL REFERENCES sellers(id),
  history_id uuid REFERENCES simulation_histories(id),
  actor_id uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('candidate','missing_references','incomplete')),
  evidence jsonb NOT NULL
);
