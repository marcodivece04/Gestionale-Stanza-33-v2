ALTER TABLE mandating_companies
  ADD COLUMN IF NOT EXISTS legal_address TEXT,
  ADD COLUMN IF NOT EXISTS operational_address TEXT;
