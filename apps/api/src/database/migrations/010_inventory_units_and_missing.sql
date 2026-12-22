-- Sustituir la confirmación global por confirmación específica de UND.
ALTER TABLE inventory_settings RENAME COLUMN units_confirmed TO und_confirmed;
ALTER TABLE inventory_settings ADD COLUMN missing_as_zero boolean NOT NULL DEFAULT false;
UPDATE inventory_settings SET und_confirmed=false,enabled=false,revision=revision+1;
