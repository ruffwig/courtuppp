/* ════════════════════════════════════════════════════════
   CourtUp — carte des terrains
   ════════════════════════════════════════════════════════ */
let map = null, markerLayer = null, meMarker = null, tiles = {}, tileKey = null;
let mapFilter = 'all', addMode = false, newMarker = null, selectedCourt = null;
let geoWatch = null, firstFix = true;
const COURT_FALLBACK = '';

const COURT_OPTS = {
  type: ['Extérieur', 'Intérieur', 'Couvert', 'Demi-terrain'],
  panneau: ['Standard rectangulaire', 'Panneau Plexiglas', 'Panneau métal', 'Panneau bois', 'Sans panneau', 'Inconnu'],
  arceau: ['Arceau standard', 'Arceau avec filet', 'Arceau anti-vandalisme', 'Arceau pliable', 'Arceau mural', 'Sans arceau'],
  sol: ['Bitume', 'Béton', 'Parquet', 'Sol synthétique', 'Carrelage', 'Gravier'],
  etat: ['Bon état', 'Correct', 'Dégradé'],
  parking: ['Pas de parking', 'Parking gratuit', 'Parking payant', 'Parking à proximité']
};
const OPT_ICO = { 'Extérieur': '☀️', 'Intérieur': '🏟️', 'Couvert': '⛱️', 'Demi-terrain': '◐', 'Bon état': '💎', 'Correct': '👌', 'Dégradé': '💥', 'Bitume': '🛣️', 'Béton': '🧱', 'Parquet': '🪵', 'Sol synthétique': '🟩', 'Carrelage': '🔲', 'Gravier': '🪨', 'Pas de parking': '🚫', 'Parking gratuit': '🅿️', 'Parking payant': '💶', 'Parking à proximité': '📍' };

function courtRating(t) {
  const r = t.ratings || {}; const v = Object.values(r).filter(n => typeof n === 'number');
  return v.length ? { avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : { avg: 0, n: 0 };
}
/** Joueurs CourtUp sur le terrain en ce moment : en ligne à moins de 1 km (terrain le plus proche), ou check-in actif */
function playersAt(t) {
  const R = CU_CONFIG.presenceRadius || 1000; const out = new Map();
  S.players.forEach(p => { if (p.id !== S.uid && isOnline(p) && (p.atCourt ? p.atCourt === t.id : !('atCourt' in p) && p.lat && p.lng && distM(p.lat, p.lng, t.lat, t.lng) <= R)) out.set(p.id, p); });
  const me = S.playersById[S.uid];
  if (me && courtHere() === t.id) out.set(S.uid, { ...me, id: S.uid, name: S.name, avatarUrl: S.avatar });
  (S.checkins || []).forEach(c => { if (c.courtId === t.id && !out.has(c.userId)) out.set(c.userId, { id: c.userId, name: c.userName, avatarUrl: c.avatarUrl, checkin: true }); });
  return [...out.values()];
}

/* ───────── Initialisation ───────── */
function initMap() {
  if (map) { setTimeout(() => map.invalidateSize(), 60); return; }
  const c0 = pendingView || (S.coords ? { lat: S.coords.lat, lng: S.coords.lng, z: 13 } : homeCenter());
  map = L.map('map', { zoomControl: false, attributionControl: true, preferCanvas: true, tap: true }).setView([c0.lat, c0.lng], c0.z || 13);
  pendingView = null;
  setMapGestures();
  // Fonds Esri « Canvas » : gratuits et sans clé (CARTO exige désormais une clé API)
  const att = 'Tuiles © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, HERE, Garmin, © OpenStreetMap';
  const esri = (name, extra = {}) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, maxZoom: 19, attribution: att, ...extra });
  tiles.dark = L.layerGroup([esri('World_Dark_Gray_Base'), esri('World_Dark_Gray_Reference', { attribution: '' })]);
  tiles.light = L.layerGroup([esri('World_Light_Gray_Base'), esri('World_Light_Gray_Reference', { attribution: '' })]);
  applyMapTheme();
  new MutationObserver(applyMapTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  markerLayer = L.layerGroup().addTo(map);
  map.on('click', onMapClick);
  map.on('movestart zoomstart', () => { mapMoving = true; });
  map.on('moveend', () => { mapMoving = false; if (markersDirty) renderMarkers(); });
  map.on('moveend', debounce(onMapMove, 180));
  renderMarkers();
  if (S.coords) placeMe();
  setTimeout(() => map.invalidateSize(), 120);
}
function applyMapTheme() {
  if (!map) return;
  const k = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  if (k === tileKey) return;
  if (tileKey) map.removeLayer(tiles[tileKey]);
  tiles[k].addTo(map); tileKey = k;
}

/* ───────── Terrains : chargement par zone (la base en contient ~15 000) ───────── */
const courtMap = new Map();
function syncCourts() {
  S.courts = [...courtMap.values()];
  renderMarkers(); renderTerrainsPage(); renderMiniMapSoon();
  if (courtSheet && courtSheet.courtId && courtMap.has(courtSheet.courtId)) fillCourtSheet(courtMap.get(courtSheet.courtId));
}
const syncCourtsSoon = debounce(syncCourts, 150);
function upsertCourt(id, d) {
  if (typeof d.lat !== 'number' || typeof d.lng !== 'number') return;
  courtMap.set(id, { id, ...d });
}
/* Terrains chargés par cellules de 0,25° de latitude (requête simple, sans index composite),
   gardées 6 h sur l'appareil (IndexedDB) : on ne relit plus des centaines de terrains à chaque ouverture.
   Les nouveaux terrains arrivent quand même en direct (écoute des 25 derniers ajoutés). */
const CELL = 0.25, CELL_TTL = 6 * 3600e3;
const courtCache = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('courtup', 1); r.onupgradeneeded = () => r.result.createObjectStore('cells'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (mode, fn) => open().then(d => new Promise(res => { const t = d.transaction('cells', mode), st = t.objectStore('cells'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => res(null); })).catch(() => null);
  return { get: k => tx('readonly', st => st.get(k)), set: (k, v) => tx('readwrite', st => st.put(v, k)), clear: () => tx('readwrite', st => st.clear()) };
})();
const plainData = d => { const o = {}; for (const k in d) { const v = d[k]; o[k] = v && typeof v.toMillis === 'function' ? v.toMillis() : v; } return o; };
const loadedCells = new Map();
function loadCell(k) {
  if (loadedCells.has(k)) return loadedCells.get(k);
  const p = (async () => {
    const key = 'c' + k, cached = await courtCache.get(key);
    if (cached && cached.docs) { cached.docs.forEach(([id, d]) => upsertCourt(id, d)); syncCourtsSoon(); if (Date.now() - cached.at < CELL_TTL) return; }
    const snap = await db.collection('terrains').where('lat', '>=', +(k * CELL).toFixed(3)).where('lat', '<', +((k + 1) * CELL).toFixed(3)).limit(2500).get();
    const docs = [];
    snap.forEach(d => { const data = plainData(d.data()); upsertCourt(d.id, data); docs.push([d.id, data]); });
    syncCourtsSoon();
    courtCache.set(key, { at: Date.now(), docs });
  })();
  loadedCells.set(k, p);
  p.catch(e => { loadedCells.delete(k); console.warn('terrains', e); });
  return p;
}
async function loadCourtsAround(lat, lng, span = 0.12) {
  const ps = [];
  for (let k = Math.floor((lat - span) / CELL); k <= Math.floor((lat + span) / CELL); k++) ps.push(loadCell(k));
  courtsLoading++;
  try { await Promise.all(ps); } catch (e) {} finally { courtsLoading--; renderMiniMapSoon && renderMiniMapSoon(); }
}
let courtsLoading = 0;
/** après une modification d'un terrain : le cache local sera relu */
function dropCourtCache() { courtCache.clear(); }
window.dropCourtCache = dropCourtCache;
/** Terrain par id (cache ou Firestore) */
async function getCourt(id, fresh = false) {
  if (!id) return null;
  if (!fresh && courtMap.has(id)) return courtMap.get(id);
  try { const d = await db.collection('terrains').doc(id).get(); if (d.exists) { upsertCourt(d.id, d.data()); syncCourtsSoon(); return courtMap.get(id); } courtMap.delete(id); }
  catch (e) {}
  return courtMap.get(id) || null;
}
window.getCourt = getCourt;
/** Ouvre la carte sur un terrain précis */
async function openCourtById(id) {
  go('map');
  const t = await getCourt(id);
  if (!t) return toast('Terrain introuvable (supprimé ?)', 'ℹ️');
  setTimeout(() => { if (map) map.setView([t.lat, t.lng], 16); openCourt(t.id); }, 250);
}
window.openCourtById = openCourtById;
function listenCourts() {
  // terrains récents en temps réel (validations, suppressions)
  let first = true;
  const unsub = db.collection('terrains').orderBy('createdAt', 'desc').limit(25).onSnapshot(snap => {
    let added = 0;
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') { /* sorti du top 25 ou supprimé : vérifié à l'ouverture */ return; }
      if (!courtMap.has(ch.doc.id)) added++;
      upsertCourt(ch.doc.id, ch.doc.data());
    });
    if (!first && added) setNavBadge('map', added);
    first = false; syncCourtsSoon();
  }, err => console.warn('terrains', err));
  S.unsubs.push(unsub);
  const c = S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] };
  loadCourtsAround(c.lat, c.lng, 0.15);
}

