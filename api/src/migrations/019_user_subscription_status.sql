ALTER TABLE users
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active';

UPDATE users
SET subscription_status = 'active'
WHERE subscription_status IS NULL;
