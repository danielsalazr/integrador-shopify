CREATE TABLE inventory_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  revision integer NOT NULL DEFAULT 1,
  warehouse_group text NOT NULL DEFAULT 'TOC',
  location_id text,
  quantity_rule text NOT NULL DEFAULT 'pending' CHECK(quantity_rule IN ('pending','physical','net')),
  units_confirmed boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT false,
  interval_minutes integer NOT NULL DEFAULT 15 CHECK(interval_minutes BETWEEN 5 AND 1440),
  next_run_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO inventory_settings(id) VALUES(true);
CREATE TABLE inventory_runs (
  id uuid PRIMARY KEY,
  registration_id uuid NOT NULL UNIQUE,
  settings_revision integer NOT NULL,
  settings jsonb NOT NULL,
  shop_domain text NOT NULL,
  api_version text NOT NULL,
  captured_at timestamptz NOT NULL,
  source_date text NOT NULL,
  source_rows integer NOT NULL,
  warehouses jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('preview','queued','running','succeeded','partial','failed','uncertain','expired')),
  message text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX inventory_one_active_run ON inventory_runs((true)) WHERE state IN ('queued','running','uncertain');
CREATE TABLE inventory_entries (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES inventory_runs(id),
  mapping jsonb NOT NULL,
  source jsonb NOT NULL,
  desired integer,
  expected integer,
  state text NOT NULL CHECK(state IN ('blocked','ready','writing','succeeded','unchanged','conflict','uncertain')),
  message text,
  idempotency_key uuid NOT NULL UNIQUE
);
CREATE INDEX inventory_entries_run ON inventory_entries(run_id);
CREATE TABLE inventory_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id uuid REFERENCES inventory_runs(id),
  actor text NOT NULL,
  event text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
