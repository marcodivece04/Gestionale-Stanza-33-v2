ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_agent ON expenses(agent_id);
