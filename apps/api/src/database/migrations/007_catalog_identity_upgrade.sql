ALTER TABLE catalog_entries ADD COLUMN operation text NOT NULL DEFAULT 'create'
  CHECK (operation IN ('create','identity_upgrade'));
ALTER TABLE catalog_entries ADD COLUMN baseline jsonb;
