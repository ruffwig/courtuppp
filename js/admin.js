/* ════════════════════════════════════════════════════════
   CourtUp — administration
   ════════════════════════════════════════════════════════ */
let adminTab = 'dash', adminPending = [], adminReports = [];

function listenAdmin() {
  if (!S.isAdmin) return;
  renderTopbar();
  S.unsubs.push(db.collection('terrains_pending').where('status', '==', 'pending').onSnapshot(snap => {
    adminPending = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
    updateAdminCounts();
    if (S.view === 'admin' && (adminTab === 'pending' || adminTab === 'dash')) renderAdmin();
  }, err => console.warn('admin pending', err)));
  S.unsubs.push(db.collection('reports').limit(200).onSnapshot(snap => {
    adminReports = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.status !== 'resolved')
      .sort((a, b) => (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0));
    updateAdminCounts();
    if (S.view === 'admin' && adminTab === 'reports') renderAdmin();
  }, err => console.warn('admin reports', err)));
}
function updateAdminCounts() {
  const n = adminPending.length + adminReports.length;
  setDot('admin-count', n);
  $('#admin-pending-n') && ($('#admin-pending-n').textContent = adminPending.length || '');
  $('#admin-reports-n').textContent = adminReports.length || '';
}
A.adminTab = el => {
  if (!el) return;
  adminTab = el.dataset.tab;
  $$('#admin-tabs .chip').forEach(c => c.classList.toggle('active', c === el));
  el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  renderAdmin();
};
/* Une fois par appareil admin : déplace les emails encore présents dans les profils publics vers private/{uid} */
async function migrateEmails() {
  if (lsGet('cu_mig_emails_v1', false)) return;
  try {
    if (S.isAdmin && S.email && isAdminEmail(S.email)) db.collection('admins').doc(S.uid).set({ name: S.name, addedAt: TS() }, { merge: true }).catch(() => {});
    const snap = await db.collection('players').get();
    const todo = snap.docs.filter(d => d.data().email);
    for (let i = 0; i < todo.length; i += 200) {
      const b = db.batch();
      todo.slice(i, i + 200).forEach(d => { b.set(db.collection('private').doc(d.id), { email: d.data().email, updatedAt: TS() }, { merge: true }); b.update(d.ref, { email: FV.delete() }); });
      await b.commit();
    }
    lsSet('cu_mig_emails_v1', true);
    if (todo.length) toast(`${plural(todo.length, 'email')} mis à l'abri (profils publics nettoyés)`, '🔒');
  } catch (e) { console.warn('migration emails', e); }
}
setTimeout(() => S.isAdmin && migrateEmails(), 4000);
function renderAdmin() {
  if (!S.isAdmin) return;
  const body = $('#admin-body');
  body.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  ({ ai: adminAI, dash: adminDash, pending: adminPendingView, courts: adminCourts, players: adminPlayers, reports: adminReportsView, posts: adminPosts, matches: adminMatches, logs: adminLogs }[adminTab] || adminDash)(body);
}
VIEW_HOOKS.admin = renderAdmin;
const failBox = e => `<div class="empty"><div class="empty-ico">🔒</div><b>Lecture refusée</b>${esc(e.message)}<br><small>Vérifie les règles Firestore (fichier firestore.rules fourni).</small></div>`;

/* ───────── Vue d'ensemble ───────── */
async function adminDash(body) {
  try {
    const countOf = async q => { try { if (typeof q.count === 'function') return (await q.count().get()).data().count; } catch (e) {} return null; };
    const [players, courtsN, matchesSnap, feed] = await Promise.all([
      db.collection('players').get(), countOf(db.collection('terrains')),
      db.collection('matches').get(), db.collection('feed').orderBy('createdAt', 'desc').limit(300).get()
    ]);
    const ps = players.docs.map(d => d.data());
    const online = ps.filter(isOnline).length, banned = ps.filter(p => p.banned).length;
    const week = Date.now() - 7 * 864e5;
    const posts7 = feed.docs.filter(d => (toDate(d.data().createdAt) || 0) > week).length;
    const activeMatches = matchesSnap.docs.filter(d => !matchExpired(d.data())).length;
    // inscriptions des 7 derniers jours
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
    const counts = days.map(d => ps.filter(p => { const c = toDate(p.createdAt); return c && c >= d && c < new Date(d.getTime() + 864e5); }).length);
    const max = Math.max(1, ...counts);
    body.innerHTML = `<div class="kpis">
        <div class="kpi" data-act="adminGoTab" data-tab="players"><b>${players.size}</b><span>Joueurs inscrits</span></div>
        <div class="kpi good"><b>${online}</b><span>En ligne maintenant</span></div>
        <div class="kpi ${adminPending.length ? 'warn' : ''}" data-act="adminGoTab" data-tab="pending"><b>${adminPending.length}</b><span>Terrains à valider</span></div>
        <div class="kpi ${adminReports.length ? 'bad' : ''}" data-act="adminGoTab" data-tab="reports"><b>${adminReports.length}</b><span>Signalements ouverts</span></div>
        <div class="kpi" data-act="adminGoTab" data-tab="courts"><b>${courtsN == null ? '15 000+' : courtsN.toLocaleString('fr-FR')}</b><span>Terrains en ligne</span></div>
        <div class="kpi" data-act="adminGoTab" data-tab="matches"><b>${activeMatches}</b><span>Matchs à venir</span></div>
        <div class="kpi" data-act="adminGoTab" data-tab="posts"><b>${posts7}</b><span>Publications (7 jours)</span></div>
        <div class="kpi ${banned ? 'bad' : ''}"><b>${banned}</b><span>Comptes suspendus</span></div>
      </div>
      <div class="adm-section">Inscriptions des 7 derniers jours</div>
      <div class="bars">${days.map((d, i) => `<div class="bar-row"><span>${d.toLocaleDateString('fr-FR', { weekday: 'short' })}</span><div><i style="width:${counts[i] / max * 100}%"></i></div><b>${counts[i]}</b></div>`).join('')}</div>
      <div class="adm-section">Actions rapides</div>
      <div class="adm-quick">
        <button class="btn btn-ball" data-act="adminBroadcast"><i class="fa-solid fa-bullhorn"></i> Annonce</button>
        <button class="btn btn-ghost" data-act="adminAddAdmin"><i class="fa-solid fa-user-shield"></i> Ajouter un admin</button>
        <button class="btn btn-ghost" data-act="adminMedia"><i class="fa-solid fa-cloud-arrow-up"></i> Hébergement des vidéos</button>
        <button class="btn btn-ghost" data-act="adminGoTab" data-tab="ai"><i class="fa-solid fa-robot"></i> Assistant IA</button>
        <button class="btn btn-ghost" data-act="openRenamer"><i class="fa-solid fa-wand-magic-sparkles"></i> Renommer les terrains</button>
      </div>
      <p style="color:var(--faint);font-size:12.5px;padding:16px">Connecté en administrateur : ${esc(S.email)}</p>`;
  } catch (e) { body.innerHTML = failBox(e); }
}
A.adminGoTab = el => A.adminTab($(`#admin-tabs [data-tab="${el.dataset.tab}"]`));

