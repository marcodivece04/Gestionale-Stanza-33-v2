ALTER TABLE mandating_companies
  ADD COLUMN IF NOT EXISTS budget NUMERIC(12,2);
