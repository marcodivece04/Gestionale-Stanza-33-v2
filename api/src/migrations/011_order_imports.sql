CREATE TABLE IF NOT EXISTS order_imports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  source_id TEXT,
  filename TEXT,
  storage_path TEXT,
  subject TEXT,
  received_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'NEW',
  detected_customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  detected_mandating_company_id INTEGER REFERENCES mandating_companies(id) ON DELETE SET NULL,
  detected_total NUMERIC(12,2),
  detected_date DATE,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_imports_user ON order_imports(user_id);
CREATE INDEX IF NOT EXISTS idx_order_imports_status ON order_imports(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_order_imports_source ON order_imports(user_id, source, source_id);
