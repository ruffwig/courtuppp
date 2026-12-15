/* ════════════════════════════════════════════════════════
   CourtUp — profils, abonnements, réglages
   ════════════════════════════════════════════════════════ */
const POSITIONS = ['Meneur (PG)', 'Arrière (SG)', 'Ailier (SF)', 'Ailier fort (PF)', 'Pivot (C)', 'Polyvalent'];
const SKILLS = ['Débutant', 'Intermédiaire', 'Confirmé', 'Compétiteur'];
const COURT_SVG = `<svg viewBox="0 0 600 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="cl" d="M300 0v150M0 75h600"/><circle class="cl" cx="300" cy="75" r="46"/><path class="cl" d="M0 20h90v110H0M600 20h-90v110h90"/><path class="cl" d="M90 30a80 80 0 0 1 0 90M510 30a80 80 0 0 0 0 90"/></svg>`;

/* ───────── Suivre / ne plus suivre ───────── */
async function toggleFollow(pid, name) {
  if (!requireAccount('suivre des joueurs') || !pid || pid === S.uid) return;
  const was = S.following.has(pid);
  was ? S.following.delete(pid) : S.following.add(pid);
  refreshFollowUI(pid);
  try {
    const batch = db.batch();
    batch.set(db.collection('players').doc(S.uid), { following: was ? FV.arrayRemove(pid) : FV.arrayUnion(pid) }, { merge: true });
    batch.set(db.collection('players').doc(pid), { followers: was ? FV.arrayRemove(S.uid) : FV.arrayUnion(S.uid) }, { merge: true });
    await batch.commit();
    if (!was) { toast('Tu suis ' + (name || 'ce joueur'), '🤝'); notify(pid, { type: 'follow', title: 'Nouvel abonné', body: S.name + ' a commencé à te suivre' }); }
  } catch (e) {
    // si les règles refusent d'écrire chez l'autre, on garde au moins notre liste
    try { await db.collection('players').doc(S.uid).set({ following: was ? FV.arrayRemove(pid) : FV.arrayUnion(pid) }, { merge: true }); if (!was) notify(pid, { type: 'follow', title: 'Nouvel abonné', body: S.name + ' a commencé à te suivre' }); }
    catch (e2) { was ? S.following.add(pid) : S.following.delete(pid); refreshFollowUI(pid); toastErr('Action impossible', e2); }
  }
}
window.toggleFollow = toggleFollow;
A.follow = el => toggleFollow(el.dataset.id, el.dataset.name);
function refreshFollowUI(pid) {
  const f = S.following.has(pid);
  $$(`[data-act="follow"][data-id="${CSS.escape(pid)}"]`).forEach(b => {
    if (b.classList.contains('round-btn')) { b.classList.toggle('on', f); b.innerHTML = `<i class="fa-solid ${f ? 'fa-user-check' : 'fa-user-plus'}"></i>`; b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' }); }
    else if (b.classList.contains('follow-mini')) { b.classList.toggle('on', f); b.textContent = f ? 'Suivi' : 'Suivre'; }
    else if (b.classList.contains('btn')) { b.className = 'btn ' + (f ? 'btn-ghost' : 'btn-ball'); b.innerHTML = f ? '<i class="fa-solid fa-user-check"></i> Suivi' : '<i class="fa-solid fa-user-plus"></i> Suivre'; }
  });
}

/* ───────── Profil public ───────── */
A.openProfile = el => openProfile(el.dataset.id);
async function openProfile(pid) {
  if (!pid || pid === BOT_ID) return;
  if (pid === S.uid) { go('profile'); return; }
  const sh = sheet({ full: true, body: '<div class="skeleton" style="margin:20px 0;height:220px"></div>', cls: 'profile-sheet' });
  sh.el.querySelector('.sheet-body').style.padding = '0';
  const p = await getPlayer(pid);
  const fresh = await db.collection('players').doc(pid).get().catch(() => null);
  if (fresh && fresh.exists) Object.assign(p, fresh.data());
  const f = S.following.has(pid);
  const lv = levelOf(p.xp || 0);
  const followers = (p.followers || []).length, following = (p.following || []).length;
  sh.body.innerHTML = `
    <div class="prof-cover" style="${coverStyle(p)}">
      <div class="prof-top-btns"><button class="icon-btn" data-p="menu" aria-label="Options"><i class="fa-solid fa-ellipsis"></i></button><button class="icon-btn" data-p="close" aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button></div></div>
    <div class="prof-id">
      <div class="prof-av" data-p="zoom">${avatar(p.name, p.avatarUrl, pid)}${isOnline(p) ? '<i class="online-dot" style="width:22px;height:22px;right:8px;bottom:8px;border-width:4px"></i>' : ''}</div>
      <div class="prof-name">${esc(p.name || 'Joueur')}${teamTagOf(pid)}</div>
      <div class="prof-handle">${esc(subOf(p))}${isOnline(p) ? ' · en ligne' : toDate(p.lastSeen) ? ' · vu il y a ' + relTime(p.lastSeen) : ''}</div>
      ${p.bio ? `<div class="prof-bio">${linkify(p.bio)}</div>` : ''}
      <div class="prof-tags">${eloTag(pid)}<span class="tag tag-ball">${lv.ico} ${esc(lv.name)}</span>${p.skill ? `<span class="tag">${esc(p.skill)}</span>` : ''}${p.lastCourt ? `<span class="tag"><i class="fa-solid fa-basketball"></i> ${esc(p.lastCourt)}</span>` : ''}${BADGES.filter(b => (p.badges || []).includes(b.id)).map(b => `<span class="tag" title="${esc(b.desc)}">${b.ico} ${esc(b.name)}</span>`).join('')}</div>
    </div>
    <div class="prof-counts"><button data-p="posts"><b id="pp-posts">—</b><small>Posts</small></button><button data-p="followers"><b id="pp-followers">${followers}</b><small>Abonnés</small></button><button data-p="following"><b>${following}</b><small>Abonnements</small></button></div>
    ${S.isGuest ? '' : `<div class="prof-btns"><button class="btn ${f ? 'btn-ghost' : 'btn-ball'}" data-act="follow" data-id="${esc(pid)}" data-name="${esc(p.name || '')}">${f ? '<i class="fa-solid fa-user-check"></i> Suivi' : '<i class="fa-solid fa-user-plus"></i> Suivre'}</button><button class="btn btn-ghost" data-p="dm"><i class="fa-regular fa-comment"></i> Message</button></div>`}
    <div class="prof-tabs" style="grid-template-columns:1fr"><button class="active" aria-label="Publications"><i class="fa-solid fa-table-cells"></i></button></div>
    <div class="grid3" id="pp-grid"><div class="skeleton" style="grid-column:1/-1;margin:0"></div></div>
    <div style="height:30px"></div>`;
  loadPostGrid($('#pp-grid', sh.el), pid, 'posts').then(n => { const e = $('#pp-posts', sh.el); if (e) e.textContent = n; });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const k = b.dataset.p;
    if (k === 'close') sh.close();
    if (k === 'dm') { sh.close(); openChat(pid, p.name, p.avatarUrl); }
    if (k === 'zoom' && safeUrl(p.avatarUrl)) lightbox(p.avatarUrl);
    if (k === 'followers' || k === 'following') openFollowList(pid, k);
    if (k === 'posts') $('#pp-grid', sh.el).scrollIntoView({ behavior: 'smooth' });
    if (k === 'menu') {
      const m = sheet({ title: p.name || 'Joueur', body: `<div class="menu-list">
        <button class="menu-item" data-m="share"><span class="mi" style="background:var(--court)"><i class="fa-regular fa-paper-plane"></i></span>Partager le profil</button>
        <button class="menu-item" data-m="report"><span class="mi" style="background:var(--yellow)"><i class="fa-solid fa-flag"></i></span>Signaler ce joueur</button>
        <button class="menu-item" data-m="block"><span class="mi" style="background:var(--red)"><i class="fa-solid fa-ban"></i></span>${isBlocked(pid) ? 'Débloquer ce joueur' : 'Bloquer ce joueur'}</button>
        ${S.isAdmin ? `<button class="menu-item" data-m="admin"><span class="mi" style="background:var(--red)"><i class="fa-solid fa-shield-halved"></i></span>Modérer (admin)</button>` : ''}</div>` });
      m.body.addEventListener('click', async ev => {
        const x = ev.target.closest('[data-m]'); if (!x) return; m.close();
        if (x.dataset.m === 'share') { const t = `${p.name} sur CourtUp 🏀`; try { navigator.share ? await navigator.share({ text: t, url: location.href }) : (await navigator.clipboard.writeText(t), toast('Copié', '📋')); } catch (er) {} }
        if (x.dataset.m === 'report') report('player', pid, p.name);
        if (x.dataset.m === 'block') { const ok = await toggleBlock(pid, p.name); if (ok && isBlocked(pid)) sh.close(); }
        if (x.dataset.m === 'admin') { sh.close(); loadAdmin().then(() => adminPlayerActions(pid)); }
      });
    }
  });
}
window.openProfile = openProfile;

