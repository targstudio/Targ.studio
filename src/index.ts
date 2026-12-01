import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { hashPassword, verifyPassword, randomToken, sha256, SESSION_COOKIE, SESSION_DAYS } from './auth';
import { postAlerts, todayIn, ownerFor, STATUSES, PLATFORMS, FORMATS } from '../public/js/deadlines.js';

type Env = { DB: D1Database; FILES: R2Bucket; ASSETS: Fetcher; TIMEZONE?: string };
type User = { id: string; name: string; email: string; role: 'admin' | 'member'; kind: 'equipe' | 'cliente'; area: string | null; color: string; job_title: string | null };
type Vars = { user: User };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();
const uid = () => crypto.randomUUID();
const STATUS_IDS = STATUSES.map((s) => s.id);
const PLATFORM_IDS = PLATFORMS.map((p) => p.id);
const FORMAT_IDS = FORMATS.map((f) => f.id);
const bad = (c: C, msg: string, code: 400 | 401 | 403 | 404 | 409 = 400) => c.json({ error: msg }, code);

// ---------- Autenticação ----------
async function loadUser(c: C): Promise<User | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  return c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.kind, u.area, u.color, u.job_title FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1`
  ).bind(await sha256(token)).first<User>();
}

async function startSession(c: C, userId: string) {
  const token = randomToken();
  await c.env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`)
    .bind(await sha256(token), userId, `+${SESSION_DAYS} days`).run();
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: SESSION_DAYS * 86400 });
}

app.post('/api/setup', async (c) => {
  // Cria o primeiro administrador. Só funciona enquanto não existe nenhum usuário.
  const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
  if (n!.n > 0) return bad(c, 'O sistema já foi configurado.', 409);
  const { name, email, password } = await c.req.json();
  if (!name || !email || !password || password.length < 8) return bad(c, 'Informe nome, e-mail e senha (mín. 8 caracteres).');
  const id = uid();
  await c.env.DB.prepare(`INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')`)
    .bind(id, name, email, await hashPassword(password)).run();
  await startSession(c, id);
  return c.json({ ok: true });
});

app.post('/api/auth/login', async (c) => {
  const { email, password } = await c.req.json();
  const row = await c.env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ? AND active = 1')
    .bind(String(email || '')).first<{ id: string; password_hash: string }>();
  if (!row || !(await verifyPassword(String(password || ''), row.password_hash))) return bad(c, 'E-mail ou senha incorretos.', 401);
  await startSession(c, row.id);
  return c.json({ ok: true });
});

