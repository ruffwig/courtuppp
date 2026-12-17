/* ════════════════════════════════════════════════════════
   CourtUp — noyau : Firebase, état, utilitaires, UI de base
   ════════════════════════════════════════════════════════ */
'use strict';

firebase.initializeApp(CU_CONFIG.firebase);
const db = firebase.firestore();
const auth = firebase.auth();
auth.languageCode = 'fr';                    // emails Firebase (validation, mot de passe) en français
let storage = null;
try { storage = firebase.storage(); } catch (e) { console.warn('Storage indisponible', e); }
// Pas de cache disque Firestore : il grossissait (30 Mo) et bloquait le démarrage.
// Nettoyage unique de l'ancien cache laissé par les versions précédentes.
try {
  if (!localStorage.getItem('cu_clean_v7')) {
    indexedDB.deleteDatabase('firestore/[DEFAULT]/' + CU_CONFIG.firebase.projectId + '/main');
    if (window.caches) caches.keys().then(ks => ks.filter(k => !k.startsWith('courtup-v7')).forEach(k => caches.delete(k)));
    localStorage.setItem('cu_clean_v7', '1');
  }
} catch (e) {}

const FV = firebase.firestore.FieldValue;
const TS = () => FV.serverTimestamp();

/* ───────── État global ───────── */
const S = {
  uid: null, email: '', name: 'Joueur', avatar: '', isGuest: false, isAdmin: false,
  me: {},                          // doc players/{uid}
  stats: { xp: 0, games: 0, wins: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, courtCount: 0, msgCount: 0 },
  following: new Set(),
  players: [], playersById: {},
  courts: [], coords: null,
  convs: [], notifs: [],
  view: 'home', prevViews: [], counts: {},
  unsubs: []
};
const A = {};          // registre des actions (data-act)
const ON_INPUT = {};   // registre des saisies (id → handler)

