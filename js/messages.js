/* ════════════════════════════════════════════════════════
   CourtUp — messagerie
   Discussions privées (conversations/{a_b}/messages),
   chats de groupe (courtChats/{id}/messages), assistant.
   ════════════════════════════════════════════════════════ */
let msgTab = 'convs', playerFilter = 'all';
const BOT_ID = 'courtup_bot_v1';

/* ───────── Joueurs (temps réel) ───────── */
function listenPlayers() {
  // rendu groupé : la présence des joueurs change souvent
  const redraw = debounce(() => {
    if (S.view === 'messages') { if (msgTab === 'players') renderPlayers(); else renderConvs(); }
    if (map && S.view === 'map') renderMarkers();
    updateChatPresence();
  }, 400);
  const unsub = db.collection('players').orderBy('lastSeen', 'desc').limit(300).onSnapshot(snap => {
    snap.docChanges().forEach(ch => {
      const p = { id: ch.doc.id, ...ch.doc.data() };
      if (ch.type === 'removed') delete S.playersById[p.id]; else S.playersById[p.id] = p;
    });
    S.players = Object.values(S.playersById).filter(p => p.id !== S.uid && !p.banned && p.name);
    const me = S.playersById[S.uid];
    if (me) { S.me = me; S.following = new Set(me.following || []); }
    redraw();
  }, err => console.warn('players', err));
  S.unsubs.push(unsub);
}
const isOnline = p => !!(p && p.online && (!toDate(p.lastSeen) || Date.now() - toDate(p.lastSeen).getTime() < 15 * 60000));

function playerRow(p) {
  const f = S.following.has(p.id);
  const d = S.coords && p.lat && p.lng ? fmtDist(distM(S.coords.lat, S.coords.lng, p.lat, p.lng)) : '';
  const sub = [p.position ? p.position.split('(')[0].trim() : '', levelOf(p.xp || 0).name, p.city].filter(Boolean).join(', ');
  return `<div class="row" data-act="openProfile" data-id="${esc(p.id)}">
    <span class="av-wrap">${avatar(p.name, p.avatarUrl, p.id)}${isOnline(p) ? '<i class="online-dot"></i>' : ''}</span>
    <div class="row-main"><b>${esc(p.name)}</b><small>${esc(sub)}${d ? ' — ' + d : ''}</small></div>
    ${S.isGuest ? '' : `<button class="round-btn ${f ? 'on' : ''}" data-act="follow" data-id="${esc(p.id)}" data-name="${esc(p.name)}" aria-label="${f ? 'Ne plus suivre' : 'Suivre'}"><i class="fa-solid ${f ? 'fa-user-check' : 'fa-user-plus'}"></i></button>
    <button class="round-btn" data-act="dm" data-id="${esc(p.id)}" aria-label="Message"><i class="fa-regular fa-comment"></i></button>`}
  </div>`;
}
function renderPlayers() {
  const el = $('#player-list'); if (!el) return;
  const q = ($('#player-search').value || '').trim().toLowerCase();
  let list = S.players.filter(p => !isBlocked(p.id));
  if (playerFilter === 'online') list = list.filter(isOnline);
  if (playerFilter === 'following') list = list.filter(p => S.following.has(p.id));
  if (playerFilter === 'near') {
    if (!S.coords) { el.innerHTML = `<div class="empty"><div class="empty-ico">📍</div><b>Position inconnue</b>Active la localisation pour voir les joueurs proches.<br><button class="btn btn-ball btn-sm" data-act="locateMe">Activer</button></div>`; return; }
    list = list.filter(p => p.lat && p.lng).sort((a, b) => distM(S.coords.lat, S.coords.lng, a.lat, a.lng) - distM(S.coords.lat, S.coords.lng, b.lat, b.lng)).slice(0, 60);
  } else list.sort((a, b) => isOnline(b) - isOnline(a) || (toDate(b.lastSeen) || 0) - (toDate(a.lastSeen) || 0));
  if (q) list = list.filter(p => (p.name || '').toLowerCase().includes(q) || (p.city || '').toLowerCase().includes(q));
  el.innerHTML = list.length ? list.slice(0, 150).map(playerRow).join('')
    : `<div class="empty"><div class="empty-ico">👥</div><b>${playerFilter === 'following' ? 'Tu ne suis personne' : 'Aucun joueur trouvé'}</b>${playerFilter === 'following' ? 'Suis des joueurs pour les retrouver ici.' : ''}</div>`;
}
A.msgTab = el => {
  msgTab = el.dataset.tab; setSeg(el.closest('.seg'), el);
  $('#msg-convs').classList.toggle('hidden', msgTab !== 'convs');
  $('#msg-players').classList.toggle('hidden', msgTab !== 'players');
  if (msgTab === 'players') renderPlayers();
  if (S.view === 'messages') { lsSet('cu_comm', msgTab === 'players' ? 'players' : 'messages'); renderTopbar('messages'); }
};
A.playerFilter = el => { playerFilter = el.dataset.f; $$('#msg-players .chip').forEach(c => c.classList.toggle('active', c === el)); renderPlayers(); };
A.dm = el => { const p = S.playersById[el.dataset.id] || {}; openChat(el.dataset.id, p.name, p.avatarUrl); };
ON_INPUT['player-search'] = debounce(renderPlayers, 150);
ON_INPUT['conv-search'] = debounce(() => renderConvs(), 150);

