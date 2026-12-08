/* ════════════════════════════════════════════════════════
   CourtUp — accueil : héros, stories, fil, sondages,
   commentaires, shorts, actus, classement, menu « créer »
   ════════════════════════════════════════════════════════ */

/* ───────── Héros ───────── */
let heroWeather = null;
function renderHero() {
  const el = $('#home-hero'); if (!el) return;
  const h = new Date().getHours();
  const hello = h < 6 ? 'Encore debout' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  const lv = levelOf(S.stats.xp);
  el.innerHTML = `<div class="hero-row">
      <div><div class="hero-hello">${hello},</div><div class="hero-name">${esc(S.name)}</div></div>
      ${heroWeather ? `<div class="hero-weather"><b>${heroWeather.t}°</b>${esc(heroWeather.label)}</div>` : ''}
    </div>
    <div class="xp">
      <div class="xp-top"><span>${lv.ico} ${esc(lv.name)}</span><span>${S.stats.xp || 0}${lv.next ? ' / ' + lv.next.min : ''} XP</span></div>
      <div class="xp-bar"><div class="xp-fill" id="hero-xp"></div></div>
    </div>`;
  requestAnimationFrame(() => { const f = $('#hero-xp'); if (f) f.style.width = lv.pct + '%'; });
}
window.renderHero = renderHero;
const WEATHER = c => c >= 95 ? ['Orage', '⛈️'] : c >= 71 && c < 80 ? ['Neige', '❄️'] : c >= 51 ? ['Pluie', '🌧️'] : c >= 45 ? ['Brouillard', '🌫️'] : c >= 3 ? ['Nuageux', '☁️'] : c >= 1 ? ['Éclaircies', '🌤️'] : ['Grand soleil', '☀️'];
async function fetchWeather(lat, lng) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`);
    const d = await r.json(); const cw = d.current_weather; if (!cw) return null;
    const [label, ico] = WEATHER(cw.weathercode);
    return { t: Math.round(cw.temperature), label, ico, wind: Math.round(cw.windspeed) };
  } catch (e) { return null; }
}
async function loadHeroWeather() {
  const c = S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] };
  const w = await fetchWeather(c.lat, c.lng);
  if (w) { heroWeather = { t: w.t, label: w.ico + ' ' + w.label }; renderHero(); }
}

/* ───────── Fil d'actualité ───────── */
const POST_TYPES = { game: ['🏀', 'Game'], court: ['📍', 'Terrain'], tip: ['💡', 'Astuce'], challenge: ['🔥', 'Défi'], general: ['💬', ''], poll: ['📊', 'Sondage'], short: ['🎬', 'Short'] };
const postCache = {};
let feedUnsub = null;

function mediaOf(p) {
  if (Array.isArray(p.media) && p.media.length) return p.media.filter(m => safeUrl(m.url)).slice(0, 4);
  if (p.videoUrl) return [{ type: 'video', url: p.videoUrl }];
  if (p.imageUrl || p.imgUrl) return [{ type: 'image', url: p.imageUrl || p.imgUrl }];
  return [];
}

function agoLabel(d) { const r = relTime(d); return !r || r === "à l'instant" ? "À l'instant" : /\d+ (min|h|j)$/.test(r) ? 'Il y a ' + r : r; }
function postHTML(id, p) {
  const likes = p.likes || {}; const liked = !!likes[S.uid]; const lc = Object.keys(likes).length;
  const t = POST_TYPES[p.type] || POST_TYPES.general;
  const media = mediaOf(p);
  const mine = p.authorId === S.uid;
  const following = S.following.has(p.authorId);
  const saved = (S.me.savedPosts || []).includes(id);
  let body = '';
  if (p.type === 'poll' && Array.isArray(p.options)) {
    const votes = p.votes || {}; const total = Object.keys(votes).length; const myVote = votes[S.uid];
    const voted = myVote !== undefined;
    body = `<div class="poll-q">${esc(p.question || '')}</div><div class="poll">${p.options.map((o, i) => {
      const n = Object.values(votes).filter(v => v === i).length; const pct = total ? Math.round(n / total * 100) : 0;
      return `<button class="poll-opt ${myVote === i ? 'mine' : ''}" data-act="vote" data-id="${id}" data-i="${i}" ${voted ? 'disabled' : ''}>
        <i class="fill" style="width:${voted ? pct : 0}%"></i><span>${esc(o)}</span><span>${voted ? pct + ' %' : ''}</span></button>`;
    }).join('')}</div><div class="poll-meta">${plural(total, 'vote')}${voted ? '' : ' · touche une option pour voter'}</div>`;
  }
  const mediaHtml = media.length ? `<div class="post-media n${media.length}">${media.map(m => m.type === 'video'
    ? `<video src="${esc(safeUrl(m.url))}" controls playsinline preload="metadata"></video>`
    : `<img src="${esc(safeUrl(m.url))}" alt="" loading="lazy" data-act="zoom" data-url="${esc(safeUrl(m.url))}">`).join('')}</div>` : '';
  const text = p.type !== 'poll' && p.text ? `<div class="post-text">${linkify(p.text)}</div>` : '';
  return `<div class="post-head">
      <span data-act="openProfile" data-id="${esc(p.authorId || '')}">${avatar(p.authorName, p.authorAvatar, p.authorId)}</span>
      <div class="post-who"><b data-act="openProfile" data-id="${esc(p.authorId || '')}">${esc(p.authorName || 'Joueur')}</b><small>${agoLabel(p.createdAt)}${t[1] && p.type !== 'poll' ? ' · ' + t[0] + ' ' + t[1] : ''}${p.courtName ? ' · 📍 ' + esc(p.courtName) : ''}</small></div>
      ${!mine && p.authorId && !S.isGuest && !following ? `<button class="follow-mini" data-act="follow" data-id="${esc(p.authorId)}" data-name="${esc(p.authorName || '')}">Suivre</button>` : ''}
      <button class="icon-btn" data-act="postMenu" data-id="${id}" aria-label="Plus d'options"><i class="fa-solid fa-ellipsis"></i></button>
    </div>
    ${mediaHtml}${body}${text}
    <div class="post-acts">
      <button class="pa ${liked ? 'liked' : ''}" data-act="like" data-id="${id}" aria-label="J'aime"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i><span>${lc || ''}</span></button>
      <button class="pa" data-act="comments" data-id="${id}" aria-label="Commentaires"><i class="fa-regular fa-comment"></i><span>${p.commentCount || ''}</span></button>
      <button class="pa" data-act="sharePost" data-id="${id}" aria-label="Partager"><i class="fa-regular fa-paper-plane"></i></button>
      <button class="pa pa-right ${saved ? 'saved' : ''}" data-act="savePost" data-id="${id}" aria-label="${saved ? 'Retirer des enregistrements' : 'Enregistrer'}"><i class="fa-${saved ? 'solid' : 'regular'} fa-bookmark"></i></button>
    </div>`;
}
A.savePost = async el => {
  if (!requireAccount('enregistrer une publication')) return;
  const id = el.dataset.id; const list = new Set(S.me.savedPosts || []); const was = list.has(id);
  was ? list.delete(id) : list.add(id); S.me.savedPosts = [...list];
  el.classList.toggle('saved', !was); el.querySelector('i').className = `fa-${!was ? 'solid' : 'regular'} fa-bookmark`;
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300 });
  try { await db.collection('players').doc(S.uid).set({ savedPosts: was ? FV.arrayRemove(id) : FV.arrayUnion(id) }, { merge: true }); if (!was) toast('Enregistré dans ton profil', '🔖'); }
  catch (e) { toastErr('Action impossible', e); }
};

let feedLimit = 20;
const feedNodes = {};
function loadFeed() {
  if (feedUnsub) return;
  const el = $('#feed');
  if (!el.children.length) el.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  const nodes = feedNodes;
  feedUnsub = db.collection('feed').orderBy('createdAt', 'desc').limit(feedLimit).onSnapshot(snap => {
    if (el.querySelector('.skeleton')) { el.innerHTML = ''; try { performance.mark('cu-feed'); } catch (e) {} }
    snap.docChanges().forEach(ch => {
      const id = ch.doc.id; const p = ch.doc.data({ serverTimestamps: 'estimate' });
      postCache[id] = p;
      if (p.type === 'short') return;
      if (isBlocked(p.authorId)) { const n = nodes[id]; if (n) { n.remove(); delete nodes[id]; } return; }
      if (ch.type === 'removed') { const n = nodes[id]; if (n) { n.style.transition = 'opacity .3s,transform .3s'; n.style.opacity = 0; n.style.transform = 'scale(.97)'; setTimeout(() => n.remove(), 300); delete nodes[id]; } return; }
      let n = nodes[id];
      if (!n) {
        n = document.createElement('article'); n.className = 'post'; n.dataset.id = id; nodes[id] = n;
        n.innerHTML = postHTML(id, p);
        n.addEventListener('animationend', () => { n.style.animation = 'none'; }, { once: true });
      } else {
        n.style.animation = 'none';
        n.innerHTML = postHTML(id, p);
      }
    });
    // ordre d'affichage = ordre de la requête (déplacements seulement si nécessaire)
    const news = newsNode(); if (news.parentNode) news.remove();
    let i = 0;
    snap.docs.forEach(d => { const n = nodes[d.id]; if (!n) return; if (el.children[i] !== n) el.insertBefore(n, el.children[i] || null); i++; });
    const posts = el.querySelectorAll(':scope > .post');
    if (posts.length) el.insertBefore(news, posts[Math.min(2, posts.length - 1)].nextSibling);
    const visible = el.querySelectorAll(':scope > .post').length;
    let more = $('#feed-more');
    if (snap.size >= feedLimit) {
      if (!more) { more = document.createElement('div'); more.id = 'feed-more'; more.style.cssText = 'padding:18px 16px 8px;text-align:center'; more.innerHTML = '<button class="btn btn-ghost btn-sm" data-act="feedMore">Voir plus de publications</button>'; }
      el.appendChild(more);
    } else if (more) more.remove();
    if (!visible) el.innerHTML = `<div class="empty"><div class="empty-ico">🏀</div><b>Le fil est vide</b>Partage ta première game, un terrain ou une astuce.<br><button class="btn btn-ball btn-sm" data-act="openPost">Publier</button></div>`;
    else { const em = el.querySelector(':scope > .empty'); if (em) em.remove(); }
  }, err => { el.innerHTML = `<div class="empty"><div class="empty-ico">📡</div><b>Fil indisponible</b>${esc(err.message)}</div>`; });
  S.unsubs.push(() => feedUnsub && feedUnsub());
}
A.feedMore = el => {
  btnBusy(el, true, 'Chargement…');
  feedLimit += 20; if (feedUnsub) { feedUnsub(); feedUnsub = null; }
  loadFeed();
};
function refreshPostNodes() {
  $$('#feed .post').forEach(n => { const p = postCache[n.dataset.id]; if (p) n.innerHTML = postHTML(n.dataset.id, p); });
}

/* Actions sur les posts */
A.zoom = el => lightbox(el.dataset.url);
A.like = async el => {
  if (!requireAccount('aimer un post')) return;
  const id = el.dataset.id; const p = postCache[id]; if (!p) return;
  const liked = !!(p.likes && p.likes[S.uid]);
  // optimiste
  p.likes = p.likes || {}; if (liked) delete p.likes[S.uid]; else p.likes[S.uid] = true;
  el.classList.toggle('liked', !liked);
  el.querySelector('i').className = `fa-${!liked ? 'solid' : 'regular'} fa-heart`;
  const sp = el.querySelector('span'); if (sp) sp.textContent = Object.keys(p.likes).length || '';
  if (!liked) heartBurst(el);
  try {
    await db.collection('feed').doc(id).update({ ['likes.' + S.uid]: liked ? FV.delete() : true });
    if (!liked) notify(p.authorId, { type: 'like', postId: id, preview: (p.text || p.question || '').slice(0, 60), title: 'Nouveau like', body: S.name + ' a aimé ta publication' });
  } catch (e) { toastErr("Le like n'a pas été enregistré", e); }
};
function heartBurst(el) {
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 5; i++) {
    const h = document.createElement('span'); h.className = 'burst'; h.textContent = ['❤️', '🏀', '🔥'][i % 3];
    h.style.left = (r.left + 10) + 'px'; h.style.top = (r.top) + 'px'; h.style.position = 'fixed'; h.style.zIndex = 80;
    h.style.setProperty('--dx', (Math.random() * 60 - 30) + 'px'); h.style.animationDelay = (i * 40) + 'ms';
    document.body.appendChild(h); setTimeout(() => h.remove(), 1000);
  }
}
A.vote = async el => {
  if (!requireAccount('voter')) return;
  const id = el.dataset.id, i = +el.dataset.i, p = postCache[id];
  if (!p || (p.votes && p.votes[S.uid] !== undefined)) return toast('Tu as déjà voté', 'ℹ️');
  p.votes = { ...(p.votes || {}), [S.uid]: i };
  const n = el.closest('.post, .sheet-body'); if (n && n.classList.contains('post')) n.innerHTML = postHTML(id, p);
  try { await db.collection('feed').doc(id).update({ ['votes.' + S.uid]: i, totalVotes: FV.increment(1) }); toast('Vote enregistré', '📊'); }
  catch (e) { toastErr("Le vote n'a pas été enregistré", e); }
};
A.sharePost = async el => {
  const p = postCache[el.dataset.id] || {};
  const text = `${p.authorName || 'Un joueur'} sur CourtUp : ${p.text || p.question || ''}`.trim();
  const url = location.origin + location.pathname;
  try { if (navigator.share) await navigator.share({ title: 'CourtUp', text, url }); else { await navigator.clipboard.writeText(text + '\n' + url); toast('Copié dans le presse-papier', '📋'); } } catch (e) {}
};
A.postMenu = el => {
  const id = el.dataset.id, p = postCache[id] || {};
  const canDelete = p.authorId === S.uid || S.isAdmin;
  const sh = sheet({
    title: 'Publication',
    body: `<div class="menu-list">
      ${p.authorId !== S.uid ? `<button class="menu-item" data-m="profile"><span class="mi" style="background:var(--court)"><i class="fa-solid fa-user"></i></span>Voir le profil de ${esc(p.authorName || 'ce joueur')}</button>
      <button class="menu-item" data-m="dm"><span class="mi" style="background:var(--green)"><i class="fa-solid fa-comment"></i></span>Envoyer un message</button>` : ''}
      <button class="menu-item" data-m="copy"><span class="mi" style="background:#6C7BFF"><i class="fa-regular fa-copy"></i></span>Copier le texte</button>
      ${p.authorId !== S.uid ? `<button class="menu-item" data-m="report"><span class="mi" style="background:var(--yellow)"><i class="fa-solid fa-flag"></i></span>Signaler</button>` : ''}
      ${canDelete ? `<button class="menu-item" data-m="delete"><span class="mi" style="background:var(--red)"><i class="fa-solid fa-trash"></i></span>Supprimer${p.authorId !== S.uid ? ' (admin)' : ''}</button>` : ''}
    </div>`
  });
  sh.body.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]'); if (!m) return;
    const what = m.dataset.m; sh.close();
    if (what === 'profile') openProfile(p.authorId);
    if (what === 'dm') openChat(p.authorId, p.authorName, p.authorAvatar);
    if (what === 'copy') { try { await navigator.clipboard.writeText(p.text || p.question || ''); toast('Texte copié', '📋'); } catch (er) {} }
    if (what === 'report') report('post', id, p.authorName, { postId: id, authorId: p.authorId, preview: (p.text || '').slice(0, 120) });
    if (what === 'delete') deletePost(id, p);
  });
};
async function deletePost(id, p) {
  if (!await confirmBox('Supprimer cette publication ?', 'Elle disparaîtra pour tout le monde.', 'Supprimer')) return;
  try {
    await db.collection('feed').doc(id).delete();
    if (p && p.authorId !== S.uid) logAction('Publication supprimée (de ' + (p.authorName || '?') + ')', '🗑️');
    toast('Publication supprimée', '🗑️');
  } catch (e) { toastErr('Suppression impossible', e); }
}

/* ───────── Commentaires ───────── */
A.comments = el => openComments(el.dataset.id);
function openComments(id) {
  const p = postCache[id] || {};
  let unsub = null;
  const sh = sheet({
    title: 'Commentaires', full: true,
    body: `<div id="cm-list"><div class="skeleton" style="margin:0;height:60px"></div></div>`,
    foot: S.isGuest ? `<p style="color:var(--muted);flex:1;text-align:center">Crée un compte pour commenter</p>` :
      `<div class="chat-foot" style="padding:0;border:0;flex:1;background:none"><textarea id="cm-in" rows="1" maxlength="500" placeholder="Ajoute un commentaire…"></textarea><button class="send" id="cm-send" disabled aria-label="Envoyer"><i class="fa-solid fa-paper-plane"></i></button></div>`,
    onClose: () => unsub && unsub()
  });
  const list = $('#cm-list', sh.el);
  unsub = db.collection('feed').doc(id).collection('comments').orderBy('at', 'asc').limitToLast(200).onSnapshot(snap => {
    if (snap.empty) { list.innerHTML = `<div class="empty"><div class="empty-ico">💬</div><b>Aucun commentaire</b>Lance la discussion.</div>`; return; }
    list.innerHTML = snap.docs.map(d => {
      const c = d.data({ serverTimestamps: 'estimate' });
      const canDel = c.authorId === S.uid || S.isAdmin || p.authorId === S.uid;
      return `<div class="comment"><span data-act="openProfile" data-id="${esc(c.authorId)}">${avatar(c.authorName, c.authorAvatar, c.authorId)}</span>
        <div style="flex:1"><div class="comment-bubble"><b>${esc(c.authorName || 'Joueur')}</b><p>${linkify(c.text)}</p></div>
        <small>${relTime(c.at)}</small>${canDel ? `<button class="link-btn" style="font-size:12px;color:var(--faint);margin-left:10px" data-act="delComment" data-post="${id}" data-id="${d.id}">Supprimer</button>` : ''}</div></div>`;
    }).join('');
    sh.body.scrollTop = sh.body.scrollHeight;
  }, err => { list.innerHTML = `<div class="empty"><b>Commentaires indisponibles</b>${esc(err.message)}</div>`; });
  const inp = $('#cm-in', sh.el), send = $('#cm-send', sh.el);
  if (!inp) return;
  inp.addEventListener('input', () => { send.disabled = !inp.value.trim(); autoGrow(inp); });
  const go2 = async () => {
    const text = inp.value.trim(); if (!text) return;
    if (isOffensive(text)) return toast('Ton commentaire contient un mot interdit', '🤖', 'err');
    inp.value = ''; send.disabled = true; autoGrow(inp);
    try {
      await db.collection('feed').doc(id).collection('comments').add({ authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', text, at: TS() });
      db.collection('feed').doc(id).update({ commentCount: FV.increment(1) }).catch(() => {});
      notify(p.authorId, { type: 'comment', postId: id, preview: text.slice(0, 60), title: 'Nouveau commentaire', body: S.name + ' a commenté ta publication' });
      addXP(2); track('comment');
    } catch (e) { toastErr("Le commentaire n'a pas été publié", e); inp.value = text; }
  };
  send.addEventListener('click', go2);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go2(); } });
}
A.delComment = async el => {
  if (!await confirmBox('Supprimer ce commentaire ?', '', 'Supprimer')) return;
  try {
    await db.collection('feed').doc(el.dataset.post).collection('comments').doc(el.dataset.id).delete();
    db.collection('feed').doc(el.dataset.post).update({ commentCount: FV.increment(-1) }).catch(() => {});
  } catch (e) { toastErr('Suppression impossible', e); }
};
function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; }

/* ───────── Composer une publication ───────── */
A.openPost = () => openComposer();
function openComposer(preset = {}) {
  if (!requireAccount('publier')) return;
  let files = [], type = preset.type || 'general';
  const types = [['game', '🏀 Game'], ['court', '📍 Terrain'], ['tip', '💡 Astuce'], ['challenge', '🔥 Défi']];
  const sh = sheet({
    title: 'Nouvelle publication',
    body: `<div style="display:flex;gap:12px;align-items:flex-start">${avatar(S.name, S.avatar, S.uid, 'av-40')}
        <textarea class="input" id="pm-text" maxlength="1000" placeholder="Score de ta game, terrain découvert, défi lancé… Utilise #hashtags et @pseudos" style="min-height:120px;border:0;background:none;padding:6px 0">${esc(preset.text || '')}</textarea></div>
      <div class="post-types">${types.map(([k, l]) => `<button class="chip ${type === k ? 'active' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
      <div class="media-pick" id="pm-media"></div>
      <div class="progress hidden" id="pm-prog"><i></i></div>`,
    foot: `<button class="btn btn-ghost" id="pm-add" style="flex:0 0 auto"><i class="fa-regular fa-image"></i> Photo / vidéo</button><button class="btn btn-ball" id="pm-send">Publier</button>`
  });
  const $s = s => $(s, sh.el);
  const thumbs = () => {
    $s('#pm-media').innerHTML = files.map((f, i) => `<div class="media-thumb">${f.type.startsWith('video') ? `<video src="${f._u}" muted></video>` : `<img src="${f._u}" alt="">`}<button data-rm="${i}" aria-label="Retirer"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
  };
  sh.el.addEventListener('click', async e => {
    const t = e.target.closest('[data-t]');
    if (t) { type = type === t.dataset.t ? 'general' : t.dataset.t; $$('[data-t]', sh.el).forEach(b => b.classList.toggle('active', b.dataset.t === type)); }
    const rm = e.target.closest('[data-rm]');
    if (rm) { files.splice(+rm.dataset.rm, 1); thumbs(); }
  });
  $s('#pm-add').addEventListener('click', async () => {
    const picked = await pickFile('image/*,video/*', true);
    for (const f of picked) {
      if (files.length >= 4) { toast('4 médias maximum', 'ℹ️'); break; }
      if (f.size > 60 * 1024 * 1024) { toast(f.name + ' dépasse 60 Mo', '⚠️', 'err'); continue; }
      f._u = URL.createObjectURL(f); files.push(f);
    }
    thumbs();
  });
  setTimeout(() => $s('#pm-text').focus(), 350);
  $s('#pm-send').addEventListener('click', async () => {
    const text = $s('#pm-text').value.trim();
    if (!text && !files.length) return toast('Écris quelque chose ou ajoute une photo', '✍️');
    if (isOffensive(text)) return toast('Ta publication contient un mot interdit', '🤖', 'err');
    const btn = $s('#pm-send'); btnBusy(btn, true, 'Envoi…');
    const prog = $s('#pm-prog'); prog.classList.toggle('hidden', !files.length);
    try {
      const media = [];
      for (let i = 0; i < files.length; i++) {
        media.push(await uploadMedia(files[i], 'posts', r => prog.firstElementChild.style.width = Math.round((i + r) / files.length * 100) + '%'));
      }
      const data = { authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', text, type, likes: {}, commentCount: 0, createdAt: TS() };
      if (media.length) {
        data.media = media;
        const v = media.find(m => m.type === 'video'), im = media.find(m => m.type === 'image');
        if (im) data.imageUrl = im.url; if (v) data.videoUrl = v.url;
      }
      if (preset.courtId) { data.courtId = preset.courtId; data.courtName = preset.courtName; }
      const ref = await db.collection('feed').add(data);
      notifyFollowers(!media.length ? 'text' : media.some(m => m.type === 'image') ? 'post' : 'video', { postId: ref.id, preview: (data.text || '').slice(0, 80) });
      notifyMentions(text);
      sh.close(); toast('Publié !', '🔥'); addXP(5, 'Publication'); track('post');
    } catch (e) { btnBusy(btn, false); toastErr('Publication impossible', e); }
  });
}
function notifyMentions(text) {
  const names = (text.match(/@([\p{L}\p{N}_]+)/gu) || []).map(m => m.slice(1).toLowerCase());
  [...new Set(names)].forEach(n => {
    const p = S.players.find(x => (x.name || '').toLowerCase().replace(/\s/g, '') === n);
    if (p) notify(p.id, { type: 'mention', title: 'Mention', body: S.name + " t'a mentionné dans une publication" });
  });
}

/* Sondage */
A.openPoll = () => {
  if (!requireAccount('créer un sondage')) return;
  const sh = sheet({
    title: 'Nouveau sondage',
    body: `<label class="field"><span>Question</span><input id="pl-q" maxlength="100" placeholder="Quel est le meilleur terrain du centre ?"></label>
      <div id="pl-opts">${[1, 2].map(i => `<label class="field"><span>Option ${i}</span><input class="pl-o" maxlength="50"></label>`).join('')}</div>
      <button class="link-btn" id="pl-more"><i class="fa-solid fa-plus"></i> Ajouter une option</button>`,
    foot: `<button class="btn btn-ball" id="pl-send">Publier le sondage</button>`
  });
  $('#pl-more', sh.el).addEventListener('click', () => {
    const n = $$('.pl-o', sh.el).length; if (n >= 4) return toast('4 options maximum', 'ℹ️');
    $('#pl-opts', sh.el).insertAdjacentHTML('beforeend', `<label class="field"><span>Option ${n + 1}</span><input class="pl-o" maxlength="50"></label>`);
  });
  $('#pl-send', sh.el).addEventListener('click', async e => {
    const q = $('#pl-q', sh.el).value.trim(); const opts = $$('.pl-o', sh.el).map(i => i.value.trim()).filter(Boolean);
    if (!q || opts.length < 2) return toast('Une question et 2 options minimum', '✍️');
    if (isOffensive(q + ' ' + opts.join(' '))) return toast('Le sondage contient un mot interdit', '🤖', 'err');
    btnBusy(e.currentTarget, true, 'Publication…');
    try {
      const pref = await db.collection('feed').add({ authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', type: 'poll', question: q, options: opts, votes: {}, totalVotes: 0, likes: {}, commentCount: 0, createdAt: TS() });
      notifyFollowers('poll', { postId: pref.id, preview: q.slice(0, 80) });
      sh.close(); toast('Sondage publié', '📊'); addXP(5, 'Sondage');
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Publication impossible', err); }
  });
};

/* ───────── Shorts ───────── */
let shortsUnsub = null, shortsObs = null;
function shortHTML(id, p) {
  const likes = p.likes || {}; const liked = !!likes[S.uid];
  const v = p.videoUrl || (mediaOf(p).find(m => m.type === 'video') || {}).url;
  return `<video src="${esc(safeUrl(v))}" loop playsinline muted preload="metadata"></video>
    <div class="short-play"><i class="fa-solid fa-play"></i></div>
    <div class="short-seek" data-seek><i></i></div>
    <div class="short-info"><div class="who" data-act="openProfile" data-id="${esc(p.authorId)}">${avatar(p.authorName, p.authorAvatar, p.authorId)} ${esc(p.authorName || 'Joueur')}</div><div>${linkify(p.text || '')}</div></div>
    <div class="short-side">
      <button class="${liked ? 'liked' : ''}" data-act="like" data-id="${id}"><i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i><span>${Object.keys(likes).length || ''}</span></button>
      <button data-act="comments" data-id="${id}"><i class="fa-regular fa-comment"></i><span>${p.commentCount || ''}</span></button>
      <button data-act="sharePost" data-id="${id}"><i class="fa-regular fa-paper-plane"></i></button>
      <button data-act="postMenu" data-id="${id}"><i class="fa-solid fa-ellipsis"></i></button>
    </div>`;
}
function loadShorts() {
  const el = $('#shorts');
  if (shortsUnsub) return playVisibleShort();
  el.innerHTML = '<div class="shorts-empty">Chargement…</div>';
  shortsObs = new IntersectionObserver(entries => entries.forEach(en => {
    const v = en.target.querySelector('video'); if (!v) return;
    if (en.isIntersecting && S.view === 'shorts') { v.play().catch(() => {}); en.target.classList.remove('paused'); }
    else { v.pause(); }
  }), { root: el, threshold: .65 });
  subShorts(el);
  // barre de progression : avance en direct, et on peut la toucher/glisser pour se déplacer dans la vidéo
  el.addEventListener('timeupdate', e => { const v = e.target; if (v.tagName !== 'VIDEO' || !v.duration) return; const b = v.parentNode.querySelector('.short-seek i'); if (b) b.style.width = (v.currentTime / v.duration * 100) + '%'; }, true);
  const seek = e => { const bar = e.target.closest('[data-seek]'); if (!bar) return; const v = bar.parentNode.querySelector('video'); if (!v.duration) return; const r = bar.getBoundingClientRect(); const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left; v.currentTime = Math.max(0, Math.min(1, x / r.width)) * v.duration; bar.firstElementChild.style.width = (x / r.width * 100) + '%'; };
  let seeking = false;
  el.addEventListener('pointerdown', e => { if (e.target.closest('[data-seek]')) { seeking = true; e.target.closest('[data-seek]').classList.add('drag'); seek(e); } });
  el.addEventListener('pointermove', e => { if (seeking) seek(e); });
  window.addEventListener('pointerup', () => { if (seeking) { seeking = false; $$('.short-seek.drag', el).forEach(b => b.classList.remove('drag')); } });
  el.addEventListener('click', e => {
    if (e.target.closest('button,[data-act],[data-seek]')) return;
    const s = e.target.closest('.short'); if (!s) return;
    const v = s.querySelector('video');
    if (v.muted) { v.muted = false; v.play(); s.classList.remove('paused'); return; }
    if (v.paused) { v.play(); s.classList.remove('paused'); } else { v.pause(); s.classList.add('paused'); }
  });
  S.unsubs.push(() => shortsUnsub && shortsUnsub());
}
/* Abonnement par pages : on charge 30 shorts, puis 30 de plus quand on approche de la fin */
let shortsLimit = 30, shortsCount = 0, shortsMoreObs = null;
function subShorts(el) {
  if (shortsUnsub) shortsUnsub();
  shortsUnsub = db.collection('feed').where('type', '==', 'short').limit(shortsLimit).onSnapshot(snap => {
    shortsCount = snap.size;
    const docs = snap.docs.map(d => ({ id: d.id, p: d.data({ serverTimestamps: 'estimate' }) })).filter(x => !isBlocked(x.p.authorId))
      .sort((a, b) => (toDate(b.p.createdAt) || 0) - (toDate(a.p.createdAt) || 0));
    if (!docs.length) { el.innerHTML = `<div class="shorts-empty"><div class="empty-ico">🎬</div><b>Aucun short pour l'instant</b><p style="margin-top:4px">Publie ta meilleure action en vidéo verticale (3 min max).</p><div><button class="btn btn-ball btn-sm" style="margin-top:16px" data-act="newShort"><i class="fa-solid fa-video"></i> Publier un short</button></div></div>`; return; }
    const existing = {}; $$('.short', el).forEach(n => existing[n.dataset.id] = n);
    const keep = new Set(docs.map(d => d.id));
    // on garde les éléments déjà affichés (pas de saut de défilement, la vidéo en cours continue)
    [...el.children].forEach(n => { if (!n.classList.contains('short') || !keep.has(n.dataset.id)) { if (n.classList.contains('short')) shortsObs.unobserve(n); n.remove(); } });
    docs.forEach(({ id, p }, i) => {
      postCache[id] = p;
      let n = existing[id];
      if (n) { const side = n.querySelector('.short-side'); const tmp = document.createElement('div'); tmp.innerHTML = shortHTML(id, p); side.replaceWith(tmp.querySelector('.short-side')); }
      else { n = document.createElement('div'); n.className = 'short'; n.dataset.id = id; n.innerHTML = shortHTML(id, p); shortsObs.observe(n); }
      if (el.children[i] !== n) el.insertBefore(n, el.children[i] || null);
    });
    // préchargement léger : la vidéo suivante commence à se charger avant qu'on y arrive
    const all = $$('.short', el);
    all.forEach((n, i) => { const v = n.querySelector('video'); if (v) v.preload = i < 2 ? 'auto' : 'metadata'; });
    // plus de shorts quand on arrive aux 3 derniers
    if (shortsMoreObs) shortsMoreObs.disconnect();
    if (shortsCount >= shortsLimit && all.length > 3) {
      shortsMoreObs = new IntersectionObserver(en => { if (en.some(x => x.isIntersecting)) { shortsMoreObs.disconnect(); shortsLimit += 30; subShorts(el); } }, { root: el, threshold: .1 });
      shortsMoreObs.observe(all[all.length - 3]);
    }
  }, err => { el.innerHTML = `<div class="empty" style="color:#fff"><b style="color:#fff">Shorts indisponibles</b>${esc(err.message)}</div>`; });
}
function pauseShorts() { $$('#shorts video').forEach(v => v.pause()); }
function playVisibleShort() {
  const el = $('#shorts'); const r = el.getBoundingClientRect();
  $$('.short', el).forEach(s => { const b = s.getBoundingClientRect(); if (Math.abs(b.top - r.top) < 50) s.querySelector('video').play().catch(() => {}); });
}
const SHORT_MAX_S = 180, SHORT_MAX_MB = 250;
A.newShort = async () => {
  if (!requireAccount('publier un short')) return;
  const [f] = await pickFile('video/*'); if (!f) return;
  if (f.size > SHORT_MAX_MB * 1024 * 1024) return toast(`Vidéo trop lourde (${SHORT_MAX_MB} Mo max)`, '⚠️', 'err');
  const dur = await videoDuration(f);
  if (dur > SHORT_MAX_S + 1) return toast(`Un short dure ${SHORT_MAX_S / 60} minutes maximum`, '⏱️', 'err');
  const url = URL.createObjectURL(f);
  const sh = sheet({
    title: 'Nouveau short',
    body: `<video src="${url}" controls playsinline style="width:100%;max-height:46vh;border-radius:18px;background:#000;margin-bottom:12px"></video>
      <label class="field"><span>Description</span><textarea id="sh-text" maxlength="300" placeholder="Crossover du jour #streetball"></textarea></label>
      <div class="progress"><i id="sh-prog"></i></div>`,
    foot: `<button class="btn btn-ball" id="sh-send">Publier le short</button>`
  });
  $('#sh-send', sh.el).addEventListener('click', async e => {
    const text = $('#sh-text', sh.el).value.trim();
    if (isOffensive(text)) return toast('La description contient un mot interdit', '🤖', 'err');
    btnBusy(e.currentTarget, true, 'Envoi…');
    try {
      const m = await uploadMedia(f, 'shorts', r => $('#sh-prog', sh.el).style.width = Math.round(r * 100) + '%');
      const ref = await db.collection('feed').add({ authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', text, type: 'short', videoUrl: m.url, media: [m], likes: {}, commentCount: 0, createdAt: TS() });
      notifyFollowers('short', { postId: ref.id, preview: text.slice(0, 80) });
      sh.close(); toast('Short publié', '🎬'); addXP(15, 'Short'); track('post');
    } catch (err) { btnBusy(e.currentTarget, false); toastErr("L'envoi du short a échoué", err); }
  });
};

/* ───────── Stories ───────── */
let storyGroups = [];
function loadStories() {
  const unsub = db.collection('stories').orderBy('expiresAt', 'desc').limit(100).onSnapshot(snap => {
    const now = Date.now(); const by = {};
    snap.forEach(d => {
      const s = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) };
      const exp = toDate(s.expiresAt); if (exp && exp.getTime() < now) return;
      (by[s.authorId] = by[s.authorId] || []).push(s);
    });
    Object.keys(by).forEach(k => { if (isBlocked(k)) delete by[k]; });
    storyGroups = Object.values(by).map(list => list.sort((a, b) => (toDate(a.createdAt) || 0) - (toDate(b.createdAt) || 0)));
    // les miennes d'abord, puis les joueurs suivis
    storyGroups.sort((a, b) => (b[0].authorId === S.uid) - (a[0].authorId === S.uid) || S.following.has(b[0].authorId) - S.following.has(a[0].authorId));
    renderStories();
  }, () => renderStories());
  S.unsubs.push(unsub);
  // ménage de mes stories expirées
  if (S.uid && !S.isGuest) db.collection('stories').where('authorId', '==', S.uid).get().then(s => s.forEach(d => { const e = toDate(d.data().expiresAt); if (e && e.getTime() < Date.now()) d.ref.delete().catch(() => {}); })).catch(() => {});
}
function renderStories() {
  const el = $('#stories'); if (!el) return;
  const seen = lsGet('cu_seen_stories_' + S.uid, {});
  const mine = storyGroups.find(g => g[0].authorId === S.uid);
  let html = mine
    ? `<button class="story ${mine.every(s => seen[s.id]) ? 'seen' : ''}" data-act="viewStory" data-author="${esc(S.uid)}"><div class="story-ring">${avatar(S.name, S.avatar, S.uid)}</div><span>Ma story</span></button>`
    : `<button class="story story-add" data-act="newStory"><div class="story-ring"><span class="av"><i class="fa-solid fa-plus"></i></span></div><span>Ma story</span></button>`;
  if (mine) html += `<button class="story story-add" data-act="newStory"><div class="story-ring"><span class="av"><i class="fa-solid fa-plus"></i></span></div><span>Ajouter</span></button>`;
  storyGroups.filter(g => g[0].authorId !== S.uid).forEach(g => {
    const s = g[0];
    html += `<button class="story ${g.every(x => seen[x.id]) ? 'seen' : ''}" data-act="viewStory" data-author="${esc(s.authorId)}"><div class="story-ring">${avatar(s.authorName, s.authorAvatar, s.authorId)}</div><span>${esc((s.authorName || 'Joueur').split(' ')[0])}</span></button>`;
  });
  el.innerHTML = html;
}
const STORY_BGS = ['linear-gradient(135deg,#FF6B1A,#FF4D5E)', 'linear-gradient(135deg,#3D7BFF,#7A5CFF)', 'linear-gradient(135deg,#2FD18B,#14B8C4)', 'linear-gradient(135deg,#1B2230,#3D7BFF)', 'linear-gradient(135deg,#FF4D8D,#FFD23F)', 'linear-gradient(135deg,#0B0B0B,#3a3a3a)'];
A.newStory = () => {
  if (!requireAccount('publier une story')) return;
  const sh = sheet({
    title: 'Nouvelle story', body: `<p style="color:var(--muted);margin-bottom:14px">Visible 24 heures par toute la communauté. Ajoute une musique à l'étape suivante.</p>
      <div class="menu-list">
        <button class="menu-item" data-k="media"><span class="mi" style="background:var(--ball)"><i class="fa-solid fa-camera"></i></span><div>Photo ou vidéo<small>Vidéo de 30 s maximum</small></div></button>
        <button class="menu-item" data-k="text"><span class="mi" style="background:var(--court)"><i class="fa-solid fa-font"></i></span><div>Texte<small>Un message sur fond coloré</small></div></button>
      </div>`
  });
  sh.body.addEventListener('click', async e => {
    const k = e.target.closest('[data-k]'); if (!k) return;
    sh.close();
    if (k.dataset.k === 'text') return storyComposer({ type: 'text' });
    const [f] = await pickFile('image/*,video/*'); if (!f) return;
    const isVid = f.type.startsWith('video');
    if (isVid && (await videoDuration(f)) > 31) return toast('Vidéo de 30 secondes maximum', '⏱️', 'err');
    storyComposer({ type: isVid ? 'video' : 'image', file: f });
  });
};
/** Composition d'une story : aperçu, texte, et musique (instrumentale CourtUp ou son importé) */
async function storyComposer(st) {
  try { await need('beats'); } catch (e) { return toastErr('Chargement impossible', e); }
  st.bg = STORY_BGS[0]; st.music = null;
  const local = st.file ? URL.createObjectURL(st.file) : '';
  let player = null, audioFile = null, audioDur = 0;
  const stopPreview = () => { if (player) { player.stop(); player = null; } };
  const sh = sheet({
    title: 'Ta story', full: true, onClose: stopPreview,
    body: `<div class="sc-wrap">
        <div class="sc-prev" id="sc-prev">${st.type === 'video' ? `<video src="${local}" autoplay muted loop playsinline></video>` : st.type === 'image' ? `<img src="${local}" alt="">` : `<div class="sv-text" id="sc-text-prev"></div>`}
          <div class="sc-sticker hidden" id="sc-sticker"></div></div>
        <div class="sc-side">
          ${st.type === 'text' ? `<label class="field"><span>Ton message</span><textarea id="sc-text" maxlength="150" placeholder="Run ce soir 19h au City Stade !"></textarea></label>
            <div class="sc-bgs">${STORY_BGS.map((b, i) => `<button data-bg="${i}" style="background:${b}" aria-label="Fond ${i + 1}" class="${i ? '' : 'on'}"></button>`).join('')}</div>` : ''}
          <div class="set-title" style="padding:8px 2px">🎵 Musique</div>
          <div class="sc-music" id="sc-music">
            <button class="sc-beat on" data-m="none"><i class="fa-solid fa-volume-xmark"></i><b>Sans musique</b></button>
            ${BEATS.map(b => `<button class="sc-beat" data-m="beat" data-id="${b.id}" style="--c:${b.color}"><i class="fa-solid fa-music"></i><b>${esc(b.title)}</b><small>${esc(b.mood)}</small></button>`).join('')}
            <button class="sc-beat" data-m="file"><i class="fa-solid fa-file-audio"></i><b>Importer un son</b><small>MP3, M4A… 15 Mo max</small></button>
          </div>
          <div class="hidden" id="sc-file-opts">
            <label class="field"><span>Titre affiché</span><input id="sc-ftitle" maxlength="60"></label>
            <label class="field"><span>Début de l'extrait (15 s) : <b id="sc-start-l">0:00</b></span><input type="range" id="sc-start" min="0" max="0" value="0" step="1"></label>
            <p style="font-size:12px;color:var(--faint);margin-top:-4px">Utilise un son que tu as le droit de partager.</p>
          </div>
          <div class="progress hidden" id="sc-prog" style="margin-top:10px"><i></i></div>
        </div></div>`,
    foot: `<button class="btn btn-ball" id="sc-send"><i class="fa-solid fa-paper-plane"></i> Publier la story</button>`
  });
  const $s = q => $(q, sh.el);
  const drawText = () => { const t = $s('#sc-text-prev'); if (t) { t.style.background = st.bg; t.textContent = ($s('#sc-text') || {}).value || 'Ton message'; } };
  drawText();
  const sticker = () => {
    const el = $s('#sc-sticker');
    el.classList.toggle('hidden', !st.music);
    if (st.music) el.innerHTML = `<span class="eq"><i></i><i></i><i></i></span> ${esc(st.music.title)}`;
  };
  const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const previewFile = () => { stopPreview(); if (st.music && st.music.kind === 'file') player = playStoryMusic({ ...st.music, url: st.music.localUrl }); };
  if ($s('#sc-text')) $s('#sc-text').addEventListener('input', drawText);
  sh.body.addEventListener('click', async e => {
    const bg = e.target.closest('[data-bg]');
    if (bg) { st.bg = STORY_BGS[+bg.dataset.bg]; $$('[data-bg]', sh.el).forEach(x => x.classList.toggle('on', x === bg)); drawText(); return; }
    const m = e.target.closest('[data-m]'); if (!m) return;
    stopPreview();
    if (m.dataset.m === 'none') { st.music = null; }
    if (m.dataset.m === 'beat') { const b = BEATS.find(x => x.id === m.dataset.id); st.music = { kind: 'beat', id: b.id, title: b.title + ' · CourtUp Beats' }; player = playBeat(b.id); }
    if (m.dataset.m === 'file') {
      const [f] = await pickFile('audio/*'); if (!f) return;
      if (f.size > 15 * 1024 * 1024) return toast('Son trop lourd (15 Mo max)', '⚠️', 'err');
      audioFile = f;
      const url = URL.createObjectURL(f);
      audioDur = await new Promise(r => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => r(a.duration || 0); a.onerror = () => r(0); a.src = url; });
      const title = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60);
      st.music = { kind: 'file', title, start: 0, len: 15, localUrl: url };
      $s('#sc-ftitle').value = title;
      const r = $s('#sc-start'); r.max = Math.max(0, Math.floor(audioDur - 15)); r.value = 0; $s('#sc-start-l').textContent = '0:00';
      previewFile();
    }
    $$('.sc-beat', sh.el).forEach(x => x.classList.toggle('on', x === m));
    $s('#sc-file-opts').classList.toggle('hidden', !(st.music && st.music.kind === 'file'));
    sticker();
  });
  $s('#sc-start').addEventListener('input', e => { if (!st.music) return; st.music.start = +e.target.value; $s('#sc-start-l').textContent = fmt(st.music.start); });
  $s('#sc-start').addEventListener('change', previewFile);
  $s('#sc-ftitle').addEventListener('input', e => { if (st.music) { st.music.title = e.target.value.trim() || 'Son original'; sticker(); } });
  $s('#sc-send').addEventListener('click', async e => {
    const btn = e.currentTarget;
    const text = st.type === 'text' ? $s('#sc-text').value.trim() : '';
    if (st.type === 'text' && !text) return toast('Écris ton message', '✏️');
    if (isOffensive(text) || (st.music && isOffensive(st.music.title))) return toast('Ta story contient un mot interdit', '🤖', 'err');
    btnBusy(btn, true, 'Envoi…'); stopPreview();
    const prog = $s('#sc-prog'); const setP = (base, span) => r => { prog.classList.remove('hidden'); prog.firstElementChild.style.width = Math.round((base + r * span) * 100) + '%'; };
    try {
      const data = st.type === 'text' ? { type: 'text', text: text.slice(0, 150), bg: st.bg } : {};
      if (st.file) { const m = await uploadMedia(st.file, 'stories', setP(0, audioFile ? .7 : 1)); Object.assign(data, { type: m.type, imageUrl: m.url, videoUrl: m.type === 'video' ? m.url : null }); }
      if (st.music && st.music.kind === 'beat') data.music = { kind: 'beat', id: st.music.id, title: st.music.title };
      if (st.music && st.music.kind === 'file' && audioFile) {
        const a = await uploadMedia(audioFile, 'music', setP(st.file ? .7 : 0, st.file ? .3 : 1));
        data.music = { kind: 'file', url: a.url, title: st.music.title, start: st.music.start || 0, len: 15 };
      }
      await saveStory(data); sh.close();
    } catch (err) { btnBusy(btn, false); toastErr("L'envoi a échoué", err); }
  });
}
async function saveStory(data) {
  const exp = new Date(Date.now() + 24 * 3600 * 1000);
  try {
    await db.collection('stories').add({ authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', createdAt: TS(), expiresAt: exp, likes: 0, ...data });
    toast('Story publiée pour 24 h', '📸'); addXP(3);
    notifyFollowers('story', { preview: data.music ? '🎵 ' + data.music.title : '' });
  } catch (e) { toastErr('Story non publiée', e); }
}
A.viewStory = el => {
  const g = storyGroups.find(x => x[0].authorId === el.dataset.author); if (!g) return;
  const seen = lsGet('cu_seen_stories_' + S.uid, {});
  const start = Math.max(0, g.findIndex(s => !seen[s.id]));
  openStoryViewer(g, start);
};
function openStoryViewer(list, idx = 0) {
  const el = document.createElement('div'); el.className = 'story-view';
  $('#layers').appendChild(el);
  let timer = null, closed = false, paused = false, startAt = 0, remaining = 0;
  let music = null;
  const stopMusic = () => { if (music) { music.stop(); music = null; } };
  const close = () => { if (closed) return; closed = true; clearTimeout(timer); stopMusic(); el.remove(); renderStories(); };
  pushLayer(close);
  const uiClose = () => { dropLayer(close); close(); };
  const show = i => {
    if (i < 0) i = 0;
    if (i >= list.length) return uiClose();
    idx = i; clearTimeout(timer); stopMusic();
    const s = list[i];
    const seen = lsGet('cu_seen_stories_' + S.uid, {}); seen[s.id] = 1; lsSet('cu_seen_stories_' + S.uid, seen);
    const mine = s.authorId === S.uid;
    const url = safeUrl(s.videoUrl || s.imageUrl);
    const content = s.type === 'video' && url ? `<video src="${esc(url)}" autoplay playsinline></video>`
      : s.type === 'image' && url ? `<img src="${esc(url)}" alt="">`
      : `<div class="sv-text" style="background:${/^linear-gradient\([#,\w\s.%()-]+\)$/.test(s.bg || '') ? s.bg : 'var(--court)'}">${esc(s.text || '')}</div>`;
    el.innerHTML = `<div class="sv-bars">${list.map((_, k) => `<i class="${k < i ? 'done' : ''}"><b></b></i>`).join('')}</div>
      <div class="sv-head">${avatar(s.authorName, s.authorAvatar, s.authorId)}<div><b>${esc(s.authorName || 'Joueur')}</b><br><small>${relTime(s.createdAt)}</small></div>
        ${mine || S.isAdmin ? `<button class="icon-btn" style="color:#fff" data-sv="del" aria-label="Supprimer"><i class="fa-solid fa-trash"></i></button>` : `<button class="icon-btn" style="color:#fff" data-sv="report" aria-label="Signaler"><i class="fa-solid fa-flag"></i></button>`}
        <button class="icon-btn" style="color:#fff" data-sv="close" aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="sv-body"><div class="sv-tap l" data-sv="prev"></div><div class="sv-tap r" data-sv="next"></div>${content}
        ${s.music && s.music.title ? `<div class="sc-sticker sv-music"><span class="eq"><i></i><i></i><i></i></span> ${esc(s.music.title)}</div>` : ''}</div>
      ${mine || S.isGuest ? '<div style="height:20px"></div>' : `<div class="sv-foot"><input id="sv-reply" placeholder="Répondre à ${esc(s.authorName || '')}…" maxlength="300"><button data-sv="reply" aria-label="Envoyer"><i class="fa-solid fa-paper-plane"></i></button></div>`}`;
    const bar = el.querySelectorAll('.sv-bars i b')[i];
    const vid = el.querySelector('video');
    const dur = vid ? 30000 : s.music ? 15000 : 5500;
    if (s.music) { const my = idx; need('beats').then(() => { if (idx === my && !closed && !music) music = playStoryMusic(s.music); }).catch(() => {}); if (vid) vid.volume = .25; }
    const run = ms => {
      startAt = Date.now(); remaining = ms;
      bar.style.transition = `width ${ms}ms linear`; requestAnimationFrame(() => bar.style.width = '100%');
      timer = setTimeout(() => show(idx + 1), ms);
    };
    if (vid) { vid.onloadedmetadata = () => { clearTimeout(timer); bar.style.transition = 'none'; bar.style.width = '0'; requestAnimationFrame(() => run(Math.min(vid.duration * 1000, 30000))); }; vid.onerror = () => show(idx + 1); }
    run(dur);
    const reply = el.querySelector('#sv-reply');
    if (reply) {
      reply.addEventListener('focus', () => { clearTimeout(timer); paused = true; vid && vid.pause(); music && music.setVolume(.12); bar.style.transition = 'none'; });
      reply.addEventListener('keydown', e => { if (e.key === 'Enter') el.querySelector('[data-sv="reply"]').click(); });
    }
  };
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-sv]'); if (!b) return;
    const s = list[idx];
    const k = b.dataset.sv;
    if (k === 'close') uiClose();
    if (k === 'prev') show(idx - 1);
    if (k === 'next') show(idx + 1);
    if (k === 'report') { uiClose(); report('story', s.id, s.authorName, { authorId: s.authorId }); }
    if (k === 'del') {
      clearTimeout(timer);
      if (await confirmBox('Supprimer cette story ?', '', 'Supprimer')) { await db.collection('stories').doc(s.id).delete().catch(er => toastErr('Suppression impossible', er)); list.splice(idx, 1); show(idx); }
      else show(idx);
    }
    if (k === 'reply') {
      const t = el.querySelector('#sv-reply').value.trim(); if (!t) return;
      uiClose();
      await sendDirect(s.authorId, s.authorName, s.authorAvatar, '↩️ En réponse à ta story : ' + t);
      toast('Réponse envoyée', '💬');
    }
  });
  show(idx);
}

