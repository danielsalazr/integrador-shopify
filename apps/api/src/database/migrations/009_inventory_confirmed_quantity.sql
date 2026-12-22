-- Regla confirmada por el usuario: existencia menos comprometido.
UPDATE inventory_settings SET quantity_rule='pending',enabled=false,revision=revision+1
WHERE quantity_rule NOT IN ('pending','stock_minus_committed');
ALTER TABLE inventory_settings DROP CONSTRAINT inventory_settings_quantity_rule_check;
ALTER TABLE inventory_settings ADD CONSTRAINT inventory_settings_quantity_rule_check
CHECK(quantity_rule IN ('pending','stock_minus_committed'));
