-- Idempotent initial schema. updated_at is maintained by application code.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username   text NOT NULL UNIQUE,
    email      text NOT NULL UNIQUE CHECK (email = lower(email)),
    password   text NOT NULL,
    is_active  boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    abbr           text NOT NULL UNIQUE,
    name_vi        text NOT NULL,
    name_en        text NOT NULL,
    description_vi text NOT NULL DEFAULT '',
    description_en text NOT NULL DEFAULT '',
    img_src        text NOT NULL DEFAULT '',
    gallery        text[] NOT NULL DEFAULT '{}',
    tags           text[] NOT NULL DEFAULT '{}',
    badge          text,
    category       text NOT NULL CHECK (category IN ('removal','coating')),
    featured       boolean NOT NULL DEFAULT false,
    created_by     uuid REFERENCES users(id),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    type       text NOT NULL CHECK (type IN ('visit','contact_click','error')),
    page       text,
    metadata   jsonb,
    legacy_id  text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_created_at_idx ON events (created_at);

CREATE TABLE IF NOT EXISTS device_categories (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_vi    text NOT NULL UNIQUE,
    name_en    text NOT NULL DEFAULT '',
    legacy_id  text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_vi         text NOT NULL,
    name_en         text NOT NULL DEFAULT '',
    price           bigint NOT NULL DEFAULT 0 CHECK (price >= 0),
    short_desc_vi   text NOT NULL DEFAULT '',
    short_desc_en   text NOT NULL DEFAULT '',
    description_vi  text NOT NULL DEFAULT '',
    description_en  text NOT NULL DEFAULT '',
    img_src         text NOT NULL DEFAULT '',
    category_id     uuid NOT NULL REFERENCES device_categories(id) ON DELETE RESTRICT,
    created_by      uuid REFERENCES users(id),
    legacy_id       text UNIQUE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS devices_category_idx ON devices (category_id);
