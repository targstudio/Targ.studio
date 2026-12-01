-- Grupos de empresas: uma subempresa aponta para o cliente-grupo (um nível só)
ALTER TABLE clients ADD COLUMN parent_id TEXT REFERENCES clients(id) ON DELETE SET NULL;
CREATE INDEX idx_clients_parent ON clients(parent_id);
