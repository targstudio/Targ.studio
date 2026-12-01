-- Card como briefing para o design, dono por etapa, etiquetas, checklist, biblioteca de marca e modelos de card
ALTER TABLE posts ADD COLUMN social_id TEXT REFERENCES users(id) ON DELETE SET NULL;   -- social media do post
ALTER TABLE posts ADD COLUMN designer_id TEXT REFERENCES users(id) ON DELETE SET NULL; -- designer do post
ALTER TABLE posts ADD COLUMN design_due TEXT;   -- prazo de entrega do design (AAAA-MM-DD)
ALTER TABLE posts ADD COLUMN labels TEXT;       -- JSON: ["Campanha", "Urgente"]
ALTER TABLE posts ADD COLUMN checklist TEXT;    -- JSON: [{"t": "Logo e cores da marca", "ok": true}]
-- Área de cada pessoa da equipe: social | design (define a fila em "Meu dia")
ALTER TABLE users ADD COLUMN area TEXT;
-- JSON: cores, fontes, faca, evite, links
ALTER TABLE clients ADD COLUMN brand TEXT;

CREATE TABLE brand_files (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'arquivo' CHECK (kind IN ('logo', 'arquivo')),
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_brand_files_client ON brand_files(client_id);

-- Modelos de card para posts recorrentes (client_id nulo = vale para todos os clientes)
CREATE TABLE post_templates (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data TEXT NOT NULL,  -- JSON: title, format, platforms, caption, briefing, checklist, labels
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

UPDATE posts SET designer_id = assignee_id WHERE status = 'design';
UPDATE posts SET social_id = assignee_id WHERE status != 'design';