const PIN_SVG = `<svg viewBox="0 0 40 50" aria-hidden="true"><path d="M20 48.5S3.5 30.6 3.5 19a16.5 16.5 0 0 1 33 0C36.5 30.6 20 48.5 20 48.5z" fill="var(--ball)" stroke="#fff" stroke-width="2"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="20" cy="19" r="9"/><path d="M11 19h18M20 10v18M14.2 12.3c2.4 1.9 3.6 4.1 3.6 6.7s-1.2 4.8-3.6 6.7M25.8 12.3c-2.4 1.9-3.6 4.1-3.6 6.7s1.2 4.8 3.6 6.7"/></g></svg>`;
const COURT_IMG = './icons/court-default.jpg';
const courtImg = t => safeUrl(t.imageUrl) || (t.photos || []).map(safeUrl).find(Boolean) || COURT_IMG;
function pinIcon(t) {
  const r = courtRating(t);
  const live = playersAt(t).length > 0;
  return L.divIcon({
    className: '', iconSize: [40, 50], iconAnchor: [20, 49],
    html: `<div class="pin ${live ? 'live' : ''} ${selectedCourt === t.id ? 'sel' : ''}">${PIN_SVG}${live ? `<span class="pin-live">${playersAt(t).length}</span>` : r.n ? `<span class="pin-rate"><i class="fa-solid fa-star"></i>${r.avg.toFixed(1).replace('.', ',')}</span>` : ''}</div>`
  });
}
/* Filtres combinables : type, sol, éclairé, joueurs présents, mieux notés, favoris (mémorisés) */
let mapF = Object.assign({ type: 'all', sol: [], lit: false, live: false, top: false, fav: false }, lsGet('cu_mapf', {}));
const courtLit = t => { try { const g = typeof t.osmTags === 'string' ? JSON.parse(t.osmTags) : t.osmTags || {}; if (g.lit === 'yes') return true; } catch (e) {} return /éclair/i.test((t.description || '') + ' ' + (t.eclairage || '')); };
const nFilters = () => (mapF.type !== 'all') + mapF.sol.length + mapF.lit + mapF.live + mapF.top + mapF.fav;
function filteredCourts() {
  const fav = new Set((S.me && S.me.savedCourts) || []);
  return S.courts.filter(t => {
    if (mapF.type !== 'all' && t.type !== mapF.type) return false;
    if (mapF.sol.length && !mapF.sol.includes(t.sol)) return false;
    if (mapF.lit && !courtLit(t)) return false;
    if (mapF.live && !playersAt(t).length) return false;
    if (mapF.top && courtRating(t).avg < 4) return false;
    if (mapF.fav && !fav.has(t.id)) return false;
    return true;
  });
}
let zoomHintShown = false;
/* Marqueurs : mis à jour par différence (on ne recrée que ce qui change), jamais pendant un zoom ou un glissement,
   et au dézoom un seul point par carré de 7 px pour ne pas dessiner des milliers de points superposés. */
const shownMarkers = new Map();   // id → { m, key }
let mapMoving = false, markersDirty = false, dotRenderer = null;
function renderMarkers() {
  if (!map || !markerLayer) return;
  if (mapMoving) { markersDirty = true; return; }
  markersDirty = false;
  dotRenderer = dotRenderer || L.canvas({ padding: 0.3 });
  const z = map.getZoom();
  const bounds = map.getBounds().pad(0.25);
  let vis = filteredCourts().filter(t => bounds.contains([t.lat, t.lng]));
  const pins = z >= 12 && vis.length <= 250;
  if (!pins && vis.length > 400) {
    const seen = new Set(), keep = [];
    vis.forEach(t => { const pt = map.latLngToContainerPoint([t.lat, t.lng]); const k = Math.round(pt.x / 7) + ':' + Math.round(pt.y / 7); if (t.id === selectedCourt || !seen.has(k)) { seen.add(k); keep.push(t); } });
    vis = keep.slice(0, 4000);
  }
  const want = new Set();
  vis.forEach(t => {
    const asPin = pins || t.id === selectedCourt;
    const n = asPin ? playersAt(t).length : 0, r = asPin ? courtRating(t) : null;
    const key = asPin ? 'p' + n + (selectedCourt === t.id ? 's' : '') + (r.n ? r.avg.toFixed(1) : '') : 'd' + (z >= 11 ? 7 : 5);
    want.add(t.id);
    const cur = shownMarkers.get(t.id);
    if (cur && cur.key === key) return;
    if (cur) markerLayer.removeLayer(cur.m);
    let m;
    if (asPin) m = L.marker([t.lat, t.lng], { icon: pinIcon(t), riseOnHover: true, title: t.name || 'Terrain', zIndexOffset: selectedCourt === t.id ? 500 : 0 });
    else m = L.circleMarker([t.lat, t.lng], { renderer: dotRenderer, radius: z >= 11 ? 7 : 5, color: '#fff', weight: 2, fillColor: '#FF6A00', fillOpacity: 1 });
    m.on('click', e => { L.DomEvent.stopPropagation(e); if (addMode) return; if (selectedCourt === t.id) openCourt(t.id); else selectCourt(t.id, false); });
    markerLayer.addLayer(m);
    shownMarkers.set(t.id, { m, key });
  });
  shownMarkers.forEach((v, id) => { if (!want.has(id)) { markerLayer.removeLayer(v.m); shownMarkers.delete(id); } });
}
function onMapMove() {
  const sel = selectedCourt && courtMap.get(selectedCourt);
  if (sel && !map.getBounds().contains([sel.lat, sel.lng])) selectedCourt = null;
  renderMarkers();
  const z = map.getZoom();
  if (z < 9) { if (!zoomHintShown) { zoomHintShown = true; toast('Zoome sur une ville pour voir ses terrains', '🔍'); } return; }
  const b = map.getBounds(), c = map.getCenter();
  const span = Math.min(1.2, Math.max(0.08, (b.getNorth() - b.getSouth()) * 0.8));
  loadCourtsAround(c.lat, c.lng, span).then(() => renderTerrainsPage());
}
const FILTER_LABELS = { all: 'Tous', 'Extérieur': 'Extérieur', 'Couvert': 'Couvert', 'Intérieur': 'Intérieur', 'Demi-terrain': 'Demi-terrain', live: 'Joueurs présents', top: 'Mieux notés (4★ et +)' };
A.mapFilters = () => {
  const f = JSON.parse(JSON.stringify(mapF));
  const SOLS = ['Bitume', 'Béton', 'Sol synthétique', 'Parquet', 'Gravier'];
  const TYPES = [['all', 'Tous'], ['Extérieur', 'Extérieur'], ['Couvert', 'Couvert'], ['Intérieur', 'Intérieur'], ['Demi-terrain', 'Demi-terrain']];
  const sh = sheet({
    title: 'Filtrer les terrains',
    body: `<div class="onb-label" style="margin-top:0">Type</div><div class="onb-chips">${TYPES.map(([k, l]) => `<button class="chip ${f.type === k ? 'active' : ''}" data-type="${k}">${l}</button>`).join('')}</div>
      <div class="onb-label">Sol</div><div class="onb-chips">${SOLS.map(s => `<button class="chip ${f.sol.includes(s) ? 'active' : ''}" data-sol="${s}">${s}</button>`).join('')}</div>
      <div class="onb-label">Options</div>
      <div class="set-group">${[['lit', 'fa-lightbulb', 'Éclairé le soir'], ['live', 'fa-user-group', 'Joueurs présents maintenant'], ['top', 'fa-star', 'Bien notés (4★ et +)'], ['fav', 'fa-heart', 'Mes favoris']].map(([k, i, l]) => `<div class="set-row"><span class="si" style="background:var(--surface-2);color:var(--ball)"><i class="fa-solid ${i}"></i></span><span>${l}</span><label class="switch"><input type="checkbox" data-opt="${k}" ${f[k] ? 'checked' : ''}><i></i></label></div>`).join('')}</div>`,
    foot: `<button class="btn btn-ghost" id="mf-reset" style="flex:0 0 auto">Réinitialiser</button><button class="btn btn-ball" id="mf-apply">Afficher les terrains</button>`
  });
  const count = () => { const keep = mapF; mapF = f; const n = filteredCourts().length; mapF = keep; $('#mf-apply', sh.el).textContent = n ? `Afficher ${plural(n, 'terrain')}` : 'Aucun terrain'; };
  sh.body.addEventListener('click', e => {
    const ty = e.target.closest('[data-type]'), so = e.target.closest('[data-sol]');
    if (ty) { f.type = ty.dataset.type; $$('[data-type]', sh.el).forEach(x => x.classList.toggle('active', x === ty)); }
    if (so) { const s = so.dataset.sol; f.sol = f.sol.includes(s) ? f.sol.filter(x => x !== s) : [...f.sol, s]; so.classList.toggle('active'); }
    count();
  });
  sh.body.addEventListener('change', e => { const k = e.target.dataset.opt; if (k) { f[k] = e.target.checked; count(); } });
  $('#mf-reset', sh.el).addEventListener('click', () => { Object.assign(f, { type: 'all', sol: [], lit: false, live: false, top: false, fav: false }); $$('[data-type],[data-sol]', sh.el).forEach(x => x.classList.toggle('active', x.dataset.type === 'all')); $$('[data-opt]', sh.el).forEach(x => x.checked = false); count(); });
  $('#mf-apply', sh.el).addEventListener('click', () => { mapF = f; lsSet('cu_mapf', mapF); sh.close(); applyFilters(); });
  count();
};
function applyFilters() {
  $('#filter-dot') && $('#filter-dot').classList.toggle('hidden', !nFilters());
  renderMarkers(); renderTerrainsPage();
}
A.mapFilter = el => { const k = el.dataset.f; mapF = { type: 'all', sol: [], lit: false, live: k === 'live', top: k === 'top', fav: false }; if (!['all', 'live', 'top'].includes(k)) mapF.type = k; lsSet('cu_mapf', mapF); applyFilters(); };

