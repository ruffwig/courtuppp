/* ════════════════════════════════════════════════════════
   CourtUp — démarrage de l'application
   ════════════════════════════════════════════════════════ */
let appStarted = false;
function startApp() {
  if (appStarted) return; appStarted = true;
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  try { performance.mark('cu-app-visible'); } catch (e) {}
  renderTopbar('home');
  renderStories();

  listenPlayers();
  listenCourts();
  listenConvs();
  listenNotifs();
  listenMatches();
  loadStories();
  listenCheckins();
  listenCalls();
  renderHub(); loadHubWeather(); homeMapHook();
  listenTeams(); loadElo();
  loadFeed();
  startAdmin();

  if (!S.isGuest) {
    setTimeout(() => need('rappels').then(() => startGroupReminders()).catch(e => console.warn(e)), 4000); // rappels des convocations de groupe
    setInterval(() => { if (!document.hidden && Date.now() - lastPresenceAt > 8 * 60000) publishPresence(); }, 60 * 1000);
  }
  // relance la géoloc si déjà autorisée (sans redemander)
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: 'geolocation' }).then(r => { if (r.state === 'granted') startGeo(); }).catch(() => {});
  }

  go('home', true);
  requestAnimationFrame(() => { $$('.seg').forEach(placeInk); placeNavLine(); });
  setTimeout(() => window.splashDone ? splashDone() : $('#splash').classList.add('out'), 120);
  if (S.isGuest) setTimeout(() => toast('Mode visiteur : crée un compte pour publier et discuter', '👀'), 1200);
}

/* ───────── Recherche globale ───────── */
A.openSearch = () => {
  const sh = sheet({
    title: 'Rechercher', full: true,
    body: `<label class="search-field" style="margin:0 0 12px"><i class="fa-solid fa-magnifying-glass"></i><input id="gs-q" placeholder="Joueur, terrain, ville, #hashtag" autocomplete="off"></label><div id="gs-res" style="margin:0 -18px"></div>`
  });
  const inp = $('#gs-q', sh.el), res = $('#gs-res', sh.el);
  const run = () => {
    const q = inp.value.trim().toLowerCase();
    if (q.length < 2) { res.innerHTML = `<p style="color:var(--muted);padding:6px 18px">Tape au moins 2 lettres.</p>`; return; }
    const players = S.players.filter(p => (p.name || '').toLowerCase().includes(q) || (p.city || '').toLowerCase().includes(q)).slice(0, 8);
    const courts = S.courts.filter(t => (t.name || '').toLowerCase().includes(q)).slice(0, 8);
    const posts = Object.entries(postCache).filter(([, p]) => (p.text || p.question || '').toLowerCase().includes(q)).slice(0, 8);
    const ms = matches.filter(m => !matchExpired(m) && ((m.title || '') + ' ' + (m.loc || '')).toLowerCase().includes(q)).slice(0, 5);
    let html = '';
    if (players.length) html += `<div class="set-title">Joueurs</div>` + players.map(playerRow).join('');
    if (courts.length) html += `<div class="set-title">Terrains</div>` + courts.map(t => `<div class="row" data-gs-court="${esc(t.id)}"><span class="av" style="border-radius:14px;background:var(--surface-2);font-size:22px">${safeUrl(t.imageUrl) ? `<img src="${esc(safeUrl(t.imageUrl))}" alt="">` : '🏀'}</span><div class="row-main"><b>${esc(t.name)}</b><small>${esc(t.type || '')}${S.coords ? ', ' + fmtDist(distM(S.coords.lat, S.coords.lng, t.lat, t.lng)) : ''}</small></div></div>`).join('');
    if (ms.length) html += `<div class="set-title">Matchs</div>` + ms.map(m => `<div class="row" data-act="openMatch" data-id="${esc(m.id)}"><span class="av" style="background:var(--ball);font-size:13px;border-radius:14px">${esc(matchFormat(m))}</span><div class="row-main"><b>${esc(m.title)}</b><small>${esc(whenLabel(m))}, ${esc(m.loc || '')}</small></div></div>`).join('');
    if (posts.length) html += `<div class="set-title">Publications</div>` + posts.map(([id, p]) => `<div class="row" data-act="openPostSheet" data-id="${esc(id)}">${avatar(p.authorName, p.authorAvatar, p.authorId)}<div class="row-main"><b>${esc(p.authorName || '')}</b><small>${esc((p.text || p.question || '').slice(0, 90))}</small></div></div>`).join('');
    res.innerHTML = html || `<div class="empty"><div class="empty-ico">🔍</div><b>Aucun résultat</b>Essaie un autre mot.</div>`;
  };
  inp.addEventListener('input', debounce(run, 120));
  inp.addEventListener('input', debounce(() => { const q = inp.value.trim(); if (q.length >= 3) searchCourtsByName(q).then(() => run()); }, 450));
  res.addEventListener('click', e => {
    const c = e.target.closest('[data-gs-court]'); if (!c) return;
    sh.close(); openCourtById(c.dataset.gsCourt);
  });
  setTimeout(() => inp.focus(), 300);
  run();
};

/* ───────── Hooks de vues ───────── */
VIEW_HOOKS.shorts = () => loadShorts();
const _go = go;
go = function (view, fromHistory) {
  if (S.view === 'shorts' && view !== 'shorts') pauseShorts();
  return _go(view, fromHistory);
};

/* ───────── Service worker (PWA) ───────── */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  if (!IS_NATIVE) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW', e)));
}
// sécurité : si Firebase ne répond pas, on n'attend pas indéfiniment
setTimeout(() => { if (!authResolved) showAuth('Connexion au serveur impossible pour le moment. Vérifie ta connexion internet.'); }, 12000);
