/* ════════════════════════════════════════════════════════
   CourtUp — Groupes : « normal » (tout le monde publie) ou « entraîneur » (le coach publie
   sondages, vidéos, convocations, annonces ; les joueurs répondent et discutent).
   Chargé à la demande (need('groups')). Règles : firestore.rules (groups, groupInvites).
   ════════════════════════════════════════════════════════ */
const GROUP_MAX = 60;
const GROUP_COLORS = ['#FF6A00', '#7A5CFF', '#14B8C4', '#2FD18B', '#FF4D8D', '#FFD23F'];
let myGroups = [], groupsUnsub = null, openRoom = null;
const rid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const isCoach = g => g && (g.ownerId === S.uid || (g.coachIds || []).includes(S.uid));
const kindLabel = g => g.kind === 'coach' ? 'Entraîneur' : 'Groupe';
/* Fonctions pures (testées dans tests/groups.test.mjs) */
function shuffled(list, rnd = Math.random) { // Fisher-Yates : tirage au sort sans biais
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function rsvpIds(p, g, k) { // membres ACTUELS ayant répondu k ('y', 'm', 'n'), ou sans réponse si k est null
  const v = p.votes || {};
  return (g.memberIds || []).filter(u => k === null ? !v[u] : (v[u] || [])[0] === k);
}
function eventIcs(p, g, now = new Date()) { // convocation → fichier agenda .ics (2 h par défaut)
  const w = !p.when ? null : p.when.toDate ? p.when.toDate() : new Date(p.when);
  if (!w || isNaN(w)) return '';
  const utc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CourtUp//Groupes//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${p.id}-${g.id}@courtup`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(w)}`, `DTEND:${utc(new Date(+w + 2 * 3600e3))}`,
    `SUMMARY:${esc(p.text)}`, ...(p.loc ? [`LOCATION:${esc(p.loc)}`] : []), `DESCRIPTION:${esc(`Convocation du groupe « ${g.name} » sur CourtUp`)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${esc(p.text)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.join('\r\n') + '\r\n';
}
function downloadIcs(p, g) {
  const ics = eventIcs(p, g); if (!ics) return toast('Date manquante', 'ℹ️');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'courtup-' + (p.text || 'convocation').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '.ics';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Ouvre le fichier pour l\'ajouter à ton agenda', '📅');
}
const groupLink = g =>`${location.origin}${location.pathname}?g=${encodeURIComponent(g.id)}&c=${encodeURIComponent(g.inviteCode)}`;

function listenGroups() {
  if (groupsUnsub || S.isGuest) return;
  groupsUnsub = db.collection('groups').where('memberIds', 'array-contains', S.uid).onSnapshot(snap => {
    myGroups = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    renderGroups();
  }, e => { console.warn('Groupes', e); const r = $('#groups-root'); if (r) r.innerHTML = `<div class="empty"><b>Groupes indisponibles</b>${esc(e.message || '')}</div>`; });
  S.unsubs.push(() => { groupsUnsub && groupsUnsub(); groupsUnsub = null; myGroups = []; });
}

function renderGroups() {
  const root = $('#groups-root'); if (!root) return;
  if (S.isGuest) { root.innerHTML = `<div class="empty"><div class="empty-ico">👥</div><b>Crée un compte pour utiliser les groupes</b>Équipes, clubs, potes du lundi : sondages, vidéos et convocations au même endroit.<div style="margin-top:14px"><button class="btn btn-ball" data-act="logout">Créer un compte</button></div></div>`; return; }
  root.innerHTML = `<div class="grp-top"><button class="btn btn-ball" data-act="groupNew"><i class="fa-solid fa-plus"></i> Créer un groupe</button><button class="btn btn-ghost" data-act="groupJoinCode"><i class="fa-solid fa-link"></i> Rejoindre</button></div>`
    + (myGroups.length ? myGroups.map(g => `<button class="grp-card" data-act="groupOpen" data-id="${esc(g.id)}" style="--gc:${esc(g.color || '#FF6A00')}">
        <span class="grp-ico">${esc((g.name || '?').trim().charAt(0).toUpperCase())}</span>
        <span class="grp-main"><b>${esc(g.name)}</b><small>${esc(plural((g.memberIds || []).length, 'membre'))}${g.desc ? ' · ' + esc(g.desc) : ''}</small></span>
        <span class="grp-tag ${g.kind === 'coach' ? 'coach' : ''}">${g.kind === 'coach' ? '<i class="fa-solid fa-whistle"></i> ' : ''}${kindLabel(g)}</span></button>`).join('')
      : `<div class="empty"><div class="empty-ico">👥</div><b>Aucun groupe pour l'instant</b>Crée ton groupe (potes, équipe, club) ou rejoins celui d'un coach avec son lien.</div>`);
}

/* ───────── Créer ───────── */
function groupNew() {
  if (S.isGuest) return toast('Crée un compte pour créer un groupe', 'ℹ️');
  const st = { kind: 'normal', color: GROUP_COLORS[0] };
  const sh = sheet({ title: 'Nouveau groupe', body: `
    <div class="grp-kinds" role="radiogroup" aria-label="Type de groupe">
      <button class="grp-kind on" role="radio" aria-checked="true" data-kind="normal"><i class="fa-solid fa-user-group"></i><b>Groupe</b><small>Entre potes ou en équipe : tout le monde peut publier, voter, partager des vidéos.</small></button>
      <button class="grp-kind" role="radio" aria-checked="false" data-kind="coach"><i class="fa-solid fa-clipboard-list"></i><b>Entraîneur</b><small>Tu publies convocations, sondages, vidéos et annonces ; les joueurs répondent et discutent.</small></button></div>
    <label class="field"><span>Nom du groupe</span><input id="gn-name" maxlength="40" placeholder="U15 Montpellier, Potes du lundi…" autocomplete="off"></label>
    <label class="field"><span>Description (facultatif)</span><input id="gn-desc" maxlength="120" placeholder="Entraînements mardi et jeudi 19h"></label>
    <div class="onb-label">Couleur</div><div class="grp-colors">${GROUP_COLORS.map((c, i) => `<button class="grp-col ${i ? '' : 'on'}" data-col="${c}" style="background:${c}" aria-label="Couleur ${i + 1}"></button>`).join('')}</div>`,
    foot: `<button class="btn btn-ball btn-block" id="gn-go">Créer le groupe</button>` });
  sh.el.addEventListener('click', e => {
    const k = e.target.closest('[data-kind]'); if (k) { st.kind = k.dataset.kind; $$('.grp-kind', sh.el).forEach(x => { x.classList.toggle('on', x === k); x.setAttribute('aria-checked', x === k); }); }
    const c = e.target.closest('[data-col]'); if (c) { st.color = c.dataset.col; $$('.grp-col', sh.el).forEach(x => x.classList.toggle('on', x === c)); }
  });
  $('#gn-go', sh.el).onclick = async ev => {
    const name = $('#gn-name', sh.el).value.trim(); if (name.length < 2) return toast('Donne un nom au groupe', '✏️');
    const btn = ev.currentTarget; btnBusy(btn, true, 'Création…');
    const id = 'g' + rid(14), code = rid(24), me = S.uid;
    try {
      const b = db.batch();
      b.set(db.collection('groups').doc(id), { id, name, desc: $('#gn-desc', sh.el).value.trim(), kind: st.kind, color: st.color, ownerId: me, coachIds: [me], memberIds: [me], names: { [me]: S.name }, inviteCode: code, joined: {}, createdAt: TS() });
      b.set(db.collection('groupInvites').doc(code), { gid: id, by: me, name, kind: st.kind, createdAt: TS() });
      await b.commit();
      sh.close(); toast('Groupe créé', '👥'); setTimeout(() => openGroup(id), 350);
    } catch (e) { btnBusy(btn, false); toastErr('Création impossible', e); }
  };
}

/* ───────── Rejoindre ───────── */
function groupJoinCode() {
  const sh = sheet({ title: 'Rejoindre un groupe', body: `<p class="muted-sm" style="margin-bottom:12px">Colle le lien d'invitation que ton coach ou ton ami t'a envoyé.</p><label class="field"><span>Lien d'invitation</span><input id="gj-link" placeholder="https://…?g=…&c=…" autocomplete="off"></label>`, foot: `<button class="btn btn-ball btn-block" id="gj-go">Continuer</button>` });
  $('#gj-go', sh.el).onclick = () => {
    try { const u = new URL($('#gj-link', sh.el).value.trim()); const g = u.searchParams.get('g'), c = u.searchParams.get('c'); if (!g || !c) throw 0; sh.close(); setTimeout(() => openGroupInvite(g, c), 300); }
    catch (e) { toast("Ce lien n'est pas valide", '⚠️'); }
  };
}
async function openGroupInvite(gid, code) {
  if (S.isGuest) return toast('Crée un compte pour rejoindre un groupe', 'ℹ️');
  if (myGroups.some(g => g.id === gid)) return openGroup(gid);
  let inv = null;
  try { const d = await db.collection('groupInvites').doc(code).get(); if (d.exists && d.data().gid === gid) inv = d.data(); } catch (e) { /* refusé : lien invalide */ }
  if (!inv) return toast("Invitation introuvable ou expirée", '⚠️');
  const sh = sheet({ title: 'Invitation', body: `<div class="empty" style="padding:18px 6px"><div class="empty-ico">${inv.kind === 'coach' ? '📋' : '👥'}</div><b>${esc(inv.name)}</b>${inv.kind === 'coach' ? 'Groupe entraîneur : convocations, sondages et vidéos de ton coach.' : 'Groupe : discussions, sondages et vidéos entre membres.'}</div>`, foot: `<button class="btn btn-ball btn-block" id="gj-ok">Rejoindre le groupe</button>` });
  $('#gj-ok', sh.el).onclick = async ev => {
    const btn = ev.currentTarget; btnBusy(btn, true, 'Entrée…');
    try {
      await db.collection('groups').doc(gid).update({ memberIds: FV.arrayUnion(S.uid), ['names.' + S.uid]: S.name, ['joined.' + S.uid]: code });
      sh.close(); toast('Bienvenue dans le groupe', '🎉'); setTimeout(() => openGroup(gid), 400);
    } catch (e) { btnBusy(btn, false); toastErr(/full|60/.test(e.message) ? 'Groupe complet' : "Impossible de rejoindre (lien invalide ?)", e); }
  };
}

/* ───────── Salle du groupe ───────── */
function openGroup(id) {
  const g0 = myGroups.find(x => x.id === id); if (!g0) return toast('Groupe introuvable', 'ℹ️');
  if (openRoom) openRoom.close();
  let g = g0, posts = [], unsub = null;
  const coach = () => isCoach(g);
  const canMake = type => g.kind !== 'coach' || coach() || type === 'msg';
  const head = () => `<div class="grp-head" style="--gc:${esc(g.color || '#FF6A00')}"><span class="grp-ico">${esc((g.name || '?').charAt(0).toUpperCase())}</span><div><b>${esc(g.name)}</b><small>${kindLabel(g)} · ${esc(plural((g.memberIds || []).length, 'membre'))}${g.desc ? ' · ' + esc(g.desc) : ''}</small></div>
    <button class="icon-btn" data-g="members" aria-label="Membres"><i class="fa-solid fa-users"></i></button><button class="icon-btn" data-g="invite" aria-label="Inviter"><i class="fa-solid fa-user-plus"></i></button></div>`;
  const sh = sheet({ title: '', full: true, cls: 'grp-room', body: '<div id="gr-head"></div><div id="gr-list" class="grp-list"></div>',
    foot: `<div class="grp-composer"><button class="icon-btn grp-plus" data-g="plus" aria-label="Ajouter : sondage, vidéo, convocation"><i class="fa-solid fa-plus"></i></button><input id="gr-text" maxlength="2000" placeholder="${g.kind === 'coach' && !isCoach(g) ? 'Écrire au groupe…' : 'Écrire un message…'}" autocomplete="off" enterkeyhint="send"><button class="icon-btn grp-send" data-g="send" aria-label="Envoyer"><i class="fa-solid fa-paper-plane"></i></button></div>`,
    onClose: () => { unsub && unsub(); openRoom = null; } });
  openRoom = sh;
  const header = () => { $('#gr-head', sh.el).innerHTML = head() + `<div class="grp-close"><button class="link-btn" data-close>Fermer</button></div>`; };
  header();
  const gUnsub = db.collection('groups').doc(id).onSnapshot(d => { if (!d.exists) { sh.close(); return; } g = { id, ...d.data() }; const i = myGroups.findIndex(x => x.id === id); if (i >= 0) myGroups[i] = g; header(); draw(); }, () => {});
  unsub = (u => () => { u(); gUnsub(); })(db.collection('groups').doc(id).collection('posts').orderBy('createdAt', 'desc').limit(80).onSnapshot(s => { posts = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); draw(); }, e => console.warn('Posts', e)));

  const when = p => { const w = toDate(p.when); return w ? dayLabel(w).replace(/^./, c => c.toUpperCase()) + ' à ' + clock(w) : ''; };
  const nameOf = uid => (g.names || {})[uid] || 'Joueur';
  function postHTML(p) {
    const mine = p.from === S.uid, canDel = mine || coach();
    const by = `<div class="gp-by">${avatar(p.fromName, (S.playersById[p.from] || {}).avatarUrl, p.from)}<span class="gp-who"><b>${esc(p.fromName || 'Joueur')}</b>${(g.coachIds || []).includes(p.from) && g.kind === 'coach' ? ' <em class="gp-coach">Coach</em>' : ''}<small>${esc(agoLabel(p.createdAt))}</small></span>${canDel || coach() ? `<button class="icon-btn gp-more" data-g="more" data-id="${esc(p.id)}" aria-label="Options"><i class="fa-solid fa-ellipsis"></i></button>` : ''}</div>`;
    const votes = p.votes || {}, nVotes = Object.keys(votes).length;
    let body = '';
    if (p.type === 'msg') body = `<p class="gp-text">${linkify(p.text || '')}</p>`;
    if (p.type === 'note') body = `<p class="gp-text">${linkify(p.text || '')}</p>`;
    if (p.type === 'video') body = (p.text ? `<p class="gp-text">${linkify(p.text)}</p>` : '') + (safeUrl(p.videoUrl) ? `<video class="gp-video" src="${esc(safeUrl(p.videoUrl))}#t=0.1" controls playsinline preload="metadata"></video>` : '');
    if (p.type === 'poll') {
      const opts = p.options || [], mine2 = votes[S.uid] || [];
      body = `<p class="gp-q">${esc(p.text)}</p>${opts.map((o, i) => { const n = Object.values(votes).filter(v => (v || []).includes(i)).length, pc = nVotes ? Math.round(n / nVotes * 100) : 0;
        return `<button class="gp-opt ${mine2.includes(i) ? 'on' : ''}" data-g="vote" data-id="${esc(p.id)}" data-i="${i}" ${p.closed ? 'disabled' : ''}><i style="width:${pc}%"></i><span>${esc(o)}</span><em>${n}</em></button>`; }).join('')}
        <small class="gp-meta">${esc(plural(nVotes, 'vote'))}${p.multi ? ' · plusieurs choix' : ''}${p.closed ? ' · terminé' : ''}</small>`;
    }
    if (p.type === 'event') {
      const y = rsvpIds(p, g, 'y'), n = rsvpIds(p, g, 'n').length, m = rsvpIds(p, g, 'm').length;
      const pending = rsvpIds(p, g, null), my = (votes[S.uid] || [])[0];
      body = `<div class="gp-event"><b>${esc(p.text)}</b><span><i class="fa-regular fa-clock"></i> ${esc(when(p))}</span>${p.loc ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(p.loc)}</span>` : ''}</div>
        <div class="gp-rsvp">${[['y', 'Présent'], ['m', 'Peut-être'], ['n', 'Absent']].map(([k, l]) => `<button class="chip ${my === k ? 'active' : ''}" data-g="rsvp" data-id="${esc(p.id)}" data-k="${k}" ${p.closed ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        <small class="gp-meta">${y.length} présent${y.length > 1 ? 's' : ''} · ${m} peut-être · ${n} absent${n > 1 ? 's' : ''} · ${pending.length} sans réponse</small>
        <div class="gp-coachbar"><button class="btn btn-ghost btn-xs" data-g="ics" data-id="${esc(p.id)}"><i class="fa-regular fa-calendar-plus"></i> Ajouter à mon agenda</button></div>
        ${coach() ? `<div class="gp-coachbar"><button class="btn btn-ghost btn-xs" data-g="who" data-id="${esc(p.id)}"><i class="fa-solid fa-list-check"></i> Qui vient ?</button>${y.length >= 4 ? `<button class="btn btn-ghost btn-xs" data-g="teams" data-id="${esc(p.id)}"><i class="fa-solid fa-shuffle"></i> Faire les équipes</button>` : ''}</div>` : ''}`;
    }
    return `<article class="gp gp-${p.type} ${p.pinned ? 'pinned' : ''} ${mine ? 'mine' : ''}">${p.pinned ? '<span class="gp-pinned"><i class="fa-solid fa-thumbtack"></i> Épinglé</span>' : ''}${by}${body}</article>`;
  }
  function draw() {
    const l = $('#gr-list', sh.el); if (!l) return;
    const sorted = [...posts].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    l.innerHTML = sorted.length ? sorted.map(postHTML).join('') : `<div class="empty"><div class="empty-ico">${g.kind === 'coach' ? '📋' : '💬'}</div><b>Rien pour l'instant</b>${g.kind === 'coach' && coach() ? 'Publie une convocation, un sondage ou une vidéo avec le bouton +.' : 'Écris le premier message.'}</div>`;
  }
  const mk = async (type, extra) => {
    const text = (extra.text != null ? extra.text : '').trim();
    await db.collection('groups').doc(id).collection('posts').doc('p' + rid(16)).set({ type, from: S.uid, fromName: S.name, text, votes: {}, createdAt: TS(), ...extra.data });
  };
  const send = async () => { const i = $('#gr-text', sh.el), t = i.value.trim(); if (!t) return; i.value = ''; try { await mk('msg', { text: t }); } catch (e) { i.value = t; toastErr('Message non envoyé', e); } };
  $('#gr-text', sh.el).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });

  sh.el.addEventListener('click', async e => {
    const b = e.target.closest('[data-g]'); if (!b) return; const k = b.dataset.g, post = posts.find(p => p.id === b.dataset.id);
    try {
      if (k === 'send') return send();
      if (k === 'invite') return inviteSheet(g);
      if (k === 'members') return membersSheet(g);
      if (k === 'plus') return plusSheet();
      if (k === 'vote' && post) { const i = +b.dataset.i, cur = (post.votes || {})[S.uid] || []; const next = post.multi ? (cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]) : (cur.includes(i) ? [] : [i]); haptic(8); return db.collection('groups').doc(id).collection('posts').doc(post.id).update({ ['votes.' + S.uid]: next }); }
      if (k === 'rsvp' && post) { haptic(8); return db.collection('groups').doc(id).collection('posts').doc(post.id).update({ ['votes.' + S.uid]: [b.dataset.k] }); }
      if (k === 'ics' && post) return downloadIcs(post, g);
      if (k === 'who' && post) return whoSheet(post);
      if (k === 'teams' && post) return teamsSheet(post);
      if (k === 'more' && post) return moreSheet(post);
    } catch (er) { toastErr('Action impossible', er); }
  });

  /* + : sondage, vidéo, convocation, annonce */
  function plusSheet() {
    const items = [['poll', 'fa-square-poll-vertical', 'Sondage', 'Une question, 2 à 6 choix'], ['event', 'fa-calendar-check', 'Entraînement / match', 'Convocation avec réponses Présent / Absent'], ['video', 'fa-video', 'Vidéo', 'Analyse, consignes, résumé de match'], ['note', 'fa-thumbtack', 'Annonce', 'Message important, épinglé en haut']];
    const ok = items.filter(([t]) => canMake(t));
    const m = sheet({ title: 'Publier', body: ok.length ? `<div class="menu-list">${ok.map(([t, i, l, d]) => `<button class="menu-item" data-n="${t}"><span class="mi" style="background:var(--court)"><i class="fa-solid ${i}"></i></span><span>${l}<small>${d}</small></span></button>`).join('')}</div>` : '<div class="empty"><b>Réservé au coach</b>Dans ce groupe, seul le coach publie sondages, vidéos et convocations. Tu peux écrire des messages.</div>' });
    m.body.addEventListener('click', ev => { const x = ev.target.closest('[data-n]'); if (!x) return; m.close(); setTimeout(() => ({ poll: pollSheet, event: eventSheet, video: videoSheet, note: noteSheet })[x.dataset.n](), 250); });
  }
  function pollSheet() {
    const s = sheet({ title: 'Nouveau sondage', body: `<label class="field"><span>Question</span><input id="pl-q" maxlength="140" placeholder="Quel créneau samedi ?"></label>
      <div id="pl-opts">${[1, 2].map(i => `<label class="field"><span>Choix ${i}</span><input class="pl-o" maxlength="60"></label>`).join('')}</div>
      <button class="btn btn-ghost btn-sm" id="pl-add" type="button"><i class="fa-solid fa-plus"></i> Ajouter un choix</button>
      <label class="grp-check"><input type="checkbox" id="pl-multi"> Plusieurs réponses possibles</label>`, foot: '<button class="btn btn-ball btn-block" id="pl-go">Publier le sondage</button>' });
    $('#pl-add', s.el).onclick = () => { const n = $$('.pl-o', s.el).length; if (n >= 6) return toast('6 choix maximum', 'ℹ️'); $('#pl-opts', s.el).insertAdjacentHTML('beforeend', `<label class="field"><span>Choix ${n + 1}</span><input class="pl-o" maxlength="60"></label>`); };
    $('#pl-go', s.el).onclick = async ev => {
      const q = $('#pl-q', s.el).value.trim(), options = $$('.pl-o', s.el).map(i => i.value.trim()).filter(Boolean);
      if (!q) return toast('Écris la question', '✏️'); if (options.length < 2) return toast('Au moins 2 choix', '✏️');
      btnBusy(ev.currentTarget, true, 'Publication…'); try { await mk('poll', { text: q, data: { options, multi: $('#pl-multi', s.el).checked } }); s.close(); } catch (e) { btnBusy(ev.currentTarget, false); toastErr('Non publié', e); }
    };
  }
  function eventSheet() {
    const d = new Date(Date.now() + 2 * 864e5); d.setMinutes(0, 0, 0); const local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    const s = sheet({ title: 'Convocation', body: `<label class="field"><span>Titre</span><input id="ev-t" maxlength="80" placeholder="Entraînement, Match contre…"></label><label class="field"><span>Date et heure</span><input id="ev-w" type="datetime-local" value="${local}"></label><label class="field"><span>Lieu</span><input id="ev-l" maxlength="80" placeholder="Gymnase, terrain…"></label>`, foot: '<button class="btn btn-ball btn-block" id="ev-go">Envoyer la convocation</button>' });
    $('#ev-go', s.el).onclick = async ev => {
      const t = $('#ev-t', s.el).value.trim(), w = $('#ev-w', s.el).value; if (!t || !w) return toast('Titre et date obligatoires', '✏️');
      btnBusy(ev.currentTarget, true, 'Envoi…'); try { await mk('event', { text: t, data: { when: new Date(w), loc: $('#ev-l', s.el).value.trim() } }); s.close(); } catch (e) { btnBusy(ev.currentTarget, false); toastErr('Non envoyée', e); }
    };
  }
  function noteSheet() {
    const s = sheet({ title: 'Annonce', body: `<label class="field"><span>Message important</span><textarea id="nt-t" class="input" maxlength="600" placeholder="Rendez-vous 18h45, maillot blanc…"></textarea></label>`, foot: '<button class="btn btn-ball btn-block" id="nt-go">Publier et épingler</button>' });
    $('#nt-go', s.el).onclick = async ev => { const t = $('#nt-t', s.el).value.trim(); if (!t) return; btnBusy(ev.currentTarget, true, 'Publication…'); try { await mk('note', { text: t, data: { pinned: true } }); s.close(); } catch (e) { btnBusy(ev.currentTarget, false); toastErr('Non publiée', e); } };
  }
  function videoSheet() {
    const s = sheet({ title: 'Partager une vidéo', body: `<label class="field"><span>Vidéo (max 100 Mo)</span><input id="vd-f" type="file" accept="video/*"></label><label class="field"><span>Légende (facultatif)</span><input id="vd-t" maxlength="200" placeholder="À revoir pour jeudi"></label><div class="prog hidden" id="vd-p"><i></i></div>`, foot: '<button class="btn btn-ball btn-block" id="vd-go">Envoyer la vidéo</button>' });
    $('#vd-go', s.el).onclick = async ev => {
      const f = $('#vd-f', s.el).files[0]; if (!f) return toast('Choisis une vidéo', '🎥'); if (f.size > 100 * 1048576) return toast('Vidéo trop lourde (100 Mo max)', '⚠️');
      const btn = ev.currentTarget; btnBusy(btn, true, 'Envoi…'); $('#vd-p', s.el).classList.remove('hidden');
      try { const up = await uploadMedia(f, 'chat', r => { $('#vd-p i', s.el).style.width = Math.round(r * 100) + '%'; }); await mk('video', { text: $('#vd-t', s.el).value, data: { videoUrl: up.url } }); s.close(); toast('Vidéo partagée', '🎥'); }
      catch (e) { btnBusy(btn, false); toastErr("Vidéo non envoyée", e); }
    };
  }
  /* coach : qui vient, équipes tirées au sort, options d'un post */
  function whoSheet(p) {
    const by = k => rsvpIds(p, g, k).map(nameOf), no = by(null);
    const sec = (t, a) => `<div class="onb-label">${t} (${a.length})</div><p class="gp-names">${a.length ? a.map(esc).join(', ') : '—'}</p>`;
    sheet({ title: p.text, body: sec('Présents', by('y')) + sec('Peut-être', by('m')) + sec('Absents', by('n')) + sec('Sans réponse', no) });
  }
  function teamsSheet(p) {
    const y = rsvpIds(p, g, 'y').map(nameOf);
    let n = 2; const s = sheet({ title: 'Faire les équipes', body: `<p class="muted-sm">${y.length} présents. Tirage au sort équilibré en nombre.</p><div class="seg" id="tm-n">${[2, 3, 4].map(k => `<button class="seg-btn ${k === 2 ? 'active' : ''}" data-n="${k}">${k} équipes</button>`).join('')}</div><div id="tm-out"></div>`, foot: '<button class="btn btn-ball btn-block" id="tm-post">Publier dans le groupe</button>' });
    let res = [];
    const roll = () => { const a = shuffled(y); res = Array.from({ length: n }, () => []); a.forEach((x, i) => res[i % n].push(x)); $('#tm-out', s.el).innerHTML = res.map((t, i) => `<div class="onb-label">Équipe ${i + 1}</div><p class="gp-names">${t.map(esc).join(', ')}</p>`).join('') + '<button class="btn btn-ghost btn-sm" id="tm-re" type="button"><i class="fa-solid fa-shuffle"></i> Retirer au sort</button>'; $('#tm-re', s.el).onclick = roll; };
    roll();
    $('#tm-n', s.el).onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; n = +b.dataset.n; $$('#tm-n .seg-btn', s.el).forEach(x => x.classList.toggle('active', x === b)); roll(); };
    $('#tm-post', s.el).onclick = async ev => { btnBusy(ev.currentTarget, true, 'Publication…'); try { await mk('note', { text: `Équipes — ${p.text}\n` + res.map((t, i) => `Équipe ${i + 1} : ${t.join(', ')}`).join('\n'), data: {} }); s.close(); toast('Équipes publiées', '✅'); } catch (e) { btnBusy(ev.currentTarget, false); toastErr('Non publié', e); } };
  }
  function moreSheet(p) {
    const items = [];
    if (coach() || p.from === S.uid) { if (['poll', 'event'].includes(p.type)) items.push([p.closed ? 'open' : 'close', p.closed ? 'fa-lock-open' : 'fa-lock', p.closed ? 'Rouvrir les réponses' : 'Clôturer les réponses']); items.push([p.pinned ? 'unpin' : 'pin', 'fa-thumbtack', p.pinned ? 'Désépingler' : 'Épingler en haut']); }
    items.push(['del', 'fa-trash', 'Supprimer']);
    const m = sheet({ title: 'Options', body: `<div class="menu-list">${items.map(([k, i, l]) => `<button class="menu-item" data-m="${k}"><span class="mi" style="background:${k === 'del' ? 'var(--red)' : 'var(--court)'}"><i class="fa-solid ${i}"></i></span>${l}</button>`).join('')}</div>` });
    m.body.addEventListener('click', async ev => {
      const x = ev.target.closest('[data-m]'); if (!x) return; m.close(); const ref = db.collection('groups').doc(id).collection('posts').doc(p.id);
      try {
        if (x.dataset.m === 'del') { if (await confirmBox('Supprimer ?', 'Ce message sera supprimé pour tout le monde.', 'Supprimer')) await ref.delete(); }
        else await ref.update(({ close: { closed: true }, open: { closed: false }, pin: { pinned: true }, unpin: { pinned: false } })[x.dataset.m]);
      } catch (er) { toastErr('Action impossible', er); }
    });
  }
}

