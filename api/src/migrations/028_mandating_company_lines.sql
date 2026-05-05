CREATE TABLE IF NOT EXISTS mandating_company_lines (
  id SERIAL PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES mandating_company_brands(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, name)
);

CREATE INDEX IF NOT EXISTS idx_mandating_company_lines_brand ON mandating_company_lines(brand_id);