/* ───────── Page Terrains ───────── */
function courtDist(t) { return S.coords ? distM(S.coords.lat, S.coords.lng, t.lat, t.lng) : null; }
function courtSub(t) { const d = courtDist(t); return [t.city || t.type || 'Terrain', d != null ? fmtDist(d).replace('.', ',') : ''].filter(Boolean).join(' · '); }
function selectCourt(id, pan = true) {
  selectedCourt = id; renderMarkers(); renderCourtCard();
  const t = S.courts.find(c => c.id === id);
  if (t && map && pan) map.panTo([t.lat, t.lng], { animate: true });
}
function renderCourtCard() {
  const el = $('#court-card'); if (!el) return;
  const list = filteredCourts();
  let t = S.courts.find(c => c.id === selectedCourt);
  if (!t && list.length) { const r = map ? map.getCenter() : (S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] }); let best = Infinity; list.forEach(c => { const d = distM(r.lat, r.lng, c.lat, c.lng); if (d < best) { best = d; t = c; } }); }
  if (!t) { el.innerHTML = `<div class="empty" style="padding:26px"><b>Aucun terrain ici</b>Ajoute le premier avec le bouton sur la carte.</div>`; return; }
  const r = courtRating(t);
  el.innerHTML = `<div class="court-card" data-act="openCourtCard" data-id="${esc(t.id)}">
    <img src="${esc(courtImg(t))}" alt="" data-fb="court">
    <div class="cc-main"><b>${esc(t.name || 'Terrain')}</b><small>${esc(courtSub(t))}</small>
      <div class="rate"><i class="fa-solid fa-star"></i>${r.n ? r.avg.toFixed(1).replace('.', ',') : '—'} <span>(${r.n ? plural(r.n, 'avis', 'avis') : 'pas encore noté'})</span>${playersAt(t).length ? `<span class="live-n sm"><i></i>${playersAt(t).length} en ce moment</span>` : ''}</div></div>
    <span class="cc-go"><i class="fa-solid fa-chevron-right"></i></span></div>`;
}
A.openCourtCard = el => openCourt(el.dataset.id);
function renderTerrainsPage() {
  $('#filter-dot') && $('#filter-dot').classList.toggle('hidden', !nFilters());
  if (!$('#near-list')) return;
  renderCourtCard();
  const q = ($('#map-search').value || '').trim().toLowerCase();
  let list = filteredCourts().filter(t => !q || [t.name, t.city, t.type, t.sol, t.address].some(v => (v || '').toLowerCase().includes(q)));
  const ref = map ? map.getCenter() : (S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] });
  const dRef = t => distM(ref.lat, ref.lng, t.lat, t.lng);
  list = list.map(t => [dRef(t), t]).filter(([d]) => q || d < 15000).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  $('#near-count').textContent = list.length ? (list.length > 99 ? '99+ terrains' : plural(list.length, 'terrain')) : '';
  $('#near-list').innerHTML = list.slice(0, 12).map(t => {
    const r = courtRating(t), here = playersAt(t).length, d = courtDist(t);
    return `<div class="row near-row" data-act="openCourtCard" data-id="${esc(t.id)}"><img src="${esc(courtImg(t))}" alt="" loading="lazy" data-fb="court">
      <div class="row-main"><b>${esc(t.name || 'Terrain')}</b><small>${esc(t.type || 'Extérieur')}${r.n ? ' · ★ ' + r.avg.toFixed(1).replace('.', ',') : ''}${here ? ' · ' + plural(here, 'joueur') + ' sur place' : ''}</small></div>
      <div class="row-side">${d != null ? fmtDist(d) : ''}</div></div>`;
  }).join('') || `<div class="empty" style="padding:24px">${q ? 'Aucun terrain pour « ' + esc(q) + ' »' : 'Aucun terrain pour ce filtre'}</div>`;
  if (typeof renderMapMatches === 'function') renderMapMatches();
}
window.renderTerrainsPage = renderTerrainsPage;
let mapFullClose = null, fullByAdd = false;
A.toggleMapFull = () => {
  const card = $('#map-card'); const full = !card.classList.contains('full');
  const btn = $('[data-act="toggleMapFull"] i');
  const apply = on => { card.classList.toggle('full', on); btn.className = 'fa-solid ' + (on ? 'fa-compress' : 'fa-expand'); setMapGestures(); setTimeout(() => map && map.invalidateSize(), 320); };
  if (full) { apply(true); mapFullClose = () => { apply(false); mapFullClose = null; fullByAdd = false; if (addMode) A.toggleAddMode(); }; pushLayer(mapFullClose); }
  else if (mapFullClose) { const f = mapFullClose; dropLayer(f); f(); }
};

/* Écran tactile : dans la page, la carte ne « vole » pas le défilement (un doigt fait défiler la page).
   Toucher la carte l'ouvre en plein écran, où on la déplace librement. */
