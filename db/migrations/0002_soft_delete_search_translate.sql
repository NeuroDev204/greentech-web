-- 0002: soft delete, accent-insensitive search, translation status and device<->category rules.
-- Re-runnable: every boot applies it again inside one transaction.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent() is only STABLE; this wrapper is what indexes and generated columns may use.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE device_categories ADD COLUMN IF NOT EXISTS en_status text NOT NULL DEFAULT 'ok' CHECK (en_status IN ('ok','failed'));

ALTER TABLE devices ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS en_status text NOT NULL DEFAULT 'ok' CHECK (en_status IN ('ok','failed'));

-- Refuse to start (naming the culprits) when two live categories only differ by case/accents,
-- instead of failing with an opaque unique-index error. Rename them in the admin UI first.
DO $$
DECLARE dup text;
BEGIN
    SELECT string_agg(names, '; ') INTO dup FROM (
        SELECT array_to_string(array_agg(name_vi ORDER BY name_vi), ' / ') AS names
        FROM device_categories WHERE deleted_at IS NULL
        GROUP BY lower(f_unaccent(name_vi)) HAVING count(*) > 1
    ) s;
    IF dup IS NOT NULL THEN
        RAISE EXCEPTION 'duplicate active category names (ignoring case/accents): %', dup USING ERRCODE = 'GT000';
    END IF;
END $$;

ALTER TABLE device_categories DROP CONSTRAINT IF EXISTS device_categories_name_vi_key;
CREATE UNIQUE INDEX IF NOT EXISTS device_categories_name_active_uidx
    ON device_categories (lower(f_unaccent(name_vi))) WHERE deleted_at IS NULL;

ALTER TABLE devices ADD COLUMN IF NOT EXISTS search_text text GENERATED ALWAYS AS (
    lower(f_unaccent(name_vi || ' ' || name_en || ' ' || short_desc_vi || ' ' || short_desc_en))
) STORED;
CREATE INDEX IF NOT EXISTS devices_search_trgm_idx ON devices USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS devices_active_category_idx ON devices (category_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS devices_active_created_idx ON devices (created_at DESC, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS devices_trash_idx ON devices (deleted_at DESC) WHERE deleted_at IS NOT NULL;

-- Rule 1: a live device must belong to a live category. FOR SHARE makes a concurrent category
-- delete wait for this transaction (and vice versa), so the two checks cannot both pass.
CREATE OR REPLACE FUNCTION devices_check_category_active() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE cat_deleted timestamptz;
BEGIN
    IF NEW.deleted_at IS NULL THEN
        SELECT deleted_at INTO cat_deleted FROM device_categories WHERE id = NEW.category_id FOR SHARE;
        IF cat_deleted IS NOT NULL THEN
            RAISE EXCEPTION 'category % is deleted', NEW.category_id USING ERRCODE = 'GT001';
        END IF;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS devices_category_active ON devices;
CREATE TRIGGER devices_category_active
    BEFORE INSERT OR UPDATE OF category_id, deleted_at ON devices
    FOR EACH ROW EXECUTE FUNCTION devices_check_category_active();

-- Rule 2: a category with live devices cannot be moved to the trash.
CREATE OR REPLACE FUNCTION categories_check_no_active_devices() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM devices WHERE category_id = NEW.id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'category % still has devices', NEW.id USING ERRCODE = 'GT002';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS device_categories_no_active_devices ON device_categories;
CREATE TRIGGER device_categories_no_active_devices
    BEFORE UPDATE OF deleted_at ON device_categories
    FOR EACH ROW EXECUTE FUNCTION categories_check_no_active_devices();