/* ───────── Petits utilitaires ───────── */
const $ = (s, r = document) => r.querySelector(s);
// images décodées hors du fil principal : défilement plus fluide
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType !== 1) continue; if (n.tagName === 'IMG') n.decoding = 'async'; else if (n.querySelectorAll) n.querySelectorAll('img:not([decoding])').forEach(i => { i.decoding = 'async'; }); } }).observe(document.documentElement, { childList: true, subtree: true });
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => {
  u = String(u || '').trim();
  return (/^https?:\/\//i.test(u) || /^data:image\//i.test(u) || /^blob:/i.test(u)) ? u : '';
};
const toDate = t => !t ? null : (t.toDate ? t.toDate() : (t instanceof Date ? t : new Date(t)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const plural = (n, w, p) => n + ' ' + (n > 1 ? (p || w + 's') : w);
const buildCid = (a, b) => [a, b].sort().join('_');

function relTime(d) {
  d = toDate(d); if (!d) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 45) return "à l'instant";
  if (s < 3600) return Math.floor(s / 60) + ' min';
  if (s < 86400) return Math.floor(s / 3600) + ' h';
  if (s < 604800) return Math.floor(s / 86400) + ' j';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
function clock(d) { d = toDate(d); return d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''; }
function dayLabel(d) {
  d = toDate(d); if (!d) return '';
  const t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
function distM(a, b, c, d) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const dLat = r(c - a), dLng = r(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
const fmtDist = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';

/* Couleurs d'avatar stables */
const AV_COLORS = ['#FF6B1A', '#3D7BFF', '#2FD18B', '#B65CFF', '#FF4D8D', '#F5A524', '#14B8C4', '#6C7BFF'];
function avColor(id) { let h = 0; for (const c of String(id || 'x')) h = (h * 31 + c.charCodeAt(0)) | 0; return AV_COLORS[Math.abs(h) % AV_COLORS.length]; }
/* images de secours et petits interrupteurs, sans code dans le HTML (compatible avec la politique de sécurité CSP) */
document.addEventListener('error', e => {
  const t = e.target; if (!t || t.tagName !== 'IMG' || !t.dataset.fb) return;
  const k = t.dataset.fb; t.removeAttribute('data-fb');
  if (k === 'court') t.src = './icons/court-default.jpg';
  else if (k === 'news') t.outerHTML = '<span class="news-ph">🏀</span>';
  else t.remove();
}, true);
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-toggle]'); if (t) t.classList.toggle(t.dataset.toggle); });
function avatar(name, url, id, extra = '') {
  const u = safeUrl(url);
  const ini = esc((String(name || '?').trim()[0] || '?').toUpperCase());
  return `<span class="av ${extra}" style="background:${avColor(id || name)}">${u ? `<img src="${esc(u)}" alt="" loading="lazy" data-fb="rm">` : ''}${u ? '' : ini}</span>`;
}
function linkify(text) {
  return esc(text).replace(/(^|\s)(#[\p{L}\p{N}_]+|@[\p{L}\p{N}_]+)/gu, '$1<span class="ht">$2</span>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
}

/* Modération : mots interdits (match sur des mots entiers) */
const BANNED = ['connard', 'connasse', 'salope', 'enculé', 'encule', 'fils de pute', 'batard', 'bâtard', 'pd', 'ntm', 'nique ta mère', 'fdp', 'gros con', 'sale noir', 'sale arabe', 'sale juif', 'négro', 'nègre', 'bougnoule', 'youpin'];
const BANNED_RE = new RegExp('(^|[^\\p{L}])(' + BANNED.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?=$|[^\\p{L}])', 'iu');
const isOffensive = t => BANNED_RE.test(String(t || ''));

/* ───────── Toasts ───────── */
function toast(msg, ico = '✅', kind = '') {
  const c = $('#toasts'); if (!c) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span class="ti">${ico}</span><span>${esc(msg)}</span>`;
  c.appendChild(el);
  while (c.children.length > 3) c.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, Math.max(kind === 'err' ? 4200 : 2600, String(msg).length * 55));
}
const toastErr = (msg, e) => { if (e) console.warn(msg, e); if (e && (e.code === 'cu/storage-off' || /^Hébergeur vidéo/.test(e.message || ''))) return toast(e.message, '⚠️', 'err'); toast(e && /permission/i.test(e.message || e.code || '') ? msg + ' (droits Firebase insuffisants)' : msg, '⚠️', 'err'); };

/* ───────── Calques (sheets, dialogues) + bouton retour ───────── */
const layerStack = [];
let histArmed = false;
function armHistory() { if (histArmed) return; try { history.pushState({ cu: 1 }, ''); histArmed = true; } catch (e) {} }
function pushLayer(close) { layerStack.push(close); armHistory(); return close; }
function dropLayer(close) { const i = layerStack.lastIndexOf(close); if (i > -1) layerStack.splice(i, 1); }
window.addEventListener('popstate', () => {
  histArmed = false;
  const close = layerStack.pop();
  if (close) close();
  else if (S.prevViews.length) go(S.prevViews.pop(), true);
  if (layerStack.length || S.prevViews.length) armHistory();
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const close = layerStack.pop(); if (close) { e.preventDefault(); close(); }
});
let wasOffline = !navigator.onLine;
window.addEventListener('offline', () => { wasOffline = true; toast('Tu es hors ligne : certaines fonctions sont limitées', '📡', 'err'); });
window.addEventListener('online', () => { if (wasOffline) { wasOffline = false; toast('De retour en ligne', '✅'); } });

function sheet({ title = '', body = '', foot = '', full = false, onClose, cls = '' } = {}) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="sheet ${full ? 'full' : ''} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"></div>
      ${title ? `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button></div>` : ''}
      <div class="sheet-body">${body}</div>
      ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
    </div>`;
  $('#layers').appendChild(scrim);
  const el = scrim.querySelector('.sheet');
  let closed = false;
  const doClose = () => {
    if (closed) return; closed = true;
    scrim.classList.remove('open');
    setTimeout(() => scrim.remove(), 380);
    onClose && onClose();
  };
  const api = { el, scrim, body: el.querySelector('.sheet-body'), close: () => { dropLayer(doClose); doClose(); } };
  scrim.addEventListener('click', e => { if (e.target === scrim || e.target.closest('[data-close]')) api.close(); });
  // glisser vers le bas pour fermer
  let y0 = null;
  el.querySelector('.sheet-grab').parentElement.addEventListener('touchstart', e => { if (api.body.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) el.style.transform = `translateY(${dy}px)`; }, { passive: true });
  el.addEventListener('touchend', e => { if (y0 == null) return; const dy = (e.changedTouches[0].clientY - y0); el.style.transform = ''; y0 = null; if (dy > 110) api.close(); });
  pushLayer(doClose);
  requestAnimationFrame(() => requestAnimationFrame(() => scrim.classList.add('open')));
  return api;
}

function dialog({ title, text = '', okText = 'Confirmer', cancelText = 'Annuler', danger = false, input = null }) {
  return new Promise(resolve => {
    const scrim = document.createElement('div');
    scrim.className = 'scrim dialog-scrim';
    const inp = input ? (input.multiline
      ? `<textarea class="input" id="dlg-in" maxlength="${input.max || 500}" placeholder="${esc(input.placeholder || '')}">${esc(input.value || '')}</textarea>`
      : `<input class="input" id="dlg-in" type="${input.type || 'text'}" maxlength="${input.max || 200}" placeholder="${esc(input.placeholder || '')}" value="${esc(input.value || '')}">`) : '';
    scrim.innerHTML = `<div class="dialog" role="alertdialog"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${inp ? `<div style="margin-bottom:14px">${inp}</div>` : ''}
      <div class="dialog-btns"><button class="btn btn-ghost" data-r="0">${esc(cancelText)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-ball'}" data-r="1">${esc(okText)}</button></div></div>`;
    $('#layers').appendChild(scrim);
    let done = false, result = input ? null : false;
    const finish = () => {
      if (done) return; done = true;
      scrim.classList.remove('open'); setTimeout(() => scrim.remove(), 300);
      resolve(result);
    };
    pushLayer(finish);
    scrim.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (e.target !== scrim && !b) return;
      if (b && b.dataset.r === '1') {
        const val = input ? (scrim.querySelector('#dlg-in').value.trim() || null) : true;
        if (input && input.required && !val) { scrim.querySelector('#dlg-in').focus(); return; }
        result = val;
      }
      dropLayer(finish); finish();
    });
    requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add('open'); const i = scrim.querySelector('#dlg-in'); if (i) i.focus(); }));
    if (input) scrim.querySelector('#dlg-in').addEventListener('keydown', e => { if (e.key === 'Enter' && !input.multiline) scrim.querySelector('[data-r="1"]').click(); });
  });
}
const confirmBox = (title, text, okText = 'Confirmer', danger = true) => dialog({ title, text, okText, danger });
const promptBox = (title, opts = {}) => dialog({ title, text: opts.text || '', okText: opts.okText || 'Valider', input: opts });

function lightbox(url) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${esc(safeUrl(url))}" alt="">`;
  $('#layers').appendChild(el);
  let closed = false;
  const close = () => { if (closed) return; closed = true; el.remove(); };
  pushLayer(close);
  el.addEventListener('click', () => { dropLayer(close); close(); });
}

function btnBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-circle-notch spin"></i> ${esc(label || '')}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

/* ───────── Contrôles segmentés et nav ───────── */
function setSeg(seg, btn) {
  if (!seg) return;
  $$('.seg-btn', seg).forEach(b => b.classList.toggle('active', b === btn));
  placeInk(seg);
}
function placeInk(seg) {
  const ink = $('.seg-ink', seg), btn = $('.seg-btn.active', seg);
  if (!ink || !btn || !btn.offsetWidth) return;
  ink.style.width = btn.offsetWidth + 'px';
  ink.style.transform = `translateX(${btn.offsetLeft - 4}px)`;
}
function placeNavLine() {
  const line = $('.nav-line'), act = $('.nav-btn.active');
  if (!line) return;
  if (!act) { line.style.opacity = 0; return; }
  line.style.opacity = 1;
  line.style.transform = `translateX(${act.offsetLeft + act.offsetWidth / 2 - 11}px)`;
}
window.addEventListener('resize', debounce(() => { $$('.seg').forEach(placeInk); placeNavLine(); }, 100));

/* ───────── Navigation entre vues ───────── */
const VIEW_HOOKS = {};
/** Joueur bloqué par moi (ses contenus et messages sont masqués) */
const isBlocked = uid => !!(uid && S.me && (S.me.blocked || []).includes(uid));
window.isBlocked = isBlocked;

/* ───────── Modules chargés à la demande (plus léger au démarrage) ─────────
   admin + ai : seulement pour les admins · beats : stories en musique · moderation : médias du chat */
const CU_VER = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || String(Date.now());
const MODS = {};
function need(name) {
  if (!MODS[name]) MODS[name] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = `./js/${name}.js?v=${CU_VER}`;
    s.onload = res; s.onerror = () => { delete MODS[name]; rej(new Error('Module ' + name + ' indisponible (connexion ?)')); };
    document.head.appendChild(s);
  });
  return MODS[name];
}
const loadAdmin = () => need('admin').then(() => need('ai'));
function startAdmin() { if (S.isAdmin) loadAdmin().then(() => listenAdmin()).catch(e => console.warn(e)); }
VIEW_HOOKS.groups = () => need('groups').then(() => { listenGroups(); renderGroups(); }).catch(e => toastErr('Groupes indisponibles', e));
VIEW_HOOKS.admin = () => loadAdmin().then(() => renderAdmin()).catch(e => toastErr('Administration indisponible', e));
window.need = need; window.loadAdmin = loadAdmin;

