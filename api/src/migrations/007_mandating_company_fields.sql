ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS piva TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS pec TEXT;
ALTER TABLE mandating_companies ADD COLUMN IF NOT EXISTS unique_code TEXT;
