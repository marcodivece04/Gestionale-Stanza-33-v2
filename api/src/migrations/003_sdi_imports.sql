CREATE TABLE IF NOT EXISTS sdi_imports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  source_id TEXT NOT NULL,
  received_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider, source_id)
);

CREATE TABLE IF NOT EXISTS sdi_raw_invoices (
  id SERIAL PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES sdi_imports(id) ON DELETE CASCADE,
  xml TEXT NOT NULL,
  hash TEXT,
  invoice_date DATE,
  supplier_name TEXT,
  supplier_vat TEXT,
  total NUMERIC(12, 2),
  currency TEXT
);

CREATE INDEX IF NOT EXISTS idx_sdi_imports_user ON sdi_imports(user_id);
CREATE INDEX IF NOT EXISTS idx_sdi_imports_created ON sdi_imports(created_at);