/* ───────── Retour haptique léger (Android ; ignoré ailleurs) ───────── */
function haptic(ms = 8) { try { if (lsGet('cu_prefs', {}).haptics !== false && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
document.addEventListener('pointerdown', e => { if (e.target.closest('.nav-btn,.nav-plus,.btn-ball,.seg-btn,.chip,.create-tile,.hub-tile,.send,.call-btn,[data-act="likePost"],[data-act="toggleLike"]')) haptic(6); }, { passive: true });

/* ───────── Installer l'application ───────── */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (typeof renderHub === 'function') renderHub(); });
window.addEventListener('appinstalled', () => { installEvt = null; lsSet('cu_installed', 1); toast('CourtUp est installée 🎉', '📲'); if (typeof renderHub === 'function') renderHub(); });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** l'app tourne dans le conteneur natif (Play Store / App Store) */
const IS_NATIVE = !!(document.querySelector('meta[name="courtup-native"]') || (window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()));
document.documentElement.classList.toggle('native', IS_NATIVE);
function canInstall() { return !IS_NATIVE && !isStandalone() && !lsGet('cu_installed', 0) && (installEvt || isIOS()); }
A.installApp = async () => {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => ({})); if (r.outcome === 'accepted') lsSet('cu_installed', 1); installEvt = null; renderHub && renderHub(); return; }
  sheet({ title: 'Installer CourtUp', body: `<p style="color:var(--muted);margin-bottom:14px">Ajoute CourtUp à ton écran d'accueil : elle s'ouvre en plein écran, comme une vraie app.</p>
    <div class="steps-ios">
      <div><b>1</b><span>Touche <i class="fa-solid fa-arrow-up-from-bracket"></i> <b>Partager</b> en bas de Safari</span></div>
      <div><b>2</b><span>Choisis <i class="fa-regular fa-square-plus"></i> <b>Sur l'écran d'accueil</b></span></div>
      <div><b>3</b><span>Touche <b>Ajouter</b> en haut à droite</span></div>
    </div>` });
};
A.dismissInstall = () => { lsSet('cu_install_hide', Date.now()); renderHub && renderHub(); };
function go(view, fromHistory = false) {
  if (!$('#v-' + view)) return;
  if (view === 'admin' && !S.isAdmin) { toast('Réservé aux administrateurs', '🚫', 'err'); return; }
  if (!fromHistory && view !== S.view) {
    if (!ROOT_VIEWS.includes(view)) { S.prevViews.push(S.view); armHistory(); }
    else S.prevViews = [];
  }
  S.view = view;
  if (COMM_VIEWS.includes(view)) lsSet('cu_comm', view === 'messages' && typeof msgTab !== 'undefined' && msgTab === 'players' ? 'players' : view);
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + view));
  const navKey = COMM_VIEWS.includes(view) ? 'community' : view;
  $$('#nav .nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === navKey));
  renderTopbar(view);
  setNavBadge(view, 0);
  requestAnimationFrame(() => $$('#v-' + view + ' .seg').forEach(placeInk));
  VIEW_HOOKS[view] && VIEW_HOOKS[view]();
}
/* Onglets du bas : Accueil · Communauté (shorts, messages, joueurs, matchs) · Activité · Profil */
const COMM_VIEWS = ['shorts', 'messages', 'matches', 'teams', 'groups'];
const ROOT_VIEWS = ['home', 'profile', 'notifs', ...COMM_VIEWS];
function goCommunity(k) {
  k = k || lsGet('cu_comm', 'shorts');
  if (k === 'players' || k === 'messages') {
    go('messages');
    const b = $(`#v-messages .seg-btn[data-tab="${k === 'players' ? 'players' : 'convs'}"]`);
    if (b && typeof A.msgTab === 'function') A.msgTab(b);
    lsSet('cu_comm', k); renderTopbar('messages');
    return;
  }
  go(COMM_VIEWS.includes(k) ? k : 'shorts');
}
A.go = el => el.dataset.view === 'community' ? goCommunity() : go(el.dataset.view);
A.comm = el => goCommunity(el.dataset.k);
A.back = () => { go(S.prevViews.length ? S.prevViews.pop() : 'home', true); };

function setNavBadge(key, n) {
  if (S.view === key && key !== 'messages') n = 0;
  S.nb = S.nb || {}; S.nb[key] = n;
  $$(`#nb-${key}, [data-nb="${esc(key)}"]`).forEach(el => { el.textContent = n > 99 ? '99+' : n; el.classList.toggle('on', n > 0); });
}
function setDot(id, n) {
  S.counts[id] = n;
  $$(`#${id}, [data-dot="${esc(id)}"]`).forEach(el => { el.textContent = n > 99 ? '99+' : n; el.classList.toggle('on', n > 0); });
}