/* Hébergement des vidéos : Firebase Storage exige le forfait Blaze depuis février 2026.
   En attendant, on peut brancher Cloudinary (offre gratuite) avec un « upload preset » non signé. */
A.adminMedia = async () => {
  const cfg = await loadMediaCfg().then(c => c || {}).catch(() => ({}));
  let probe = '…';
  const sh = sheet({
    title: 'Hébergement des vidéos',
    body: `<div class="adm-note" id="am-state"><b>Firebase Storage</b> : vérification…</div>
      <p style="color:var(--muted);font-size:14px;margin:12px 0">Les shorts, stories vidéo et sons importés ont besoin d'un hébergeur de fichiers.
      La solution conseillée est de passer le projet Firebase au <b>forfait Blaze</b> (paiement à l'usage, avec la même part gratuite).
      Sinon, tu peux brancher <b>Cloudinary</b> (offre gratuite, 25 crédits par mois) :</p>
      <ol style="color:var(--muted);font-size:14px;padding-left:20px;display:flex;flex-direction:column;gap:4px;margin-bottom:14px">
        <li>Crée un compte sur cloudinary.com</li>
        <li>Settings → Upload → Add upload preset → Signing mode : <b>Unsigned</b></li>
        <li>Copie ici le <i>Cloud name</i> et le nom du preset</li></ol>
      <label class="field"><span>Cloud name</span><input id="am-cloud" value="${esc(cfg.cloud || '')}" autocomplete="off" placeholder="ex. dxyz123"></label>
      <label class="field"><span>Upload preset (non signé)</span><input id="am-preset" value="${esc(cfg.preset || '')}" autocomplete="off" placeholder="ex. courtup_unsigned"></label>`,
    foot: `<button class="btn btn-ghost" id="am-off">Désactiver</button><button class="btn btn-ball" id="am-save">Enregistrer</button>`
  });
  // test d'écriture minuscule dans Storage (supprimé aussitôt)
  (async () => {
    const st = $('#am-state', sh.el);
    if (!storage) { st.innerHTML = '<b>Firebase Storage</b> : non initialisé'; return; }
    try {
      const ref = storage.ref(`stories/${S.uid}_probe_${Date.now()}.png`);
      await ref.put(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), { contentType: 'image/png' });
      ref.delete().catch(() => {});
      st.innerHTML = '<b style="color:#30D158">Firebase Storage fonctionne</b> : les vidéos passent directement par Firebase.';
    } catch (e) {
      st.innerHTML = isBillingErr(e)
        ? '<b style="color:#FF453A">Firebase Storage est désactivé</b> : le projet est sur le forfait gratuit Spark. Passe au forfait Blaze ou branche Cloudinary ci-dessous.'
        : `<b style="color:#FF9F0A">Firebase Storage refuse l'envoi</b> : ${esc(e.code || e.message || '')}`;
    }
  })();
  const save = async data => {
    try { await db.collection('config').doc('media').set(data); MEDIA_CFG = data; storageDown = false; sh.close(); toast('Réglage enregistré', '☁️'); }
    catch (e) { toastErr('Enregistrement impossible', e); }
  };
  $('#am-save', sh.el).addEventListener('click', () => {
    const cloud = $('#am-cloud', sh.el).value.trim(), preset = $('#am-preset', sh.el).value.trim();
    if (!/^[a-z0-9_-]{2,60}$/i.test(cloud) || !/^[a-z0-9_-]{2,80}$/i.test(preset)) return toast('Cloud name ou preset invalide', '⚠️', 'err');
    save({ cloud, preset, updatedAt: TS() });
  });
  $('#am-off', sh.el).addEventListener('click', () => save({ cloud: '', preset: '', updatedAt: TS() }));
};
A.adminBroadcast = async () => {
  const sh = sheet({
    title: 'Annonce à tous les joueurs',
    body: `<p style="color:var(--muted);margin-bottom:12px">Chaque joueur reçoit une notification.</p><label class="field"><span>Message</span><textarea id="bc-text" maxlength="300" placeholder="Tournoi 3v3 samedi au City Stade, inscriptions ouvertes !"></textarea></label>`,
    foot: `<button class="btn btn-ball" id="bc-send"><i class="fa-solid fa-bullhorn"></i> Envoyer l'annonce</button>`
  });
  $('#bc-send', sh.el).addEventListener('click', async e => {
    const text = $('#bc-text', sh.el).value.trim(); if (!text) return toast('Écris un message', '✍️');
    btnBusy(e.currentTarget, true, 'Envoi…');
    try {
      const snap = await db.collection('players').get();
      const ids = snap.docs.map(d => d.id).filter(id => id !== S.uid);
      for (let i = 0; i < ids.length; i += 10) {
        const b = db.batch();
        ids.slice(i, i + 10).forEach(id => b.set(db.collection('notifications').doc(), { toId: id, fromId: 'system', fromName: 'CourtUp', fromAvatar: '', type: 'broadcast', title: 'Annonce', body: text, read: false, seen: false, createdAt: TS() }));
        await b.commit();
      }
      logAction('Annonce envoyée à ' + ids.length + ' joueurs', '📢');
      sh.close(); toast(`Annonce envoyée à ${ids.length} joueurs`, '📢');
    } catch (err) { btnBusy(e.currentTarget, false); toastErr('Envoi impossible', err); }
  });
};
A.adminAddAdmin = async () => {
  const email = await promptBox('Ajouter un administrateur', { text: "Email du compte CourtUp à promouvoir.", type: 'email', placeholder: 'joueur@exemple.fr', okText: 'Promouvoir', required: true });
  if (!email) return;
  try {
    const s = await db.collection('private').where('email', '==', email.trim()).limit(1).get();
    if (s.empty) return toast('Aucun joueur avec cet email', '⚠️', 'err');
    const d = await db.collection('players').doc(s.docs[0].id).get();
    if (!d.exists) return toast('Aucun joueur avec cet email', '⚠️', 'err');
    await db.collection('admins').doc(d.id).set({ name: d.data().name || '', addedBy: S.uid, addedAt: TS() });
    logAction('Admin ajouté : ' + (d.data().name || email), '🛡️');
    toast((d.data().name || email) + ' est maintenant admin', '🛡️');
  } catch (e) { toastErr('Promotion impossible', e); }
};

