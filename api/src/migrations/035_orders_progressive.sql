CREATE SEQUENCE IF NOT EXISTS orders_progressive_seq;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS progressive_number INTEGER;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM orders
)
UPDATE orders
SET progressive_number = ranked.rn
FROM ranked
WHERE orders.id = ranked.id
  AND orders.progressive_number IS NULL;

SELECT setval(
  'orders_progressive_seq',
  COALESCE((SELECT MAX(progressive_number) FROM orders), 1),
  COALESCE((SELECT MAX(progressive_number) FROM orders) IS NOT NULL, false)
);

ALTER TABLE orders
  ALTER COLUMN progressive_number SET DEFAULT nextval('orders_progressive_seq'),
  ALTER COLUMN progressive_number SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_progressive ON orders(progressive_number);
