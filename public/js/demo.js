// Banco em memória para a prévia (dados de exemplo, datas relativas a hoje).
import { todayIn, STATUSES, ownerFor, defaultChecklist } from './deadlines.js';
import { addDays } from './ui.js';

const T = todayIn();
const d = (n) => addDays(T, n);
const dt = (n, h = '10:00') => `${d(n)}T${h}`;
let seq = 100;
const id = (p) => `${p}${++seq}`;
const nowIso = () => new Date().toISOString();

const users = [
  { id: 'u1', name: 'Rafael', email: 'rafael@targ.studio', role: 'admin', job_title: 'Direção', area: null, color: '#532c79', active: 1 },
  { id: 'u2', name: 'Ana Lima', email: 'ana@targ.studio', role: 'member', job_title: 'Design', area: 'design', color: '#cd8737', active: 1 },
  { id: 'u3', name: 'Bruno Costa', email: 'bruno@targ.studio', role: 'member', job_title: 'Social media', area: 'social', color: '#2f8f83', active: 1 },
  { id: 'u4', name: 'Carla Dias', email: 'carla@targ.studio', role: 'member', job_title: 'Social media e redação', area: 'social', color: '#b83f73', active: 1 },
  { id: 'u6', name: 'Diego Melo', email: 'diego@targ.studio', role: 'member', job_title: 'Design', area: 'design', color: '#2a63c4', active: 1 },
  { id: 'u5', name: 'Marina (Café Aroma)', email: 'cliente@aromadaserra.com', role: 'member', kind: 'cliente', job_title: '', color: '#a5532a', active: 1 },
].map((u) => ({ kind: 'equipe', ...u }));
const clients = [
  { id: 'c1', name: 'Grupo Bem Viver', color: '#2f8f83', instagram: '@clinicabemviver', linkedin: 'Clínica Bem Viver', whatsapp: '5585999990001', approval_token: 'bemviver7k2', notes: 'Tom acolhedor, evitar termos técnicos.', active: 1 },
  { id: 'c2', name: 'Café Aroma da Serra', color: '#a5532a', instagram: '@aromadaserra', linkedin: '', whatsapp: '5585999990002', approval_token: 'aroma3x9', notes: '', active: 1 },
  { id: 'c3', name: 'Construtora Horizonte', color: '#2a63c4', instagram: '@horizonteconstrutora', linkedin: 'Construtora Horizonte', whatsapp: '5585999990003', approval_token: 'horizonte5q1', notes: 'Prioridade LinkedIn.', active: 1 },
  { id: 'c5', name: 'Bem Viver Odonto', parent_id: 'c1', color: '#3f7fbf', instagram: '@bemviverodonto', linkedin: '', whatsapp: '5585999990005', approval_token: 'odonto2v7', notes: '', active: 1 },
  { id: 'c6', name: 'Ótica Visão Clara', color: '#6a4fb3', instagram: '@visaoclara', linkedin: '', whatsapp: '5585999990006', approval_token: 'otica4n8', notes: '', active: 1 },
  { id: 'c7', name: 'Padaria Trigo Bom', color: '#c9822b', instagram: '@trigobom', linkedin: '', whatsapp: '5585999990007', approval_token: 'trigo6h3', notes: '', active: 1 },
  { id: 'c8', name: 'Escola Crescer', color: '#2f9e5b', instagram: '@escolacrescer', linkedin: 'Escola Crescer', whatsapp: '5585999990008', approval_token: 'crescer1z5', notes: '', active: 1 },
  { id: 'c9', name: 'Moda Linha Fina', color: '#8a8a8a', instagram: '@linhafina', linkedin: '', whatsapp: '', approval_token: 'linha9k2', notes: 'Contrato começa em janeiro.', active: 1 },
  { id: 'c4', name: 'Studio Pilates Ser', parent_id: 'c1', color: '#b83f73', instagram: '@pilatesser', linkedin: '', whatsapp: '5585999990004', approval_token: 'pilates8m4', notes: '', active: 1 },
];
const members = [
  ['c2', 'u5'], ['c3', 'u6'], ['c4', 'u6'], ['c6', 'u6'], ['c1', 'u2'], ['c1', 'u3'], ['c1', 'u4'], ['c2', 'u2'], ['c2', 'u3'], ['c3', 'u2'], ['c3', 'u4'], ['c4', 'u3'], ['c4', 'u4'],
].map(([client_id, user_id]) => ({ client_id, user_id }));

