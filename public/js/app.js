import { api, approvalUrl, DEMO } from './api.js';
import { STATUSES, STATUS_LABEL, PLATFORMS, FORMATS, ALERT_FILTERS, postAlerts, primaryAlert, actionableAlerts, matchesFilter, dayDiff, todayIn } from './deadlines.js';
import { esc, icon, PLATFORM_ICON, avatar, fmtLong, fmtShort, fmtDT, monthTitle, WEEKDAYS, wdShort, addDays, ago, tag, toast, copyText, modal } from './ui.js';

const LOGO = window.TARG_LOGO || '/img/logo-targ.png';
const root = document.getElementById('root');
const S = { me: null, clients: [], users: [], members: [], posts: [], today: todayIn(), route: 'inicio', clientId: null, tab: 'kanban',
  month: null, filter: null, showDue: true, dismissed: new Set(), showAllAlerts: false, menu: false };
const STATUS_COLOR = { ideia: '#b9aec6', briefing: '#9b84b8', design: '#7a55a3', revisao: '#532c79', aprovacao: '#cd8737', agendado: '#2a63c4', publicado: '#22835a' };
const FORMAT_LABEL = Object.fromEntries(FORMATS.map((f) => [f.id, f.label]));
const client = (id) => S.clients.find((c) => c.id === id);
// Grupos: subempresas apontam para o grupo por parent_id (um nível só)
const subsOf = (id) => S.clients.filter((c) => c.parent_id === id);
const groupIds = (c) => [c.id, ...subsOf(c.id).map((k) => k.id)];
const isSub = (c) => !!(c.parent_id && client(c.parent_id));
// Lista em ordem: cada grupo seguido das suas subempresas
const clientTree = () => S.clients.filter((c) => !isSub(c)).flatMap((c) => [{ c, sub: false }, ...subsOf(c.id).map((k) => ({ c: k, sub: true }))]);
const user = (id) => S.users.find((u) => u.id === id);
const isAdmin = () => S.me?.role === 'admin';