/* ───────── Liste des discussions ───────── */
function listenConvs() {
  if (S.isGuest) { renderConvs(); return; }
  const unsub = db.collection('conversations').where('members', 'array-contains', S.uid).onSnapshot(snap => {
    S.convs = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
      .sort((a, b) => (toDate(b.lastAt) || 0) - (toDate(a.lastAt) || 0));
    renderConvs();
    const total = S.convs.reduce((n, c) => n + unreadOf(c), 0);
    setDot('msg-count', total);
    if (chat.mode === 'dm' && chat.cid) { const c = S.convs.find(x => x.id === chat.cid); if (c) { updateSeen(c); if (unreadOf(c) && !document.hidden) markRead(); } }
  }, err => { $('#conv-list').innerHTML = `<div class="empty"><b>Discussions indisponibles</b>${esc(err.message)}</div>`; });
  S.unsubs.push(unsub);
}
function unreadOf(c) {
  const u = c.unread || {};
  const n = typeof u[S.uid] === 'number' ? u[S.uid] : (typeof c['unread.' + S.uid] === 'number' ? c['unread.' + S.uid] : 0);
  return Math.max(0, n);
}
function renderConvs() {
  const el = $('#conv-list'); if (!el) return;
  const q = ($('#conv-search') && $('#conv-search').value || '').trim().toLowerCase();
  const bot = `<div class="row" data-act="openBot"><span class="av bot-av">🤖</span><div class="row-main"><b>Assistant CourtUp <span class="badge-ia">Aide</span></b><small>Une question sur l'appli ? Demande ici.</small></div></div>`;
  if (S.isGuest) { el.innerHTML = bot + `<div class="empty"><div class="empty-ico">💬</div><b>Messagerie réservée aux membres</b>Crée un compte pour discuter avec les joueurs.<br><button class="btn btn-ball btn-sm" data-act="logout">Créer un compte</button></div>`; return; }
  let list = S.convs.filter(c => !isBlocked((c.members || []).find(m => m !== S.uid))).map(c => {
    const pid = (c.members || []).find(m => m !== S.uid) || '';
    const p = S.playersById[pid] || {};
    return { c, pid, name: p.name || (c.names || {})[pid] || 'Joueur', av: p.avatarUrl || (c.avatars || {})[pid] || '', online: isOnline(p) };
  });
  if (q) list = list.filter(x => x.name.toLowerCase().includes(q));
  let html = q ? '' : bot;
  html += list.map(({ c, pid, name, av, online }) => {
    const n = unreadOf(c);
    const prefix = c.lastFrom === S.uid ? 'Toi : ' : '';
    return `<div class="row ${n ? 'is-unread' : ''}" data-act="openConv" data-id="${esc(pid)}" data-name="${esc(name)}" data-av="${esc(av)}">
      <span class="av-wrap">${avatar(name, av, pid)}${online ? '<i class="online-dot"></i>' : ''}</span>
      <div class="row-main"><b>${esc(name)}</b><small>${esc(prefix + (c.lastMsg || ''))}</small></div>
      <div class="row-side"><span>${relTime(c.lastAt)}</span>${n ? `<span class="unread">${n > 9 ? '9+' : n}</span>` : ''}</div></div>`;
  }).join('');
  if (!list.length && !q) html += `<div class="empty"><div class="empty-ico">💬</div><b>Aucune discussion</b>Écris à un joueur depuis l'onglet Joueurs ou son profil.<br><button class="btn btn-ball btn-sm" data-act="msgTabPlayers">Trouver des joueurs</button></div>`;
  if (q) {
    const extra = S.players.filter(p => (p.name || '').toLowerCase().includes(q) && !list.some(x => x.pid === p.id)).slice(0, 8);
    if (extra.length) html += `<div class="set-title">Démarrer une discussion</div>` + extra.map(p => `<div class="row" data-act="dm" data-id="${esc(p.id)}">${avatar(p.name, p.avatarUrl, p.id)}<div class="row-main"><b>${esc(p.name)}</b><small>Nouveau message</small></div><i class="fa-regular fa-paper-plane" style="color:var(--ball)"></i></div>`).join('');
    if (!html) html = `<div class="empty">Aucun résultat pour « ${esc(q)} »</div>`;
  }
  el.innerHTML = html;
}
A.openConv = el => openChat(el.dataset.id, el.dataset.name, el.dataset.av);
// bouton « Trouver des joueurs » de l'état vide
A.msgTabPlayers = () => A.msgTab($('#v-messages .seg-btn[data-tab="players"]'));

/* ───────── Fenêtre de chat ───────── */
const chat = { el: null, mode: null, cid: null, peer: null, unsubs: [], typingTO: null, seenIds: new Set(), closeFn: null };

