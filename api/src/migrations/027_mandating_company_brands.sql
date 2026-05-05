CREATE TABLE IF NOT EXISTS mandating_company_brands (
  id SERIAL PRIMARY KEY,
  mandating_company_id INTEGER NOT NULL REFERENCES mandating_companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mandating_company_id, name)
);

CREATE INDEX IF NOT EXISTS idx_mandating_company_brands_company ON mandating_company_brands(mandating_company_id);
