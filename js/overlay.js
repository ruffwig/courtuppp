/* CourtUp — rendu des retouches de stories et de shorts (partagé par l'éditeur et les lecteurs)
   Une publication retouchée garde son média d'origine + une description « edit » :
   { filter, bg, items:[texte | emoji | étiquette | musique], draw (calque dessin), trim:{a,b}, mute, music }
   Rien n'est réencodé : filtres, textes et autocollants sont appliqués à l'affichage, nets à toutes les tailles. */

/* ── Filtres (style Instagram) : filtre CSS + voile coloré éventuel ── */
const FX_FILTERS = [
  { id: 'none', name: 'Normal', css: '' },
  { id: 'paris', name: 'Paris', css: 'contrast(1.12) saturate(1.3) brightness(1.04)', ov: 'rgba(127,187,227,.16)', blend: 'overlay' },
  { id: 'lagos', name: 'Lagos', css: 'sepia(.22) saturate(1.45) contrast(.96) brightness(1.08)', ov: 'rgba(255,170,90,.12)', blend: 'soft-light' },
  { id: 'tokyo', name: 'Tokyo', css: 'contrast(1.28) saturate(1.35) hue-rotate(-8deg)', ov: 'linear-gradient(180deg,rgba(255,0,140,.12),rgba(0,140,255,.14))', blend: 'overlay' },
  { id: 'oslo', name: 'Oslo', css: 'grayscale(1) contrast(1.18) brightness(1.06)' },
  { id: 'lisbon', name: 'Lisbonne', css: 'sepia(.32) contrast(1.06) brightness(1.1) saturate(1.25)', ov: 'rgba(255,220,160,.14)', blend: 'multiply' },
  { id: 'nyc', name: 'New York', css: 'contrast(1.35) brightness(.9) saturate(.8)', ov: 'radial-gradient(closest-side,transparent 55%,rgba(0,0,0,.45))', blend: 'normal' },
  { id: 'miami', name: 'Miami', css: 'saturate(1.7) hue-rotate(-12deg) brightness(1.06)', ov: 'linear-gradient(200deg,rgba(255,90,180,.18),rgba(0,220,255,.12))', blend: 'soft-light' },
  { id: 'berlin', name: 'Berlin', css: 'grayscale(.55) contrast(1.22) brightness(.95)', ov: 'rgba(40,60,90,.18)', blend: 'multiply' },
  { id: 'rio', name: 'Rio', css: 'saturate(1.55) contrast(1.1) sepia(.12)', ov: 'rgba(255,200,0,.1)', blend: 'overlay' },
  { id: 'vintage', name: 'Vintage', css: 'sepia(.55) contrast(.92) brightness(1.1) saturate(.9)', ov: 'radial-gradient(closest-side,transparent 50%,rgba(60,30,0,.5))', blend: 'normal' },
  { id: 'glace', name: 'Glace', css: 'saturate(.85) hue-rotate(14deg) brightness(1.1) contrast(1.06)', ov: 'rgba(120,200,255,.16)', blend: 'soft-light' }
];
const FX_FILTER = Object.fromEntries(FX_FILTERS.map(f => [f.id, f]));
const FX_FONTS = { classic: 'Classique', strong: 'Fort', neon: 'Néon', type: 'Machine', serif: 'Élégant' };
const FX_TAGS = { loc: 'fa-location-dot', time: 'fa-clock', hash: 'fa-hashtag', mention: 'fa-at', elo: 'fa-ranking-star', date: 'fa-calendar' };
const FX_BGS = ['linear-gradient(135deg,#FF6B1A,#FF4D5E)', 'linear-gradient(135deg,#3D7BFF,#7A5CFF)', 'linear-gradient(135deg,#2FD18B,#14B8C4)', 'linear-gradient(135deg,#1B2230,#3D7BFF)', 'linear-gradient(135deg,#FF4D8D,#FFD23F)', 'linear-gradient(160deg,#0B0B0B,#3a3a3a)', 'linear-gradient(160deg,#F7F3EA,#E3D5B8)', 'linear-gradient(135deg,#00C6FF,#0072FF)'];