async function openFollowList(pid, kind) {
  const p = await getPlayer(pid);
  const ids = (kind === 'followers' ? p.followers : p.following) || [];
  const sh = sheet({ title: kind === 'followers' ? 'Abonnés' : 'Abonnements', full: true, body: `<div id="fl" style="margin:0 -18px"><div class="skeleton"></div></div>` });
  if (!ids.length) { $('#fl', sh.el).innerHTML = `<div class="empty"><div class="empty-ico">👥</div><b>Personne pour l'instant</b></div>`; return; }
  const list = await Promise.all(ids.slice(0, 200).map(getPlayer));
  $('#fl', sh.el).innerHTML = list.filter(x => x.name).map(x => x.id === S.uid
    ? `<div class="row" data-act="openProfile" data-id="${esc(x.id)}">${avatar(x.name, x.avatarUrl, x.id)}<div class="row-main"><b>${esc(x.name)} (toi)</b></div></div>`
    : playerRow(x)).join('');
}

/* Grille de publications */
async function loadPostGrid(el, uid, kind) {
  try {
    let posts;
    if (kind === 'saved') {
      const ids = (S.me.savedPosts || []).slice(-60).reverse();
      const docs = await Promise.all(ids.map(id => db.collection('feed').doc(id).get().catch(() => null)));
      posts = docs.filter(d => d && d.exists).map(d => ({ id: d.id, ...d.data() }));
    } else {
      const q = kind === 'liked' ? db.collection('feed').where('likes.' + uid, '==', true).limit(60) : db.collection('feed').where('authorId', '==', uid).limit(120);
      posts = (await q.get()).docs.map(d => ({ id: d.id, ...d.data() }));
    }
    posts.forEach(p => postCache[p.id] = p);
    const total = posts.filter(p => p.type !== 'short').length;
    if (kind === 'posts') posts = posts.filter(p => p.type !== 'short');
    if (kind === 'shorts') posts = posts.filter(p => p.type === 'short');
    if (kind !== 'saved') posts.sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
    if (!posts.length) {
      el.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="empty-ico">${kind === 'saved' ? '🔖' : kind === 'shorts' ? '🎬' : '📝'}</div>${kind === 'saved' ? 'Touche le signet sous une publication pour la retrouver ici.' : kind === 'shorts' ? 'Aucun short' : 'Aucune publication'}</div>`;
      return total;
    }
    el.innerHTML = posts.map(p => {
      const m = mediaOf(p)[0]; const likes = Object.keys(p.likes || {}).length;
      const inner = m ? (m.type === 'video' ? `<video src="${esc(safeUrl(m.url))}#t=0.5" muted playsinline preload="metadata"></video><i class="cell-ico fa-solid fa-play"></i>` : `<img src="${esc(safeUrl(m.url))}" alt="" loading="lazy">`)
        : `<div class="cell-text">${p.type === 'poll' ? '📊 ' + esc(p.question || '') : esc(p.text || '')}</div>`;
      return `<div class="cell" data-act="openPostSheet" data-id="${esc(p.id)}">${inner}${likes ? `<span class="cell-likes"><i class="fa-solid fa-heart"></i> ${likes}</span>` : ''}</div>`;
    }).join('');
    return total;
  } catch (e) { el.innerHTML = `<div class="empty" style="grid-column:1/-1">Publications indisponibles</div>`; return 0; }
}
A.openPostSheet = el => {
  const id = el.dataset.id; const p = postCache[id]; if (!p) return;
  const sh = sheet({ full: true, title: 'Publication', body: `<article class="post" style="margin:0" data-id="${esc(id)}">${postHTML(id, p)}</article>` });
  // garder la carte à jour après un like
  const unsub = db.collection('feed').doc(id).onSnapshot(d => { if (!d.exists) { sh.close(); return; } postCache[id] = d.data({ serverTimestamps: 'estimate' }); const n = $('.post', sh.el); if (n) { n.style.animation = 'none'; n.innerHTML = postHTML(id, postCache[id]); } }, () => {});
  const obs = new MutationObserver(() => { if (!document.body.contains(sh.el)) { unsub(); obs.disconnect(); } });
  obs.observe($('#layers'), { childList: true });
};

/* ───────── Mon profil ───────── */
let myProfTab = 'posts';
const coverOf = p => safeUrl(p.coverUrl) || './icons/court-default.jpg';
/* Bannières prêtes à l'emploi (dessinées en CSS, aucun fichier à charger) */
const COURT_LINES = c => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='xMidYMid slice'><g fill='none' stroke='${c}' stroke-width='3' opacity='.55'><rect x='8' y='8' width='584' height='204' rx='4'/><line x1='300' y1='8' x2='300' y2='212'/><circle cx='300' cy='110' r='42'/><rect x='8' y='70' width='120' height='80'/><circle cx='128' cy='110' r='40'/><path d='M8 22 H70 A150 150 0 0 1 70 198 H8'/><rect x='472' y='70' width='120' height='80'/><circle cx='472' cy='110' r='40'/><path d='M592 22 H530 A150 150 0 0 0 530 198 H592'/></g></svg>`).replace(/'/g, '%27')}') center/cover no-repeat`;
const COVER_PRESETS = {
  asphalt: ['Asphalte', () => `${COURT_LINES('#FF6A00')}, radial-gradient(circle at 30% 20%,#2a2a2a,#0e0e0e 70%)`],
  sunset: ['Coucher de soleil', () => `${COURT_LINES('#ffffff')}, linear-gradient(135deg,#FF6A00,#FF4D8D 60%,#7A5CFF)`],
  night: ['Nuit urbaine', () => `${COURT_LINES('#7FB2FF')}, linear-gradient(160deg,#0B1530,#24135F 70%,#3D7BFF)`],
  playground: ['Playground', () => `${COURT_LINES('#ffffff')}, linear-gradient(135deg,#1F8F5F,#2FD18B)`],
  parquet: ['Parquet', () => `${COURT_LINES('#3b1d06')}, repeating-linear-gradient(90deg,#C98A4B 0 38px,#B97A3E 38px 40px,#D49A5C 40px 78px,#B97A3E 78px 80px)`],
  neon: ['Néon', () => `${COURT_LINES('#2FF3E0')}, radial-gradient(circle at 80% 30%,rgba(255,77,141,.55),transparent 45%), #0B0B0B`],
  concrete: ['Béton', () => `${COURT_LINES('#FFD23F')}, repeating-radial-gradient(circle at 20% 40%,#5d5d5d 0 2px,#666 2px 5px), #616161`],
  accent: ['Ma couleur', () => `${COURT_LINES('#ffffff')}, linear-gradient(135deg,var(--ball),color-mix(in srgb,var(--ball) 45%,#000))`]
};
function coverStyle(p) {
  if (p.coverPreset && COVER_PRESETS[p.coverPreset]) return 'background:' + COVER_PRESETS[p.coverPreset][1]();
  const pos = Number.isFinite(+p.coverPos) ? Math.max(0, Math.min(100, +p.coverPos)) : 50;
  return `background-image:url('${esc(coverOf(p))}');background-position:center ${pos}%`;
}
window.coverStyle = coverStyle;
const subOf = p => [(p.position || '').split('(')[0].trim() || 'Joueur', p.city].filter(Boolean).join(' · ');
function renderMyProfile() {
  const root = $('#profile-root'); if (!root) return;
  const me = S.playersById[S.uid] || S.me || {};
  root.innerHTML = `
    <div class="prof-cover" style="${coverStyle(me)}">${S.isGuest ? '' : '<button class="cover-btn" data-act="changeCover" aria-label="Modifier la bannière"><i class="fa-solid fa-pen"></i> Bannière</button>'}</div>
    <div class="prof-id">
      <button class="prof-av" data-act="changeAvatar" aria-label="Changer la photo">${avatar(S.name, S.avatar, S.uid)}${S.isGuest ? '' : '<span class="cam"><i class="fa-solid fa-camera"></i></span>'}</button>
      <div class="prof-name">${esc(S.name)}${teamTagOf(S.uid)}</div>
      <div class="prof-handle">${esc(S.isGuest ? 'Visiteur' : subOf(me))}</div>
      ${me.bio ? `<div class="prof-bio" data-act="editProfile">${linkify(me.bio)}</div>` : S.isGuest ? '' : `<div class="prof-bio empty-bio" data-act="editProfile">Ajoute une bio : ton style de jeu, ton terrain préféré…</div>`}
      <div class="prof-tags">${S.isGuest ? '' : eloTag(S.uid)}${S.isAdmin ? '<span class="tag tag-red"><i class="fa-solid fa-shield-halved"></i> Admin</span>' : ''}</div>
    </div>
    <div class="prof-counts"><button data-act="scrollGrid"><b id="mp-posts">—</b><small>Posts</small></button><button data-act="myFollows" data-k="followers"><b>${(me.followers || []).length}</b><small>Abonnés</small></button><button data-act="myFollows" data-k="following"><b>${S.following.size}</b><small>Abonnements</small></button></div>
    ${S.isGuest ? `<div class="prof-btns"><button class="btn btn-ball" data-act="logout">Créer un compte</button></div>` : `<div class="prof-btns"><button class="btn btn-ghost" data-act="editProfile">Modifier le profil</button></div>`}
    <div class="prof-tabs" role="tablist">${[['posts', 'fa-solid fa-table-cells', 'Publications'], ['shorts', 'fa-regular fa-circle-play', 'Shorts'], ['saved', 'fa-regular fa-bookmark', 'Enregistrés'], ['stats', 'fa-solid fa-chart-simple', 'Stats']].map(([k, i, l]) => `<button class="${myProfTab === k ? 'active' : ''}" data-act="myProfTab" data-tab="${k}" aria-label="${l}"><i class="${i}"></i></button>`).join('')}</div>
    <div id="mp-content"></div>`;
  drawMyTab();
  loadPostGrid(document.createElement('div'), S.uid, 'posts').then(n => { const e = $('#mp-posts'); if (e) e.textContent = n; });
}
window.renderMyProfile = renderMyProfile;
function statsHTML() {
  const lv = levelOf(S.stats.xp); const have = myBadges(); const st = S.stats;
  return `<div class="level-card">
      <div class="level-row"><span class="level-ico">${lv.ico}</span><div><b>${esc(lv.name)}</b><small>${lv.next ? `${lv.next.min - (st.xp || 0)} XP avant ${esc(lv.next.name)}` : 'Niveau maximum'}</small></div><b style="color:var(--ball)">${st.xp || 0} XP</b></div>
      <div class="xp-bar" style="margin-top:12px"><div class="xp-fill" id="mp-xp"></div></div>
      <div class="stat-grid">${[['pts', 'PTS'], ['reb', 'REB'], ['ast', 'PD'], ['stl', 'INT'], ['blk', 'CTR']].map(([k, l]) => `<div class="stat"><b>${(+st[k] || 0).toFixed(1).replace('.0', '').replace('.', ',')}</b><small>${l}</small></div>`).join('')}</div>
      <div class="specs" style="grid-template-columns:repeat(3,1fr)"><div class="spec"><small>Matchs</small><b>${st.games || 0}</b></div><div class="spec"><small>Victoires</small><b>${st.wins || 0}</b></div><div class="spec"><small>Terrains</small><b>${st.courtCount || 0}</b></div></div>
      ${S.isGuest ? '' : `<div style="display:flex;gap:8px;margin-top:12px"><button class="btn btn-ball btn-sm" style="flex:1" data-act="openStats"><i class="fa-solid fa-plus"></i> Saisir une game</button><button class="btn btn-ghost btn-sm" style="flex:1" data-act="openLeaderboard"><i class="fa-solid fa-trophy"></i> Classement</button></div>`}
    </div>
    <div class="block-head"><h2>Badges</h2><span class="muted-sm">${have.size}/${BADGES.length}</span></div>
    <div class="badges" style="padding:0 16px;margin-top:0">${BADGES.map(b => `<div class="bdg ${have.has(b.id) ? 'on' : 'off'}" title="${esc(b.desc)}" data-act="badgeInfo" data-id="${esc(b.id)}"><span>${b.ico}</span>${esc(b.name)}</div>`).join('')}</div>
    ${(S.me.savedCourts || []).length ? `<div class="block-head"><h2>Terrains favoris</h2></div>${(S.me.savedCourts || []).map(id => courtMap.get(id)).filter(Boolean).map(t => `<div class="row near-row" data-act="openCourtFromProfile" data-id="${esc(t.id)}"><img src="${esc(courtImg(t))}" alt=""><div class="row-main"><b>${esc(t.name)}</b><small>${esc(courtSub(t))}</small></div></div>`).join('')}` : ''}
    <div style="height:20px"></div>`;
}
function drawMyTab() {
  const box = $('#mp-content'); if (!box) return;
  if (myProfTab === 'stats') {
    box.innerHTML = statsHTML();
    requestAnimationFrame(() => { const f = $('#mp-xp'); if (f) f.style.width = levelOf(S.stats.xp).pct + '%'; });
  } else {
    box.innerHTML = '<div class="grid3" id="mp-grid"></div>';
    loadPostGrid($('#mp-grid'), S.uid, myProfTab);
  }
}
A.myProfTab = el => { myProfTab = el.dataset.tab; $$('.prof-tabs button').forEach(b => b.classList.toggle('active', b === el)); drawMyTab(); };
A.openCourtFromProfile = el => openCourtById(el.dataset.id);
A.myFollows = el => openFollowList(S.uid, el.dataset.k);
A.scrollGrid = () => { if (myProfTab === 'stats') A.myProfTab($('.prof-tabs [data-tab="posts"]')); $('.prof-tabs').scrollIntoView({ behavior: 'smooth' }); };
A.badgeInfo = el => { const b = BADGES.find(x => x.id === el.dataset.id); toast(`${b.name} : ${b.desc}${myBadges().has(b.id) ? ' ✓' : ''}`, b.ico); };
A.shareMe = async () => { const t = `Retrouve-moi sur CourtUp : ${S.name} 🏀`; try { navigator.share ? await navigator.share({ text: t, url: location.href }) : (await navigator.clipboard.writeText(t + ' ' + location.href), toast('Lien copié', '📋')); } catch (e) {} };
A.changeCover = () => {
  if (!requireAccount('changer ta bannière')) return;
  const me = S.playersById[S.uid] || S.me || {};
  const st = { preset: me.coverPreset || '', url: me.coverUrl || '', pos: Number.isFinite(+me.coverPos) ? +me.coverPos : 50, file: null, local: '' };
  const sh = sheet({
    title: 'Ma bannière',
    body: `<div class="prof-cover cover-edit" id="cv-prev"></div>
      <label class="field" id="cv-pos-wrap"><span>Position de la photo</span><input type="range" id="cv-pos" min="0" max="100" value="${st.pos}"></label>
      <div class="set-title" style="padding:6px 2px 8px">Ma photo</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" data-cv="pick"><i class="fa-solid fa-image"></i> Choisir une photo</button>
        <button class="btn btn-ghost btn-sm" data-cv="none"><i class="fa-solid fa-rotate-left"></i> Par défaut</button></div>
      <div class="set-title" style="padding:16px 2px 8px">Bannières CourtUp</div>
      <div class="cv-grid">${Object.entries(COVER_PRESETS).map(([k, [name, bg]]) => `<button class="cv-opt" data-cv="preset" data-k="${k}" style="background:${bg()}"><span>${esc(name)}</span></button>`).join('')}</div>
      <div class="progress hidden" id="cv-prog" style="margin-top:12px"><i></i></div>`,
    foot: `<button class="btn btn-ball" id="cv-save">Enregistrer la bannière</button>`
  });
  const draw = () => {
    const p = $('#cv-prev', sh.el);
    p.setAttribute('style', st.preset ? coverStyle({ coverPreset: st.preset }) : coverStyle({ coverUrl: st.local || st.url, coverPos: st.pos }));
    if (st.local) p.style.backgroundImage = `url('${st.local}')`;
    $('#cv-pos-wrap', sh.el).classList.toggle('hidden', !!st.preset);
    $$('.cv-opt', sh.el).forEach(b => b.classList.toggle('on', b.dataset.k === st.preset));
  };
  draw();
  $('#cv-pos', sh.el).addEventListener('input', e => { st.pos = +e.target.value; draw(); });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-cv]'); if (!b) return;
    if (b.dataset.cv === 'preset') { st.preset = b.dataset.k; }
    if (b.dataset.cv === 'none') { st.preset = ''; st.url = ''; st.file = null; st.local = ''; st.pos = 50; $('#cv-pos', sh.el).value = 50; }
    if (b.dataset.cv === 'pick') {
      const [f] = await pickFile('image/*'); if (!f) return;
      if (f.size > 25 * 1024 * 1024) return toast('Image trop lourde (25 Mo max)', '⚠️', 'err');
      st.file = f; st.local = URL.createObjectURL(f); st.preset = '';
    }
    draw();
  });
  $('#cv-save', sh.el).addEventListener('click', async e => {
    const btn = e.currentTarget; btnBusy(btn, true, 'Enregistrement…');
    try {
      let url = st.url;
      if (st.file) { $('#cv-prog', sh.el).classList.remove('hidden'); url = (await uploadMedia(st.file, 'posts', r => $('#cv-prog i', sh.el).style.width = Math.round(r * 100) + '%')).url; }
      const data = { coverPreset: st.preset || FV.delete(), coverUrl: st.preset ? (st.url || FV.delete()) : (url || FV.delete()), coverPos: st.pos };
      await db.collection('players').doc(S.uid).set(data, { merge: true });
      const plain = { coverPreset: st.preset || undefined, coverUrl: st.preset ? st.url : url, coverPos: st.pos };
      Object.assign(S.me, plain); if (S.playersById[S.uid]) Object.assign(S.playersById[S.uid], plain);
      sh.close(); renderMyProfile(); toast('Bannière mise à jour', '🖼️');
    } catch (err) { btnBusy(btn, false); toastErr('Bannière non enregistrée', err); }
  });
};

