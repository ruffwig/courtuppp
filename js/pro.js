/* ════════════════════════════════════════════════════════
   CourtUp — fonctionnalités avancées
   • Bloquer un joueur · conditions d'utilisation
   • Score des matchs + cote de niveau (système Elo) + classement
   • Équipes : création, recrutement, discussion, défis
   ════════════════════════════════════════════════════════ */

/* ───────── Bloquer / débloquer ───────── */
async function toggleBlock(pid, name) {
  if (!requireAccount('bloquer un joueur')) return false;
  const was = isBlocked(pid);
  if (!was && !await confirmBox(`Bloquer ${name || 'ce joueur'} ?`, "Tu ne verras plus ses publications, stories, shorts ni messages, et il ne pourra plus t'écrire, t'appeler ou te notifier. Il n'est pas prévenu.", 'Bloquer')) return false;
  const set = new Set(S.me.blocked || []); was ? set.delete(pid) : set.add(pid);
  try {
    await db.collection('players').doc(S.uid).set({ blocked: was ? FV.arrayRemove(pid) : FV.arrayUnion(pid) }, { merge: true });
    S.me.blocked = [...set];
    if (!was && S.following.has(pid)) toggleFollow(pid, name).catch(() => {});
    toast(was ? `${name || 'Joueur'} débloqué` : `${name || 'Joueur'} bloqué`, was ? '✅' : '🚫');
    feedRefresh();
    return true;
  } catch (e) { toastErr('Action impossible', e); return false; }
}
window.toggleBlock = toggleBlock;
function feedRefresh() {
  // les listes se mettent à jour au prochain rendu ; on force les principales
  try { $$('#feed .post').forEach(n => { const p = postCache[n.dataset.id]; if (p && isBlocked(p.authorId)) n.remove(); }); } catch (e) {}
  try { renderStories(); renderConvs(); renderPlayers(); } catch (e) {}
}
A.blockedList = async () => {
  const ids = S.me.blocked || [];
  const sh = sheet({ title: 'Joueurs bloqués', body: `<div id="bl-list" style="margin:0 -18px">${ids.length ? '<div class="skeleton"></div>' : `<div class="empty"><div class="empty-ico">🕊️</div><b>Aucun joueur bloqué</b>Pour bloquer quelqu'un : son profil → ⋯ → Bloquer.</div>`}</div>` });
  if (!ids.length) return;
  const list = await Promise.all(ids.map(getPlayer));
  const draw = () => { $('#bl-list', sh.el).innerHTML = list.filter(p => isBlocked(p.id)).map(p => `<div class="row">${avatar(p.name, p.avatarUrl, p.id)}<div class="row-main"><b>${esc(p.name || 'Joueur')}</b></div><button class="btn btn-ghost btn-xs" data-unb="${esc(p.id)}">Débloquer</button></div>`).join('') || '<div class="empty"><b>Aucun joueur bloqué</b></div>'; };
  draw();
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-unb]'); if (!b) return; const p = list.find(x => x.id === b.dataset.unb); if (await toggleBlock(p.id, p.name)) draw(); });
};

/* ───────── Conditions d'utilisation ───────── */
const TERMS_VERSION = 1;
const TERMS_HTML = `<div class="terms">
  <p><b>CourtUp est un réseau de joueurs de basket.</b> En l'utilisant, tu t'engages à respecter ces règles. Elles s'appliquent aux publications, shorts, stories, commentaires, messages, appels, photos, vidéos et noms de terrains.</p>
  <h3>Tolérance zéro</h3>
  <ul><li>Aucun contenu sexuel, nudité, violence choquante, haine, racisme, discrimination ou apologie de la drogue.</li>
  <li>Aucun harcèlement, menace, insulte, intimidation, usurpation d'identité ou arnaque.</li>
  <li>Aucune donnée personnelle d'autrui publiée sans son accord.</li></ul>
  <h3>Modération</h3>
  <ul><li>Un filtre automatique et un bot de modération analysent les textes, photos et vidéos ; les contenus interdits sont bloqués.</li>
  <li>Chacun peut signaler un contenu ou un joueur. L'équipe CourtUp traite les signalements sous 24 heures : retrait du contenu et exclusion de l'auteur si besoin.</li>
  <li>Tu peux bloquer un joueur à tout moment : son profil → ⋯ → Bloquer.</li></ul>
  <h3>Sanctions</h3>
  <p>Avertissement, suspension ou suppression définitive du compte selon la gravité. Les faits graves peuvent être signalés aux autorités.</p>
  <h3>Ton compte</h3>
  <p>Tu restes propriétaire de ce que tu publies et tu autorises CourtUp à l'afficher dans l'app. Tu peux supprimer ton compte et tes données à tout moment (Réglages → Supprimer mon compte). Contact : ${esc(CU_CONFIG.supportEmail || '')}</p>
</div>`;
A.openTerms = (el, e) => { e && e.preventDefault(); sheet({ title: "Conditions d'utilisation", full: true, body: TERMS_HTML }); };
function askTerms() {
  if ($('.scrim.open .terms-gate')) return;
  // étape obligatoire : fermer la fenêtre sans accepter la fait revenir
  let done = false;
  const sh = sheet({ title: 'Nouvelles règles de la communauté', full: true, cls: 'terms-gate', body: TERMS_HTML, onClose: () => { if (!done) setTimeout(askTerms, 350); },
    foot: `<button class="btn btn-ghost" id="tg-no" style="flex:0 0 auto">Me déconnecter</button><button class="btn btn-ball" id="tg-ok">J'accepte</button>` });
  $('#tg-ok', sh.el).addEventListener('click', async e => {
    btnBusy(e.currentTarget, true);
    try { await db.collection('players').doc(S.uid).set({ termsVersion: TERMS_VERSION, acceptedTermsAt: TS() }, { merge: true }); S.me.termsVersion = TERMS_VERSION; done = true; sh.close(); toast('Merci, bon jeu !', '🏀'); }
    catch (err) { btnBusy(e.currentTarget, false); toastErr('Enregistrement impossible', err); }
  });
  $('#tg-no', sh.el).addEventListener('click', () => { done = true; sh.close(); logout(); });
}
window.askTerms = askTerms;

/* ───────── Cote de niveau (Elo) ───────── */
const ELO0 = 1000;
const TIERS = [[950, 'Bronze', '🥉'], [1100, 'Argent', '🥈'], [1250, 'Or', '🥇'], [1400, 'Platine', '💠'], [Infinity, 'Diamant', '💎']];
const tierOf = r => { const t = TIERS.find(([max]) => r < max); return { name: t[1], ico: t[2] }; };
const elo = { ratings: new Map(), games: new Map(), wins: new Map(), results: [], loaded: false, loading: null };
function loadElo(force) {
  if (elo.loading && !force) return elo.loading;
  elo.loading = db.collection('matchResults').orderBy('at', 'desc').limit(500).get().then(s => {
    elo.ratings.clear(); elo.games.clear(); elo.wins.clear();
    elo.results = s.docs.map(d => ({ id: d.id, ...d.data() }));
    // la cote est recalculée ici, match par match dans l'ordre, à partir des équipes et du score :
    // les valeurs « elo » écrites dans la base sont ignorées (impossible de se gonfler la cote)
    const team = t => (Array.isArray(t) ? t : []).filter(u => typeof u === 'string' && u).slice(0, 15);
    elo.results.slice().sort((x, y) => (toDate(x.at) || 0) - (toDate(y.at) || 0)).forEach(r => {
      const A = team(r.teamA), B = team(r.teamB).filter(u => !A.includes(u));
      const a = Math.max(0, Math.min(300, Math.round(+r.scoreA) || 0)), b = Math.max(0, Math.min(300, Math.round(+r.scoreB) || 0));
      if (!A.length || !B.length) return;
      Object.entries(eloDeltas(A, B, a, b)).forEach(([uid, dl]) => {
        elo.ratings.set(uid, (elo.ratings.get(uid) || ELO0) + dl);
        elo.games.set(uid, (elo.games.get(uid) || 0) + 1);
        if (A.includes(uid) ? a > b : b > a) elo.wins.set(uid, (elo.wins.get(uid) || 0) + 1);
      });
    });
    elo.loaded = true; paintElo();
  }).catch(e => { console.warn('elo', e); elo.loading = null; });
  return elo.loading;
}
const eloOf = uid => Math.round(elo.ratings.get(uid) || ELO0);
function eloLabel(uid) { const r = eloOf(uid), t = tierOf(r), g = elo.games.get(uid) || 0; return g ? `${t.ico} ${r.toLocaleString('fr-FR')} · ${t.name}` : `${t.ico} Cote ${ELO0.toLocaleString('fr-FR')} · à jouer`; }
function eloTag(uid) { return `<span class="tag tag-elo" data-elo="${esc(uid)}" data-act="openLeaderboard" title="Cote CourtUp (résultats des matchs)">${elo.loaded ? eloLabel(uid) : '🏅 Cote…'}</span>`; }
function paintElo() { $$('[data-elo]').forEach(el => { el.innerHTML = eloLabel(el.dataset.elo); }); }
window.eloTag = eloTag; window.eloOf = eloOf;
/** Variation de cote de chaque joueur pour un score donné */
function eloDeltas(teamA, teamB, a, b) {
  const avg = t => t.reduce((s, u) => s + eloOf(u), 0) / Math.max(1, t.length);
  const ra = avg(teamA), rb = avg(teamB);
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const sa = a > b ? 1 : a < b ? 0 : .5;
  const margin = 1 + Math.min(.5, Math.abs(a - b) / Math.max(a, b, 1));
  const out = {};
  teamA.forEach(u => { const k = (elo.games.get(u) || 0) < 10 ? 40 : 32; out[u] = Math.round(k * margin * (sa - ea)); });
  teamB.forEach(u => { const k = (elo.games.get(u) || 0) < 10 ? 40 : 32; out[u] = Math.round(k * margin * ((1 - sa) - (1 - ea))); });
  return out;
}
/* Saisie du score par l'organisateur */
A.matchResult = async el => {
  await loadElo();
  const m = matches.find(x => x.id === el.dataset.id); if (!m) return;
  const ids = m.playerIds || [], names = m.playerNames || [];
  if (ids.length < 2) return toast('Il faut au moins 2 joueurs inscrits', 'ℹ️');
  const side = {}; ids.forEach((id, i) => side[id] = i % 2 ? 'B' : 'A');
  const nm = id => names[ids.indexOf(id)] || (S.playersById[id] || {}).name || 'Joueur';
  const sh = sheet({ title: 'Score final', full: true,
    body: `<p class="muted-sm" style="font-weight:500;margin-bottom:12px">Touche un joueur pour le changer d'équipe, puis entre le score. La cote de chacun est mise à jour.</p>
      <div class="res-teams" id="rs-teams"></div>
      <div class="res-score"><label><span>Équipe A</span><input id="rs-a" type="number" inputmode="numeric" min="0" max="300" placeholder="0"></label><b>–</b><label><span>Équipe B</span><input id="rs-b" type="number" inputmode="numeric" min="0" max="300" placeholder="0"></label></div>
      <div id="rs-prev"></div>`,
    foot: `<button class="btn btn-ball" id="rs-ok" disabled>Valider le score</button>` });
  const val = () => { const a = parseInt($('#rs-a', sh.el).value, 10), b = parseInt($('#rs-b', sh.el).value, 10); return [a, b]; };
  const draw = () => {
    const A_ = ids.filter(i => side[i] === 'A'), B_ = ids.filter(i => side[i] === 'B');
    $('#rs-teams', sh.el).innerHTML = [['A', A_], ['B', B_]].map(([k, list]) => `<div class="res-col"><div class="res-h">Équipe ${k}</div>${list.map(id => `<button class="res-p" data-sw="${esc(id)}">${avatar(nm(id), (S.playersById[id] || {}).avatarUrl, id)}<span>${esc(nm(id))}<small>${eloOf(id)}</small></span><i class="fa-solid fa-arrow-right-arrow-left"></i></button>`).join('') || '<div class="res-empty">Personne</div>'}</div>`).join('');
    const [a, b] = val(), ok = A_.length && B_.length && a >= 0 && b >= 0 && !isNaN(a) && !isNaN(b);
    $('#rs-ok', sh.el).disabled = !ok;
    if (ok) { const d = eloDeltas(A_, B_, a, b); $('#rs-prev', sh.el).innerHTML = `<div class="onb-label">Variation des cotes</div><div class="res-deltas">${ids.map(id => `<span class="${d[id] >= 0 ? 'up' : 'down'}">${esc(nm(id))} ${d[id] >= 0 ? '+' : ''}${d[id]}</span>`).join('')}</div>`; }
    else $('#rs-prev', sh.el).innerHTML = '';
  };
  draw();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (!b) return; side[b.dataset.sw] = side[b.dataset.sw] === 'A' ? 'B' : 'A'; draw(); });
  sh.body.addEventListener('input', draw);
  $('#rs-ok', sh.el).addEventListener('click', async e => {
    const [a, b] = val(); const A_ = ids.filter(i => side[i] === 'A'), B_ = ids.filter(i => side[i] === 'B');
    const d = eloDeltas(A_, B_, a, b);
    btnBusy(e.currentTarget, true, 'Enregistrement…');
    try {
      const batch = db.batch();
      batch.set(db.collection('matchResults').doc(m.id), { matchId: m.id, title: m.title || 'Match', format: matchFormat(m), courtId: m.courtId || '', loc: m.loc || '', teamA: A_, teamB: B_, players: ids, names: Object.fromEntries(ids.map(i => [i, nm(i)])), scoreA: a, scoreB: b, elo: d, by: S.uid, byName: S.name, at: TS() });
      batch.update(db.collection('matches').doc(m.id), { result: { scoreA: a, scoreB: b }, status: 'played' });
      await batch.commit();
      ids.filter(i => i !== S.uid).forEach(i => notify(i, { type: 'match', matchId: m.id, matchTitle: m.title || 'Match', title: 'Score enregistré', body: `« ${m.title || 'Match'} » : ${a} – ${b}. Ta cote ${d[i] >= 0 ? '+' : ''}${d[i]}.` }));
      matchSystemMsg && matchSystemMsg(m.id, `🏁 Score final : ${a} – ${b}`);
      sh.close(); fx.confetti(); toast(`Score enregistré · ta cote ${d[S.uid] >= 0 ? '+' : ''}${d[S.uid] || 0}`, '🏁'); addXP(10);
      loadElo(true);
    } catch (err) { btnBusy(e.currentTarget, false); toastErr("Le score n'a pas été enregistré", err); }
  });
};
/* Classement : cote (résultats des matchs) ou XP (activité) */
A.openLeaderboard = async () => {
  let mode = 'elo', scope = 'all';
  const sh = sheet({ title: 'Classement', full: true, body: `<div class="seg" id="lb-seg" style="margin-bottom:10px"><button class="seg-btn active" data-m="elo">Cote</button><button class="seg-btn" data-m="xp">XP</button><span class="seg-ink"></span></div>
    <div class="chips" style="margin-bottom:10px"><button class="chip active" data-s="all">Tous</button><button class="chip" data-s="follow">Mes abonnements</button><button class="chip" data-s="city">Ma ville</button></div>
    <div id="lb-full" style="margin:0 -16px"><div class="skeleton"></div></div>` });
  requestAnimationFrame(() => placeInk($('#lb-seg', sh.el)));
  let xpList = null;
  const draw = async () => {
    const box = $('#lb-full', sh.el);
    let list;
    if (mode === 'elo') {
      await loadElo();
      const ids = [...elo.ratings.keys()];
      list = await Promise.all(ids.map(getPlayer));
      list = list.filter(p => p && p.id && !p.banned).map(p => ({ ...p, r: eloOf(p.id) })).sort((a, b) => b.r - a.r);
    } else {
      if (!xpList) { const s = await db.collection('players').orderBy('xp', 'desc').limit(100).get(); xpList = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.banned); }
      list = xpList;
    }
    list = list.filter(p => !isBlocked(p.id));
    if (scope === 'follow') list = list.filter(p => S.following.has(p.id) || p.id === S.uid);
    if (scope === 'city' && S.me.city) list = list.filter(p => (p.city || '').toLowerCase() === S.me.city.toLowerCase());
    if (!list.length) { box.innerHTML = `<div class="empty"><div class="empty-ico">🏆</div><b>${mode === 'elo' ? 'Pas encore de score enregistré' : 'Personne ici'}</b>${mode === 'elo' ? "L'organisateur d'un match saisit le score final depuis la fiche du match." : ''}</div>`; return; }
    box.innerHTML = list.slice(0, 100).map((p, i) => `<div class="lb-row" data-act="openProfile" data-id="${esc(p.id)}"><span class="lb-rank">${i + 1}</span>${avatar(p.name, p.avatarUrl, p.id)}
      <div><b>${esc(p.name || 'Joueur')}${p.id === S.uid ? ' (toi)' : ''}${teamTagOf(p.id)}</b><small>${mode === 'elo' ? `${tierOf(p.r).ico} ${tierOf(p.r).name} · ${plural(elo.games.get(p.id) || 0, 'match', 'matchs')}, ${elo.wins.get(p.id) || 0} V` : esc(levelOf(p.xp || 0).name)}${p.city ? ', ' + esc(p.city) : ''}</small></div><span class="lb-xp">${mode === 'elo' ? p.r.toLocaleString('fr-FR') : (p.xp || 0) + ' XP'}</span></div>`).join('');
  };
  sh.body.addEventListener('click', e => {
    const m = e.target.closest('[data-m]'), s = e.target.closest('[data-s]');
    if (m) { mode = m.dataset.m; setSeg(m.closest('.seg'), m); draw(); }
    if (s) { scope = s.dataset.s; $$('[data-s]', sh.el).forEach(x => x.classList.toggle('active', x === s)); draw(); }
  });
  draw().catch(() => { $('#lb-full', sh.el).innerHTML = '<div class="empty">Classement indisponible.</div>'; });
};