app.post('/api/auth/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// ---------- Aprovação pública (sem login, via link do cliente) ----------
async function clientByToken(c: C) {
  return c.env.DB.prepare('SELECT id, name, color FROM clients WHERE approval_token = ? AND active = 1')
    .bind(c.req.param('token')).first<{ id: string; name: string; color: string }>();
}

app.get('/api/public/aprovacao/:token', async (c) => {
  const client = await clientByToken(c);
  if (!client) return bad(c, 'Link inválido ou expirado.', 404);
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.title, p.format, p.caption, p.publish_at, p.approval_requested_at,
       (SELECT GROUP_CONCAT(platform) FROM post_platforms WHERE post_id = p.id) AS platforms,
       (SELECT id FROM assets WHERE post_id = p.id ORDER BY version DESC LIMIT 1) AS asset_id,
       (SELECT content_type FROM assets WHERE post_id = p.id ORDER BY version DESC LIMIT 1) AS asset_type
     FROM posts p WHERE p.client_id = ? AND p.status = 'aprovacao' ORDER BY p.publish_at`
  ).bind(client.id).all();
  return c.json({ client: { name: client.name, color: client.color }, posts: results.map(withPlatforms) });
});

app.post('/api/public/aprovacao/:token/posts/:id', async (c) => {
  const client = await clientByToken(c);
  if (!client) return bad(c, 'Link inválido ou expirado.', 404);
  const { action, comment, name } = await c.req.json();
  const post = await c.env.DB.prepare(`SELECT id FROM posts WHERE id = ? AND client_id = ? AND status = 'aprovacao'`)
    .bind(c.req.param('id'), client.id).first();
  if (!post) return bad(c, 'Este post não está mais aguardando aprovação.', 404);
  const who = String(name || client.name).slice(0, 80);
  if (action === 'aprovar') {
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE posts SET status = 'agendado', approved_at = datetime('now'), assignee_id = COALESCE(social_id, assignee_id), updated_at = datetime('now') WHERE id = ?`).bind(post.id),
      c.env.DB.prepare(`INSERT INTO comments (id, post_id, author_name, kind, body) VALUES (?, ?, ?, 'approved', ?)`)
        .bind(uid(), post.id, who, comment ? String(comment) : 'Aprovado pelo cliente.'),
    ]);
  } else if (action === 'ajustes') {
    if (!comment) return bad(c, 'Descreva os ajustes desejados.');
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE posts SET status = 'design', approval_requested_at = NULL, assignee_id = COALESCE(designer_id, assignee_id), updated_at = datetime('now') WHERE id = ?`).bind(post.id),
      c.env.DB.prepare(`INSERT INTO comments (id, post_id, author_name, kind, body) VALUES (?, ?, ?, 'changes', ?)`)
        .bind(uid(), post.id, who, String(comment)),
    ]);
  } else return bad(c, 'Ação inválida.');
  return c.json({ ok: true });
});

app.get('/api/public/aprovacao/:token/arquivo/:assetId', async (c) => {
  const client = await clientByToken(c);
  if (!client) return c.notFound();
  const a = await c.env.DB.prepare(
    `SELECT a.r2_key, a.content_type FROM assets a JOIN posts p ON p.id = a.post_id WHERE a.id = ? AND p.client_id = ?`
  ).bind(c.req.param('assetId'), client.id).first<{ r2_key: string; content_type: string }>();
  return a ? serveFile(c, a.r2_key, a.content_type) : c.notFound();
});

// ---------- Daqui para baixo exige login ----------
app.use('/api/*', async (c, next) => {
  const user = await loadUser(c);
  if (!user) return bad(c, 'Faça login para continuar.', 401);
  c.set('user', user);
  await next();
});
const adminOnly = async (c: C, next: () => Promise<void>) => {
  if (c.get('user').role !== 'admin') return bad(c, 'Apenas administradores.', 403);
  await next();
};
// Login de cliente: só enxerga as contas liberadas pelo admin e não acessa nada interno da agência
const isClientUser = (c: C) => c.get('user').kind === 'cliente';
const teamOnly = async (c: C, next: () => Promise<void>) => {
  if (isClientUser(c)) return bad(c, 'Acesso restrito à equipe.', 403);
  await next();
};
// O que o cliente pode preencher num card do Brainstorm
const CLIENT_FIELDS = ['title', 'format', 'caption', 'publish_at'] as const;

async function canSeeClient(c: C, clientId: string) {
  const u = c.get('user');
  if (u.role === 'admin') return true;
  return !!(await c.env.DB.prepare('SELECT 1 FROM client_members WHERE client_id = ? AND user_id = ?').bind(clientId, u.id).first());
}
function visibleClientsSql(u: User) {
  return u.role === 'admin'
    ? { sql: 'SELECT * FROM clients WHERE active = 1 ORDER BY name', args: [] as string[] }
    : { sql: 'SELECT c.* FROM clients c JOIN client_members m ON m.client_id = c.id WHERE c.active = 1 AND m.user_id = ? ORDER BY c.name', args: [u.id] };
}
const parseJson = (v: unknown, fallback: unknown) => { try { return v ? JSON.parse(String(v)) : fallback; } catch { return fallback; } };
const withPlatforms = (r: any) => ({ ...r, platforms: r.platforms ? String(r.platforms).split(',') : [],
  ...('labels' in r ? { labels: parseJson(r.labels, []) } : {}), ...('checklist' in r ? { checklist: parseJson(r.checklist, []) } : {}) });
const AREAS = ['social', 'design'];
const cleanArea = (v: unknown) => (AREAS.includes(String(v)) ? String(v) : null);
// Etiquetas e checklist do card chegam como listas; guardamos JSON limpo e com limites
const cleanLabels = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().slice(0, 30)).filter(Boolean))].slice(0, 8) : []);
const cleanChecklist = (v: unknown) => (Array.isArray(v) ? v.map((x: any) => ({ t: String(x?.t || '').trim().slice(0, 120), ok: !!x?.ok })).filter((x) => x.t).slice(0, 30) : []);

app.get('/api/bootstrap', async (c) => {
  const u = c.get('user');
  const q = visibleClientsSql(u);
  if (u.kind === 'cliente') {
    // Cliente: só as próprias contas, sem link de aprovação, equipe ou observações internas
    const clients = await c.env.DB.prepare(q.sql).bind(...q.args).all();
    const safe = clients.results.map((cl: any) => ({ id: cl.id, name: cl.name, color: cl.color, instagram: cl.instagram, linkedin: cl.linkedin, parent_id: cl.parent_id, editorial: cl.editorial, brand: cl.brand }));
    return c.json({ user: u, clients: safe, users: [{ id: u.id, name: u.name, color: u.color, role: u.role, kind: u.kind, active: 1 }], members: [], today: todayIn(c.env.TIMEZONE) });
  }
  const [clients, users, members] = await Promise.all([
    c.env.DB.prepare(q.sql).bind(...q.args).all(),
    c.env.DB.prepare('SELECT id, name, email, role, kind, area, color, job_title, active FROM users ORDER BY name').all(),
    u.role === 'admin' ? c.env.DB.prepare('SELECT client_id, user_id FROM client_members').all() : Promise.resolve({ results: [] }),
  ]);
  const ids = new Set(clients.results.map((x: any) => x.id));
  const tpl = await c.env.DB.prepare('SELECT id, client_id, name, data FROM post_templates ORDER BY name').all();
  const templates = tpl.results.filter((t: any) => !t.client_id || ids.has(t.client_id)).map((t: any) => ({ ...t, data: parseJson(t.data, {}) }));
  return c.json({ user: u, clients: clients.results, users: users.results, members: members.results, templates, today: todayIn(c.env.TIMEZONE) });
});

// ---------- Usuários (admin) ----------
app.post('/api/users', adminOnly, async (c) => {
  const b = await c.req.json();
  if (!b.name || !b.email || !b.password || b.password.length < 8) return bad(c, 'Informe nome, e-mail e senha (mín. 8 caracteres).');
  const id = uid();
  try {
    const kind = b.kind === 'cliente' ? 'cliente' : 'equipe';
    await c.env.DB.prepare('INSERT INTO users (id, name, email, password_hash, role, kind, area, job_title, color) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, b.name, b.email, await hashPassword(b.password), b.role === 'admin' && kind === 'equipe' ? 'admin' : 'member', kind, kind === 'equipe' ? cleanArea(b.area) : null, b.job_title || null, b.color || '#532C79').run();
  } catch {
    return bad(c, 'Já existe um usuário com este e-mail.', 409);
  }
  await setMemberships(c, id, b.client_ids || []);
  return c.json({ id });
});

app.patch('/api/users/:id', adminOnly, async (c) => {
  const id = c.req.param('id')!;
  const b = await c.req.json();
  const sets: string[] = [];
  const args: unknown[] = [];
  for (const k of ['name', 'email', 'job_title', 'color'] as const) if (k in b) { sets.push(`${k} = ?`); args.push(b[k]); }
  if ('kind' in b) { sets.push('kind = ?'); args.push(b.kind === 'cliente' ? 'cliente' : 'equipe'); }
  if ('area' in b) { sets.push('area = ?'); args.push(b.kind === 'cliente' ? null : cleanArea(b.area)); }
  if ('role' in b) { sets.push('role = ?'); args.push(b.role === 'admin' && b.kind !== 'cliente' ? 'admin' : 'member'); }
  if ('active' in b) { sets.push('active = ?'); args.push(b.active ? 1 : 0); }
  if (b.password) { if (b.password.length < 8) return bad(c, 'Senha com no mínimo 8 caracteres.'); sets.push('password_hash = ?'); args.push(await hashPassword(b.password)); }
  if (sets.length) await c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (b.active === false) await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run();
  if (Array.isArray(b.client_ids)) await setMemberships(c, id, b.client_ids);
  return c.json({ ok: true });
});

async function setMemberships(c: C, userId: string, clientIds: string[]) {
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM client_members WHERE user_id = ?').bind(userId),
    ...clientIds.map((cid) => c.env.DB.prepare('INSERT OR IGNORE INTO client_members (client_id, user_id) VALUES (?, ?)').bind(cid, userId)),
  ]);
}

// ---------- Clientes ----------
// Grupo de empresas: só um nível (o grupo não pode ser unidade, e quem tem unidades não entra em outro grupo).
// Devolve o parent_id validado (string ou null) ou uma resposta de erro.
async function checkParent(c: C, id: string, parentId: unknown): Promise<string | null | Response> {
  if (!parentId) return null;
  const pid = String(parentId);
  if (pid === id) return bad(c, 'Um cliente não pode ser grupo de si mesmo.');
  const parent = await c.env.DB.prepare('SELECT parent_id FROM clients WHERE id = ?').bind(pid).first<{ parent_id: string | null }>();
  if (!parent) return bad(c, 'Grupo não encontrado.', 404);
  if (parent.parent_id) return bad(c, 'Escolha um grupo principal, não uma unidade.');
  const kids = await c.env.DB.prepare('SELECT 1 FROM clients WHERE parent_id = ? LIMIT 1').bind(id).first();
  if (kids) return bad(c, 'Este cliente já é um grupo com unidades.');
  return pid;
}
app.post('/api/clients', adminOnly, async (c) => {
  const b = await c.req.json();
  if (!b.name) return bad(c, 'Informe o nome do cliente.');
  const id = uid();
  const parent = await checkParent(c, id, b.parent_id);
  if (parent instanceof Response) return parent;
  await c.env.DB.prepare('INSERT INTO clients (id, name, color, instagram, linkedin, whatsapp, notes, approval_token, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, b.name, b.color || '#CD8737', b.instagram || null, b.linkedin || null, b.whatsapp || null, b.notes || null, randomToken(18), parent).run();
  return c.json({ id });
});

app.patch('/api/clients/:id', adminOnly, async (c) => {
  const b = await c.req.json();
  const sets: string[] = [];
  const args: unknown[] = [];
  for (const k of ['name', 'color', 'instagram', 'linkedin', 'whatsapp', 'notes'] as const) if (k in b) { sets.push(`${k} = ?`); args.push(b[k]); }
  if ('active' in b) { sets.push('active = ?'); args.push(b.active ? 1 : 0); }
  if ('parent_id' in b) {
    const parent = await checkParent(c, c.req.param('id')!, b.parent_id);
    if (parent instanceof Response) return parent;
    sets.push('parent_id = ?'); args.push(parent);
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE clients SET ${sets.join(', ')} WHERE id = ?`).bind(...args, c.req.param('id')).run();
  return c.json({ ok: true });
});

