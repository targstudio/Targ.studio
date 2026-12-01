import { api, approvalUrl, DEMO } from './api.js';
import { STATUSES, STATUS_LABEL, PLATFORMS, FORMATS, ALERT_FILTERS, STAGE_OWNER, AREA_LABEL, LABEL_SUGGESTIONS, postAlerts, primaryAlert, actionableAlerts, matchesFilter, dayDiff, todayIn, ownerFor, defaultChecklist, labelColor, taskDate } from './deadlines.js';
import { thumb, previewHtml, mediaSrc } from './preview.js';
import { esc, icon, PLATFORM_ICON, avatar, fmtLong, fmtShort, fmtDT, monthTitle, WEEKDAYS, wdShort, addDays, ago, tag, toast, copyText, modal } from './ui.js';

const LOGO = window.TARG_LOGO || '/img/logo-targ.png';
const root = document.getElementById('root');
const S = { me: null, clients: [], users: [], members: [], posts: [], today: todayIn(), route: 'inicio', clientId: null, tab: 'geral', cardFilter: 'todos', q: '', showDone: false,
  month: null, filter: null, showDue: true, dismissed: new Set(), showAllAlerts: false, menu: false, templates: [], brandFiles: {}, dayUser: null, dayTab: 'hoje', calSel: new Set(), calView: 'mes' };
const STATUS_COLOR = { ideia: '#b9aec6', briefing: '#9b84b8', design: '#7a55a3', aprovacao: '#cd8737', agendado: '#2a63c4', publicado: '#22835a' };
const FORMAT_LABEL = Object.fromEntries(FORMATS.map((f) => [f.id, f.label]));
const client = (id) => S.clients.find((c) => c.id === id);
// Grupos: unidades apontam para o grupo por parent_id (um nível só)
const subsOf = (id) => S.clients.filter((c) => c.parent_id === id);
const groupIds = (c) => [c.id, ...subsOf(c.id).map((k) => k.id)];
const isSub = (c) => !!(c.parent_id && client(c.parent_id));
// Lista em ordem: cada grupo seguido das suas unidades
const clientTree = () => S.clients.filter((c) => !isSub(c)).flatMap((c) => [{ c, sub: false }, ...subsOf(c.id).map((k) => ({ c: k, sub: true }))]);
const user = (id) => S.users.find((u) => u.id === id);
const isAdmin = () => S.me?.role === 'admin';
// Login de cliente: vê só as próprias contas, cria e edita ideias no Brainstorm e aprova o que está Em aprovação
const isClient = () => S.me?.kind === 'cliente';
const CLIENT_TAB_IDS = ['geral', 'kanban', 'calendario', 'cronograma', 'lista', 'marca'];
// Equipe da agência (sem os logins de cliente), etiquetas e checklist do card
const teamUsers = () => S.users.filter((u) => u.active && u.kind !== 'cliente');
const labelsOf = (p) => (Array.isArray(p.labels) ? p.labels : []);
const checklistOf = (p) => (Array.isArray(p.checklist) ? p.checklist : []);
const labelChip = (l, x = false) => `<span class="lbl" style="--lc:${labelColor(l)}">${esc(l)}${x ? `<button type="button" data-lblx="${esc(l)}" aria-label="Tirar etiqueta ${esc(l)}">×</button>` : ''}</span>`;
/** Avatares da social media e do designer do post; quem está com o card agora ganha destaque. */
function ownersHtml(p) {
  const list = [['social', p.social_id], ['design', p.designer_id]].map(([r, id]) => [r, user(id)]).filter(([, u]) => u);
  if (!list.length) return avatar(p.assignee_name, p.assignee_color, true);
  return `<span class="owners">${list.map(([r, u]) => { const now = u.id === p.assignee_id && STAGE_OWNER[p.status] === r; return `<span class="ow${now ? ' now' : ''}" title="${esc(AREA_LABEL[r])}: ${esc(u.name)}${now ? ' · está com o card agora' : ''}">${avatar(u.name, u.color, true)}</span>`; }).join('')}</span>`;
}
const userOptions = (sel, area) => teamUsers().sort((a, b) => (b.area === area) - (a.area === area) || a.name.localeCompare(b.name))
  .map((u) => `<option value="${u.id}" ${u.id === sel ? 'selected' : ''}>${esc(u.name)}${u.area ? ` · ${esc(AREA_LABEL[u.area])}` : ''}</option>`).join('');

// ---------- Inicialização e rotas ----------
function parseRoute() {
  const path = location.pathname.match(/^\/aprovar\/([\w-]+)/);
  if (path) return { name: 'aprovar', arg: path[1] };
  const h = location.hash.replace(/^#/, '') || 'inicio';
  if (h.startsWith('aprovar-')) return { name: 'aprovar', arg: h.slice(8) };
  if (h.startsWith('cliente-')) {
    const m = h.slice(8).match(/^(.*?)(?:-(geral|cronograma|editorial|marca|kanban|calendario|lista))?$/);
    return { name: 'cliente', arg: m[1], tab: m[2] };
  }
  return { name: h };
}

async function boot() {
  const r = parseRoute();
  if (r.name === 'aprovar') return renderApproval(r.arg);
  try {
    const b = await api('GET', '/api/bootstrap');
    Object.assign(S, { me: b.user, clients: b.clients, users: b.users, members: b.members || [], templates: b.templates || [], today: b.today || S.today });
    await loadPosts();
    route();
  } catch (e) {
    if (e.status === 401) renderLogin(); else root.innerHTML = `<div class="auth"><div class="box"><p class="err">${esc(e.message)}</p></div></div>`;
  }
}
async function loadPosts() {
  S.posts = (await api('GET', '/api/posts')).posts;
}

function route() {
  const r = parseRoute();
  if (r.name === 'aprovar') return renderApproval(r.arg);
  if (!S.me) return renderLogin();
  S.route = r.name; S.menu = false;
  // Equipe (sem ser admin) começa o dia na própria fila
  if (!location.hash && !isClient() && !isAdmin()) S.route = 'meudia';
  if (isClient() && !['inicio', 'cliente', 'calendario', 'aprovacoes'].includes(r.name)) S.route = 'inicio';
  if (r.name === 'cliente') { if (S.clientId !== r.arg) { S.filter = null; S.tab = 'geral'; } S.clientId = r.arg; if (r.tab) S.tab = r.tab; if (isClient() && !CLIENT_TAB_IDS.includes(S.tab)) S.tab = 'geral'; }
  render();
}
window.addEventListener('hashchange', route);
const go = (h) => { if (location.hash === '#' + h) route(); else location.hash = h; };

// ---------- Login ----------
function renderLogin() {
  root.innerHTML = `<div class="auth"><form class="box" id="login">
    <img src="${LOGO}" alt="TARG Studio de Ideias">
    <h1>Entrar no sistema</h1><p>Gestão de conteúdo dos clientes TARG</p>
    <label class="f">E-mail<input class="input" id="email" type="email" autocomplete="username" required value="${DEMO ? 'rafael@targ.studio' : ''}"></label>
    <label class="f">Senha<input class="input" id="password" type="password" autocomplete="current-password" required value="${DEMO ? 'demonstracao' : ''}"></label>
    <p class="err" hidden></p>
    <button class="btn primary">Entrar</button>
    ${DEMO ? '<p class="demo-note">Prévia com dados de exemplo. Clique em Entrar. Para ver como cliente, use o e-mail cliente@aromadaserra.com.</p>' : ''}
  </form></div>`;
  root.querySelector('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try { await api('POST', '/api/auth/login', { email: f.email.value, password: f.password.value }); await boot(); }
    catch (err) { const p = f.querySelector('.err'); p.textContent = err.message; p.hidden = false; }
  });
}

// ---------- Shell ----------
function alertsFor(posts) { return actionableAlerts(posts, S.today).filter((x) => !S.dismissed.has(x.post.id)); }
function shell(title, subtitle, content, right = '') {
  const open = S.posts.filter((p) => p.status !== 'publicado');
  const urgent = actionableAlerts(open, S.today).filter((x) => x.alert.tone === 'danger').length;
  const waiting = open.filter((p) => p.status === 'aprovacao').length;
  const navItem = (h, ic, label, count, soft) => `<a href="#${h}" class="${on(h) ? 'on' : ''}">${icon(ic)}<span class="t">${label}</span>${count ? `<span class="count${soft ? ' soft' : ''}">${count}</span>` : ''}</a>`;
  const lateClients = topClients().filter((c) => clientStats(c).health === 'atrasado').length;
  const toPost = S.posts.filter((p) => p.status === 'agendado' && p.publish_at && p.publish_at.slice(0, 10) <= S.today).length;
  const on = (h) => S.route === h || (h === 'clientes' && S.route === 'cliente');
  root.innerHTML = `<div class="app${S.menu ? ' menu' : ''}">
    <aside class="side" aria-label="Menu">
      <div class="brand"><img src="${LOGO}" alt="TARG"><div><b>TARG Studio</b><small>Gestão de conteúdo</small></div></div>
      <nav class="nav">${isClient() ? `
        <h6>Minhas contas</h6>
        ${navItem('inicio', 'chart', topClients().length === 1 ? 'Meu ambiente' : 'Visão geral')}
        ${navItem('aprovacoes', 'checkc', 'Para aprovar', waiting)}
        ${navItem('calendario', 'cal', 'Calendário')}` : `
        <h6>Painel</h6>
        ${navItem('meudia', 'sun', 'Meu dia', myDayCount())}
        ${navItem('inicio', 'chart', 'Visão geral')}
        ${navItem('clientes', 'brief', 'Clientes e grupos', lateClients)}
        <h6>Planejamento</h6>
        ${navItem('prazos', 'clock', 'Prazos', urgent)}
        ${navItem('calendario', 'cal', 'Calendário')}
        ${navItem('aprovacoes', 'checkc', 'Aprovações', waiting, true)}
        ${navItem('lembretes', 'bell', 'Lembretes', toPost)}
        ${navItem('carga', 'load', 'Carga da equipe')}
        ${isAdmin() ? `<h6>Administração</h6>${navItem('equipe', 'users', 'Equipe e acessos')}` : ''}`}
      </nav>
      <div class="side-foot">${avatar(S.me.name, S.me.color)}<div><b>${esc(S.me.name)}</b><br><small>${isClient() ? 'Cliente' : isAdmin() ? 'Administrador' : 'Equipe'}</small></div>
        <button class="icon-btn" data-act="logout" title="Sair" aria-label="Sair">${icon('out')}</button></div>
    </aside>
    <div class="main">
      <div class="mobilebar"><button class="icon-btn" data-act="menu" aria-label="Abrir menu">${icon('menu')}</button><img src="${LOGO}" alt="TARG"><span class="sp"></span>${urgent && !isClient() ? `<span class="count">${urgent}</span>` : ''}</div>
      <header class="top"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${right}</header>
      <main class="content">${content}</main>
    </div></div>`;
}
/** Seção da tela com título e separador, para não misturar os temas. */
const band = (ic, title, body, { sub = '', acts = '' } = {}) => `<section class="band"><div class="band-head"><div><h2>${icon(ic)}${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div><div class="band-body">${body}</div></section>`;
const datePill = () => `<div class="datepill">${icon('cal')}${fmtLong(S.today)}</div>`;

function render() {
  const views = { meudia: viewMyDay, carga: viewLoad, inicio: viewHome, calendario: viewCalendarAll, aprovacoes: viewApprovals, cliente: viewClient, equipe: viewTeam, clientes: viewClients, prazos: viewDeadlines, lembretes: viewReminders };
  (views[S.route] || viewHome)();
}

// ---------- Faixa de avisos acionáveis ----------
const ACTION_BTN = {
  cobrar: (p) => `<button class="btn primary sm" data-act="cobrar" data-id="${p.id}">${icon('wa')}Cobrar aprovação</button>`,
  abrir: (p) => `<button class="btn purple sm" data-act="open" data-id="${p.id}">${icon('eye')}Abrir post</button>`,
  reagendar: (p) => `<button class="btn soft sm" data-act="reagendar" data-id="${p.id}">${icon('repeat')}Reagendar</button>`,
  publicado: (p) => `<button class="btn primary sm" data-act="status" data-s="publicado" data-id="${p.id}">${icon('check')}Marcar postado</button>`,
  agendar: (p) => `<button class="btn primary sm" data-act="status" data-s="agendado" data-id="${p.id}">${icon('cal')}Marcar agendado</button>`,
};
const actionButtons = (post, alert) => alert.actions.map((a) => ACTION_BTN[a](post)).join('');

function noticeStrip(posts, { limit = 6, title } = {}) {
  const list = alertsFor(posts);
  if (!list.length) return `<div class="empty-ok">${icon('checkc')}Nenhum prazo pedindo atenção agora.</div>`;
  const shown = S.showAllAlerts ? list : list.slice(0, limit);
  return `<section class="notice" aria-label="Avisos de prazo">
    <h2>${icon('alert')}${title || `${list.length} ${list.length === 1 ? 'aviso de prazo precisa' : 'avisos de prazo precisam'} de atenção`}</h2>
    <ul>${shown.map(({ post: p, alert: a }) => `<li>
      <div class="what"><div><b>${esc(p.client_name)}</b> · ${esc(p.title)}</div>
        <div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${tag(a)}<span class="sub">${esc(STATUS_LABEL[p.status])} · publica ${esc(fmtDT(p.publish_at))}${p.assignee_name ? ' · ' + esc(p.assignee_name) : ''}</span></div></div>
      <div class="acts">${actionButtons(p, a)}<button class="btn ghost sm" data-act="dismiss" data-id="${p.id}">${icon('x')}Dispensar</button></div></li>`).join('')}</ul>
    ${list.length > limit ? `<button class="btn ghost sm more" data-act="allalerts">${S.showAllAlerts ? 'Mostrar menos' : `Ver todos os ${list.length} avisos`}</button>` : ''}
  </section>`;
}

