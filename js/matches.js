/* ════════════════════════════════════════════════════════
   CourtUp — matchs
   ════════════════════════════════════════════════════════ */
let matches = [], matchTab = 'open', matchesUnsub = null;
const MAX_BY_FORMAT = { '1v1': 2, '2v2': 4, '3v3': 6, '4v4': 8, '5v5': 10 };

function matchFormat(m) { return m.format || (String(m.type || '').match(/\dv\d/) || ['5v5'])[0]; }
function matchWhen(m) { return toDate(m.when) || (m.dateStr && !isNaN(Date.parse(m.dateStr)) ? new Date(m.dateStr) : null); }
function matchExpired(m) {
  const exp = toDate(m.expireAt); if (exp && exp.getTime() < Date.now()) return true;
  const w = matchWhen(m); return !!(w && w.getTime() + (m.duration || 60) * 60000 < Date.now());
}
function whenLabel(m) {
  const w = matchWhen(m); if (!w) return m.dateStr || 'Date à confirmer';
  const d = dayLabel(w); return d.charAt(0).toUpperCase() + d.slice(1) + ' à ' + clock(w);
}

function listenMatches() {
  let first = true;
  matchesUnsub = db.collection('matches').orderBy('createdAt', 'desc').limit(80).onSnapshot(snap => {
    const prevIds = new Set(matches.map(m => m.id));
    matches = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    if (!first) { const fresh = matches.filter(m => !prevIds.has(m.id) && m.creatorId !== S.uid).length; if (fresh) setNavBadge('matches', fresh); }
    first = false;
    renderMatches(); renderMapMatches(); checkReminders();
  }, err => { $('#matches').innerHTML = `<div class="empty"><b>Matchs indisponibles</b>${esc(err.message)}</div>`; });
  S.unsubs.push(() => matchesUnsub && matchesUnsub());
}

