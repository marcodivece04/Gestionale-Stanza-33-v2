ALTER TABLE invoices ADD COLUMN IF NOT EXISTS mandating_company_id INTEGER;
ALTER TABLE invoices ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE invoices
  ADD CONSTRAINT invoices_mandating_company_fk
  FOREIGN KEY (mandating_company_id) REFERENCES mandating_companies(id) ON DELETE RESTRICT;