function ensureChatEl() {
  if (chat.el) return chat.el;
  const el = document.createElement('section');
  el.className = 'chat'; el.setAttribute('aria-label', 'Discussion');
  el.innerHTML = `<header class="chat-head">
      <button class="icon-btn" data-c="close" aria-label="Retour"><i class="fa-solid fa-arrow-left"></i></button>
      <span id="ch-av" data-c="profile"></span>
      <div class="chat-who" data-c="profile"><b id="ch-name"></b><small id="ch-status"></small></div>
      <button class="icon-btn ch-dm-only" data-act="callAudio" aria-label="Appel vocal"><i class="fa-solid fa-phone"></i></button>
      <button class="icon-btn ch-dm-only" data-act="callVideo" aria-label="Appel vidéo"><i class="fa-solid fa-video"></i></button>
      <button class="icon-btn" data-c="menu" aria-label="Options"><i class="fa-solid fa-ellipsis-vertical"></i></button>
    </header>
    <div class="chat-body" id="ch-body"></div>
    <div class="quick-replies hidden" id="ch-quick"></div>
    <footer class="chat-foot">
      <button class="icon-btn ch-media-btn" data-c="media" aria-label="Envoyer une photo ou une vidéo"><i class="fa-solid fa-image"></i></button>
      <textarea id="ch-input" rows="1" maxlength="1000" placeholder="Écris un message…" enterkeyhint="send"></textarea>
      <button class="send" id="ch-send" disabled aria-label="Envoyer"><i class="fa-solid fa-paper-plane"></i></button>
    </footer>`;
  $('#layers').appendChild(el);
  chat.el = el;
  const inp = $('#ch-input', el), send = $('#ch-send', el);
  inp.addEventListener('input', () => { send.disabled = !inp.value.trim(); autoGrow(inp); typing(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); sendChat(); } });
  send.addEventListener('click', sendChat);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const k = b.dataset.c;
    if (k === 'close') { dropLayer(chat.closeFn); chat.closeFn(); }
    if (k === 'profile' && chat.mode === 'dm') openProfile(chat.peer.id);
    if (k === 'profile' && chat.mode === 'group' && chat.courtId) { const id = chat.courtId; dropLayer(chat.closeFn); chat.closeFn(); openCourtById(id); }
    if (k === 'menu') chatMenu();
    if (k === 'media') pickChatMedia();
    if (k === 'cm-open') { const u = b.dataset.url; if (b.dataset.type === 'video') { const v = b.querySelector('video'); if (v) { v.controls = true; v.play().catch(() => {}); } } else lightbox(u); }
    if (k === 'cm-reveal') { revealed.add(b.dataset.id); b.closest('.cm').classList.remove('blur'); b.remove(); }
    if (k === 'cm-report') report('media', b.dataset.id, b.dataset.name || 'ce média', { mediaUrl: b.dataset.url, mediaType: b.dataset.type, msgPath: b.dataset.path, authorId: b.dataset.author, chatId: chat.cid, chatMode: chat.mode });
    const qr = e.target.closest('[data-q]'); if (qr) botAsk(qr.dataset.q);
  });
  $('#ch-quick', el).addEventListener('click', e => { const qr = e.target.closest('[data-q]'); if (qr) botAsk(qr.dataset.q); });
  return el;
}
function openChatLayer() {
  const el = ensureChatEl();
  $('#layers').appendChild(el); // toujours au-dessus des calques déjà ouverts
  if (chat.closeFn) { dropLayer(chat.closeFn); teardownChat(); }
  chat.closeFn = () => { el.classList.remove('open'); teardownChat(); };
  pushLayer(chat.closeFn);
  $('#ch-body', el).innerHTML = '<div class="skeleton" style="height:60px;width:60%"></div>';
  $('#ch-input', el).value = ''; $('#ch-send', el).disabled = true;
  $('#ch-quick', el).classList.add('hidden');
  chat.seenIds = new Set();
  requestAnimationFrame(() => el.classList.add('open'));
  return el;
}
function teardownChat() {
  if (chat.el) chat.el.classList.remove('is-dm', 'can-media');
  chat.unsubs.forEach(u => { try { u(); } catch (e) {} }); chat.unsubs = [];
  if (chat.mode === 'dm' && chat.cid) setTyping(false);
  chat.mode = null; chat.cid = null; chat.peer = null; chat.courtId = null;
}

/* Discussion privée */
function openChat(pid, name, av) {
  if (isBlocked(arguments[0])) { toast('Tu as bloqué ce joueur : débloque-le depuis son profil pour lui écrire', '🚫'); return; }
  if (!pid) return;
  if (pid === S.uid) return toast("C'est toi !", '🙃');
  if (!requireAccount('envoyer des messages')) return;
  const p = S.playersById[pid] || {};
  const el = openChatLayer();
  el.classList.add('is-dm', 'can-media');
  chat.mode = 'dm'; chat.peer = { id: pid, name: p.name || name || 'Joueur', avatar: p.avatarUrl || av || '' };
  chat.cid = buildCid(S.uid, pid);
  $('#ch-av', el).innerHTML = avatar(chat.peer.name, chat.peer.avatar, pid);
  $('#ch-name', el).textContent = chat.peer.name;
  updateChatPresence();
  $('#ch-input', el).placeholder = 'Message à ' + chat.peer.name;
  const cref = db.collection('conversations').doc(chat.cid);
  chat.unsubs.push(cref.collection('messages').orderBy('at', 'asc').limitToLast(150).onSnapshot(snap => {
    renderChatMsgs(snap.docs.map(d => ({ id: d.id, pending: d.metadata.hasPendingWrites, ...d.data({ serverTimestamps: 'estimate' }) })), false);
    markRead();
  }, err => { $('#ch-body', el).innerHTML = `<div class="empty"><b>Messages indisponibles</b>${esc(err.message)}</div>`; }));
  chat.unsubs.push(cref.onSnapshot(d => {
    const c = d.exists ? d.data() : {};
    const t = c.typing || {};
    const typingNow = t[pid] === true || c['typing.' + pid] === true;
    const ty = $('#ch-typing'); if (ty) ty.classList.toggle('on', !!typingNow);
    if (typingNow) { const b = $('#ch-body'); b.scrollTop = b.scrollHeight; }
    updateSeen({ id: chat.cid, ...c });
  }, () => {}));
  setTimeout(() => { if (!('ontouchstart' in window)) $('#ch-input', el).focus(); }, 380);
}
window.openChat = openChat;
function updateChatPresence() {
  if (chat.mode !== 'dm' || !chat.peer) return;
  const p = S.playersById[chat.peer.id]; const s = $('#ch-status'); if (!s) return;
  const on = isOnline(p);
  s.className = on ? 'on' : '';
  s.textContent = on ? 'En ligne' : (p && toDate(p.lastSeen) ? 'Vu ' + (relTime(p.lastSeen) === "à l'instant" ? "à l'instant" : 'il y a ' + relTime(p.lastSeen)) : 'Hors ligne');
}
function updateSeen(c) {
  const seen = $('#ch-seen'); if (!seen || !chat.peer) return;
  const n = (c.unread || {})[chat.peer.id];
  seen.textContent = c.lastFrom === S.uid && n === 0 ? 'Vu' : '';
}
function markRead() {
  if (chat.mode !== 'dm' || !chat.cid) return;
  const c = S.convs.find(x => x.id === chat.cid);
  if (c && !unreadOf(c)) return;
  db.collection('conversations').doc(chat.cid).set({ unread: { [S.uid]: 0 } }, { merge: true }).catch(() => {});
}
let typingSent = false;
function typing() {
  if (chat.mode !== 'dm') return;
  if (!typingSent) setTyping(true);
  clearTimeout(chat.typingTO);
  chat.typingTO = setTimeout(() => setTyping(false), 2500);
}
function setTyping(v) {
  typingSent = v;
  if (!chat.cid) return;
  db.collection('conversations').doc(chat.cid).set({ typing: { [S.uid]: v } }, { merge: true }).catch(() => {});
}