const fxNum = (v, a, b, d) => { v = +v; return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const fxColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#ffffff';
const fxBg = b => FX_BGS.includes(b) ? b : FX_BGS[0];
const fxLight = c => { const n = parseInt(fxColor(c).slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

function fxFilterStyle(id) { const f = FX_FILTER[id]; return f && f.css ? `filter:${f.css};` : ''; }
function fxOverlayHTML(id) {
  const f = FX_FILTER[id];
  return f && f.ov ? `<div class="fx-ov" style="background:${f.ov};mix-blend-mode:${f.blend || 'normal'}"></div>` : '';
}
/** un élément posé sur l'image (texte, emoji, étiquette, musique) */
function fxItemHTML(it, edit, i) {
  if (!it || typeof it !== 'object') return '';
  const st = `left:${fxNum(it.x, -0.2, 1.2, .5) * 100}%;top:${fxNum(it.y, -0.2, 1.2, .5) * 100}%;--s:${fxNum(it.s, .2, 8, 1)};--r:${fxNum(it.r, -720, 720, 0)}deg`;
  const di = i == null ? '' : ` data-i="${i}"`;
  if (it.k === 'text') {
    const c = fxColor(it.color), font = FX_FONTS[it.font] ? it.font : 'classic', bgm = ['none', 'box', 'soft'].includes(it.bgm) ? it.bgm : 'none';
    const al = ['left', 'center', 'right'].includes(it.align) ? it.align : 'center';
    return `<div class="fx-it fx-text f-${font} b-${bgm} a-${al}${fxLight(c) ? ' lt' : ''}"${di} style="${st};--c:${c}"><span>${esc(String(it.t || '').slice(0, 300))}</span></div>`;
  }
  if (it.k === 'emoji') return `<div class="fx-it fx-emoji"${di} style="${st}">${esc(String(it.t || '').slice(0, 16))}</div>`;
  if (it.k === 'tag') {
    const style = FX_TAGS[it.style] ? it.style : 'hash';
    return `<div class="fx-it fx-tag t-${style} v${fxNum(it.v, 0, 2, 0) | 0}"${di} style="${st}"><i class="fa-solid ${FX_TAGS[style]}"></i>${esc(String(it.t || '').slice(0, 60))}</div>`;
  }
  if (it.k === 'music') {
    const m = edit && edit.music; if (!m) return '';
    const art = safeUrl(m.art);
    const look = fxNum(it.v, 0, 2, 0) | 0;
    return `<div class="fx-it fx-music v${look}"${di} style="${st}" ${m.link ? `data-link="${esc(safeUrl(m.link))}"` : ''}>
      ${art && look !== 2 ? `<img src="${esc(art)}" alt="">` : `<span class="fx-mi"><i class="fa-solid fa-music"></i></span>`}
      <div><b>${esc(String(m.title || 'Son').slice(0, 60))}</b>${m.artist ? `<small>${esc(String(m.artist).slice(0, 50))}</small>` : ''}</div>
      <span class="eq"><i></i><i></i><i></i></span></div>`;
  }
  return '';
}
/** contenu complet d'une scène 9:16 : média filtré, voile, dessin, éléments */
function fxStageInner(edit, mediaHTML) {
  edit = edit || {};
  const items = Array.isArray(edit.items) ? edit.items.slice(0, 40) : [];
  const draw = safeUrl(edit.draw);
  return `<div class="fx-media" style="${fxFilterStyle(edit.filter)}${edit.bg && !mediaHTML ? `background:${fxBg(edit.bg)}` : ''}">${mediaHTML || ''}</div>${fxOverlayHTML(edit.filter)}
    ${draw ? `<img class="fx-draw" src="${esc(draw)}" alt="">` : ''}
    <div class="fx-items">${items.map((it, i) => fxItemHTML(it, edit)).join('')}</div>`;
}
/** applique la coupe (trim) et le son d'origine à une vidéo ; renvoie la durée utile en secondes */
function fxVideo(v, edit, { loop = true, onEnd } = {}) {
  const tr = edit && edit.trim, a = tr ? fxNum(tr.a, 0, 3600, 0) : 0, b = tr ? fxNum(tr.b, 0, 3600, 0) : 0;
  if (edit && edit.mute) { v.muted = true; v.dataset.mute = '1'; }
  if (a) { const go = () => { try { v.currentTime = a; } catch (e) {} }; v.readyState >= 1 ? go() : v.addEventListener('loadedmetadata', go, { once: true }); }
  if (b > a) v.addEventListener('timeupdate', () => {
    if (v.currentTime >= b - 0.05) { if (loop) v.currentTime = a; else { v.pause(); onEnd && onEnd(); } }
  });
  return b > a ? b - a : 0;
}
/** musique d'une publication (titre Apple Music, son CourtUp ou son importé) */
async function fxPlayMusic(m, volume = .85) {
  if (!m) return null;
  try { await need('beats'); } catch (e) { return null; }
  return window.playStoryMusic ? playStoryMusic(m, volume) : null;
}
// toucher l'autocollant musique ouvre le titre sur Apple Music (crédit de l'artiste)
document.addEventListener('click', e => {
  const m = e.target.closest('.fx-music[data-link]');
  if (!m || m.closest('.studio')) return;
  e.stopPropagation();
  const u = m.dataset.link; if (u) window.open(u, '_blank', 'noopener');
}, true);
Object.assign(window, { FX_FILTERS, FX_FILTER, FX_FONTS, FX_BGS, fxItemHTML, fxStageInner, fxVideo, fxPlayMusic, fxFilterStyle, fxOverlayHTML, fxNum });