// ---------- Prazos, saúde dos clientes e lembretes ----------
const topClients = () => S.clients.filter((c) => !isSub(c));
const relDay = (d) => {
  const n = dayDiff(S.today, d);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  if (n === -1) return 'Ontem';
  return n < 0 ? `há ${-n} dias` : n < 7 ? `${wdShort(d)}, ${fmtShort(d)}` : fmtShort(d);
};
/** Cada post em aberto gera até dois prazos: o da etapa atual e o da publicação. */
function deadlineItems(posts) {
  const out = [];
  for (const p of posts) {
    if (p.status === 'publicado') continue;
    if (p.due_at && p.status !== 'agendado') out.push({ date: p.due_at, kind: 'etapa', post: p });
    if (p.publish_at) out.push({ date: p.publish_at.slice(0, 10), kind: 'pub', post: p });
  }
  for (const it of out) {
    const n = dayDiff(S.today, it.date);
    it.tone = n < 0 ? 'danger' : n === 0 ? 'warn' : it.post.status === 'aprovacao' ? 'wait' : n === 1 ? 'info' : 'muted';
    if (it.kind === 'pub' && it.post.status === 'agendado' && n > 1) it.tone = 'ok';
    it.label = it.kind === 'pub' ? (it.post.status === 'agendado' ? 'Postar (aprovado)' : 'Publicação') : `Prazo: ${STATUS_LABEL[it.post.status]}`;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const TONE_RANK = { danger: 0, warn: 1, wait: 2, info: 3, muted: 4, ok: 5 };
/** Um item por post: o prazo mais urgente dele (para listas sem repetição). */
const onePerPost = (items) => { const m = new Map(); for (const it of items) { const cur = m.get(it.post.id); if (!cur || TONE_RANK[it.tone] < TONE_RANK[cur.tone] || (it.tone === cur.tone && it.date < cur.date)) m.set(it.post.id, it); } return [...m.values()].sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || a.date.localeCompare(b.date)); };
const worst = (items) => items.reduce((w, it) => (TONE_RANK[it.tone] < TONE_RANK[w] ? it.tone : w), 'ok');
const matrixPosts = (c, own) => (own ? S.posts.filter((p) => p.client_id === c.id) : postsOf(c));
const postsOf = (c) => { const ids = isSub(c) ? [c.id] : groupIds(c); return S.posts.filter((p) => ids.includes(p.client_id)); };

function clientStats(c) {
  const posts = postsOf(c);
  const open = posts.filter((p) => p.status !== 'publicado');
  const alerts = actionableAlerts(open, S.today);
  const items = deadlineItems(open);
  const late = alerts.filter((x) => x.alert.tone === 'danger').length;
  const today = items.filter((i) => i.date === S.today).length;
  const waiting = open.filter((p) => p.status === 'aprovacao').length;
  const stalled = alerts.some((x) => x.alert.code === 'aprovacao_parada');
  const week = items.filter((i) => { const n = dayDiff(S.today, i.date); return n >= 0 && n < 7; }).length;
  const next = items.find((i) => i.tone !== 'ok') || items[0] || null;
  const health = late ? 'atrasado' : today || stalled ? 'atencao' : open.length ? 'ok' : 'vazio';
  const stages = { producao: open.filter((p) => ['ideia', 'briefing', 'design'].includes(p.status)).length, cliente: waiting, agendado: open.filter((p) => p.status === 'agendado').length };
  return { posts, open, late, today, waiting, week, next, health, stages };
}
const HEALTH = { atrasado: ['danger', 'Com atraso'], atencao: ['warn', 'Atenção hoje'], ok: ['ok', 'Em dia'], vazio: ['muted', 'Sem pauta'] };
const HEALTH_ORDER = { atrasado: 0, atencao: 1, ok: 2, vazio: 3 };
const logoBox = (c, size = 44) => `<span class="ws-logo" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;border-radius:${Math.round(size / 3.6)}px;background:${esc(c.color)}">${esc((c.name || '?')[0])}</span>`;

function clientCard(c) {
  const st = clientStats(c);
  const [tone, hl] = HEALTH[st.health];
  const subs = isSub(c) ? [] : subsOf(c.id);
  const total = st.stages.producao + st.stages.cliente + st.stages.agendado;
  const seg = (n, color, label) => (n ? `<i style="width:${(n / total) * 100}%;background:${color}" title="${label}: ${n}"></i>` : '');
  const team = [...new Set(S.members.filter((m) => [c.id, ...subs.map((k) => k.id)].includes(m.client_id)).map((m) => m.user_id))].map(user).filter(Boolean);
  const nx = st.next;
  return `<article class="ccard h-${st.health}" data-go="cliente-${esc(c.id)}" tabindex="0" role="link" aria-label="Abrir ${esc(c.name)}">
    <div class="cc-head">${logoBox(c)}<div class="cc-name"><b>${esc(c.name)}</b><small>${subs.length ? `Grupo · ${subs.length} ${subs.length === 1 ? 'unidade' : 'unidades'}` : isSub(c) ? `Parte de ${esc(client(c.parent_id).name)}` : esc(c.instagram || c.linkedin || 'Cliente')}</small></div>
      <span class="tag ${tone}"><span>${hl}</span></span></div>
    <div class="cc-next ${nx ? nx.tone : 'muted'}">${nx ? `<span class="cc-when">${nx.tone === 'danger' ? `Atrasado · ${esc(relDay(nx.date))}` : esc(relDay(nx.date))}</span><span class="cc-what">${esc(nx.label)} · ${esc(nx.post.title)}</span>` : '<span class="cc-when">Nenhum prazo em aberto</span><span class="cc-what">Planeje os próximos posts deste cliente.</span>'}</div>
    <div class="cc-stats"><div class="${st.late ? 'bad' : ''}"><b>${st.late}</b><span>atrasados</span></div><div class="${st.waiting ? 'wt' : ''}"><b>${st.waiting}</b><span>com o cliente</span></div><div><b>${st.week}</b><span>prazos em 7 dias</span></div></div>
    ${total ? `<div class="bar cc-bar">${seg(st.stages.producao, '#7a55a3', 'Produção')}${seg(st.stages.cliente, '#cd8737', 'Com o cliente')}${seg(st.stages.agendado, '#2a63c4', 'Aprovado')}</div>` : '<div class="bar cc-bar"></div>'}
    ${subs.length ? `<div class="cc-subs">${subs.map((k) => { const ks = clientStats(k); return `<a href="#cliente-${esc(k.id)}" class="cc-sub" data-stop>${ks.late ? '<i class="flag"></i>' : `<i class="cdot" style="background:${esc(k.color)}"></i>`}${esc(k.name)}</a>`; }).join('')}</div>` : ''}
    <div class="cc-foot"><span class="cc-team">${team.slice(0, 4).map((u) => avatar(u.name, u.color, true)).join('')}</span><span class="cc-open">Abrir ambiente ${icon('right')}</span></div>
  </article>`;
}

const CARD_FILTERS = [
  ['todos', 'Todos', () => true],
  ['atrasado', 'Com atraso', (st) => st.health === 'atrasado'],
  ['atencao', 'Atenção hoje', (st) => st.health === 'atencao'],
  ['cliente', 'Aguardando cliente', (st) => st.waiting > 0],
  ['ok', 'Em dia', (st) => st.health === 'ok' || st.health === 'vazio'],
];
function clientGrid() {
  const list = topClients().map((c) => ({ c, st: clientStats(c) }));
  const q = S.q.trim().toLowerCase();
  const match = ({ c }) => !q || [c, ...subsOf(c.id)].some((k) => k.name.toLowerCase().includes(q));
  const f = CARD_FILTERS.find((x) => x[0] === S.cardFilter) || CARD_FILTERS[0];
  const shown = list.filter(match).filter(({ st }) => f[2](st))
    .sort((a, b) => HEALTH_ORDER[a.st.health] - HEALTH_ORDER[b.st.health] || (a.st.next?.date || '9').localeCompare(b.st.next?.date || '9') || a.c.name.localeCompare(b.c.name));
  return `<div class="toolbar cg-bar"><div class="filters">${CARD_FILTERS.map(([id, label, fn]) => `<button class="chip${S.cardFilter === id ? ' on' : ''}" data-act="cardfilter" data-f="${id}" aria-pressed="${S.cardFilter === id}">${label} <b>${list.filter(match).filter(({ st }) => fn(st)).length}</b></button>`).join('')}</div>
      <span class="grow"></span><label class="search">${icon('search')}<input class="input" id="cq" type="search" placeholder="Buscar cliente" value="${esc(S.q)}" aria-label="Buscar cliente"></label></div>
    <div class="cgrid" id="cgrid">${shown.map(({ c }) => clientCard(c)).join('') || `<p class="demo-note">Nenhum cliente neste filtro.</p>`}</div>`;
}

/** Matriz cliente × dia: a melhor forma de ver, de uma vez, onde estão os prazos de todos os clientes. */
// rowsSpec: [{ c, own }] (own = só os posts da própria empresa, sem as unidades). Padrão: todos os clientes/grupos.
function deadlineMatrix(days = 14, rowsSpec = null) {
  const cols = Array.from({ length: days }, (_, i) => addDays(S.today, i));
  const end = cols[cols.length - 1];
  const rows = (rowsSpec || topClients().map((c) => ({ c, own: false }))).map(({ c, own }) => {
    const items = deadlineItems(matrixPosts(c, own).filter((p) => p.status !== 'publicado')).filter((i) => i.date <= end && (i.tone !== 'ok' || i.date >= S.today));
    return { c, own, items, late: items.filter((i) => i.date < S.today) };
  }).filter((r) => r.items.length)
    .sort((a, b) => (b.late.length > 0) - (a.late.length > 0) || (a.items[0]?.date || '').localeCompare(b.items[0]?.date || ''));
  if (!rows.length) return `<div class="empty-ok">${icon('checkc')}Nenhum prazo nos próximos ${days} dias.</div>`;
  const cell = (r, list, key) => {
    if (!list.length) return `<td class="mx-c"></td>`;
    const t = worst(list);
    const tip = list.map((i) => `${i.label}: ${i.post.title}`).join('\n');
    return `<td class="mx-c"><button class="mx-pill ${t}" data-act="cell" data-client="${esc(r.c.id)}"${r.own ? ' data-own="1"' : ''} data-d="${key}" title="${esc(tip)}">${list.length}</button></td>`;
  };
  return `<div class="mx-wrap"><table class="mx"><thead><tr><th class="mx-name">Cliente</th><th class="mx-late">Atrasados</th>${cols.map((d) => { const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return `<th class="${d === S.today ? 'is-today' : ''}${wd === 0 || wd === 6 ? ' wkd' : ''}"><span>${d === S.today ? 'Hoje' : wdShort(d)}</span><b>${+d.slice(8)}</b></th>`; }).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><th class="mx-name"><a href="#cliente-${esc(r.c.id)}">${logoBox(r.c, 26)}<span>${esc(r.c.name)}</span></a></th>${cell(r, r.late, 'late')}${cols.map((d) => { const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return cell(r, r.items.filter((i) => i.date === d), d).replace('class="mx-c"', `class="mx-c${d === S.today ? ' is-today' : ''}${wd === 0 || wd === 6 ? ' wkd' : ''}"`); }).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="legend mx-legend"><span><i class="lg danger"></i>Atrasado</span><span><i class="lg warn"></i>Vence hoje</span><span><i class="lg wait"></i>Com o cliente</span><span><i class="lg info"></i>Amanhã</span><span><i class="lg muted"></i>Programado</span><span><i class="lg ok"></i>Aprovado</span><span class="demo-note">O número é a quantidade de prazos no dia. Toque para ver.</span></div>`;
}

function itemRow(it, showClient = true) {
  const p = it.post;
  return `<div class="list-row dl-row" data-act="open" data-id="${p.id}"><span class="dl-when ${it.tone}">${esc(it.tone === 'danger' ? 'Atrasado' : relDay(it.date))}<small>${esc(it.tone === 'danger' ? relDay(it.date) : fmtShort(it.date))}</small></span>
    <div class="t"><b>${esc(p.title)}</b><small>${showClient ? `<i class="cdot" style="background:${esc(p.client_color)}"></i> ${esc(p.client_name)} · ` : ''}${esc(it.label)}${p.assignee_name ? ' · ' + esc(p.assignee_name) : ''}</small></div>${tag(primaryAlert(p, S.today))}</div>`;
}

// Lembretes de postagem: posts aprovados pelo cliente que a social media precisa postar na data combinada
function toPostList(clientId, userId = null) {
  const ids = clientId ? groupIds(client(clientId)) : null;
  return S.posts.filter((p) => p.status === 'agendado' && (!ids || ids.includes(p.client_id)) && (!userId || p.social_id === userId || p.assignee_id === userId))
    .sort((a, b) => (a.publish_at || '9').localeCompare(b.publish_at || '9'));
}
function postRow(p, showClient) {
  const a = primaryAlert(p, S.today);
  const day = p.publish_at ? p.publish_at.slice(0, 10) : null;
  const late = day && day < S.today;
  return `<li class="rem-item"><div class="rem-body" data-act="open" data-id="${p.id}" style="cursor:pointer"><span><b>${esc(p.title)}</b></span>
      <small>${day ? `<span class="rem-date ${a?.tone || 'muted'}">${esc(late ? 'Atrasado · ' + relDay(day) : relDay(day))} · ${esc(p.publish_at.slice(11, 16))}</span>` : '<span class="rem-date muted">Sem data</span>'}${showClient ? `<span><i class="cdot" style="background:${esc(p.client_color)}"></i> ${esc(p.client_name)}</span>` : ''}${p.assignee_name ? `<span>${esc(p.assignee_name)}</span>` : ''}</small></div>
    <span class="rem-acts">${a && a.tone !== 'ok' ? tag(a) : ''}<button class="btn primary sm" data-act="status" data-s="publicado" data-id="${p.id}">${icon('check')}Postado</button></span></li>`;
}
function remindersPanel({ clientId = null, limit = 8, full = false, userId = null } = {}) {
  const list = toPostList(clientId, userId);
  const shown = full ? list : list.slice(0, limit);
  const showClient = !clientId || subsOf(clientId).length > 0;
  return `<section class="card rem"><div class="rem-head"><h3>${icon('bell')}Lembretes de postagem</h3>${!full && list.length > limit ? `<a href="#lembretes" class="btn ghost sm">Ver todos (${list.length})</a>` : ''}</div>
    <p class="demo-note" style="margin:-4px 0 10px">Posts aprovados pelo cliente. Poste na data marcada e clique em Postado.</p>
    <ul class="rem-list">${shown.map((p) => postRow(p, showClient)).join('') || '<li class="demo-note rem-empty">Nenhum post aprovado esperando postagem.</li>'}</ul>
  </section>`;
}

// ---------- Visão geral (painel) ----------
function viewClientHome() {
  const tops = topClients();
  if (tops.length === 1 && !subsOf(tops[0].id).length) return go(`cliente-${tops[0].id}`);
  const waiting = S.posts.filter((p) => p.status === 'aprovacao').length;
  const approved = S.posts.filter((p) => p.status === 'agendado').length;
  const posted = S.posts.filter((p) => p.status === 'publicado' && p.publish_at && dayDiff(p.publish_at.slice(0, 10), S.today) <= 30).length;
  shell(`Olá, ${esc(S.me.name.split(' ')[0])}!`, 'Acompanhe o conteúdo das suas contas', `
    ${band('chart', 'Resumo', `<div class="kpis">
      <button class="kpi wait" data-go="aprovacoes"><span>Aguardando sua aprovação</span><b>${waiting}</b></button>
      <button class="kpi" data-go="calendario"><span>Aprovados para postar</span><b>${approved}</b></button>
      <button class="kpi ok" data-go="calendario"><span>Postados em 30 dias</span><b>${posted}</b></button>
    </div>`)}
    ${band('brief', 'Minhas contas', `<div class="cgrid">${tops.map((c) => clientCard(c)).join('')}</div>`, { sub: 'Clique para abrir o ambiente da conta.', acts: `<button class="btn primary" data-act="new">${icon('plus')}Nova ideia</button>` })}`, datePill());
}

function viewHome() {
  if (isClient()) return viewClientHome();
  const open = S.posts.filter((p) => p.status !== 'publicado');
  const items = deadlineItems(open);
  const late = actionableAlerts(open, S.today).filter((x) => x.alert.tone === 'danger').length;
  const today = items.filter((i) => i.date === S.today && i.tone !== 'ok').length;
  const waiting = open.filter((p) => p.status === 'aprovacao').length;
  const week = items.filter((i) => { const n = dayDiff(S.today, i.date); return n >= 0 && n < 7; }).length;
  const upcoming = onePerPost(items.filter((i) => i.tone !== 'ok' && dayDiff(S.today, i.date) <= 2)).slice(0, 8);
  shell(`Olá, ${esc(S.me.name.split(' ')[0])}!`, 'Prazos, lembretes e situação de todos os clientes', `
    ${band('chart', 'Resumo do dia', `<div class="kpis">
      <button class="kpi alert" data-go="prazos"><span>Atrasados</span><b>${late}</b></button>
      <button class="kpi warn" data-go="prazos"><span>Prazos que vencem hoje</span><b>${today}</b></button>
      <button class="kpi wait" data-go="aprovacoes"><span>Aguardando o cliente</span><b>${waiting}</b></button>
      <button class="kpi" data-go="prazos"><span>Prazos nos próximos 7 dias</span><b>${week}</b></button>
    </div>`)}
    ${band('clock', 'Prazos e lembretes', `<div class="home-grid">
      <section class="card"><div class="sec-head" style="margin-bottom:8px"><div><h3 style="margin:0">Para resolver primeiro</h3></div><a class="btn ghost sm" href="#prazos">Ver todos os prazos ${icon('right')}</a></div>
        ${upcoming.length ? `<div class="list">${upcoming.map((i) => itemRow(i)).join('')}</div>` : `<div class="empty-ok">${icon('checkc')}Nada vencendo nos próximos 2 dias.</div>`}
      </section>
      ${remindersPanel({ limit: 7 })}
    </div>`)}
    ${band('brief', 'Clientes e grupos', clientGrid(), { sub: 'Ordenados pelo que precisa de atenção primeiro. Clique para abrir o ambiente do cliente.', acts: `${isAdmin() ? `<button class="btn line" data-act="client">${icon('plus')}Novo cliente</button>` : ''}<button class="btn primary" data-act="new">${icon('plus')}Novo post</button>` })}`, datePill());
}

function viewClients() {
  shell('Clientes e grupos', `${topClients().length} clientes e grupos · ${S.clients.length - topClients().length} unidades`, clientGrid(),
    isAdmin() ? `<button class="btn primary" data-act="client">${icon('plus')}Novo cliente</button>` : '');
}

function viewDeadlines() {
  const items = deadlineItems(S.posts.filter((p) => p.status !== 'publicado')).filter((i) => i.tone !== 'ok');
  const groups = {};
  for (const it of items) { const k = it.date < S.today ? 'late' : it.date; (groups[k] ||= []).push(it); }
  const keys = Object.keys(groups).sort((a, b) => (a === 'late' ? -1 : b === 'late' ? 1 : a.localeCompare(b)));
  shell('Prazos', 'Todos os prazos de etapa e de publicação, de todos os clientes', `
    <section class="card"><h3>Mapa de prazos · próximas 4 semanas</h3>${deadlineMatrix(28)}</section>
    <section class="card"><h3>Agenda de prazos</h3>${keys.map((k) => `<div class="ag-day"><h4 class="${k === 'late' ? 'bad' : k === S.today ? 'today' : ''}">${k === 'late' ? 'Atrasados' : `${esc(relDay(k))} <small>${esc(fmtLong(k))}</small>`}</h4><div class="list">${groups[k].map((i) => itemRow(i)).join('')}</div></div>`).join('') || '<p class="demo-note">Nenhum prazo em aberto.</p>'}</section>`,
    `<button class="btn primary" data-act="new">${icon('plus')}Novo post</button>`);
}

function viewReminders() {
  const list = toPostList();
  const groups = [['Atrasados', (d) => d && d < S.today], ['Hoje', (d) => d === S.today], ['Amanhã', (d) => d === addDays(S.today, 1)], ['Próximos dias', (d) => d && d > addDays(S.today, 1)], ['Sem data marcada', (d) => !d]];
  const body = groups.map(([label, fn]) => { const g = list.filter((p) => fn(p.publish_at ? p.publish_at.slice(0, 10) : null)); return g.length ? `<div class="ag-day"><h4 class="${label === 'Atrasados' ? 'bad' : label === 'Hoje' ? 'today' : ''}">${label} <small>${g.length}</small></h4><ul class="rem-list">${g.map((p) => postRow(p, true)).join('')}</ul></div>` : ''; }).join('');
  shell('Lembretes de postagem', 'Tudo o que o cliente já aprovou e a social media precisa postar no prazo', `<section class="card rem" style="max-width:900px">${body || `<div class="empty-ok">${icon('checkc')}Nenhum post aprovado esperando postagem.</div>`}</section>`);
}

// ---------- Meu dia: painel pessoal (fila do designer ou da social media) ----------
const STAGE_TASK = { ideia: 'Desenvolver a ideia', briefing: 'Escrever a copy e o briefing', design: 'Criar a arte', aprovacao: 'Acompanhar a aprovação', agendado: 'Postar', publicado: 'Postado' };
const openMine = (uid) => S.posts.filter((p) => p.assignee_id === uid && p.status !== 'publicado');
const myDayCount = () => openMine(S.me.id).filter((p) => { const d = taskDate(p); return d && d <= S.today; }).length;
const nowHour = () => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date());
const isoWeek = (s) => { const d = new Date(s + 'T12:00:00Z'); const wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd + 3); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7); };
function dueChip(p) {
  const d = taskDate(p);
  if (!d) return '<span class="due none">Sem data</span>';
  const n = dayDiff(S.today, d);
  const time = p.status === 'agendado' && p.publish_at ? ` ${p.publish_at.slice(11, 16)}` : '';
  return `<span class="due ${n < 0 ? 'late' : n === 0 ? 'today' : n === 1 ? 'tom' : ''}">${n < 0 ? `Atrasado ${-n}d` : esc(relDay(d))}${time}</span>`;
}
function taskRow(p, { who = true } = {}) {
  const cl = checklistOf(p); const done = cl.filter((x) => x.ok).length;
  const a = primaryAlert(p, S.today);
  return `<div class="task${a?.code === 'aprovacao_parada' ? ' stalled' : ''}" data-act="open" data-id="${p.id}">
    <i class="st" style="--sc:${STATUS_COLOR[p.status]}" title="${esc(STATUS_LABEL[p.status])}"></i>
    <div class="t"><b>${esc(p.title)}</b><small><i class="cdot" style="background:${esc(p.client_color)}"></i> ${esc(p.client_name)} · ${esc(STAGE_TASK[p.status])}${who && p.assignee_name ? ` · ${esc(p.assignee_name.split(' ')[0])}` : ''}</small></div>
    <span class="tk-meta">${labelsOf(p).slice(0, 3).map((l) => `<i class="ldot" style="background:${labelColor(l)}" title="${esc(l)}"></i>`).join('')}
      ${cl.length ? `<span class="ck${done === cl.length ? ' full' : ''}" title="Checklist">${icon('checkc')}${done}/${cl.length}</span>` : ''}${p.comment_count ? `<span>${icon('msg')}${p.comment_count}</span>` : ''}</span>
    ${dueChip(p)}</div>`;
}
const panel = (title, body, { acts = '', cls = '' } = {}) => `<section class="card dpanel ${cls}"><div class="dp-head"><h3>${title}</h3>${acts}</div>${body}</section>`;
const emptyLine = (t) => `<div class="empty-ok">${icon('checkc')}${t}</div>`;