/** Envoie un message privé (utilisé aussi pour répondre à une story) */
async function sendDirect(pid, name, av, text, extra = null) {
  const cid = buildCid(S.uid, pid);
  const ref = db.collection('conversations').doc(cid);
  const batch = db.batch();
  batch.set(ref.collection('messages').doc(), { from: S.uid, fromName: S.name, to: pid, text, at: TS(), ...(extra || {}) });
  const label = extra && extra.media ? (extra.media.type === 'video' ? '🎥 Vidéo' : '📷 Photo') + (text ? ' · ' + text : '') : text;
  batch.set(ref, {
    members: [S.uid, pid].sort(), names: { [S.uid]: S.name, [pid]: name || 'Joueur' }, avatars: { [S.uid]: S.avatar || '', [pid]: av || '' },
    lastMsg: label.length > 60 ? label.slice(0, 60) + '…' : label, lastAt: TS(), lastFrom: S.uid,
    unread: { [pid]: FV.increment(1), [S.uid]: 0 }, typing: { [S.uid]: false }
  }, { merge: true });
  await batch.commit();
  S.stats.msgCount = (S.stats.msgCount || 0) + 1;
  db.collection('userStats').doc(S.uid).set({ msgCount: FV.increment(1) }, { merge: true }).catch(() => {});
  checkBadges();
}
window.sendDirect = sendDirect;

/* Chat de groupe (terrain ou match) */
function openCourtChat(id, name, isMatch = false) {
  if (!id) return;
  const el = openChatLayer();
  chat.mode = 'group'; chat.cid = id; chat.courtId = isMatch ? null : id;
  el.classList.toggle('can-media', isMatch && !S.isGuest);
  $('#ch-av', el).innerHTML = `<span class="av" style="background:${isMatch ? 'var(--court)' : 'var(--ball)'};font-size:20px">${isMatch ? '🏀' : '📍'}</span>`;
  $('#ch-name', el).textContent = name || 'Terrain';
  $('#ch-status', el).className = ''; $('#ch-status', el).textContent = isMatch ? 'Discussion du match' : 'Chat public du terrain';
  $('#ch-input', el).placeholder = S.isGuest ? 'Crée un compte pour écrire' : 'Écris au groupe…';
  $('#ch-input', el).disabled = S.isGuest;
  let firstSnap = true;
  // les notifications de cette discussion sont lues dès qu'on l'ouvre
  const readNotifs = () => S.notifs.filter(n => !n.read && n.chatId === id).forEach(n => { n.read = true; db.collection('notifications').doc(n.id).update({ read: true }).catch(() => {}); });
  readNotifs(); setDot('notif-count', S.notifs.filter(n => !n.read).length);
  chat.unsubs.push(db.collection('courtChats').doc(id).collection('messages').orderBy('at', 'asc').limitToLast(120).onSnapshot(snap => {
    const msgs = snap.docs.map(d => ({ id: d.id, pending: d.metadata.hasPendingWrites, ...d.data({ serverTimestamps: 'estimate' }) }));
    // chat vide : message d'accueil affiché localement (les règles réservent les messages « CourtUp » aux matchs)
    if (!msgs.length && !isMatch) msgs.push({ id: 'welcome', from: BOT_ID, isBot: true, fromName: 'CourtUp', text: 'Bienvenue sur le chat de ' + (name || 'ce terrain') + ' ! Dis aux autres quand tu passes jouer. Reste fair-play 🤝', at: new Date() });
    firstSnap = false;
    renderChatMsgs(msgs, true);
  }, err => { $('#ch-body', el).innerHTML = `<div class="empty"><b>Chat indisponible</b>${esc(err.message)}</div>`; }));
}
window.openCourtChat = openCourtChat;
function botPost(chatId, text) {
  return db.collection('courtChats').doc(chatId).collection('messages').add({ from: BOT_ID, fromName: 'CourtUp Bot', text, at: TS(), isBot: true }).catch(() => {});
}

