ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS budget_month NUMERIC(12,2);
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS budget_year NUMERIC(12,2);
