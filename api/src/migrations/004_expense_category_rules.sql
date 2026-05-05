CREATE TABLE IF NOT EXISTS expense_category_rules (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_rules_user ON expense_category_rules(user_id);
CREATE INDEX IF NOT EXISTS idx_expense_rules_pattern ON expense_category_rules(pattern);
