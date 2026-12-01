-- Lembretes da equipe (por cliente ou gerais) e linha editorial do cliente
CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date TEXT,          -- AAAA-MM-DD
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_reminders_due ON reminders(done_at, due_date);

-- JSON: pilares, tom de voz, público, frequência por plataforma, hashtags
ALTER TABLE clients ADD COLUMN editorial TEXT;
