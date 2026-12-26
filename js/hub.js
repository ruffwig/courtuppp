/* ════════════════════════════════════════════════════════
   CourtUp — accueil : météo, raccourcis, terrains en direct,
   défis de la semaine, entraînement, boutique (bientôt)
   ════════════════════════════════════════════════════════ */

/* ───────── Suivi d'activité (défis hebdo) ───────── */
function weekKey() {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
  const w1 = new Date(d.getFullYear(), 0, 4);
  return d.getFullYear() + '-S' + (1 + Math.round(((d - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7));
}
const CHALLENGES = [
  { id: 'match', ico: '🏀', label: 'Joue 2 matchs', goal: 2, xp: 40, ev: 'match' },
  { id: 'checkin', ico: '📍', label: 'Fais 3 check-ins sur des terrains', goal: 3, xp: 30, ev: 'checkin' },
  { id: 'post', ico: '📸', label: 'Publie 2 posts ou shorts', goal: 2, xp: 25, ev: 'post' },
  { id: 'training', ico: '💪', label: 'Termine 2 séances d\'entraînement', goal: 2, xp: 35, ev: 'training' },
  { id: 'social', ico: '💬', label: 'Commente 5 publications', goal: 5, xp: 20, ev: 'comment' },
  { id: 'court', ico: '🗺️', label: 'Propose ou note 2 terrains', goal: 2, xp: 30, ev: 'court' }
];
function chState() { const k = 'cu_ch_' + S.uid; const s = lsGet(k, {}); if (s.week !== weekKey()) return { week: weekKey(), n: {}, done: {} }; return s; }
function track(ev, n = 1) {
  if (!S.uid || S.isGuest) return;
  const s = chState(); s.n[ev] = (s.n[ev] || 0) + n; lsSet('cu_ch_' + S.uid, s);
  const c = CHALLENGES.find(x => x.ev === ev);
  if (c && s.n[ev] === c.goal && !s.done[c.id]) toast('Défi réussi : ' + c.label + ' — récupère tes ' + c.xp + ' XP', '🏆', 'xp');
  if (S.view === 'home') renderHub();
}
window.track = track;

/* ───────── Rendu de l'accueil ───────── */
let hubWeather = null, hubWeatherAt = 0;
const SHORTCUTS = [
  ['matches', 'fa-basketball', 'Matchs'],
  ['near', 'fa-location-dot', 'Près de moi'],
  ['live', 'fa-tower-broadcast', 'En direct'],
  ['challenges', 'fa-trophy', 'Défis'],
  ['training', 'fa-dumbbell', 'Entraînement'],
  ['shop', 'fa-bag-shopping', 'Boutique', 'Bientôt'],
  ['ranking', 'fa-ranking-star', 'Classement'],
  ['players', 'fa-users', 'Joueurs'],
  ['groups', 'fa-people-group', 'Groupes'],
  ['events', 'fa-calendar-days', 'Tournois', 'Bientôt']
];
function liveCourts() {
  const by = {};
  const add = (courtId, p) => { if (!courtId) return; (by[courtId] = by[courtId] || new Map()).set(p.id, p); };
  // joueurs en ligne géolocalisés près d'un terrain chargé
  S.courts.forEach(t => playersAt(t).forEach(p => add(t.id, p)));
  // check-ins actifs
  (S.checkins || []).forEach(c => add(c.courtId, { id: c.userId, name: c.userName, avatarUrl: c.avatarUrl, _court: c.courtName }));
  return Object.entries(by).map(([id, m]) => ({ id, players: [...m.values()], court: courtMap.get(id), name: (courtMap.get(id) || {}).name || [...m.values()][0]._court || 'Terrain' }))
    .sort((a, b) => b.players.length - a.players.length);
}
function renderHub() {
  const el = $('#home-hub'); if (!el) return;
  const live = liveCourts();
  const s = chState();
  const chs = CHALLENGES.slice(0, 3);
  const h = new Date().getHours();
  const hello = h < 6 ? 'Encore debout' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  el.innerHTML = `
    <div class="hub-hello"><div><small>${hello}</small><b>${esc((S.name || '').split(' ')[0])}</b></div>
      ${hubWeather ? `<button class="hub-weather" data-act="hubGo" data-k="near"><span>${hubWeather.ico}</span><div><b>${hubWeather.t}°</b><small>${esc(hubWeather.verdict)}</small></div></button>` : ''}</div>
    ${hubNext()}
    ${typeof canInstall === 'function' && canInstall() && Date.now() - lsGet('cu_install_hide', 0) > 14 * 864e5 ? `<div class="install-card"><span class="ic-ico"><svg viewBox="0 0 64 64"><use href="#ball"/></svg></span><div><b>Installe CourtUp</b><small>En plein écran sur ton téléphone, comme une vraie app.</small></div><button class="btn btn-ball btn-xs" data-act="installApp">Installer</button><button class="icon-btn" data-act="dismissInstall" aria-label="Plus tard"><i class="fa-solid fa-xmark"></i></button></div>` : ''}
    <div class="hub-grid">${SHORTCUTS.map(([k, i, l, soon]) => `<button class="hub-tile" data-act="hubGo" data-k="${k}"><span class="hub-ico"><i class="fa-solid ${i}"></i></span><span>${l}</span>${soon ? `<em>${soon}</em>` : ''}</button>`).join('')}</div>
    <div class="block-head"><h2><span class="live-dot"></span>En direct sur les terrains</h2><button class="link-btn" data-act="hubGo" data-k="live">Tout voir</button></div>
    <div class="hub-row">${live.length ? live.slice(0, 8).map(l => `<button class="live-card" data-act="hubCourt" data-id="${esc(l.id)}">
        <img src="${esc(l.court ? courtImg(l.court) : COURT_IMG)}" alt="" loading="lazy" data-fb="court">
        <div class="live-info"><b>${esc(l.name)}</b><span class="live-n"><i></i>${plural(l.players.length, 'joueur')} en ce moment</span>
        <div class="stack">${l.players.slice(0, 4).map(p => avatar(p.name, p.avatarUrl, p.id)).join('')}</div></div></button>`).join('')
      : `<div class="hub-empty"><b>Personne sur les terrains pour l'instant</b><span>Sois le premier : fais un check-in sur un terrain.</span><div class="hub-empty-btns"><button class="btn btn-ball btn-sm" data-act="hubGo" data-k="near">Trouver un terrain</button><button class="btn btn-ghost btn-sm" data-act="inviteFriends"><i class="fa-solid fa-user-plus"></i> Inviter un pote</button></div></div>`}</div>
    <div class="block-head"><h2>Défis de la semaine</h2><button class="link-btn" data-act="hubGo" data-k="challenges">Tous les défis</button></div>
    <div class="hub-ch">${chs.map(c => chRow(c, s)).join('')}</div>
    <button class="shop-banner" data-act="hubGo" data-k="shop"><div><em>Bientôt</em><b>La boutique CourtUp arrive</b><span>Maillots, ballons, sneakers… Sois prévenu en premier.</span></div><i class="fa-solid fa-bag-shopping"></i></button>
    <div class="block-head" style="padding-bottom:4px"><h2>Fil d'actu</h2></div>`;
}
function hubNext() {
  const nx = typeof myNextMatch === 'function' && myNextMatch(); if (!nx) return '';
  const [m, w] = nx, mins = Math.round((w - Date.now()) / 60000);
  const when = mins <= 0 ? 'Maintenant' : mins < 60 ? `Dans ${mins} min` : mins < 180 ? `Dans ${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}` : `Aujourd'hui ${clock(w)}`;
  return `<button class="next-match" data-act="openMatch" data-id="${esc(m.id)}"><span class="nm-when">${esc(when)}</span><div><b>${esc(m.title || 'Ton match')}</b><small><i class="fa-solid fa-location-dot"></i> ${esc(m.loc || 'Lieu à confirmer')} · ${(m.playerIds || []).length}/${m.max || MAX_BY_FORMAT[matchFormat(m)] || 10}</small></div><i class="fa-solid fa-chevron-right"></i></button>`;
}
function chRow(c, s) {
  const n = Math.min(c.goal, (s.n || {})[c.ev] || 0), done = (s.done || {})[c.id], full = n >= c.goal;
  return `<div class="ch-row ${done ? 'done' : ''}"><span class="ch-ico">${c.ico}</span><div class="ch-main"><b>${esc(c.label)}</b>
    <div class="slots-bar"><i style="width:${n / c.goal * 100}%"></i></div><small>${n}/${c.goal} · +${c.xp} XP</small></div>
    ${done ? '<span class="tag tag-green"><i class="fa-solid fa-check"></i> Récupéré</span>' : full ? `<button class="btn btn-ball btn-xs" data-act="claimCh" data-id="${esc(c.id)}">Récupérer</button>` : ''}</div>`;
}
A.claimCh = el => {
  const s = chState(); const c = CHALLENGES.find(x => x.id === el.dataset.id); if (!c || s.done[c.id]) return;
  s.done[c.id] = true; lsSet('cu_ch_' + S.uid, s);
  addXP(c.xp, 'Défi réussi'); confetti(el); renderHub();
  const box = el.closest('.sheet-body'); if (box) box.innerHTML = challengesHTML();
};
function confetti(el) {
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 14; i++) {
    const c = document.createElement('span'); c.className = 'burst'; c.textContent = ['🏀', '🔥', '⭐', '🏆'][i % 4];
    Object.assign(c.style, { position: 'fixed', left: r.left + r.width / 2 + 'px', top: r.top + 'px', zIndex: 95, animationDelay: i * 25 + 'ms' });
    c.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    document.body.appendChild(c); setTimeout(() => c.remove(), 1200);
  }
}
async function loadHubWeather(force) {
  if (!force && Date.now() - hubWeatherAt < 15 * 60000 && hubWeather) return;
  const c = S.coords || lsGet('cu_lastpos', null) || lsGet('cu_center', null) || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] };
  const w = await fetchWeather(c.lat, c.lng); if (!w) return;
  hubWeatherAt = Date.now();
  const rain = /Pluie|Orage|Neige/.test(w.label);
  w.verdict = rain ? w.label + ', plutôt gymnase' : w.t < 5 ? 'Frais, couvre-toi' : w.t > 32 ? 'Très chaud, hydrate-toi' : w.label + ', parfait pour jouer';
  hubWeather = w; renderHub();
}

