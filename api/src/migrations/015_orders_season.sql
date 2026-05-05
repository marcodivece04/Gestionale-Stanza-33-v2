ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS season TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_season ON orders(season);