/* ───────── Équipes ───────── */
let teams = [];
const TEAM_COLORS = ['#FF6A00', '#0A84FF', '#30D158', '#FF375F', '#BF5AF2', '#FFD60A', '#64D2FF', '#8E8E93'];
const teamOf = uid => teams.find(t => (t.memberIds || []).includes(uid));
function teamTagOf(uid) { const t = teamOf(uid); return t ? ` <span class="team-tag" style="--tc:${esc(t.color || '#FF6A00')}" data-act="openTeam" data-id="${esc(t.id)}">${esc(t.tag)}</span>` : ''; }
window.teamTagOf = teamTagOf; window.teamOf = teamOf;
function teamElo(t) { const ids = t.memberIds || []; return ids.length ? Math.round(ids.reduce((s, u) => s + eloOf(u), 0) / ids.length) : ELO0; }
function listenTeams() {
  if (S.isGuest) return;
  S.unsubs.push(db.collection('teams').limit(300).onSnapshot(s => {
    teams = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (S.view === 'teams') renderTeams();
    paintTeamTags();
  }, e => console.warn('teams', e)));
}
function paintTeamTags() { if (S.view === 'profile' && typeof renderMyProfile === 'function') renderMyProfile(); }
function teamBadge(t, size = 44) { return `<span class="team-logo" style="--tc:${esc(t.color || '#FF6A00')};width:${size}px;height:${size}px;font-size:${Math.round(size * .34)}px">${esc(t.tag || '?')}</span>`; }
function renderTeams() {
  const el = $('#teams-root'); if (!el) return;
  const mine = teamOf(S.uid);
  const q = ($('#team-q') && $('#team-q').value || '').trim().toLowerCase();
  let list = teams.filter(t => !mine || t.id !== mine.id).filter(t => !q || (t.name + ' ' + t.tag + ' ' + (t.city || '')).toLowerCase().includes(q));
  list.sort((a, b) => teamElo(b) - teamElo(a));
  const keep = $('#team-q') && $('#team-q').value;
  el.innerHTML = `
    ${mine ? `<div class="team-hero" style="--tc:${esc(mine.color)}" data-act="openTeam" data-id="${esc(mine.id)}">${teamBadge(mine, 60)}<div><small>Mon équipe</small><b>${esc(mine.name)}</b><span>${plural((mine.memberIds || []).length, 'joueur')} · cote moyenne ${teamElo(mine).toLocaleString('fr-FR')}${mine.city ? ' · ' + esc(mine.city) : ''}</span></div><i class="fa-solid fa-chevron-right"></i></div>
      <div class="team-actions"><button class="btn btn-ghost btn-sm" data-act="teamChat" data-id="${esc(mine.id)}"><i class="fa-solid fa-comments"></i> Discussion</button><button class="btn btn-ball btn-sm" data-act="teamChallengePick"><i class="fa-solid fa-bolt"></i> Défier une équipe</button></div>`
    : `<div class="team-empty"><span class="team-logo" style="--tc:var(--ball);width:56px;height:56px;font-size:22px"><i class="fa-solid fa-people-group"></i></span><div><b>Monte ton équipe</b><small>Crée ton crew, recrute tes potes, défiez les autres équipes : chaque victoire fait monter votre cote.</small></div><button class="btn btn-ball btn-sm" data-act="createTeam">Créer une équipe</button></div>`}
    <label class="search-field" style="margin:18px 0 10px"><i class="fa-solid fa-magnifying-glass"></i><input id="team-q" placeholder="Rechercher une équipe ou une ville" value="${esc(keep || '')}"></label>
    <div class="block-head" style="padding:6px 0 8px"><h2>Équipes</h2><span class="muted-sm">${teams.length}</span></div>
    <div class="team-list">${list.length ? list.map((t, i) => `<button class="team-row" data-act="openTeam" data-id="${esc(t.id)}"><span class="lb-rank">${i + 1}</span>${teamBadge(t)}<div><b>${esc(t.name)}</b><small>${plural((t.memberIds || []).length, 'joueur')}${t.city ? ' · ' + esc(t.city) : ''}${t.open === false ? ' · sur invitation' : ' · recrute'}</small></div><span class="lb-xp">${teamElo(t).toLocaleString('fr-FR')}</span></button>`).join('')
      : `<div class="empty"><div class="empty-ico">🛡️</div><b>${q ? 'Aucune équipe trouvée' : 'Aucune autre équipe pour le moment'}</b></div>`}</div>`;
  const inp = $('#team-q');
  if (inp) { inp.addEventListener('input', debounce(renderTeams, 250)); if (keep) { inp.focus(); inp.setSelectionRange(keep.length, keep.length); } }
}
VIEW_HOOKS.teams = () => { loadElo(); renderTeams(); };
A.createTeam = (el, e, t0) => {
  if (!requireAccount('créer une équipe')) return;
  const edit = t0 && t0.id;
  if (!edit && teamOf(S.uid)) return toast('Tu fais déjà partie d\'une équipe', 'ℹ️');
  const st = { color: (t0 && t0.color) || TEAM_COLORS[0], open: t0 ? t0.open !== false : true };
  const sh = sheet({ title: edit ? "Modifier l'équipe" : 'Créer une équipe',
    body: `<div style="display:flex;justify-content:center;margin:4px 0 16px" id="tm-prev"></div>
      <label class="field"><span>Nom de l'équipe</span><input id="tm-name" maxlength="24" value="${esc((t0 && t0.name) || '')}" placeholder="Les Arceaux Ballers"></label>
      <div class="field-row"><label class="field"><span>Sigle (2 à 4 lettres)</span><input id="tm-tag" maxlength="4" value="${esc((t0 && t0.tag) || '')}" placeholder="ARC" style="text-transform:uppercase"></label>
      <label class="field"><span>Ville</span><input id="tm-city" maxlength="30" value="${esc((t0 && t0.city) || S.me.city || '')}"></label></div>
      <div class="onb-label">Couleur</div><div class="sc-bgs">${TEAM_COLORS.map(c => `<button data-c="${c}" style="background:${c}" class="${c === st.color ? 'on' : ''}" aria-label="Couleur"></button>`).join('')}</div>
      <div class="set-group" style="margin-top:12px"><div class="set-row"><span class="si" style="background:var(--surface-2);color:var(--ball)"><i class="fa-solid fa-door-open"></i></span><span>Recrutement ouvert<small>Tout le monde peut rejoindre (sinon : sur invitation)</small></span><label class="switch"><input type="checkbox" id="tm-open" ${st.open ? 'checked' : ''}><i></i></label></div></div>`,
    foot: `<button class="btn btn-ball" id="tm-ok">${edit ? 'Enregistrer' : "Créer l'équipe"}</button>` });
  const prev = () => { $('#tm-prev', sh.el).innerHTML = teamBadge({ tag: ($('#tm-tag', sh.el).value || '?').toUpperCase(), color: st.color }, 72); };
  prev();
  sh.body.addEventListener('input', prev);
  sh.body.addEventListener('click', e => { const c = e.target.closest('[data-c]'); if (!c) return; st.color = c.dataset.c; $$('[data-c]', sh.el).forEach(x => x.classList.toggle('on', x === c)); prev(); });
  $('#tm-ok', sh.el).addEventListener('click', async e => {
    const name = $('#tm-name', sh.el).value.trim(), tag = $('#tm-tag', sh.el).value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''), city = $('#tm-city', sh.el).value.trim();
    if (name.length < 3) return toast("Donne un nom d'au moins 3 caractères", '✏️');
    if (tag.length < 2) return toast('Le sigle fait 2 à 4 lettres', '✏️');
    if (isOffensive(name + ' ' + tag + ' ' + city)) return toast('Nom refusé : mot interdit', '🤖', 'err');
    if (teams.some(t => t.tag === tag && (!edit || t.id !== t0.id))) return toast('Ce sigle est déjà pris', '⚠️', 'err');
    const data = { name, tag, city, color: st.color, open: $('#tm-open', sh.el).checked };
    btnBusy(e.currentTarget, true);
    try {
      if (edit) await db.collection('teams').doc(t0.id).update(data);
      else { await db.collection('teams').add({ ...data, ownerId: S.uid, ownerName: S.name, memberIds: [S.uid], memberNames: [S.name], createdAt: TS() }); addXP(15, 'Équipe créée'); notifyFollowers('post', { preview: `a créé l'équipe ${name}` }); }
      sh.close(); edit || fx.confetti(); toast(edit ? 'Équipe mise à jour' : `Équipe ${tag} créée !`, '🛡️');
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Action impossible', err); }
  });
};
A.openTeam = async (el, e) => {
  e && e.stopPropagation();
  await loadElo();
  const t = teams.find(x => x.id === el.dataset.id); if (!t) return;
  const ids = t.memberIds || [], names = t.memberNames || [];
  const isMember = ids.includes(S.uid), owner = t.ownerId === S.uid, mine = teamOf(S.uid);
  const sh = sheet({ full: true,
    body: `<div class="team-head" style="--tc:${esc(t.color)}">${teamBadge(t, 84)}<h2>${esc(t.name)}</h2><small>${t.city ? esc(t.city) + ' · ' : ''}${plural(ids.length, 'joueur')} · créée par ${esc(t.ownerName || '')}</small>
      <div class="team-stats"><div><b>${teamElo(t).toLocaleString('fr-FR')}</b><small>Cote moyenne</small></div><div><b>${ids.reduce((s, u) => s + (elo.wins.get(u) || 0), 0)}</b><small>Victoires (joueurs)</small></div><div><b>${t.open === false ? 'Invitation' : 'Ouvert'}</b><small>Recrutement</small></div></div></div>
      <h3 style="margin:18px 0 6px">Effectif</h3>
      <div style="margin:0 -18px">${ids.map((id, i) => `<div class="row" data-act="openProfile" data-id="${esc(id)}">${avatar(names[i], (S.playersById[id] || {}).avatarUrl, id)}<div class="row-main"><b>${esc(names[i] || 'Joueur')}${id === t.ownerId ? ' <span class="tag">Capitaine</span>' : ''}</b><small>${eloLabel(id)}</small></div>${owner && id !== S.uid ? `<button class="btn btn-ghost btn-xs" data-kick="${esc(id)}" data-n="${esc(names[i] || '')}">Retirer</button>` : ''}</div>`).join('')}</div>`,
    foot: `${isMember ? `<button class="btn btn-ghost" data-t="chat"><i class="fa-solid fa-comments"></i> Discussion</button>` : ''}
      ${owner ? `<button class="btn btn-ghost" data-t="edit" style="flex:0 0 auto"><i class="fa-solid fa-pen"></i></button><button class="btn btn-danger" data-t="delete" style="flex:0 0 auto"><i class="fa-solid fa-trash"></i></button>` : ''}
      ${isMember && !owner ? `<button class="btn btn-ghost" data-t="leave">Quitter</button>` : ''}
      ${!isMember && !mine && t.open !== false && ids.length < 15 ? `<button class="btn btn-ball" data-t="join">Rejoindre</button>` : ''}
      ${!isMember && mine ? `<button class="btn btn-ball" data-t="challenge"><i class="fa-solid fa-bolt"></i> Défier</button>` : ''}` });
  sh.el.addEventListener('click', async ev => {
    const k = ev.target.closest('[data-kick]');
    if (k) {
      if (!await confirmBox(`Retirer ${k.dataset.n} ?`, "Il ne fera plus partie de l'équipe.", 'Retirer')) return;
      return db.collection('teams').doc(t.id).update({ memberIds: FV.arrayRemove(k.dataset.kick), memberNames: FV.arrayRemove(k.dataset.n) }).then(() => { sh.close(); toast('Joueur retiré', '👋'); }).catch(er => toastErr('Action impossible', er));
    }
    const b = ev.target.closest('[data-t]'); if (!b) return;
    const a = b.dataset.t;
    if (a === 'chat') { sh.close(); A.teamChat({ dataset: { id: t.id } }); }
    if (a === 'edit') { sh.close(); A.createTeam(null, null, t); }
    if (a === 'delete') { if (await confirmBox(`Supprimer ${t.name} ?`, "L'équipe disparaît pour tous ses membres. Action définitive.", 'Supprimer')) { await db.collection('teams').doc(t.id).delete().catch(er => toastErr('Suppression impossible', er)); sh.close(); toast('Équipe supprimée', '🗑️'); } }
    if (a === 'leave') { if (await confirmBox(`Quitter ${t.name} ?`, '', 'Quitter')) { await db.collection('teams').doc(t.id).update({ memberIds: FV.arrayRemove(S.uid), memberNames: FV.arrayRemove(S.name) }).catch(er => toastErr('Action impossible', er)); sh.close(); toast("Tu as quitté l'équipe", '👋'); } }
    if (a === 'join') {
      try { await db.collection('teams').doc(t.id).update({ memberIds: FV.arrayUnion(S.uid), memberNames: FV.arrayUnion(S.name) }); sh.close(); toast(`Bienvenue chez ${t.tag} !`, '🛡️'); addXP(5); notify(t.ownerId, { type: 'follow', title: 'Nouvelle recrue', body: `${S.name} a rejoint ${t.name}` }); }
      catch (er) { toastErr('Action impossible', er); }
    }
    if (a === 'challenge') { sh.close(); challengeTeam(t); }
  });
};
A.teamChat = el => { const t = teams.find(x => x.id === el.dataset.id); if (t) openCourtChat('team_' + t.id, `${t.tag} · ${t.name}`, true); };
A.teamChallengePick = () => {
  const mine = teamOf(S.uid); if (!mine) return;
  const others = teams.filter(t => t.id !== mine.id).sort((a, b) => Math.abs(teamElo(a) - teamElo(mine)) - Math.abs(teamElo(b) - teamElo(mine)));
  const sh = sheet({ title: 'Défier une équipe', body: others.length ? `<p class="muted-sm" style="font-weight:500;margin-bottom:10px">Les équipes de niveau proche sont en premier.</p><div class="team-list">${others.map(t => `<button class="team-row" data-id="${esc(t.id)}">${teamBadge(t)}<div><b>${esc(t.name)}</b><small>${plural((t.memberIds || []).length, 'joueur')}${t.city ? ' · ' + esc(t.city) : ''}</small></div><span class="lb-xp">${teamElo(t).toLocaleString('fr-FR')}</span></button>`).join('')}</div>` : '<div class="empty"><b>Aucune autre équipe</b>Invite d\'autres joueurs à créer la leur !</div>' });
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; sh.close(); challengeTeam(teams.find(t => t.id === b.dataset.id)); });
};
function challengeTeam(t) {
  const mine = teamOf(S.uid); if (!mine || !t) return;
  openCreateMatch({});
  setTimeout(() => {
    const ti = $('#cm-title'); if (ti) ti.value = `${mine.tag} vs ${t.tag}`;
    const n = (mine.memberIds || []).length + (t.memberIds || []).length;
    const fmt = n >= 10 ? '5v5' : n >= 8 ? '4v4' : n >= 6 ? '3v3' : '2v2';
    const f = $(`[data-f="${fmt}"]`); f && f.click();
  }, 250);
  notify(t.ownerId, { type: 'match', title: `Défi de ${mine.tag} !`, body: `${mine.name} défie ${t.name}. Le match arrive dans l'onglet Matchs.` });
  toast(`Choisis le terrain et l'heure : ${t.tag} est prévenu`, '⚡');
}
window.listenTeams = listenTeams; window.loadElo = loadElo;