/* ───────── Check-ins actifs (pour « en direct ») ───────── */
function listenCheckins() {
  const unsub = db.collection('checkins').orderBy('checkedInAt', 'desc').limit(150).onSnapshot(snap => {
    const now = Date.now();
    const seen = new Set();
    S.checkins = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
      .filter(c => { const e = toDate(c.expiresAt); if (!e || e.getTime() < now || c.left) return false; const k = c.userId; if (seen.has(k)) return false; seen.add(k); return true; });
    if (S.view === 'home') renderHub();
    if (typeof renderMarkers === 'function' && map) renderMarkers();
    if (courtSheet && courtSheet.courtId) { const t = courtMap.get(courtSheet.courtId); if (t) fillCourtSheet(t); }
  }, err => console.warn('checkins', err));
  S.unsubs.push(unsub);
}

/* ───────── Navigation des raccourcis ───────── */
A.hubCourt = el => openCourtById(el.dataset.id);
// invitation : plus il y a de joueurs, plus la carte est vivante
// le lien porte ton profil (?u=) : ton pote tombe sur ta fiche après son inscription et peut te suivre tout de suite
const inviteUrl = uid => location.origin + location.pathname + (uid ? '?u=' + encodeURIComponent(uid) : '');
A.inviteFriends = async () => {
  const url = inviteUrl(S.uid), who = S.name ? ' (' + S.name + ')' : '', text = 'Rejoins-moi sur CourtUp' + who + ' : trouve un terrain, lance un match, monte ta cote 🏀';
  try {
    if (navigator.share) await navigator.share({ title: 'CourtUp', text, url });
    else { await navigator.clipboard.writeText(text + ' ' + url); toast("Lien d'invitation copié", '📋'); }
  } catch (e) { /* partage annulé */ }
};
A.hubGo = el => {
  const k = el.dataset.k;
  if (k === 'matches') return go('matches');
  if (k === 'groups') return go('groups');
  if (k === 'near') return go('map');
  if (k === 'players') { go('messages'); return setTimeout(() => A.msgTab($('#v-messages .seg-btn[data-tab="players"]')), 50); }
  if (k === 'ranking') return A.openLeaderboard();
  if (k === 'live') return openLive();
  if (k === 'challenges') return sheet({ title: 'Défis de la semaine', body: challengesHTML() });
  if (k === 'training') return openTraining();
  if (k === 'shop') return openShop();
  if (k === 'events') return openSoon('events');
};
function challengesHTML() {
  const s = chState();
  return `<p class="muted-sm" style="margin-bottom:12px;font-weight:500">Nouveaux défis chaque lundi. Termine-les pour gagner de l'XP.</p><div class="hub-ch" style="margin:0">${CHALLENGES.map(c => chRow(c, s)).join('')}</div>`;
}
function openLive() {
  const live = liveCourts();
  sheet({
    title: 'En direct sur les terrains', full: true,
    body: live.length ? `<div style="margin:0 -18px">${live.map(l => `<div class="row near-row" data-act="hubCourt" data-id="${esc(l.id)}"><img src="${esc(l.court ? courtImg(l.court) : COURT_IMG)}" alt="" data-fb="court">
      <div class="row-main"><b>${esc(l.name)}</b><small><span class="live-dot sm"></span>${plural(l.players.length, 'joueur')} sur le terrain en ce moment</small></div>
      <div class="stack">${l.players.slice(0, 3).map(p => avatar(p.name, p.avatarUrl, p.id)).join('')}</div></div>`).join('')}</div>`
      : `<div class="empty"><div class="empty-ico">📡</div><b>Personne pour l'instant</b>Les joueurs apparaissent ici quand ils sont sur un terrain (localisation ou bouton « J'y suis »).</div>`
  });
}

