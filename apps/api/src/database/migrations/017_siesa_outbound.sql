CREATE TABLE siesa_outbound_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_attempt_id uuid NOT NULL REFERENCES siesa_order_attempts(id),
  stage text NOT NULL CHECK(stage IN ('commitment','remission','invoice')),
  parent_id uuid REFERENCES siesa_outbound_steps(id),
  order_document text NOT NULL,
  expected_prefix text NOT NULL,
  request jsonb NOT NULL,
  state text NOT NULL DEFAULT 'preview' CHECK(state IN ('preview','sending','submitted','rejected','uncertain','confirmed')),
  response jsonb,
  verified_document text,
  created_by uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  UNIQUE(sale_attempt_id,stage),
  UNIQUE(stage,order_document)
);
CREATE TABLE siesa_outbound_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  step_id uuid NOT NULL REFERENCES siesa_outbound_steps(id),
  actor text NOT NULL,
  event text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