app.post('/api/clients/:id/approval-link', adminOnly, async (c) => {
  // Gera um novo link (o antigo deixa de funcionar)
  const token = randomToken(18);
  await c.env.DB.prepare('UPDATE clients SET approval_token = ? WHERE id = ?').bind(token, c.req.param('id')).run();
  return c.json({ approval_token: token });
});

// ---------- Posts ----------
const POST_SELECT = `SELECT p.*, c.name AS client_name, c.color AS client_color, u.name AS assignee_name, u.color AS assignee_color,
  (SELECT GROUP_CONCAT(platform) FROM post_platforms WHERE post_id = p.id) AS platforms,
  (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comment_count,
  (SELECT id FROM assets WHERE post_id = p.id ORDER BY version DESC LIMIT 1) AS asset_id,
  (SELECT content_type FROM assets WHERE post_id = p.id ORDER BY version DESC LIMIT 1) AS asset_type
  FROM posts p JOIN clients c ON c.id = p.client_id LEFT JOIN users u ON u.id = p.assignee_id`;

app.get('/api/posts', async (c) => {
  const u = c.get('user');
  const { client_id, from, to } = c.req.query();
  const where: string[] = ['c.active = 1'];
  const args: unknown[] = [];
  if (client_id) {
    if (!(await canSeeClient(c, client_id))) return bad(c, 'Sem acesso a este cliente.', 403);
    where.push('p.client_id = ?'); args.push(client_id);
  } else if (u.role !== 'admin') {
    where.push('p.client_id IN (SELECT client_id FROM client_members WHERE user_id = ?)'); args.push(u.id);
  }
  // Janela de datas: traz o que publica no período + tudo que ainda está em aberto
  if (from && to) { where.push(`((p.publish_at >= ? AND p.publish_at < ?) OR p.status != 'publicado')`); args.push(from, to); }
  const { results } = await c.env.DB.prepare(`${POST_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.position, p.publish_at`).bind(...args).all();
  return c.json({ posts: results.map(withPlatforms) });
});