/* ───────── Entraînement ───────── */
const PROGRAMS = [
  { id: 'shoot', ico: '🎯', name: 'Shoot', mins: 20, level: 'Tous niveaux', steps: [
    ['Échauffement des poignets', 120, 'Tirs à une main près du cercle, coude aligné, finis le geste.'],
    ['Tirs à mi-distance', 300, '5 positions, 10 tirs chacune. Note tes réussites.'],
    ['Lancers francs', 180, 'Routine identique à chaque tir : 2 dribbles, souffle, tir.'],
    ['Tirs à 3 points', 300, 'Coins et axe. Pieds orientés vers le panier.'],
    ['Tirs après dribble', 240, 'Pull-up main droite puis main gauche.']] },
  { id: 'dribble', ico: '🏀', name: 'Dribble', mins: 15, level: 'Tous niveaux', steps: [
    ['Dribble bas', 120, 'Sous le genou, tête levée, alterne les mains.'],
    ['Crossovers', 180, 'Rapides et bas, change de rythme.'],
    ['Entre les jambes', 180, 'En marchant puis à l\'arrêt.'],
    ['Dans le dos', 180, 'Protège le ballon avec le corps.'],
    ['Combos', 240, 'Cross + jambes + dos, enchaîne sans regarder le ballon.']] },
  { id: 'finish', ico: '🔥', name: 'Finitions', mins: 15, level: 'Intermédiaire', steps: [
    ['Double pas', 180, 'Main forte puis main faible, 10 de chaque côté.'],
    ['Euro step', 240, 'Change de direction au dernier appui.'],
    ['Reverse layup', 180, 'Sous le cercle, utilise la planche.'],
    ['Floater', 240, 'Arc haut, déclenche avant le défenseur.']] },
  { id: 'cardio', ico: '⚡', name: 'Physique', mins: 12, level: 'Tous niveaux', steps: [
    ['Sprints ligne à ligne', 120, 'Aller-retour sur la largeur du terrain.'],
    ['Défense en pas chassés', 120, 'Bas sur les appuis, ne croise pas les pieds.'],
    ['Sauts au cercle', 120, 'Touche le filet ou le panneau 15 fois.'],
    ['Gainage', 120, 'Planche 45 s, repos 15 s.'],
    ['Récupération', 240, 'Étirements mollets, cuisses, épaules.']] },
  { id: 'defense', ico: '🛡️', name: 'Défense', mins: 10, level: 'Intermédiaire', steps: [
    ['Position défensive', 120, 'Fléchi, mains actives, poids sur l\'avant du pied.'],
    ['Closeouts', 180, 'Sprint puis pas courts, main haute sur le tireur.'],
    ['Miroir', 180, 'Suis un partenaire latéralement sans croiser.'],
    ['Box-out', 120, 'Contact, fesses basses, va chercher le rebond.']] }
];
function openTraining() {
  const done = lsGet('cu_train_' + S.uid, {});
  const sh = sheet({
    title: 'Entraînement', full: true,
    body: `<p class="muted-sm" style="font-weight:500;margin-bottom:12px">Des séances guidées avec minuteur. Chaque séance terminée rapporte 15 XP.</p>
      <div class="menu-list">${PROGRAMS.map(p => `<button class="menu-item" data-p="${esc(p.id)}"><span class="mi" style="font-size:22px">${p.ico}</span><div style="flex:1">${p.name}<small>${p.mins} min · ${p.level} · ${p.steps.length} exercices${done[p.id] ? ' · fait ' + done[p.id] + '×' : ''}</small></div><i class="fa-solid fa-play" style="color:var(--ball)"></i></button>`).join('')}</div>`
  });
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { sh.close(); setTimeout(() => runProgram(PROGRAMS.find(p => p.id === b.dataset.p)), 120); } });
}
function runProgram(p) {
  let i = 0, left = p.steps[0][1], timer = null, paused = true;
  const sh = sheet({ title: p.ico + ' ' + p.name, body: '<div id="tr-box"></div>', foot: `<button class="btn btn-ghost" id="tr-prev" style="flex:0 0 auto"><i class="fa-solid fa-backward-step"></i></button><button class="btn btn-ball" id="tr-play"><i class="fa-solid fa-play"></i> Démarrer</button><button class="btn btn-ghost" id="tr-next" style="flex:0 0 auto"><i class="fa-solid fa-forward-step"></i></button>`, onClose: () => clearInterval(timer) });
  const fmt = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const draw = () => {
    const [name, dur, tip] = p.steps[i];
    $('#tr-box', sh.el).innerHTML = `<div class="tr-step">Exercice ${i + 1} sur ${p.steps.length}</div><h2 style="margin:6px 0 4px">${esc(name)}</h2><p class="muted-sm" style="font-weight:500">${esc(tip)}</p>
      <div class="tr-ring" style="--p:${(1 - left / dur) * 100}"><b>${fmt(left)}</b></div>
      <div class="steps">${p.steps.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>`;
    $('#tr-play', sh.el).innerHTML = paused ? '<i class="fa-solid fa-play"></i> ' + (left < dur ? 'Reprendre' : 'Démarrer') : '<i class="fa-solid fa-pause"></i> Pause';
  };
  const goStep = k => { if (k < 0) k = 0; if (k >= p.steps.length) return finish(); i = k; left = p.steps[i][1]; draw(); };
  const finish = () => {
    clearInterval(timer); paused = true;
    const d = lsGet('cu_train_' + S.uid, {}); d[p.id] = (d[p.id] || 0) + 1; lsSet('cu_train_' + S.uid, d);
    $('#tr-box', sh.el).innerHTML = `<div class="empty"><div class="empty-ico">🏆</div><b>Séance terminée !</b>Bien joué, ${esc(S.name)}.</div>`;
    sh.el.querySelector('.sheet-foot').innerHTML = '<button class="btn btn-ball" data-close>Fermer</button>';
    addXP(15, 'Séance terminée'); track('training'); try { navigator.vibrate && navigator.vibrate([100, 60, 100]); } catch (e) {}
  };
  $('#tr-play', sh.el).addEventListener('click', () => {
    paused = !paused; clearInterval(timer);
    if (!paused) timer = setInterval(() => { left--; if (left <= 0) { try { navigator.vibrate && navigator.vibrate(200); } catch (e) {} goStep(i + 1); if (i < p.steps.length) return; } else draw(); }, 1000);
    draw();
  });
  $('#tr-next', sh.el).addEventListener('click', () => goStep(i + 1));
  $('#tr-prev', sh.el).addEventListener('click', () => goStep(i - 1));
  draw();
}