/* ───────── Actus basket ───────── */
const NEWS_SOURCES = [
  { name: 'BasketUSA', url: 'https://www.basketusa.com/feed/' },
  { name: 'BeBasket', url: 'https://www.bebasket.fr/feed/' },
  { name: 'Basket Europe', url: 'https://www.basketeurope.com/feed/' }
];
let newsLoaded = false;
async function loadNews(force = false) {
  const el = $('#news'); if (!el) return;
  const cache = lsGet('cu_news', null);
  if (!force && newsLoaded) return;
  if (!force && cache && Date.now() - cache.at < 30 * 60 * 1000) { renderNews(cache.items); newsLoaded = true; return; }
  const res = await Promise.allSettled(NEWS_SOURCES.map(async s => {
    const r = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(s.url));
    const d = await r.json();
    return (d.items || []).slice(0, 6).map(it => ({ title: stripHtml(it.title), link: it.link, date: it.pubDate, img: it.thumbnail || (it.enclosure && it.enclosure.link) || firstImg(it.content || it.description), source: s.name }));
  }));
  let items = res.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  items.sort((a, b) => new Date((b.date || '').replace(' ', 'T')) - new Date((a.date || '').replace(' ', 'T')));
  items = items.slice(0, 12);
  if (items.length) { lsSet('cu_news', { at: Date.now(), items }); newsLoaded = true; renderNews(items); }
  else if (cache) renderNews(cache.items);
  else el.innerHTML = `<p class="muted-sm" style="padding:8px 0">Actus indisponibles pour le moment.</p>`;
}
function stripHtml(h) { const d = document.createElement('div'); d.innerHTML = h || ''; return d.textContent || ''; }
function firstImg(h) { const m = /<img[^>]+src=["']([^"']+)/i.exec(h || ''); return m ? m[1] : ''; }
let _newsNode = null;
function newsNode() {
  if (_newsNode) return _newsNode;
  _newsNode = document.createElement('section'); _newsNode.className = 'feed-news';
  _newsNode.innerHTML = `<div class="block-head"><h2>Actus basket</h2><button class="link-btn" data-act="refreshNews"><i class="fa-solid fa-rotate"></i></button></div><div class="news-row" id="news"><div class="skeleton" style="width:230px;height:190px;margin:0;flex:none"></div><div class="skeleton" style="width:230px;height:190px;margin:0;flex:none"></div></div>`;
  setTimeout(() => loadNews(), 300);
  return _newsNode;
}
function renderNews(items) {
  const el = $('#news'); if (!el) return;
  el.innerHTML = items.map(n => `<a class="news-tile" href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">
    ${safeUrl(n.img) ? `<img src="${esc(safeUrl(n.img))}" alt="" loading="lazy" onerror="this.outerHTML='<span class=news-ph>🏀</span>'">` : '<span class="news-ph">🏀</span>'}
    <div><b>${esc(n.title)}</b><small>${esc(n.source)} · ${agoLabel(new Date((n.date || '').replace(' ', 'T')))}</small></div></a>`).join('');
}
A.refreshNews = () => { newsLoaded = false; loadNews(true); };

/* ───────── Classement ───────── */
function lbRows(list, startRank = 1) {
  return list.map((p, i) => `<div class="lb-row" data-act="openProfile" data-id="${esc(p.id)}"><span class="lb-rank">${startRank + i}</span>${avatar(p.name, p.avatarUrl, p.id)}
    <div><b>${esc(p.name || 'Joueur')}${p.id === S.uid ? ' (toi)' : ''}</b><small>${esc(levelOf(p.xp || 0).name)}${p.city ? ', ' + esc(p.city) : ''}</small></div><span class="lb-xp">${p.xp || 0} XP</span></div>`).join('');
}
A.openLeaderboard = async () => {
  const sh = sheet({ title: 'Classement', full: true, body: `<div id="lb-full" style="margin:0 -16px"><div class="skeleton"></div></div>` });
  try {
    const snap = await db.collection('players').orderBy('xp', 'desc').limit(50).get();
    $('#lb-full', sh.el).innerHTML = lbRows(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.banned));
  } catch (e) { $('#lb-full', sh.el).innerHTML = '<div class="empty">Classement indisponible.</div>'; }
};

/* ───────── Menu « Créer » ───────── */
A.openCreate = () => {
  const tiles = [
    ['openPost', 'var(--ball)', 'fa-pen', 'Publication', 'Texte, photos, vidéos'],
    ['newShort', '#FF4D8D', 'fa-film', 'Short', 'Vidéo verticale jusqu\'à 3 min'],
    ['newStory', '#B65CFF', 'fa-circle-plus', 'Story', 'Visible 24 heures'],
    ['openPoll', '#14B8C4', 'fa-square-poll-horizontal', 'Sondage', "Demande l'avis de la commu"],
    ['openCreateMatch', 'var(--court)', 'fa-basketball', 'Match', 'Trouve des joueurs'],
    ['addCourtHere', 'var(--green)', 'fa-map-pin', 'Terrain', 'Ajoute un spot sur la carte']
  ];
  const sh = sheet({ title: 'Créer', body: `<div class="create-grid">${tiles.map(([a, c, i, t, s]) => `<button class="create-tile" data-go="${a}"><span class="mi" style="background:${c}"><i class="fa-solid ${i}"></i></span><div>${t}<br><small>${s}</small></div></button>`).join('')}</div>` });
  sh.body.addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    sh.close(); setTimeout(() => A[b.dataset.go](b), 120);
  });
};
A.addCourtHere = () => { go('map'); setTimeout(() => { if (!addMode) A.toggleAddMode($('#map-add')); }, 350); };
