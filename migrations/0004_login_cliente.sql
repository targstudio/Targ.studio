-- Login de cliente: o cliente entra com usuário próprio e só vê as contas que o admin liberar
ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'equipe' CHECK (kind IN ('equipe', 'cliente'));

-- Etapas novas do kanban: a etapa "Revisão interna" deixou de existir
UPDATE posts SET status = 'design' WHERE status = 'revisao';
