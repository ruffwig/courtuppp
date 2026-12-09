/* ════════════════════════════════════════════════════════
   CourtUp — notifications
   ════════════════════════════════════════════════════════ */
const NOTIF_STYLE = {
  follow: ['fa-user-plus', 'var(--court)', 'nSocial'],
  like: ['fa-heart', 'var(--red)', 'nSocial'],
  comment: ['fa-comment', '#14B8C4', 'nSocial'],
  mention: ['fa-at', '#B65CFF', 'nSocial'],
  message: ['fa-paper-plane', 'var(--court)', 'nMsg'],
  match: ['fa-basketball', 'var(--ball)', 'nMatch'],
  match_leave: ['fa-person-walking-arrow-right', 'var(--yellow)', 'nMatch'],
  match_chat: ['fa-comments', 'var(--ball)', 'nMatch'],
  friend_post: ['fa-user-group', '#FF4D8D', 'nFriends'],
  court_arrival: ['fa-location-dot', 'var(--green)', 'nMatch'],
  admin_court: ['fa-map-pin', 'var(--yellow)', null],
  broadcast: ['fa-bullhorn', 'var(--ball)', null],
  warning: ['fa-triangle-exclamation', 'var(--red)', null]
};
function notifText(n) {
  const who = `<b>${esc(n.fromName || 'Un joueur')}</b>`;
  switch (n.type) {
    case 'follow': return `${who} a commencé à te suivre`;
    case 'like': return `${who} a aimé ta publication${n.preview ? ` : « ${esc(n.preview)} »` : ''}`;
    case 'comment': return `${who} a commenté : « ${esc(n.preview || '')} »`;
    case 'mention': return `${who} t'a mentionné dans une publication`;
    case 'friend_post': return `${(FRIEND_KIND[n.kind] || [])[1] || '🆕'} ${who} ${esc((FRIEND_KIND[n.kind] || ['a publié'])[0])}${n.preview ? ` : « ${esc(n.preview)} »` : ''}`;
    case 'court_arrival': return `${who} est sur le terrain <b>${esc(n.courtName || '')}</b>`;
    case 'match_leave': return `<b>${esc(n.matchTitle || 'Match')}</b><br>${esc(n.body || '')}`;
    case 'match_chat': return `<b>${esc(n.matchTitle || 'Discussion du match')}</b><br>${esc(n.body || '')}`;
    case 'broadcast': return `<b>Annonce CourtUp</b><br>${esc(n.body || n.text || '')}`;
    case 'warning': return `<b>Avertissement de la modération</b><br>${esc(n.body || '')}`;
    default: return `${n.title ? `<b>${esc(n.title)}</b><br>` : ''}${esc(n.body || n.text || '')}`;
  }
}
let notifFirst = true;
function listenNotifs() {
  if (S.isGuest) return;
  const unsub = db.collection('notifications').where('toId', '==', S.uid).limit(150).onSnapshot(snap => {
    const prev = new Set(S.notifs.map(n => n.id));
    const hideFriends = lsGet('cu_prefs', {}).nFriends === false;
    S.notifs = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })).filter(n => !(hideFriends && n.type === 'friend_post') && !isBlocked(n.fromId))
      .sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
    const unread = S.notifs.filter(n => !n.read).length;
    setDot('notif-count', unread);
    if (!notifFirst) S.notifs.filter(n => !prev.has(n.id) && !n.read).forEach(pushLocal);
    notifFirst = false;
    if (S.view === 'notifs') renderNotifs();
  }, err => console.warn('notifications', err));
  S.unsubs.push(unsub);
}
function pushLocal(n) {
  const st = NOTIF_STYLE[n.type] || [];
  const prefs = lsGet('cu_prefs', {});
  if (st[2] && prefs[st[2]] === false) return;
  const plain = notifText(n).replace(/<br>/g, ' — ').replace(/<[^>]+>/g, '');
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const opts = { body: plain, tag: n.id, icon: './icons/icon-192.png', badge: './icons/icon-192.png' };
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification('CourtUp', opts));
      else new Notification('CourtUp', opts);
    } catch (e) {}
  } else if (!document.hidden && n.type !== 'message' && !(n.type === 'match_chat' && chat.cid === n.chatId)) {
    toast(plain.slice(0, 90), '🔔');
  }
}
function renderNotifs() {
  const el = $('#notif-list'); if (!el) return;
  if (S.isGuest) { el.innerHTML = `<div class="empty"><div class="empty-ico">🔔</div><b>Notifications réservées aux membres</b></div>`; return; }
  if (!S.notifs.length) { el.innerHTML = `<div class="empty"><div class="empty-ico">🔔</div><b>Rien de neuf</b>Likes, abonnés et matchs apparaîtront ici.</div>`; return; }
  let lastDay = '';
  el.innerHTML = S.notifs.map(n => {
    const [ico, col] = NOTIF_STYLE[n.type] || ['fa-bell', 'var(--faint)'];
    const d = toDate(n.createdAt); const day = d ? dayLabel(d) : '';
    const sep = day !== lastDay ? `<div class="set-title" style="padding:16px 16px 6px">${esc(day.charAt(0).toUpperCase() + day.slice(1))}</div>` : ''; lastDay = day;
    const fromUser = n.fromId && n.fromId !== 'system' && !['broadcast', 'warning'].includes(n.type);
    const follow = n.type === 'follow' && !S.following.has(n.fromId)
      ? `<button class="btn btn-ball btn-xs" data-act="follow" data-id="${esc(n.fromId)}" data-name="${esc(n.fromName || '')}">Suivre aussi</button>` : '';
    return `${sep}<div class="row ${n.read ? '' : 'is-unread'}" data-act="openNotif" data-id="${esc(n.id)}" style="${n.read ? '' : 'background:color-mix(in srgb,var(--ball) 7%,transparent)'}">
      <span class="av-wrap">${fromUser ? avatar(n.fromName, n.fromAvatar, n.fromId) : `<span class="av" style="background:${col}">🏀</span>`}<span style="position:absolute;right:-3px;bottom:-3px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:${col};color:#fff;font-size:10px;border:2px solid var(--bg)"><i class="fa-solid ${ico}"></i></span></span>
      <div class="row-main"><small style="white-space:normal;color:var(--text);font-size:14.5px;line-height:1.35">${notifText(n)}</small><small>${relTime(n.createdAt)}</small></div>${follow}</div>`;
  }).join('');
}
A.openNotif = async el => {
  const n = S.notifs.find(x => x.id === el.dataset.id); if (!n) return;
  if (!n.read) { n.read = true; db.collection('notifications').doc(n.id).update({ read: true }).catch(() => {}); setDot('notif-count', S.notifs.filter(x => !x.read).length); }
  switch (n.type) {
    case 'follow': return openProfile(n.fromId);
    case 'like': case 'comment': case 'mention':
      if (n.postId) {
        const d = await db.collection('feed').doc(n.postId).get().catch(() => null);
        if (d && d.exists) { postCache[n.postId] = d.data(); A.openPostSheet({ dataset: { id: n.postId } }); if (n.type === 'comment') setTimeout(() => openComments(n.postId), 400); return; }
        return toast('Cette publication a été supprimée', 'ℹ️');
      }
      return go('home');
    case 'friend_post': return openFriendPost(n);
    case 'message': return openChat(n.fromId, n.fromName, n.fromAvatar);
    case 'match': case 'match_leave': return n.matchId && matches.find(x => x.id === n.matchId) ? A.openMatch({ dataset: { id: n.matchId } }) : go('matches');
    case 'match_chat': return openCourtChat(n.chatId || 'match_' + n.matchId, n.matchTitle || 'Match', true);
    case 'court_arrival': return n.courtId ? openCourtById(n.courtId) : go('map');
    case 'admin_court': if (S.isAdmin) loadAdmin().then(() => { go('admin'); A.adminTab($('#admin-tabs [data-tab="pending"]')); }); return;
    default: renderNotifs();
  }
};
async function openFriendPost(n) {
  if (n.kind === 'story') {
    const g = storyGroups.find(x => x[0].authorId === n.fromId);
    return g ? openStoryViewer(g, 0) : toast('Cette story a expiré', 'ℹ️');
  }
  if (n.kind === 'match') return n.matchId && matches.find(x => x.id === n.matchId) ? A.openMatch({ dataset: { id: n.matchId } }) : go('matches');
  if (n.kind === 'short') {
    go('shorts');
    return setTimeout(() => { const s = $(`#shorts .short[data-id="${esc(n.postId)}"]`); if (s) s.scrollIntoView(); }, 700);
  }
  if (n.postId) {
    const d = await db.collection('feed').doc(n.postId).get().catch(() => null);
    if (d && d.exists) { postCache[n.postId] = d.data(); return A.openPostSheet({ dataset: { id: n.postId } }); }
    return toast('Cette publication a été supprimée', 'ℹ️');
  }
  openProfile(n.fromId);
}
A.readAllNotifs = async () => {
  const unread = S.notifs.filter(n => !n.read); if (!unread.length) return toast('Tout est déjà lu', '✓');
  const b = db.batch(); unread.slice(0, 450).forEach(n => b.update(db.collection('notifications').doc(n.id), { read: true }));
  try { await b.commit(); toast('Toutes les notifications sont lues', '✓'); } catch (e) { toastErr('Action impossible', e); }
};
VIEW_HOOKS.notifs = renderNotifs;