function viewMyDay() {
  if (isClient()) return go('inicio');
  const who = (isAdmin() && S.dayUser && user(S.dayUser)) || S.me;
  const first = esc(who.name.split(' ')[0]);
  const area = who.area;
  const mine = openMine(who.id).sort((a, b) => (taskDate(a) || '9').localeCompare(taskDate(b) || '9'));
  const late = mine.filter((p) => taskDate(p) && taskDate(p) < S.today);
  const today = mine.filter((p) => taskDate(p) === S.today);
  const next = mine.filter((p) => !taskDate(p) || taskDate(p) > S.today);
  const weekAgo = addDays(S.today, -7);
  const delivered = S.posts.filter((p) => area === 'design'
    ? p.designer_id === who.id && ['aprovacao', 'agendado', 'publicado'].includes(p.status) && (p.updated_at || '').slice(0, 10) >= weekAgo
    : p.social_id === who.id && p.status === 'publicado' && p.publish_at && p.publish_at.slice(0, 10) >= weekAgo && p.publish_at.slice(0, 10) <= S.today);
  const withClient = S.posts.filter((p) => p.status === 'aprovacao' && (p.social_id === who.id || (!p.social_id && isAdmin() && who.id === S.me.id)));
  const coming = S.posts.filter((p) => p.designer_id === who.id && ['ideia', 'briefing'].includes(p.status)).sort((a, b) => (a.design_due || '9').localeCompare(b.design_due || '9'));
  const tabs = [['hoje', 'Para hoje', [...late, ...today]], ['proximos', 'Próximos', next], ['entregues', area === 'design' ? 'Entregues (7 dias)' : 'Postados (7 dias)', delivered]];
  const cur = tabs.find((t) => t[0] === S.dayTab) || tabs[0];
  const greet = nowHour() < 12 ? 'Bom dia' : nowHour() < 18 ? 'Boa tarde' : 'Boa noite';
  // Avisos: o que é dos meus cards e trava o meu trabalho (design atrasado avisa a social media)
  const watch = area === 'design' ? ['design_atrasado', 'design_hoje', 'design_amanha'] : ['design_atrasado', 'design_hoje', 'aprovacao_parada', 'publicacao_atrasada', 'postar_hoje', 'atrasado'];
  const involved = S.posts.filter((p) => p.status !== 'publicado' && (p.social_id === who.id || p.designer_id === who.id || p.assignee_id === who.id));
  const notices = involved.map((p) => ({ p, a: postAlerts(p, S.today).find((x) => watch.includes(x.code)) })).filter((x) => x.a)
    .sort((x, y) => x.a.priority - y.a.priority).slice(0, 8);
  const noticeRow = ({ p, a }) => { const other = a.code.startsWith('design') && p.designer_id !== who.id ? user(p.designer_id) : null;
    return `<div class="nt" data-act="open" data-id="${p.id}">${tag(a)}<div class="t"><b>${esc(p.title)}</b><small>${esc(p.client_name)}${other ? ` · com ${esc(other.name.split(' ')[0])}` : ''}</small></div>${a.code === 'aprovacao_parada' ? `<button class="btn soft sm" data-act="cobrar" data-id="${p.id}">${icon('wa')}Cobrar</button>` : ''}</div>`; };
  // Semana: quantos cards meus vencem em cada um dos próximos 7 dias
  const days = Array.from({ length: 7 }, (_, i) => addDays(S.today, i));
  const perDay = days.map((d) => mine.filter((p) => taskDate(p) === d).length);
  perDay[0] += late.length;
  const max = Math.max(3, ...perDay);
  const week = `<div class="wk">${days.map((d, i) => `<div class="wk-d${i === 0 ? ' now' : ''}" title="${esc(fmtLong(d))}: ${perDay[i]} ${perDay[i] === 1 ? 'card' : 'cards'}${i === 0 && late.length ? ` (${late.length} atrasados)` : ''}"><b>${perDay[i] || ''}</b><i style="height:${(perDay[i] / max) * 100}%"></i><span>${i === 0 ? 'Hoje' : wdShort(d)}</span></div>`).join('')}</div>`;
  const myClients = [...new Set(involved.map((p) => p.client_id))].map(client).filter(Boolean)
    .map((c) => ({ c, n: involved.filter((p) => p.client_id === c.id).length, st: clientStats(c) })).sort((a, b) => HEALTH_ORDER[a.st.health] - HEALTH_ORDER[b.st.health] || b.n - a.n);
  const pick = isAdmin() ? `<label class="who-pick">Ver o dia de<select class="input" data-dayuser>${teamUsers().map((u) => `<option value="${u.id}" ${u.id === who.id ? 'selected' : ''}>${u.id === S.me.id ? 'Mim' : esc(u.name)}${u.area ? ` · ${esc(AREA_LABEL[u.area])}` : ''}</option>`).join('')}</select></label>` : '';
  const main = area === 'design'
    ? panel(`${icon('img')}Chegando para você`, coming.length ? `<div class="tasks">${coming.map((p) => taskRow({ ...p }, { who: false }).replace(dueChip(p), p.design_due ? `<span class="due">Design ${esc(relDay(p.design_due))}</span>` : '<span class="due none">Sem prazo</span>')).join('')}</div>` : emptyLine('Nada em Brainstorm ou Copy para você ainda.'))
    : panel(`${icon('checkc')}Com o cliente`, withClient.length ? `<div class="tasks">${withClient.sort((a, b) => (a.approval_requested_at || '').localeCompare(b.approval_requested_at || '')).map((p) => taskRow(p, { who: false })).join('')}</div>` : emptyLine('Nenhum post esperando o cliente.'),
      { acts: withClient.length ? '<a class="btn ghost sm" href="#aprovacoes">Ver aprovações</a>' : '' });
  shell(isMe(who) ? 'Meu dia' : `Dia de ${first}`, '', `<div class="day-hero">
      <p>${esc(fmtLong(S.today))} · semana ${isoWeek(S.today)}</p>
      <h2>${isMe(who) ? `${greet}, ${first}!` : `Fila de ${esc(who.name)}`}</h2>
      ${area ? `<span class="area-tag">${esc(AREA_LABEL[area])}</span>` : ''}
      <div class="day-sum">
        <button data-act="daytab" data-t="hoje"><b>${today.length}</b>para hoje</button>
        <button data-act="daytab" data-t="hoje" class="${late.length ? 'bad' : ''}"><b>${late.length}</b>${late.length === 1 ? 'atrasado' : 'atrasados'}</button>
        <button data-act="daytab" data-t="entregues"><b>${delivered.length}</b>${area === 'design' ? 'entregues' : 'postados'} na semana</button>
        ${area === 'design' ? `<span><b>${coming.length}</b>chegando</span>` : `<a href="#aprovacoes"><b>${withClient.length}</b>com o cliente</a>`}
      </div></div>
    <div class="day-grid">
      ${panel(`${icon(area === 'design' ? 'img' : 'list')}${area === 'design' ? 'Minha fila de design' : 'Minhas tarefas'}`,
        `<div class="tabs sm" role="tablist">${tabs.map(([id, l, list]) => `<button role="tab" class="${cur[0] === id ? 'on' : ''}" data-act="daytab" data-t="${id}" aria-selected="${cur[0] === id}">${l} <b>${list.length}</b></button>`).join('')}</div>
        ${cur[2].length ? `<div class="tasks">${cur[2].map((p) => taskRow(p, { who: false })).join('')}</div>` : emptyLine(cur[0] === 'hoje' ? 'Nada vencendo hoje. Bom momento para adiantar os próximos.' : cur[0] === 'proximos' ? 'Nenhum card futuro com você.' : 'Nada entregue nos últimos 7 dias ainda.')}`,
        { acts: `<button class="btn primary sm" data-act="new">${icon('plus')}Novo post</button>`, cls: 'wide' })}
      ${panel(`${icon('alert')}Avisos para ${isMe(who) ? 'você' : first}`, notices.length ? `<div class="nts">${notices.map(noticeRow).join('')}</div>` : emptyLine('Nenhum atraso nos seus cards.'))}
      ${main}
      ${area === 'design' ? '' : remindersPanel({ limit: 5, userId: who.id })}
      ${panel(`${icon('cal')}Minha semana`, `${week}<p class="demo-note" style="margin:8px 0 0">Cards seus que vencem em cada dia. Hoje inclui os atrasados.</p>`)}
      ${panel(`${icon('brief')}Meus clientes`, myClients.length ? `<div class="mycl">${myClients.map(({ c, n, st }) => `<a href="#cliente-${esc(c.id)}-kanban" class="mc">${logoBox(c, 34)}<span class="t"><b>${esc(c.name)}</b><small>${n} ${n === 1 ? 'card' : 'cards'} com ${isMe(who) ? 'você' : first}</small></span><span class="tag ${HEALTH[st.health][0]}"><span>${HEALTH[st.health][1]}</span></span></a>`).join('')}</div>` : emptyLine('Nenhum cliente com cards seus.'))}
    </div>`, pick);
}
const isMe = (u) => u.id === S.me.id;

// ---------- Carga da equipe ----------
function viewLoad() {
  if (isClient()) return go('inicio');
  const open = S.posts.filter((p) => p.status !== 'publicado');
  const days = Array.from({ length: 14 }, (_, i) => addDays(S.today, i));
  const stages = STATUSES.filter((s) => s.id !== 'publicado');
  const rows = teamUsers().map((u) => ({ u, list: open.filter((p) => p.assignee_id === u.id) }));
  const none = open.filter((p) => !p.assignee_id || !user(p.assignee_id));
  const avg = rows.length ? rows.reduce((n, r) => n + r.list.length, 0) / rows.length : 0;
  const max = Math.max(1, ...rows.map((r) => r.list.length));
  const heat = (n) => (n ? `color-mix(in srgb, var(--purple-strong) ${Math.min(90, 18 + n * 22)}%, var(--surface))` : 'transparent');
  const row = ({ u, list }) => {
    const late = list.filter((p) => taskDate(p) && taskDate(p) < S.today).length;
    const week = list.filter((p) => { const d = taskDate(p); return d && d >= S.today && d < addDays(S.today, 7); }).length;
    const level = list.length >= Math.max(4, avg * 1.5) ? ['danger', 'Muita carga'] : list.length === 0 ? ['ok', 'Livre'] : null;
    return `<tr class="click" data-act="dayof" data-id="${u.id}" title="Ver a fila de ${esc(u.name)}">
      <th class="ld-name"><span>${avatar(u.name, u.color, true)}<span><b>${esc(u.name)}</b><small>${esc(u.area ? AREA_LABEL[u.area] : u.job_title || 'Equipe')}</small></span></span></th>
      <td class="ld-bar"><div class="ld-bi"><div class="sbar" style="width:${(list.length / max) * 100}%">${stages.map((s) => { const n = list.filter((p) => p.status === s.id).length; return n ? `<i style="flex:${n};background:${STATUS_COLOR[s.id]}" title="${esc(s.label)}: ${n}"></i>` : ''; }).join('')}</div><b>${list.length}</b>${level ? `<span class="tag ${level[0]}"><span>${level[1]}</span></span>` : ''}</div></td>
      <td class="ld-n ${late ? 'bad' : ''}">${late}</td><td class="ld-n">${week}</td>
      ${days.map((d) => { const n = list.filter((p) => taskDate(p) === d).length; const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return `<td class="hc${wd === 0 || wd === 6 ? ' wkd' : ''}"><span style="background:${heat(n)};color:${n >= 2 ? '#fff' : 'inherit'}" title="${esc(fmtLong(d))}: ${n}">${n || ''}</span></td>`; }).join('')}</tr>`;
  };
  shell('Carga da equipe', 'Quantos cards estão com cada pessoa agora, por etapa, e quando eles vencem', `
    <section class="card"><div class="tbl-wrap ld-wrap"><table class="ld"><thead><tr><th>Pessoa</th><th>Cards com a pessoa</th><th>Atrasados</th><th>Próx. 7 dias</th>${days.map((d) => `<th class="hc${d === S.today ? ' is-today' : ''}"><small>${d === S.today ? 'Hoje' : wdShort(d)}</small>${+d.slice(8)}</th>`).join('')}</tr></thead>
      <tbody>${rows.sort((a, b) => b.list.length - a.list.length).map(row).join('')}</tbody></table></div>
      <div class="legend" style="margin-top:12px">${stages.map((s) => `<span><i style="background:${STATUS_COLOR[s.id]}"></i>${s.label}</span>`).join('')}<span class="demo-note">Os quadradinhos mostram quantos cards de cada pessoa vencem no dia. Clique numa pessoa para ver a fila dela.</span></div></section>
    ${none.length ? `<section class="card"><h3>${icon('alert')}Sem responsável (${none.length})</h3><p class="demo-note" style="margin:-4px 0 8px">Defina a social media e o designer destes cards para eles entrarem na fila de alguém.</p><div class="tasks">${none.map((p) => taskRow(p, { who: false })).join('')}</div></section>` : ''}`,
    datePill());
}

// ---------- Calendário (geral ou do cliente) ----------
function monthOf() { return S.month || S.today.slice(0, 7); }
function calendar(posts, { showClient }) {
  const ym = monthOf();
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const startWd = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Math.ceil((startWd + daysIn) / 7) * 7;
  const start = addDays(first, -startWd);
  const end = addDays(start, cells);
  const visible = posts.filter((p) => p.publish_at && p.publish_at >= start && p.publish_at < end);
  const counts = Object.fromEntries(ALERT_FILTERS.map((f) => [f.id, posts.filter((p) => matchesFilter(p, f.id, S.today) && (f.id !== 'ok' || visible.includes(p))).length]));
  const byDay = {};
  for (const p of visible) (byDay[p.publish_at.slice(0, 10)] ||= []).push({ p, kind: 'pub' });
  if (S.showDue) for (const p of posts) if (p.due_at && p.status !== 'publicado' && p.status !== 'agendado' && p.due_at >= start && p.due_at < end) (byDay[p.due_at] ||= []).push({ p, kind: 'due' });
  for (const k in byDay) byDay[k].sort((a, b) => (a.kind === 'due') - (b.kind === 'due') || (a.p.publish_at || '').localeCompare(b.p.publish_at || ''));

  const ev = ({ p, kind }) => {
    const a = primaryAlert(p, S.today);
    const dim = S.filter && !matchesFilter(p, S.filter, S.today) ? ' dim' : '';
    if (kind === 'due') return `<button class="ev${dim}" style="--cc:${esc(p.client_color)};background:transparent;border-style:dashed" data-act="open" data-id="${p.id}" title="Prazo da etapa ${esc(STATUS_LABEL[p.status])}">
      <span class="es">${icon('clock')}Prazo · ${esc(STATUS_LABEL[p.status])}</span><span class="et">${esc(p.title)}</span></button>`;
    return `<button class="ev ${a && ['danger', 'warn', 'wait'].includes(a.tone) ? a.tone : ''}${dim}" style="--cc:${esc(p.client_color)}" data-act="open" data-id="${p.id}">
      <span class="es">${esc(p.publish_at.slice(11, 16))}${showClient ? ` · ${esc(p.client_name)}` : ''}<span class="plat">${p.platforms.map((x) => icon(PLATFORM_ICON[x])).join('')}</span></span>
      <span class="et">${esc(p.title)}</span>${a ? tag(a) : ''}</button>`;
  };
  const grid = Array.from({ length: cells }, (_, i) => {
    const day = addDays(start, i);
    const items = byDay[day] || [];
    const flag = items.some(({ p }) => primaryAlert(p, S.today)?.tone === 'danger');
    const shown = items.slice(0, 3);
    return `<div class="day${day.slice(0, 7) !== ym ? ' out' : ''}${day === S.today ? ' today' : ''}"><div class="num"><span>${+day.slice(8)}</span>${flag ? '<i class="flag" title="Tem atraso"></i>' : ''}</div>
      ${shown.map(ev).join('')}${items.length > 3 ? `<button class="more-btn" data-act="day" data-d="${day}">+${items.length - 3} mais</button>` : ''}</div>`;
  }).join('');
  const agenda = Object.keys(byDay).filter((k) => k.slice(0, 7) === ym).sort().map((k) => `<div class="ad${k === S.today ? ' today' : ''}"><div class="d"><b>${+k.slice(8)}</b><small>${wdShort(k)}</small></div><div class="evs">${byDay[k].map(ev).join('')}</div></div>`).join('');

  return `<div class="cal-wrap">
    <div class="cal-nav"><button class="icon-btn" data-act="month" data-d="-1" aria-label="Mês anterior">${icon('left')}</button><h3>${monthTitle(y, m - 1)}</h3><button class="icon-btn" data-act="month" data-d="1" aria-label="Próximo mês">${icon('right')}</button>
      <button class="btn line sm" data-act="month" data-d="0">Hoje</button><span style="flex:1"></span>
      <label class="toggles"><label><input type="checkbox" data-act="due" ${S.showDue ? 'checked' : ''}>Mostrar prazos de etapa</label></label></div>
    <div class="cal-nav" style="padding-block:10px"><div class="filters">${ALERT_FILTERS.map((f) => `<button class="chip ${f.tone}${S.filter === f.id ? ' on' : ''}" data-act="filter" data-f="${f.id}" aria-pressed="${S.filter === f.id}">${f.label} <b>${counts[f.id]}</b></button>`).join('')}
      ${S.filter ? `<button class="btn ghost sm" data-act="filter" data-f="">${icon('x')}Limpar filtro</button>` : ''}</div></div>
    <div class="cal">${WEEKDAYS.map((w) => `<div class="dow">${w}</div>`).join('')}${grid}</div>
    <div class="agenda">${agenda || '<p class="demo-note" style="padding:16px">Nenhuma publicação neste mês.</p>'}</div>
  </div>`;
}

// Calendário geral: filtro por cliente (cada grupo leva junto as unidades) e visão "por cliente" em linhas
const calPosts = () => (S.calSel.size ? S.posts.filter((p) => [...S.calSel].some((id) => groupIds(client(id) || { id }).includes(p.client_id))) : S.posts);
function calClientBar() {
  const ym = monthOf();
  const inMonth = (c) => postsOf(c).filter((p) => p.publish_at && p.publish_at.slice(0, 7) === ym).length;
  const tops = topClients().map((c) => ({ c, n: inMonth(c) })).sort((a, b) => (b.n > 0) - (a.n > 0) || a.c.name.localeCompare(b.c.name));
  return `<div class="cal-clients"><div class="tabs sm-pill" role="tablist"><button role="tab" class="${S.calView === 'mes' ? 'on' : ''}" data-act="calview" data-v="mes">${icon('cal')}Mês</button><button role="tab" class="${S.calView === 'clientes' ? 'on' : ''}" data-act="calview" data-v="clientes">${icon('list')}Por cliente</button></div>
    <div class="cc-chips"><button class="chip${S.calSel.size ? '' : ' on'}" data-act="calcli" data-id="">Todos os clientes</button>${tops.map(({ c, n }) => `<button class="chip cli${S.calSel.has(c.id) ? ' on' : ''}${n ? '' : ' none'}" data-act="calcli" data-id="${esc(c.id)}" aria-pressed="${S.calSel.has(c.id)}" style="--cc:${esc(c.color)}"><i class="cdot" style="background:${esc(c.color)}"></i>${esc(c.name)} <b>${n}</b></button>`).join('')}</div></div>`;
}
/** Linhas por cliente × dias do mês: mostra num relance quem posta em cada dia. */
function clientRows(posts) {
  const ym = monthOf();
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const list = posts.filter((p) => p.publish_at && p.publish_at.slice(0, 7) === ym);
  const rows = clientTree().map(({ c, sub }) => ({ c, sub, ps: list.filter((p) => p.client_id === c.id) })).filter((r) => r.ps.length || (S.calSel.size && [...S.calSel].some((id) => groupIds(client(id)).includes(r.c.id))));
  const mark = (p) => { const a = primaryAlert(p, S.today); const tone = a && ['danger', 'warn', 'wait'].includes(a.tone) ? a.tone : p.status === 'publicado' ? 'done' : p.status === 'agendado' ? 'ok' : 'prod';
    return `<button class="cr-post ${tone}" data-act="preview" data-id="${p.id}" title="${esc(p.publish_at.slice(11, 16))} · ${esc(p.title)} · ${esc(STATUS_LABEL[p.status])}${a ? ' · ' + esc(a.label) : ''}">${thumb(p, FORMAT_LABEL[p.format][0])}</button>`; };
  const busy = days.map((d) => list.filter((p) => p.publish_at.startsWith(d)).length);
  return `<div class="cal-wrap"><div class="cal-nav"><button class="icon-btn" data-act="month" data-d="-1" aria-label="Mês anterior">${icon('left')}</button><h3>${monthTitle(y, m - 1)}</h3><button class="icon-btn" data-act="month" data-d="1" aria-label="Próximo mês">${icon('right')}</button><button class="btn line sm" data-act="month" data-d="0">Hoje</button><span style="flex:1"></span><span class="demo-note">${list.length} ${list.length === 1 ? 'post' : 'posts'} no mês · toque num post para ver a prévia</span></div>
    ${rows.length ? `<div class="cr-scroll"><table class="cr"><thead><tr><th class="cr-name">Cliente</th>${days.map((d, i) => { const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return `<th class="${d === S.today ? 'is-today' : ''}${wd === 0 || wd === 6 ? ' wkd' : ''}"><small>${wdShort(d)}</small><b>${i + 1}</b></th>`; }).join('')}</tr></thead>
      <tbody>${rows.map(({ c, sub, ps }) => `<tr><th class="cr-name${sub ? ' sub' : ''}"><a href="#cliente-${esc(c.id)}-calendario">${sub ? '<span class="cr-sub">↳</span>' : ''}<i class="cdot" style="background:${esc(c.color)}"></i><span>${esc(c.name)}</span><small>${ps.length}</small></a></th>${days.map((d) => { const wd = new Date(d + 'T12:00:00Z').getUTCDay(); const dp = ps.filter((p) => p.publish_at.startsWith(d)).sort((a, b) => a.publish_at.localeCompare(b.publish_at)); return `<td class="${d === S.today ? 'is-today' : ''}${wd === 0 || wd === 6 ? ' wkd' : ''}">${dp.map(mark).join('')}</td>`; }).join('')}</tr>`).join('')}
      <tr class="cr-total"><th class="cr-name">Posts no dia</th>${busy.map((b, i) => `<td class="${days[i] === S.today ? 'is-today' : ''}">${b ? `<button class="cr-n${b >= 4 ? ' hi' : ''}" data-act="day" data-d="${days[i]}">${b}</button>` : ''}</td>`).join('')}</tr></tbody></table></div>
      <div class="legend" style="padding:0 16px 14px"><span><i class="lg danger"></i>Atrasado</span><span><i class="lg warn"></i>Hoje</span><span><i class="lg wait"></i>Com o cliente</span><span><i style="background:var(--purple-strong)"></i>Em produção</span><span><i style="background:var(--ok)"></i>Aprovado</span><span><i style="background:var(--neutral)"></i>Postado</span></div>` : '<p class="demo-note" style="padding:16px">Nenhuma publicação neste mês para os clientes escolhidos.</p>'}</div>`;
}
function viewCalendarAll() {
  const posts = calPosts();
  const open = posts.filter((p) => p.status !== 'publicado');
  const multi = topClients().length > 1 || S.clients.length > 1;
  const bar = multi ? calClientBar() : '';
  const view = S.calView === 'clientes' && multi ? clientRows(posts) : calendar(posts, { showClient: multi });
  const body = `${bar}${view}`;
  if (isClient()) return shell('Calendário de postagens', 'Datas de publicação das suas contas', body, `<button class="btn primary" data-act="new">${icon('plus')}Nova ideia</button>`);
  const one = S.calSel.size === 1 ? client([...S.calSel][0]) : null;
  shell('Calendário de postagens', one ? `Só ${esc(one.name)}${subsOf(one.id).length ? ' e unidades' : ''}` : S.calSel.size ? `${S.calSel.size} clientes escolhidos` : 'Todos os clientes, com etiquetas de prazo',
    `${bar}${S.calView === 'mes' ? noticeStrip(open, { limit: 2 }) : ''}${view}`,
    `<button class="btn primary" data-act="new" ${one ? `data-client="${esc(one.id)}"` : ''}>${icon('plus')}Novo post</button>`);
}

