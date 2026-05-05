ALTER TABLE mandates ADD COLUMN IF NOT EXISTS company_name TEXT;

UPDATE mandates m
SET company_name = c.name
FROM customers c
WHERE m.customer_id = c.id AND (m.company_name IS NULL OR m.company_name = '');

ALTER TABLE mandates ALTER COLUMN company_name SET NOT NULL;