const TOUCH = matchMedia('(pointer: coarse)').matches;
function setMapGestures() {
  if (!map) return;
  const full = $('#map-card') && $('#map-card').classList.contains('full');
  const free = !TOUCH || full || addMode;
  ['dragging', 'touchZoom', 'doubleClickZoom'].forEach(h => map[h] && (free ? map[h].enable() : map[h].disable()));
  $('#map-card') && $('#map-card').classList.toggle('locked', !free);
}
let pendingView = null;
function homeCenter() {
  const c = lsGet('cu_center', null) || lsGet('cu_lastpos', null);
  if (c && c.lat) return { lat: c.lat, lng: c.lng, z: 13 };
  return { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1], z: 13 };
}
/* ───────── Mini-carte de l'accueil ───────── */
let mini = null, miniLayer = null, miniTiles = null, miniTileKey = null;
function miniCenter() { return S.coords ? { lat: S.coords.lat, lng: S.coords.lng, z: 13 } : homeCenter(); }
function initMiniMap() {
  if (mini || !window.L || !$('#mini-map')) return;
  const c = miniCenter();
  mini = L.map('mini-map', { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, preferCanvas: true }).setView([c.lat, c.lng], c.z);
  const esri = n => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${n}/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, maxZoom: 19 });
  miniTiles = { dark: L.layerGroup([esri('World_Dark_Gray_Base'), esri('World_Dark_Gray_Reference')]), light: L.layerGroup([esri('World_Light_Gray_Base'), esri('World_Light_Gray_Reference')]) };
  const theme = () => { const k = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; if (k === miniTileKey) return; if (miniTileKey) mini.removeLayer(miniTiles[miniTileKey]); miniTiles[k].addTo(mini); miniTileKey = k; };
  theme(); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  miniLayer = L.layerGroup().addTo(mini);
  loadCourtsAround(c.lat, c.lng, .12).catch(() => {});
  renderMiniMap();
}
function renderMiniMap() {
  const list = $('#hc-list'); if (!list) return;
  const c = miniCenter();
  if (mini) {
    if (S.coords && !mini._centeredOnMe) { mini.setView([c.lat, c.lng], 13); mini._centeredOnMe = true; }
    miniLayer.clearLayers();
    const b = mini.getBounds().pad(.2);
    S.courts.filter(t => b.contains([t.lat, t.lng])).slice(0, 400).forEach(t => {
      const n = playersAt(t).length;
      if (n) miniLayer.addLayer(L.marker([t.lat, t.lng], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span class="mini-live">${n}</span>` }), interactive: false }));
      else miniLayer.addLayer(L.circleMarker([t.lat, t.lng], { radius: 5, color: '#fff', weight: 1.5, fillColor: getComputedStyle(document.documentElement).getPropertyValue('--ball').trim() || '#FF6A00', fillOpacity: 1, interactive: false }));
    });
    if (S.coords) miniLayer.addLayer(L.circleMarker([S.coords.lat, S.coords.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#0A84FF', fillOpacity: 1, interactive: false }));
  }
  const near = S.courts.map(t => [distM(c.lat, c.lng, t.lat, t.lng), t]).filter(([d]) => d < 15000).sort((a, b) => a[0] - b[0]).slice(0, 8);
  const live = S.courts.reduce((n, t) => n + (distM(c.lat, c.lng, t.lat, t.lng) < 15000 ? playersAt(t).length : 0), 0);
  $('#hc-live').innerHTML = live ? `<span class="live-dot"></span>${plural(live, 'joueur')} sur les terrains` : '';
  list.innerHTML = near.length ? near.map(([d, t]) => {
    const n = playersAt(t).length, r = courtRating(t);
    return `<button class="hc-card" data-act="hcCourt" data-id="${esc(t.id)}"><img src="${esc(courtImg(t))}" alt="" loading="lazy" data-fb="court"><div><b>${esc(t.name || 'Terrain')}</b><small>${fmtDist(d)}${n ? ` · <span class="hc-n">${n} sur place</span>` : r.n ? ` · ★ ${r.avg.toFixed(1).replace('.', ',')}` : ''}</small></div></button>`;
  }).join('') : courtsLoading ? `<div class="hc-skel"><i></i><i></i><i></i></div>` : `<div class="hc-empty">${S.coords ? 'Aucun terrain connu à moins de 15 km.' : 'Active ta position pour voir les terrains autour de toi.'}<div class="hc-empty-btns">${S.coords ? '' : '<button class="btn btn-ball btn-sm" data-act="locateMe"><i class="fa-solid fa-location-crosshairs"></i> Activer ma position</button>'}<button class="btn btn-ghost btn-sm" data-act="openFullMap" data-focus="add"><i class="fa-solid fa-plus"></i> Ajouter un terrain</button></div></div>`;
}
const renderMiniMapSoon = debounce(() => { if (S.view === 'home') renderMiniMap(); }, 250);
A.hcCourt = (el, e) => { e && e.stopPropagation(); openCourtById(el.dataset.id); };
A.openFullMap = el => {
  if (mini) { const c = mini.getCenter(); pendingView = { lat: c.lat, lng: c.lng, z: mini.getZoom() + 1 }; }
  const focus = el && el.dataset.focus;
  go('map');
  if (map && pendingView) { map.setView([pendingView.lat, pendingView.lng], pendingView.z); pendingView = null; }
  if (focus === 'search') setTimeout(() => $('#map-search') && $('#map-search').focus(), 350);
  if (focus === 'add') setTimeout(() => { if (!addMode) A.toggleAddMode(); }, 450);
};
function homeMapHook() { requestAnimationFrame(() => { initMiniMap(); if (mini) { mini.invalidateSize(); renderMiniMap(); } }); }

/* ───────── Géolocalisation ───────── */
function startGeo() {
  if (!navigator.geolocation || lsGet('cu_prefs', {}).geo === false) return;
  if (geoWatch != null) return;
  let lastPub = 0;
  let lastLL = null, lastCourt = undefined;
  geoWatch = navigator.geolocation.watchPosition(pos => {
    S.coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    placeMe();
    if (firstFix) {
      firstFix = false; if (map) map.setView([S.coords.lat, S.coords.lng], 14); loadCourtsAround(S.coords.lat, S.coords.lng, 0.15); renderTerrainsPage(); renderMiniMapSoon();
      const prev = lsGet('cu_lastpos', null);
      lsSet('cu_lastpos', { lat: +S.coords.lat.toFixed(2), lng: +S.coords.lng.toFixed(2) });
      if (!prev || distM(prev.lat, prev.lng, S.coords.lat, S.coords.lng) > 20000) { typeof loadHubWeather === 'function' && loadHubWeather(true); }
    }
    // présence publiée seulement si on a vraiment bougé (150 m) ou changé de terrain, et au plus toutes les 90 s
    const court = courtHere();
    const moved = !lastLL || distM(lastLL.lat, lastLL.lng, S.coords.lat, S.coords.lng) > 150;
    if ((moved || court !== lastCourt) && Date.now() - lastPub > 90000) { lastPub = Date.now(); lastLL = { ...S.coords }; lastCourt = court; publishPresence(); checkArrival(); }
  }, err => { if (err.code === 1) console.info('Géolocalisation refusée'); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}
function placeMe() {
  if (!map || !S.coords) return;
  const ll = [S.coords.lat, S.coords.lng];
  if (meMarker) meMarker.setLatLng(ll);
  else meMarker = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me-pin"><i></i></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 1000, interactive: false }).addTo(map);
}
A.locateMe = () => {
  if (!navigator.geolocation) return toast('Géolocalisation non disponible', '⚠️', 'err');
  if (S.coords && map) { map.flyTo([S.coords.lat, S.coords.lng], 15, { duration: .8 }); return; }
  navigator.geolocation.getCurrentPosition(p => {
    S.coords = { lat: p.coords.latitude, lng: p.coords.longitude }; placeMe();
    map && map.flyTo([S.coords.lat, S.coords.lng], 15, { duration: .8 });
    startGeo();
  }, () => toast('Autorise la localisation dans ton navigateur', '📍', 'err'), { enableHighAccuracy: true, timeout: 15000 });
};

/** terrain le plus proche à moins de 1 km (présence automatique), ou null */
function courtHere(radius) {
  if (!S.coords) return null;
  let best = null, bd = Infinity;
  S.courts.forEach(t => { const d = distM(S.coords.lat, S.coords.lng, t.lat, t.lng); if (d < bd) { bd = d; best = t; } });
  return best && bd <= (radius || CU_CONFIG.presenceRadius || 1000) ? best.id : null;
}
window.courtHere = courtHere;
/* Notifie les abonnés quand j'arrive sur un terrain (une fois par terrain et par jour) */
function checkArrival() {
  if (!S.coords || S.isGuest) return;
  let best = null, bd = Infinity;
  S.courts.forEach(t => { const d = distM(S.coords.lat, S.coords.lng, t.lat, t.lng); if (d < bd) { bd = d; best = t; } });
  if (!best || bd > CU_CONFIG.courtRadius) return;
  const key = 'cu_arrival_' + best.id + '_' + new Date().toDateString();
  if (lsGet(key, false)) return; lsSet(key, true);
  publishPresence({ lastCourt: best.name || '', lastCourtId: best.id });
  const followers = (S.me.followers || []).slice(0, 400);
  notifyMany(followers, { fromId: S.uid, fromName: S.name, fromAvatar: S.avatar || '', type: 'court_arrival',
    courtId: best.id, courtName: best.name || 'un terrain', title: 'Sur le terrain', body: `${S.name} est à ${best.name || 'un terrain'}` });
}

/* ───────── Recherche ───────── */
async function searchCourtsByName(q) {
  q = q.trim(); if (q.length < 2) return [];
  const variants = [...new Set([q, q.charAt(0).toUpperCase() + q.slice(1).toLowerCase(), q.toLowerCase()])];
  const out = [];
  await Promise.all(variants.map(v => db.collection('terrains').orderBy('name').startAt(v).endAt(v + '\uf8ff').limit(15).get()
    .then(s => s.forEach(d => { upsertCourt(d.id, d.data()); if (!out.some(x => x.id === d.id)) out.push(courtMap.get(d.id)); })).catch(() => {})));
  if (out.length) syncCourtsSoon();
  return out.filter(Boolean);
}
window.searchCourtsByName = searchCourtsByName;
async function searchPlace(q) {
  if (!q.trim()) return;
  try {
    let local = S.courts.find(t => (t.name || '').toLowerCase().includes(q.toLowerCase()));
    if (!local) { const found = await searchCourtsByName(q); local = found[0]; }
    if (local) { map.flyTo([local.lat, local.lng], 16, { duration: .8 }); selectCourt(local.id, false); return; }
    const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&accept-language=fr`);
    const d = await r.json();
    if (d[0]) map.flyTo([+d[0].lat, +d[0].lon], 14, { duration: .9 });
    else toast('Aucun lieu trouvé pour « ' + q + ' »', '🔍');
  } catch (e) { toast('Recherche indisponible', '⚠️', 'err'); }
}

/* ───────── Fiche terrain (popup maquette) ───────── */
let courtSheet = null;
function openCourt(id) {
  const t = courtMap.get(id); if (!t) return openCourtById(id);
  getCourt(id, true).then(f => { if (!f) { courtSheet && courtSheet.close(); toast('Ce terrain a été supprimé', 'ℹ️'); } });
  if (selectedCourt !== id) { selectedCourt = id; renderMarkers(); renderCourtCard(); }
  if (courtSheet) courtSheet.close();
  courtSheet = sheet({
    cls: 'court-pop', body: '<div id="court-detail"></div>',
    foot: `<div class="pop-foot" style="display:flex;gap:10px;flex:1"><button class="btn btn-line" data-act="courtGo" data-id="${esc(t.id)}"><i class="fa-solid fa-location-arrow"></i> Itinéraire</button><button class="btn btn-ball" data-act="courtChat" data-id="${esc(t.id)}"><i class="fa-regular fa-comment"></i> Chat</button></div>`,
    onClose: () => { courtSheet = null; }
  });
  courtSheet.courtId = id;
  fillCourtSheet(t);
  loadCourtWeather(t);
  loadCourtPhotos(t);
  courtAddress(t).then(a => { const el = $('#pop-addr-txt'); if (el && a) el.textContent = a; });
}
window.openCourt = openCourt;
async function courtAddress(t) {
  if (t.address) return t.address;
  const k = 'cu_addr_' + t.id; const c = lsGet(k, null); if (c) return c;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${t.lat}&lon=${t.lng}&zoom=17&accept-language=fr`);
    const d = await r.json(); const a = d.address || {};
    const txt = [[a.house_number, a.road || a.pedestrian || a.square || a.park].filter(Boolean).join(' '), [a.postcode, a.city || a.town || a.village || a.suburb].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    if (txt) lsSet(k, txt); return txt;
  } catch (e) { return ''; }
}
function starsRO(avg) {
  let h = ''; for (let i = 1; i <= 5; i++) h += `<i class="fa-${avg >= i - .25 ? 'solid fa-star' : avg >= i - .75 ? 'solid fa-star-half-stroke' : 'regular fa-star'}"></i>`;
  return h;
}
function occupancy(n) {
  if (!n) return ['var(--green)', 'Disponible', 'Personne sur place'];
  if (n <= 3) return ['var(--green)', 'Disponible', 'Peu fréquenté'];
  if (n <= 9) return ['var(--yellow)', 'Animé', 'Ça joue'];
  return ['var(--red)', 'Bondé', 'Prévois d\'attendre'];
}
function courtAbout(t) {
  if (t.description) return t.description;
  const bits = [`Terrain ${(t.type || 'extérieur').toLowerCase()}${t.sol ? ' en ' + t.sol.toLowerCase() : ''}`];
  if (t.panneau && t.panneau !== 'Inconnu') bits.push(t.panneau.toLowerCase().replace(/^panneau /, 'panneau '));
  if (t.arceau) bits.push(t.arceau.toLowerCase());
  let txt = bits.join(', ') + '.';
  if (t.etat) txt += ' État : ' + t.etat.toLowerCase() + '.';
  if (t.parking) txt += ' ' + t.parking + '.';
  return txt;
}
/* ───────── Météo du terrain : gardée 15 min, réaffichée à chaque mise à jour de la fiche ───────── */
const courtWeather = new Map();
function weatherTile(t) {
  const w = courtWeather.get(t.id);
  if (!w) return `<span class="pt-ico">⛅</span><div><b>…</b><small>Météo</small></div>`;
  if (w.err) return `<span class="pt-ico">🌤️</span><div><b>Météo</b><small>Indisponible</small></div>`;
  return `<span class="pt-ico">${w.ico}</span><div><b>${w.t}°C</b><small>${esc(w.label)}${w.wind >= 25 ? ' · vent ' + w.wind + ' km/h' : ''}</small></div>`;
}
async function loadCourtWeather(t) {
  const c = courtWeather.get(t.id);
  if (c && !c.err && Date.now() - c.at < 15 * 60000) return;
  let w = await fetchWeather(t.lat, t.lng);
  if (!w) { await new Promise(r => setTimeout(r, 1500)); w = await fetchWeather(t.lat, t.lng); }   // un 2e essai si le réseau a sauté
  courtWeather.set(t.id, w ? { ...w, at: Date.now() } : { err: true, at: Date.now() });
  const el = $('#pop-weather'); if (el && courtSheet && courtSheet.courtId === t.id) el.innerHTML = weatherTile(t);
}

/* ───────── Photos libres (Wikimedia Commons) prises à moins de 150 m, si le terrain n'a pas de photo ───────── */
const commonsPhotos = new Map();
async function loadCourtPhotos(t) {
  if (safeUrl(t.imageUrl) || (t.photos || []).some(safeUrl) || commonsPhotos.has(t.id)) return;
  commonsPhotos.set(t.id, []);
  try {
    const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggscoord=${t.lat}|${t.lng}&ggsradius=150&ggsnamespace=6&ggslimit=30&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=900`;
    const d = await (await fetch(u)).json();
    const pages = Object.values((d.query && d.query.pages) || {});
    const strip = h => String(h || '').replace(/<[^>]*>/g, '').trim();
    const list = pages.filter(p => /basket|panier|playground|city.?stade|terrain/i.test(p.title + ' ' + strip(((p.imageinfo || [])[0] || {}).extmetadata?.ImageDescription?.value)))
      .map(p => { const i = (p.imageinfo || [])[0] || {}; const m = i.extmetadata || {};
        return { url: i.thumburl || i.url, page: i.descriptionurl, author: strip(m.Artist && m.Artist.value).slice(0, 60) || 'Wikimedia Commons', license: strip(m.LicenseShortName && m.LicenseShortName.value) }; })
      .filter(p => safeUrl(p.url) && /^https:\/\/upload\.wikimedia\.org\//.test(p.url)).slice(0, 6);
    commonsPhotos.set(t.id, list);
    if (list.length && courtSheet && courtSheet.courtId === t.id) fillCourtSheet(t);
  } catch (e) { /* pas de photo libre : l'image par défaut reste */ }
}

/* ───────── Équipement : mini illustrations (arceau, panneau, état, parking) ───────── */
function equipIcon(kind, v) {
  const s = (inner, vb = '0 0 48 48') => `<svg viewBox="${vb}" width="44" height="44" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const cross = '<path d="M8 8l32 32" stroke="#FF4D4F" stroke-width="3.2"/>';
  v = v || '';
  if (kind === 'panneau') {
    const fill = /Plexiglas/.test(v) ? 'rgba(120,190,255,.28)' : /métal/.test(v) ? '#9AA0A8' : /bois/.test(v) ? '#B07A45' : 'rgba(255,255,255,.12)';
    const stroke = /Plexiglas/.test(v) ? '#78BEFF' : /bois/.test(v) ? '#8A5A2B' : 'currentColor';
    return s(`<rect x="6" y="9" width="36" height="24" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="2.4"/><rect x="17" y="17" width="14" height="10" rx="1" stroke="#FF6B1A" stroke-width="2.2"/><path d="M24 33v8" stroke="currentColor" stroke-width="2.4"/>${/Sans/.test(v) ? cross : ''}`);
  }
  if (kind === 'arceau') {
    const net = /filet|standard|pliable/i.test(v) && !/Sans/.test(v);
    return s(`<path d="M8 8h32" stroke="currentColor" stroke-width="2" opacity=".45"/><ellipse cx="24" cy="18" rx="13" ry="4" stroke="#FF6B1A" stroke-width="3"/>`
      + (net ? '<path d="M12 19l4 18M36 19l-4 18M18 21l3 16M30 21l-3 16M24 22v15M15 28h18M17 34h14" stroke="currentColor" stroke-width="1.4" opacity=".8"/>' : '')
      + (/anti-vandalisme/.test(v) ? '<path d="M14 22c3 4 7 4 10 0s7-4 10 0M14 30c3 4 7 4 10 0s7-4 10 0" stroke="currentColor" stroke-width="2.4"/>' : '')
      + (/pliable/.test(v) ? '<path d="M24 22v6l5 3" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="28" r="1.6" fill="currentColor"/>' : '')
      + (/mural/.test(v) ? '<path d="M6 8v34" stroke="currentColor" stroke-width="3"/><path d="M6 18h5" stroke="currentColor" stroke-width="2.4"/>' : '')
      + (/Sans/.test(v) ? cross : ''));
  }
  if (kind === 'etat') {
    const lv = /Bon/.test(v) ? 3 : /Correct/.test(v) ? 2 : /Dégradé/.test(v) ? 1 : 0;
    const col = ['#8A8A94', '#FF4D4F', '#FFC53D', '#34D399'][lv];
    return s(`<path d="M8 32a16 16 0 0 1 32 0" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M8 32a16 16 0 0 1 ${lv >= 3 ? '32 0' : lv === 2 ? '16 -16' : '4.7 -11.3'}" stroke="${col}" stroke-width="3.4"/><path d="M24 32l${lv >= 3 ? '9 -8' : lv === 2 ? '0 -11' : '-8 -7'}" stroke="currentColor" stroke-width="2.6"/><circle cx="24" cy="32" r="2.6" fill="currentColor"/>`);
  }
  if (kind === 'parking') {
    const bg = /gratuit/.test(v) ? '#2F7DF6' : /payant/.test(v) ? '#2F7DF6' : /proximité/.test(v) ? '#2F7DF6' : '#5C5C66';
    return s(`<rect x="9" y="8" width="30" height="30" rx="7" fill="${bg}"/><path d="M19 32V15h6.5a5 5 0 0 1 0 10H19" stroke="#fff" stroke-width="3.2"/>`
      + (/payant/.test(v) ? '<circle cx="38" cy="38" r="7.5" fill="#FFC53D"/><path d="M40.5 35.2a3.4 3.4 0 1 0 0 5.6M34.6 37h4.4M34.6 39.2h4.4" stroke="#3A2A00" stroke-width="1.5"/>' : '')
      + (/gratuit/.test(v) ? '<circle cx="38" cy="38" r="7.5" fill="#34D399"/><path d="M34.6 38.2l2.4 2.4 4.4-4.8" stroke="#053" stroke-width="2"/>' : '')
      + (/proximité/.test(v) ? '<circle cx="38" cy="38" r="7.5" fill="#fff"/><path d="M34.5 38h6.5M38.4 35.2l2.8 2.8-2.8 2.8" stroke="#2F7DF6" stroke-width="2"/>' : '')
      + (/Pas de/.test(v) ? cross : ''));
  }
  return '';
}
function equipCard(kind, label, v) {
  return `<div class="equip"><span class="equip-ico">${equipIcon(kind, v)}</span><small>${label}</small><b>${esc(v || 'Non renseigné')}</b></div>`;
}

function fillCourtSheet(t) {
  const box = $('#court-detail'); if (!box) return;
  const r = courtRating(t); const my = (t.ratings || {})[S.uid] || 0;
  const here = playersAt(t);
  const photos = [...new Set([safeUrl(t.imageUrl), ...(t.photos || []).map(safeUrl)].filter(Boolean))];
  // photos libres enregistrées sur le terrain (photoCredits) ou trouvées à l'ouverture : auteur et licence affichés
  const cred = new Map((t.photoCredits || []).filter(c => c && safeUrl(c.url)).map(c => [c.url, c]));
  const free = photos.length ? [] : (commonsPhotos.get(t.id) || []);
  const imgs = photos.length ? photos : free.length ? free.map(p => p.url) : [COURT_IMG];
  const creditOf = u => cred.get(u) || free.find(p => p.url === u);
  const credLine = c => 'Photo : ' + c.author + (c.license ? ' · ' + c.license : '') + ' · Wikimedia Commons';
  const [oc, ol, os] = occupancy(here.length);
  const saved = (S.me.savedCourts || []).includes(t.id);
  box.innerHTML = `
    <div class="pop-head"><span></span>${LOGO}<button class="pop-close" data-close aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="pop-gallery">
      <div class="pop-track" id="pop-track">${imgs.map(u => `<img src="${esc(u)}" alt="" data-act="zoom" data-url="${esc(u)}" data-fb="court">`).join('')}</div>
      <span class="pop-badge"><i class="fa-solid fa-location-dot"></i>${esc(t.type === 'Intérieur' ? 'Gymnase' : t.type === 'Demi-terrain' ? 'Demi-terrain' : t.type === 'Couvert' ? 'Couvert' : 'Playground')}</span>
      ${S.isGuest ? '' : `<button class="pop-addphoto" data-act="courtAddPhoto" data-id="${esc(t.id)}" aria-label="Ajouter une photo"><i class="fa-solid fa-camera"></i></button>`}
      ${imgs.length > 1 ? `<span class="pop-count" id="pop-count">1 / ${imgs.length}</span>` : ''}
      ${creditOf(imgs[0]) ? `<a class="pop-credit" id="pop-credit" href="${esc(safeUrl(creditOf(imgs[0]).page) || '#')}" target="_blank" rel="noopener">${esc(credLine(creditOf(imgs[0])))}</a>` : `<a class="pop-credit hidden" id="pop-credit" target="_blank" rel="noopener"></a>`}
    </div>
    <div class="pop-title"><div><h2>${esc(t.name || 'Terrain')}</h2><div class="pop-addr"><i class="fa-solid fa-location-dot"></i><span id="pop-addr-txt">${esc(t.address || lsGet('cu_addr_' + t.id, '') || (courtDist(t) != null ? 'À ' + fmtDist(courtDist(t)) + ' de toi' : 'Adresse…'))}</span></div></div>
      <button class="pop-iconbtn ${saved ? 'on' : ''}" data-act="courtSave" data-id="${esc(t.id)}" aria-label="Enregistrer"><i class="fa-${saved ? 'solid' : 'regular'} fa-bookmark"></i></button>
      <button class="pop-iconbtn" data-act="courtQR" data-id="${esc(t.id)}" aria-label="QR code du terrain"><i class="fa-solid fa-qrcode"></i></button><button class="pop-iconbtn" data-act="courtShare" data-id="${esc(t.id)}" aria-label="Partager"><i class="fa-solid fa-share-nodes"></i></button></div>
    <div class="pop-rating"><b>${r.n ? r.avg.toFixed(1).replace('.', ',') : '—'}</b><span class="stars-ro">${starsRO(r.avg)}</span><span>(${r.n ? plural(r.n, 'avis', 'avis') : 'aucun avis'})</span></div>
    <div class="pop-tiles">
      <div class="pop-tile"><span class="pt-dot" style="background:${oc}"></span><div><b>${ol}</b><small>${esc(os)}</small></div></div>
      <div class="pop-tile" id="pop-weather">${weatherTile(t)}</div>
      <div class="pop-tile"><span class="pt-ico"><i class="fa-solid fa-table-cells-large"></i></span><div><b>${esc(t.sol || 'Terrain')}</b><small>${esc(t.type || 'Extérieur')}</small></div></div>
    </div>
    <div class="live-banner ${here.length ? 'on' : ''}">
      <span class="live-dot ${here.length ? '' : 'off'}"></span>
      <div style="flex:1"><b>${here.length ? plural(here.length, 'joueur') + ' sur le terrain en ce moment' : 'Aucun joueur CourtUp sur le terrain'}</b><small>${here.length ? 'Joueurs connectés à moins de 1 km ou check-in' : 'Arrive à moins de 1 km : tu apparais automatiquement'}</small></div>
      ${(S.checkins || []).some(c => c.courtId === t.id && c.userId === S.uid) ? `<button class="btn btn-ghost btn-xs" data-act="courtLeave" data-id="${esc(t.id)}">Je pars</button>` : (S.isGuest ? '' : `<button class="btn btn-ball btn-xs" data-act="courtCheckin" data-id="${esc(t.id)}">J'y suis</button>`)}
    </div>
    ${here.length ? `<div class="who-here">${here.map(p => `<button data-act="openProfile" data-id="${esc(p.id)}" style="text-align:center;font-size:12px;width:62px">${avatar(p.name, p.avatarUrl, p.id, 'av-50')}${esc(p.id === S.uid ? 'Toi' : (p.name || '').split(' ')[0])}</button>`).join('')}</div>` : ''}
    <div class="pop-issues" id="pop-issues"></div>
    <div class="pop-about"><h3>À propos</h3><p>${esc(courtAbout(t))}</p></div>
    <h3 style="margin:18px 0 8px">${my ? 'Ta note' : 'Note ce terrain'}</h3>
    <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= my ? 'on' : ''}" data-act="rateCourt" data-id="${esc(t.id)}" data-n="${n}" aria-label="${n} étoile${n > 1 ? 's' : ''}"><i class="fa-solid fa-star"></i></button>`).join('')}</div>
    <div class="pop-more">
      <button class="btn btn-ghost btn-sm" data-act="courtMatch" data-id="${esc(t.id)}"><i class="fa-solid fa-basketball"></i> Match ici</button>
      <button class="btn btn-ghost btn-sm" data-act="courtPost" data-id="${esc(t.id)}"><i class="fa-solid fa-pen"></i> Publier</button>
      <button class="btn btn-ghost btn-sm" data-act="courtReport" data-id="${esc(t.id)}"><i class="fa-solid fa-flag"></i> Signaler</button>
      ${S.isAdmin ? `<button class="btn btn-ghost btn-sm" data-act="adminEditCourt" data-id="${esc(t.id)}" data-col="terrains"><i class="fa-solid fa-pen-to-square"></i> Modifier</button><button class="btn btn-danger btn-sm" data-act="adminDeleteCourt" data-id="${esc(t.id)}"><i class="fa-solid fa-trash"></i></button>` : ''}
    </div>
    <h3 style="margin:18px 0 0">Équipement</h3>
    <div class="equip-grid">${equipCard('arceau', 'Arceau', t.arceau)}${equipCard('panneau', 'Panneau', t.panneau)}${equipCard('etat', 'État', t.etat)}${equipCard('parking', 'Parking', t.parking)}</div>
    <p class="muted-sm" style="margin-top:14px;font-weight:500">${t.addedByName ? 'Proposé par ' + esc(t.addedByName) : ''}${toDate(t.createdAt) ? ', ' + relTime(t.createdAt) : ''}</p>`;
  loadIssues(t);
  const tr = $('#pop-track'), cnt = $('#pop-count');
  if (tr && cnt) tr.addEventListener('scroll', debounce(() => {
    const i = Math.round(tr.scrollLeft / tr.clientWidth); cnt.textContent = (i + 1) + ' / ' + imgs.length;
    const cr = $('#pop-credit'), p = creditOf(imgs[i]); if (cr) { cr.classList.toggle('hidden', !p); if (p) { cr.href = safeUrl(p.page) || '#'; cr.textContent = credLine(p); } }
  }, 40));
  if (!courtWeather.has(t.id)) loadCourtWeather(t);
}
/* ───────── État du terrain : problèmes signalés par les joueurs ───────── */
const ISSUES = {
  hoop: ['🏀', 'Panier ou arceau cassé'], net: ['🕸️', 'Filet manquant'], light: ['💡', 'Éclairage en panne'],
  floor: ['🚧', 'Sol abîmé ou glissant'], closed: ['🔒', 'Terrain fermé ou inaccessible'], dirty: ['🧹', 'Terrain sale (verre, déchets)'], other: ['⚠️', 'Autre problème']
};
const issueCache = new Map();
async function loadIssues(t, fresh) {
  const box = $('#pop-issues'); if (!box) return;
  let list = !fresh && issueCache.get(t.id);
  if (!list) {
    try {
      const s = await db.collection('courtIssues').where('courtId', '==', t.id).limit(30).get();
      const max = Date.now() - 60 * 864e5;
      list = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => !i.resolved && (toDate(i.at) || new Date()).getTime() > max).sort((a, b) => (toDate(b.at) || 0) - (toDate(a.at) || 0));
      issueCache.set(t.id, list);
    } catch (e) { list = []; }
  }
  if (!$('#pop-issues') || $('#court-detail').dataset.id && $('#court-detail').dataset.id !== t.id) return;
  box.innerHTML = list.length ? `<h3>État du terrain</h3>${list.map(i => {
    const [ico, lab] = ISSUES[i.type] || ISSUES.other, n = (i.confirms || []).length, mine = (i.confirms || []).includes(S.uid) || i.by === S.uid;
    return `<div class="issue"><span class="issue-ico">${ico}</span><div><b>${esc(lab)}</b><small>${i.note ? esc(i.note) + ' · ' : ''}signalé ${relTime(i.at)} par ${esc(i.byName || 'un joueur')}${n ? ` · confirmé par ${plural(n, 'joueur')}` : ''}</small>
      <div class="issue-act">${mine ? '' : `<button class="btn btn-ghost btn-xs" data-act="issueConfirm" data-id="${esc(i.id)}" data-court="${esc(t.id)}">Toujours vrai</button>`}<button class="btn btn-ghost btn-xs" data-act="issueFixed" data-id="${esc(i.id)}" data-court="${esc(t.id)}"><i class="fa-solid fa-check"></i> Réparé</button></div></div></div>`;
  }).join('')}` : '';
  const add = `<button class="link-btn issue-add" data-act="issueAdd" data-id="${esc(t.id)}"><i class="fa-solid fa-screwdriver-wrench"></i> ${list.length ? 'Signaler un autre problème' : 'Signaler un problème sur le terrain'}</button>`;
  if (!S.isGuest) box.insertAdjacentHTML('beforeend', add);
  const c = courtMap.get(t.id); if (c) c._issues = list.length;
}
A.issueAdd = el => {
  if (!requireAccount('signaler un problème')) return;
  const t = courtMap.get(el.dataset.id); if (!t) return;
  let type = '';
  const sh = sheet({
    title: 'Un problème sur le terrain ?',
    body: `<p class="muted-sm" style="margin-bottom:12px">Les autres joueurs le verront avant de se déplacer.</p>
      <div class="issue-grid">${Object.entries(ISSUES).map(([k, [ico, lab]]) => `<button class="choice" data-k="${k}"><span>${ico}</span>${esc(lab)}</button>`).join('')}</div>
      <label class="field" style="margin-top:12px"><span>Précision (facultatif)</span><input id="is-note" maxlength="120" placeholder="Ex. panier côté parking"></label>`,
    foot: `<button class="btn btn-ball" id="is-send" disabled>Signaler</button>`
  });
  sh.body.addEventListener('click', e => { const c = e.target.closest('[data-k]'); if (!c) return; type = c.dataset.k; $$('.choice', sh.el).forEach(x => x.classList.toggle('on', x === c)); $('#is-send', sh.el).disabled = false; });
  $('#is-send', sh.el).addEventListener('click', async e => {
    const note = $('#is-note', sh.el).value.trim();
    if (isOffensive(note)) return toast('Précision refusée : langage interdit', '🤖', 'err');
    btnBusy(e.currentTarget, true);
    try {
      await db.collection('courtIssues').add({ courtId: t.id, courtName: t.name || '', type, note, by: S.uid, byName: S.name, at: TS(), resolved: false, confirms: [] });
      sh.close(); toast('Merci ! Le problème est affiché sur le terrain', '🛠️'); addXP(5);
      issueCache.delete(t.id); loadIssues(t, true);
      db.collection('reports').add({ type: 'court', targetId: t.id, targetName: t.name || 'Terrain', reason: 'État : ' + ISSUES[type][1], details: note, reporterId: S.uid, reporterName: S.name, status: 'open', createdAt: TS() }).catch(() => {});
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Signalement impossible', err); }
  });
};
A.issueConfirm = async el => {
  if (!requireAccount('confirmer')) return;
  try { await db.collection('courtIssues').doc(el.dataset.id).update({ confirms: FV.arrayUnion(S.uid) }); toast('Merci pour la confirmation', '👍'); issueCache.delete(el.dataset.court); loadIssues(courtMap.get(el.dataset.court), true); }
  catch (e) { toastErr('Action impossible', e); }
};
A.issueFixed = async el => {
  if (!requireAccount('mettre à jour')) return;
  try { await db.collection('courtIssues').doc(el.dataset.id).update({ resolved: true, fixedBy: S.uid, fixedByName: S.name, fixedAt: TS() }); toast('Super, le terrain est noté comme réparé', '✅'); addXP(5); issueCache.delete(el.dataset.court); loadIssues(courtMap.get(el.dataset.court), true); }
  catch (e) { toastErr('Action impossible', e); }
};
A.courtSave = async el => {
  if (!requireAccount('enregistrer un terrain')) return;
  const id = el.dataset.id; const set = new Set(S.me.savedCourts || []); const was = set.has(id);
  was ? set.delete(id) : set.add(id); S.me.savedCourts = [...set];
  el.classList.toggle('on', !was); el.querySelector('i').className = `fa-${!was ? 'solid' : 'regular'} fa-bookmark`;
  try { await db.collection('players').doc(S.uid).set({ savedCourts: was ? FV.arrayRemove(id) : FV.arrayUnion(id) }, { merge: true }); toast(was ? 'Terrain retiré de tes favoris' : 'Terrain ajouté à tes favoris', '🔖'); }
  catch (e) { toastErr('Action impossible', e); }
};
A.courtAddPhoto = async el => {
  if (!requireAccount('ajouter une photo')) return;
  const [f] = await pickFile('image/*'); if (!f) return;
  toast('Envoi de la photo…', '⏳');
  try {
    const m = await uploadMedia(f, 'courts');
    const t = courtById(el.dataset.id);
    await db.collection('terrains').doc(t.id).update(safeUrl(t.imageUrl) ? { photos: FV.arrayUnion(m.url) } : { imageUrl: m.url }); dropCourtCache();
    getCourt(t.id, true);
    toast('Photo ajoutée, merci !', '📸'); addXP(3);
  } catch (e) { toastErr('Photo non ajoutée', e); }
};
const courtById = id => courtMap.get(id) || {};
A.courtGo = el => { const t = courtById(el.dataset.id); window.open(`https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}`, '_blank', 'noopener'); };
A.courtChat = el => { const t = courtById(el.dataset.id); openCourtChat(t.id, t.name); };
A.courtMatch = el => { const t = courtById(el.dataset.id); courtSheet && courtSheet.close(); setTimeout(() => openCreateMatch({ loc: t.name, courtId: t.id }), 150); };
A.courtPost = el => { const t = courtById(el.dataset.id); courtSheet && courtSheet.close(); openComposer({ type: 'court', text: `📍 ${t.name} `, courtId: t.id, courtName: t.name }); };
A.courtReport = el => { const t = courtById(el.dataset.id); report('court', t.id, t.name); };
A.courtQR = el => { const t = courtById(el.dataset.id); if (t) need('qr').then(() => openQR({ title: t.name || 'Terrain', sub: 'Scanne pour ouvrir ce terrain dans CourtUp', url: `${location.origin}${location.pathname}?t=${encodeURIComponent(t.id)}`, file: 'courtup-terrain' })).catch(e => toastErr('QR indisponible', e)); };
A.courtShare = async el => {
  const t = courtById(el.dataset.id);
  const url = `${location.origin}${location.pathname}?t=${encodeURIComponent(t.id)}`;
  try { if (navigator.share) await navigator.share({ title: t.name, text: `On joue à ${t.name} ? 🏀`, url }); else { await navigator.clipboard.writeText(url); toast('Lien copié', '📋'); } } catch (e) {}
};
A.courtCheckin = async el => {
  if (!requireAccount('faire un check-in')) return;
  const t = courtById(el.dataset.id);
  try {
    (S.checkins || []).filter(c => c.userId === S.uid).forEach(c => db.collection('checkins').doc(c.id).delete().catch(() => {}));
    await db.collection('checkins').add({ userId: S.uid, userName: S.name, avatarUrl: S.avatar || '', courtId: t.id, courtName: t.name, checkedInAt: TS(), expiresAt: new Date(Date.now() + 3 * 3600e3) });
    track('checkin');
    const upd = { lastCourt: t.name, lastCourtId: t.id };
    if (!S.coords) { upd.lat = t.lat; upd.lng = t.lng; }
    publishPresence(upd);
    const me = S.playersById[S.uid]; if (me) Object.assign(me, upd, { online: true });
    toast('Check-in sur ' + t.name, '📍'); addXP(5, 'Check-in');
    const key = 'cu_arrival_' + t.id + '_' + new Date().toDateString();
    if (!lsGet(key, false)) { S.coords = S.coords || { lat: t.lat, lng: t.lng }; checkArrival(); }
  } catch (e) { toastErr('Check-in impossible', e); }
};
A.courtLeave = async el => {
  const mine = (S.checkins || []).filter(c => c.userId === S.uid);
  try { await Promise.all(mine.map(c => db.collection('checkins').doc(c.id).delete())); toast('À la prochaine !', '👋'); }
  catch (e) { toastErr('Action impossible', e); }
};
A.rateCourt = async el => {
  if (!requireAccount('noter un terrain')) return;
  const n = +el.dataset.n, id = el.dataset.id;
  $$('.stars button', el.parentElement).forEach((b, i) => b.classList.toggle('on', i < n));
  try {
    const first = !((courtById(id).ratings || {})[S.uid]);
    await db.collection('terrains').doc(id).update({ ['ratings.' + S.uid]: n }); dropCourtCache();
    const c = courtMap.get(id); if (c) { c.ratings = { ...(c.ratings || {}), [S.uid]: n }; syncCourtsSoon(); }
    toast(`Merci ! ${n} étoile${n > 1 ? 's' : ''}`, '⭐'); if (first) { addXP(2); track('court'); }
  } catch (e) { toastErr('Note non enregistrée', e); }
};

A.nearbyCourts = () => {
  const list = S.courts.map(t => ({ t, d: S.coords ? distM(S.coords.lat, S.coords.lng, t.lat, t.lng) : null }))
    .sort((a, b) => (a.d ?? 1e12) - (b.d ?? 1e12)).slice(0, 30);
  const sh = sheet({
    title: S.coords ? 'Terrains près de toi' : 'Terrains', full: true,
    body: list.length ? `<div style="margin:0 -18px">${list.map(({ t, d }) => {
      const r = courtRating(t), here = playersAt(t).length; const img = safeUrl(t.imageUrl);
      return `<div class="row" data-court="${esc(t.id)}"><span class="av" style="border-radius:14px;background:var(--surface-2);font-size:22px">${img ? `<img src="${esc(img)}" alt="" data-fb="rm">` : '🏀'}</span>
        <div class="row-main"><b>${esc(t.name || 'Terrain')}</b><small>${esc(t.type || 'Extérieur')}${r.n ? ', ★ ' + r.avg.toFixed(1) : ''}${here ? ', ' + plural(here, 'joueur') + ' sur place' : ''}</small></div>
        <div class="row-side">${d != null ? fmtDist(d) : ''}</div></div>`;
    }).join('')}</div>` : `<div class="empty"><div class="empty-ico">🗺️</div><b>Aucun terrain</b>Ajoute le premier depuis la carte.</div>`
  });
  sh.body.addEventListener('click', e => {
    const r = e.target.closest('[data-court]'); if (!r) return;
    const t = courtById(r.dataset.court); sh.close();
    go('map'); setTimeout(() => { map.flyTo([t.lat, t.lng], 16, { duration: .8 }); openCourt(t.id); }, 300);
  });
};

/* ───────── Ajout d'un terrain ───────── */
A.toggleAddMode = el => {
  if (!addMode && !requireAccount('ajouter un terrain')) return;
  addMode = !addMode;
  if (addMode && !$('#map-card').classList.contains('full')) { A.toggleMapFull(); fullByAdd = true; }
  else if (!addMode && fullByAdd) { fullByAdd = false; if (mapFullClose) { const f = mapFullClose; dropLayer(f); f(); } }
  const b = $('#map-add');
  b.classList.toggle('on', addMode);
  b.querySelector('span').textContent = addMode ? 'Annuler' : 'Ajouter un terrain';
  $('#map-hint').classList.toggle('hidden', !addMode);
  $('#map-card').classList.toggle('adding', addMode);
  if (!addMode && newMarker) { map.removeLayer(newMarker); newMarker = null; }
};
function onMapClick(e) {
  if (TOUCH && !addMode && !$('#map-card').classList.contains('full')) { A.toggleMapFull(); return; }
  if (!addMode) return;
  if (newMarker) map.removeLayer(newMarker);
  newMarker = L.marker(e.latlng, { icon: L.divIcon({ className: '', html: `<div class="new-pin">${PIN_SVG}</div>`, iconSize: [40, 50], iconAnchor: [20, 49] }) }).addTo(map);
  openCourtWizard(e.latlng);
}
function choiceGrid(key, cur, cols = 3) {
  return `<div class="choice-grid ${cols === 2 ? 'c2' : ''}" data-key="${esc(key)}">${COURT_OPTS[key].map(v => `<button class="choice ${v === cur ? 'on' : ''}" data-v="${esc(v)}">${OPT_ICO[v] ? `<span>${OPT_ICO[v]}</span>` : ''}${esc(v)}</button>`).join('')}</div>`;
}
function openCourtWizard(latlng) {
  const val = { type: 'Extérieur', panneau: 'Standard rectangulaire', arceau: 'Arceau standard', sol: 'Bitume', etat: 'Bon état', parking: 'Pas de parking' };
  let step = 1, photo = null;
  const sh = sheet({
    title: 'Nouveau terrain',
    body: `<div class="steps"><i class="on"></i><i></i><i></i></div>
      <div data-step="1">
        <label class="field"><span>Nom du terrain</span><input id="cw-name" maxlength="60" placeholder="City stade des Arceaux"></label>
        <div class="step-label">Photo (facultatif)</div>
        <div class="img-drop" id="cw-photo"><i class="fa-solid fa-camera"></i> Ajouter une photo</div>
        <div class="step-label">Type</div>${choiceGrid('type', val.type, 2)}
      </div>
      <div data-step="2" class="hidden">
        <div class="step-label">Panneau</div>${choiceGrid('panneau', val.panneau)}
        <div class="step-label">Arceau</div>${choiceGrid('arceau', val.arceau)}
      </div>
      <div data-step="3" class="hidden">
        <div class="step-label">Sol</div>${choiceGrid('sol', val.sol)}
        <div class="step-label">État</div>${choiceGrid('etat', val.etat)}
        <div class="step-label">Parking</div>${choiceGrid('parking', val.parking, 2)}
        <label class="field"><span>À propos (facultatif)</span><textarea id="cw-desc" maxlength="300" placeholder="Ambiance, horaires d'éclairage, niveau habituel…"></textarea></label>
      </div>`,
    foot: `<button class="btn btn-ghost" id="cw-prev" style="flex:0 0 auto" disabled><i class="fa-solid fa-arrow-left"></i></button><button class="btn btn-ball" id="cw-next">Suivant</button>`,
    onClose: () => { if (newMarker && !sh._done) { map.removeLayer(newMarker); newMarker = null; } }
  });
  const q = s => $(s, sh.el);
  const render = () => {
    $$('[data-step]', sh.el).forEach(d => d.classList.toggle('hidden', +d.dataset.step !== step));
    $$('.steps i', sh.el).forEach((s, i) => s.classList.toggle('on', i < step));
    q('#cw-prev').disabled = step === 1;
    q('#cw-next').innerHTML = step === 3 ? '<i class="fa-solid fa-paper-plane"></i> Envoyer pour validation' : 'Suivant';
    sh.body.scrollTop = 0;
  };
  sh.el.addEventListener('click', async e => {
    const c = e.target.closest('.choice');
    if (c) { const g = c.parentElement; val[g.dataset.key] = c.dataset.v; $$('.choice', g).forEach(x => x.classList.toggle('on', x === c)); }
    if (e.target.closest('#cw-photo')) {
      const [f] = await pickFile('image/*'); if (!f) return;
      photo = f; const u = URL.createObjectURL(f);
      Object.assign(q('#cw-photo').style, { backgroundImage: `url(${u})` }); q('#cw-photo').classList.add('has');
    }
  });
  q('#cw-prev').addEventListener('click', () => { if (step > 1) { step--; render(); } });
  q('#cw-next').addEventListener('click', async () => {
    const name = q('#cw-name').value.trim();
    if (step === 1 && name.length < 3) { q('#cw-name').focus(); return toast('Donne un nom au terrain (3 caractères min.)', '✍️'); }
    if (step === 1 && isOffensive(name)) return toast('Le nom contient un mot interdit', '🤖', 'err');
    if (step === 3 && isOffensive(q('#cw-desc').value)) return toast('La description contient un mot interdit', '🤖', 'err');
    if (step < 3) { step++; return render(); }
    const btn = q('#cw-next'); btnBusy(btn, true, 'Envoi…');
    try {
      let imageUrl = '';
      if (photo) imageUrl = (await uploadMedia(photo, 'courts')).url;
      await db.collection('terrains_pending').add({
        name, lat: latlng.lat, lng: latlng.lng, ...val, imageUrl, ratings: {}, description: (q('#cw-desc').value || '').trim(),
        addedBy: S.uid, addedByName: S.name, addedByAvatar: S.avatar || '', status: 'pending', createdAt: TS()
      });
      db.collection('userStats').doc(S.uid).set({ courtCount: FV.increment(1) }, { merge: true }).catch(() => {});
      S.stats.courtCount = (S.stats.courtCount || 0) + 1;
      notifyAdmins({ type: 'admin_court', title: 'Terrain à valider', body: `${S.name} a proposé « ${name} »` });
      sh._done = true; sh.close();
      if (newMarker) { map.removeLayer(newMarker); newMarker = null; }
      if (addMode) A.toggleAddMode();
      toast('Terrain envoyé ! Un admin va le valider.', '🏀'); addXP(15, 'Terrain proposé'); track('court');
    } catch (e) { btnBusy(btn, false); toastErr("L'envoi a échoué", e); }
  });
  setTimeout(() => q('#cw-name').focus(), 350);
}

/* Notifie tous les administrateurs (collection admins + emails configurés) */
async function notifyAdmins(data) {
  try {
    const ids = new Set();
    const a = await db.collection('admins').get().catch(() => null);
    if (a) a.forEach(d => ids.add(d.id));
    ids.delete(S.uid);
    await notifyMany([...ids], { fromId: S.uid, fromName: S.name, fromAvatar: S.avatar || '', ...data });
  } catch (e) { console.warn('notifyAdmins', e); }
}

VIEW_HOOKS.map = () => { initMap(); startGeo(); renderTerrainsPage(); };
window.courtMap = courtMap;
ON_INPUT['map-search'] = debounce(() => renderTerrainsPage(), 150);
document.addEventListener('DOMContentLoaded', () => {
  const inp = $('#map-search');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); searchPlace(inp.value); } });
});