function renderChatMsgs(msgs, group) {
  const body = $('#ch-body'); if (!body) return;
  const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 120 || !chat.seenIds.size;
  if (!msgs.length) {
    body.innerHTML = `<div class="empty" style="margin:auto"><div class="empty-ico">${group ? '📣' : '👋'}</div><b>${group ? 'Aucun message' : 'Dis bonjour à ' + esc(chat.peer ? chat.peer.name : '')}</b>${group ? 'Lance la discussion.' : 'Propose une game, un terrain, un horaire.'}</div><div class="typing" id="ch-typing"><i></i><i></i><i></i></div>`;
    if (!group) showQuick(['Salut ! Chaud pour une game ?', 'Tu joues où en ce moment ?', 'On se fait un 1v1 ?'], true);
    return;
  }
  $('#ch-quick').classList.add('hidden');
  let html = '', lastDay = '', lastFrom = '';
  msgs.forEach(m => {
    const d = toDate(m.at) || new Date();
    const day = d.toDateString();
    if (day !== lastDay) { html += `<div class="day-sep">${esc(dayLabel(d))}</div>`; lastDay = day; lastFrom = ''; }
    const me = m.from === S.uid, bot = m.isBot || m.from === BOT_ID;
    const isNew = !chat.seenIds.has(m.id); chat.seenIds.add(m.id);
    const who = group && !me && lastFrom !== m.from ? `<span class="who" ${bot ? '' : `data-act="openProfile" data-id="${esc(m.from)}"`} style="cursor:pointer">${bot ? '🤖 ' : ''}${esc(m.fromName || 'Joueur')}</span>` : '';
    const media = m.media && safeUrl(m.media.url) ? mediaBubble(m, me, group) : '';
    html += `<div class="msg ${me ? 'me' : ''} ${bot ? 'bot' : ''} ${m.pending ? 'pending' : ''} ${media ? 'has-media' : ''}" ${isNew ? '' : 'style="animation:none"'}>${who}${media}${m.text ? `<div class="bub">${linkify(m.text)}</div>` : ''}<time>${clock(d)}</time></div>`;
    lastFrom = m.from;
  });
  if (!group) html += `<div style="align-self:flex-end;font-size:11.5px;color:var(--faint);margin:-2px 8px 0" id="ch-seen"></div>`;
  html += `<div class="typing" id="ch-typing"><i></i><i></i><i></i></div>`;
  body.innerHTML = html;
  if (!group) { const c = S.convs.find(x => x.id === chat.cid); if (c) updateSeen(c); }
  if (atBottom) body.scrollTop = body.scrollHeight;
}
function showQuick(items, fill) {
  const q = $('#ch-quick');
  q.innerHTML = items.map(t => `<button data-q="${esc(t)}">${esc(t)}</button>`).join('');
  q.classList.remove('hidden');
  q.dataset.fill = fill ? '1' : '';
}