// ---------- Ambiente do cliente ----------
const CLIENT_TABS = [['geral', 'chart', 'Visão geral'], ['cronograma', 'gantt', 'Cronograma'], ['editorial', 'book', 'Editorial'], ['marca', 'palette', 'Marca'], ['calendario', 'cal', 'Calendário'], ['kanban', 'board', 'Kanban'], ['lista', 'list', 'Lista']];
function viewClient() {
  const c = client(S.clientId);
  if (!c) { shell('Cliente não encontrado', '', `<p>Este cliente não existe ou você não tem acesso.</p><a class="btn soft" href="#clientes">Ver clientes</a>`); return; }
  const subs = subsOf(c.id);
  const posts = postsOf(c);
  const parent = isSub(c) && client(c.parent_id);
  let body = '';
  if (S.tab === 'kanban') body = kanban(posts);
  else if (S.tab === 'calendario') body = calendar(posts, { showClient: subs.length > 0 });
  else if (S.tab === 'lista') body = listView(posts);
  else if (S.tab === 'cronograma') body = timeline(posts, subs.length > 0);
  else if (S.tab === 'editorial') body = editorialView(c, posts);
  else if (S.tab === 'marca') body = brandView(c);
  else body = isClient() ? clientOverviewForClient(c, posts, subs) : clientOverview(c, posts, subs);
  const handles = [parent && `<span>${icon('brief')}<a href="#cliente-${esc(parent.id)}">${esc(parent.name)}</a></span>`, subs.length && `<span>${icon('brief')}Grupo · ${subs.length} ${subs.length === 1 ? 'unidade' : 'unidades'}</span>`, c.instagram && `<span>${icon('ig')}${esc(c.instagram)}</span>`, c.linkedin && `<span>${icon('li')}${esc(c.linkedin)}</span>`].filter(Boolean).join('');
  const [tone, hl] = HEALTH[clientStats(c).health];
  if (isClient()) {
    const waiting = posts.filter((p) => p.status === 'aprovacao').length;
    return shell(`<span class="ws-head">${logoBox(c, 52)}<span>${esc(c.name)}<div class="handles">${handles}</div></span></span>`, '', `
    ${topClients().length > 1 || parent ? `<nav class="crumbs"><a href="#inicio">${icon('left')}Minhas contas</a></nav>` : ''}
    ${waiting ? `<div class="attn wait" style="flex-direction:row;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><b>${waiting} ${waiting === 1 ? 'post aguardando' : 'posts aguardando'} sua aprovação</b><a class="btn primary sm" href="#aprovacoes">${icon('checkc')}Revisar agora</a></div>` : ''}
    <div class="toolbar"><div class="tabs" role="tablist">${CLIENT_TABS.filter(([id]) => CLIENT_TAB_IDS.includes(id)).map(([id, ic, l]) => `<button role="tab" class="${S.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}" aria-selected="${S.tab === id}">${icon(ic)}${l}</button>`).join('')}</div></div>
    ${body}`, `<div class="head-acts"><button class="btn primary sm" data-act="new" data-client="${c.id}">${icon('plus')}Nova ideia</button></div>`);
  }
  shell(`<span class="ws-head">${logoBox(c, 52)}<span>${esc(c.name)} <span class="tag ${tone}" style="vertical-align:middle;font-size:13px;letter-spacing:0"><span>${hl}</span></span><div class="handles">${handles}</div></span></span>`, '', `
    <nav class="crumbs"><a href="#clientes">${icon('left')}Clientes</a>${parent ? ` / <a href="#cliente-${esc(parent.id)}">${esc(parent.name)}</a>` : ''}</nav>
    <div class="toolbar"><div class="tabs" role="tablist">${CLIENT_TABS.map(([id, ic, l]) => `<button role="tab" class="${S.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}" aria-selected="${S.tab === id}">${icon(ic)}${l}</button>`).join('')}</div>
</div>
    ${body}`, `<div class="head-acts">
      <a class="btn line sm" href="#aprovar-${esc(c.approval_token)}" title="Ver a página que o cliente recebe">${icon('eye')}Ver como cliente</a>
      <button class="btn soft sm" data-act="copylink" data-client="${c.id}">${icon('link')}Link de aprovação</button>
      ${isAdmin() ? `<button class="btn line sm" data-act="client" data-id="${c.id}">Editar</button>` : ''}
      ${isAdmin() && !parent ? `<button class="btn line sm" data-act="client" data-parent="${c.id}">${icon('plus')}Adicionar unidade</button>` : ''}
      <button class="btn primary sm" data-act="new" data-client="${c.id}">${icon('plus')}Novo post</button></div>`);
}

const matrixRows = (c, subs) => (subs.length ? [{ c, own: true }, ...subs.map((k) => ({ c: k, own: false }))] : [{ c, own: false }]);
/** Visão geral do ambiente para o login de cliente: números e o mapa de prazos só desta conta. */
function clientOverviewForClient(c, posts, subs) {
  const waiting = posts.filter((p) => p.status === 'aprovacao').length;
  const approved = posts.filter((p) => p.status === 'agendado').length;
  const posted = posts.filter((p) => p.status === 'publicado' && p.publish_at && dayDiff(p.publish_at.slice(0, 10), S.today) <= 30).length;
  const ideas = posts.filter((p) => p.status === 'ideia').length;
  return `${band('chart', 'Resumo', `<div class="kpis">
      <button class="kpi wait" data-go="aprovacoes"><span>Aguardando sua aprovação</span><b>${waiting}</b></button>
      <button class="kpi" data-act="tab" data-tab="kanban"><span>Ideias no Brainstorm</span><b>${ideas}</b></button>
      <button class="kpi" data-act="tab" data-tab="calendario"><span>Aprovados para postar</span><b>${approved}</b></button>
      <button class="kpi ok" data-act="tab" data-tab="calendario"><span>Postados em 30 dias</span><b>${posted}</b></button></div>`)}
    ${band('clock', 'Prazos · próximos 14 dias', `<section class="card">${deadlineMatrix(14, matrixRows(c, subs))}</section>`)}`;
}
function clientOverview(c, posts, subs) {
  const st = clientStats(c);
  const allItems = onePerPost(deadlineItems(st.open).filter((i) => i.tone !== 'ok' && dayDiff(S.today, i.date) <= 14));
  const items = allItems.slice(0, 8);
  const pub = posts.filter((p) => p.status === 'publicado' && p.publish_at && dayDiff(p.publish_at.slice(0, 10), S.today) <= 30).length;
  const team = [...new Set(S.members.filter((m) => groupIds(c).includes(m.client_id)).map((m) => m.user_id))].map(user).filter((u) => u && u.kind !== 'cliente');
  return `${band('chart', 'Resumo', `<div class="kpis">
      <button class="kpi alert" data-act="tab" data-tab="lista"><span>Atrasados</span><b>${st.late}</b></button>
      <button class="kpi wait" data-act="tab" data-tab="kanban"><span>Com o cliente</span><b>${st.waiting}</b></button>
      <button class="kpi" data-act="tab" data-tab="cronograma"><span>Prazos em 7 dias</span><b>${st.week}</b></button>
      <button class="kpi ok" data-act="tab" data-tab="calendario"><span>Publicados em 30 dias</span><b>${pub}</b></button></div>`)}
    ${band('clock', 'Prazos e lembretes', `<section class="card"><h3>Mapa · próximos 14 dias</h3>${deadlineMatrix(14, matrixRows(c, subs))}</section>
    <div class="home-grid">
      <section class="card"><div class="sec-head" style="margin-bottom:8px"><h3 style="margin:0">Próximos prazos · 14 dias</h3>${allItems.length > items.length ? `<button class="btn ghost sm" data-act="tab" data-tab="cronograma">Ver os ${allItems.length} no cronograma ${icon('right')}</button>` : ''}</div><div class="list">${items.map((i) => itemRow(i, subs.length > 0)).join('') || `<div class="empty-ok">${icon('checkc')}Nenhum prazo pendente nas próximas 2 semanas.</div>`}</div></section>
      ${remindersPanel({ clientId: c.id, limit: 6 })}
    </div>`)}
    ${subs.length ? band('brief', 'Unidades', `<div class="cgrid">${subs.map((k) => clientCard(k)).join('')}</div>`) : ''}
    ${band('users', 'Cliente e acessos', `${isAdmin() ? clientUsersCard(c) : ''}
    <section class="card"><h3>Sobre o cliente</h3><div class="about">
      <div><small>Equipe</small><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${team.map((u) => `<span class="person">${avatar(u.name, u.color, true)}${esc(u.name)}</span>`).join('') || '<span class="demo-note">Só administradores</span>'}</div></div>
      <div><small>Aprovação pelo WhatsApp</small><p>${esc(c.whatsapp || 'Não cadastrado')}</p></div>
      <div class="wide"><small>Observações</small><p>${esc(c.notes || 'Sem observações. Use a aba Editorial para registrar tom de voz e pilares.')}</p></div></div></section>`)}`;
}

/** Cronograma (Gantt): cada post é uma barra do prazo da etapa até a publicação. */
function timeline(posts, showClient) {
  const start = addDays(S.today, -7);
  const days = 35;
  const end = addDays(start, days - 1);
  const pos = (d) => (Math.max(0, Math.min(days, dayDiff(start, d) + 0.5)) / days) * 100;
  const rows = posts.filter((p) => p.publish_at && (p.status !== 'publicado' || p.publish_at.slice(0, 10) >= start) && (p.publish_at.slice(0, 10) <= end || (p.due_at && p.due_at <= end)))
    .sort((a, b) => a.publish_at.localeCompare(b.publish_at));
  const noDate = posts.filter((p) => !p.publish_at && p.status !== 'publicado');
  const head = Array.from({ length: days }, (_, i) => { const d = addDays(start, i); const wd = new Date(d + 'T12:00:00Z').getUTCDay(); return `<span class="${d === S.today ? 'is-today' : ''}${wd === 0 || wd === 6 ? ' wkd' : ''}${wd === 1 ? ' mon' : ''}" style="left:${(i / days) * 100}%;width:${100 / days}%">${wd === 1 || i === 0 ? `<em>${esc(fmtShort(d))}</em>` : ''}<b>${+d.slice(8)}</b></span>`; }).join('');
  const todayX = pos(S.today);
  return `<section class="card tl-card"><div class="sec-head" style="margin-bottom:10px"><div><h3 style="margin:0">Cronograma de produção</h3><p class="demo-note" style="margin:4px 0 0">Barra: do prazo da etapa atual até a publicação. ◆ prazo da etapa · ● publicação.</p></div>
      <div class="legend">${STATUSES.map((s) => `<span><i style="background:${STATUS_COLOR[s.id]}"></i>${s.label}</span>`).join('')}</div></div>
    <div class="tl-scroll"><div class="tl">
      <div class="tl-row tl-headrow"><div class="tl-label"></div><div class="tl-track tl-days">${head}</div></div>
      ${rows.map((p) => {
        const pub = p.publish_at.slice(0, 10);
        const from = p.due_at && p.due_at < pub && p.status !== 'agendado' ? p.due_at : pub;
        const a = primaryAlert(p, S.today);
        const late = a && a.tone === 'danger';
        return `<div class="tl-row" data-act="preview" data-id="${p.id}" title="Ver prévia do post"><div class="tl-label">${thumb(p, FORMAT_LABEL[p.format][0])}<div class="tl-txt"><b>${esc(p.title)}</b><small>${showClient ? `<i class="cdot" style="background:${esc(p.client_color)}"></i> ${esc(p.client_name)} · ` : ''}${esc(STATUS_LABEL[p.status])}${p.assignee_name ? ' · ' + esc(p.assignee_name.split(' ')[0]) : ''}</small></div></div>
          <div class="tl-track"><i class="tl-today" style="left:${todayX}%"></i>
            <span class="tl-bar${late ? ' late' : ''}" style="left:${pos(from)}%;width:${Math.max(0.01, pos(pub) - pos(from))}%;background:${STATUS_COLOR[p.status]}"></span>
            ${from !== pub ? `<span class="tl-due${p.due_at < S.today ? ' late' : ''}" style="left:${pos(from)}%" title="Prazo da etapa: ${esc(fmtShort(p.due_at))}"></span>` : ''}
            <span class="tl-pub" style="left:${pos(pub)}%;background:${STATUS_COLOR[p.status]}" title="Publicação: ${esc(fmtDT(p.publish_at))}"></span>
            ${a && a.tone !== 'ok' && a.tone !== 'muted' ? `<span class="tl-tag" style="left:min(calc(${pos(pub)}% + 12px), calc(100% - 150px))">${tag(a)}</span>` : ''}</div></div>`;
      }).join('') || '<p class="demo-note" style="padding:12px">Nenhum post com data neste período.</p>'}
    </div></div>
    ${noDate.length ? `<p class="demo-note" style="margin:12px 0 0">${noDate.length} ${noDate.length === 1 ? 'post ainda sem data' : 'posts ainda sem data'}: ${noDate.map((p) => esc(p.title)).join(', ')}.</p>` : ''}</section>`;
}

/** Linha editorial + ritmo e mix do mês. */
function editorialView(c, posts) {
  const ed = (typeof c.editorial === 'string' ? JSON.parse(c.editorial || '{}') : c.editorial) || {};
  const freq = ed.frequencia || {};
  const weekly = PLATFORMS.reduce((n, p) => n + (Number(freq[p.id]) || 0), 0);
  // Ritmo: posts por semana nas últimas 4 e próximas 4 semanas, contra a meta semanal
  const wkStart = addDays(S.today, -((new Date(S.today + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(wkStart, (i - 4) * 7));
  const counts = weeks.map((w) => posts.filter((p) => p.publish_at && p.publish_at.slice(0, 10) >= w && p.publish_at.slice(0, 10) < addDays(w, 7)).length);
  const max = Math.max(1, weekly, ...counts);
  const month = posts.filter((p) => p.publish_at && dayDiff(S.today, p.publish_at.slice(0, 10)) >= -30 && dayDiff(S.today, p.publish_at.slice(0, 10)) <= 30);
  const mix = (arr, label) => { const tot = Math.max(1, arr.reduce((n, x) => n + x[1], 0)); return arr.filter((x) => x[1]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="hbar"><span>${esc(label(k))}</span><div class="bar"><i style="width:${(n / tot) * 100}%;background:var(--purple-strong)"></i></div><b>${n}</b></div>`).join('') || '<p class="demo-note">Sem posts no período.</p>'; };
  const fmts = mix(FORMATS.map((f) => [f.id, month.filter((p) => p.format === f.id).length]), (k) => FORMAT_LABEL[k]);
  const plats = mix(PLATFORMS.map((f) => [f.id, month.filter((p) => p.platforms.includes(f.id)).length]), (k) => PLATFORMS.find((x) => x.id === k).label);
  return `<div class="home-grid">
    <form class="card ed-form" data-edform="${esc(c.id)}"><h3>Linha editorial</h3>
      <label class="f">Pilares de conteúdo <small>separe por vírgula</small><input class="input" name="pilares" value="${esc((ed.pilares || []).join(', '))}" placeholder="Ex.: Dicas, Bastidores, Produto, Prova social"></label>
      ${ed.pilares?.length ? `<div class="pillars">${ed.pilares.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      <label class="f">Tom de voz<textarea class="input" name="tom" placeholder="Como a marca fala">${esc(ed.tom || '')}</textarea></label>
      <label class="f">Público<textarea class="input" name="publico" placeholder="Para quem falamos">${esc(ed.publico || '')}</textarea></label>
      <label class="f">Hashtags fixas<input class="input" name="hashtags" value="${esc(ed.hashtags || '')}" placeholder="#marca #cidade"></label>
      <div><label class="f">Meta de posts por semana</label><div class="freq">${PLATFORMS.map((p) => `<label>${icon(PLATFORM_ICON[p.id])}${p.label}<input class="input" type="number" min="0" max="21" name="f_${p.id}" value="${Number(freq[p.id]) || 0}"></label>`).join('')}</div></div>
      <div><button class="btn primary">Salvar linha editorial</button></div></form>
    <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
      <section class="card"><h3>Ritmo de publicação</h3><p class="demo-note" style="margin:-6px 0 12px">Posts por semana${weekly ? ` · meta de ${weekly} por semana` : ''}. A semana atual está destacada.</p>
        <div class="rhythm">${weekly ? `<i class="goal" style="bottom:${(weekly / max) * 100}%" title="Meta: ${weekly}"><span>meta ${weekly}</span></i>` : ''}${weeks.map((w, i) => `<div class="rb${i === 4 ? ' now' : ''}${weekly && counts[i] < weekly && i <= 4 ? ' low' : ''}"><b>${counts[i]}</b><i style="height:${(counts[i] / max) * 100}%"></i><span>${+w.slice(8)}/${+w.slice(5, 7)}</span></div>`).join('')}</div></section>
      <section class="card"><h3>Mix dos últimos e próximos 30 dias</h3><div class="mixes"><div><small>Formatos</small>${fmts}</div><div><small>Plataformas</small>${plats}</div></div></section>
    </div></div>`;
}

function postCard(p) {
  const alerts = postAlerts(p, S.today).filter((a) => (a.tone !== 'ok' || p.status === 'publicado' || p.status === 'agendado') && !(isClient() && (a.code === 'sem_responsavel' || a.code.startsWith('design_'))));
  const stalled = alerts.some((a) => a.code === 'aprovacao_parada');
  const late = alerts.some((a) => a.code === 'design_atrasado');
  const cl = checklistOf(p);
  const done = cl.filter((x) => x.ok).length;
  const labels = labelsOf(p);
  return `<article class="pcard${stalled ? ' stalled' : ''}${late ? ' dlate' : ''}" data-id="${p.id}" data-pos="${Number(p.position) || 0}" data-act="open" style="--cc:${esc(p.client_color)}">
    ${labels.length ? `<div class="lbls">${labels.map((l) => labelChip(l)).join('')}</div>` : ''}
    <div class="row"><span class="fmt">${esc(FORMAT_LABEL[p.format])}</span><span class="plat">${p.platforms.map((x) => icon(PLATFORM_ICON[x])).join('')}</span></div>
    ${mediaSrc(p) ? `<div class="pcard-art">${thumb(p)}</div>` : ''}
    <div class="title">${esc(p.title)}</div>
    ${S.route === 'cliente' && p.client_id !== S.clientId ? `<div class="row"><small class="sub-name"><i class="cdot" style="background:${esc(p.client_color)}"></i>${esc(p.client_name)}</small></div>` : ''}
    ${alerts.length ? `<div class="row">${alerts.slice(0, 2).map((a) => tag(a)).join('')}</div>` : ''}
    <div class="meta"><span class="when">${icon('cal')}${esc(fmtDT(p.publish_at))}</span><span class="sp"></span>
      ${cl.length && !isClient() ? `<span class="ck${done === cl.length ? ' full' : ''}" title="Checklist de entrega: ${done} de ${cl.length}">${icon('checkc')}${done}/${cl.length}</span>` : ''}
      ${p.comment_count ? `<span>${icon('msg')}${p.comment_count}</span>` : ''}<button type="button" class="icon-btn sm" data-act="preview" data-id="${p.id}" title="Ver prévia" aria-label="Ver prévia">${icon('eye')}</button>${isClient() ? '' : ownersHtml(p)}</div>
  </article>`;
}
// Quem cuida de cada coluna (aparece embaixo do nome da etapa)
const COL_OWNER = { ideia: 'Social media', briefing: 'Social media', design: 'Designer', aprovacao: 'Cliente aprova', agendado: 'Social media posta', publicado: '' };
const byPosition = (a, b) => (Number(a.position) || 0) - (Number(b.position) || 0) || (a.publish_at || '9').localeCompare(b.publish_at || '9');
function kanban(posts) {
  return `<div class="board${isClient() ? '' : ' dnd'}" id="board">${STATUSES.map((s) => {
    const list = posts.filter((p) => p.status === s.id).sort(byPosition);
    return `<section class="col" data-status="${s.id}"><div class="col-head"><i style="background:${STATUS_COLOR[s.id]}"></i><span class="ch-t">${s.label}${isClient() ? (s.id === 'aprovacao' ? '<small>Você aprova</small>' : '') : COL_OWNER[s.id] ? `<small>${COL_OWNER[s.id]}</small>` : ''}</span><span class="n">${list.length}</span></div>
      <div class="col-body">${list.map(postCard).join('')}${s.id === 'ideia' ? `<button class="btn ghost sm col-add" data-act="new" data-client="${S.clientId}">${icon('plus')}Adicionar ${isClient() ? 'ideia' : 'card'}</button>` : ''}${s.id === 'aprovacao' && isClient() && list.length ? `<a class="btn primary sm col-add" href="#aprovacoes">${icon('checkc')}Aprovar</a>` : ''}</div></section>`;
  }).join('')}</div>${isClient() ? '' : '<p class="demo-note kb-tip">Arraste os cards entre as colunas e dentro delas. No celular, segure o card por um instante e arraste. Ao mudar de etapa, o card passa para quem cuida dela.</p>'}`;
}
function listView(posts) {
  const rows = [...posts].sort((a, b) => (a.publish_at || '9').localeCompare(b.publish_at || '9'));
  return `<div class="tbl-wrap"><table><thead><tr><th>Post</th><th>Status</th><th>Prazo da etapa</th><th>Publicação</th><th>Etiqueta</th><th>Responsável</th></tr></thead><tbody>
    ${rows.map((p) => `<tr class="click" data-act="open" data-id="${p.id}"><td><b>${esc(p.title)}</b><br><small class="demo-note">${esc(FORMAT_LABEL[p.format])} · ${p.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(', ')}</small></td>
    <td>${esc(STATUS_LABEL[p.status])}</td><td style="white-space:nowrap">${esc(fmtShort(p.due_at))}</td><td style="white-space:nowrap">${esc(fmtDT(p.publish_at))}</td><td>${tag(primaryAlert(p, S.today))}</td><td>${avatar(p.assignee_name, p.assignee_color, true)} ${esc(p.assignee_name || '')}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- Aprovações ----------
/** Cards de aprovação para o cliente logado: arte, legenda e os botões Aprovar / Pedir ajustes. */
function approvalCard(p, art) {
  return `<article class="pub-card">
    ${art}
    <div><h3>${esc(p.title)}</h3><div style="display:flex;gap:10px;flex-wrap:wrap;color:var(--muted);font-size:14px"><span>${icon('cal')} ${esc(fmtDT(p.publish_at))}</span><span>${esc(FORMAT_LABEL[p.format])}</span><span class="plat">${p.platforms.map((x) => icon(PLATFORM_ICON[x])).join('')}</span>${topClients().length > 1 ? `<span><i class="cdot" style="background:${esc(p.client_color)}"></i> ${esc(p.client_name)}</span>` : ''}</div>
      ${p.caption ? `<div class="cap">${esc(p.caption)}</div>` : ''}
      <div class="acts"><button class="btn primary" data-act="aprovar" data-id="${p.id}">${icon('check')}Aprovar</button><button class="btn line" data-act="ajustes" data-id="${p.id}">Pedir ajustes</button><button class="btn ghost" data-act="preview" data-id="${p.id}">${icon('eye')}Prévia</button><button class="btn ghost" data-act="open" data-id="${p.id}">${icon('msg')}Comentários</button></div>
      <form data-ajform="${p.id}" hidden style="margin-top:10px;display:flex;flex-direction:column;gap:8px"><textarea class="input" name="comment" placeholder="O que você gostaria de mudar?" required></textarea><div class="acts"><button class="btn purple">${icon('send')}Enviar ajustes</button></div></form>
    </div></article>`;
}
function clientArt(p) {
  const color = p.client_color;
  if (!p.asset_id || DEMO) return `<div class="ph" style="background:${esc(color)}">${esc(p.title)}</div>`;
  const url = `/api/assets/${esc(p.asset_id)}`;
  const type = p.asset_type || 'image/';
  if (type.startsWith('video/')) return `<div class="art-full"><video src="${url}" controls playsinline preload="metadata"></video></div>`;
  if (type.startsWith('image/')) return `<a class="art-full" href="${url}" target="_blank" rel="noopener" title="Ver em tamanho real"><img src="${url}" alt="Arte: ${esc(p.title)}" loading="lazy"></a>`;
  return `<a class="art-full art-file" href="${url}" target="_blank" rel="noopener">${icon('img')}Abrir arquivo da arte</a>`;
}
function viewClientApprovals() {
  const waiting = S.posts.filter((p) => p.status === 'aprovacao').sort((a, b) => (a.publish_at || '9').localeCompare(b.publish_at || '9'));
  shell('Para aprovar', waiting.length ? 'Aprove ou peça ajustes. O que você aprovar vai direto para Aprovados.' : '',
    waiting.length ? `<div class="pub" style="padding:0;max-width:880px">${waiting.map((p) => approvalCard(p, clientArt(p))).join('')}</div>` : `<div class="empty-ok">${icon('checkc')}Tudo em dia! Nenhum post aguardando sua aprovação.</div>`);
}
function viewApprovals() {
  if (isClient()) return viewClientApprovals();
  const waiting = S.posts.filter((p) => p.status === 'aprovacao');
  const groups = S.clients.map((c) => ({ c, list: waiting.filter((p) => p.client_id === c.id) })).filter((g) => g.list.length);
  shell('Aprovações', 'Posts que estão com o cliente. Cobre quem está demorando.', groups.length ? groups.map(({ c, list }) => `
    <section class="card"><div class="sec-head" style="margin-bottom:10px"><h3 style="margin:0;display:flex;gap:10px;align-items:center"><i class="cdot" style="background:${esc(c.color)}"></i>${esc(c.name)}</h3>
      <div class="acts"><button class="btn soft sm" data-act="copylink" data-client="${c.id}">${icon('link')}Copiar link</button><button class="btn primary sm" data-act="cobrar" data-client="${c.id}">${icon('wa')}Cobrar ${list.length} ${list.length === 1 ? 'post' : 'posts'}</button></div></div>
      <div class="list">${list.map((p) => `<div class="list-row" data-act="open" data-id="${p.id}"><div class="t"><b>${esc(p.title)}</b><small>Enviado ${esc(ago(p.approval_requested_at))} · publica ${esc(fmtDT(p.publish_at))}</small></div>${postAlerts(p, S.today).slice(0, 2).map((a) => tag(a)).join(' ')}</div>`).join('')}</div>
    </section>`).join('') : `<div class="empty-ok">${icon('checkc')}Nenhum post aguardando o cliente.</div>`);
}

// ---------- Admin: equipe e clientes ----------
/** Logins do cliente (e-mail e senha), cadastrados pelo administrador dentro do ambiente do cliente. */
function clientUsersCard(c) {
  const ids = groupIds(c);
  const list = S.users.filter((u) => u.kind === 'cliente' && S.members.some((m) => m.user_id === u.id && ids.includes(m.client_id)));
  return `<section class="card"><div class="sec-head" style="margin-bottom:8px"><div><h3 style="margin:0">Usuários do cliente</h3><p class="demo-note" style="margin:4px 0 0">Logins com e-mail e senha. O cliente só vê as contas marcadas para ele.</p></div>
      <button class="btn primary sm" data-act="clientuser" data-client="${esc(c.id)}">${icon('plus')}Cadastrar usuário</button></div>
    <div class="list">${list.map((u) => `<div class="list-row" data-act="user" data-id="${esc(u.id)}" style="${u.active ? '' : 'opacity:.5'}">${avatar(u.name, u.color, true)}<div class="t"><b>${esc(u.name)}</b><small>${esc(u.email)}${u.active ? '' : ' · acesso desativado'}</small></div><span class="btn line sm">${icon('repeat')}Editar ou trocar senha</span></div>`).join('') || '<p class="demo-note" style="margin:0">Nenhum usuário cadastrado para este cliente ainda.</p>'}</div></section>`;
}
function viewTeam() {
  if (!isAdmin()) return go('inicio');
  const cl = (uid) => S.members.filter((m) => m.user_id === uid).map((m) => client(m.client_id)?.name).filter(Boolean);
  const row = (u) => `<tr class="click" data-act="user" data-id="${u.id}" style="${u.active ? '' : 'opacity:.5'}"><td><span style="display:flex;gap:10px;align-items:center">${avatar(u.name, u.color)}<span><b>${esc(u.name)}</b><br><small class="demo-note">${esc(u.email)}${u.job_title ? ' · ' + esc(u.job_title) : ''}</small></span></span></td>
      <td>${u.kind === 'cliente' ? '' : `<span class="role ${u.role}">${u.role === 'admin' ? 'Administrador' : 'Equipe'}</span>${u.area ? ` <span class="demo-note">${esc(AREA_LABEL[u.area])}</span>` : ''}`}</td>
      <td>${u.role === 'admin' ? '<span class="demo-note">Todos</span>' : esc(cl(u.id).join(', ') || '—')}</td></tr>`;
  const team = S.users.filter((u) => u.kind !== 'cliente');
  const clis = S.users.filter((u) => u.kind === 'cliente');
  shell('Equipe e acessos', 'Cadastre e-mail e senha da equipe e dos clientes, e escolha quais contas cada login enxerga.', `
    <div class="sec-head"><div><h2>Equipe da agência</h2></div><div class="acts"><button class="btn primary" data-act="user">${icon('plus')}Novo usuário da equipe</button></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Papel</th><th>Clientes</th></tr></thead><tbody>${team.map(row).join('')}</tbody></table></div>
    <div class="sec-head"><div><h2>Usuários dos clientes</h2><p>Cada login de cliente só vê as contas marcadas, nunca as de outros clientes.</p></div><div class="acts"><button class="btn primary" data-act="clientuser">${icon('plus')}Novo usuário de cliente</button></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th></th><th>Contas que vê</th></tr></thead><tbody>${clis.map(row).join('') || '<tr><td colspan="3" class="demo-note">Nenhum usuário de cliente cadastrado.</td></tr>'}</tbody></table></div>`);
}
// preset (novo usuário de cliente): { kind: 'cliente', clientIds: [...] }
function userForm(u, preset = null) {
  const mine = new Set(u ? S.members.filter((m) => m.user_id === u.id).map((m) => m.client_id) : preset?.clientIds || []);
  const isCli = (u?.kind || preset?.kind) === 'cliente';
  modal({ title: u ? `Editar ${isCli ? 'usuário do cliente' : 'usuário'}` : isCli ? 'Novo usuário do cliente' : 'Novo usuário', wide: true, body: `<div class="fields">
    <label class="f">Nome<input class="input" name="name" required value="${esc(u?.name)}"></label>
    <label class="f">E-mail<input class="input" name="email" type="email" required value="${esc(u?.email)}"></label>
    <label class="f">Função<input class="input" name="job_title" placeholder="Design, Social media…" value="${esc(u?.job_title)}"></label>
    <label class="f">Área na produção<select class="input" name="area"><option value="">Gestão ou outra</option>${Object.entries(AREA_LABEL).map(([k, l]) => `<option value="${k}" ${u?.area === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Tipo de acesso<select class="input" name="access"><option value="member">Equipe</option><option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Equipe · administrador</option><option value="cliente" ${isCli ? 'selected' : ''}>Cliente</option></select></label>
    <label class="f">${u ? 'Nova senha (opcional)' : 'Senha inicial'}<input class="input" name="password" type="password" minlength="8" ${u ? '' : 'required'} autocomplete="new-password"></label>
    <label class="f">Cor<input class="input" name="color" type="color" value="${esc(u?.color || '#532c79')}" style="padding:4px"></label>
    <div class="full"><label class="f">Contas que este login enxerga (administradores veem todas; cliente vê só as marcadas)</label><div class="toggles" style="margin-top:6px">${clientTree().map(({ c, sub }) => `<label><input type="checkbox" name="client_ids" value="${c.id}" ${mine.has(c.id) ? 'checked' : ''}>${sub ? '↳ ' : ''}${esc(c.name)}</label>`).join('')}</div></div>
    ${u && u.id !== S.me.id ? `<label class="toggles full"><label><input type="checkbox" name="active" ${u.active ? 'checked' : ''}>Acesso ativo</label></label>` : ''}</div>`,
    onSubmit: async (f) => {
      const acc = f.access.value;
      const b = { name: f.name.value, email: f.email.value, job_title: f.job_title.value, role: acc === 'admin' ? 'admin' : 'member', kind: acc === 'cliente' ? 'cliente' : 'equipe', area: f.area.value || null, color: f.color.value,
        client_ids: [...f.querySelectorAll('[name=client_ids]:checked')].map((x) => x.value) };
      if (f.password.value) b.password = f.password.value;
      if (f.active) b.active = f.active.checked;
      if (b.kind === 'cliente' && !b.client_ids.length) throw new Error('Marque pelo menos uma conta para este cliente.');
      if (u) await api('PATCH', `/api/users/${u.id}`, b); else await api('POST', '/api/users', b);
      await refresh(); toast(u ? 'Usuário atualizado' : 'Usuário criado');
    } });
}
function clientForm(c, parentId) {
  const hasSubs = c && subsOf(c.id).length > 0;
  const cur = c ? c.parent_id : parentId;
  const groups = S.clients.filter((g) => !isSub(g) && g.id !== c?.id);
  const groupField = hasSubs
    ? `<p class="demo-note full" style="margin:0">Este cliente é um grupo com ${subsOf(c.id).length} ${subsOf(c.id).length === 1 ? 'unidade' : 'unidades'}.</p>`
    : `<label class="f full">É unidade de um grupo?<select class="input" name="parent_id"><option value="">Não, é um cliente independente ou um grupo</option>${groups.map((g) => `<option value="${g.id}" ${g.id === cur ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`;
  modal({ title: c ? 'Editar cliente' : parentId ? 'Nova unidade' : 'Novo cliente', body: `<div class="fields">
    <label class="f full">Nome<input class="input" name="name" required value="${esc(c?.name)}"></label>
    ${groupField}
    <label class="f">Instagram<input class="input" name="instagram" placeholder="@perfil" value="${esc(c?.instagram)}"></label>
    <label class="f">LinkedIn<input class="input" name="linkedin" value="${esc(c?.linkedin)}"></label>
    <label class="f">WhatsApp para aprovação<input class="input" name="whatsapp" inputmode="tel" placeholder="5585999990000" value="${esc(c?.whatsapp)}"></label>
    <label class="f">Cor<input class="input" name="color" type="color" value="${esc(c?.color || '#cd8737')}" style="padding:4px"></label>
    <label class="f full">Observações<textarea class="input" name="notes" placeholder="Tom de voz, restrições…">${esc(c?.notes)}</textarea></label>
    ${c ? `<div class="full"><button type="button" class="btn line sm" data-newlink>${icon('repeat')}Gerar novo link de aprovação</button></div>` : ''}</div>`,
    onReady: (f) => f.querySelector('[data-newlink]')?.addEventListener('click', async () => { const r = await api('POST', `/api/clients/${c.id}/approval-link`); c.approval_token = r.approval_token; toast('Novo link gerado. O anterior parou de funcionar.'); }),
    onSubmit: async (f) => {
      const b = Object.fromEntries(['name', 'instagram', 'linkedin', 'whatsapp', 'color', 'notes'].map((k) => [k, f[k].value]));
      if (f.parent_id) b.parent_id = f.parent_id.value || null;
      if (c) await api('PATCH', `/api/clients/${c.id}`, b); else await api('POST', '/api/clients', b);
      await refresh(); toast(c ? 'Cliente atualizado' : 'Cliente criado');
    } });
}
async function refresh() {
  const b = await api('GET', '/api/bootstrap');
  Object.assign(S, { clients: b.clients, users: b.users, members: b.members || [], templates: b.templates || S.templates });
  await loadPosts(); render();
}

// ---------- Ações rápidas ----------
function cobrar(posts, c) {
  const link = approvalUrl(c.approval_token);
  const msg = `Olá! Tudo bem? Temos ${posts.length === 1 ? 'um post aguardando' : `${posts.length} posts aguardando`} sua aprovação:\n${posts.map((p) => `• ${p.title} (publica ${fmtDT(p.publish_at)})`).join('\n')}\n\nÉ só abrir o link, aprovar ou pedir ajustes:\n${link}\n\nObrigado! Equipe TARG`;
  const wa = `https://wa.me/${encodeURIComponent((c.whatsapp || '').replace(/\D/g, ''))}?text=${encodeURIComponent(msg)}`;
  modal({ title: `Cobrar aprovação · ${c.name}`, submit: null, body: `
    <label class="f">Mensagem<textarea class="input" id="cobmsg" style="min-height:190px">${esc(msg)}</textarea></label>
    <p class="demo-note" style="margin:0">WhatsApp do cliente: <b>${esc(c.whatsapp || 'não cadastrado')}</b></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn soft" data-copy>${icon('link')}Copiar mensagem</button>${c.whatsapp ? `<a class="btn primary" href="${esc(wa)}" target="_blank" rel="noopener">${icon('wa')}Abrir no WhatsApp</a>` : ''}</div>`,
    onReady: (f) => f.querySelector('[data-copy]').addEventListener('click', () => copyText(f.querySelector('#cobmsg').value)) });
}
function reagendar(p) {
  modal({ title: 'Reagendar', body: `<p style="margin:0"><b>${esc(p.title)}</b><br><span class="demo-note">${esc(p.client_name)}</span></p><div class="fields">
    <label class="f">Nova data de publicação<input class="input" name="publish_at" type="datetime-local" value="${esc(p.publish_at || '')}" required></label>
    <label class="f">Novo prazo da etapa<input class="input" name="due_at" type="date" value="${esc(p.due_at || '')}"></label></div>`,
    onSubmit: async (f) => { await patchPost(p.id, { publish_at: f.publish_at.value, due_at: f.due_at.value }); toast('Post reagendado'); } });
}
async function patchPost(id, body) {
  const { post } = await api('PATCH', `/api/posts/${id}`, body);
  S.posts = S.posts.map((x) => (x.id === id ? post : x));
  render();
  return post;
}

function newIdea(clientId) {
  const opts = clientTree().map(({ c, sub }) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${sub ? '\u00a0\u00a0\u00a0↳ ' : ''}${esc(c.name)}</option>`).join('');
  modal({ title: 'Nova ideia', wide: true, submit: 'Adicionar ao Brainstorm', body: `<div class="fields">
    <label class="f full">Ideia<input class="input" name="title" required placeholder="Ex.: Mostrar os bastidores da loja"></label>
    ${S.clients.length > 1 ? `<label class="f">Conta<select class="input" name="client_id" required>${opts}</select></label>` : `<input type="hidden" name="client_id" value="${esc(S.clients[0]?.id || '')}">`}
    <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}</select></label>
    <label class="f">Data desejada (opcional)<input class="input" name="publish_at" type="datetime-local"></label>
    <div class="full toggles">${PLATFORMS.map((p) => `<label><input type="checkbox" name="platforms" value="${p.id}" ${p.id === 'instagram' ? 'checked' : ''}>${icon(PLATFORM_ICON[p.id])}${p.label}</label>`).join('')}</div>
    <label class="f full">Detalhes<textarea class="input" name="caption" placeholder="Conte a ideia, referências, o que não pode faltar"></textarea></label></div>`,
    onSubmit: async (f) => {
      const b = { title: f.title.value, client_id: f.client_id.value, format: f.format.value, publish_at: f.publish_at.value || null, caption: f.caption.value,
        platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value) };
      const { post } = await api('POST', '/api/posts', b);
      S.posts.push(post); render(); toast('Ideia adicionada ao Brainstorm');
    } });
}
const templatesFor = (clientId) => S.templates.filter((t) => !t.client_id || t.client_id === clientId || t.client_id === client(clientId)?.parent_id);
function newPost(clientId, tplId = null) {
  if (isClient()) return newIdea(clientId);
  const opts = clientTree().map(({ c, sub }) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${sub ? '   ↳ ' : ''}${esc(c.name)}</option>`).join('');
  const designers = teamUsers().filter((u) => u.area === 'design');
  const mySocial = S.me.area !== 'design' ? S.me.id : '';
  const tplOpts = (cid) => `<option value="">Sem modelo · card em branco</option>${templatesFor(cid).map((t) => `<option value="${t.id}">${esc(t.name)}${t.client_id ? '' : ' · todos os clientes'}</option>`).join('')}`;
  modal({ title: 'Novo post', wide: true, submit: 'Criar post', body: `<div class="fields">
    <label class="f">Cliente<select class="input" name="client_id" required>${opts}</select></label>
    <label class="f">Modelo<select class="input" name="tpl">${tplOpts(clientId || clientTree()[0]?.c.id)}</select></label>
    <label class="f full">Título<input class="input" name="title" required placeholder="Ex.: Dica da semana"></label>
    <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}</select></label>
    <label class="f">Etapa inicial<select class="input" name="status">${STATUSES.slice(0, 4).map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select></label>
    <label class="f">Social media<select class="input" name="social_id"><option value="">Ninguém</option>${userOptions(mySocial, 'social')}</select></label>
    <label class="f">Designer<select class="input" name="designer_id"><option value="">Ninguém</option>${userOptions(designers.length === 1 ? designers[0].id : '', 'design')}</select></label>
    <label class="f">Prazo da etapa<input class="input" name="due_at" type="date" value="${addDays(S.today, 2)}"></label>
    <label class="f">Prazo de design<input class="input" name="design_due" type="date" value="${addDays(S.today, 4)}"></label>
    <label class="f">Publicação<input class="input" name="publish_at" type="datetime-local" value="${addDays(S.today, 7)}T10:00"></label>
    <div class="full toggles">${PLATFORMS.map((p) => `<label><input type="checkbox" name="platforms" value="${p.id}" ${p.id === 'instagram' ? 'checked' : ''}>${icon(PLATFORM_ICON[p.id])}${p.label}</label>`).join('')}</div></div>`,
    onReady: (f) => {
      f.client_id.addEventListener('change', () => { f.tpl.innerHTML = tplOpts(f.client_id.value); });
      const apply = () => {
        const t = S.templates.find((x) => x.id === f.tpl.value); if (!t) return;
        if (t.data.title) f.title.value = t.data.title;
        f.format.value = t.data.format || 'feed';
        f.querySelectorAll('[name=platforms]').forEach((x) => { x.checked = (t.data.platforms || []).includes(x.value); });
      };
      f.tpl.addEventListener('change', apply);
      if (tplId) { f.tpl.value = tplId; apply(); setTimeout(() => f.title.focus()); }
    },
    onSubmit: async (f) => {
      const t = S.templates.find((x) => x.id === f.tpl.value)?.data;
      const b = { title: f.title.value, client_id: f.client_id.value, format: f.format.value, status: f.status.value, social_id: f.social_id.value || null, designer_id: f.designer_id.value || null,
        due_at: f.due_at.value || null, design_due: f.design_due.value || null, publish_at: f.publish_at.value || null, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value),
        ...(t ? { caption: t.caption, briefing: t.briefing, labels: t.labels, checklist: t.checklist } : { checklist: defaultChecklist(f.format.value) }) };
      const { post } = await api('POST', '/api/posts', b);
      S.posts.push(post); render(); toast('Post criado'); openPost(post.id);
    } });
}

// ---------- Biblioteca de marca do cliente ----------
async function loadBrandFiles(cid) {
  S.brandFiles[cid] = 'loading';
  try { S.brandFiles[cid] = (await api('GET', `/api/clients/${cid}/brand-files`)).files; } catch { S.brandFiles[cid] = []; }
  if (S.route === 'cliente' && S.clientId === cid && S.tab === 'marca') render();
}
const brandUrl = (f) => (DEMO ? f.url : `/api/brand-files/${f.id}`);
function brandView(c) {
  const b = brandOf(c); const ed = edOf(c); const team = !isClient();
  if (S.brandFiles[c.id] === undefined) loadBrandFiles(c.id);
  const files = Array.isArray(S.brandFiles[c.id]) ? S.brandFiles[c.id] : [];
  const loading = !Array.isArray(S.brandFiles[c.id]);
  const del = (f) => (team ? `<button type="button" class="icon-btn sm bf-del" data-act="bfdel" data-id="${f.id}" aria-label="Excluir ${esc(f.filename)}">${icon('trash')}</button>` : '');
  const up = (kind, label, accept) => (team ? `<label class="btn line sm">${icon('plus')}${label}<input type="file" accept="${accept}" hidden data-brandup="${kind}"></label>` : '');
  const logos = files.filter((f) => f.kind === 'logo');
  const others = files.filter((f) => f.kind !== 'logo');
  const tpls = templatesFor(c.id);
  return `<div class="brand-grid">
    <section class="card"><div class="dp-head"><h3>${icon('img')}Logos</h3>${up('logo', 'Enviar logo', 'image/*')}</div>
      ${loading ? '<p class="demo-note">Carregando…</p>' : logos.length ? `<div class="logos">${logos.map((f) => `<figure class="logo-box"><a href="${esc(brandUrl(f))}" target="_blank" rel="noopener" download="${esc(f.filename)}"><img src="${esc(brandUrl(f))}" alt="${esc(f.filename)}"></a><figcaption><span>${esc(f.filename)}</span>${del(f)}</figcaption></figure>`).join('')}</div>` : '<p class="demo-note">Nenhum logo enviado ainda.</p>'}</section>
    <section class="card"><div class="dp-head"><h3>${icon('palette')}Cores</h3>${team ? `<button class="btn line sm" data-act="brandedit" data-client="${esc(c.id)}">Editar marca</button>` : ''}</div>
      ${b.cores?.length ? `<div class="swatches">${b.cores.map((x) => `<button type="button" class="swatch" data-act="copyhex" data-hex="${esc(x.hex)}" title="Copiar ${esc(x.hex)}"><i style="background:${esc(x.hex)}"></i><b>${esc(x.nome || 'Cor')}</b><small>${esc(x.hex)}</small></button>`).join('')}</div><p class="demo-note" style="margin:8px 0 0">Toque numa cor para copiar o código.</p>` : '<p class="demo-note">Nenhuma cor cadastrada.</p>'}
      <h4 class="bh">Fontes</h4>${b.fontes?.length ? `<div class="fonts">${b.fontes.map((x) => `<div><small>${esc(x.uso || 'Fonte')}</small><b>${esc(x.nome)}</b></div>`).join('')}</div>` : '<p class="demo-note">Nenhuma fonte cadastrada.</p>'}</section>
    <section class="card"><h3>${icon('msg')}Tom de voz e cuidados</h3>
      <div class="about"><div class="wide"><small>Tom de voz</small><p>${esc(ed.tom || 'Não definido.')}</p></div>
      <div><small>Faça</small><p>${esc(b.faca || '—')}</p></div><div><small>Evite</small><p>${esc(b.evite || '—')}</p></div></div></section>
    <section class="card"><div class="dp-head"><h3>${icon('link')}Arquivos e links</h3>${up('arquivo', 'Enviar arquivo', '*/*')}</div>
      ${others.length ? `<div class="list">${others.map((f) => `<div class="list-row bf-row"><a class="t" href="${esc(brandUrl(f))}" target="_blank" rel="noopener" download="${esc(f.filename)}"><b>${esc(f.filename)}</b><small>${esc(fmtShort(f.created_at))} · ${Math.max(1, Math.round(f.size / 1024))} KB</small></a>${del(f)}</div>`).join('')}</div>` : loading ? '' : '<p class="demo-note">Manual da marca, fontes, fotos de produto…</p>'}
      ${linkList(b.links)}</section>
    ${team ? `<section class="card wide"><div class="dp-head"><div><h3>${icon('repeat')}Modelos de card</h3><p class="demo-note" style="margin:2px 0 0">Para posts recorrentes: criam o card já com formato, copy, briefing, etiquetas e checklist.</p></div><button class="btn primary sm" data-act="tplnew" data-client="${esc(c.id)}">${icon('plus')}Novo modelo</button></div>
      ${tpls.length ? `<div class="list">${tpls.map((t) => `<div class="list-row tpl-row"><div class="t"><b>${esc(t.name)}</b><small>${esc(FORMAT_LABEL[t.data.format] || '')}${t.data.platforms?.length ? ' · ' + t.data.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(', ') : ''} · ${t.client_id ? 'só este cliente' : 'todos os clientes'}${t.data.checklist?.length ? ` · checklist de ${t.data.checklist.length} itens` : ''}</small></div>
        ${(t.data.labels || []).map((l) => labelChip(l)).join('')}<button class="btn soft sm" data-act="tpluse" data-client="${esc(c.id)}" data-id="${t.id}">${icon('plus')}Usar</button><button class="btn ghost sm" data-act="tpldel" data-id="${t.id}">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="demo-note">Nenhum modelo ainda. Crie aqui ou use "Virar modelo" dentro de um card.</p>'}</section>` : ''}
  </div>`;
}
function brandForm(c) {
  const b = brandOf(c); const ed = edOf(c);
  modal({ title: `Marca · ${c.name}`, wide: true, body: `<div class="fields">
    <label class="f full">Cores <small>uma por linha: nome e código. Ex.: Roxo #532C79</small><textarea class="input" name="cores" placeholder="Roxo #532C79&#10;Laranja #CD8737">${esc((b.cores || []).map((x) => `${x.nome} ${x.hex}`).join('\n'))}</textarea></label>
    <label class="f full">Fontes <small>uma por linha: uso e fonte. Ex.: Títulos: Figtree</small><textarea class="input" name="fontes" placeholder="Títulos: Figtree&#10;Textos: Inter">${esc((b.fontes || []).map((x) => (x.uso ? `${x.uso}: ${x.nome}` : x.nome)).join('\n'))}</textarea></label>
    <label class="f full">Tom de voz<textarea class="input" name="tom">${esc(ed.tom || '')}</textarea></label>
    <label class="f">Faça<textarea class="input" name="faca">${esc(b.faca || '')}</textarea></label>
    <label class="f">Evite<textarea class="input" name="evite">${esc(b.evite || '')}</textarea></label>
    <label class="f full">Links (manual da marca, pasta do Drive) <small>um por linha</small><textarea class="input" name="links">${esc(b.links || '')}</textarea></label></div>`,
    onSubmit: async (f) => {
      const cores = f.cores.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/i) || l.match(/(?:^|\s)([0-9a-f]{6})(?=\s|$)/i); let hex = m ? m[1] : ''; if (hex.length === 3) hex = hex.split('').map((x) => x + x).join(''); return { nome: l.replace(m?.[0] || '', '').trim(), hex: hex ? '#' + hex.toLowerCase() : '' }; });
      if (cores.some((x) => !x.hex)) throw new Error('Toda cor precisa de um código, como #532C79.');
      const fontes = f.fontes.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(':'); return i > 0 ? { uso: l.slice(0, i).trim(), nome: l.slice(i + 1).trim() } : { uso: '', nome: l }; });
      const { brand } = await api('PUT', `/api/clients/${c.id}/brand`, { cores, fontes, faca: f.faca.value, evite: f.evite.value, links: f.links.value });
      c.brand = brand;
      if (f.tom.value !== (ed.tom || '')) { const { editorial } = await api('PUT', `/api/clients/${c.id}/editorial`, { ...ed, tom: f.tom.value }); c.editorial = editorial; }
      render(); toast('Marca salva');
    } });
}
function templateForm(clientId) {
  const c = client(clientId);
  modal({ title: 'Novo modelo de card', wide: true, submit: 'Salvar modelo', body: `<div class="fields">
    <label class="f">Nome do modelo<input class="input" name="name" required placeholder="Ex.: Dica da semana"></label>
    <label class="f">Vale para<select class="input" name="scope"><option value="${esc(clientId)}">Só ${esc(c?.name)}</option><option value="">Todos os clientes</option></select></label>
    <label class="f">Título do card<input class="input" name="title" placeholder="Ex.: Dica da semana: "></label>
    <label class="f">Formato<select class="input" name="format">${FORMATS.map((x) => `<option value="${x.id}">${x.label}</option>`).join('')}</select></label>
    <div class="full toggles">${PLATFORMS.map((x) => `<label><input type="checkbox" name="platforms" value="${x.id}" ${x.id === 'instagram' ? 'checked' : ''}>${icon(PLATFORM_ICON[x.id])}${x.label}</label>`).join('')}</div>
    <label class="f">Objetivo<input class="input" name="objetivo"></label>
    <label class="f">Chamada para ação<input class="input" name="cta"></label>
    <label class="f full">Copy base<textarea class="input" name="caption"></textarea></label>
    <label class="f full">Texto da arte<textarea class="input" name="texto_arte"></textarea></label>
    <label class="f">Etiquetas <small>separe por vírgula</small><input class="input" name="labels" value="Recorrente"></label>
    <label class="f full">Checklist de entrega <small>um item por linha (vazio = padrão do formato)</small><textarea class="input" name="checklist"></textarea></label></div>`,
    onSubmit: async (f) => {
      const lines = f.checklist.value.split('\n').map((x) => x.trim()).filter(Boolean);
      const { template } = await api('POST', '/api/templates', { name: f.name.value, client_id: f.scope.value || null, data: {
        title: f.title.value, format: f.format.value, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value), caption: f.caption.value,
        briefing: { objetivo: f.objetivo.value, cta: f.cta.value, texto_arte: f.texto_arte.value }, labels: f.labels.value.split(',').map((x) => x.trim()).filter(Boolean),
        checklist: lines.length ? lines.map((t) => ({ t, ok: false })) : defaultChecklist(f.format.value) } });
      S.templates.push(template); render(); toast('Modelo salvo');
    } });
}

// ---------- Briefing, marca e modelos ----------
const BRIEF_KEYS = ['objetivo', 'publico', 'mensagem', 'texto_arte', 'cta', 'referencias', 'links'];
const readBrief = (f) => Object.fromEntries(BRIEF_KEYS.map((k) => [k, f['b_' + k]?.value || '']));
const edOf = (c) => (c && (typeof c.editorial === 'string' ? JSON.parse(c.editorial || '{}') : c.editorial)) || {};
const brandOf = (c) => (c && (typeof c.brand === 'string' ? JSON.parse(c.brand || '{}') : c.brand)) || {};
/** Links clicáveis das referências e arquivos do briefing. */
function linkList(text) {
  const urls = [...new Set(String(text || '').match(/https?:\/\/[^\s<>"']+/g) || [])];
  return urls.length ? `<div class="full links">${urls.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${icon('link')}${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}</a>`).join('')}</div>` : '';
}
/** Resumo da marca do cliente dentro do briefing (cores e fontes), para o designer não precisar procurar. */
function brandMini(c) {
  const b = brandOf(c); const ed = edOf(c);
  if (!b.cores?.length && !b.fontes?.length && !ed.tom) return '';
  return `<div class="full brand-mini"><small>Marca de ${esc(c.name)}</small>
    ${b.cores?.length ? `<div class="sw-row">${b.cores.map((x) => `<span class="sw" style="background:${esc(x.hex)}" title="${esc(x.nome)} ${esc(x.hex)}"></span>`).join('')}</div>` : ''}
    ${b.fontes?.length ? `<span>${b.fontes.map((x) => `${x.uso ? esc(x.uso) + ': ' : ''}<b>${esc(x.nome)}</b>`).join(' · ')}</span>` : ''}
    ${ed.tom ? `<span class="demo-note">Tom de voz: ${esc(ed.tom)}</span>` : ''}</div>`;
}
/** Briefing em texto corrido, para mandar ao designer pelo WhatsApp. */
function briefText(p, b, check) {
  const fmt = `${FORMAT_LABEL[p.format]} · ${p.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(', ')}`;
  const line = (k, v) => (v ? `${k}: ${v}\n` : '');
  return `BRIEFING · ${p.client_name}\n${p.title}\n\n${line('Formato', fmt)}${line('Publicação', p.publish_at ? fmtDT(p.publish_at) : '')}${line('Prazo do design', p.design_due ? fmtShort(p.design_due) : '')}${line('Objetivo', b.objetivo)}${line('Público', b.publico)}${line('Mensagem', b.mensagem)}${line('Texto da arte', b.texto_arte)}${line('Chamada para ação', b.cta)}${p.caption ? `\nCopy:\n${p.caption}\n` : ''}${b.referencias ? `\nReferências:\n${b.referencias}\n` : ''}${b.links ? `\nArquivos:\n${b.links}\n` : ''}${check.length ? `\nChecklist de entrega:\n${check.map((x) => `${x.ok ? '[x]' : '[ ]'} ${x.t}`).join('\n')}\n` : ''}`;
}
function saveTemplate(p, briefing, labels, check) {
  modal({ title: 'Salvar como modelo', submit: 'Salvar modelo', body: `<p class="demo-note" style="margin:0">Guarda formato, redes, copy, briefing, etiquetas e checklist para criar posts recorrentes em um clique.</p>
    <label class="f">Nome do modelo<input class="input" name="name" required value="${esc(p.title)}"></label>
    <label class="f">Vale para<select class="input" name="scope"><option value="${esc(p.client_id)}">Só ${esc(p.client_name)}</option><option value="">Todos os clientes</option></select></label>`,
    onSubmit: async (f) => {
      const { template } = await api('POST', '/api/templates', { name: f.name.value, client_id: f.scope.value || null,
        data: { title: p.title, format: p.format, platforms: p.platforms, caption: p.caption, briefing, labels, checklist: check.map((x) => ({ t: x.t, ok: false })) } });
      S.templates.push(template); toast('Modelo salvo');
    } });
}

// ---------- Gaveta do post ----------
async function openPost(id) {
  document.querySelector('.overlay')?.remove();
  const { post: p, comments, assets } = await api('GET', `/api/posts/${id}`);
  if (isClient()) return openPostClient(p, comments, assets);
  const brief = typeof p.briefing === 'string' ? JSON.parse(p.briefing || '{}') : p.briefing || {};
  const alerts = postAlerts(p, S.today);
  const top = alerts[0];
  const idx = STATUSES.findIndex((s) => s.id === p.status);
  let labels = [...labelsOf(p)];
  let check = checklistOf(p).map((x) => ({ ...x }));
  const cli = client(p.client_id);
  const now = user(p.assignee_id);
  const nextSt = STATUSES[idx + 1];
  const nextOwner = nextSt && STAGE_OWNER[nextSt.id] !== STAGE_OWNER[p.status] && p.status !== 'design' ? user(ownerFor(p, nextSt.id)) : null;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<aside class="drawer" role="dialog" aria-label="${esc(p.title)}">
    <header><div style="flex:1"><small><i class="cdot" style="background:${esc(p.client_color)}"></i>${esc(p.client_name)}</small><h2>${esc(p.title)}</h2></div>
      <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button></header>
    <form class="body" id="pf">
      ${top ? `<div class="attn ${top.tone}"><div class="tags">${alerts.map((a) => tag(a)).join('')}</div>${top.actions.filter((a) => a !== 'abrir').length ? `<div class="quick">${top.actions.filter((a) => a !== 'abrir').map((a) => ACTION_BTN[a](p)).join('')}</div>` : ''}</div>` : ''}
      <div><label class="f" style="margin-bottom:6px">Etapa</label><div class="flow">${STATUSES.map((s, i) => `<button type="button" class="${i < idx ? 'done' : i === idx ? 'on' : ''}" data-flow="${s.id}">${s.label}</button>`).join('')}</div>
        <p class="who-now">${now ? `${avatar(now.name, now.color, true)}<span>Agora com <b>${esc(now.name)}</b>${STAGE_OWNER[p.status] ? ` · ${esc(AREA_LABEL[STAGE_OWNER[p.status]])}` : ''}</span>` : `<span>${icon('alert')}Ninguém cuida desta etapa ainda. Escolha a social media e o designer abaixo.</span>`}${nextOwner ? `<span class="demo-note">Na próxima etapa vai para ${esc(nextOwner.name.split(' ')[0])}</span>` : ''}</p></div>
      <div class="fields">
        <label class="f full">Título<input class="input" name="title" value="${esc(p.title)}" required></label>
        <label class="f">Social media<select class="input" name="social_id"><option value="">Ninguém</option>${userOptions(p.social_id, 'social')}</select></label>
        <label class="f">Designer<select class="input" name="designer_id"><option value="">Ninguém</option>${userOptions(p.designer_id, 'design')}</select></label>
        <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}" ${f.id === p.format ? 'selected' : ''}>${f.label}</option>`).join('')}</select></label>
        <label class="f">Prazo da etapa<input class="input" name="due_at" type="date" value="${esc(p.due_at || '')}"></label>
        <label class="f">Publicação<input class="input" name="publish_at" type="datetime-local" value="${esc(p.publish_at || '')}"></label>
        <div class="full toggles">${PLATFORMS.map((x) => `<label><input type="checkbox" name="platforms" value="${x.id}" ${p.platforms.includes(x.id) ? 'checked' : ''}>${icon(PLATFORM_ICON[x.id])}${x.label}</label>`).join('')}</div>
        <div class="f full"><span>Etiquetas</span><div class="lbl-edit" data-lbls>${labels.map((l) => labelChip(l, true)).join('')}<input class="input" data-lblin list="lbl-sugg" placeholder="Adicionar etiqueta"></div>
          <datalist id="lbl-sugg">${[...new Set([...LABEL_SUGGESTIONS, ...(edOf(cli).pilares || [])])].map((l) => `<option value="${esc(l)}">`).join('')}</datalist></div>
        <label class="f full">Legenda (copy)<textarea class="input" name="caption" style="min-height:120px">${esc(p.caption || '')}</textarea></label>
      </div>
      <details class="box brief"${['ideia', 'briefing', 'design'].includes(p.status) ? ' open' : ''}><summary>${icon('brief')}Briefing para o design<button type="button" class="btn ghost sm" data-copybrief>${icon('link')}Copiar briefing</button></summary>
        <p class="demo-note" style="margin:0 0 10px">Tudo o que o designer precisa para criar a arte sem perguntar. Formato, rede e copy vêm dos campos acima.</p>
        <div class="fields">
        <label class="f">Objetivo<input class="input" name="b_objetivo" value="${esc(brief.objetivo)}" placeholder="Ex.: vender o blend de Natal"></label>
        <label class="f">Público<input class="input" name="b_publico" value="${esc(brief.publico)}"></label>
        <label class="f full">Mensagem principal<textarea class="input" name="b_mensagem">${esc(brief.mensagem)}</textarea></label>
        <label class="f full">Texto da arte<textarea class="input" name="b_texto_arte" placeholder="O que vai escrito na imagem, tela por tela">${esc(brief.texto_arte)}</textarea></label>
        <label class="f">Chamada para ação<input class="input" name="b_cta" value="${esc(brief.cta)}"></label>
        <label class="f">Prazo de design<input class="input" name="design_due" type="date" value="${esc(p.design_due || '')}"></label>
        <label class="f full">Referências<textarea class="input" name="b_referencias" placeholder="Links de inspiração, um por linha">${esc(brief.referencias)}</textarea></label>
        <label class="f full">Links de arquivos<textarea class="input" name="b_links" placeholder="Fotos, vídeos e pastas do Drive, um por linha">${esc(brief.links)}</textarea></label>
        ${linkList([brief.referencias, brief.links].join('\n'))}
        ${brandMini(cli)}
        <div class="f full"><span>Checklist de entrega</span><div class="checklist" data-check></div></div></div></details>
      <div><label class="f" style="margin-bottom:8px">Artes e versões</label><div class="art">
        ${assets.map((a, i) => `<div class="v">${a.url || (!DEMO && a.content_type?.startsWith('image/')) ? `<img src="${esc(a.url || '/api/assets/' + a.id)}" alt="" style="aspect-ratio:4/5;object-fit:cover;width:100%">` : `<div class="ph" style="background:${esc(p.client_color)}">v${a.version}</div>`}<div><span>v${a.version}${i === 0 ? ' · atual' : ''}</span><span>${esc(fmtShort(a.created_at))}</span></div></div>`).join('')}
        <label class="up">${icon('img')}<span>Enviar ${assets.length ? 'nova versão' : 'arte'}</span><input type="file" accept="image/*,video/*,application/pdf" hidden data-upload></label></div></div>
      <div><label class="f" style="margin-bottom:8px">Comentários e histórico</label><div class="thread">
        ${comments.map((m) => `<div class="msg ${m.kind}">${avatar(m.author_name, user(m.user_id)?.color || p.client_color, true)}<div class="bubble"><small>${esc(m.author_name)} · ${esc(ago(m.created_at))}${m.kind === 'approved' ? ' · aprovou' : m.kind === 'changes' ? ' · pediu ajustes' : ''}</small>${esc(m.body)}</div></div>`).join('') || '<p class="demo-note" style="margin:0">Nenhum comentário ainda.</p>'}
        <div style="display:flex;gap:8px"><input class="input" id="newc" placeholder="Escreva um comentário"><button type="button" class="btn soft" data-comment>${icon('send')}Enviar</button></div></div></div>
    </form>
    <footer><button type="button" class="btn ghost" data-del style="margin-right:auto;color:var(--danger)">${icon('trash')}Excluir</button><button type="button" class="btn ghost" data-savetpl title="Salvar como modelo para posts recorrentes">${icon('repeat')}Virar modelo</button><button type="button" class="btn soft" data-act="preview" data-id="${p.id}">${icon('eye')}Ver prévia</button><button type="button" class="btn line" data-close>Fechar</button><button class="btn primary" form="pf">Salvar alterações</button></footer>
  </aside>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && !document.querySelectorAll('.overlay')[1] && close();
  document.addEventListener('keydown', onKey);
  // Checklist: marcar um item salva na hora
  const drawCheck = () => {
    const done = check.filter((x) => x.ok).length;
    ov.querySelector('[data-check]').innerHTML = `${check.length ? `<div class="ck-bar"><i style="width:${(done / check.length) * 100}%"></i></div><span class="demo-note">${done} de ${check.length} itens</span>` : ''}
      ${check.map((x, i) => `<label class="ck-item${x.ok ? ' ok' : ''}"><input type="checkbox" data-ck="${i}" ${x.ok ? 'checked' : ''}><span>${esc(x.t)}</span><button type="button" class="icon-btn sm" data-ckx="${i}" aria-label="Tirar item">${icon('x')}</button></label>`).join('')}
      <div class="ck-add"><input class="input" data-ckin placeholder="Novo item do checklist">${check.length ? '' : `<button type="button" class="btn soft sm" data-ckdef>Usar checklist padrão de ${esc(FORMAT_LABEL[p.format])}</button>`}</div>`;
  };
  const saveCheck = async () => { drawCheck(); try { await patchPost(p.id, { checklist: check }); } catch (err) { toast(err.message); } };
  const drawLabels = () => { const box = ov.querySelector('[data-lbls]'); box.querySelectorAll('.lbl').forEach((x) => x.remove()); box.insertAdjacentHTML('afterbegin', labels.map((l) => labelChip(l, true)).join('')); };
  const addLabel = (inp) => { const v = inp.value.replace(/,/g, '').trim(); if (v && !labels.includes(v) && labels.length < 8) labels.push(v); inp.value = ''; drawLabels(); };
  drawCheck();
  ov.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ',') return;
    if (e.target.matches('[data-lblin]')) { e.preventDefault(); addLabel(e.target); }
    else if (e.target.matches('[data-ckin]') && e.key === 'Enter') { e.preventDefault(); const v = e.target.value.trim(); if (v) { check.push({ t: v, ok: false }); saveCheck().then(() => ov.querySelector('[data-ckin]')?.focus()); } }
  });
  ov.addEventListener('change', (e) => {
    if (e.target.matches('[data-lblin]')) addLabel(e.target);
    if (e.target.matches('[data-ck]')) { check[+e.target.dataset.ck].ok = e.target.checked; saveCheck(); }
  });
  ov.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === ov || t.closest('[data-close]')) return close();
    if (t.closest('[data-lblx]')) { labels = labels.filter((l) => l !== t.closest('[data-lblx]').dataset.lblx); return drawLabels(); }
    if (t.closest('[data-ckx]')) { check.splice(+t.closest('[data-ckx]').dataset.ckx, 1); return saveCheck(); }
    if (t.closest('[data-ckdef]')) { check = defaultChecklist(ov.querySelector('[name=format]').value); return saveCheck(); }
    if (t.closest('[data-copybrief]')) { e.preventDefault(); return copyText(briefText(p, readBrief(ov.querySelector('#pf')), check)); }
    if (t.closest('[data-savetpl]')) return saveTemplate(p, readBrief(ov.querySelector('#pf')), labels, check);
    const flow = t.closest('[data-flow]');
    if (flow && flow.dataset.flow !== p.status) { const np = await patchPost(p.id, { status: flow.dataset.flow }); toast(`Movido para ${STATUS_LABEL[flow.dataset.flow]}${np.assignee_name ? ` · agora com ${np.assignee_name.split(' ')[0]}` : ''}`); return openPost(p.id); }
    if (t.closest('[data-comment]')) {
      const inp = ov.querySelector('#newc'); if (!inp.value.trim()) return;
      await api('POST', `/api/posts/${p.id}/comments`, { body: inp.value.trim() });
      S.posts = S.posts.map((x) => (x.id === p.id ? { ...x, comment_count: (x.comment_count || 0) + 1 } : x));
      return openPost(p.id);
    }
    if (t.closest('[data-del]')) {
      if (t.closest('[data-del]').dataset.sure) { await api('DELETE', `/api/posts/${p.id}`); S.posts = S.posts.filter((x) => x.id !== p.id); close(); render(); toast('Post excluído'); }
      else { const b = t.closest('[data-del]'); b.dataset.sure = '1'; b.innerHTML = `${icon('trash')}Confirmar exclusão`; }
    }
  });
  ov.querySelector('[data-upload]').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try { await api('POST', `/api/posts/${p.id}/assets`, fd); toast('Arte enviada'); openPost(p.id); } catch (err) { toast(err.message); }
  });
  ov.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const lin = f.querySelector('[data-lblin]'); if (lin.value.trim()) addLabel(lin);
    const body = { title: f.title.value, social_id: f.social_id.value || null, designer_id: f.designer_id.value || null, format: f.format.value, due_at: f.due_at.value || null,
      publish_at: f.publish_at.value || null, design_due: f.design_due.value || null, labels, checklist: check,
      caption: f.caption.value, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value), briefing: readBrief(f) };
    try { const np = await patchPost(p.id, body); close(); toast(np.assignee_id !== p.assignee_id && np.assignee_name ? `Alterações salvas · agora com ${np.assignee_name.split(' ')[0]}` : 'Alterações salvas'); } catch (err) { toast(err.message); }
  });
  document.body.append(ov);
}