/* ───────── Terrains à valider ───────── */
function courtCardHTML(t, pending) {
  const img = safeUrl(t.imageUrl);
  return `<div class="adm-card">
    ${img ? `<div class="adm-img"><img src="${esc(img)}" alt="" data-act="zoom" data-url="${esc(img)}"></div>` : ''}
    <div class="row">${avatar(t.addedByName, t.addedByAvatar, t.addedBy)}<div class="row-main"><b>${esc(t.name || 'Sans nom')}</b><small>Par ${esc(t.addedByName || '?')}, ${relTime(t.createdAt)}</small></div></div>
    <div class="court-tags" style="margin:10px 0 0">${[t.type, t.sol, t.etat, t.panneau, t.arceau, t.parking].filter(Boolean).map(v => `<span class="tag">${esc(v)}</span>`).join('')}</div>
    <div class="adm-actions">
      ${pending ? `<button class="btn btn-green btn-sm" data-act="adminApprove" data-id="${esc(t.id)}"><i class="fa-solid fa-check"></i> Valider</button>
        <button class="btn btn-danger btn-sm" data-act="adminReject" data-id="${esc(t.id)}"><i class="fa-solid fa-xmark"></i> Refuser</button>` : ''}
      <button class="btn btn-ghost btn-sm" data-act="adminEditCourt" data-id="${esc(t.id)}" data-col="${pending ? 'terrains_pending' : 'terrains'}"><i class="fa-solid fa-pen"></i> Modifier</button>
      <button class="btn btn-ghost btn-sm" data-act="adminLocate" data-lat="${esc(t.lat)}" data-lng="${esc(t.lng)}" data-id="${pending ? '' : t.id}"><i class="fa-solid fa-map-location-dot"></i> Carte</button>
      ${pending ? '' : `<button class="btn btn-danger btn-sm" data-act="adminDeleteCourt" data-id="${esc(t.id)}"><i class="fa-solid fa-trash"></i></button>`}
    </div></div>`;
}
function adminPendingView(body) {
  body.innerHTML = adminPending.length ? `<p style="color:var(--muted);padding:0 16px 12px">${plural(adminPending.length, 'terrain proposé', 'terrains proposés')} par les joueurs.</p>` + adminPending.map(t => courtCardHTML(t, true)).join('')
    : `<div class="empty"><div class="empty-ico">✅</div><b>Tout est validé</b>Les nouveaux terrains proposés apparaîtront ici.</div>`;
}
A.adminLocate = el => {
  go('map');
  setTimeout(() => {
    map.flyTo([+el.dataset.lat, +el.dataset.lng], 17, { duration: .8 });
    if (el.dataset.id) openCourt(el.dataset.id);
    else L.popup().setLatLng([+el.dataset.lat, +el.dataset.lng]).setContent('<b>Terrain en attente</b>').openOn(map);
  }, 350);
};
A.adminApprove = async el => {
  const t = adminPending.find(x => x.id === el.dataset.id); if (!t) return;
  btnBusy(el, true);
  try {
    const { id, status, ...data } = t;
    const ref = await db.collection('terrains').add({ ...data, ratings: data.ratings || {}, status: 'approved', approvedBy: S.uid, approvedAt: TS(), createdAt: data.createdAt || TS() }); dropCourtCache();
    await db.collection('terrains_pending').doc(t.id).update({ status: 'approved', approvedId: ref.id, reviewedBy: S.uid, reviewedAt: TS() });
    notify(t.addedBy, { type: 'match', title: 'Terrain validé', body: `« ${t.name} » est maintenant sur la carte. Merci !`, courtId: ref.id });
    logAction('Terrain validé : ' + t.name, '✅');
    toast('Terrain validé et publié', '✅');
  } catch (e) { btnBusy(el, false); toastErr('Validation impossible', e); }
};
A.adminReject = async el => {
  const t = adminPending.find(x => x.id === el.dataset.id); if (!t) return;
  const reason = await promptBox('Refuser « ' + (t.name || '') + ' » ?', { text: 'Le joueur sera prévenu. Motif (facultatif) :', placeholder: 'Doublon, emplacement incorrect…', okText: 'Refuser' });
  if (reason === null && !(await confirmBox('Refuser sans motif ?', '', 'Refuser'))) return;
  try {
    await db.collection('terrains_pending').doc(t.id).update({ status: 'rejected', rejectReason: reason || '', reviewedBy: S.uid, reviewedAt: TS() });
    notify(t.addedBy, { type: 'warning', title: 'Terrain refusé', body: `« ${t.name} » n'a pas été retenu${reason ? ' : ' + reason : ''}.` });
    logAction('Terrain refusé : ' + t.name, '❌');
    toast('Terrain refusé', '🗑️');
  } catch (e) { toastErr('Refus impossible', e); }
};