const B = (objetivo, publico, mensagem, cta) => ({ objetivo, publico, mensagem, cta, referencias: '' });
// [cliente, título, formato, status, responsável, prazo da etapa, publicação, plataformas, extras]
const seed = [
  ['c1', 'Dica de hidratação no verão', 'carrossel', 'design', 'u2', -3, dt(-1, '11:00'), ['instagram']],
  ['c1', 'Conheça nossa equipe de nutrição', 'reels', 'design', 'u3', -1, dt(0, '18:00'), ['instagram']],
  ['c1', 'Check-up anual: por que fazer', 'feed', 'aprovacao', 'u4', 1, dt(2, '12:00'), ['instagram', 'linkedin'], { approval_requested_at: d(-3) + 'T09:00:00Z' }],
  ['c1', 'Depoimento de paciente (autorizado)', 'reels', 'agendado', 'u3', -2, dt(3, '19:00'), ['instagram']],
  ['c1', 'Mitos e verdades sobre colesterol', 'carrossel', 'briefing', 'u4', 0, dt(6, '11:00'), ['instagram']],
  ['c1', 'Horário especial de fim de ano', 'stories', 'ideia', null, 5, dt(12, '09:00'), ['instagram']],
  ['c1', 'Bastidores do novo consultório', 'feed', 'publicado', 'u3', -8, dt(-5, '10:00'), ['instagram']],
  ['c2', 'Lançamento do blend de Natal', 'reels', 'design', 'u2', -2, dt(3, '17:00'), ['instagram']],
  ['c2', 'Receita: café gelado com canela', 'carrossel', 'aprovacao', 'u3', 2, dt(4, '15:00'), ['instagram'], { approval_requested_at: d(0) + 'T10:00:00Z' }],
  ['c2', 'Promoção de aniversário da loja', 'feed', 'agendado', 'u3', -1, dt(1, '09:00'), ['instagram', 'facebook']],
  ['c2', 'Do grão à xícara: origem do café', 'carrossel', 'design', 'u2', 1, dt(5, '11:00'), ['instagram']],
  ['c2', 'Cardápio de verão', 'stories', 'ideia', 'u2', 8, dt(15, '10:00'), ['instagram']],
  ['c2', 'Café da manhã de domingo', 'feed', 'publicado', 'u3', -6, dt(-3, '08:00'), ['instagram']],
  ['c3', 'Obra Residencial Aurora: 80% concluída', 'artigo', 'aprovacao', 'u4', 0, dt(1, '08:30'), ['linkedin'], { approval_requested_at: d(-4) + 'T14:00:00Z' }],
  ['c3', 'Segurança no canteiro: nossos números', 'carrossel', 'design', 'u2', 0, dt(3, '08:30'), ['linkedin', 'instagram']],
  ['c3', 'Vagas abertas para engenheiros', 'feed', 'briefing', null, 2, dt(7, '09:00'), ['linkedin']],
  ['c3', 'Entrega de chaves do Edifício Mirante', 'reels', 'agendado', 'u2', -3, dt(2, '18:00'), ['instagram', 'linkedin']],
  ['c3', 'Retrospectiva do ano', 'artigo', 'ideia', 'u4', 10, dt(20, '09:00'), ['linkedin']],
  ['c3', 'Parceria com fornecedor local', 'feed', 'publicado', 'u4', -10, dt(-7, '09:00'), ['linkedin']],
  ['c4', 'Aula experimental gratuita', 'reels', 'design', 'u2', 1, dt(4, '07:00'), ['instagram']],
  ['c4', 'Postura no home office', 'carrossel', 'aprovacao', 'u4', 1, dt(5, '12:00'), ['instagram'], { approval_requested_at: d(-1) + 'T16:00:00Z' }],
  ['c4', 'Novos horários de turma', 'stories', 'agendado', 'u3', 0, dt(0, '07:30'), ['instagram']],
  ['c4', 'Benefícios do pilates para gestantes', 'feed', 'briefing', 'u4', 3, dt(9, '12:00'), ['instagram']],
  ['c4', 'Desafio 21 dias', 'reels', 'publicado', 'u3', -4, dt(-2, '07:00'), ['instagram']],
  ['c4', 'Conheça as instrutoras', 'carrossel', 'ideia', null, 6, dt(14, '12:00'), ['instagram']],
  ['c5', 'Clareamento: mitos e verdades', 'carrossel', 'design', 'u2', 2, dt(6, '12:00'), ['instagram']],
  ['c5', 'Campanha sorriso de fim de ano', 'reels', 'aprovacao', 'u3', 1, dt(4, '18:00'), ['instagram'], { approval_requested_at: d(-1) + 'T11:00:00Z' }],
  ['c6', 'Lentes para quem usa tela o dia todo', 'carrossel', 'design', 'u4', 1, dt(3, '12:00'), ['instagram']],
  ['c6', 'Promoção de armações', 'feed', 'agendado', 'u3', -1, dt(2, '10:00'), ['instagram']],
  ['c7', 'Pão de Natal: encomendas abertas', 'reels', 'design', 'u2', -1, dt(2, '07:00'), ['instagram']],
  ['c7', 'Bastidores da fornada', 'stories', 'briefing', 'u4', 3, dt(8, '06:30'), ['instagram']],
  ['c8', 'Matrículas 2027 abertas', 'carrossel', 'agendado', 'u4', -2, dt(1, '09:00'), ['instagram', 'linkedin']],
  ['c8', 'Feira de ciências: resultados', 'feed', 'ideia', 'u3', 9, dt(16, '10:00'), ['instagram']],
];
// Dono por etapa: social media (Bruno ou Carla) e designer (Ana ou Diego, conforme o cliente)
const DESIGNER = { c3: 'u6', c4: 'u6', c6: 'u6' };
const LABELS = { p1: ['Urgente'], p2: ['Institucional'], p8: ['Campanha', 'Data comemorativa'], p10: ['Promoção'], p14: ['Institucional'], p17: ['Campanha'], p20: ['Promoção'], p30: ['Data comemorativa'] };
const posts = seed.map(([client_id, title, format, status, assignee_id, due, publish_at, platforms, extra = {}], i) => {
  const id = `p${i + 1}`;
  const social_id = assignee_id === null ? null : ['u3', 'u4'].includes(assignee_id) ? assignee_id : 'u3';
  const designer_id = assignee_id === null && status !== 'design' ? null : DESIGNER[client_id] || 'u2';
  const early = ['ideia', 'briefing', 'design'].includes(status);
  const ck = defaultChecklist(format).map((x, k) => ({ ...x, ok: status !== 'design' ? !early : k < 2 }));
  const p = { id, client_id, title, format, status, social_id, designer_id, due_at: d(due), publish_at, platforms,
    design_due: early ? d(status === 'design' ? due : due + 2) : null, labels: LABELS[id] || [], checklist: early && status === 'ideia' ? [] : ck,
    caption: status === 'ideia' ? '' : `${title}.\n\nTexto de exemplo da legenda, com chamada para ação no final. 👇`,
    briefing: B('Gerar reconhecimento e engajamento', 'Clientes atuais e seguidores da região', title, 'Saiba mais pelo link da bio'),
    approval_requested_at: null, approved_at: null, position: i, created_at: nowIso(), updated_at: nowIso(), ...extra };
  p.assignee_id = ownerFor(p) || assignee_id;
  return p;
});
posts.find((p) => p.id === 'p8').briefing = { ...B('Vender o blend de Natal', 'Clientes da loja e seguidores', 'Edição limitada, aroma de canela e cravo', 'Encomende pelo direct'), texto_arte: 'Blend de Natal\nEdição limitada', referencias: 'https://www.pinterest.com/search/pins/?q=cafe%20natal', links: 'https://drive.google.com/drive/folders/exemplo-fotos-blend' };
const templates = [
  { id: 't1', client_id: null, name: 'Dica da semana (carrossel)', data: { title: 'Dica da semana: ', format: 'carrossel', platforms: ['instagram'], caption: '', briefing: { objetivo: 'Educar e gerar salvamentos', cta: 'Salve para lembrar depois' }, labels: ['Recorrente'], checklist: defaultChecklist('carrossel') } },
  { id: 't2', client_id: 'c2', name: 'Receita do mês', data: { title: 'Receita: ', format: 'reels', platforms: ['instagram'], caption: 'Receita de hoje ☕\n\nIngredientes:\n\nModo de preparo:', briefing: { objetivo: 'Engajamento com receitas', texto_arte: 'Nome da receita', cta: 'Marque quem vai fazer com você' }, labels: ['Recorrente'], checklist: defaultChecklist('reels') } },
];
const brandFiles = [];
const comments = [
  { id: 'm1', post_id: 'p1', user_id: 'u1', author_name: 'Rafael', kind: 'comment', body: 'Ana, conseguimos fechar hoje? A data de publicação já passou.', created_at: d(-1) + 'T13:20:00Z' },
  { id: 'm2', post_id: 'p3', user_id: 'u4', author_name: 'Carla Dias', kind: 'status', body: 'Moveu de Design para Em aprovação', created_at: d(-3) + 'T09:00:00Z' },
  { id: 'm3', post_id: 'p8', user_id: null, author_name: 'Café Aroma da Serra', kind: 'changes', body: 'Podem trocar a música por algo mais natalino?', created_at: d(-2) + 'T15:10:00Z' },
];
// Artes de exemplo (SVG gerado) para mostrar miniaturas e prévias
const art = (t, c1, c2) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="800" height="1000" fill="url(#g)"/><circle cx="640" cy="180" r="140" fill="#fff2"/><text x="60" y="760" font-family="Arial" font-weight="700" font-size="64" fill="#fff">${t}</text></svg>`);
const assets = [
  { id: 'a1', post_id: 'p3', version: 1, filename: 'checkup-v1.png', created_at: d(-4) + 'T10:00:00Z', url: art('Check-up anual', '#2f8f83', '#1d5c54') },
  { id: 'a2', post_id: 'p3', version: 2, filename: 'checkup-v2.png', created_at: d(-3) + 'T08:40:00Z', url: art('Check-up anual', '#2f8f83', '#532c79') },
  { id: 'a3', post_id: 'p9', version: 1, filename: 'receita.png', created_at: d(-1) + 'T10:00:00Z', url: art('Café gelado', '#a5532a', '#cd8737') },
  { id: 'a4', post_id: 'p10', version: 1, filename: 'promo.png', created_at: d(-2) + 'T10:00:00Z', url: art('Aniversário', '#cd8737', '#532c79') },
  { id: 'a5', post_id: 'p8', version: 1, filename: 'blend.png', created_at: d(-2) + 'T10:00:00Z', url: art('Blend de Natal', '#7a2f1d', '#a5532a') },
];

clients[1].brand = { cores: [{ nome: 'Café', hex: '#a5532a' }, { nome: 'Creme', hex: '#f3e3cc' }, { nome: 'Grão', hex: '#3b2418' }], fontes: [{ uso: 'Títulos', nome: 'Playfair Display' }, { uso: 'Textos', nome: 'Lato' }], faca: 'Fotos com luz natural, xícaras em destaque.', evite: 'Fundo preto chapado e fontes cursivas.', links: 'https://drive.google.com/drive/folders/exemplo-manual-aroma' };
clients[1].editorial = { pilares: ['Receitas', 'Origem do café', 'Loja'], tom: 'Caloroso e simples, como uma conversa no balcão.', publico: 'Amantes de café da região.', hashtags: '#aromadaserra', frequencia: { instagram: 4, linkedin: 0, facebook: 1, tiktok: 0 } };
clients[0].editorial = { pilares: ['Prevenção', 'Equipe', 'Bastidores', 'Depoimentos'], tom: 'Acolhedor e próximo, sem termos técnicos.', publico: 'Famílias da região, 30 a 55 anos.', hashtags: '#bemviver #saude', frequencia: { instagram: 3, linkedin: 1, facebook: 0, tiktok: 0 } };
let logged = null;
const err = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const enrich = (p) => {
  const c = clients.find((x) => x.id === p.client_id);
  const u = users.find((x) => x.id === p.assignee_id);
  return { ...p, client_name: c?.name, client_color: c?.color, assignee_name: u?.name || null, assignee_color: u?.color || null,
    comment_count: comments.filter((m) => m.post_id === p.id).length,
    asset_url: assets.filter((x) => x.post_id === p.id && x.url).sort((x, y) => y.version - x.version)[0]?.url || null };
};
const me = () => logged;
const label = (s) => STATUSES.find((x) => x.id === s)?.label;

export async function handle(method, path, body = {}) {
  await new Promise((r) => setTimeout(r, 60));
  const [p, qs] = path.split('?');
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const seg = p.replace(/^\/api\//, '').split('/');
  const M = method.toUpperCase();

  if (seg[0] === 'auth' && seg[1] === 'login') { if (!body.email || !body.password) err('Informe e-mail e senha.'); logged = users.find((u) => u.email === body.email.trim().toLowerCase()) || users[0]; return { ok: true }; }
  if (seg[0] === 'auth' && seg[1] === 'logout') { logged = null; return { ok: true }; }

  if (seg[0] === 'public' && seg[1] === 'aprovacao') {
    const c = clients.find((x) => x.approval_token === seg[2]);
    if (!c) err('Link inválido ou expirado.', 404);
    if (M === 'GET') return { client: { name: c.name, color: c.color }, posts: posts.filter((x) => x.client_id === c.id && x.status === 'aprovacao').map(enrich) };
    const post = posts.find((x) => x.id === seg[4] && x.client_id === c.id && x.status === 'aprovacao');
    if (!post) err('Este post não está mais aguardando aprovação.', 404);
    if (body.action === 'aprovar') { post.status = 'agendado'; post.approved_at = nowIso(); comments.push({ id: id('m'), post_id: post.id, author_name: body.name || c.name, kind: 'approved', body: body.comment || 'Aprovado pelo cliente.', created_at: nowIso() }); }
    else { if (!body.comment) err('Descreva os ajustes desejados.'); post.status = 'design'; post.approval_requested_at = null; comments.push({ id: id('m'), post_id: post.id, author_name: body.name || c.name, kind: 'changes', body: body.comment, created_at: nowIso() }); }
    return { ok: true };
  }

  if (!logged) err('Faça login para continuar.', 401);

  const isCli = me().kind === 'cliente';
  const mine = (cid) => !isCli || members.some((m) => m.user_id === me().id && m.client_id === cid);
  if (seg[0] === 'bootstrap') {
    if (isCli) return { user: me(), clients: clients.filter((c) => c.active && mine(c.id)).map(({ approval_token, whatsapp, notes, ...c }) => c), users: [me()], members: [], today: T };
    return { user: me(), clients: clients.filter((c) => c.active), users, members, templates, today: T };
  }

  if (seg[0] === 'posts') {
    if (!seg[1] && M === 'GET') return { posts: posts.filter((x) => mine(x.client_id) && (!q.client_id || x.client_id === q.client_id)).map(enrich) };
    if (!seg[1] && M === 'POST') {
      if (!body.client_id || !body.title) err('Informe cliente e título.');
      if (isCli) Object.assign(body, { status: 'ideia', assignee_id: null, due_at: null, social_id: null, designer_id: null, design_due: null, labels: [], checklist: [] });
      const post = { id: id('p'), format: 'feed', status: 'ideia', platforms: [], caption: '', briefing: null, assignee_id: null, social_id: null, designer_id: null, design_due: null, labels: [], checklist: [], due_at: null, publish_at: null, approval_requested_at: null, position: Math.max(0, ...posts.map((x) => Number(x.position) || 0)) + 1, created_at: nowIso(), updated_at: nowIso(), ...body };
      post.assignee_id = ownerFor(post) || post.assignee_id;
      if (post.status === 'aprovacao') post.approval_requested_at = nowIso();
      posts.push(post); return { post: enrich(post) };
    }
    const post = posts.find((x) => x.id === seg[1]);
    if (!post || !mine(post.client_id)) err('Post não encontrado.', 404);
    if (seg[2] === 'review') {
      if (post.status !== 'aprovacao') err('Este post não está mais aguardando aprovação.', 409);
      if (body.action === 'aprovar') { post.status = 'agendado'; post.approved_at = nowIso(); post.assignee_id = post.social_id || post.assignee_id; comments.push({ id: id('m'), post_id: post.id, user_id: me().id, author_name: me().name, kind: 'approved', body: body.comment || 'Aprovado.', created_at: nowIso() }); }
      else { if (!body.comment) err('Descreva os ajustes desejados.'); post.status = 'design'; post.approval_requested_at = null; post.assignee_id = post.designer_id || post.assignee_id; comments.push({ id: id('m'), post_id: post.id, user_id: me().id, author_name: me().name, kind: 'changes', body: body.comment, created_at: nowIso() }); }
      return { post: enrich(post) };
    }
    if (isCli && (M === 'DELETE' || M === 'PATCH') && post.status !== 'ideia') err('Você só pode editar cards na etapa Brainstorm.', 403);
    if (seg[2] === 'comments') { const m = { id: id('m'), post_id: post.id, user_id: me().id, author_name: me().name, kind: 'comment', body: body.body, created_at: nowIso() }; comments.push(m); return { comment: m }; }
    if (seg[2] === 'assets') {
      const f = body.get('file'); const v = Math.max(0, ...assets.filter((a) => a.post_id === post.id).map((a) => a.version)) + 1;
      const a = { id: id('a'), post_id: post.id, version: v, filename: f.name, created_at: nowIso(), url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null };
      assets.push(a); return { id: a.id, version: v };
    }
    if (M === 'GET') return { post: enrich(post), comments: comments.filter((m) => m.post_id === post.id), assets: assets.filter((a) => a.post_id === post.id).sort((a, b) => b.version - a.version) };
    if (M === 'DELETE') { posts.splice(posts.indexOf(post), 1); return { ok: true }; }
    if (M === 'PATCH') {
      if (body.status && body.status !== post.status) {
        if (body.status === 'aprovacao') post.approval_requested_at = nowIso();
        comments.push({ id: id('m'), post_id: post.id, user_id: me().id, author_name: me().name, kind: 'status', body: `Moveu de ${label(post.status)} para ${label(body.status)}`, created_at: nowIso() });
      }
      const prevStatus = post.status;
      for (const [k, v] of Object.entries(body)) post[k] = v === '' ? null : v;
      if (!('assignee_id' in body) && (body.status !== prevStatus || 'social_id' in body || 'designer_id' in body)) post.assignee_id = ownerFor(post) || post.assignee_id;
      post.updated_at = nowIso();
      return { post: enrich(post) };
    }
  }

  if (seg[0] === 'users') {
    if (M === 'POST') {
      if (!body.name || !body.email || !body.password || body.password.length < 8) err('Informe nome, e-mail e senha (mín. 8 caracteres).');
      if (users.some((u) => u.email.toLowerCase() === body.email.toLowerCase())) err('Já existe um usuário com este e-mail.', 409);
      const u = { id: id('u'), name: body.name, email: body.email, kind: body.kind === 'cliente' ? 'cliente' : 'equipe', role: body.role === 'admin' && body.kind !== 'cliente' ? 'admin' : 'member', job_title: body.job_title || '', color: body.color || '#532c79', active: 1 };
      users.push(u); setMembers(u.id, body.client_ids || []); return { id: u.id };
    }
    const u = users.find((x) => x.id === seg[1]);
    Object.assign(u, { ...body, active: body.active === undefined ? u.active : body.active ? 1 : 0 });
    if (Array.isArray(body.client_ids)) setMembers(u.id, body.client_ids);
    return { ok: true };
  }

  if (seg[0] === 'templates') {
    if (M === 'POST') { if (!body.name) err('Dê um nome ao modelo.'); const t = { id: id('t'), client_id: body.client_id || null, name: body.name, data: body.data }; templates.push(t); return { template: t }; }
    templates.splice(templates.findIndex((t) => t.id === seg[1]), 1); return { ok: true };
  }
  if (seg[0] === 'brand-files') {
    if (M === 'DELETE') { brandFiles.splice(brandFiles.findIndex((f) => f.id === seg[1]), 1); return { ok: true }; }
    return brandFiles.find((f) => f.id === seg[1]);
  }
  if (seg[0] === 'clients' && seg[2] === 'brand-files') {
    if (M === 'GET') return { files: brandFiles.filter((f) => f.client_id === seg[1]).map(({ url, ...f }) => ({ ...f, url })) };
    const f = body.get('file');
    const bf = { id: id('b'), client_id: seg[1], kind: body.get('kind') === 'logo' ? 'logo' : 'arquivo', filename: f.name, content_type: f.type || 'application/octet-stream', size: f.size, created_at: nowIso(), url: URL.createObjectURL(f) };
    brandFiles.push(bf); return { id: bf.id };
  }
  if (seg[0] === 'clients' && seg[2] === 'brand') { const c = clients.find((x) => x.id === seg[1]); c.brand = body; return { brand: body }; }
  if (seg[0] === 'clients') {
    if (M === 'POST') { if (!body.name) err('Informe o nome do cliente.'); const c = { id: id('c'), active: 1, approval_token: Math.random().toString(36).slice(2, 12), ...body }; clients.push(c); return { id: c.id }; }
    const c = clients.find((x) => x.id === seg[1]);
    if (seg[2] === 'editorial') { c.editorial = body; return { editorial: body }; }
    if (seg[2] === 'approval-link') { c.approval_token = Math.random().toString(36).slice(2, 12); return { approval_token: c.approval_token }; }
    Object.assign(c, body); return { ok: true };
  }
  err('Rota não encontrada.', 404);
}

function setMembers(userId, clientIds) {
  for (let i = members.length - 1; i >= 0; i--) if (members[i].user_id === userId) members.splice(i, 1);
  clientIds.forEach((client_id) => members.push({ client_id, user_id: userId }));
}
