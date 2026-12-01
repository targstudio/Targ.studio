// Regras de prazo compartilhadas entre o navegador e o Worker (cron).
// Datas: due_at = 'AAAA-MM-DD' (prazo da etapa atual), publish_at = 'AAAA-MM-DDTHH:MM'.

// Etapas do kanban (iguais para equipe e cliente). Os ids são os do banco original:
// ideia = Brainstorm, briefing = Copy, agendado = Aprovados, publicado = Postados.
export const STATUSES = [
  { id: 'ideia', label: 'Brainstorm' },
  { id: 'briefing', label: 'Copy' },
  { id: 'design', label: 'Design' },
  { id: 'aprovacao', label: 'Em aprovação' },
  { id: 'agendado', label: 'Aprovados' },
  { id: 'publicado', label: 'Postados' },
];
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label]));

// Quem cuida do card em cada etapa: a social media em quase tudo, o designer na etapa Design.
// O responsável atual (assignee_id) muda sozinho para o dono da nova etapa quando o card avança.
export const STAGE_OWNER = { ideia: 'social', briefing: 'social', design: 'design', aprovacao: 'social', agendado: 'social', publicado: 'social' };
export const AREA_LABEL = { social: 'Social media', design: 'Designer' };
/** Id do dono do post numa etapa (ou null se ninguém foi definido para aquela função). */
export function ownerFor(post, status = post.status) {
  return (STAGE_OWNER[status] === 'design' ? post.designer_id : post.social_id) || null;
}

/** Checklist de entrega padrão para o design, conforme o formato. */
export function defaultChecklist(format) {
  const base = ['Tamanho certo para o formato', 'Logo e cores da marca', 'Texto da arte revisado', 'Arquivo final anexado no card'];
  const extra = { carrossel: ['Capa chamativa e sequência das telas'], reels: ['Capa do reels', 'Legendas no vídeo'], stories: ['Área segura do stories'], artigo: ['Imagem de capa do artigo'] }[format] || [];
  return [...base.slice(0, 2), ...extra, ...base.slice(2)].map((t) => ({ t, ok: false }));
}

// Etiquetas coloridas (estilo Trello). Algumas têm cor fixa; as demais ganham uma cor estável pelo nome.
export const LABEL_SUGGESTIONS = ['Urgente', 'Campanha', 'Data comemorativa', 'Promoção', 'Institucional', 'Recorrente'];
const LABEL_FIXED = { urgente: '#d64545', campanha: '#532c79', 'data comemorativa': '#cd8737', 'promoção': '#2f9e5b', institucional: '#2a63c4', recorrente: '#6c6478' };
const LABEL_PALETTE = ['#2f8f83', '#b83f73', '#7a55a3', '#c9822b', '#3f7fbf', '#8a6d3b', '#4f8a3a', '#a5532a'];
export function labelColor(name) {
  const k = String(name || '').trim().toLowerCase();
  if (LABEL_FIXED[k]) return LABEL_FIXED[k];
  let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LABEL_PALETTE[h % LABEL_PALETTE.length];
}

/** Data que importa para quem está com o card agora: entrega do design, postagem ou prazo da etapa. */
export function taskDate(post) {
  if (post.status === 'design' && post.design_due) return post.design_due;
  if (post.status === 'agendado' || post.status === 'publicado') return post.publish_at ? post.publish_at.slice(0, 10) : null;
  return post.due_at || null;
}

export const PLATFORMS = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' },
];

export const FORMATS = [
  { id: 'feed', label: 'Feed' },
  { id: 'carrossel', label: 'Carrossel' },
  { id: 'reels', label: 'Reels' },
  { id: 'stories', label: 'Stories' },
  { id: 'artigo', label: 'Artigo' },
];

// Cada etiqueta: código, texto, tom (danger | warn | wait | info | ok | muted), prioridade (menor = mais urgente)
// e as ações sugeridas para os botões de atenção.
export const ALERT_TYPES = {
  publicacao_atrasada: { tone: 'danger', priority: 0, actions: ['publicado', 'reagendar'] },
  publica_hoje: { tone: 'danger', priority: 1, actions: ['cobrar', 'abrir'] },
  postar_hoje: { tone: 'warn', priority: 1, actions: ['publicado', 'reagendar'] },
  atrasado: { tone: 'danger', priority: 2, actions: ['abrir', 'reagendar'] },
  design_atrasado: { tone: 'danger', priority: 2, actions: ['abrir', 'reagendar'] },
  design_hoje: { tone: 'warn', priority: 4, actions: ['abrir'] },
  design_amanha: { tone: 'info', priority: 6, actions: ['abrir'] },
  aprovacao_parada: { tone: 'warn', priority: 3, actions: ['cobrar', 'abrir'] },
  vence_hoje: { tone: 'warn', priority: 4, actions: ['abrir'] },
  aguardando_aprovacao: { tone: 'wait', priority: 5, actions: ['cobrar'] },
  vence_amanha: { tone: 'info', priority: 6, actions: ['abrir'] },
  postar_amanha: { tone: 'info', priority: 6, actions: ['publicado', 'abrir'] },
  sem_responsavel: { tone: 'muted', priority: 7, actions: ['abrir'] },
  agendado: { tone: 'ok', priority: 8, actions: [] },
  publicado: { tone: 'ok', priority: 9, actions: [] },
};

