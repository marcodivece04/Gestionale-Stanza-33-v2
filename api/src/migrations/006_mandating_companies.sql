CREATE TABLE IF NOT EXISTS mandating_companies (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mandating_companies_user_name
  ON mandating_companies(user_id, name);

ALTER TABLE mandates ADD COLUMN IF NOT EXISTS mandating_company_id INTEGER;

INSERT INTO mandating_companies (user_id, name)
SELECT DISTINCT m.user_id, m.company_name
FROM mandates m
WHERE m.company_name IS NOT NULL AND m.company_name <> ''
ON CONFLICT (user_id, name) DO NOTHING;

UPDATE mandates m
SET mandating_company_id = mc.id
FROM mandating_companies mc
WHERE m.user_id = mc.user_id
  AND m.company_name = mc.name
  AND m.mandating_company_id IS NULL;

UPDATE mandates
SET mandating_company_id = (
  SELECT id FROM mandating_companies
  WHERE mandating_companies.user_id = mandates.user_id
  ORDER BY id
  LIMIT 1
)
WHERE mandating_company_id IS NULL;

ALTER TABLE mandates
  ADD CONSTRAINT mandates_mandating_company_fk
  FOREIGN KEY (mandating_company_id) REFERENCES mandating_companies(id) ON DELETE RESTRICT;