/* ───────── Barre du haut (selon l'onglet) ───────── */
const LOGO = `<span class="logo"><svg viewBox="0 0 64 64"><use href="#ball"/></svg><span class="wordmark">Court<span>Up</span></span></span>`;
function renderTopbar(view = S.view) {
  document.body.dataset.view = view; // utilisé par le style (barres en verre selon la page)
  const comm = COMM_VIEWS.includes(view);
  document.body.classList.toggle('in-comm', comm);
  const tb = $('#topbar'); if (!tb) return;
  const shown = { home: 1, map: 1, profile: 1, shorts: 1, messages: 1, matches: 1, teams: 1, groups: 1 };
  tb.classList.toggle('hide', !shown[view]);
  if (!shown[view]) return;
  const dot = id => `<span class="dot-count" data-dot="${esc(id)}"></span>`;
  const msgs = `<button class="icon-btn" data-act="comm" data-k="messages" aria-label="Messages"><i class="fa-regular fa-paper-plane"></i>${dot('msg-count')}</button>`;
  const admin = S.isAdmin ? `<button class="icon-btn" data-act="go" data-view="admin" aria-label="Administration"><i class="fa-solid fa-shield-halved"></i>${dot('admin-count')}</button>` : '';
  const search = `<button class="icon-btn" data-act="openSearch" aria-label="Rechercher"><i class="fa-solid fa-magnifying-glass"></i></button>`;
  let l = '', c = '', r = '';
  if (view === 'home') { l = msgs; c = LOGO; r = search + admin; }
  if (view === 'map') { l = `<button class="icon-btn" data-act="back" aria-label="Retour"><i class="fa-solid fa-chevron-left"></i></button>`; c = '<span class="tb-title">Terrains</span>'; r = `<button class="icon-btn" data-act="locateMe" aria-label="Me localiser"><i class="fa-solid fa-location-crosshairs"></i></button>`; }
  if (view === 'profile') { c = '<span class="tb-title">Profil</span>'; r = admin + `<button class="icon-btn" data-act="go" data-view="settings" aria-label="Réglages"><i class="fa-solid fa-gear"></i></button>`; }
  if (comm) {
    const k = view === 'messages' ? (typeof msgTab !== 'undefined' && msgTab === 'players' ? 'players' : 'messages') : view;
    c = '<span class="tb-title">Communauté</span>';
    r = (view === 'shorts' ? `<button class="icon-btn" data-act="newShort" aria-label="Publier un short"><i class="fa-solid fa-video"></i></button>`
      : view === 'matches' ? `<button class="icon-btn" data-act="openCreateMatch" aria-label="Créer un match"><i class="fa-solid fa-plus"></i></button>`
      : view === 'teams' && typeof teamOf === 'function' && !teamOf(S.uid) ? `<button class="icon-btn" data-act="createTeam" aria-label="Créer une équipe"><i class="fa-solid fa-plus"></i></button>`
      : view === 'groups' ? `<button class="icon-btn" data-act="groupNew" aria-label="Créer un groupe"><i class="fa-solid fa-plus"></i></button>` : '') + search;
    const pills = [['shorts', 'Shorts', ''], ['messages', 'Messages', 'msg-count'], ['players', 'Joueurs', ''], ['matches', 'Matchs', ''], ['teams', 'Équipes', ''], ['groups', 'Groupes', '']];
    tb.dataset.seg = '1';
    $('#tb-seg') || tb.insertAdjacentHTML('beforeend', '<div class="tb-seg" id="tb-seg" role="tablist"></div>');
    $('#tb-seg').innerHTML = pills.map(([key, lab, d]) => `<button class="comm-pill ${key === k ? 'on' : ''}" role="tab" aria-selected="${key === k}" data-act="comm" data-k="${esc(key)}">${lab}${d ? dot(d) : key === 'matches' ? '<span class="dot-count" data-nb="matches"></span>' : ''}</button>`).join('');
  } else { delete tb.dataset.seg; $('#tb-seg') && $('#tb-seg').remove(); }
  tb.classList.toggle('titled', view !== 'home');
  $('#tb-left').innerHTML = l; $('#tb-center').innerHTML = c; $('#tb-right').innerHTML = r;
  Object.entries(S.counts).forEach(([id, n]) => setDot(id, n));
  Object.entries(S.nb || {}).forEach(([k, n]) => setNavBadge(k, n));
}

/* ───────── Délégation d'évènements ───────── */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.act];
  if (fn) { e.preventDefault(); e.stopPropagation(); try { fn(el, e); } catch (err) { console.error(err); } }
});
document.addEventListener('input', e => { const h = ON_INPUT[e.target.id]; if (h) h(e.target, e); });

