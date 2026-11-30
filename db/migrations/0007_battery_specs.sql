-- 0007: battery category spec type and battery_specs. Re-runnable (additive; old code keeps working).

ALTER TABLE device_categories DROP CONSTRAINT IF EXISTS device_categories_spec_type_check;
ALTER TABLE device_categories ADD CONSTRAINT device_categories_spec_type_check CHECK (spec_type IN ('inverter', 'battery'));

CREATE TABLE IF NOT EXISTS battery_specs (
    device_id    uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
    capacity_kwh numeric(8,2) NOT NULL CHECK (capacity_kwh > 0),
    voltage_v    numeric(8,1) NOT NULL CHECK (voltage_v > 0),
    battery_type text NOT NULL CHECK (btrim(battery_type) <> ''),
    dod_percent  numeric(5,2) CHECK (dod_percent > 0 AND dod_percent <= 100)
);
CREATE INDEX IF NOT EXISTS battery_specs_capacity_idx ON battery_specs (capacity_kwh);
CREATE INDEX IF NOT EXISTS battery_specs_type_idx ON battery_specs (battery_type);

-- Battery specs only belong to devices in a battery category (SQLSTATE GT003), like inverter_specs.
CREATE OR REPLACE FUNCTION battery_specs_check_category() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
    SELECT c.spec_type INTO st FROM devices d JOIN device_categories c ON c.id = d.category_id WHERE d.id = NEW.device_id;
    IF st IS DISTINCT FROM 'battery' THEN
        RAISE EXCEPTION 'device % is not in a battery category', NEW.device_id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS battery_specs_category ON battery_specs;
CREATE TRIGGER battery_specs_category BEFORE INSERT OR UPDATE ON battery_specs
    FOR EACH ROW EXECUTE FUNCTION battery_specs_check_category();

CREATE OR REPLACE FUNCTION devices_check_battery_category() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.category_id IS DISTINCT FROM OLD.category_id
       AND EXISTS (SELECT 1 FROM battery_specs WHERE device_id = NEW.id)
       AND NOT EXISTS (SELECT 1 FROM device_categories WHERE id = NEW.category_id AND spec_type = 'battery') THEN
        RAISE EXCEPTION 'device % has battery specs; its category must stay a battery category', NEW.id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS devices_battery_category ON devices;
CREATE TRIGGER devices_battery_category BEFORE UPDATE OF category_id ON devices
    FOR EACH ROW EXECUTE FUNCTION devices_check_battery_category();

CREATE OR REPLACE FUNCTION categories_check_battery_spec_type() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.spec_type = 'battery' AND NEW.spec_type IS DISTINCT FROM 'battery'
       AND EXISTS (SELECT 1 FROM battery_specs s JOIN devices d ON d.id = s.device_id WHERE d.category_id = NEW.id) THEN
        RAISE EXCEPTION 'category % still has devices with battery specs', NEW.id USING ERRCODE = 'GT003';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS device_categories_battery_spec_type ON device_categories;
CREATE TRIGGER device_categories_battery_spec_type BEFORE UPDATE OF spec_type ON device_categories
    FOR EACH ROW EXECUTE FUNCTION categories_check_battery_spec_type();