/* ───────── Photos et vidéos dans les discussions (privées et matchs), vérifiées par le bot ───────── */
const revealed = new Set();
function mediaBubble(m, me, group) {
  const md = m.media, url = safeUrl(md.url), isVid = md.type === 'video';
  // flouté chez le destinataire si le bot l'a jugé sensible ou n'a pas pu l'analyser
  const blur = !me && (m.mod === 'sensitive' || m.mod === 'unchecked' || !m.mod) && !revealed.has(m.id);
  const ratio = md.w && md.h ? `aspect-ratio:${md.w}/${md.h}` : '';
  const path = (group ? `courtChats/${chat.cid}` : `conversations/${chat.cid}`) + '/messages/' + m.id;
  return `<div class="cm ${blur ? 'blur' : ''}" style="${ratio}">
    <div class="cm-in" data-c="cm-open" data-url="${esc(url)}" data-type="${isVid ? 'video' : 'image'}">${isVid ? `<video src="${esc(url)}#t=0.1" preload="metadata" playsinline></video><span class="cm-play"><i class="fa-solid fa-play"></i></span>` : `<img src="${esc(url)}" alt="" loading="lazy">`}</div>
    ${blur ? `<button class="cm-veil" data-c="cm-reveal" data-id="${esc(m.id)}"><i class="fa-solid fa-eye-slash"></i><b>${m.mod === 'sensitive' ? 'Contenu sensible' : 'Média non vérifié'}</b><small>Touche pour afficher</small></button>` : ''}
    ${me ? (m.mod === 'ok' ? '<span class="cm-badge" title="Vérifié par le bot"><i class="fa-solid fa-shield-halved"></i></span>' : '') : `<button class="cm-flag" data-c="cm-report" data-id="${esc(m.id)}" data-url="${esc(url)}" data-type="${isVid ? 'video' : 'image'}" data-path="${esc(path)}" data-author="${esc(m.from)}" data-name="${esc((m.fromName || 'Joueur') + ' (média)')}" aria-label="Signaler ce média"><i class="fa-solid fa-flag"></i></button>`}
  </div>`;
}
function mediaSize(file) {
  const url = URL.createObjectURL(file);
  return new Promise(res => {
    const done = (w, h) => { URL.revokeObjectURL(url); res({ w, h }); };
    if (file.type.startsWith('image/')) { const i = new Image(); i.onload = () => done(i.naturalWidth, i.naturalHeight); i.onerror = () => done(0, 0); i.src = url; }
    else { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight); v.onerror = () => done(0, 0); v.src = url; }
  });
}
async function pickChatMedia() {
  if (!requireAccount('envoyer des photos')) return;
  try { await need('moderation'); } catch (e) { return toastErr('Bot de modération indisponible', e); }
  if (modMediaLocked()) return toast('Envoi de médias suspendu 24 h après plusieurs contenus bloqués par le bot', '🛡️', 'err');
  modLoad().catch(() => {}); // le bot se prépare pendant que tu choisis
  const [f] = await pickFile('image/*,video/*'); if (!f) return;
  const isVid = f.type.startsWith('video/');
  if (f.size > (isVid ? 100 : 25) * 1024 * 1024) return toast(isVid ? 'Vidéo trop lourde (100 Mo max)' : 'Image trop lourde (25 Mo max)', '⚠️', 'err');
  if (isVid && (await videoDuration(f)) > 121) return toast('Vidéo de 2 minutes maximum', '⏱️', 'err');
  const cid = chat.cid, mode = chat.mode, peer = chat.peer;
  const local = URL.createObjectURL(f);
  const sh = sheet({
    title: isVid ? 'Envoyer une vidéo' : 'Envoyer une photo',
    onClose: () => URL.revokeObjectURL(local),
    body: `<div class="cm-prev">${isVid ? `<video src="${local}" controls playsinline></video>` : `<img src="${local}" alt="">`}</div>
      <label class="field"><span>Légende (facultatif)</span><input id="cm-cap" maxlength="300" placeholder="Ajoute un message…"></label>
      <div class="mod-line" id="cm-mod"><i class="fa-solid fa-shield-halved"></i><span>Le bot CourtUp vérifie chaque média avant l'envoi.</span></div>
      <div class="progress hidden" id="cm-prog"><i></i></div>`,
    foot: `<button class="btn btn-ball" id="cm-send"><i class="fa-solid fa-paper-plane"></i> Envoyer</button>`
  });
  $('#cm-send', sh.el).addEventListener('click', async e => {
    const btn = e.currentTarget; const cap = $('#cm-cap', sh.el).value.trim();
    if (cap && mode === 'group' && isOffensive(cap)) return toast('Légende bloquée : langage interdit', '🤖', 'err');
    const line = $('#cm-mod', sh.el);
    btnBusy(btn, true, 'Vérification…'); line.className = 'mod-line busy'; line.querySelector('span').textContent = 'Le bot analyse ton média…';
    const res = await modCheckFile(f);
    if (res.verdict === 'block') {
      const n = modAddStrike();
      line.className = 'mod-line bad'; line.querySelector('span').textContent = 'Contenu inapproprié détecté : envoi bloqué.';
      btnBusy(btn, false); btn.disabled = true;
      toast(n >= 3 ? 'Média bloqué. Envoi de médias suspendu 24 h.' : `Média bloqué par le bot (avertissement ${n}/3)`, '🛡️', 'err');
      db.collection('reports').add({ type: 'media_auto', targetId: S.uid, targetName: S.name, authorId: S.uid, reason: 'Média inapproprié bloqué par le bot', details: `Tentative d'envoi dans ${mode === 'dm' ? 'une discussion privée' : 'la discussion d’un match'} · score ${Math.round((res.score.porn + res.score.hentai) * 100)} % · avertissement ${n}/3`, reporterId: 'courtup_bot_v1', reporterName: 'Bot CourtUp', status: 'open', createdAt: TS() }).catch(() => {});
      logAction('Média bloqué par le bot', '🛡️', { targetName: S.name });
      return;
    }
    line.className = 'mod-line ' + (res.verdict === 'ok' ? 'good' : 'warn');
    line.querySelector('span').textContent = res.verdict === 'ok' ? 'Vérifié par le bot ✓' : res.verdict === 'sensitive' ? 'Contenu sensible : il sera flouté chez le destinataire.' : 'Vérification impossible : le média sera flouté chez le destinataire.';
    btnBusy(btn, true, 'Envoi…');
    const prog = $('#cm-prog', sh.el); prog.classList.remove('hidden');
    try {
      const [up, size] = await Promise.all([uploadMedia(f, 'chat', r => prog.firstElementChild.style.width = Math.round(r * 100) + '%'), mediaSize(f)]);
      const extra = { media: { url: up.url, type: up.type, w: size.w || null, h: size.h || null }, mod: res.verdict };
      if (res.score) extra.modScore = Math.round((res.score.porn + res.score.hentai + res.score.sexy) * 100) / 100;
      if (mode === 'dm') {
        await sendDirect(peer.id, peer.name, peer.avatar, cap, extra);
        notify(peer.id, { type: 'message', title: 'Nouveau message', body: `${S.name} t'a envoyé ${up.type === 'video' ? 'une vidéo' : 'une photo'}` });
      } else {
        await db.collection('courtChats').doc(cid).collection('messages').add({ from: S.uid, fromName: S.name, text: cap, at: TS(), ...extra });
        const m = matches.find(x => 'match_' + x.id === cid);
        if (m && Date.now() - lsGet('cu_mn_' + cid, 0) > 3 * 60000) { lsSet('cu_mn_' + cid, Date.now()); notifyMatch(m, { type: 'match_chat', title: '💬 ' + (m.title || 'Match'), body: `${S.name} a envoyé ${up.type === 'video' ? 'une vidéo' : 'une photo'}` }, true); }
      }
      sh.close();
    } catch (err) { btnBusy(btn, false); toastErr("Le média n'est pas parti", err); }
  });
}
async function sendChat() {
  const inp = $('#ch-input'); const text = inp.value.trim(); if (!text) return;
  if (chat.mode === 'bot') { inp.value = ''; $('#ch-send').disabled = true; autoGrow(inp); return botAsk(text); }
  if (!requireAccount('envoyer des messages')) return;
  if (chat.mode === 'group' && isOffensive(text)) {
    inp.value = ''; $('#ch-send').disabled = true;
    toast('Message bloqué : langage interdit dans les chats publics', '🤖', 'err');
    return;
  }
  if (chat.mode === 'dm' && isOffensive(text)) toast('Attention au langage, tu peux être signalé', '⚠️');
  inp.value = ''; $('#ch-send').disabled = true; autoGrow(inp);
  try {
    if (chat.mode === 'dm') {
      clearTimeout(chat.typingTO); typingSent = false;
      await sendDirect(chat.peer.id, chat.peer.name, chat.peer.avatar, text);
      const c = S.convs.find(x => x.id === chat.cid);
      if (!c || (toDate(c.lastAt) && Date.now() - toDate(c.lastAt).getTime() > 6 * 3600e3)) notify(chat.peer.id, { type: 'message', title: 'Nouveau message', body: `${S.name} : ${text.slice(0, 80)}` });
    } else if (chat.mode === 'group') {
      await db.collection('courtChats').doc(chat.cid).collection('messages').add({ from: S.uid, fromName: S.name, text, at: TS() });
      addXP(1);
      if (chat.cid.startsWith('match_')) {
        // une notification par inscrit au plus toutes les 3 min pour ce match (évite le spam)
        const key = 'cu_mn_' + chat.cid; const last = lsGet(key, 0);
        const m = (typeof matches !== 'undefined' ? matches : []).find(x => 'match_' + x.id === chat.cid);
        if (m && Date.now() - last > 3 * 60000) {
          lsSet(key, Date.now());
          notifyMatch(m, { type: 'match_chat', title: '💬 ' + (m.title || 'Match'), body: `${S.name} : ${text.slice(0, 90)}` }, true);
        }
      }
    }
  } catch (e) { inp.value = text; $('#ch-send').disabled = false; toastErr("Le message n'est pas parti", e); }
}

