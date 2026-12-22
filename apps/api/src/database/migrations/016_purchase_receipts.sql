CREATE TABLE seller_purchase_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_job_id uuid NOT NULL REFERENCES seller_purchase_jobs(id),
  purchase_document text NOT NULL UNIQUE,
  reference text NOT NULL UNIQUE,
  config jsonb NOT NULL,
  source_snapshot jsonb NOT NULL,
  payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'preview' CHECK(state IN ('preview','sending','submitted','uncertain','confirmed')),
  created_by uuid NOT NULL REFERENCES auth_users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  response jsonb,
  verified_document text UNIQUE
);
CREATE TABLE seller_purchase_receipt_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receipt_id uuid NOT NULL REFERENCES seller_purchase_receipts(id),
  actor text NOT NULL,
  event text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