// Filtros exibidos no calendário (agrupam etiquetas parecidas).
export const ALERT_FILTERS = [
  { id: 'atrasados', label: 'Atrasados', codes: ['publicacao_atrasada', 'atrasado', 'design_atrasado'], tone: 'danger' },
  { id: 'hoje', label: 'Vence hoje', codes: ['vence_hoje', 'publica_hoje', 'postar_hoje', 'design_hoje'], tone: 'warn' },
  { id: 'aprovacao', label: 'Aguardando aprovação', codes: ['aguardando_aprovacao', 'aprovacao_parada'], tone: 'wait' },
  { id: 'amanha', label: 'Vence amanhã', codes: ['vence_amanha', 'postar_amanha', 'design_amanha'], tone: 'info' },
  { id: 'ok', label: 'Aprovados e postados', codes: ['agendado', 'publicado'], tone: 'ok' },
];

const DAY = 86400000;
export function dayDiff(a, b) {
  // dias de a até b (b - a), ambos 'AAAA-MM-DD'
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
}
export function todayIn(tz = 'America/Sao_Paulo', d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function make(code, label, extra = {}) {
  const t = ALERT_TYPES[code];
  return { code, label, tone: t.tone, priority: t.priority, actions: t.actions, ...extra };
}

/** Todas as etiquetas de um post, da mais urgente para a menos urgente. */
export function postAlerts(post, today) {
  const out = [];
  const st = post.status;
  if (st === 'publicado') return [make('publicado', 'Postado')];
  const pubDay = post.publish_at ? post.publish_at.slice(0, 10) : null;

  // Aprovado pelo cliente: o prazo agora é da social media, que precisa postar na data marcada.
  if (st === 'agendado') {
    const d = pubDay ? dayDiff(today, pubDay) : null;
    if (d === null) return [make('agendado', 'Aprovado · sem data')];
    if (d < 0) return [make('publicacao_atrasada', `Postagem atrasada ${plural(-d, 'dia', 'dias')}`, { days: -d })];
    if (d === 0) return [make('postar_hoje', 'Postar hoje')];
    if (d === 1) return [make('postar_amanha', 'Postar amanhã')];
    return [make('agendado', 'Aprovado')];
  }
  if (pubDay) {
    const d = dayDiff(today, pubDay);
    if (d < 0) out.push(make('publicacao_atrasada', `Publicação atrasada ${plural(-d, 'dia', 'dias')}`, { days: -d }));
    else if (d === 0) out.push(make('publica_hoje', 'Publica hoje · sem aprovação'));
  }
  // Prazo de entrega do design: vale até a arte sair do Design. Na etapa Design ele substitui o prazo da etapa.
  const designOpen = ['ideia', 'briefing', 'design'].includes(st) && post.design_due;
  if (designOpen) {
    const d = dayDiff(today, post.design_due);
    if (d < 0) out.push(make('design_atrasado', `Design atrasado ${plural(-d, 'dia', 'dias')}`, { days: -d }));
    else if (d === 0) out.push(make('design_hoje', 'Design vence hoje'));
    else if (d === 1 && st === 'design') out.push(make('design_amanha', 'Design vence amanhã'));
  }
  if (post.due_at && !(st === 'design' && post.design_due)) {
    const d = dayDiff(today, post.due_at);
    if (d < 0) out.push(make('atrasado', `Atrasado ${plural(-d, 'dia', 'dias')}`, { days: -d }));
    else if (d === 0) out.push(make('vence_hoje', 'Vence hoje'));
    else if (d === 1) out.push(make('vence_amanha', 'Vence amanhã'));
  }
  if (st === 'aprovacao') {
    const since = post.approval_requested_at ? dayDiff(post.approval_requested_at.slice(0, 10), today) : 0;
    if (since >= 2) out.push(make('aprovacao_parada', `Cliente sem resposta há ${since} dias`, { days: since }));
    else out.push(make('aguardando_aprovacao', 'Aguardando aprovação'));
  }
  if (!post.assignee_id) out.push(make('sem_responsavel', 'Sem responsável'));
  return out.sort((a, b) => a.priority - b.priority);
}

/** Etiqueta principal (a mais urgente) ou null. */
export function primaryAlert(post, today) {
  return postAlerts(post, today)[0] || null;
}

/** Avisos que exigem ação (exclui ok/muted), ordenados por urgência. */
export function actionableAlerts(posts, today) {
  const list = [];
  for (const p of posts) {
    const a = postAlerts(p, today).find((x) => x.tone !== 'ok' && x.tone !== 'muted');
    if (a) list.push({ post: p, alert: a });
  }
  return list.sort((x, y) => x.alert.priority - y.alert.priority || (x.post.publish_at || '').localeCompare(y.post.publish_at || ''));
}

export function matchesFilter(post, filterId, today) {
  const f = ALERT_FILTERS.find((x) => x.id === filterId);
  if (!f) return true;
  return postAlerts(post, today).some((a) => f.codes.includes(a.code));
}
