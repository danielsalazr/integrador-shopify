CREATE TABLE siesa_order_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,
  reference text NOT NULL UNIQUE,
  target text NOT NULL,
  payload_hash text NOT NULL,
  payload jsonb NOT NULL,
  summary jsonb NOT NULL,
  state text NOT NULL DEFAULT 'preview' CHECK (state IN ('preview','sending','accepted','requires_review','uncertain')),
  created_by uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  http_status integer,
  response jsonb,
  message text NOT NULL DEFAULT ''
);
CREATE TABLE siesa_order_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attempt_id uuid NOT NULL REFERENCES siesa_order_attempts(id),
  actor uuid NOT NULL REFERENCES auth_users(id),
  event text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