/* ───────── Terrains en ligne ───────── */
async function adminCourts(body) {
  body.innerHTML = `<label class="search-field sf-pad"><i class="fa-solid fa-magnifying-glass"></i><input id="adm-court-q" placeholder="Nom du terrain (début du nom)"></label>
    <p class="muted-sm" style="padding:0 16px 10px">Sans recherche : les 40 derniers terrains ajoutés (hors import OpenStreetMap). Pour un terrain précis, ouvre-le aussi depuis la carte.</p>
    <div style="padding:0 16px 12px"><button class="btn btn-ball btn-sm" data-act="openRenamer"><i class="fa-solid fa-wand-magic-sparkles"></i> Renommer les terrains</button> <button class="btn btn-ghost btn-sm" data-act="openCleanup"><i class="fa-solid fa-broom"></i> Nettoyer la base</button></div><div id="adm-courts"><div class="skeleton"></div></div>`;
  let recent = [];
  try {
    const s = await db.collection('terrains').orderBy('createdAt', 'desc').limit(120).get();
    s.forEach(d => upsertCourt(d.id, d.data()));
    recent = s.docs.map(d => courtMap.get(d.id)).filter(t => t && t.addedBy !== 'osm_import').slice(0, 40);
  } catch (e) { $('#adm-courts').innerHTML = failBox(e); return; }
  const draw = async () => {
    const q = ($('#adm-court-q').value || '').trim();
    const list = q.length >= 2 ? await searchCourtsByName(q) : recent;
    $('#adm-courts').innerHTML = list.length ? list.slice(0, 60).map(t => courtCardHTML(t, false)).join('') : `<div class="empty">Aucun terrain${q ? ' dont le nom commence par « ' + esc(q) + ' »' : ''}</div>`;
  };
  $('#adm-court-q').addEventListener('input', debounce(draw, 350)); draw();
}
/* ───────── Nettoyage : terrains de test et doublons ───────── */
function looksJunk(t) {
  const n = (t.name || '').trim();
  if (!n) return true;
  if (/^(test|essai|tmp|aaa|xxx|azer|qwer|asdf)/i.test(n)) return true;
  if (/\s/.test(n) || n.length > 14) return false;                        // les vrais noms ont souvent plusieurs mots
  const w = n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!/^[a-z]+$/.test(w)) return false;
  const vowels = (w.match(/[aeiouy]/g) || []).length;
  return vowels / w.length < .25 || /[^aeiouy]{4,}/.test(w);                // « fvdsvf », « oiecjnsc »
}
A.openCleanup = async () => {
  const sh = sheet({ title: 'Nettoyer la base', full: true, body: `<p class="muted-sm" style="font-weight:500;margin-bottom:12px">Recherche dans les terrains chargés (zones parcourues sur la carte et renommeur) : noms de test ou sans sens, et doublons à moins de 25 m l'un de l'autre. Coche ce qu'il faut supprimer.</p><div id="cl-list"><div class="skeleton"></div></div>`, foot: `<button class="btn btn-danger" id="cl-go" disabled><i class="fa-solid fa-trash"></i> Supprimer la sélection</button>` });
  const all = [...courtMap.values()];
  const junk = all.filter(looksJunk);
  // doublons : grille de ~25 m, on garde le mieux renseigné (photos, avis, nom)
  const cell = t => Math.round(t.lat / .00025) + ':' + Math.round(t.lng / .00035), groups = new Map();
  all.forEach(t => { const k = cell(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const score = t => (t.photos || []).length * 3 + Object.keys(t.ratings || {}).length * 2 + (isGeneric(t) ? 0 : 2) + (t.addedBy && t.addedBy !== 'osm_import' ? 1 : 0);
  const dups = [];
  groups.forEach(g => { if (g.length > 1) { g.sort((a, b) => score(b) - score(a)); g.slice(1).forEach(t => dups.push([t, g[0]])); } });
  const row = (t, why) => `<label class="cl-row"><input type="checkbox" value="${esc(t.id)}" checked><div><b>${esc(t.name || 'Sans nom')}</b><small>${esc(why)}</small></div><button class="btn btn-ghost btn-xs" data-cl-open="${esc(t.id)}">Voir</button></label>`;
  $('#cl-list', sh.el).innerHTML = (junk.length || dups.length) ? `
    ${junk.length ? `<div class="onb-label">Noms de test ou sans sens (${junk.length})</div>${junk.map(t => row(t, [t.city, t.addedByName ? 'ajouté par ' + t.addedByName : ''].filter(Boolean).join(' · ') || 'Nom suspect')).join('')}` : ''}
    ${dups.length ? `<div class="onb-label">Doublons (${dups.length})</div>${dups.map(([t, keep]) => row(t, 'Doublon de « ' + (keep.name || 'terrain') + ' » (conservé)')).join('')}` : ''}`
    : `<div class="empty"><div class="empty-ico">✨</div><b>Rien à nettoyer</b>Parcours d'autres zones de la carte pour en charger davantage.</div>`;
  const upd = () => { const n = $$('#cl-list input:checked', sh.el).length; const b = $('#cl-go', sh.el); b.disabled = !n; b.innerHTML = `<i class="fa-solid fa-trash"></i> Supprimer ${plural(n, 'terrain')}`; };
  sh.body.addEventListener('change', upd); upd();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-cl-open]'); if (b) { e.preventDefault(); openCourtById(b.dataset.clOpen); } });
  $('#cl-go', sh.el).addEventListener('click', async e => {
    const ids = $$('#cl-list input:checked', sh.el).map(x => x.value);
    if (!await confirmBox(`Supprimer ${plural(ids.length, 'terrain')} ?`, 'Ils disparaissent de la carte pour tout le monde. Action définitive.', 'Supprimer')) return;
    const btn = e.currentTarget; btnBusy(btn, true, 'Suppression…');
    try {
      for (let i = 0; i < ids.length; i += 400) { const b = db.batch(); ids.slice(i, i + 400).forEach(id => b.delete(db.collection('terrains').doc(id))); await b.commit(); } dropCourtCache();
      ids.forEach(id => courtMap.delete(id)); syncCourts();
      logAction(`Nettoyage : ${ids.length} terrains supprimés`, '🧹'); toast(`${plural(ids.length, 'terrain')} supprimé${ids.length > 1 ? 's' : ''}`, '🧹'); sh.close();
    } catch (err) { btnBusy(btn, false); toastErr('Suppression impossible', err); }
  });
};
A.adminDeleteCourt = async el => {
  const t = courtMap.get(el.dataset.id) || {};
  if (!await confirmBox('Supprimer « ' + (t.name || 'ce terrain') + ' » ?', 'Il disparaît de la carte pour tout le monde.', 'Supprimer')) return;
  try {
    await db.collection('terrains').doc(el.dataset.id).delete();
    courtMap.delete(el.dataset.id); syncCourts();
    if (courtSheet) courtSheet.close();
    logAction('Terrain supprimé : ' + (t.name || el.dataset.id), '🗑️');
    toast('Terrain supprimé', '🗑️');
    if (S.view === 'admin') renderAdmin();
  } catch (e) { toastErr('Suppression impossible', e); }
};
A.adminEditCourt = async el => {
  const col = el.dataset.col || 'terrains';
  const snap = await db.collection(col).doc(el.dataset.id).get().catch(() => null);
  if (!snap || !snap.exists) return toast('Terrain introuvable', '⚠️');
  const t = { id: snap.id, ...snap.data() };
  let newImage = null;
  const sel = (k, label) => `<label class="field"><span>${label}</span><select id="ec-${k}">${COURT_OPTS[k].map(v => `<option ${t[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  const sh = sheet({
    title: 'Modifier le terrain',
    body: `<div class="img-drop ${safeUrl(t.imageUrl) ? 'has' : ''}" id="ec-img" style="${safeUrl(t.imageUrl) ? `background-image:url('${esc(safeUrl(t.imageUrl))}')` : ''}"><i class="fa-solid fa-camera"></i> Changer la photo</div>
      <label class="field"><span>Ou URL d'image</span><input id="ec-url" type="url" placeholder="https://…" value="${/^https?:/.test(t.imageUrl || '') ? esc(t.imageUrl) : ''}"></label>
      <label class="field"><span>Nom</span><input id="ec-name" maxlength="60" value="${esc(t.name || '')}"></label>
      <div class="field-row">${sel('type', 'Type')}${sel('etat', 'État')}</div>
      <div class="field-row">${sel('sol', 'Sol')}${sel('parking', 'Parking')}</div>
      <div class="field-row">${sel('panneau', 'Panneau')}${sel('arceau', 'Arceau')}</div>
      ${col === 'terrains' ? `<button class="btn btn-ghost btn-sm" id="ec-reset-rating"><i class="fa-solid fa-star-half-stroke"></i> Remettre les notes à zéro</button>` : ''}`,
    foot: `<button class="btn btn-ball" id="ec-save">Enregistrer</button>`
  });
  const q = s => $(s, sh.el);
  q('#ec-img').addEventListener('click', async () => {
    const [f] = await pickFile('image/*'); if (!f) return;
    newImage = f; q('#ec-img').style.backgroundImage = `url(${URL.createObjectURL(f)})`; q('#ec-img').classList.add('has'); q('#ec-url').value = '';
  });
  q('#ec-url').addEventListener('change', () => { const u = safeUrl(q('#ec-url').value); if (u) { newImage = null; q('#ec-img').style.backgroundImage = `url('${u}')`; q('#ec-img').classList.add('has'); } });
  let resetRatings = false;
  if (q('#ec-reset-rating')) q('#ec-reset-rating').addEventListener('click', e => { resetRatings = !resetRatings; e.currentTarget.classList.toggle('btn-danger', resetRatings); toast(resetRatings ? 'Les notes seront effacées' : 'Notes conservées', 'ℹ️'); });
  q('#ec-save').addEventListener('click', async e => {
    const name = q('#ec-name').value.trim(); if (name.length < 2) return toast('Nom trop court', '✍️');
    btnBusy(e.currentTarget, true, 'Enregistrement…');
    try {
      const upd = { name }; ['type', 'etat', 'sol', 'parking', 'panneau', 'arceau'].forEach(k => upd[k] = q('#ec-' + k).value);
      if (newImage) upd.imageUrl = (await uploadMedia(newImage, 'courts')).url;
      else if (q('#ec-url').value.trim()) { const u = safeUrl(q('#ec-url').value); if (!u) throw new Error("L'URL de l'image n'est pas valide"); upd.imageUrl = u; }
      if (resetRatings) upd.ratings = {};
      await db.collection(col).doc(t.id).update(upd);
      logAction('Terrain modifié : ' + name, '✏️');
      sh.close(); toast('Terrain mis à jour', '✅');
      if (S.view === 'admin') renderAdmin();
    } catch (err) { btnBusy(e.currentTarget, false); toastErr(err.message || 'Enregistrement impossible', err); }
  });
};

/* ───────── Joueurs ───────── */
async function adminPlayers(body) {
  try {
    const snap = await db.collection('players').get();
    const admins = await db.collection('admins').get().catch(() => null);
    const adminIds = new Set(admins ? admins.docs.map(d => d.id) : []);
    const emails = await privateEmails();
    const all = snap.docs.map(d => ({ id: d.id, ...d.data() })).map(p => ({ ...p, email: emails.get(p.id) || p.email || '' })).map(p => ({ ...p, _admin: adminIds.has(p.id) || isAdminEmail(p.email) }))
      .sort((a, b) => (toDate(b.lastSeen) || 0) - (toDate(a.lastSeen) || 0));
    body.innerHTML = `<label class="search-field"><i class="fa-solid fa-magnifying-glass"></i><input id="adm-p-q" placeholder="Nom, email ou ville"></label>
      <div class="chips chips-inline"><button class="chip active" data-pf="all">Tous (${all.length})</button><button class="chip" data-pf="online">En ligne</button><button class="chip" data-pf="banned">Suspendus</button><button class="chip" data-pf="warned">Avertis</button><button class="chip" data-pf="admin">Admins</button></div>
      <div id="adm-players"></div>`;
    let f = 'all';
    const draw = () => {
      const q = ($('#adm-p-q').value || '').toLowerCase();
      let list = all.filter(p => !q || [p.name, p.email, p.city].some(v => (v || '').toLowerCase().includes(q)));
      if (f === 'online') list = list.filter(isOnline);
      if (f === 'banned') list = list.filter(p => p.banned);
      if (f === 'warned') list = list.filter(p => p.warnings > 0);
      if (f === 'admin') list = list.filter(p => p._admin);
      $('#adm-players').innerHTML = list.length ? list.slice(0, 120).map(p => `<div class="adm-card ${p.banned ? 'banned-row' : ''}"><div class="row" data-act="adminPlayer" data-id="${esc(p.id)}" style="cursor:pointer">
        <span class="av-wrap">${avatar(p.name, p.avatarUrl, p.id)}${isOnline(p) ? '<i class="online-dot"></i>' : ''}</span>
        <div class="row-main"><b>${esc(p.name || 'Sans pseudo')} ${p._admin ? '<span class="badge-ia" style="background:rgba(255,77,94,.15);color:var(--red)">Admin</span>' : ''}</b><small>${esc(p.email || 'sans email')}</small>
        <small>${p.xp || 0} XP${p.warnings ? `, ${plural(p.warnings, 'avertissement')}` : ''}${p.banned ? ', suspendu' : ''}${toDate(p.lastSeen) ? ', vu ' + relTime(p.lastSeen) : ''}</small></div><i class="fa-solid fa-chevron-right" style="color:var(--faint)"></i></div></div>`).join('')
        : `<div class="empty">Aucun joueur</div>`;
    };
    $('#adm-p-q').addEventListener('input', debounce(draw, 150));
    body.querySelector('.chips').addEventListener('click', e => { const c = e.target.closest('[data-pf]'); if (!c) return; f = c.dataset.pf; $$('[data-pf]', body).forEach(x => x.classList.toggle('active', x === c)); draw(); });
    draw();
  } catch (e) { body.innerHTML = failBox(e); }
}
A.adminPlayer = el => adminPlayerActions(el.dataset.id);
async function adminPlayerActions(pid) {
  const d = await db.collection('players').doc(pid).get().catch(() => null);
  const p = d && d.exists ? { id: pid, ...d.data() } : { id: pid, name: 'Joueur' };
  const adm = await db.collection('admins').doc(pid).get().catch(() => null);
  const isAdm = !!(adm && adm.exists);
  const self = pid === S.uid;
  const items = [
    ['view', 'var(--court)', 'fa-user', 'Voir le profil'],
    ['dm', 'var(--green)', 'fa-comment', 'Envoyer un message'],
    ...(self ? [] : [
      ['warn', 'var(--yellow)', 'fa-triangle-exclamation', `Avertir${p.warnings ? ` (${p.warnings} déjà)` : ''}`],
      p.banned ? ['unban', 'var(--green)', 'fa-unlock', 'Lever la suspension'] : ['ban', 'var(--red)', 'fa-ban', 'Suspendre le compte'],
      ['xp', '#6C7BFF', 'fa-bolt', "Remettre l'XP à zéro"],
      ['posts', '#14B8C4', 'fa-broom', 'Supprimer toutes ses publications'],
      isAdm ? ['unadmin', 'var(--faint)', 'fa-user-shield', 'Retirer les droits admin'] : ['admin', '#B65CFF', 'fa-user-shield', 'Nommer administrateur'],
      ['delete', 'var(--red)', 'fa-skull', 'Supprimer le profil']
    ])
  ];
  const sh = sheet({
    title: p.name || 'Joueur',
    body: `<div class="row" style="padding:0 0 14px;cursor:default">${avatar(p.name, p.avatarUrl, pid)}<div class="row-main"><b>${esc(p.name || '')}</b><small>${esc(p.email || '')}</small><small>${p.xp || 0} XP, inscrit ${relTime(p.createdAt) || '?'}</small></div></div>
      <div class="menu-list">${items.map(([k, c, i, l]) => `<button class="menu-item" data-k="${k}"><span class="mi" style="background:${c}"><i class="fa-solid ${i}"></i></span>${l}</button>`).join('')}</div>`
  });
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k; const ref = db.collection('players').doc(pid); const name = p.name || 'ce joueur';
    try {
      if (k === 'view') { sh.close(); openProfile(pid); }
      if (k === 'dm') { sh.close(); openChat(pid, p.name, p.avatarUrl); }
      if (k === 'warn') {
        const msg = await promptBox('Avertir ' + name, { text: 'Message envoyé au joueur :', multiline: true, value: 'Merci de respecter les règles de la communauté CourtUp.', okText: 'Envoyer', required: true });
        if (!msg) return;
        await ref.set({ warnings: FV.increment(1), lastWarning: msg, lastWarningAt: TS() }, { merge: true });
        await db.collection('notifications').add({ toId: pid, fromId: 'system', fromName: 'Modération', type: 'warning', title: 'Avertissement', body: msg, read: false, createdAt: TS() });
        logAction('Avertissement : ' + name, '⚠️'); toast(name + ' a été averti', '⚠️');
      }
      if (k === 'ban') {
        if (!await confirmBox('Suspendre ' + name + ' ?', "Il ne pourra plus se connecter tant que la suspension n'est pas levée.", 'Suspendre')) return;
        await ref.set({ banned: true, bannedAt: TS(), bannedBy: S.uid, online: false }, { merge: true });
        logAction('Compte suspendu : ' + name, '🚫'); toast(name + ' est suspendu', '🚫');
      }
      if (k === 'unban') { await ref.set({ banned: false }, { merge: true }); logAction('Suspension levée : ' + name, '✅'); toast('Suspension levée', '✅'); }
      if (k === 'xp') {
        if (!await confirmBox("Remettre l'XP de " + name + ' à zéro ?', '', 'Remettre à zéro')) return;
        await ref.set({ xp: 0 }, { merge: true }); await db.collection('userStats').doc(pid).set({ xp: 0 }, { merge: true });
        logAction('XP remis à zéro : ' + name, '⚡'); toast('XP remis à zéro', '⚡');
      }
      if (k === 'posts') {
        if (!await confirmBox('Supprimer toutes les publications de ' + name + ' ?', 'Action définitive.', 'Tout supprimer')) return;
        const s = await db.collection('feed').where('authorId', '==', pid).get();
        const bt = db.batch(); s.docs.slice(0, 450).forEach(x => bt.delete(x.ref)); await bt.commit();
        logAction(`${s.size} publications supprimées (${name})`, '🧹'); toast(plural(s.size, 'publication supprimée', 'publications supprimées'), '🧹');
      }
      if (k === 'admin') {
        if (!await confirmBox('Nommer ' + name + ' administrateur ?', 'Il aura accès à toute la modération.', 'Confirmer', false)) return;
        await db.collection('admins').doc(pid).set({ name: p.name || '', addedBy: S.uid, addedAt: TS() });
        logAction('Admin ajouté : ' + name, '🛡️'); toast(name + ' est admin', '🛡️');
      }
      if (k === 'unadmin') { await db.collection('admins').doc(pid).delete(); logAction('Admin retiré : ' + name, '🛡️'); toast('Droits admin retirés', '🛡️'); }
      if (k === 'delete') {
        if (!await confirmBox('Supprimer le profil de ' + name + ' ?', "Le profil et les stats sont effacés. Pour bloquer la connexion, suspends plutôt le compte.", 'Supprimer')) return;
        await ref.delete(); await db.collection('userStats').doc(pid).delete().catch(() => {});
        logAction('Profil supprimé : ' + name, '💀'); toast('Profil supprimé', '🗑️');
      }
      if (!['view', 'dm'].includes(k)) { sh.close(); if (S.view === 'admin' && adminTab === 'players') renderAdmin(); }
    } catch (err) { toastErr('Action impossible', err); }
  });
}
window.adminPlayerActions = adminPlayerActions;

/* ───────── Signalements ───────── */
const REPORT_ICO = { player: '👤', post: '📝', court: '📍', story: '📸', chat: '💬', media: '🖼️', media_auto: '🛡️' };
function adminReportsView(body) {
  if (!adminReports.length) { body.innerHTML = `<div class="empty"><div class="empty-ico">🛡️</div><b>Aucun signalement ouvert</b>La communauté se tient bien.</div>`; return; }
  body.innerHTML = adminReports.map(r => `<div class="adm-card">
    <div style="display:flex;gap:10px;align-items:flex-start"><span style="font-size:26px">${REPORT_ICO[r.type] || '🚩'}</span>
      <div style="flex:1;min-width:0"><b>${esc(r.reason || 'Signalement')}</b>
        <div style="color:var(--muted);font-size:13.5px">Concerne ${esc(r.targetName || r.targetId || '?')}, signalé par ${esc(r.reporterName || '?')} ${relTime(r.createdAt)}</div>
        ${r.details ? `<p style="margin-top:6px;font-size:14px">${esc(r.details)}</p>` : ''}
        ${r.preview ? `<p style="margin-top:6px;font-size:14px;padding:8px 10px;border-radius:10px;background:var(--surface-2)">${esc(r.preview)}</p>` : ''}
        ${r.mediaUrl && safeUrl(r.mediaUrl) ? (r.mediaType === 'video' ? `<video class="adm-media" src="${esc(safeUrl(r.mediaUrl))}#t=0.1" preload="metadata" data-toggle="show"></video>` : `<img class="adm-media" src="${esc(safeUrl(r.mediaUrl))}" alt="" data-toggle="show">`) + '<div style="font-size:11.5px;color:var(--faint)">Flouté : touche pour afficher</div>' : ''}</div></div>
    <div class="adm-actions">
      <button class="btn btn-ghost btn-sm" data-act="reportView" data-id="${esc(r.id)}"><i class="fa-solid fa-eye"></i> Voir</button>
      ${r.type === 'post' ? `<button class="btn btn-danger btn-sm" data-act="reportDeletePost" data-id="${esc(r.id)}"><i class="fa-solid fa-trash"></i> Supprimer le post</button>` : ''}
      ${r.msgPath ? `<button class="btn btn-danger btn-sm" data-act="reportDeleteMsg" data-id="${esc(r.id)}"><i class="fa-solid fa-trash"></i> Supprimer le message</button>` : ''}
      ${r.type === 'story' ? `<button class="btn btn-danger btn-sm" data-act="reportDeleteStory" data-id="${esc(r.id)}"><i class="fa-solid fa-trash"></i> Supprimer la story</button>` : ''}
      ${r.authorId || r.type === 'player' ? `<button class="btn btn-ghost btn-sm" data-act="reportUser" data-id="${esc(r.id)}"><i class="fa-solid fa-gavel"></i> Sanctionner</button>` : ''}
      <button class="btn btn-green btn-sm" data-act="reportResolve" data-id="${esc(r.id)}"><i class="fa-solid fa-check"></i> Traité</button>
    </div></div>`).join('');
}
const repById = id => adminReports.find(r => r.id === id) || {};
A.reportView = async el => {
  const r = repById(el.dataset.id);
  if (r.type === 'player') return openProfile(r.targetId);
  if (r.type === 'media' && r.mediaUrl) return r.mediaType === 'video' ? window.open(r.mediaUrl, '_blank', 'noopener') : lightbox(r.mediaUrl);
  if (r.type === 'media_auto') return openProfile(r.authorId);
  if (r.type === 'court') return openCourtById(r.targetId);
  if (r.type === 'chat') return openCourtChat(r.targetId, r.targetName, r.targetId.startsWith('match_'));
  if (r.type === 'post') { const d = await db.collection('feed').doc(r.postId || r.targetId).get().catch(() => null); if (d && d.exists) { postCache[d.id] = d.data(); A.openPostSheet({ dataset: { id: d.id } }); } else toast('Publication déjà supprimée', 'ℹ️'); return; }
  if (r.type === 'story') { const d = await db.collection('stories').doc(r.targetId).get().catch(() => null); if (d && d.exists) openStoryViewer([{ id: d.id, ...d.data() }]); else toast('Story expirée ou supprimée', 'ℹ️'); }
};
A.reportDeletePost = async el => {
  const r = repById(el.dataset.id);
  if (!await confirmBox('Supprimer cette publication ?', '', 'Supprimer')) return;
  try {
    await db.collection('feed').doc(r.postId || r.targetId).delete();
    await resolveReport(r, 'Publication supprimée');
  } catch (e) { toastErr('Suppression impossible', e); }
};
A.reportDeleteStory = async el => {
  const r = repById(el.dataset.id);
  try { await db.collection('stories').doc(r.targetId).delete(); await resolveReport(r, 'Story supprimée'); } catch (e) { toastErr('Suppression impossible', e); }
};
A.reportDeleteMsg = async el => {
  const r = repById(el.dataset.id);
  if (!/^(conversations|courtChats)\/[\w-]+\/messages\/[\w-]+$/.test(r.msgPath || '')) return toast('Message introuvable', 'ℹ️');
  try { await db.doc(r.msgPath).delete(); await resolveReport(r, 'Message supprimé'); } catch (e) { toastErr('Suppression impossible', e); }
};
A.reportUser = el => { const r = repById(el.dataset.id); adminPlayerActions(r.type === 'player' ? r.targetId : r.authorId); };
A.reportResolve = el => resolveReport(repById(el.dataset.id), 'Signalement traité');
async function resolveReport(r, label) {
  try {
    await db.collection('reports').doc(r.id).set({ status: 'resolved', resolvedBy: S.uid, resolvedAt: TS(), resolution: label }, { merge: true });
    if (r.reporterId) notify(r.reporterId, { type: 'broadcast', title: 'Signalement traité', body: `Merci ! Ton signalement concernant ${r.targetName || 'un contenu'} a été traité.` });
    logAction(label + ' (' + (r.reason || '') + ')', '🛡️'); toast(label, '✅');
  } catch (e) { toastErr('Action impossible', e); }
}

/* ───────── Publications ───────── */
async function adminPosts(body) {
  try {
    const snap = await db.collection('feed').orderBy('createdAt', 'desc').limit(100).get();
    if (snap.empty) { body.innerHTML = `<div class="empty">Aucune publication</div>`; return; }
    body.innerHTML = snap.docs.map(d => {
      const p = d.data(); postCache[d.id] = p; const m = mediaOf(p)[0];
      return `<div class="adm-card"><div class="row">${avatar(p.authorName, p.authorAvatar, p.authorId)}
        <div class="row-main"><b>${esc(p.authorName || 'Joueur')}</b><small>${esc((POST_TYPES[p.type] || POST_TYPES.general)[1] || 'Publication')} ${relTime(p.createdAt)}, ${Object.keys(p.likes || {}).length} j'aime</small></div>
        ${m && m.type === 'image' ? `<img src="${esc(safeUrl(m.url))}" alt="" style="width:52px;height:52px;border-radius:12px;object-fit:cover">` : m ? '<i class="fa-solid fa-film" style="font-size:22px;color:var(--faint)"></i>' : ''}</div>
        <p style="margin-top:8px;font-size:14px;color:var(--muted)">${esc((p.text || p.question || '').slice(0, 160))}</p>
        <div class="adm-actions"><button class="btn btn-ghost btn-sm" data-act="openPostSheet" data-id="${esc(d.id)}"><i class="fa-solid fa-eye"></i> Voir</button><button class="btn btn-danger btn-sm" data-act="adminDelPost" data-id="${esc(d.id)}"><i class="fa-solid fa-trash"></i> Supprimer</button><button class="btn btn-ghost btn-sm" data-act="adminPlayer" data-id="${esc(p.authorId)}"><i class="fa-solid fa-gavel"></i> Auteur</button></div></div>`;
    }).join('');
  } catch (e) { body.innerHTML = failBox(e); }
}
A.adminDelPost = async el => { await deletePost(el.dataset.id, postCache[el.dataset.id]); renderAdmin(); };

/* ───────── Matchs ───────── */
function adminMatches(body) {
  if (!matches.length) { body.innerHTML = `<div class="empty">Aucun match</div>`; return; }
  body.innerHTML = matches.map(m => `<div class="adm-card"><div class="row"><div class="match-format" style="width:46px;height:46px;font-size:14px">${esc(matchFormat(m))}</div>
    <div class="row-main"><b>${esc(m.title || 'Match')}</b><small>${esc(m.loc || '?')}, par ${esc(m.createdByName || '?')}</small><small>${esc(whenLabel(m))}, ${(m.playerIds || []).length} inscrits${matchExpired(m) ? ', terminé' : ''}</small></div>
    <button class="btn btn-danger btn-xs" data-act="adminDelMatch" data-id="${esc(m.id)}"><i class="fa-solid fa-trash"></i></button></div></div>`).join('');
}
A.adminDelMatch = async el => {
  const m = matches.find(x => x.id === el.dataset.id) || {};
  if (!await confirmBox('Supprimer « ' + (m.title || 'ce match') + ' » ?', '', 'Supprimer')) return;
  try { await db.collection('matches').doc(el.dataset.id).delete(); logAction('Match supprimé : ' + (m.title || ''), '🗑️'); toast('Match supprimé', '🗑️'); renderAdmin(); }
  catch (e) { toastErr('Suppression impossible', e); }
};

/* ───────── Journal ───────── */
async function adminLogs(body) {
  try {
    const snap = await db.collection('activity_logs').orderBy('createdAt', 'desc').limit(80).get();
    body.innerHTML = snap.empty ? `<div class="empty"><div class="empty-ico">📋</div><b>Journal vide</b>Les actions de modération seront tracées ici.</div>`
      : snap.docs.map(d => { const l = d.data(); return `<div class="row" style="cursor:default"><span class="av" style="background:var(--surface-2);font-size:20px">${esc(l.icon || '📌')}</span><div class="row-main"><b style="white-space:normal">${esc(l.action || '')}</b><small>${esc(l.userName || '?')}, ${relTime(l.createdAt)}</small></div></div>`; }).join('');
  } catch (e) { body.innerHTML = failBox(e); }
}