function chatMenu() {
  const items = [];
  if (chat.mode === 'dm') {
    const f = S.following.has(chat.peer.id);
    items.push(['profile', 'var(--court)', 'fa-user', 'Voir le profil'], ['follow', 'var(--green)', f ? 'fa-user-minus' : 'fa-user-plus', f ? 'Ne plus suivre' : 'Suivre'], ['report', 'var(--yellow)', 'fa-flag', 'Signaler'], ['clear', 'var(--red)', 'fa-trash', 'Effacer ma copie de la discussion']);
  } else if (chat.mode === 'group') {
    const m = chat.cid.startsWith('match_') && (typeof matches !== 'undefined' ? matches : []).find(x => 'match_' + x.id === chat.cid);
    if (m) items.push(['mute', 'var(--court)', (m.mutedBy || []).includes(S.uid) ? 'fa-bell' : 'fa-bell-slash', (m.mutedBy || []).includes(S.uid) ? 'Réactiver les notifications du match' : 'Couper les notifications du match']);
    items.push(['report', 'var(--yellow)', 'fa-flag', 'Signaler un abus dans ce chat']);
    if (S.isAdmin) items.push(['purge', 'var(--red)', 'fa-broom', 'Vider le chat (admin)']);
  } else if (chat.mode === 'bot') items.push(['reset', 'var(--red)', 'fa-rotate-left', "Effacer l'historique"]);
  const sh = sheet({ title: 'Options', body: `<div class="menu-list">${items.map(([k, c, i, l]) => `<button class="menu-item" data-k="${k}"><span class="mi" style="background:${c}"><i class="fa-solid ${i}"></i></span>${l}</button>`).join('')}</div>` });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-k]'); if (!b) return; sh.close();
    const k = b.dataset.k;
    if (k === 'profile') openProfile(chat.peer.id);
    if (k === 'follow') toggleFollow(chat.peer.id, chat.peer.name);
    if (k === 'report') chat.mode === 'dm' ? report('player', chat.peer.id, chat.peer.name, { context: 'message' }) : report('chat', chat.cid, $('#ch-name').textContent);
    if (k === 'clear') {
      if (!await confirmBox('Effacer la discussion ?', 'Tes messages envoyés seront supprimés. Ceux de ton interlocuteur restent de son côté.', 'Effacer')) return;
      const snap = await db.collection('conversations').doc(chat.cid).collection('messages').where('from', '==', S.uid).get().catch(() => null);
      if (snap) { const b2 = db.batch(); snap.docs.slice(0, 450).forEach(d => b2.delete(d.ref)); await b2.commit().catch(er => toastErr('Suppression impossible', er)); }
      toast('Tes messages ont été supprimés', '🗑️');
    }
    if (k === 'purge') {
      if (!await confirmBox('Vider ce chat ?', 'Tous les messages seront supprimés.', 'Vider')) return;
      const snap = await db.collection('courtChats').doc(chat.cid).collection('messages').get();
      const b2 = db.batch(); snap.docs.slice(0, 450).forEach(d => b2.delete(d.ref));
      await b2.commit().then(() => { toast('Chat vidé', '🧹'); logAction('Chat vidé : ' + $('#ch-name').textContent, '🧹'); }).catch(er => toastErr('Action impossible', er));
    }
    if (k === 'reset') { lsSet('cu_bot_' + S.uid, []); openBot(); }
    if (k === 'mute') { const m = matches.find(x => 'match_' + x.id === chat.cid); if (m) toggleMatchMute(m); }
  });
}