/* ───────── Niveaux, XP & badges ───────── */
const LEVELS = [
  { name: 'Rookie', min: 0, ico: '🛡️' },
  { name: 'All-Star', min: 500, ico: '⭐' },
  { name: 'MVP', min: 1500, ico: '🏆' },
  { name: 'Hall of Fame', min: 3000, ico: '💎' },
  { name: 'Legend', min: 6000, ico: '👑' }
];
function levelOf(xp = 0) {
  let i = 0; LEVELS.forEach((l, k) => { if (xp >= l.min) i = k; });
  const cur = LEVELS[i], next = LEVELS[i + 1];
  const pct = next ? Math.round((xp - cur.min) / (next.min - cur.min) * 100) : 100;
  return { ...cur, next, pct };
}
const BADGES = [
  { id: 'shooter', ico: '🎯', name: 'Shooter', desc: '10 points ou plus en un match' },
  { id: 'defender', ico: '🛡️', name: 'Défenseur', desc: '3 contres ou plus en un match' },
  { id: 'playmaker', ico: '👟', name: 'Passeur', desc: '5 passes ou plus en un match' },
  { id: 'clutch', ico: '🏆', name: 'Clutch', desc: 'Première victoire' },
  { id: 'scout', ico: '📍', name: 'Scout', desc: '3 terrains proposés' },
  { id: 'social', ico: '🤝', name: 'Social', desc: '50 messages envoyés' },
  { id: 'veteran', ico: '⚡', name: 'Vétéran', desc: '10 matchs joués' },
  { id: 'legend', ico: '👑', name: 'Légende', desc: 'Niveau Legend atteint' }
];
function myBadges() { return new Set([...(S.me.badges || []), ...lsGet('cu_badges_' + S.uid, [])]); }
function earnBadge(id) {
  if (!S.uid || S.isGuest) return;
  const have = myBadges(); if (have.has(id)) return;
  const b = BADGES.find(x => x.id === id); if (!b) return;
  have.add(id); lsSet('cu_badges_' + S.uid, [...have]);
  S.me.badges = [...have];
  db.collection('players').doc(S.uid).set({ badges: FV.arrayUnion(id) }, { merge: true }).catch(() => {});
  toast('Badge débloqué : ' + b.name, b.ico, 'xp');
}
function checkBadges() {
  const s = S.stats;
  if (s.games >= 10) earnBadge('veteran');
  if (s.wins >= 1) earnBadge('clutch');
  if ((s.courtCount || 0) >= 3) earnBadge('scout');
  if ((s.msgCount || 0) >= 50) earnBadge('social');
  if (levelOf(s.xp).name === 'Legend') earnBadge('legend');
}
let xpQueue = 0, xpTimer = null;
function addXP(n, reason) {
  if (!S.uid || S.isGuest || !n) return;
  const before = levelOf(S.stats.xp).name;
  S.stats.xp = (S.stats.xp || 0) + n;
  xpQueue += n;
  clearTimeout(xpTimer);
  xpTimer = setTimeout(() => {
    const inc = xpQueue; xpQueue = 0;
    db.collection('userStats').doc(S.uid).set({ xp: FV.increment(inc) }, { merge: true }).catch(() => {});
    db.collection('players').doc(S.uid).set({ xp: FV.increment(inc) }, { merge: true }).catch(() => {});
  }, 800);
  if (reason) toast(`+${n} XP · ${reason}`, '⚡', 'xp');
  const after = levelOf(S.stats.xp);
  if (after.name !== before) setTimeout(() => { window.fx && fx.confetti({ n: 180 }); toast('Niveau ' + after.name + ' atteint !', after.ico, 'xp'); }, 900);
  window.renderHero && renderHero();
  checkBadges();
}

