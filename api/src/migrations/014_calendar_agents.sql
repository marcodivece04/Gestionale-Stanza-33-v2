ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_agent ON calendar_events(agent_id);
