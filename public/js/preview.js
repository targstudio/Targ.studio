// Miniatura da arte e prévia de como o post fica no Instagram ou no LinkedIn.
import { esc, icon, fmtDT } from './ui.js';
import { DEMO } from './api.js';

const svg = (d, fill = 'none') => `<svg viewBox="0 0 24 24" width="22" height="22" fill="${fill}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  heart: svg('<path d="M12 20s-7-4.4-9.3-9A5 5 0 0 1 12 6a5 5 0 0 1 9.3 5c-2.3 4.6-9.3 9-9.3 9z"/>'),
  comment: svg('<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12z"/>'),
  share: svg('<path d="M22 3 11 13M22 3l-7 18-4-8-8-4z"/>'),
  save: svg('<path d="M6 3h12v18l-6-4-6 4z"/>'),
  dots: svg('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  like: svg('<path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.3 6A2 2 0 0 1 17.7 20H7"/>'),
  repost: svg('<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  music: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
};

/** Endereço da arte mais recente do post (ou null). */
export function mediaSrc(p) {
  if (DEMO) return p.asset_url || null;
  return p.asset_id ? `/api/assets/${p.asset_id}` : null;
}
const isVideo = (p) => (p.asset_type || '').startsWith('video/');
const isImage = (p) => !p.asset_type || p.asset_type.startsWith('image/');

/** Miniatura pequena da arte; sem arte, um quadrado na cor do cliente com a inicial do formato. */
export function thumb(p, label = '') {
  const src = mediaSrc(p);
  if (src && isVideo(p)) return `<span class="thumb"><video src="${esc(src)}#t=0.5" muted playsinline preload="metadata"></video><i class="thumb-play"></i></span>`;
  if (src && isImage(p)) return `<span class="thumb"><img src="${esc(src)}" alt="" loading="lazy"></span>`;
  return `<span class="thumb ph" style="background:${esc(p.client_color)}" title="Sem arte ainda">${esc(label || '')}</span>`;
}

function media(p, vertical) {
  const src = mediaSrc(p);
  if (src && isVideo(p)) return `<video src="${esc(src)}" controls playsinline preload="metadata"></video>`;
  if (src && isImage(p)) return `<img src="${esc(src)}" alt="Arte: ${esc(p.title)}">`;
  if (src) return `<a class="pv-file" href="${esc(src)}" target="_blank" rel="noopener">Abrir arquivo da arte</a>`;
  return `<div class="pv-ph${vertical ? ' v' : ''}" style="background:${esc(p.client_color)}"><b>${esc(p.title)}</b><small>Arte ainda não enviada</small></div>`;
}
const avatarOf = (c, round = true) => `<span class="pv-av${round ? '' : ' sq'}" style="background:${esc(c.color)}">${esc((c.name || '?')[0])}</span>`;
const handleOf = (c) => (c.instagram || c.name || '').replace(/^@/, '').replace(/\s+/g, '').toLowerCase();
const caption = (t) => esc(t || '').replace(/(#[\wÀ-ú]+)/g, '<span class="pv-tag">$1</span>');

function instagram(p, c) {
  const h = handleOf(c);
  const vertical = p.format === 'reels' || p.format === 'stories';
  if (vertical) {
    return `<div class="pv-ig-v"><div class="pv-v-media">${media(p, true)}</div>
      <div class="pv-v-top">${p.format === 'stories' ? '<i class="pv-bar"></i>' : '<b>Reels</b>'}</div>
      <div class="pv-v-bottom"><div class="pv-v-user">${avatarOf(c)}<b>${esc(h)}</b><span class="pv-follow">Seguir</span></div>
        ${p.format === 'reels' && p.caption ? `<p>${caption(p.caption)}</p><span class="pv-v-music">${I.music}Áudio original</span>` : ''}</div>
      ${p.format === 'reels' ? `<div class="pv-v-side">${I.heart}${I.comment}${I.share}${I.dots}</div>` : ''}</div>`;
  }
  return `<div class="pv-ig"><header>${avatarOf(c)}<b>${esc(h)}</b><span class="sp"></span>${I.dots}</header>
    <div class="pv-media sq">${media(p)}${p.format === 'carrossel' ? '<span class="pv-count">1/…</span>' : ''}</div>
    <div class="pv-actions">${I.heart}${I.comment}${I.share}<span class="sp"></span>${I.save}</div>
    ${p.format === 'carrossel' ? '<div class="pv-dots"><i class="on"></i><i></i><i></i></div>' : ''}
    <div class="pv-cap"><b>${esc(h)}</b> ${caption(p.caption) || '<span class="pv-muted">Sem legenda ainda.</span>'}</div>
    <div class="pv-when">${esc(fmtDT(p.publish_at))}</div></div>`;
}

function linkedin(p, c) {
  return `<div class="pv-li"><header>${avatarOf(c, false)}<div><b>${esc(c.linkedin || c.name)}</b><small>Página da empresa</small><small>${esc(fmtDT(p.publish_at))} · ${I.globe}</small></div><span class="sp"></span>${I.dots}</header>
    <div class="pv-li-text">${caption(p.caption) || '<span class="pv-muted">Sem texto ainda.</span>'}</div>
    <div class="pv-media">${media(p)}</div>
    <div class="pv-li-actions"><span>${I.like}Gostei</span><span>${I.comment}Comentar</span><span>${I.repost}Compartilhar</span><span>${I.share}Enviar</span></div></div>`;
}

const LABEL = { instagram: 'Instagram', linkedin: 'LinkedIn', facebook: 'Facebook', tiktok: 'TikTok' };

/** Prévia do post. Facebook e TikTok usam o mesmo desenho do Instagram, como aproximação. */
export function previewHtml(p, c, platform) {
  const plats = p.platforms?.length ? p.platforms : ['instagram'];
  const cur = plats.includes(platform) ? platform : plats[0];
  const tabs = plats.length > 1 ? `<div class="pv-tabs" role="tablist">${plats.map((x) => `<button type="button" role="tab" class="${x === cur ? 'on' : ''}" data-pvplat="${x}" aria-selected="${x === cur}">${LABEL[x] || x}</button>`).join('')}</div>` : '';
  const mock = cur === 'linkedin' ? linkedin(p, c) : instagram(p, c);
  const note = cur === 'facebook' || cur === 'tiktok' ? `<p class="pv-note">Prévia aproximada no estilo do Instagram.</p>` : '';
  return `${tabs}<div class="pv-stage">${mock}</div>${note}`;
}
