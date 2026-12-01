# Sistema TARG · Gestão de conteúdo

Sistema de tarefas e calendário editorial da TARG Studio de Ideias, rodando inteiro na Cloudflare.

## O que já tem (MVP)

- **Login e senha** com três tipos de acesso: administrador (vê tudo, gerencia equipe, clientes e acessos), equipe (vê só os clientes liberados) e cliente (vê só as contas marcadas pelo admin, nunca outros clientes).
- **Login de cliente:** cria e edita cards só no Brainstorm; o post chega a ele em Em aprovação, onde aprova (vai direto para Aprovados) ou pede ajustes com comentário (volta para Design).
- **Workspace por cliente** com Kanban, Calendário e Lista.
- **Etapas do kanban:** Brainstorm → Copy → Design → Em aprovação → Aprovados → Postados (no banco: ideia, briefing, design, aprovacao, agendado, publicado). Toda mudança de etapa fica no histórico.
- **Grupos e unidades:** um cliente pode ser um grupo com unidades (na tela nunca usamos "subempresa"). O mapa de prazos fica no ambiente de cada cliente, com uma linha por unidade.
- **Lembretes de postagem:** os posts aprovados pelo cliente, por data, com Postar hoje / amanhã / atrasado e o botão Postado.
- **Etiquetas de prazo e botões de atenção** (regras em `public/js/deadlines.js`, usadas pelo navegador e pelo cron):

  | Etiqueta | Quando aparece | Botões |
  |---|---|---|
  | Publicação atrasada | data de publicação passou e não foi publicado | Marcar postado, Reagendar |
  | Publica hoje · sem aprovação | publica hoje e o cliente ainda não aprovou | Cobrar aprovação, Abrir |
  | Postar hoje / Postar amanhã | aprovado pelo cliente, data de publicação chegando | Marcar postado |
  | Atrasado N dias | prazo da etapa passou | Abrir, Reagendar |
  | Cliente sem resposta há N dias | em aprovação há 2 dias ou mais | Cobrar aprovação, Abrir |
  | Vence hoje / Vence amanhã | prazo da etapa | Abrir |
  | Aguardando aprovação | enviado ao cliente | Cobrar aprovação |
  | Sem responsável | ninguém atribuído | Abrir |
  | Aprovado / Postado | tudo certo | — |

- **Link de aprovação do cliente** (sem login): o cliente abre `/aprovar/<token>`, aprova ou pede ajustes. Aprovado vai para Aprovados; ajuste volta para Design com o comentário.
- **Cobrar aprovação** monta a mensagem com o link e abre o WhatsApp do cliente.
- **Artes com versões** no R2 (v1, v2, …) e comentários por post.
- **Painel inicial** com faixa de avisos acionáveis, números do dia, próximas publicações e carga da equipe.
- **Cron diário às 8h** (Brasília) que gera avisos de prazo para o responsável e os administradores.

## Estrutura

```
src/index.ts          API (Hono) + cron
src/auth.ts           senhas PBKDF2 e tokens de sessão
migrations/           tabelas do D1
public/               frontend (HTML/CSS/JS sem build)
  js/deadlines.js     regras das etiquetas de prazo (compartilhado)
  js/app.js           telas
  js/demo.js          dados de exemplo da prévia
scripts/build-preview.mjs   gera dist/preview.html (prévia offline)
```

## Colocar no ar

Pré-requisito: conta Cloudflare e Node 20+.

```bash
npm install
npx wrangler login
npx wrangler d1 create targ-db          # copie o database_id para o wrangler.toml
npx wrangler r2 bucket create targ-artes
npm run db:migrate                      # cria as tabelas no D1
npm run deploy
```

Depois do deploy, crie o primeiro administrador (só funciona enquanto não existe nenhum usuário):

```bash
curl -X POST https://SEU-DOMINIO/api/setup \
  -H 'content-type: application/json' \
  -d '{"name":"Rafael","email":"seu@email","password":"uma-senha-forte"}'
```

Para rodar local: `npm run db:migrate:local && npm run dev` e abra http://localhost:8787.

## Próximos passos sugeridos

- Upload de artes com prévia em tela cheia e comentários marcados na imagem.
- Briefing padronizado com modelos por tipo de cliente.
- Notificações por e-mail (Cloudflare Email Workers) além do aviso no sistema.
- Limite de tentativas de login (KV ou Rate Limiting binding).
- Login para o cliente final, se decidirem ir além do link de aprovação.
