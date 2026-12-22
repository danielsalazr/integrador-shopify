CREATE TABLE catalog_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL UNIQUE,
  request_hash text NOT NULL,
  shop_domain text,
  shop_id text,
  api_version text NOT NULL,
  price_list text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE catalog_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES catalog_batches(id),
  item_id integer NOT NULL CHECK (item_id > 0),
  shop_domain text,
  plan jsonb,
  state text NOT NULL CHECK (state IN ('preview','invalid','queued','running','succeeded','conflict','failed','uncertain')),
  message text NOT NULL DEFAULT '',
  product_id text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (batch_id,item_id)
);
CREATE UNIQUE INDEX one_catalog_write_per_item ON catalog_entries(shop_domain,item_id) WHERE state IN ('queued','running','uncertain');
CREATE TABLE catalog_products (
  shop_domain text NOT NULL,
  item_id integer NOT NULL,
  product_id text NOT NULL,
  payload_hash text NOT NULL,
  variants jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_domain,item_id),
  UNIQUE (shop_domain,product_id)
);
CREATE TABLE catalog_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES catalog_batches(id),
  entry_id uuid REFERENCES catalog_entries(id),
  actor text NOT NULL,
  event text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