/* ───────── Inviter / membres ───────── */
function inviteSheet(g) {
  const url = groupLink(g);
  const sh = sheet({ title: 'Inviter dans le groupe', body: `<p class="muted-sm" style="margin-bottom:12px">Toute personne avec ce lien peut rejoindre « ${esc(g.name)} » (60 membres max).</p><div class="grp-link">${esc(url)}</div>
    <div class="hc-actions" style="margin-top:12px"><button class="btn btn-ball" data-i="share"><i class="fa-solid fa-share-nodes"></i> Partager</button><button class="btn btn-ghost" data-i="copy"><i class="fa-regular fa-copy"></i> Copier</button><button class="btn btn-ghost" data-i="qr"><i class="fa-solid fa-qrcode"></i> QR code</button></div>` });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-i]'); if (!b) return; const k = b.dataset.i, text = `Rejoins « ${g.name} » sur CourtUp 🏀`;
    if (k === 'copy') { try { await navigator.clipboard.writeText(url); toast('Lien copié', '📋'); } catch (er) { toast('Copie impossible', '⚠️'); } }
    if (k === 'share') { try { navigator.share ? await navigator.share({ title: g.name, text, url }) : (await navigator.clipboard.writeText(text + ' ' + url), toast('Lien copié', '📋')); } catch (er) { /* annulé */ } }
    if (k === 'qr') need('qr').then(() => openQR({ title: g.name, sub: 'Scanne pour rejoindre le groupe', url, file: 'courtup-groupe' })).catch(er => toastErr('QR indisponible', er));
  });
}
function membersSheet(g) {
  const owner = g.ownerId === S.uid, rows = () => (g.memberIds || []).map(u => {
    const co = u === g.ownerId || (g.coachIds || []).includes(u);
    return `<div class="row"><div class="row-main"><b>${esc((g.names || {})[u] || 'Joueur')}${u === S.uid ? ' (moi)' : ''}</b><small>${u === g.ownerId ? 'Créateur' : co ? 'Coach' : 'Membre'}</small></div>
      ${owner && u !== S.uid ? `<button class="btn btn-ghost btn-xs" data-m="coach" data-u="${esc(u)}">${co ? 'Retirer coach' : 'Nommer coach'}</button><button class="btn btn-ghost btn-xs" data-m="kick" data-u="${esc(u)}">Retirer</button>` : ''}</div>`; }).join('');
  const sh = sheet({ title: plural((g.memberIds || []).length, 'membre'), full: true, body: `<div style="margin:0 -18px">${rows()}</div>${owner ? '' : `<div style="margin-top:16px"><button class="btn btn-ghost btn-block" data-m="leave">Quitter le groupe</button></div>`}${owner ? `<div style="margin-top:16px"><button class="btn btn-ghost btn-block" data-m="delete">Supprimer le groupe</button></div>` : ''}` });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return; const ref = db.collection('groups').doc(g.id), u = b.dataset.u;
    try {
      if (b.dataset.m === 'coach') { await ref.update({ coachIds: (g.coachIds || []).includes(u) ? (g.coachIds || []).filter(x => x !== u) : [...(g.coachIds || []), u] }); sh.close(); }
      if (b.dataset.m === 'kick' && await confirmBox('Retirer ce membre ?', `${(g.names || {})[u] || 'Ce joueur'} ne verra plus le groupe.`, 'Retirer')) { await ref.update({ memberIds: (g.memberIds || []).filter(x => x !== u), ['names.' + u]: FV.delete(), ['joined.' + u]: FV.delete(), coachIds: (g.coachIds || []).filter(x => x !== u) }); sh.close(); }
      if (b.dataset.m === 'leave' && await confirmBox('Quitter le groupe ?', 'Tu pourras le rejoindre avec le lien d\'invitation.', 'Quitter')) { await ref.update({ memberIds: FV.arrayRemove(S.uid), ['names.' + S.uid]: FV.delete() }); sh.close(); openRoom && openRoom.close(); }
      if (b.dataset.m === 'delete' && await confirmBox('Supprimer le groupe ?', 'Tous les messages, sondages et vidéos disparaissent pour tout le monde.', 'Supprimer')) { await ref.delete(); sh.close(); openRoom && openRoom.close(); toast('Groupe supprimé', '🗑️'); }
    } catch (er) { toastErr('Action impossible', er); }
  });
}

A.groupNew = groupNew; A.groupJoinCode = groupJoinCode; A.groupOpen = el => openGroup(el.dataset.id);
window.renderGroups = renderGroups; window.listenGroups = listenGroups; window.openGroupInvite = openGroupInvite;