/* ───────── Boutique et tournois (bientôt) ───────── */
function openShop() {
  const sh = sheet({
    title: '', full: true,
    body: `<div class="shop-hero"><em>Bientôt disponible</em><h2>La boutique CourtUp</h2><p>L'équipement des playgrounds, sélectionné par la commu.</p></div>
      <div class="shop-grid">${[['👕', 'Maillots', 'Éditions CourtUp et équipes de quartier'], ['🏀', 'Ballons', 'Indoor, outdoor, signés'], ['👟', 'Sneakers', 'Les meilleures paires pour le bitume'], ['🎒', 'Accessoires', 'Sacs, gourdes, manchons'], ['🧢', 'Lifestyle', 'Casquettes, hoodies'], ['🎟️', 'Cartes cadeaux', 'À offrir à ton équipe']].map(([i, n, d]) => `<div class="shop-item"><span>${i}</span><b>${n}</b><small>${d}</small><em>Bientôt</em></div>`).join('')}</div>`,
    foot: `<button class="btn btn-ball" id="shop-notify"></button>`
  });
  waitlistButton($('#shop-notify', sh.el), 'shop', "Me prévenir à l'ouverture");
}
function openSoon(topic) {
  const sh = sheet({
    title: 'Tournois et événements',
    body: `<div class="empty" style="padding:20px 10px"><div class="empty-ico">🏆</div><b>Bientôt sur CourtUp</b>Tournois 3v3, ligues de quartier et événements près de chez toi, avec inscription en équipe et tableau des scores.</div>`,
    foot: `<button class="btn btn-ball" id="soon-notify"></button>`
  });
  waitlistButton($('#soon-notify', sh.el), topic, 'Me prévenir du lancement');
}
function waitlistButton(btn, topic, label) {
  const key = 'cu_wait_' + topic + '_' + S.uid;
  const set = on => { btn.innerHTML = on ? '<i class="fa-solid fa-check"></i> Tu seras prévenu' : '<i class="fa-regular fa-bell"></i> ' + label; btn.className = 'btn ' + (on ? 'btn-ghost' : 'btn-ball'); };
  set(lsGet(key, false));
  btn.addEventListener('click', async () => {
    if (!requireAccount('être prévenu')) return;
    if (lsGet(key, false)) return;
    try {
      await db.collection('waitlist').doc(topic + '_' + S.uid).set({ topic, uid: S.uid, name: S.name, email: S.email || '', at: TS() });
      lsSet(key, true); set(true); toast("C'est noté, on te prévient !", '🔔');
    } catch (e) { toastErr('Inscription impossible', e); }
  });
}

VIEW_HOOKS.home = () => { renderHub(); loadHubWeather(); homeMapHook(); };
