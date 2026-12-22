-- Identidad del cliente Siesa propia de cada seller, no de una variable global.
ALTER TABLE sellers ADD COLUMN siesa_customer_nit text;
ALTER TABLE sellers ADD CONSTRAINT seller_nit_format CHECK (
  siesa_customer_nit IS NULL OR siesa_customer_nit ~ '^[A-Za-z0-9][A-Za-z0-9.-]{2,29}$'
);
CREATE UNIQUE INDEX unique_seller_customer_nit ON sellers(siesa_customer_nit)
  WHERE siesa_customer_nit IS NOT NULL;
CREATE TABLE seller_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_id text NOT NULL REFERENCES sellers(id),
  actor_id uuid NOT NULL REFERENCES auth_users(id),
  event text NOT NULL CHECK (event IN ('seller_created','seller_customer_linked')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