// ---------- Inicialização e rotas ----------
function parseRoute() {
  const path = location.pathname.match(/^\/aprovar\/([\w-]+)/);
  if (path) return { name: 'aprovar', arg: path[1] };
  const h = location.hash.replace(/^#/, '') || 'inicio';
  if (h.startsWith('aprovar-')) return { name: 'aprovar', arg: h.slice(8) };
  if (h.startsWith('cliente-')) {
    const m = h.slice(8).match(/^(.*?)(?:-(kanban|calendario|lista))?$/);
    return { name: 'cliente', arg: m[1], tab: m[2] };
  }
  return { name: h };
}

async function boot() {
  const r = parseRoute();
  if (r.name === 'aprovar') return renderApproval(r.arg);
  try {
    const b = await api('GET', '/api/bootstrap');
    Object.assign(S, { me: b.user, clients: b.clients, users: b.users, members: b.members || [], today: b.today || S.today });
    await loadPosts();
    route();
  } catch (e) {
    if (e.status === 401) renderLogin(); else root.innerHTML = `<div class="auth"><div class="box"><p class="err">${esc(e.message)}</p></div></div>`;
  }
}
async function loadPosts() { S.posts = (await api('GET', '/api/posts')).posts; }

function route() {
  const r = parseRoute();
  if (r.name === 'aprovar') return renderApproval(r.arg);
  if (!S.me) return renderLogin();
  S.route = r.name; S.menu = false;
  if (r.name === 'cliente') { if (S.clientId !== r.arg) S.filter = null; S.clientId = r.arg; if (r.tab) S.tab = r.tab; }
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
    ${DEMO ? '<p class="demo-note">Prévia com dados de exemplo. Clique em Entrar.</p>' : ''}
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
  const navItem = (h, ic, label, count, soft) => `<a href="#${h}" class="${S.route === h ? 'on' : ''}">${icon(ic)}<span class="t">${label}</span>${count ? `<span class="count${soft ? ' soft' : ''}">${count}</span>` : ''}</a>`;
  const clientsNav = clientTree().map(({ c, sub }) => {
    const ids = sub ? [c.id] : groupIds(c);
    const n = actionableAlerts(open.filter((p) => ids.includes(p.client_id)), S.today).filter((x) => x.alert.tone === 'danger').length;
    return `<a href="#cliente-${esc(c.id)}" class="${sub ? 'sub ' : ''}${S.route === 'cliente' && S.clientId === c.id ? 'on' : ''}"><i class="dot" style="background:${esc(c.color)}"></i><span class="t">${esc(c.name)}</span>${n ? `<span class="count">${n}</span>` : ''}</a>`;
  }).join('');
  root.innerHTML = `<div class="app${S.menu ? ' menu' : ''}">
    <aside class="side" aria-label="Menu">
      <div class="brand"><img src="${LOGO}" alt="TARG"><div><b>TARG Studio</b><small>Gestão de conteúdo</small></div></div>
      <nav class="nav">
        ${navItem('inicio', 'chart', 'Visão geral')}
        ${navItem('calendario', 'cal', 'Calendário', urgent)}
        ${navItem('aprovacoes', 'checkc', 'Aprovações', waiting, true)}
        <h6>Clientes</h6>${clientsNav || '<p class="demo-note" style="padding:0 12px">Nenhum cliente ainda.</p>'}
        ${isAdmin() ? `<h6>Administração</h6>${navItem('clientes', 'brief', 'Clientes')}${navItem('equipe', 'users', 'Equipe')}` : ''}
      </nav>
      <div class="side-foot">${avatar(S.me.name, S.me.color)}<div><b>${esc(S.me.name)}</b><br><small>${isAdmin() ? 'Administrador' : 'Usuário'}</small></div>
        <button class="icon-btn" data-act="logout" title="Sair" aria-label="Sair">${icon('out')}</button></div>
    </aside>
    <div class="main">
      <div class="mobilebar"><button class="icon-btn" data-act="menu" aria-label="Abrir menu">${icon('menu')}</button><img src="${LOGO}" alt="TARG"><span class="sp"></span>${urgent ? `<span class="count">${urgent}</span>` : ''}</div>
      <header class="top"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${right}</header>
      <main class="content">${content}</main>
    </div></div>`;
}
const datePill = () => `<div class="datepill">${icon('cal')}${fmtLong(S.today)}</div>`;

function render() {
  const views = { inicio: viewHome, calendario: viewCalendarAll, aprovacoes: viewApprovals, cliente: viewClient, equipe: viewTeam, clientes: viewClientsAdmin };
  (views[S.route] || viewHome)();
}

// ---------- Faixa de avisos acionáveis ----------
const ACTION_BTN = {
  cobrar: (p) => `<button class="btn primary sm" data-act="cobrar" data-id="${p.id}">${icon('wa')}Cobrar aprovação</button>`,
  abrir: (p) => `<button class="btn purple sm" data-act="open" data-id="${p.id}">${icon('eye')}Abrir post</button>`,
  reagendar: (p) => `<button class="btn soft sm" data-act="reagendar" data-id="${p.id}">${icon('repeat')}Reagendar</button>`,
  publicado: (p) => `<button class="btn primary sm" data-act="status" data-s="publicado" data-id="${p.id}">${icon('check')}Marcar publicado</button>`,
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

// ---------- Visão geral ----------
function viewHome() {
  const posts = S.posts;
  const open = posts.filter((p) => p.status !== 'publicado');
  const inDays = (p, a, b) => p.publish_at && dayDiff(S.today, p.publish_at.slice(0, 10)) >= a && dayDiff(S.today, p.publish_at.slice(0, 10)) <= b;
  const week = posts.filter((p) => inDays(p, 0, 6)).length;
  const waiting = open.filter((p) => p.status === 'aprovacao').length;
  const late = actionableAlerts(open, S.today).filter((x) => x.alert.tone === 'danger').length;
  const published = posts.filter((p) => p.status === 'publicado' && inDays(p, -30, 0)).length;
  const next = posts.filter((p) => p.status !== 'publicado' && inDays(p, 0, 7)).sort((a, b) => a.publish_at.localeCompare(b.publish_at)).slice(0, 7);

  const groups = [
    { label: 'Produção', ids: ['ideia', 'briefing', 'design', 'revisao'], color: '#7a55a3' },
    { label: 'Com o cliente', ids: ['aprovacao'], color: '#cd8737' },
    { label: 'Agendado', ids: ['agendado'], color: '#2a63c4' },
  ];
  const people = S.users.filter((u) => u.active).map((u) => ({ u, mine: open.filter((p) => p.assignee_id === u.id) }));
  const max = Math.max(1, ...people.map((x) => x.mine.length));
  const unassigned = open.filter((p) => !p.assignee_id).length;

  shell(`Olá, ${esc(S.me.name.split(' ')[0])}!`, 'Aqui está o resumo do seu dia', `
    ${noticeStrip(open)}
    <div class="sec-head"><div><h2>Visão geral</h2><p>Prazos, aprovações e carga da equipe em todos os clientes.</p></div>
      <div class="acts"><a class="btn soft" href="#calendario">${icon('cal')}Abrir calendário</a><button class="btn primary" data-act="new">${icon('plus')}Novo post</button></div></div>
    <div class="kpis">
      <button class="kpi" data-go="calendario"><span>Publicações nos próximos 7 dias</span><b>${week}</b></button>
      <button class="kpi wait" data-go="aprovacoes"><span>Aguardando aprovação</span><b>${waiting}</b></button>
      <button class="kpi alert" data-go="calendario" data-f="atrasados"><span>Atrasados ou no limite</span><b>${late}</b></button>
      <button class="kpi ok" data-go="calendario" data-f="ok"><span>Publicados nos últimos 30 dias</span><b>${published}</b></button>
    </div>
    <div class="grid2">
      <section class="card"><h3>Próximas publicações</h3><div class="list">${next.map((p) => `
        <div class="list-row" data-act="open" data-id="${p.id}"><div class="when"><b>${+p.publish_at.slice(8, 10)}</b><small>${wdShort(p.publish_at)} ${esc(p.publish_at.slice(11, 16))}</small></div>
        <i class="cdot" style="background:${esc(p.client_color)}"></i><div class="t"><b>${esc(p.title)}</b><small>${esc(p.client_name)} · ${esc(FORMAT_LABEL[p.format])}</small></div>${tag(primaryAlert(p, S.today))}</div>`).join('') || '<p class="demo-note">Nada programado para os próximos 7 dias.</p>'}</div></section>
      <section class="card"><h3>Carga da equipe</h3>
        ${people.map(({ u, mine }) => `<div class="load-row"><div class="who">${avatar(u.name, u.color, true)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u.name.split(' ')[0])}</span></div>
          <div class="bar" style="width:${Math.max(4, (mine.length / max) * 100)}%">${groups.map((g) => { const n = mine.filter((p) => g.ids.includes(p.status)).length; return n ? `<i style="width:${(n / Math.max(1, mine.length)) * 100}%;background:${g.color}" title="${g.label}: ${n}"></i>` : ''; }).join('')}</div>
          <b style="text-align:right;font-variant-numeric:tabular-nums">${mine.length}</b></div>`).join('')}
        <div class="legend">${groups.map((g) => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join('')}</div>
        ${unassigned ? `<p style="margin:12px 0 0">${tag({ tone: 'muted', label: `${unassigned} ${unassigned === 1 ? 'post sem responsável' : 'posts sem responsável'}` })}</p>` : ''}
      </section>
    </div>`, datePill());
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

function viewCalendarAll() {
  const open = S.posts.filter((p) => p.status !== 'publicado');
  shell('Calendário de postagens', 'Todos os clientes, com etiquetas de prazo', `${noticeStrip(open, { limit: 2 })}${calendar(S.posts, { showClient: true })}`,
    `<button class="btn primary" data-act="new">${icon('plus')}Novo post</button>`);
}

// ---------- Workspace do cliente ----------
function viewClient() {
  const c = client(S.clientId);
  if (!c) { shell('Cliente não encontrado', '', `<p>Este cliente não existe ou você não tem acesso.</p>`); return; }
  const subs = subsOf(c.id);
  const ids = groupIds(c);
  const posts = S.posts.filter((p) => ids.includes(p.client_id));
  const tabs = [['kanban', 'board', 'Kanban'], ['calendario', 'cal', 'Calendário'], ['lista', 'list', 'Lista']];
  let body = '';
  if (S.tab === 'kanban') body = kanban(posts);
  else if (S.tab === 'calendario') body = calendar(posts, { showClient: subs.length > 0 });
  else body = listView(posts);
  const parent = isSub(c) && client(c.parent_id);
  const handles = [parent && `<span><a href="#cliente-${esc(parent.id)}">${esc(parent.name)}</a></span>`, c.instagram && `<span>${icon('ig')}${esc(c.instagram)}</span>`, c.linkedin && `<span>${icon('li')}${esc(c.linkedin)}</span>`].filter(Boolean).join('');
  const subsBar = subs.length ? `<div class="subs-bar"><span>Subempresas</span>${subs.map((k) => `<a href="#cliente-${esc(k.id)}"><i class="cdot" style="background:${esc(k.color)}"></i>${esc(k.name)}</a>`).join('')}</div>` : '';
  shell(`<span class="ws-head"><span class="ws-logo" style="background:${esc(c.color)}">${esc(c.name[0])}</span><span>${esc(c.name)}<div class="handles">${handles}</div></span></span>`, '', `
    ${subsBar}${noticeStrip(posts.filter((p) => p.status !== 'publicado'), { limit: 4 })}
    <div class="toolbar"><div class="tabs" role="tablist">${tabs.map(([id, ic, l]) => `<button role="tab" class="${S.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}" aria-selected="${S.tab === id}">${icon(ic)}${l}</button>`).join('')}</div>
      <span class="grow"></span>
      <a class="btn line" href="#aprovar-${esc(c.approval_token)}" title="Ver a página que o cliente recebe">${icon('eye')}Ver como cliente</a>
      <button class="btn soft" data-act="copylink" data-client="${c.id}">${icon('link')}Link de aprovação</button>
      ${isAdmin() && !parent ? `<button class="btn line" data-act="client" data-parent="${c.id}">${icon('plus')}Subempresa</button>` : ''}
      <button class="btn primary" data-act="new" data-client="${c.id}">${icon('plus')}Novo post</button></div>
    ${body}`);
}

function postCard(p) {
  const alerts = postAlerts(p, S.today).filter((a) => a.tone !== 'ok' || p.status === 'publicado' || p.status === 'agendado');
  return `<article class="pcard" draggable="true" data-id="${p.id}" data-act="open" style="--cc:${esc(p.client_color)}">
    <div class="row"><span class="fmt">${esc(FORMAT_LABEL[p.format])}</span><span class="plat">${p.platforms.map((x) => icon(PLATFORM_ICON[x])).join('')}</span></div>
    <div class="title">${esc(p.title)}</div>
    ${S.route === 'cliente' && p.client_id !== S.clientId ? `<div class="row"><small class="sub-name"><i class="cdot" style="background:${esc(p.client_color)}"></i>${esc(p.client_name)}</small></div>` : ''}
    ${alerts.length ? `<div class="row">${alerts.slice(0, 2).map((a) => tag(a)).join('')}</div>` : ''}
    <div class="meta">${icon('cal')}<span>${esc(fmtDT(p.publish_at))}</span><span class="sp"></span>${p.comment_count ? `<span>${icon('msg')}${p.comment_count}</span>` : ''}${avatar(p.assignee_name, p.assignee_color, true)}</div>
  </article>`;
}
function kanban(posts) {
  return `<div class="board" id="board">${STATUSES.map((s) => {
    const list = posts.filter((p) => p.status === s.id).sort((a, b) => (a.publish_at || '9').localeCompare(b.publish_at || '9'));
    return `<section class="col" data-status="${s.id}"><div class="col-head"><i style="background:${STATUS_COLOR[s.id]}"></i>${s.label}<span class="n">${list.length}</span></div>
      <div class="col-body">${list.map(postCard).join('')}${s.id === 'ideia' ? `<button class="btn ghost sm" data-act="new" data-client="${S.clientId}">${icon('plus')}Adicionar ideia</button>` : ''}</div></section>`;
  }).join('')}</div>`;
}
function listView(posts) {
  const rows = [...posts].sort((a, b) => (a.publish_at || '9').localeCompare(b.publish_at || '9'));
  return `<div class="tbl-wrap"><table><thead><tr><th>Post</th><th>Status</th><th>Prazo da etapa</th><th>Publicação</th><th>Etiqueta</th><th>Responsável</th></tr></thead><tbody>
    ${rows.map((p) => `<tr class="click" data-act="open" data-id="${p.id}"><td><b>${esc(p.title)}</b><br><small class="demo-note">${esc(FORMAT_LABEL[p.format])} · ${p.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(', ')}</small></td>
    <td>${esc(STATUS_LABEL[p.status])}</td><td style="white-space:nowrap">${esc(fmtShort(p.due_at))}</td><td style="white-space:nowrap">${esc(fmtDT(p.publish_at))}</td><td>${tag(primaryAlert(p, S.today))}</td><td>${avatar(p.assignee_name, p.assignee_color, true)} ${esc(p.assignee_name || '')}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- Aprovações ----------
function viewApprovals() {
  const waiting = S.posts.filter((p) => p.status === 'aprovacao');
  const groups = S.clients.map((c) => ({ c, list: waiting.filter((p) => p.client_id === c.id) })).filter((g) => g.list.length);
  shell('Aprovações', 'Posts que estão com o cliente. Cobre quem está demorando.', groups.length ? groups.map(({ c, list }) => `
    <section class="card"><div class="sec-head" style="margin-bottom:10px"><h3 style="margin:0;display:flex;gap:10px;align-items:center"><i class="cdot" style="background:${esc(c.color)}"></i>${esc(c.name)}</h3>
      <div class="acts"><button class="btn soft sm" data-act="copylink" data-client="${c.id}">${icon('link')}Copiar link</button><button class="btn primary sm" data-act="cobrar" data-client="${c.id}">${icon('wa')}Cobrar ${list.length} ${list.length === 1 ? 'post' : 'posts'}</button></div></div>
      <div class="list">${list.map((p) => `<div class="list-row" data-act="open" data-id="${p.id}"><div class="t"><b>${esc(p.title)}</b><small>Enviado ${esc(ago(p.approval_requested_at))} · publica ${esc(fmtDT(p.publish_at))}</small></div>${postAlerts(p, S.today).slice(0, 2).map((a) => tag(a)).join(' ')}</div>`).join('')}</div>
    </section>`).join('') : `<div class="empty-ok">${icon('checkc')}Nenhum post aguardando o cliente.</div>`);
}

// ---------- Admin: equipe e clientes ----------
function viewTeam() {
  if (!isAdmin()) return go('inicio');
  const cl = (uid) => S.members.filter((m) => m.user_id === uid).map((m) => client(m.client_id)?.name).filter(Boolean);
  shell('Equipe', 'Quem acessa o sistema e quais clientes cada pessoa enxerga.', `
    <div class="sec-head"><div></div><div class="acts"><button class="btn primary" data-act="user">${icon('plus')}Novo usuário</button></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Papel</th><th>Clientes</th><th>Em aberto</th></tr></thead><tbody>
    ${S.users.map((u) => `<tr class="click" data-act="user" data-id="${u.id}" style="${u.active ? '' : 'opacity:.5'}"><td><span style="display:flex;gap:10px;align-items:center">${avatar(u.name, u.color)}<span><b>${esc(u.name)}</b><br><small class="demo-note">${esc(u.email)}${u.job_title ? ' · ' + esc(u.job_title) : ''}</small></span></span></td>
      <td><span class="role ${u.role}">${u.role === 'admin' ? 'Administrador' : 'Usuário'}</span></td>
      <td>${u.role === 'admin' ? '<span class="demo-note">Todos</span>' : esc(cl(u.id).join(', ') || '—')}</td>
      <td style="font-variant-numeric:tabular-nums">${S.posts.filter((p) => p.assignee_id === u.id && p.status !== 'publicado').length}</td></tr>`).join('')}
    </tbody></table></div>`);
}
function viewClientsAdmin() {
  if (!isAdmin()) return go('inicio');
  shell('Clientes', 'Cada cliente tem seu workspace, calendário e link de aprovação.', `
    <div class="sec-head"><div></div><div class="acts"><button class="btn primary" data-act="client">${icon('plus')}Novo cliente</button></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Redes</th><th>Equipe</th><th>Em aberto</th><th></th></tr></thead><tbody>
    ${clientTree().map(({ c, sub }) => `<tr class="${sub ? 'sub-row' : ''}"><td><span style="display:flex;gap:10px;align-items:center${sub ? ';padding-left:28px' : ''}"><span class="ws-logo" style="width:36px;height:36px;font-size:15px;border-radius:10px;background:${esc(c.color)}">${esc(c.name[0])}</span><a href="#cliente-${esc(c.id)}"><b>${esc(c.name)}</b></a>${!sub && subsOf(c.id).length ? `<small class="demo-note">Grupo · ${subsOf(c.id).length} ${subsOf(c.id).length === 1 ? 'subempresa' : 'subempresas'}</small>` : ''}</span></td>
      <td><small>${[c.instagram, c.linkedin].filter(Boolean).map(esc).join('<br>') || '—'}</small></td>
      <td>${S.members.filter((m) => m.client_id === c.id).map((m) => user(m.user_id)).filter(Boolean).map((u) => avatar(u.name, u.color, true)).join(' ')}</td>
      <td style="font-variant-numeric:tabular-nums">${S.posts.filter((p) => p.client_id === c.id && p.status !== 'publicado').length}</td>
      <td style="white-space:nowrap"><button class="btn soft sm" data-act="copylink" data-client="${c.id}">${icon('link')}Link</button> <button class="btn line sm" data-act="client" data-id="${c.id}">Editar</button></td></tr>`).join('')}
    </tbody></table></div>`);
}

function userForm(u) {
  const mine = new Set(S.members.filter((m) => m.user_id === u?.id).map((m) => m.client_id));
  modal({ title: u ? 'Editar usuário' : 'Novo usuário', wide: true, body: `<div class="fields">
    <label class="f">Nome<input class="input" name="name" required value="${esc(u?.name)}"></label>
    <label class="f">E-mail<input class="input" name="email" type="email" required value="${esc(u?.email)}"></label>
    <label class="f">Função<input class="input" name="job_title" placeholder="Design, Social media…" value="${esc(u?.job_title)}"></label>
    <label class="f">Papel<select class="input" name="role"><option value="member">Usuário</option><option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
    <label class="f">${u ? 'Nova senha (opcional)' : 'Senha inicial'}<input class="input" name="password" type="password" minlength="8" ${u ? '' : 'required'} autocomplete="new-password"></label>
    <label class="f">Cor<input class="input" name="color" type="color" value="${esc(u?.color || '#532c79')}" style="padding:4px"></label>
    <div class="full"><label class="f">Clientes que esta pessoa enxerga (administradores veem todos)</label><div class="toggles" style="margin-top:6px">${clientTree().map(({ c, sub }) => `<label><input type="checkbox" name="client_ids" value="${c.id}" ${mine.has(c.id) ? 'checked' : ''}>${sub ? '↳ ' : ''}${esc(c.name)}</label>`).join('')}</div></div>
    ${u && u.id !== S.me.id ? `<label class="toggles full"><label><input type="checkbox" name="active" ${u.active ? 'checked' : ''}>Acesso ativo</label></label>` : ''}</div>`,
    onSubmit: async (f) => {
      const b = { name: f.name.value, email: f.email.value, job_title: f.job_title.value, role: f.role.value, color: f.color.value,
        client_ids: [...f.querySelectorAll('[name=client_ids]:checked')].map((x) => x.value) };
      if (f.password.value) b.password = f.password.value;
      if (f.active) b.active = f.active.checked;
      if (u) await api('PATCH', `/api/users/${u.id}`, b); else await api('POST', '/api/users', b);
      await refresh(); toast(u ? 'Usuário atualizado' : 'Usuário criado');
    } });
}
function clientForm(c, parentId) {
  const hasSubs = c && subsOf(c.id).length > 0;
  const cur = c ? c.parent_id : parentId;
  const groups = S.clients.filter((g) => !isSub(g) && g.id !== c?.id);
  const groupField = hasSubs
    ? `<p class="demo-note full" style="margin:0">Este cliente é um grupo com ${subsOf(c.id).length} ${subsOf(c.id).length === 1 ? 'subempresa' : 'subempresas'}.</p>`
    : `<label class="f full">Faz parte de um grupo?<select class="input" name="parent_id"><option value="">Não, é uma empresa independente ou um grupo</option>${groups.map((g) => `<option value="${g.id}" ${g.id === cur ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`;
  modal({ title: c ? 'Editar cliente' : parentId ? 'Nova subempresa' : 'Novo cliente', body: `<div class="fields">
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
  Object.assign(S, { clients: b.clients, users: b.users, members: b.members || [] });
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

function newPost(clientId) {
  const opts = clientTree().map(({ c, sub }) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${sub ? '\u00a0\u00a0\u00a0↳ ' : ''}${esc(c.name)}</option>`).join('');
  modal({ title: 'Novo post', wide: true, submit: 'Criar post', body: `<div class="fields">
    <label class="f full">Título<input class="input" name="title" required placeholder="Ex.: Dica da semana"></label>
    <label class="f">Cliente<select class="input" name="client_id" required>${opts}</select></label>
    <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}</select></label>
    <label class="f">Responsável<select class="input" name="assignee_id"><option value="">Sem responsável</option>${S.users.filter((u) => u.active).map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label>
    <label class="f">Etapa inicial<select class="input" name="status">${STATUSES.slice(0, 5).map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select></label>
    <label class="f">Prazo da etapa<input class="input" name="due_at" type="date" value="${addDays(S.today, 2)}"></label>
    <label class="f">Publicação<input class="input" name="publish_at" type="datetime-local" value="${addDays(S.today, 7)}T10:00"></label>
    <div class="full toggles">${PLATFORMS.map((p) => `<label><input type="checkbox" name="platforms" value="${p.id}" ${p.id === 'instagram' ? 'checked' : ''}>${icon(PLATFORM_ICON[p.id])}${p.label}</label>`).join('')}</div></div>`,
    onSubmit: async (f) => {
      const b = { title: f.title.value, client_id: f.client_id.value, format: f.format.value, assignee_id: f.assignee_id.value || null, status: f.status.value,
        due_at: f.due_at.value || null, publish_at: f.publish_at.value || null, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value) };
      const { post } = await api('POST', '/api/posts', b);
      S.posts.push(post); render(); toast('Post criado'); openPost(post.id);
    } });
}

// ---------- Gaveta do post ----------
async function openPost(id) {
  document.querySelector('.overlay')?.remove();
  const { post: p, comments, assets } = await api('GET', `/api/posts/${id}`);
  const brief = typeof p.briefing === 'string' ? JSON.parse(p.briefing || '{}') : p.briefing || {};
  const alerts = postAlerts(p, S.today);
  const top = alerts[0];
  const idx = STATUSES.findIndex((s) => s.id === p.status);
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<aside class="drawer" role="dialog" aria-label="${esc(p.title)}">
    <header><div style="flex:1"><small><i class="cdot" style="background:${esc(p.client_color)}"></i>${esc(p.client_name)}</small><h2>${esc(p.title)}</h2></div>
      <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button></header>
    <form class="body" id="pf">
      ${top ? `<div class="attn ${top.tone}"><div class="tags">${alerts.map((a) => tag(a)).join('')}</div>${top.actions.filter((a) => a !== 'abrir').length ? `<div class="quick">${top.actions.filter((a) => a !== 'abrir').map((a) => ACTION_BTN[a](p)).join('')}</div>` : ''}</div>` : ''}
      <div><label class="f" style="margin-bottom:6px">Etapa</label><div class="flow">${STATUSES.map((s, i) => `<button type="button" class="${i < idx ? 'done' : i === idx ? 'on' : ''}" data-flow="${s.id}">${s.label}</button>`).join('')}</div></div>
      <div class="fields">
        <label class="f full">Título<input class="input" name="title" value="${esc(p.title)}" required></label>
        <label class="f">Responsável<select class="input" name="assignee_id"><option value="">Sem responsável</option>${S.users.filter((u) => u.active).map((u) => `<option value="${u.id}" ${u.id === p.assignee_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
        <label class="f">Formato<select class="input" name="format">${FORMATS.map((f) => `<option value="${f.id}" ${f.id === p.format ? 'selected' : ''}>${f.label}</option>`).join('')}</select></label>
        <label class="f">Prazo da etapa<input class="input" name="due_at" type="date" value="${esc(p.due_at || '')}"></label>
        <label class="f">Publicação<input class="input" name="publish_at" type="datetime-local" value="${esc(p.publish_at || '')}"></label>
        <div class="full toggles">${PLATFORMS.map((x) => `<label><input type="checkbox" name="platforms" value="${x.id}" ${p.platforms.includes(x.id) ? 'checked' : ''}>${icon(PLATFORM_ICON[x.id])}${x.label}</label>`).join('')}</div>
        <label class="f full">Legenda<textarea class="input" name="caption" style="min-height:120px">${esc(p.caption || '')}</textarea></label>
      </div>
      <details class="box"${p.status === 'briefing' ? ' open' : ''}><summary>Briefing</summary><div class="fields">
        <label class="f">Objetivo<input class="input" name="b_objetivo" value="${esc(brief.objetivo)}"></label>
        <label class="f">Público<input class="input" name="b_publico" value="${esc(brief.publico)}"></label>
        <label class="f full">Mensagem principal<textarea class="input" name="b_mensagem">${esc(brief.mensagem)}</textarea></label>
        <label class="f">Chamada para ação<input class="input" name="b_cta" value="${esc(brief.cta)}"></label>
        <label class="f">Referências<input class="input" name="b_referencias" placeholder="Links" value="${esc(brief.referencias)}"></label></div></details>
      <div><label class="f" style="margin-bottom:8px">Artes e versões</label><div class="art">
        ${assets.map((a, i) => `<div class="v">${a.url || (!DEMO && a.content_type?.startsWith('image/')) ? `<img src="${esc(a.url || '/api/assets/' + a.id)}" alt="" style="aspect-ratio:4/5;object-fit:cover;width:100%">` : `<div class="ph" style="background:${esc(p.client_color)}">v${a.version}</div>`}<div><span>v${a.version}${i === 0 ? ' · atual' : ''}</span><span>${esc(fmtShort(a.created_at))}</span></div></div>`).join('')}
        <label class="up">${icon('img')}<span>Enviar ${assets.length ? 'nova versão' : 'arte'}</span><input type="file" accept="image/*,video/*,application/pdf" hidden data-upload></label></div></div>
      <div><label class="f" style="margin-bottom:8px">Comentários e histórico</label><div class="thread">
        ${comments.map((m) => `<div class="msg ${m.kind}">${avatar(m.author_name, user(m.user_id)?.color || p.client_color, true)}<div class="bubble"><small>${esc(m.author_name)} · ${esc(ago(m.created_at))}${m.kind === 'approved' ? ' · aprovou' : m.kind === 'changes' ? ' · pediu ajustes' : ''}</small>${esc(m.body)}</div></div>`).join('') || '<p class="demo-note" style="margin:0">Nenhum comentário ainda.</p>'}
        <div style="display:flex;gap:8px"><input class="input" id="newc" placeholder="Escreva um comentário"><button type="button" class="btn soft" data-comment>${icon('send')}Enviar</button></div></div></div>
    </form>
    <footer><button type="button" class="btn ghost" data-del style="margin-right:auto;color:var(--danger)">${icon('trash')}Excluir</button><button type="button" class="btn line" data-close>Fechar</button><button class="btn primary" form="pf">Salvar alterações</button></footer>
  </aside>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && !document.querySelectorAll('.overlay')[1] && close();
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === ov || t.closest('[data-close]')) return close();
    const flow = t.closest('[data-flow]');
    if (flow && flow.dataset.flow !== p.status) { await patchPost(p.id, { status: flow.dataset.flow }); toast(`Movido para ${STATUS_LABEL[flow.dataset.flow]}`); return openPost(p.id); }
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
    const body = { title: f.title.value, assignee_id: f.assignee_id.value || null, format: f.format.value, due_at: f.due_at.value || null, publish_at: f.publish_at.value || null,
      caption: f.caption.value, platforms: [...f.querySelectorAll('[name=platforms]:checked')].map((x) => x.value),
      briefing: Object.fromEntries(['objetivo', 'publico', 'mensagem', 'cta', 'referencias'].map((k) => [k, f['b_' + k].value])) };
    try { await patchPost(p.id, body); close(); toast('Alterações salvas'); } catch (err) { toast(err.message); }
  });
  document.body.append(ov);
}

// ---------- Eventos globais ----------
root.addEventListener('click', async (e) => {
  const goEl = e.target.closest('[data-go]');
  if (goEl) { S.filter = goEl.dataset.f || null; return go(goEl.dataset.go); }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act;
  const post = el.dataset.id && S.posts.find((p) => p.id === el.dataset.id);
  try {
    if (a === 'open') return openPost(el.dataset.id);
    if (a === 'menu') { S.menu = !S.menu; return document.querySelector('.app').classList.toggle('menu', S.menu); }
    if (a === 'logout') { await api('POST', '/api/auth/logout'); S.me = null; location.hash = ''; return renderLogin(); }
    if (a === 'new') return newPost(el.dataset.client || S.clientId);
    if (a === 'dismiss') { S.dismissed.add(el.dataset.id); return render(); }
    if (a === 'allalerts') { S.showAllAlerts = !S.showAllAlerts; return render(); }
    if (a === 'reagendar') return reagendar(post);
    if (a === 'status') { await patchPost(post.id, { status: el.dataset.s }); return toast(`Marcado como ${STATUS_LABEL[el.dataset.s].toLowerCase()}`); }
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
      const list = S.posts.filter((p) => (p.publish_at || '').startsWith(day) && (S.route !== 'cliente' || p.client_id === S.clientId));
      return modal({ title: fmtLong(day), submit: null, body: `<div class="list">${list.map((p) => `<div class="list-row" data-pid="${p.id}"><i class="cdot" style="background:${esc(p.client_color)}"></i><div class="t"><b>${esc(p.title)}</b><small>${esc(p.client_name)} · ${esc(p.publish_at.slice(11, 16))}</small></div>${tag(primaryAlert(p, S.today))}</div>`).join('')}</div>`,
        onReady: (f, close) => f.addEventListener('click', (ev) => { const r = ev.target.closest('[data-pid]'); if (r) { close(); openPost(r.dataset.pid); } }) });
    }
    if (a === 'user') return userForm(el.dataset.id && user(el.dataset.id));
    if (a === 'client') return clientForm(el.dataset.id && client(el.dataset.id), el.dataset.parent);
  } catch (err) { toast(err.message); }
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
  else if (el.dataset.act === 'status') patchPost(post.id, { status: el.dataset.s }).then(() => toast(`Marcado como ${STATUS_LABEL[el.dataset.s].toLowerCase()}`));
  else if (el.dataset.act === 'open') openPost(post.id);
});

// Arrastar e soltar no Kanban
root.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.pcard'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('dragging'); } });
root.addEventListener('dragend', (e) => e.target.closest?.('.pcard')?.classList.remove('dragging'));
root.addEventListener('dragover', (e) => { const col = e.target.closest?.('.col'); if (col) { e.preventDefault(); document.querySelectorAll('.col.drop').forEach((x) => x !== col && x.classList.remove('drop')); col.classList.add('drop'); } });
root.addEventListener('dragleave', (e) => { const col = e.target.closest?.('.col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop'); });
root.addEventListener('drop', async (e) => {
  const col = e.target.closest?.('.col'); if (!col) return;
  e.preventDefault(); col.classList.remove('drop');
  const id = e.dataTransfer.getData('text/plain'); const p = S.posts.find((x) => x.id === id);
  if (p && p.status !== col.dataset.status) { await patchPost(id, { status: col.dataset.status }); toast(`Movido para ${STATUS_LABEL[col.dataset.status]}`); }
});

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
