# Sistema TARG · Gestão de conteúdo

Sistema de tarefas e calendário editorial da TARG Studio de Ideias, rodando inteiro na Cloudflare.

## O que já tem (MVP)

- **Login e senha** com dois papéis: administrador (vê tudo, gerencia equipe e clientes) e usuário (vê só os clientes liberados para ele).
- **Workspace por cliente** com Kanban, Calendário e Lista.
- **Fluxo do post:** Ideia → Briefing → Design → Revisão interna → Aprovação do cliente → Agendado → Publicado. Toda mudança de etapa fica no histórico.
- **Etiquetas de prazo e botões de atenção** (regras em `public/js/deadlines.js`, usadas pelo navegador e pelo cron):

  | Etiqueta | Quando aparece | Botões |
  |---|---|---|
  | Publicação atrasada | data de publicação passou e não foi publicado | Marcar publicado, Reagendar |
  | Publica hoje · não agendado | publica hoje e ainda não está agendado | Marcar agendado, Abrir |
  | Atrasado N dias | prazo da etapa passou | Abrir, Reagendar |
  | Cliente sem resposta há N dias | em aprovação há 2 dias ou mais | Cobrar aprovação, Abrir |
  | Vence hoje / Vence amanhã | prazo da etapa | Abrir |
  | Aguardando aprovação | enviado ao cliente | Cobrar aprovação |
  | Sem responsável | ninguém atribuído | Abrir |
  | Agendado / Publicado | tudo certo | — |

- **Link de aprovação do cliente** (sem login): o cliente abre `/aprovar/<token>`, aprova ou pede ajustes. Aprovado vai para Agendado; ajuste volta para Design com o comentário.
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
