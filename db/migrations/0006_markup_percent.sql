-- 0006: category markup is a percentage of cost price (was a fixed VND amount). Re-runnable.
-- ADD COLUMN with a default sets every existing category to 20 the first time only; later runs keep admin edits.
ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS markup_percent numeric(6,2) NOT NULL DEFAULT 20
    CHECK (markup_percent >= 0 AND markup_percent <= 1000);
ALTER TABLE device_categories DROP COLUMN IF EXISTS markup;