/** Gaveta do post para o login de cliente: edita no Brainstorm, aprova em Em aprovação, só lê nas outras etapas. */
function openPostClient(p, comments, assets) {
  const edit = p.status === 'ideia';
  const idx = STATUSES.findIndex((s) => s.id === p.status);
  const ov = document.createElement('div');
  ov.className = 'overlay';
  const thread = `<div><label class="f" style="margin-bottom:8px">Comentários</label><div class="thread">
    ${comments.filter((m) => m.kind !== 'status').map((m) => `<div class="msg ${m.kind}">${avatar(m.author_name, p.client_color, true)}<div class="bubble"><small>${esc(m.author_name)} · ${esc(ago(m.created_at))}${m.kind === 'approved' ? ' · aprovou' : m.kind === 'changes' ? ' · pediu ajustes' : ''}</small>${esc(m.body)}</div></div>`).join('') || '<p class="demo-note" style="margin:0">Nenhum comentário ainda.</p>'}
    <div style="display:flex;gap:8px"><input class="input" id="newc" placeholder="Escreva um comentário"><button type="button" class="btn soft" data-comment>${icon('send')}Enviar</button></div></div></div>`;
  const art = assets.length ? `<div><label class="f" style="margin-bottom:8px">Arte</label>${clientArt({ ...p, asset_id: assets[0].id, asset_type: assets[0].content_type })}</div>` : '';
  ov.innerHTML = `<aside class="drawer" role="dialog" aria-label="${esc(p.title)}">
    <header><div style="flex:1"><small><i class="cdot" style="background:${esc(p.client_color)}"></i>${esc(p.client_name)}</small><h2>${esc(p.title)}</h2></div>
      <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button></header>
    <form class="body" id="pf">
      <div><label class="f" style="margin-bottom:6px">Etapa</label><div class="flow">${STATUSES.map((s, i) => `<span class="${i < idx ? 'done' : i === idx ? 'on' : ''}">${s.label}</span>`).join('')}</div></div>
      ${p.status === 'aprovacao' ? `<div class="attn wait"><b>Este post está aguardando sua aprovação.</b><div class="quick"><button type="button" class="btn primary sm" data-review="aprovar">${icon('check')}Aprovar</button><button type="button" class="btn line sm" data-showaj>Pedir ajustes</button></div>
        <div data-ajbox hidden style="margin-top:10px;display:flex;flex-direction:column;gap:8px"><textarea class="input" id="ajtext" placeholder="O que você gostaria de mudar?"></textarea><div><button type="button" class="btn purple sm" data-review="ajustes">${icon('send')}Enviar ajustes</button></div></div></div>` : ''}
      ${edit ? `<div class="fields">
        <label class="f full">Ideia<input class="input" name="title" value="${esc(p.title)}" required></label>
        <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}" ${f.id === p.format ? 'selected' : ''}>${f.label}</option>`).join('')}</select></label>
        <label class="f">Data desejada<input class="input" name="publish_at" type="datetime-local" value="${esc(p.publish_at || '')}"></label>
        <div class="full toggles">${PLATFORMS.map((x) => `<label><input type="checkbox" name="platforms" value="${x.id}" ${p.platforms.includes(x.id) ? 'checked' : ''}>${icon(PLATFORM_ICON[x.id])}${x.label}</label>`).join('')}</div>
        <label class="f full">Detalhes<textarea class="input" name="caption" style="min-height:120px">${esc(p.caption || '')}</textarea></label></div>`
      : `<div class="about"><div><small>Publicação</small><p>${esc(fmtDT(p.publish_at))}</p></div><div><small>Formato</small><p>${esc(FORMAT_LABEL[p.format])} · ${p.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(', ')}</p></div>
        ${p.caption ? `<div class="wide"><small>Legenda</small><div class="cap">${esc(p.caption)}</div></div>` : ''}</div>${art}`}
      ${thread}
    </form>
    <footer>${edit ? `<button type="button" class="btn ghost" data-del style="margin-right:auto;color:var(--danger)">${icon('trash')}Excluir</button>` : ''}<button type="button" class="btn soft" data-act="preview" data-id="${p.id}">${icon('eye')}Ver prévia</button><button type="button" class="btn line" data-close>Fechar</button>${edit ? '<button class="btn primary" form="pf">Salvar</button>' : ''}</footer>
  </aside>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === ov || t.closest('[data-close]')) return close();
    try {
      if (t.closest('[data-showaj]')) { ov.querySelector('[data-ajbox]').hidden = false; return ov.querySelector('#ajtext').focus(); }
      const rv = t.closest('[data-review]');
      if (rv) { await review(p.id, rv.dataset.review, ov.querySelector('#ajtext')?.value); return close(); }
      if (t.closest('[data-comment]')) {
        const inp = ov.querySelector('#newc'); if (!inp.value.trim()) return;
        await api('POST', `/api/posts/${p.id}/comments`, { body: inp.value.trim() });
        return openPost(p.id);
      }
      const del = t.closest('[data-del]');
      if (del) {
        if (del.dataset.sure) { await api('DELETE', `/api/posts/${p.id}`); S.posts = S.posts.filter((x) => x.id !== p.id); close(); render(); toast('Ideia excluída'); }
        else { del.dataset.sure = '1'; del.innerHTML = `${icon('trash')}Confirmar exclusão`; }
      }
    } catch (err) { toast(err.message); }
  });
  ov.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!edit) return;
    const f = e.target;
    const body = { title: f.title.value, format: f.format.value, publish_at: f.publish_at.value || null, caption: f.caption.value, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value) };
    try { await patchPost(p.id, body); close(); toast('Ideia salva'); } catch (err) { toast(err.message); }
  });
  document.body.append(ov);
}
async function review(id, action, comment) {
  if (action === 'ajustes' && !String(comment || '').trim()) throw new Error('Descreva os ajustes desejados.');
  const { post } = await api('POST', `/api/posts/${id}/review`, { action, comment: action === 'ajustes' ? comment : undefined });
  S.posts = S.posts.map((x) => (x.id === id ? post : x));
  render();
  toast(action === 'aprovar' ? 'Aprovado! O post foi para Aprovados.' : 'Pedido de ajuste enviado para a equipe.');
}

/** Prévia de como o post fica na rede social (aba por plataforma do post). */
function showPreview(id) {
  const p = S.posts.find((x) => x.id === id);
  if (!p) return;
  const c = client(p.client_id) || { name: p.client_name, color: p.client_color };
  modal({ title: p.title, submit: null, body: `<div data-pv>${previewHtml(p, c)}</div><div class="pv-foot"><span class="demo-note">${esc(STATUS_LABEL[p.status])} · ${esc(fmtDT(p.publish_at))}</span><button type="button" class="btn purple sm" data-openpost>${icon('eye')}Abrir post</button></div>`,
    onReady: (f, close) => f.addEventListener('click', (ev) => {
      const t = ev.target.closest('[data-pvplat]');
      if (t) f.querySelector('[data-pv]').innerHTML = previewHtml(p, c, t.dataset.pvplat);
      if (ev.target.closest('[data-openpost]')) { close(); openPost(p.id); }
    }) });
}

// ---------- Eventos globais ----------
root.addEventListener('click', async (e) => {
  if (e.target.closest('[data-stop]')) return;
  const goEl = e.target.closest('[data-go]');
  if (goEl) { S.filter = goEl.dataset.f || null; return go(goEl.dataset.go); }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act;
  const post = el.dataset.id && S.posts.find((p) => p.id === el.dataset.id);
  try {
    if (a === 'open') return openPost(el.dataset.id);
    if (a === 'preview') return showPreview(el.dataset.id);
    if (a === 'menu') { S.menu = !S.menu; return document.querySelector('.app').classList.toggle('menu', S.menu); }
    if (a === 'logout') { await api('POST', '/api/auth/logout'); S.me = null; location.hash = ''; return renderLogin(); }
    if (a === 'new') return newPost(el.dataset.client || S.clientId);
    if (a === 'dismiss') { S.dismissed.add(el.dataset.id); return render(); }
    if (a === 'allalerts') { S.showAllAlerts = !S.showAllAlerts; return render(); }
    if (a === 'reagendar') return reagendar(post);
    if (a === 'status') { await patchPost(post.id, { status: el.dataset.s }); return toast(`Movido para ${STATUS_LABEL[el.dataset.s]}`); }
    if (a === 'cobrar') {
      const c = client(el.dataset.client || post.client_id);
      return cobrar(S.posts.filter((p) => p.client_id === c.id && p.status === 'aprovacao'), c);
    }
    if (a === 'copylink') return copyText(approvalUrl(client(el.dataset.client).approval_token));
    if (a === 'tab') { S.tab = el.dataset.tab; return render(); }
    if (a === 'filter') { S.filter = el.dataset.f && S.filter !== el.dataset.f ? el.dataset.f : null; return render(); }
    if (a === 'month') {
      const n = +el.dataset.d;
      if (!n) S.month = null;
      else { const [y, m] = monthOf().split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); S.month = d.toISOString().slice(0, 7); }
      return render();
    }
    if (a === 'due') { S.showDue = el.checked; return render(); }
    if (a === 'day') {
      const day = el.dataset.d;
      const list = (S.route === 'calendario' ? calPosts() : S.posts).filter((p) => (p.publish_at || '').startsWith(day) && (S.route !== 'cliente' || groupIds(client(S.clientId)).includes(p.client_id))).sort((x, y) => x.publish_at.localeCompare(y.publish_at));
      return modal({ title: fmtLong(day), submit: null, body: `<div class="list">${list.map((p) => `<div class="list-row" data-pid="${p.id}"><i class="cdot" style="background:${esc(p.client_color)}"></i><div class="t"><b>${esc(p.title)}</b><small>${esc(p.client_name)} · ${esc(p.publish_at.slice(11, 16))}</small></div>${tag(primaryAlert(p, S.today))}</div>`).join('')}</div>`,
        onReady: (f, close) => f.addEventListener('click', (ev) => { const r = ev.target.closest('[data-pid]'); if (r) { close(); openPost(r.dataset.pid); } }) });
    }
    if (a === 'cardfilter') { S.cardFilter = el.dataset.f; return render(); }
    if (a === 'calview') { S.calView = el.dataset.v; return render(); }
    if (a === 'calcli') { const id = el.dataset.id; if (!id) S.calSel.clear(); else if (S.calSel.has(id)) S.calSel.delete(id); else S.calSel.add(id); return render(); }
    if (a === 'daytab') { S.dayTab = el.dataset.t; return render(); }
    if (a === 'dayof') { S.dayUser = el.dataset.id; S.dayTab = 'hoje'; return go('meudia'); }
    if (a === 'brandedit') return brandForm(client(el.dataset.client));
    if (a === 'tplnew') return templateForm(el.dataset.client);
    if (a === 'tpluse') return newPost(el.dataset.client, el.dataset.id);
    if (a === 'tpldel') { if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Confirmar'; return; } await api('DELETE', `/api/templates/${el.dataset.id}`); S.templates = S.templates.filter((t) => t.id !== el.dataset.id); toast('Modelo excluído'); return render(); }
    if (a === 'bfdel') { if (!el.dataset.sure) { el.dataset.sure = '1'; el.title = 'Clique de novo para excluir'; el.classList.add('sure'); return; } await api('DELETE', `/api/brand-files/${el.dataset.id}`); delete S.brandFiles[S.clientId]; toast('Arquivo excluído'); return render(); }
    if (a === 'copyhex') return copyText(el.dataset.hex);
    if (a === 'aprovar') return await review(el.dataset.id, 'aprovar');
    if (a === 'ajustes') { const f = root.querySelector(`[data-ajform="${el.dataset.id}"]`); f.hidden = false; return f.comment.focus(); }
    if (a === 'cell') {
      const c = client(el.dataset.client); const d = el.dataset.d;
      const list = deadlineItems(matrixPosts(c, !!el.dataset.own).filter((p) => p.status !== 'publicado')).filter((i) => (d === 'late' ? i.date < S.today : i.date === d));
      return modal({ title: `${c.name} · ${d === 'late' ? 'Atrasados' : fmtLong(d)}`, submit: null, wide: true, body: `<div class="list">${list.map((i) => itemRow(i, isSub(c) ? false : subsOf(c.id).length > 0).replace('data-act="open"', 'data-pid')).join('')}</div>`,
        onReady: (f, close) => f.addEventListener('click', (ev) => { const r = ev.target.closest('[data-pid]'); if (r) { close(); openPost(r.dataset.id); } }) });
    }
    if (a === 'user') return userForm(el.dataset.id && user(el.dataset.id));
    if (a === 'clientuser') return userForm(null, { kind: 'cliente', clientIds: el.dataset.client ? [el.dataset.client] : [] });
    if (a === 'client') return clientForm(el.dataset.id && client(el.dataset.id), el.dataset.parent);
  } catch (err) { toast(err.message); }
});
root.addEventListener('submit', async (e) => {
  const af = e.target.closest('[data-ajform]');
  const ef = e.target.closest('[data-edform]');
  if (!af && !ef) return;
  e.preventDefault();
  try {
    if (af) await review(af.dataset.ajform, 'ajustes', af.comment.value);
    else {
      const f = ef;
      const body = { pilares: f.pilares.value.split(',').map((x) => x.trim()).filter(Boolean), tom: f.tom.value, publico: f.publico.value, hashtags: f.hashtags.value,
        frequencia: Object.fromEntries(PLATFORMS.map((p) => [p.id, Number(f['f_' + p.id].value) || 0])) };
      const { editorial } = await api('PUT', `/api/clients/${ef.dataset.edform}/editorial`, body);
      const c = client(ef.dataset.edform); c.editorial = editorial; toast('Linha editorial salva'); render();
    }
  } catch (err) { toast(err.message); }
});
root.addEventListener('change', async (e) => {
  if (e.target.matches('[data-dayuser]')) { S.dayUser = e.target.value; return render(); }
  const up = e.target.closest('[data-brandup]');
  if (up && up.files[0]) {
    const fd = new FormData(); fd.append('file', up.files[0]); fd.append('kind', up.dataset.brandup);
    try { toast('Enviando…'); await api('POST', `/api/clients/${S.clientId}/brand-files`, fd); delete S.brandFiles[S.clientId]; toast('Arquivo enviado'); render(); } catch (err) { toast(err.message); }
  }
});
root.addEventListener('input', (e) => {
  if (e.target.id !== 'cq') return;
  S.q = e.target.value;
  const pos = e.target.selectionStart;
  render();
  const inp = document.getElementById('cq'); inp?.focus(); try { inp?.setSelectionRange(pos, pos); } catch {}
});
root.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('.ccard')) { S.filter = null; go(e.target.dataset.go); }
});
// Botões de ação dentro da gaveta e de modais (fora do #root)
document.addEventListener('click', (e) => {
  if (root.contains(e.target)) return;
  const el = e.target.closest('.drawer [data-act]');
  if (!el) return;
  const post = S.posts.find((p) => p.id === el.dataset.id);
  document.querySelector('.overlay')?.remove();
  if (el.dataset.act === 'cobrar') { const c = client(post.client_id); cobrar(S.posts.filter((p) => p.client_id === c.id && p.status === 'aprovacao'), c); }
  else if (el.dataset.act === 'reagendar') reagendar(post);
  else if (el.dataset.act === 'status') patchPost(post.id, { status: el.dataset.s }).then(() => toast(`Movido para ${STATUS_LABEL[el.dataset.s]}`));
  else if (el.dataset.act === 'open') openPost(post.id);
  else if (el.dataset.act === 'preview') showPreview(post.id);
});

// Arrastar e soltar no Kanban (mouse e toque). O próprio card vira o marcador de onde ele vai cair.
let drag = null;
let swallowClick = false;
function dragStart() {
  const d = drag;
  d.on = true;
  const r = d.card.getBoundingClientRect();
  d.dx = d.x - r.left; d.dy = d.y - r.top;
  d.ghost = d.card.cloneNode(true);
  d.ghost.classList.add('drag-ghost'); d.ghost.style.width = `${r.width}px`;
  document.body.append(d.ghost);
  d.card.classList.add('dragging');
  document.body.classList.add('is-dragging');
  navigator.vibrate?.(8);
  dragMove(d.x, d.y);
}
function dragMove(x, y) {
  const d = drag;
  d.x = x; d.y = y;
  d.ghost.style.transform = `translate(${x - d.dx}px, ${y - d.dy}px) rotate(2deg)`;
  const board = document.getElementById('board');
  if (board) { const b = board.getBoundingClientRect(); if (x < b.left + 50) board.scrollLeft -= 14; else if (x > b.right - 50) board.scrollLeft += 14; }
  if (y < 60) window.scrollBy(0, -12); else if (y > innerHeight - 60) window.scrollBy(0, 12);
  const col = document.elementFromPoint(x, y)?.closest('.board .col');
  document.querySelectorAll('.col.drop').forEach((c) => c !== col && c.classList.remove('drop'));
  if (!col) return;
  col.classList.add('drop');
  const body = col.querySelector('.col-body');
  const before = [...body.querySelectorAll('.pcard')].find((c) => c !== d.card && y < c.getBoundingClientRect().top + c.offsetHeight / 2);
  const anchor = before || body.querySelector('.col-add');
  if (anchor ? d.card.nextElementSibling !== anchor || d.card.parentElement !== body : d.card.parentElement !== body || d.card.nextElementSibling) body.insertBefore(d.card, anchor || null);
}
async function dragEnd(cancel) {
  const d = drag; drag = null;
  clearTimeout(d?.timer);
  if (!d?.on) return;
  swallowClick = true; setTimeout(() => { swallowClick = false; }, 50);
  d.ghost.remove(); d.card.classList.remove('dragging'); document.body.classList.remove('is-dragging');
  document.querySelectorAll('.col.drop').forEach((c) => c.classList.remove('drop'));
  const col = d.card.closest('.col');
  const p = S.posts.find((x) => x.id === d.id);
  if (cancel || !col || !p) return render();
  const pos = (el) => (el?.classList.contains('pcard') ? Number(el.dataset.pos) : null);
  const prev = pos(d.card.previousElementSibling); const next = pos(d.card.nextElementSibling);
  const position = prev !== null && next !== null ? (prev + next) / 2 : prev !== null ? prev + 1 : next !== null ? next - 1 : 0;
  const status = col.dataset.status;
  if (status === p.status && position === Number(p.position)) return render();
  try {
    const np = await patchPost(p.id, status !== p.status ? { status, position } : { position });
    if (status !== p.status) toast(`Movido para ${STATUS_LABEL[status]}${np.assignee_name ? ` · agora com ${np.assignee_name.split(' ')[0]}` : ''}`);
  } catch (err) { toast(err.message); render(); }
}
root.addEventListener('pointerdown', (e) => {
  if (isClient() || e.button !== 0 || drag) return;
  const card = e.target.closest('.board .pcard');
  if (!card || e.target.closest('button,a,input,select,textarea')) return;
  drag = { card, id: card.dataset.id, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', on: false };
  // No toque, segurar um instante inicia o arrasto (assim o dedo ainda rola a tela normalmente)
  if (drag.touch) drag.timer = setTimeout(() => drag && !drag.on && dragStart(), 260);
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (drag.on) return dragMove(e.clientX, e.clientY);
  const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6;
  if (far && drag.touch) { clearTimeout(drag.timer); drag = null; return; }
  if (far) { drag.x = e.clientX; drag.y = e.clientY; dragStart(); }
});
document.addEventListener('pointerup', () => drag && dragEnd(false));
document.addEventListener('pointercancel', () => drag && (drag.on ? dragEnd(true) : (clearTimeout(drag.timer), (drag = null))));
document.addEventListener('touchmove', (e) => { if (drag?.on) { e.preventDefault(); const t = e.touches[0]; if (t) dragMove(t.clientX, t.clientY); } }, { passive: false });
document.addEventListener('touchend', () => drag?.on && dragEnd(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag?.on) dragEnd(true); });
root.addEventListener('contextmenu', (e) => { if (drag || e.target.closest('.board.dnd .pcard')) e.preventDefault(); });
root.addEventListener('click', (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);

// ---------- Página pública de aprovação ----------
function artPreview(p, token, color) {
  if (!p.asset_id || DEMO) return `<div class="ph" style="background:${esc(color)}">${esc(p.title)}</div>`;
  const url = `/api/public/aprovacao/${esc(token)}/arquivo/${esc(p.asset_id)}`;
  const type = p.asset_type || 'image/';
  if (type.startsWith('video/')) return `<div class="art-full"><video src="${url}" controls playsinline preload="metadata"></video></div>`;
  if (type.startsWith('image/')) return `<a class="art-full" href="${url}" target="_blank" rel="noopener" title="Ver em tamanho real"><img src="${url}" alt="Arte: ${esc(p.title)}" loading="lazy"></a>`;
  return `<a class="art-full art-file" href="${url}" target="_blank" rel="noopener">${icon('img')}Abrir arquivo da arte</a>`;
}
async function renderApproval(token) {
  let data;
  try { data = await api('GET', `/api/public/aprovacao/${token}`); }
  catch (e) { root.innerHTML = `<div class="auth"><div class="box"><img src="${LOGO}" alt="TARG"><h1>Link indisponível</h1><p>${esc(e.message)}</p></div></div>`; return; }
  const done = {};
  const draw = () => {
    root.innerHTML = `<div class="pub"><div class="pub-head"><img src="${LOGO}" alt="TARG Studio de Ideias"><div style="flex:1"><h1 style="margin:0;font-size:clamp(24px,4vw,32px);letter-spacing:-.02em">Aprovação de conteúdo</h1><p style="margin:4px 0 0;color:var(--muted)">${esc(data.client.name)} · ${data.posts.length} ${data.posts.length === 1 ? 'post aguardando' : 'posts aguardando'} sua resposta</p></div>
      ${S.me ? `<a class="btn line" href="#inicio">${icon('left')}Voltar ao sistema</a>` : ''}</div>
      ${data.posts.length ? '' : `<div class="empty-ok">${icon('checkc')}Tudo em dia! Nenhum post aguardando aprovação.</div>`}
      ${data.posts.map((p) => `<article class="pub-card">
        ${artPreview(p, token, data.client.color)}
        <div><h3>${esc(p.title)}</h3><div style="display:flex;gap:10px;flex-wrap:wrap;color:var(--muted);font-size:14px"><span>${icon('cal')} ${esc(fmtDT(p.publish_at))}</span><span>${esc(FORMAT_LABEL[p.format])}</span><span class="plat">${p.platforms.map((x) => icon(PLATFORM_ICON[x])).join('')}</span></div>
          ${p.caption ? `<div class="cap">${esc(p.caption)}</div>` : ''}
          ${done[p.id] ? `<div class="done-note" style="background:var(--${done[p.id] === 'aprovar' ? 'ok' : 'warn'}-soft);color:var(--${done[p.id] === 'aprovar' ? 'ok' : 'warn'})">${done[p.id] === 'aprovar' ? 'Aprovado. Obrigado!' : 'Pedido de ajuste enviado para a equipe.'}</div>` : `
          <div class="acts"><button class="btn primary" data-ap="${p.id}">${icon('check')}Aprovar</button><button class="btn line" data-aj="${p.id}">Pedir ajustes</button></div>
          <form data-form="${p.id}" hidden style="margin-top:10px;display:flex;flex-direction:column;gap:8px"><textarea class="input" name="comment" placeholder="O que você gostaria de mudar?" required></textarea><div class="acts"><button class="btn purple">${icon('send')}Enviar ajustes</button></div></form>`}
        </div></article>`).join('')}
      <p class="demo-note" style="text-align:center">TARG Studio de Ideias</p></div>`;
  };
  draw();
  root.onclick = async (e) => {
    const ap = e.target.closest('[data-ap]');
    const aj = e.target.closest('[data-aj]');
    if (ap) { try { await api('POST', `/api/public/aprovacao/${token}/posts/${ap.dataset.ap}`, { action: 'aprovar' }); done[ap.dataset.ap] = 'aprovar'; if (S.me) await loadPosts(); draw(); } catch (err) { toast(err.message); } }
    if (aj) root.querySelector(`[data-form="${aj.dataset.aj}"]`).hidden = false;
  };
  root.onsubmit = async (e) => {
    const f = e.target.closest('[data-form]'); if (!f) return;
    e.preventDefault();
    try { await api('POST', `/api/public/aprovacao/${token}/posts/${f.dataset.form}`, { action: 'ajustes', comment: f.comment.value }); done[f.dataset.form] = 'ajustes'; if (S.me) await loadPosts(); draw(); } catch (err) { toast(err.message); }
  };
}
window.addEventListener('hashchange', () => { if (parseRoute().name !== 'aprovar') { root.onclick = null; root.onsubmit = null; } });

boot();