/* ───────── Notifications & journal ───────── */
function notify(toId, data) {
  if (!toId || toId === S.uid || !S.uid) return Promise.resolve();
  return db.collection('notifications').add({
    toId, fromId: S.uid, fromName: S.name, fromAvatar: S.avatar || '',
    read: false, seen: false, createdAt: TS(), ...data
  }).catch(() => {});
}
/** Prévient mes abonnés d'une nouvelle publication (post, short, story, sondage, match) */
const FRIEND_KIND = {
  post: ['a publié une photo', '📸'], video: ['a publié une vidéo', '🎥'], text: ['a publié un post', '📝'], short: ['a publié un short', '🎬'],
  story: ['a ajouté une story', '⭕'], poll: ['a lancé un sondage', '📊'], match: ['organise un match', '🏀']
};
/** même notification à plusieurs joueurs : lots de 10, car les règles vérifient chaque destinataire (blocage) */
async function notifyMany(ids, data) {
  const list = [...new Set(ids)].filter(id => id && id !== S.uid);
  for (let i = 0; i < list.length; i += 8) {
    const b = db.batch();
    list.slice(i, i + 8).forEach(toId => b.set(db.collection('notifications').doc(), { toId, read: false, seen: false, createdAt: TS(), ...data }));
    await b.commit().catch(e => console.warn('notifications', e));
  }
}
window.notifyMany = notifyMany;
/** emails des joueurs (admins seulement) : id → email */
async function privateEmails() { const m = new Map(); try { (await db.collection('private').get()).forEach(d => m.set(d.id, d.data().email || '')); } catch (e) {} return m; }
window.privateEmails = privateEmails;
function notifyFollowers(kind, extra = {}) {
  if (!S.uid || S.isGuest) return;
  const ids = new Set(S.me && S.me.followers || []);
  S.players.forEach(p => { if ((p.following || []).includes(S.uid)) ids.add(p.id); });
  ids.delete(S.uid);
  // anti-spam : une seule alerte par type toutes les 10 min (stories en rafale…)
  const key = 'cu_fn_' + kind; if (Date.now() - lsGet(key, 0) < 10 * 60000) return;
  lsSet(key, Date.now());
  const [verb] = FRIEND_KIND[kind] || ['a publié'];
  const list = [...ids].slice(0, 400);
  // lots de 10 : les règles vérifient pour chaque destinataire qu'il ne m'a pas bloqué (20 lectures max par lot)
  for (let i = 0; i < list.length; i += 8) {
    const b = db.batch();
    list.slice(i, i + 8).forEach(toId => b.set(db.collection('notifications').doc(), {
      toId, fromId: S.uid, fromName: S.name, fromAvatar: S.avatar || '', read: false, seen: false, createdAt: TS(),
      type: 'friend_post', kind, title: S.name + ' ' + verb, ...extra
    }));
    b.commit().catch(() => {});
  }
}
function logAction(action, icon = '📌', extra = {}) {
  return db.collection('activity_logs').add({ action, icon, userId: S.uid, userName: S.name, createdAt: TS(), ...extra }).catch(() => {});
}
function report(type, targetId, targetName, extra = {}) {
  if (S.isGuest) return toast('Crée un compte pour signaler', '⚠️', 'err');
  const reasons = ['Contenu inapproprié', 'Insultes ou harcèlement', 'Spam ou arnaque', 'Faux terrain ou infos erronées', 'Autre'];
  const sh = sheet({
    title: 'Signaler',
    body: `<p style="color:var(--muted);margin-bottom:12px">Pourquoi signales-tu ${esc(targetName || 'ce contenu')} ? Un admin va vérifier.</p>
      <div class="menu-list">${reasons.map(r => `<button class="menu-item" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <label class="field" style="margin-top:14px"><span>Détails (facultatif)</span><textarea id="rep-details" maxlength="400"></textarea></label>`
  });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-reason]'); if (!b) return;
    try {
      await db.collection('reports').add({
        type, targetId, targetName: targetName || '', reason: b.dataset.reason,
        details: $('#rep-details', sh.el).value.trim(), reporterId: S.uid, reporterName: S.name,
        status: 'open', createdAt: TS(), ...extra
      });
      sh.close(); toast('Signalement envoyé. Merci !', '🚩');
    } catch (err) { toastErr("Impossible d'envoyer le signalement", err); }
  });
}

/* ───────── Images & fichiers ───────── */
function compressImage(file, max = 1280, quality = .82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve(b) : reject(new Error('compression')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
    img.src = url;
  });
}
const blobToDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

/** Envoie un fichier sur Firebase Storage. Les images sont compressées.
 *  Si Storage échoue et que c'est une image, on retombe sur une data-URL légère. */
/* Envoi d'un média : Firebase Storage, sinon hébergeur vidéo configuré par l'admin (Cloudinary, gratuit),
   sinon photo compressée gardée directement dans la base. Les vidéos ont forcément besoin d'un hébergeur. */
const MIME_BY_EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg' };
const mimeOf = f => f.type || MIME_BY_EXT[((f.name || '').split('.').pop() || '').toLowerCase()] || '';
let MEDIA_CFG = null, storageDown = false;
function loadMediaCfg() { return MEDIA_CFG ? Promise.resolve(MEDIA_CFG) : db.collection('config').doc('media').get().then(d => (MEDIA_CFG = d.exists ? d.data() : {})).catch(() => (MEDIA_CFG = {})); }
const STORAGE_OFF = "L'envoi de vidéos est désactivé : le projet Firebase est sur le forfait gratuit, qui ne permet plus le stockage de fichiers. L'administrateur doit passer Firebase au forfait Blaze ou configurer un hébergeur vidéo (Admin → Hébergement des vidéos).";
const isBillingErr = e => /402|billing|blaze|spark|pricing|no longer supports|project.*not.*found|storage\/unknown|storage\/project|storage\/bucket/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || '') + ' ' + String((e && e.customData && e.customData.serverResponse) || ''));
function cloudUpload(blob, kind, onProgress) {
  return new Promise((res, rej) => {
    const fd = new FormData(); fd.append('file', blob); fd.append('upload_preset', MEDIA_CFG.preset); fd.append('folder', 'courtup');
    const x = new XMLHttpRequest();
    x.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(MEDIA_CFG.cloud)}/${kind === 'image' ? 'image' : 'video'}/upload`);
    x.upload.onprogress = ev => ev.lengthComputable && onProgress && onProgress(ev.loaded / ev.total);
    x.onload = () => { try { const j = JSON.parse(x.responseText); if (x.status < 300 && j.secure_url) res(j.secure_url); else rej(new Error('Hébergeur vidéo : ' + ((j.error && j.error.message) || x.status))); } catch (e) { rej(e); } };
    x.onerror = () => rej(new Error('Hébergeur vidéo injoignable'));
    x.send(fd);
  });
}
async function uploadMedia(file, folder, onProgress, opts = {}) {
  const type = mimeOf(file);
  const isImg = type.startsWith('image/');
  const isVid = type.startsWith('video/') || (!type && folder === 'shorts');
  const isAud = type.startsWith('audio/');
  const kind = isVid ? 'video' : isAud ? 'audio' : 'image';
  let blob = file;
  if (isImg && type !== 'image/gif' && !opts.keepPng) blob = await compressImage(file, folder === 'avatars' ? 400 : 1600, folder === 'avatars' ? .85 : .82);
  let lastErr = null;
  if (storage && !storageDown) {
    try {
      const ext = isVid || isAud ? ((file.name.split('.').pop() || (isVid ? 'mp4' : 'mp3')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'mp4') : opts.keepPng ? 'png' : 'jpg';
      const ref = storage.ref(`${folder}/${S.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`);
      const task = ref.put(blob, { contentType: isVid ? (type || 'video/mp4') : isAud ? type : opts.keepPng ? 'image/png' : 'image/jpeg' });
      await new Promise((res, rej) => task.on('state_changed', s => onProgress && onProgress(s.bytesTransferred / s.totalBytes), rej, res));
      return { url: await task.snapshot.ref.getDownloadURL(), type: kind };
    } catch (e) {
      console.warn('Upload Storage échoué', e); lastErr = e;
      if (isBillingErr(e)) storageDown = true;
    }
  }
  await loadMediaCfg();
  if (MEDIA_CFG && MEDIA_CFG.cloud && MEDIA_CFG.preset) return { url: await cloudUpload(blob, kind, onProgress), type: kind };
  if (isImg) {
    if (opts.keepPng) { const d = await blobToDataURL(blob); if (d.length < 700000) return { url: d, type: 'image' }; }
    const small = await compressImage(file, folder === 'avatars' ? 256 : 900, .7);
    return { url: await blobToDataURL(small), type: 'image' };
  }
  if (storageDown || isBillingErr(lastErr) || !storage) { const er = new Error(STORAGE_OFF); er.code = 'cu/storage-off'; throw er; }
  throw lastErr || new Error('Envoi impossible');
}
function pickFile(accept, multiple = false) {
  return new Promise(resolve => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple; i.style.display = 'none';
    i.onchange = () => { resolve(Array.from(i.files || [])); i.remove(); };
    document.body.appendChild(i); i.click();
  });
}
function videoDuration(file) {
  return new Promise(r => {
    const v = document.createElement('video'); v.preload = 'metadata';
    v.onloadedmetadata = () => { r(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => r(0);
    setTimeout(() => r(0), 4000);
    v.muted = true; v.playsInline = true;
    v.src = URL.createObjectURL(file);
  });
}

function requireAccount(what = 'faire ça') {
  if (S.isGuest || !S.uid) { toast('Crée un compte pour ' + what, '⚠️', 'err'); return false; }
  return true;
}

/* Joueur (depuis le cache ou Firestore) */
async function getPlayer(id) {
  if (S.playersById[id]) return S.playersById[id];
  try { const d = await db.collection('players').doc(id).get(); if (d.exists) { const p = { id, ...d.data() }; S.playersById[id] = p; return p; } } catch (e) {}
  return { id, name: 'Joueur' };
}
/* Groupes : actions chargées à la demande (js/groups.js) */
['groupNew', 'groupJoinCode', 'groupOpen'].forEach(n => { A[n] = (el, e) => need('groups').then(() => { listenGroups(); return A[n](el, e); }); });