function matchHTML(m) {
  const ids = m.playerIds || []; const names = m.playerNames || [];
  const max = m.max || MAX_BY_FORMAT[matchFormat(m)] || 10;
  const joined = ids.includes(S.uid); const full = ids.length >= max;
  const pct = Math.min(100, Math.round(ids.length / max * 100));
  const court = m.courtId && courtMap.get(m.courtId);
  const dist = court && S.coords ? fmtDist(distM(S.coords.lat, S.coords.lng, court.lat, court.lng)) : '';
  return `<article class="match ${joined ? 'joined' : ''} ${full && !joined ? 'full' : ''}" data-act="openMatch" data-id="${esc(m.id)}">
    <div class="match-top"><div class="match-format">${esc(matchFormat(m))}</div>
      <div style="flex:1;min-width:0"><div class="match-title">${esc(m.title || 'Match')}</div>
        <div class="match-meta"><span class="tag"><i class="fa-regular fa-clock"></i> ${esc(whenLabel(m))}</span>
        <span class="tag"><i class="fa-solid fa-location-dot"></i> ${esc(m.loc || 'Lieu à confirmer')}${dist ? ' (' + dist + ')' : ''}</span>
        ${m.level ? `<span class="tag tag-court">${esc(m.level)}</span>` : ''}${m.result ? `<span class="tag tag-green"><i class="fa-solid fa-flag-checkered"></i> ${m.result.scoreA} – ${m.result.scoreB}</span>` : ''}</div></div></div>
    <div class="match-foot">
      <div class="stack">${ids.slice(0, 5).map((id, i) => avatar(names[i] || '?', (S.playersById[id] || {}).avatarUrl, id)).join('')}</div>
      <div class="slots">${ids.length}/${max} joueurs${full ? ', complet' : ''}<div class="slots-bar"><i style="width:${pct}%"></i></div></div>
      ${joined ? `<span class="tag tag-green"><i class="fa-solid fa-check"></i> Inscrit</span>` : (m.waitIds || []).includes(S.uid) ? `<span class="tag tag-yellow"><i class="fa-solid fa-hourglass-half"></i> En attente</span>` : full ? `<button class="btn btn-ghost btn-xs" data-act="waitMatch" data-id="${esc(m.id)}">Liste d'attente</button>` : `<button class="btn btn-ball btn-xs" data-act="joinMatch" data-id="${esc(m.id)}">Rejoindre</button>`}
    </div></article>`;
}
function renderMatches() {
  const el = $('#matches'); if (!el) return;
  let list = matches.filter(m => !matchExpired(m));
  if (matchTab === 'mine') list = matches.filter(m => (m.playerIds || []).includes(S.uid) || m.creatorId === S.uid);
  list.sort((a, b) => (matchWhen(a) || new Date(8e15)) - (matchWhen(b) || new Date(8e15)));
  if (!list.length) {
    el.innerHTML = matchTab === 'mine'
      ? `<div class="empty"><div class="empty-ico">🏀</div><b>Aucun match pour toi</b>Rejoins une annonce ou crée la tienne.<br><button class="btn btn-ball btn-sm" data-act="openCreateMatch">Créer un match</button></div>`
      : `<div class="empty"><div class="empty-ico">📣</div><b>Pas de match annoncé</b>Lance le premier : les joueurs du coin seront prévenus dans le fil.<br><button class="btn btn-ball btn-sm" data-act="openCreateMatch">Créer un match</button></div>`;
    return;
  }
  el.innerHTML = list.map(matchHTML).join('');
}
function renderMapMatches() {
  const el = $('#map-matches'); if (!el) return;
  const list = matches.filter(m => !matchExpired(m)).sort((a, b) => (matchWhen(a) || new Date(8e15)) - (matchWhen(b) || new Date(8e15))).slice(0, 3);
  el.innerHTML = list.length ? list.map(matchHTML).join('')
    : `<div class="empty" style="padding:22px"><b>Aucun match annoncé</b>Lance le premier.<br><button class="btn btn-ball btn-sm" data-act="openCreateMatch">Créer un match</button></div>`;
}
window.renderMapMatches = renderMapMatches;
async function toggleMatchMute(m) {
  const muted = (m.mutedBy || []).includes(S.uid);
  try {
    await db.collection('matches').doc(m.id).update({ mutedBy: muted ? FV.arrayRemove(S.uid) : FV.arrayUnion(S.uid) });
    m.mutedBy = muted ? (m.mutedBy || []).filter(x => x !== S.uid) : [...(m.mutedBy || []), S.uid];
    toast(muted ? 'Notifications du match réactivées' : 'Notifications du match coupées', muted ? '🔔' : '🔕');
  } catch (e) { toastErr('Action impossible', e); }
}
window.toggleMatchMute = toggleMatchMute;
A.matchTab = el => { matchTab = el.dataset.tab; setSeg(el.closest('.seg'), el); renderMatches(); };

/** Notifie l'organisateur et les inscrits d'un match (sauf moi et ceux qui ont coupé les notifs) */
function notifyMatch(m, data, includeCreator) {
  const muted = new Set(m.mutedBy || []);
  const ids = new Set([...(m.playerIds || []), ...(includeCreator && m.creatorId ? [m.creatorId] : [])]);
  ids.delete(S.uid);
  ids.forEach(id => { if (!muted.has(id)) notify(id, { matchId: m.id, chatId: 'match_' + m.id, matchTitle: m.title || 'Match', ...data }); });
}
window.notifyMatch = notifyMatch;
function matchSystemMsg(matchId, text) {
  return db.collection('courtChats').doc('match_' + matchId).collection('messages').add({ from: 'courtup_bot_v1', fromName: 'CourtUp', text, at: TS(), isBot: true }).catch(() => {});
}
A.joinMatch = async el => {
  if (!requireAccount('rejoindre un match')) return;
  const m = matches.find(x => x.id === el.dataset.id); if (!m) return;
  const max = m.max || MAX_BY_FORMAT[matchFormat(m)] || 10;
  btnBusy(el, true);
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection('matches').doc(m.id); const d = await tx.get(ref);
      if (!d.exists) throw new Error('Ce match a été supprimé');
      const ids = d.data().playerIds || [];
      if (ids.includes(S.uid)) return;
      if (ids.length >= max) throw new Error('Le match est complet');
      // listes explicites (et non arrayUnion) : un nom par joueur, même si deux joueurs ont le même pseudo
      const names = ids.map((id, i) => (d.data().playerNames || [])[i] || 'Joueur');
      tx.update(ref, { playerIds: [...ids, S.uid], playerNames: [...names, S.name] });
    });
    const n = (m.playerIds || []).length + 1;
    notifyMatch(m, { type: 'match', title: 'Nouveau joueur', body: `${S.name} a rejoint « ${m.title || 'ton match'} » (${n}/${max})` }, true);
    matchSystemMsg(m.id, `🏀 ${S.name} a rejoint le match (${n}/${max})`);
    db.collection('userStats').doc(S.uid).set({ games: FV.increment(1) }, { merge: true }).catch(() => {});
    S.stats.games = (S.stats.games || 0) + 1;
    toast('Tu es inscrit !', '🏀'); addXP(10, 'Match rejoint'); track('match');
  } catch (e) { btnBusy(el, false); toastErr(e.message || 'Inscription impossible', e); }
};
/* Liste d'attente : quand le match est complet, on prend la première place libérée */
A.waitMatch = async el => {
  if (!requireAccount('rejoindre un match')) return;
  const m = matches.find(x => x.id === el.dataset.id); if (!m) return;
  try {
    await db.collection('matches').doc(m.id).update({ waitIds: FV.arrayUnion(S.uid), waitNames: FV.arrayUnion(S.name) });
    const pos = (m.waitIds || []).filter(x => x !== S.uid).length + 1;
    toast(`Tu es ${pos}ᵉ sur la liste d'attente : on te prévient dès qu'une place se libère`, '⏳');
  } catch (e) { toastErr('Action impossible', e); }
};
async function unwaitMatch(m) {
  try { await db.collection('matches').doc(m.id).update({ waitIds: FV.arrayRemove(S.uid), waitNames: FV.arrayRemove(S.name) }); toast("Tu as quitté la liste d'attente", '👋'); }
  catch (e) { toastErr('Action impossible', e); }
}
/* Rappels : bandeau sur l'accueil et notification 1 h avant un match où je suis inscrit */
const reminded = new Set(lsGet('cu_remind', []));
function myNextMatch() {
  const now = Date.now();
  return matches.filter(m => (m.playerIds || []).includes(S.uid) || m.creatorId === S.uid)
    .map(m => [m, matchWhen(m)]).filter(([, w]) => w && w.getTime() > now - 30 * 60000 && w.getTime() - now < 24 * 3600e3)
    .sort((a, b) => a[1] - b[1])[0] || null;
}
window.myNextMatch = myNextMatch;
function checkReminders() {
  const nx = myNextMatch(); if (!nx) return;
  const [m, w] = nx, mins = Math.round((w - Date.now()) / 60000);
  if (mins <= 60 && mins > -15 && !reminded.has(m.id)) {
    reminded.add(m.id); lsSet('cu_remind', [...reminded].slice(-50));
    const body = mins > 0 ? `« ${m.title || 'Ton match'} » commence dans ${mins} min · ${m.loc || ''}` : `« ${m.title || 'Ton match'} » commence maintenant !`;
    toast(body, '⏰');
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Rappel de match', { body, tag: 'match-' + m.id, icon: './icons/icon-192.png' }); } catch (e) {} }
  }
  if (mins <= 1440 && mins > 60 && !reminded.has(m.id + ':d')) {   // rappel la veille (dans les 24 h)
    reminded.add(m.id + ':d'); lsSet('cu_remind', [...reminded].slice(-50));
    const body = `Demain · « ${m.title || 'Ton match'} » ${whenLabel(m).toLowerCase()} · ${m.loc || ''}`;
    toast(body, '📅');
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Match à venir', { body, tag: 'matchd-' + m.id, icon: './icons/icon-192.png' }); } catch (e) {} }
  }
  if (typeof renderHub === 'function' && S.view === 'home') renderHub();
}
setInterval(checkReminders, 60000);
async function leaveMatch(m) {
  if (!await confirmBox('Te désinscrire ?', `Tu quittes « ${m.title || 'ce match'} ».`, 'Me désinscrire')) return;
  try {
    let promoted = null;
    // messages automatiques envoyés tant que je fais encore partie du match (les règles l'exigent)
    const left0 = (m.playerIds || []).filter(id => id !== S.uid).length + ((m.waitIds || []).length ? 1 : 0);
    const max0 = m.max || MAX_BY_FORMAT[matchFormat(m)] || 10;
    await matchSystemMsg(m.id, `👋 ${S.name} a quitté le match (${left0}/${max0})`);
    if ((m.waitIds || []).length) await matchSystemMsg(m.id, `✅ ${(m.waitNames || [])[0] || 'Un joueur'} passe de la liste d'attente au match`);
    await db.runTransaction(async tx => {
      const ref = db.collection('matches').doc(m.id); const d = await tx.get(ref); if (!d.exists) return;
      const v = d.data(), wait = v.waitIds || [], wn = v.waitNames || [], ids = v.playerIds || [];
      const names = ids.map((id, i) => (v.playerNames || [])[i] || 'Joueur');
      const upd = { playerIds: ids.filter(x => x !== S.uid), playerNames: names.filter((x, i) => ids[i] !== S.uid) };
      if (wait.length) { promoted = { id: wait[0], name: wn[0] || 'Joueur' }; upd.playerIds.push(promoted.id); upd.playerNames.push(promoted.name); upd.waitIds = wait.slice(1); upd.waitNames = wn.slice(1); }
      tx.update(ref, upd);
    });
    db.collection('userStats').doc(S.uid).set({ games: FV.increment(-1) }, { merge: true }).catch(() => {});
    if (promoted) {
      notify(promoted.id, { type: 'match', matchId: m.id, matchTitle: m.title || 'Match', title: 'Une place s\'est libérée !', body: `Tu passes de la liste d'attente à inscrit pour « ${m.title || 'le match'} ».` });
    }
    const left = (m.playerIds || []).filter(id => id !== S.uid).length + (promoted ? 1 : 0);
    const max = m.max || MAX_BY_FORMAT[matchFormat(m)] || 10;
    notifyMatch(m, { type: 'match_leave', title: 'Un joueur a quitté le match', body: `${S.name} s'est désinscrit de « ${m.title || 'ton match'} ». Il reste ${left}/${max} joueurs.` }, true);
    toast('Désinscription prise en compte', '👋');
  } catch (e) { toastErr('Action impossible', e); }
}

