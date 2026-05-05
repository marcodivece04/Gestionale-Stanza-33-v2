ALTER TABLE orders
ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES mandating_company_brands(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS line_id INTEGER REFERENCES mandating_company_lines(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_brand ON orders(brand_id);
CREATE INDEX IF NOT EXISTS idx_orders_line ON orders(line_id);
