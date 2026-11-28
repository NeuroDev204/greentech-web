-- 0003: brands, inverter specs, cost price + per-category markup. Re-runnable.

CREATE TABLE IF NOT EXISTS brands (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (btrim(name) <> ''),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
-- "Solis" and "SOLIS" are the same brand.
CREATE UNIQUE INDEX IF NOT EXISTS brands_name_uidx ON brands (lower(f_unaccent(name)));

-- Which spec table a category's devices use, and what is added to the cost price to get the sale price.
ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS spec_type text CHECK (spec_type IN ('inverter'));
ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS markup bigint NOT NULL DEFAULT 0 CHECK (markup >= 0);

ALTER TABLE devices ADD COLUMN IF NOT EXISTS brand_id uuid REFERENCES brands(id) ON DELETE RESTRICT;
-- Purchase price; NULL = no price yet ("Liên hệ báo giá"). The sale price is computed, never stored.
ALTER TABLE devices ADD COLUMN IF NOT EXISTS cost_price bigint CHECK (cost_price >= 0);
ALTER TABLE devices DROP COLUMN IF EXISTS price;
CREATE INDEX IF NOT EXISTS devices_active_brand_idx ON devices (brand_id) WHERE deleted_at IS NULL;
-- The import key: one row per brand + name, trashed rows included.
CREATE UNIQUE INDEX IF NOT EXISTS devices_brand_name_uidx ON devices (brand_id, lower(name_vi));

CREATE TABLE IF NOT EXISTS inverter_specs (
    device_id     uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    power_kw      numeric(8,2) NOT NULL CHECK (power_kw > 0),
    phase         text NOT NULL CHECK (btrim(phase) <> ''),
    inverter_type text NOT NULL CHECK (btrim(inverter_type) <> '')
);
CREATE INDEX IF NOT EXISTS inverter_specs_power_idx ON inverter_specs (power_kw);
CREATE INDEX IF NOT EXISTS inverter_specs_type_idx ON inverter_specs (inverter_type);
CREATE INDEX IF NOT EXISTS inverter_specs_phase_idx ON inverter_specs (phase);

-- Inverter specs only belong to devices in an inverter category (SQLSTATE GT003).
CREATE OR REPLACE FUNCTION inverter_specs_check_category() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
    SELECT c.spec_type INTO st FROM devices d JOIN device_categories c ON c.id = d.category_id WHERE d.id = NEW.device_id;
    IF st IS DISTINCT FROM 'inverter' THEN
        RAISE EXCEPTION 'device % is not in an inverter category', NEW.device_id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS inverter_specs_category ON inverter_specs;
CREATE TRIGGER inverter_specs_category BEFORE INSERT OR UPDATE ON inverter_specs
    FOR EACH ROW EXECUTE FUNCTION inverter_specs_check_category();

CREATE OR REPLACE FUNCTION devices_check_spec_category() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.category_id IS DISTINCT FROM OLD.category_id
       AND EXISTS (SELECT 1 FROM inverter_specs WHERE device_id = NEW.id)
       AND NOT EXISTS (SELECT 1 FROM device_categories WHERE id = NEW.category_id AND spec_type = 'inverter') THEN
        RAISE EXCEPTION 'device % has inverter specs; its category must stay an inverter category', NEW.id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS devices_spec_category ON devices;
CREATE TRIGGER devices_spec_category BEFORE UPDATE OF category_id ON devices
    FOR EACH ROW EXECUTE FUNCTION devices_check_spec_category();

CREATE OR REPLACE FUNCTION categories_check_spec_type() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.spec_type = 'inverter' AND NEW.spec_type IS DISTINCT FROM 'inverter'
       AND EXISTS (SELECT 1 FROM inverter_specs s JOIN devices d ON d.id = s.device_id WHERE d.category_id = NEW.id) THEN
        RAISE EXCEPTION 'category % still has devices with inverter specs', NEW.id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS device_categories_spec_type ON device_categories;
CREATE TRIGGER device_categories_spec_type BEFORE UPDATE OF spec_type ON device_categories
    FOR EACH ROW EXECUTE FUNCTION categories_check_spec_type();