A.openMatch = (el, e) => {
  const m = matches.find(x => x.id === el.dataset.id); if (!m) return;
  const ids = m.playerIds || [], names = m.playerNames || [];
  const joined = ids.includes(S.uid), mine = m.creatorId === S.uid;
  const max = m.max || MAX_BY_FORMAT[matchFormat(m)] || 10;
  const sh = sheet({
    title: m.title || 'Match',
    body: `<div class="match-meta" style="margin-top:0"><span class="tag tag-ball">${esc(matchFormat(m))}</span><span class="tag"><i class="fa-regular fa-clock"></i> ${esc(whenLabel(m))}</span><span class="tag"><i class="fa-solid fa-hourglass-half"></i> ${m.duration || 60} min</span>${m.level ? `<span class="tag tag-court">${esc(m.level)}</span>` : ''}</div>
      <div class="spec" style="margin-top:12px;display:flex;align-items:center;gap:10px"><i class="fa-solid fa-location-dot" style="color:var(--ball)"></i><div style="flex:1"><small>Lieu</small><b>${esc(m.loc || 'À confirmer')}</b></div>${m.courtId ? `<button class="btn btn-ghost btn-xs" data-m="court">Voir</button>` : ''}</div>
      ${m.result ? `<div class="res-final"><small>Score final</small><b>${m.result.scoreA} – ${m.result.scoreB}</b></div>` : ''}
      ${m.notes ? `<p style="margin-top:12px;white-space:pre-wrap">${esc(m.notes)}</p>` : ''}
      <h3 style="margin:18px 0 6px">Joueurs (${ids.length}/${max})</h3>
      ${(m.waitIds || []).length ? `<p class="muted-sm" style="margin:-2px 0 8px">${plural(m.waitIds.length, 'joueur')} en liste d'attente${(m.waitIds || []).includes(S.uid) ? ` · tu es ${m.waitIds.indexOf(S.uid) + 1}ᵉ` : ''}</p>` : ''}
      <div style="margin:0 -18px">${ids.map((id, i) => `<div class="row" data-act="openProfile" data-id="${esc(id)}">${avatar(names[i], (S.playersById[id] || {}).avatarUrl, id)}<div class="row-main"><b>${esc(names[i] || (S.playersById[id] || {}).name || 'Joueur')}</b><small>${id === m.creatorId ? 'Organisateur' : 'Inscrit'}</small></div></div>`).join('')}</div>`,
    foot: `${joined || mine ? `<button class="btn btn-ghost" data-m="chat"><i class="fa-solid fa-comments"></i> Discussion</button>` : ''}
      ${(mine || S.isAdmin) && !m.result && matchWhen(m) && matchWhen(m) <= new Date() ? `<button class="btn btn-ball" data-m="score"><i class="fa-solid fa-flag-checkered"></i> Saisir le score</button>` : ''}
      ${m.result && joined && !mine ? `<button class="btn btn-ghost" data-m="contest" style="flex:0 0 auto" aria-label="Contester le score"><i class="fa-solid fa-scale-balanced"></i></button>` : ''}
      ${mine || S.isAdmin ? `<button class="btn btn-danger" data-m="delete" style="flex:0 0 auto"><i class="fa-solid fa-trash"></i></button>` : ''}
      ${joined && !mine ? `<button class="btn btn-ghost" data-m="leave">Me désinscrire</button>` : ''}
      ${joined || mine ? `<button class="btn btn-ghost" data-m="mute" style="flex:0 0 auto" aria-label="Notifications du match"><i class="fa-solid ${(m.mutedBy || []).includes(S.uid) ? 'fa-bell-slash' : 'fa-bell'}"></i></button>` : ''}
      ${!joined && ids.length < max ? `<button class="btn btn-ball" data-m="join">Rejoindre</button>` : ''}
      ${!joined && !mine && ids.length >= max ? ((m.waitIds || []).includes(S.uid) ? `<button class="btn btn-ghost" data-m="unwait">Quitter la liste d'attente</button>` : `<button class="btn btn-ball" data-m="wait"><i class="fa-solid fa-hourglass-half"></i> Liste d'attente</button>`) : ''}
      <button class="btn btn-ghost" data-m="share" style="flex:0 0 auto" aria-label="Partager"><i class="fa-regular fa-paper-plane"></i></button>`
  });
  sh.el.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-m]'); if (!b) return;
    const k = b.dataset.m;
    if (k === 'join') { sh.close(); A.joinMatch({ dataset: { id: m.id }, innerHTML: '', disabled: false }); }
    if (k === 'leave') { sh.close(); leaveMatch(m); }
    if (k === 'wait') { sh.close(); A.waitMatch({ dataset: { id: m.id } }); }
    if (k === 'score') { sh.close(); A.matchResult({ dataset: { id: m.id } }); }
    if (k === 'contest') { sh.close(); report('match', m.id, (m.title || 'Match') + ' (score contesté)'); }
    if (k === 'unwait') { sh.close(); unwaitMatch(m); }
    if (k === 'chat') { sh.close(); openCourtChat('match_' + m.id, m.title || 'Match', true); }
    if (k === 'mute') toggleMatchMute(m);
    if (k === 'court') { sh.close(); openCourtById(m.courtId); }
    if (k === 'share') { const txt = `${m.title} — ${matchFormat(m)}, ${whenLabel(m)} à ${m.loc}. Rejoins-nous sur CourtUp 🏀`; try { navigator.share ? await navigator.share({ text: txt, url: location.href }) : (await navigator.clipboard.writeText(txt), toast('Copié', '📋')); } catch (er) {} }
    if (k === 'delete') {
      if (!await confirmBox('Supprimer ce match ?', 'Les inscrits ne le verront plus.', 'Supprimer')) return;
      try {
        await db.collection('matches').doc(m.id).delete(); sh.close(); toast('Match supprimé', '🗑️');
        if (!mine) logAction('Match supprimé : ' + (m.title || ''), '🗑️');
        ids.filter(id => id !== S.uid).forEach(id => notify(id, { type: 'match', title: 'Match annulé', body: `« ${m.title || 'Un match'} » a été annulé` }));
      } catch (er) { toastErr('Suppression impossible', er); }
    }
  });
};

/* ───────── Création ───────── */
A.openCreateMatch = () => openCreateMatch();
function openCreateMatch(preset = {}) {
  if (!requireAccount('créer un match')) return;
  const now = new Date(Date.now() + 2 * 3600e3); now.setMinutes(0, 0, 0);
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  let format = '3v3', courtId = preset.courtId || '';
  const ref = S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] };
  const nearby = S.courts.map(t => ({ t, d: distM(ref.lat, ref.lng, t.lat, t.lng) })).sort((a, b) => a.d - b.d).slice(0, 40);
  if (courtId && !nearby.some(x => x.t.id === courtId) && courtMap.get(courtId)) nearby.unshift({ t: courtMap.get(courtId), d: 0 });
  const sh = sheet({
    title: 'Nouveau match',
    body: `<div class="step-label">Format</div>
      <div class="choice-grid" style="grid-template-columns:repeat(5,1fr)" id="cm-format">${Object.keys(MAX_BY_FORMAT).map(f => `<button class="choice ${f === format ? 'on' : ''}" data-f="${f}">${f}</button>`).join('')}</div>
      <label class="field"><span>Titre</span><input id="cm-title" maxlength="60" placeholder="Run du soir, tout niveau"></label>
      <div class="field-row">
        <label class="field"><span>Date et heure</span><input id="cm-when" type="datetime-local" value="${local}"></label>
        <label class="field"><span>Durée</span><select id="cm-dur"><option value="60">1 h</option><option value="90" selected>1 h 30</option><option value="120">2 h</option><option value="180">3 h</option></select></label>
      </div>
      <label class="field"><span>Terrain</span><select id="cm-court"><option value="">Autre lieu (préciser)</option>${nearby.map(({ t, d }) => `<option value="${esc(t.id)}" ${t.id === courtId ? 'selected' : ''}>${esc(t.name || 'Terrain')}${S.coords ? ' (' + fmtDist(d) + ')' : ''}</option>`).join('')}</select></label>
      <label class="field ${courtId ? 'hidden' : ''}" id="cm-loc-wrap"><span>Lieu</span><input id="cm-loc" maxlength="80" placeholder="Adresse ou nom du lieu" value="${esc(preset.loc || '')}"></label>
      <div class="field-row">
        <label class="field"><span>Niveau</span><select id="cm-level"><option value="">Tous niveaux</option><option>Débutant</option><option>Intermédiaire</option><option>Confirmé</option></select></label>
        <label class="field"><span>Places</span><input id="cm-max" type="number" min="2" max="30" value="${MAX_BY_FORMAT[format]}"></label>
      </div>
      <label class="field"><span>Infos (facultatif)</span><textarea id="cm-notes" maxlength="300" placeholder="Ramène un ballon, on joue à 21…"></textarea></label>`,
    foot: `<button class="btn btn-ball" id="cm-send"><i class="fa-solid fa-bullhorn"></i> Publier le match</button>`
  });
  const q = s => $(s, sh.el);
  q('#cm-format').addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    format = b.dataset.f; $$('[data-f]', sh.el).forEach(x => x.classList.toggle('on', x === b));
    q('#cm-max').value = MAX_BY_FORMAT[format];
  });
  q('#cm-court').addEventListener('change', e => { courtId = e.target.value; q('#cm-loc-wrap').classList.toggle('hidden', !!courtId); });
  q('#cm-send').addEventListener('click', async e => {
    const title = q('#cm-title').value.trim() || `${format} ${q('#cm-level').value ? q('#cm-level').value.toLowerCase() : 'tout niveau'}`;
    const whenStr = q('#cm-when').value; const when = whenStr ? new Date(whenStr) : null;
    if (when && when.getTime() < Date.now() - 15 * 60000) return toast('Choisis une date à venir', '📅');
    const court = courtId && courtMap.get(courtId);
    const loc = court ? court.name : q('#cm-loc').value.trim();
    if (!loc) return toast('Indique le lieu du match', '📍');
    if (isOffensive(title + ' ' + q('#cm-notes').value)) return toast('Le texte contient un mot interdit', '🤖', 'err');
    const dur = +q('#cm-dur').value || 90;
    const max = Math.max(2, Math.min(30, +q('#cm-max').value || MAX_BY_FORMAT[format]));
    btnBusy(e.currentTarget, true, 'Publication…');
    try {
      const ref = await db.collection('matches').add({
        type: format + ' · ' + (q('#cm-level').value || 'Tous niveaux'), format, title, level: q('#cm-level').value || '',
        dateStr: whenStr || '', when: when || null, loc, courtId: courtId || '', duration: dur, notes: q('#cm-notes').value.trim(),
        playerIds: [S.uid], playerNames: [S.name], max,
        creatorId: S.uid, createdBy: S.uid, createdByName: S.name, createdAt: TS(),
        expireAt: when ? new Date(when.getTime() + dur * 60000) : new Date(Date.now() + 24 * 3600e3)
      });
      notifyFollowers('match', { matchId: ref.id, matchTitle: title, preview: `« ${title} » à ${loc}` });
      sh.close(); fx.confetti(); toast('Match publié !', '📣'); addXP(20, 'Match créé');
      go('matches');
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Publication impossible', err); }
  });
}
window.openCreateMatch = openCreateMatch;

/* ───────── Saisie des stats après un match ───────── */
A.openStats = () => {
  if (!requireAccount('enregistrer tes stats')) return;
  const f = [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes'], ['stl', 'Interceptions'], ['blk', 'Contres']];
  const sh = sheet({
    title: 'Ma dernière game',
    body: `<p style="color:var(--muted);margin-bottom:14px">Tes moyennes sont recalculées à chaque match enregistré.</p>
      <div class="field-row" style="grid-template-columns:repeat(3,1fr)">${f.map(([k, l]) => `<label class="field"><span>${l}</span><input type="number" inputmode="numeric" min="0" max="150" id="st-${k}" placeholder="0"></label>`).join('')}</div>
      <div class="step-label">Résultat</div>
      <div class="choice-grid c2" id="st-res"><button class="choice on" data-r="win"><span>🏆</span>Victoire</button><button class="choice" data-r="loss"><span>💪</span>Défaite</button></div>`,
    foot: `<button class="btn btn-ball" id="st-save">Enregistrer</button>`
  });
  let res = 'win';
  $('#st-res', sh.el).addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; res = b.dataset.r; $$('[data-r]', sh.el).forEach(x => x.classList.toggle('on', x === b)); });
  $('#st-save', sh.el).addEventListener('click', async e => {
    const v = k => Math.max(0, Math.min(150, +$('#st-' + k, sh.el).value || 0));
    const vals = {}; f.forEach(([k]) => vals[k] = v(k));
    const s = S.stats; const g = s.statGames || 0;
    const upd = { statGames: g + 1, wins: (s.wins || 0) + (res === 'win' ? 1 : 0), games: Math.max((s.games || 0), g + 1) };
    f.forEach(([k]) => upd[k] = Math.round((((s[k] || 0) * g) + vals[k]) / (g + 1) * 10) / 10);
    btnBusy(e.currentTarget, true);
    try {
      await db.collection('userStats').doc(S.uid).set(upd, { merge: true });
      Object.assign(S.stats, upd);
      sh.close(); toast('Stats enregistrées', '📊');
      addXP(res === 'win' ? 15 : 5, res === 'win' ? 'Victoire' : 'Match joué');
      if (vals.pts >= 10) earnBadge('shooter'); if (vals.blk >= 3) earnBadge('defender'); if (vals.ast >= 5) earnBadge('playmaker');
      checkBadges();
      if (S.view === 'profile') renderMyProfile();
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Enregistrement impossible', err); }
  });
};

VIEW_HOOKS.matches = () => renderMatches();