/* ───────── Assistant CourtUp (local, sans clé d'API) ───────── */
const BOT_KB = [
  { k: ['ajout', 'terrain', 'proposer', 'créer un terrain', 'nouveau terrain'], a: "Pour ajouter un terrain : onglet Terrains, bouton « Ajouter un terrain », puis touche l'emplacement sur la carte. Remplis les 3 étapes (nom et photo, panneau et arceau, sol et état). Un admin le valide, ensuite il apparaît pour tout le monde. Tu gagnes 15 XP 🏀" },
  { k: ['match', 'game', 'organiser', 'annonce', 'rejoindre'], a: "Pour créer un match : bouton ballon au centre de la barre du bas, puis « Match ». Choisis le format (1v1 à 5v5), l'heure et le terrain. Tes abonnés sont prévenus. Pour rejoindre, onglet Matchs, bouton « Rejoindre ». Chaque match a sa discussion de groupe." },
  { k: ['xp', 'niveau', 'level', 'point'], a: "Tu gagnes de l'XP en jouant le jeu : terrain proposé +15, match créé +20, match rejoint +10, publication +5, short +15, check-in +5, note de terrain +2. Niveaux : Rookie, All-Star (500), MVP (1500), Hall of Fame (3000), Legend (6000) ⚡" },
  { k: ['badge', 'trophée', 'récompense'], a: "Les badges se débloquent tout seuls : Shooter (10 pts en un match), Défenseur (3 contres), Passeur (5 passes), Clutch (1re victoire), Scout (3 terrains), Social (50 messages), Vétéran (10 matchs), Légende (niveau max). Enregistre tes stats depuis ton profil 🏅" },
  { k: ['stat', 'moyenne', 'saisir'], a: "Va sur ton profil et touche « Saisir une game ». Entre tes points, rebonds, passes, interceptions et contres. Tes moyennes se mettent à jour 📊" },
  { k: ['suivre', 'abonné', 'follow', 'ami'], a: "Pour suivre un joueur : ouvre son profil (touche son avatar) et appuie sur « Suivre ». Tu le retrouves dans Messages, onglet Joueurs, filtre « Suivis ». Il reçoit une notification 🤝" },
  { k: ['message', 'discuter', 'écrire', 'dm', 'chat'], a: "Pour écrire à un joueur : Messages, onglet Joueurs, puis l'icône bulle. Chaque terrain a aussi un chat public (fiche du terrain, bouton « Chat ») et chaque match sa discussion 💬" },
  { k: ['story', 'stories'], a: "Les stories durent 24 h. Touche « Ajouter » en haut de l'accueil, choisis une photo, une vidéo (30 s max) ou un texte. Tu peux répondre à la story d'un joueur, ça lui arrive en message privé 📸" },
  { k: ['short', 'vidéo'], a: "Un short est une vidéo verticale de 3 min max. Bouton ballon au centre puis « Short ». Ils sont visibles dans Accueil, onglet Shorts 🎬" },
  { k: ['profil', 'photo', 'avatar', 'bio', 'pseudo'], a: "Touche ton avatar en haut à droite, puis « Modifier le profil » : pseudo, ville, poste, niveau, bio. Touche la photo pour la changer. Un profil complet t'aide à trouver des joueurs 👤" },
  { k: ['thème', 'clair', 'sombre', 'couleur', 'réglage', 'notification'], a: "Dans Réglages (icône engrenage sur ton profil) : thème clair ou sombre, couleur d'accent, notifications, partage de position et statut en ligne ⚙️" },
  { k: ['signaler', 'insulte', 'harcèlement', 'abus'], a: "Sur une publication, un profil ou un chat, ouvre le menu « … » et choisis « Signaler ». Un admin vérifie rapidement. Les insultes sont bloquées automatiquement dans les chats publics 🛡️" },
  { k: ['note', 'étoile', 'avis'], a: "Ouvre la fiche d'un terrain sur la carte et touche les étoiles pour le noter de 1 à 5 ⭐" },
  { k: ['check', "j'y suis", 'présent', 'sur place'], a: "Sur la fiche d'un terrain, « J'y suis » indique que tu es sur place : tes abonnés sont prévenus et le terrain passe en vert sur la carte 📍" },
  { k: ['mot de passe', 'connexion', 'compte', 'supprimer'], a: "Pour changer de mot de passe : Réglages, « Changer le mot de passe », tu reçois un lien par email. La suppression du compte est aussi dans Réglages 🔐" },
  { k: ['shoot', 'tir', 'conseil', 'progresser', 'dribble', 'entrainement', 'entraînement'], a: "Conseil du coach : 100 tirs par jour à 5 positions, en gardant le coude aligné et en finissant le geste (main « dans le panier »). Pour le dribble, 10 min par jour tête levée, main faible en priorité 🏀" },
  { k: ['salut', 'bonjour', 'yo', 'hello', 'coucou', 'wesh'], a: "Yo ! 👋 Je peux t'aider sur les terrains, les matchs, l'XP, les badges, les messages ou ton profil. Pose ta question !" }
];
const BOT_QUICK = ['Ajouter un terrain', 'Créer un match', "Gagner de l'XP", 'Les badges', 'Écrire à un joueur'];
function botAnswer(q) {
  const t = q.toLowerCase();
  let best = null, score = 0;
  BOT_KB.forEach(e => { const s = e.k.reduce((n, k) => n + (t.includes(k) ? k.length : 0), 0); if (s > score) { score = s; best = e; } });
  return best ? best.a : "Je n'ai pas compris 🤔 Je peux t'aider sur : ajouter un terrain, créer ou rejoindre un match, l'XP et les badges, les messages, les stories, ton profil ou les réglages.";
}
A.openBot = () => openBot();
function openBot() {
  const el = openChatLayer();
  chat.mode = 'bot';
  $('#ch-av', el).innerHTML = '<span class="av bot-av">🤖</span>';
  $('#ch-name', el).textContent = 'Assistant CourtUp';
  $('#ch-status', el).className = 'on'; $('#ch-status', el).textContent = 'Répond tout de suite';
  $('#ch-input', el).placeholder = 'Pose ta question…'; $('#ch-input', el).disabled = false;
  let hist = lsGet('cu_bot_' + S.uid, []);
  if (!hist.length) { hist = [{ r: 'bot', t: `Salut ${S.name} ! Je suis l'assistant CourtUp. Pose-moi une question sur l'appli ou touche un sujet ci-dessous.`, at: Date.now() }]; lsSet('cu_bot_' + S.uid, hist); }
  renderBot(hist);
  showQuick(BOT_QUICK);
}
function renderBot(hist) {
  renderChatMsgs(hist.map((h, i) => ({ id: 'b' + i + '_' + h.at, from: h.r === 'me' ? S.uid : BOT_ID, isBot: h.r === 'bot', fromName: 'Assistant', text: h.t, at: new Date(h.at) })), false);
}
async function botAsk(q) {
  if (chat.mode !== 'bot') {
    const inp = $('#ch-input'); inp.value = q; $('#ch-send').disabled = false; inp.focus(); $('#ch-quick').classList.add('hidden'); return;
  }
  const hist = lsGet('cu_bot_' + S.uid, []);
  hist.push({ r: 'me', t: q, at: Date.now() }); renderBot(hist);
  const ty = $('#ch-typing'); if (ty) { ty.classList.add('on'); $('#ch-body').scrollTop = 1e9; }
  await sleep(500 + Math.random() * 500);
  if (chat.mode !== 'bot') return;
  hist.push({ r: 'bot', t: botAnswer(q), at: Date.now() });
  lsSet('cu_bot_' + S.uid, hist.slice(-60));
  renderBot(hist); showQuick(BOT_QUICK);
}

VIEW_HOOKS.messages = () => { if (msgTab === 'players') renderPlayers(); else renderConvs(); };
