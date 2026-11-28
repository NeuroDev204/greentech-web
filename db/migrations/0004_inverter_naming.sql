-- 0004: inverter display names are composed ("Biến tần {Loại} {Hãng} {Công suất} {Mã}"). Re-runnable.
ALTER TABLE devices ADD COLUMN IF NOT EXISTS model_code text NOT NULL DEFAULT '';
-- The product name exactly as written in the imported price list: the import's matching key.
ALTER TABLE devices ADD COLUMN IF NOT EXISTS source_name text;
-- Inverters imported before names were composed still carry the price-list name in name_vi.
UPDATE devices d SET source_name = d.name_vi
WHERE d.source_name IS NULL AND d.model_code = ''
  AND EXISTS (SELECT 1 FROM inverter_specs s WHERE s.device_id = d.id);
CREATE UNIQUE INDEX IF NOT EXISTS devices_brand_source_uidx ON devices (brand_id, lower(source_name)) WHERE source_name IS NOT NULL;
