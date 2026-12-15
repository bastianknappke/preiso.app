-- Preiso Database Schema for Neon (PostgreSQL + PostGIS + pg_trgm + pgvector)

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS postal_codes (
  postal_code TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS postal_codes_location_gix ON postal_codes USING GIST (location);

CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  chain TEXT NOT NULL,
  store_type TEXT NOT NULL CHECK (store_type IN ('supermarket', 'discount', 'drugstore', 'electronics', 'online')),
  postal_code TEXT,
  city TEXT,
  address TEXT,
  location GEOGRAPHY(Point, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE stores DROP CONSTRAINT IF EXISTS stores_store_type_check;
ALTER TABLE stores ADD CONSTRAINT stores_store_type_check CHECK (store_type IN ('supermarket', 'discount', 'drugstore', 'electronics', 'online'));

CREATE INDEX IF NOT EXISTS stores_location_gix ON stores USING GIST (location);
CREATE INDEX IF NOT EXISTS stores_postal_idx ON stores (postal_code);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  ean TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Unbekannt',
  category TEXT NOT NULL DEFAULT 'Lebensmittel',
  package_size TEXT NOT NULL DEFAULT 'Standardpackung',
  image_url TEXT,
  source TEXT NOT NULL DEFAULT 'openfoodfacts',
  embedding VECTOR(768),
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('german', coalesce(name, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(ean, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS embedding VECTOR(768);
ALTER TABLE products ADD COLUMN IF NOT EXISTS popularity_score INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS products_ean_idx ON products (ean);
CREATE INDEX IF NOT EXISTS products_popularity_idx ON products (popularity_score DESC);
CREATE INDEX IF NOT EXISTS products_search_gin ON products USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON products USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_embedding_hnsw_idx ON products USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS price_offers (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  shipping_cost NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  unit_price_label TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('prospekt', 'community_bon', 'community_scan', 'online_feed')),
  valid_until TIMESTAMPTZ,
  delivery_eta_label TEXT,
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS price_offers_product_idx ON price_offers (product_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS price_offers_store_idx ON price_offers (store_id);

CREATE TABLE IF NOT EXISTS chain_offers (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  chain TEXT NOT NULL,
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  unit_price_label TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('prospekt', 'community_bon', 'community_scan', 'online_feed')),
  valid_until_label TEXT,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS chain_offers_product_idx ON chain_offers (product_id);
CREATE INDEX IF NOT EXISTS chain_offers_chain_idx ON chain_offers (chain);

CREATE TABLE IF NOT EXISTS store_discovery_cache (
  postal_code TEXT PRIMARY KEY,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  store_chain TEXT NOT NULL,
  title TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed_eur', 'info')),
  discount_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  min_spend NUMERIC(10, 2) NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Alle',
  activation_type TEXT NOT NULL CHECK (activation_type IN ('app_coupon', 'newsletter', 'referral', 'club', 'spar_abo', 'code')),
  code_or_hint TEXT NOT NULL,
  valid_until_label TEXT NOT NULL,
  conditions_text TEXT NOT NULL,
  source_label TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS coupons_chain_idx ON coupons (store_chain);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  store_id TEXT REFERENCES stores(id) ON DELETE SET NULL,
  store_name TEXT NOT NULL,
  postal_code TEXT,
  total_paid NUMERIC(10, 2) NOT NULL DEFAULT 0,
  potential_savings NUMERIC(10, 2) NOT NULL DEFAULT 0,
  raw_ai_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receipt_items (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  raw_receipt_text TEXT NOT NULL,
  matched_product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  paid_price NUMERIC(10, 2) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  confidence REAL
);

CREATE TABLE IF NOT EXISTS price_alerts (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL DEFAULT 'default',
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  target_price NUMERIC(10, 2) NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('both', 'local', 'online')) DEFAULT 'both',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