A.changeAvatar = async () => {
  if (!requireAccount('changer ta photo')) return;
  const [f] = await pickFile('image/*'); if (!f) return;
  toast('Mise à jour de ta photo…', '⏳');
  try {
    const m = await uploadMedia(f, 'avatars');
    S.avatar = m.url;
    await db.collection('players').doc(S.uid).set({ avatarUrl: m.url }, { merge: true });
    updateMyAvatarEverywhere(); toast('Photo mise à jour', '📸');
    if (!lsGet('cu_av_xp_' + S.uid, false)) { lsSet('cu_av_xp_' + S.uid, true); addXP(5, 'Photo de profil'); }
  } catch (e) { toastErr('Photo non enregistrée', e); }
};
function updateMyAvatarEverywhere() {
  if (S.view === 'profile') renderMyProfile();
  if (S.view === 'settings') renderSettings();
  renderHero(); renderStories();
}

A.myQR = () => need('qr').then(() => openQR({ title: S.name || 'Mon profil', sub: 'Scanne pour voir mon profil CourtUp', url: `${location.origin}${location.pathname}?u=${encodeURIComponent(S.uid)}`, file: 'courtup-profil' })).catch(e => toastErr('QR indisponible', e));
A.editProfile = () => {
  if (!requireAccount('modifier ton profil')) return;
  const me = S.playersById[S.uid] || S.me || {};
  const sh = sheet({
    title: 'Modifier le profil',
    body: `<label class="field"><span>Pseudo</span><input id="ep-name" maxlength="24" value="${esc(S.name)}"></label>
      <label class="field"><span>Ville</span><input id="ep-city" maxlength="40" value="${esc(me.city || '')}" placeholder="Montpellier"></label>
      <div class="field-row">
        <label class="field"><span>Poste</span><select id="ep-pos">${POSITIONS.map(p => `<option ${(me.position || '').startsWith(p.split(' (')[0]) ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label class="field"><span>Niveau de jeu</span><select id="ep-skill"><option value="">Non précisé</option>${SKILLS.map(s => `<option ${me.skill === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Bio <small id="ep-count" style="float:right"></small></span><textarea id="ep-bio" maxlength="160" placeholder="Ton style de jeu, ton terrain favori…">${esc(me.bio || '')}</textarea></label>`,
    foot: `<button class="btn btn-ball" id="ep-save">Enregistrer</button>`
  });
  const cnt = () => $('#ep-count', sh.el).textContent = $('#ep-bio', sh.el).value.length + '/160';
  $('#ep-bio', sh.el).addEventListener('input', cnt); cnt();
  $('#ep-save', sh.el).addEventListener('click', async e => {
    const name = $('#ep-name', sh.el).value.trim();
    if (name.length < 2) return toast('Pseudo trop court', '✍️');
    const data = { name, city: $('#ep-city', sh.el).value.trim(), position: $('#ep-pos', sh.el).value, skill: $('#ep-skill', sh.el).value, bio: $('#ep-bio', sh.el).value.trim(), level: levelOf(S.stats.xp).name };
    if (isOffensive(name + ' ' + data.bio + ' ' + data.city)) return toast('Ton profil contient un mot interdit', '🤖', 'err');
    btnBusy(e.currentTarget, true, 'Enregistrement…');
    try {
      await db.collection('players').doc(S.uid).set(data, { merge: true });
      const first = !me.bio && data.bio;
      S.name = name; Object.assign(S.me, data); if (S.playersById[S.uid]) Object.assign(S.playersById[S.uid], data);
      sh.close(); toast('Profil enregistré', '✅');
      if (first) addXP(10, 'Profil complété');
      updateMyAvatarEverywhere();
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Enregistrement impossible', err); }
  });
};

/* ───────── Réglages ───────── */
const ACCENTS = ['#FF6A00', '#3D7BFF', '#2FD18B', '#FF4D8D', '#B65CFF', '#F5A524'];
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
function renderSettings() {
  const root = $('#settings-root'); if (!root) return;
  const prefs = lsGet('cu_prefs', {});
  const theme = localStorage.getItem('cu_theme') || 'dark';
  const accent = localStorage.getItem('cu_accent') || ACCENTS[0];
  const sw = (k, def = true) => `<label class="switch"><input type="checkbox" data-pref="${k}" ${prefs[k] !== undefined ? (prefs[k] ? 'checked' : '') : (def ? 'checked' : '')}><i></i></label>`;
  const notifState = 'Notification' in window ? Notification.permission : 'unsupported';
  const masked = S.email ? S.email.replace(/^(.{2}).*(@.*)$/, (m, a, b) => a + '•••' + b) : '—';
  root.innerHTML = `
    <div class="page-head"><button class="icon-btn" data-act="back" aria-label="Retour"><i class="fa-solid fa-arrow-left"></i></button><h1>Réglages</h1></div>
    <div class="set-group"><button class="set-row" data-act="go" data-view="profile">${avatar(S.name, S.avatar, S.uid, 'av-44')}<span>${esc(S.name)}<small>${S.isGuest ? 'Visiteur' : esc(masked)}</small></span><i class="fa-solid fa-chevron-right"></i></button>
      ${S.isGuest ? '' : `<button class="set-row" data-act="myQR"><span class="si" style="background:var(--court)"><i class="fa-solid fa-qrcode"></i></span><span>Mon QR code<small>Pour qu'on t'ajoute en un scan</small></span><i class="fa-solid fa-chevron-right"></i></button><button class="set-row" data-act="editProfile"><span class="si" style="background:var(--court)"><i class="fa-solid fa-pen"></i></span><span>Modifier le profil</span><i class="fa-solid fa-chevron-right"></i></button>`}</div>
    <div class="set-title">Apparence</div>
    <div class="set-group">
      <div style="padding:14px 16px 6px"><div class="seg" id="theme-seg" style="margin:0">${[['dark', 'Sombre'], ['light', 'Clair'], ['auto', 'Auto']].map(([k, l]) => `<button class="seg-btn ${theme === k ? 'active' : ''}" data-act="setTheme" data-t="${k}">${l}</button>`).join('')}<span class="seg-ink"></span></div></div>
      <div class="set-title" style="padding-top:8px">Couleur d'accent</div>
      <div class="accents">${ACCENTS.map(c => `<button class="accent ${c.toLowerCase() === accent.toLowerCase() ? 'on' : ''}" style="background:${c}" data-act="setAccent" data-c="${c}" aria-label="Couleur ${c}"></button>`).join('')}</div>
    </div>
    <div class="set-group" style="margin-top:10px">
      <div class="set-row"><span class="si" style="background:#5E5CE6"><i class="fa-solid fa-mobile-screen-button"></i></span><span>Vibrations<small>Petit retour au toucher (Android)</small></span>${sw('haptics')}</div>
      ${typeof canInstall === 'function' && canInstall() ? `<button class="set-row" data-act="installApp"><span class="si" style="background:var(--ball)"><i class="fa-solid fa-download"></i></span><span>Installer l'application<small>Sur l'écran d'accueil, en plein écran</small></span><i class="fa-solid fa-chevron-right"></i></button>` : ''}
      <button class="set-row" data-act="blockedList"><span class="si" style="background:var(--red)"><i class="fa-solid fa-ban"></i></span><span>Joueurs bloqués<small>${(S.me.blocked || []).length ? plural((S.me.blocked || []).length, 'joueur') : 'Aucun'}</small></span><i class="fa-solid fa-chevron-right"></i></button>
      <a class="set-row" href="./legal/confidentialite.html" target="_blank" rel="noopener"><span class="si" style="background:#0A84FF"><i class="fa-solid fa-user-shield"></i></span><span>Confidentialité</span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
      <a class="set-row" href="./legal/mentions.html" target="_blank" rel="noopener"><span class="si" style="background:#8E8E93"><i class="fa-solid fa-circle-info"></i></span><span>Mentions légales</span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
      <button class="set-row" data-act="openTerms"><span class="si" style="background:#8E8E93"><i class="fa-solid fa-scale-balanced"></i></span><span>Conditions d'utilisation</span><i class="fa-solid fa-chevron-right"></i></button>
      <button class="set-row" data-act="replayOnboarding"><span class="si" style="background:#30B0C7"><i class="fa-solid fa-wand-magic-sparkles"></i></span><span>Refaire la présentation<small>Ville, poste, niveau, terrains favoris</small></span><i class="fa-solid fa-chevron-right"></i></button>
    </div>
    <div class="set-title">Confidentialité</div>
    <div class="set-group">
      <div class="set-row"><span class="si" style="background:var(--green)"><i class="fa-solid fa-circle"></i></span><span>Apparaître en ligne<small>Les autres voient quand tu es connecté</small></span>${sw('online')}</div>
      <div class="set-row"><span class="si" style="background:var(--ball)"><i class="fa-solid fa-location-dot"></i></span><span>Partager ma position<small>Pour « près de moi » et « sur le terrain »</small></span>${sw('geo')}</div>
    </div>
    <div class="set-title">Notifications</div>
    <div class="set-group">
      <button class="set-row" data-act="enablePush"><span class="si" style="background:#B65CFF"><i class="fa-solid fa-bell"></i></span><span>Notifications du navigateur<small>${notifState === 'granted' ? 'Activées' : notifState === 'denied' ? 'Bloquées dans le navigateur' : notifState === 'unsupported' ? 'Non prises en charge ici' : 'Touche pour activer'}</small></span>${notifState === 'granted' ? '<i class="fa-solid fa-check" style="color:var(--green)"></i>' : '<i class="fa-solid fa-chevron-right"></i>'}</button>
      <div class="set-row"><span class="si" style="background:var(--court)"><i class="fa-solid fa-comment"></i></span><span>Messages</span>${sw('nMsg')}</div>
      <div class="set-row"><span class="si" style="background:#14B8C4"><i class="fa-solid fa-basketball"></i></span><span>Matchs et terrains</span>${sw('nMatch')}</div>
      <div class="set-row"><span class="si" style="background:#FF4D8D"><i class="fa-solid fa-heart"></i></span><span>Likes, commentaires, abonnés</span>${sw('nSocial')}</div>
      <div class="set-row"><span class="si" style="background:#7A5CFF"><i class="fa-solid fa-user-group"></i></span><span>Publications des joueurs suivis<small>Posts, shorts, stories, sondages, matchs</small></span>${sw('nFriends')}</div>
    </div>
    ${S.isAdmin ? `<div class="set-title">Administration</div><div class="set-group"><button class="set-row" data-act="go" data-view="admin"><span class="si" style="background:var(--red)"><i class="fa-solid fa-shield-halved"></i></span><span>Panneau d'administration</span><i class="fa-solid fa-chevron-right"></i></button></div>` : ''}
    <div class="set-title">Compte</div>
    <div class="set-group">
      ${installPrompt ? `<button class="set-row" data-act="installApp"><span class="si" style="background:var(--ball)"><i class="fa-solid fa-mobile-screen"></i></span><span>Installer l'application</span><i class="fa-solid fa-chevron-right"></i></button>` : ''}
      ${S.isGuest ? '' : `<button class="set-row" data-act="resetPassword"><span class="si" style="background:#6C7BFF"><i class="fa-solid fa-key"></i></span><span>Changer le mot de passe<small>Lien envoyé par email</small></span><i class="fa-solid fa-chevron-right"></i></button>`}
      <button class="set-row" data-act="openBot"><span class="si" style="background:#14B8C4"><i class="fa-solid fa-circle-question"></i></span><span>Aide</span><i class="fa-solid fa-chevron-right"></i></button>
      <button class="set-row" data-act="logout"><span class="si" style="background:var(--faint)"><i class="fa-solid fa-arrow-right-from-bracket"></i></span><span>${S.isGuest ? 'Quitter le mode visiteur' : 'Se déconnecter'}</span></button>
      ${S.isGuest ? '' : `<button class="set-row" data-act="deleteAccount" style="color:var(--red)"><span class="si" style="background:var(--red)"><i class="fa-solid fa-trash"></i></span><span>Supprimer mon compte</span></button>`}
    </div>
    <p style="text-align:center;color:var(--faint);font-size:12.5px;padding:6px 0 20px">CourtUp v13.4</p>`;
  requestAnimationFrame(() => placeInk($('#theme-seg')));
  root.querySelectorAll('[data-pref]').forEach(i => i.addEventListener('change', () => {
    const p = lsGet('cu_prefs', {}); p[i.dataset.pref] = i.checked; lsSet('cu_prefs', p);
    if (i.dataset.pref === 'online') publishPresence();
    if (i.dataset.pref === 'geo') { if (i.checked) startGeo(); else { if (geoWatch != null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; db.collection('players').doc(S.uid).update({ lat: FV.delete(), lng: FV.delete() }).catch(() => {}); } }
    toast('Préférence enregistrée', '✓');
  }));
}
const AV44 = document.createElement('style'); AV44.textContent = '.av-44{width:44px;height:44px;font-size:17px}'; document.head.appendChild(AV44);
function applyTheme(t) {
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const m = $('meta[name="theme-color"]'); if (m) m.content = dark ? '#000000' : '#F2F2F7';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (localStorage.getItem('cu_theme') === 'auto') applyTheme('auto'); });
A.replayOnboarding = () => need('onboard').then(() => openOnboarding()).catch(e => toastErr('Chargement impossible', e));
A.setTheme = el => { localStorage.setItem('cu_theme', el.dataset.t); applyTheme(el.dataset.t); setSeg(el.closest('.seg'), el); };
A.setAccent = el => { localStorage.setItem('cu_accent', el.dataset.c); document.documentElement.style.setProperty('--ball', el.dataset.c); $$('.accent').forEach(a => a.classList.toggle('on', a === el)); };
A.installApp = async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; renderSettings(); };
A.enablePush = async () => {
  if (!('Notification' in window)) return toast('Ton navigateur ne gère pas les notifications', 'ℹ️');
  if (Notification.permission === 'denied') return toast('Autorise les notifications dans les réglages du navigateur', '🔔');
  const r = await Notification.requestPermission();
  toast(r === 'granted' ? 'Notifications activées' : 'Notifications non autorisées', '🔔');
  renderSettings();
};
A.resetPassword = async () => {
  try { await auth.sendPasswordResetEmail(S.email); toast('Lien envoyé à ' + S.email, '📧'); } catch (e) { toastErr("Envoi impossible", e); }
};
/** reconnexion avant une action sensible : mot de passe, ou fenêtre Google / Apple */
async function reauthForDelete() {
  const u = auth.currentUser, ids = u.providerData.map(p => p.providerId);
  if (ids.includes('password')) {
    const pass = await promptBox('Confirme ton mot de passe', { text: 'Par sécurité, retape ton mot de passe.', type: 'password', placeholder: 'Mot de passe', okText: 'Confirmer', required: true });
    if (!pass) throw Object.assign(new Error('annulé'), { code: 'cu/cancel' });
    return u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, pass));
  }
  const prov = ids.includes('apple.com') ? new firebase.auth.OAuthProvider('apple.com') : new firebase.auth.GoogleAuthProvider();
  return u.reauthenticateWithPopup(prov);
}
A.deleteAccount = async () => {
  if (!await confirmBox('Supprimer ton compte ?', 'Ton profil, tes stats et ton accès seront supprimés. Action définitive.', 'Supprimer')) return;
  const word = await promptBox('Confirmation', { text: 'Tape SUPPRIMER pour confirmer.', placeholder: 'SUPPRIMER', okText: 'Supprimer définitivement' });
  if ((word || '').toUpperCase() !== 'SUPPRIMER') return;
  const busy = toast('Suppression en cours…', '⏳');
  try {
    // 1) on vérifie d'abord l'identité (Firebase l'exige pour supprimer un compte)
    await reauthForDelete();
    const uid = S.uid, del = q => q.get().then(s => Promise.all(s.docs.map(d => d.ref.delete().catch(() => {})))).catch(() => {});
    // 2) contenus et traces du joueur
    await Promise.all([
      del(db.collection('feed').where('authorId', '==', uid)),
      del(db.collection('stories').where('authorId', '==', uid)),
      del(db.collection('notifications').where('toId', '==', uid)),
      del(db.collection('checkins').where('userId', '==', uid)),
      db.collection('matches').where('playerIds', 'array-contains', uid).get().then(s => Promise.all(s.docs.map(d => {
        const m = d.data(); if (m.creatorId === uid) return d.ref.delete().catch(() => {});
        const i = (m.playerIds || []).indexOf(uid);
        return d.ref.update({ playerIds: FV.arrayRemove(uid), ...(i > -1 && m.playerNames ? { playerNames: m.playerNames.filter((_, k) => k !== i) } : {}) }).catch(() => {});
      }))).catch(() => {}),
      db.collection('teams').where('memberIds', 'array-contains', uid).get().then(s => Promise.all(s.docs.map(d => {
        const t = d.data(); if (t.ownerId === uid) return d.ref.delete().catch(() => {});
        const i = (t.memberIds || []).indexOf(uid);
        return d.ref.update({ memberIds: FV.arrayRemove(uid), ...(i > -1 && t.memberNames ? { memberNames: t.memberNames.filter((_, k) => k !== i) } : {}) }).catch(() => {});
      }))).catch(() => {})
    ]);
    // 3) profil, stats, email privé, puis le compte de connexion
    await Promise.all(['players', 'userStats', 'private'].map(c => db.collection(c).doc(uid).delete().catch(() => {})));
    await auth.currentUser.delete();
    Object.keys(localStorage).filter(k => k.includes(uid)).forEach(k => localStorage.removeItem(k));
    toast('Compte supprimé. À bientôt !', '👋'); setTimeout(() => location.reload(), 1500);
  } catch (e) {
    if (e && e.code === 'cu/cancel') return;
    toastErr('Suppression impossible', e);
  }
};

VIEW_HOOKS.profile = renderMyProfile;
VIEW_HOOKS.settings = renderSettings;