async function getPost(c: C, id: string) {
  const p = await c.env.DB.prepare(`${POST_SELECT} WHERE p.id = ?`).bind(id).first();
  return p ? withPlatforms(p) : null;
}

app.get('/api/posts/:id', async (c) => {
  const post = await getPost(c, c.req.param('id'));
  if (!post || !(await canSeeClient(c, post.client_id))) return bad(c, 'Post não encontrado.', 404);
  const [comments, assets] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM comments WHERE post_id = ? ORDER BY created_at').bind(post.id).all(),
    c.env.DB.prepare('SELECT id, version, filename, content_type, size, created_at FROM assets WHERE post_id = ? ORDER BY version DESC').bind(post.id).all(),
  ]);
  return c.json({ post, comments: comments.results, assets: assets.results });
});

function validatePost(b: any) {
  if ('status' in b && !STATUS_IDS.includes(b.status)) return 'Status inválido.';
  if ('format' in b && !FORMAT_IDS.includes(b.format)) return 'Formato inválido.';
  if ('platforms' in b && (!Array.isArray(b.platforms) || b.platforms.some((p: string) => !PLATFORM_IDS.includes(p)))) return 'Plataforma inválida.';
  return null;
}

app.post('/api/posts', async (c) => {
  const b = await c.req.json();
  if (!b.client_id || !b.title) return bad(c, 'Informe cliente e título.');
  if (!(await canSeeClient(c, b.client_id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const err = validatePost(b); if (err) return bad(c, err);
  if (isClientUser(c)) {  // cliente só cria no Brainstorm, sem dono, prazo, etiquetas ou checklist
    for (const k of ['assignee_id', 'due_at', 'social_id', 'designer_id', 'design_due', 'labels', 'checklist']) delete b[k];
    b.status = 'ideia';
  }
  const id = uid();
  const status = b.status || 'ideia';
  // Responsável atual = dono da etapa (social media ou designer); se não houver, o que vier no pedido
  const assignee = ownerFor({ social_id: b.social_id, designer_id: b.designer_id }, status) || b.assignee_id || null;
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO posts (id, client_id, title, format, status, caption, briefing, assignee_id, social_id, designer_id, design_due, labels, checklist, due_at, publish_at, position, created_by, approval_requested_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, b.client_id, b.title, b.format || 'feed', status, b.caption || null, b.briefing ? JSON.stringify(b.briefing) : null,
        assignee, b.social_id || null, b.designer_id || null, b.design_due || null,
        b.labels ? JSON.stringify(cleanLabels(b.labels)) : null, b.checklist ? JSON.stringify(cleanChecklist(b.checklist)) : null,
        b.due_at || null, b.publish_at || null, Date.now(), c.get('user').id,
        status === 'aprovacao' ? new Date().toISOString() : null),
    ...(b.platforms || []).map((p: string) => c.env.DB.prepare('INSERT INTO post_platforms (post_id, platform) VALUES (?, ?)').bind(id, p)),
  ]);
  return c.json({ post: await getPost(c, id) });
});

app.patch('/api/posts/:id', async (c) => {
  const id = c.req.param('id')!;
  const current = await getPost(c, id);
  if (!current || !(await canSeeClient(c, current.client_id))) return bad(c, 'Post não encontrado.', 404);
  const b = await c.req.json();
  const err = validatePost(b); if (err) return bad(c, err);
  if (isClientUser(c)) {
    // Cliente só edita cards que estão no Brainstorm, e não muda etapa, responsável nem prazo
    if (current.status !== 'ideia') return bad(c, 'Você só pode editar cards na etapa Brainstorm.', 403);
    for (const k of Object.keys(b)) if (![...CLIENT_FIELDS, 'briefing', 'platforms'].includes(k)) delete b[k];
  }
  const sets: string[] = ["updated_at = datetime('now')"];
  const args: unknown[] = [];
  for (const k of ['title', 'format', 'status', 'caption', 'due_at', 'publish_at', 'position', 'social_id', 'designer_id', 'design_due'] as const)
    if (k in b) { sets.push(`${k} = ?`); args.push(b[k] === '' ? null : b[k]); }
  if ('briefing' in b) { sets.push('briefing = ?'); args.push(b.briefing ? JSON.stringify(b.briefing) : null); }
  if ('labels' in b) { sets.push('labels = ?'); args.push(JSON.stringify(cleanLabels(b.labels))); }
  if ('checklist' in b) { sets.push('checklist = ?'); args.push(JSON.stringify(cleanChecklist(b.checklist))); }
  // O card muda de dono ao mudar de etapa (ou quando trocam a social media / o designer da etapa atual).
  // Sem dono definido para a etapa, fica com quem já estava. Um responsável escolhido à mão vale até a próxima troca.
  if ('assignee_id' in b) { sets.push('assignee_id = ?'); args.push(b.assignee_id || null); }
  else if (['status', 'social_id', 'designer_id'].some((k) => k in b)) {
    const next = ownerFor({ ...current, ...b }, b.status || current.status);
    if (next && next !== current.assignee_id) { sets.push('assignee_id = ?'); args.push(next); }
  }
  const stmts: D1PreparedStatement[] = [];
  if (b.status && b.status !== current.status) {
    if (b.status === 'aprovacao') sets.push("approval_requested_at = datetime('now')");
    if (b.status === 'agendado' && current.status === 'aprovacao') sets.push("approved_at = datetime('now')");
    if (b.status === 'publicado') sets.push("published_at = datetime('now')");
    const from = STATUSES.find((s) => s.id === current.status)!.label;
    const to = STATUSES.find((s) => s.id === b.status)!.label;
    stmts.push(c.env.DB.prepare(`INSERT INTO comments (id, post_id, user_id, author_name, kind, body) VALUES (?, ?, ?, ?, 'status', ?)`)
      .bind(uid(), id, c.get('user').id, c.get('user').name, `Moveu de ${from} para ${to}`));
  }
  stmts.unshift(c.env.DB.prepare(`UPDATE posts SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id));
  if (Array.isArray(b.platforms)) {
    stmts.push(c.env.DB.prepare('DELETE FROM post_platforms WHERE post_id = ?').bind(id));
    for (const p of b.platforms) stmts.push(c.env.DB.prepare('INSERT INTO post_platforms (post_id, platform) VALUES (?, ?)').bind(id, p));
  }
  await c.env.DB.batch(stmts);
  return c.json({ post: await getPost(c, id) });
});

app.delete('/api/posts/:id', async (c) => {
  const post = await getPost(c, c.req.param('id'));
  if (!post || !(await canSeeClient(c, post.client_id))) return bad(c, 'Post não encontrado.', 404);
  if (isClientUser(c) && post.status !== 'ideia') return bad(c, 'Você só pode excluir cards do Brainstorm.', 403);
  const { results } = await c.env.DB.prepare('SELECT r2_key FROM assets WHERE post_id = ?').bind(post.id).all<{ r2_key: string }>();
  if (results.length) await c.env.FILES.delete(results.map((r) => r.r2_key));
  await c.env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(post.id).run();
  return c.json({ ok: true });
});

app.post('/api/posts/:id/comments', async (c) => {
  const post = await getPost(c, c.req.param('id'));
  if (!post || !(await canSeeClient(c, post.client_id))) return bad(c, 'Post não encontrado.', 404);
  const { body } = await c.req.json();
  if (!body) return bad(c, 'Escreva um comentário.');
  const u = c.get('user');
  const comment = { id: uid(), post_id: post.id, user_id: u.id, author_name: u.name, kind: 'comment', body: String(body), created_at: new Date().toISOString() };
  await c.env.DB.prepare('INSERT INTO comments (id, post_id, user_id, author_name, kind, body) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(comment.id, comment.post_id, u.id, u.name, 'comment', comment.body).run();
  return c.json({ comment });
});

// Resposta do cliente logado a um post em aprovação: aprovado vai direto para Aprovados; ajustes voltam para Design
app.post('/api/posts/:id/review', async (c) => {
  const post = await getPost(c, c.req.param('id'));
  if (!post || !(await canSeeClient(c, post.client_id))) return bad(c, 'Post não encontrado.', 404);
  if (post.status !== 'aprovacao') return bad(c, 'Este post não está mais aguardando aprovação.', 409);
  const { action, comment } = await c.req.json();
  const u = c.get('user');
  if (action === 'aprovar') {
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE posts SET status = 'agendado', approved_at = datetime('now'), assignee_id = COALESCE(social_id, assignee_id), updated_at = datetime('now') WHERE id = ?`).bind(post.id),
      c.env.DB.prepare(`INSERT INTO comments (id, post_id, user_id, author_name, kind, body) VALUES (?, ?, ?, ?, 'approved', ?)`)
        .bind(uid(), post.id, u.id, u.name, comment ? String(comment).slice(0, 4000) : 'Aprovado.'),
    ]);
  } else if (action === 'ajustes') {
    if (!comment || !String(comment).trim()) return bad(c, 'Descreva os ajustes desejados.');
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE posts SET status = 'design', approval_requested_at = NULL, assignee_id = COALESCE(designer_id, assignee_id), updated_at = datetime('now') WHERE id = ?`).bind(post.id),
      c.env.DB.prepare(`INSERT INTO comments (id, post_id, user_id, author_name, kind, body) VALUES (?, ?, ?, ?, 'changes', ?)`)
        .bind(uid(), post.id, u.id, u.name, String(comment).slice(0, 4000)),
    ]);
  } else return bad(c, 'Ação inválida.');
  return c.json({ post: await getPost(c, post.id) });
});

// ---------- Artes (R2, com versões) ----------
const MAX_UPLOAD = 50 * 1024 * 1024;
app.post('/api/posts/:id/assets', teamOnly, async (c) => {
  const post = await getPost(c, c.req.param('id')!);
  if (!post || !(await canSeeClient(c, post.client_id))) return bad(c, 'Post não encontrado.', 404);
  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return bad(c, 'Envie um arquivo.');
  if (file.size > MAX_UPLOAD) return bad(c, 'Arquivo maior que 50 MB.');
  const v = await c.env.DB.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM assets WHERE post_id = ?').bind(post.id).first<{ v: number }>();
  const id = uid();
  const key = `${post.client_id}/${post.id}/v${v!.v}-${id}`;
  await c.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } });
  await c.env.DB.prepare('INSERT INTO assets (id, post_id, version, r2_key, filename, content_type, size, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, post.id, v!.v, key, file.name, file.type || 'application/octet-stream', file.size, c.get('user').id).run();
  return c.json({ id, version: v!.v });
});

app.get('/api/assets/:id', async (c) => {
  const a = await c.env.DB.prepare('SELECT a.r2_key, a.content_type, p.client_id FROM assets a JOIN posts p ON p.id = a.post_id WHERE a.id = ?')
    .bind(c.req.param('id')).first<{ r2_key: string; content_type: string; client_id: string }>();
  if (!a || !(await canSeeClient(c, a.client_id))) return c.notFound();
  return serveFile(c, a.r2_key, a.content_type);
});

async function serveFile(c: C, key: string, type: string) {
  const obj = await c.env.FILES.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' } });
}

// ---------- Linha editorial do cliente (qualquer pessoa com acesso ao cliente) ----------
app.put('/api/clients/:id/editorial', teamOnly, async (c) => {
  const id = c.req.param('id')!;
  if (!(await canSeeClient(c, id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const b = await c.req.json();
  const clean = {
    pilares: Array.isArray(b.pilares) ? b.pilares.map((x: unknown) => String(x).slice(0, 60)).filter(Boolean).slice(0, 12) : [],
    tom: String(b.tom || '').slice(0, 1000),
    publico: String(b.publico || '').slice(0, 1000),
    hashtags: String(b.hashtags || '').slice(0, 500),
    frequencia: Object.fromEntries(PLATFORM_IDS.map((p) => [p, Math.max(0, Math.min(21, Number(b.frequencia?.[p]) || 0))])),
  };
  await c.env.DB.prepare('UPDATE clients SET editorial = ? WHERE id = ?').bind(JSON.stringify(clean), id).run();
  return c.json({ editorial: clean });
});

// ---------- Biblioteca de marca (cores, fontes, logos e arquivos) ----------
const brandText = (v: unknown, n = 1000) => String(v ?? '').slice(0, n);
app.put('/api/clients/:id/brand', teamOnly, async (c) => {
  const id = c.req.param('id')!;
  if (!(await canSeeClient(c, id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const b = await c.req.json();
  const clean = {
    cores: (Array.isArray(b.cores) ? b.cores : []).map((x: any) => ({ nome: brandText(x?.nome, 40), hex: /^#[0-9a-f]{6}$/i.test(String(x?.hex)) ? String(x.hex) : '#000000' })).slice(0, 16),
    fontes: (Array.isArray(b.fontes) ? b.fontes : []).map((x: any) => ({ uso: brandText(x?.uso, 40), nome: brandText(x?.nome, 60) })).filter((x: any) => x.nome).slice(0, 8),
    faca: brandText(b.faca), evite: brandText(b.evite), links: brandText(b.links, 2000),
  };
  await c.env.DB.prepare('UPDATE clients SET brand = ? WHERE id = ?').bind(JSON.stringify(clean), id).run();
  return c.json({ brand: clean });
});
app.get('/api/clients/:id/brand-files', async (c) => {
  const id = c.req.param('id')!;
  if (!(await canSeeClient(c, id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const { results } = await c.env.DB.prepare('SELECT id, kind, filename, content_type, size, created_at FROM brand_files WHERE client_id = ? ORDER BY kind DESC, created_at').bind(id).all();
  return c.json({ files: results });
});
app.post('/api/clients/:id/brand-files', teamOnly, async (c) => {
  const id = c.req.param('id')!;
  if (!(await canSeeClient(c, id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return bad(c, 'Envie um arquivo.');
  if (file.size > MAX_UPLOAD) return bad(c, 'Arquivo maior que 50 MB.');
  const fid = uid();
  const kind = form.get('kind') === 'logo' ? 'logo' : 'arquivo';
  const key = `marca/${id}/${fid}`;
  await c.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } });
  await c.env.DB.prepare('INSERT INTO brand_files (id, client_id, kind, r2_key, filename, content_type, size, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(fid, id, kind, key, file.name, file.type || 'application/octet-stream', file.size, c.get('user').id).run();
  return c.json({ id: fid });
});
async function brandFile(c: C) {
  const f = await c.env.DB.prepare('SELECT id, client_id, r2_key, content_type FROM brand_files WHERE id = ?').bind(c.req.param('id')).first<{ id: string; client_id: string; r2_key: string; content_type: string }>();
  return f && (await canSeeClient(c, f.client_id)) ? f : null;
}
app.get('/api/brand-files/:id', async (c) => {
  const f = await brandFile(c);
  return f ? serveFile(c, f.r2_key, f.content_type) : c.notFound();
});
app.delete('/api/brand-files/:id', teamOnly, async (c) => {
  const f = await brandFile(c);
  if (!f) return bad(c, 'Arquivo não encontrado.', 404);
  await c.env.FILES.delete(f.r2_key);
  await c.env.DB.prepare('DELETE FROM brand_files WHERE id = ?').bind(f.id).run();
  return c.json({ ok: true });
});

// ---------- Modelos de card (posts recorrentes) ----------
app.post('/api/templates', teamOnly, async (c) => {
  const b = await c.req.json();
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) return bad(c, 'Dê um nome ao modelo.');
  if (b.client_id && !(await canSeeClient(c, b.client_id))) return bad(c, 'Sem acesso a este cliente.', 403);
  const d = b.data || {};
  const data = {
    title: String(d.title || '').slice(0, 200), format: FORMAT_IDS.includes(d.format) ? d.format : 'feed',
    platforms: Array.isArray(d.platforms) ? d.platforms.filter((p: string) => PLATFORM_IDS.includes(p)) : [],
    caption: String(d.caption || '').slice(0, 5000), briefing: d.briefing && typeof d.briefing === 'object' ? d.briefing : {},
    checklist: cleanChecklist(d.checklist), labels: cleanLabels(d.labels),
  };
  const id = uid();
  await c.env.DB.prepare('INSERT INTO post_templates (id, client_id, name, data, created_by) VALUES (?, ?, ?, ?, ?)')
    .bind(id, b.client_id || null, name, JSON.stringify(data), c.get('user').id).run();
  return c.json({ template: { id, client_id: b.client_id || null, name, data } });
});
app.delete('/api/templates/:id', teamOnly, async (c) => {
  const t = await c.env.DB.prepare('SELECT client_id FROM post_templates WHERE id = ?').bind(c.req.param('id')).first<{ client_id: string | null }>();
  if (!t || (t.client_id && !(await canSeeClient(c, t.client_id)))) return bad(c, 'Modelo não encontrado.', 404);
  await c.env.DB.prepare('DELETE FROM post_templates WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ ok: true });
});

app.get('/api/notifications', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY created_at DESC LIMIT 50')
    .bind(c.get('user').id).all();
  return c.json({ notifications: results });
});

app.notFound((c) => (c.req.path.startsWith('/api/') ? bad(c, 'Rota não encontrada.', 404) : c.env.ASSETS.fetch(c.req.raw)));

// ---------- Cron diário: gera avisos de prazo para responsáveis e admins ----------
async function dailyDigest(env: Env) {
  const today = todayIn(env.TIMEZONE);
  const { results: posts } = await env.DB.prepare(
    `SELECT p.id, p.title, p.status, p.due_at, p.design_due, p.publish_at, p.approval_requested_at, p.assignee_id, p.social_id, c.name AS client_name
     FROM posts p JOIN clients c ON c.id = p.client_id WHERE c.active = 1 AND p.status != 'publicado'`
  ).all<any>();
  const { results: admins } = await env.DB.prepare(`SELECT id FROM users WHERE role = 'admin' AND active = 1`).all<{ id: string }>();
  const stmts: D1PreparedStatement[] = [];
  for (const p of posts) {
    const alert = postAlerts(p, today).find((a) => ['danger', 'warn'].includes(a.tone));
    if (!alert) continue;
    // Design atrasado também avisa a social media do post
    const to = new Set([...(p.assignee_id ? [p.assignee_id] : []), ...(alert.code.startsWith('design') && p.social_id ? [p.social_id] : []), ...admins.map((a) => a.id)]);
    for (const userId of to)
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO notifications (id, user_id, post_id, code, message, day) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(uid(), userId, p.id, alert.code, `${p.client_name} · ${p.title}: ${alert.label}`, today));
  }
  stmts.push(env.DB.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`));
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
}

export default {
  fetch: app.fetch,
  scheduled: (_e: ScheduledController, env: Env, ctx: ExecutionContext) => ctx.waitUntil(dailyDigest(env)),
} satisfies ExportedHandler<Env>;
