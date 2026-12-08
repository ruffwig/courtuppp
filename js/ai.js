/* ════════════════════════════════════════════════════════
   CourtUp — IA réservée aux administrateurs
   1) Assistant (Claude) qui connaît l'app et agit via des outils
   2) Renommage intelligent des terrains par lots
   La clé API Anthropic est saisie par l'admin et reste sur son appareil
   (jamais dans le code ni dans la base).
   ════════════════════════════════════════════════════════ */
const AI_MODELS = [
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — recommandé'],
  ['claude-opus-5-5', 'Claude Opus 5.5 — le plus puissant'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5 — rapide et économique']
];
const aiKey = () => localStorage.getItem('cu_ai_key') || '';
const aiModel = () => localStorage.getItem('cu_ai_model') || 'claude-sonnet-5-5';

async function claude({ system, messages, tools, model, max_tokens = 2048 }) {
  const key = aiKey(); if (!key) throw new Error('Clé API manquante');
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' },
      body: JSON.stringify({ model: model || aiModel(), max_tokens, system, messages, ...(tools ? { tools } : {}) })
    });
    if (r.ok) return r.json();
    const err = await r.json().catch(() => ({}));
    const msg = (err.error && err.error.message) || r.statusText;
    if ((r.status === 429 || r.status === 529 || r.status >= 500) && attempt < 2) { await sleep(2000 * (attempt + 1)); continue; }
    if (r.status === 401) throw new Error('Clé API invalide');
    throw new Error(msg || 'Erreur ' + r.status);
  }
}

/* ───────── Connaissance de l'app ───────── */
function aiSystem() {
  return `Tu es l'assistant d'administration de CourtUp, réseau social de streetball (basket de rue) en France. Tu parles français, tu es précis, concis et proactif. Tu aides ${S.name} (administrateur) à modérer et gérer l'app. Nous sommes le ${new Date().toLocaleString('fr-FR')}.

CE QUE TU SAIS DE COURTUP
- App web (GitHub Pages) + Firebase (Auth, Firestore, Storage). Thème orange #FF6A00 / noir.
- Navigation : Accueil (stories, raccourcis, terrains en direct, défis hebdo, fil), Terrains (carte + fiches), bouton + (publication, short, story, sondage, match, terrain), Shorts, Profil. Messages et notifications en haut de l'accueil. Appels vocaux et vidéo dans les discussions privées.
- Collections Firestore : players (profil : name, email, city, position, xp, followers, following, banned, warnings), userStats, terrains (terrains validés ; ~15 000 importés d'OpenStreetMap avec addedBy="osm_import", noms souvent génériques), terrains_pending (propositions des joueurs, status pending/approved/rejected), matches, feed (posts, shorts, sondages), stories, conversations, courtChats, notifications, reports (signalements), activity_logs, checkins, admins.
- Champs d'un terrain : name, lat, lng, type (Extérieur | Intérieur | Couvert | Demi-terrain), sol (Bitume | Béton | Parquet | Sol synthétique | Carrelage | Gravier), etat (Bon état | Correct | Dégradé), panneau, arceau, parking (Pas de parking | Parking gratuit | Parking payant | Parking à proximité), imageUrl, photos, description, address, city, ratings {uid: 1..5}.
- Règles de validation d'un terrain proposé : il doit s'agir d'un vrai terrain de basket (pas un test, pas un nom absurde ou insultant comme « rgrd » ou « test »), avec un nom compréhensible, des coordonnées plausibles (France ou DOM), et ne pas être un doublon (même endroit à moins de ~60 m d'un terrain existant). En cas de doute, propose une correction du nom plutôt qu'un refus.
- Modération : insultes, harcèlement, spam, contenus inappropriés → suppression et avertissement ; récidive → suspension.

COMMENT TRAVAILLER
- Utilise les outils pour consulter les vraies données avant de répondre ; n'invente jamais de chiffres.
- Pour les actions groupées, traite tout ce qui est demandé, puis fais un résumé clair (ce qui a été fait, ce qui reste).
- Certaines actions (suppression, suspension, annonce, refus) demandent la confirmation de l'admin dans l'interface : propose-les, l'admin confirme.
- Réponds en texte simple avec des listes courtes ; pas de JSON dans tes réponses.`;
}

/* ───────── Outils ───────── */
const COURT_FIELDS = { type: 'string', name: 'string', sol: 'string', etat: 'string', panneau: 'string', arceau: 'string', parking: 'string', description: 'string', address: 'string', city: 'string' };
const T = (name, description, props = {}, required = []) => ({ name, description, input_schema: { type: 'object', properties: props, required } });
const AI_TOOLS = [
  T('get_overview', "Chiffres clés de l'app : joueurs, en ligne, terrains en attente, signalements ouverts, matchs à venir, publications récentes."),
  T('list_pending_courts', 'Liste les terrains proposés en attente de validation, avec les doublons potentiels à proximité.', { limit: { type: 'integer' } }),
  T('approve_court', 'Valide un terrain en attente (corrections optionnelles appliquées avant publication).', { pending_id: { type: 'string' }, corrections: { type: 'object', properties: COURT_FIELDS } }, ['pending_id']),
  T('reject_court', 'Refuse un terrain en attente avec un motif (le joueur est prévenu).', { pending_id: { type: 'string' }, reason: { type: 'string' } }, ['pending_id', 'reason']),
  T('search_courts', 'Cherche des terrains publiés par début de nom et/ou autour d\'un point (rayon en km, 30 max).', { name_prefix: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, radius_km: { type: 'number' }, limit: { type: 'integer' } }),
  T('get_court', "Détails complets d'un terrain publié (dont tags OpenStreetMap et adresse).", { court_id: { type: 'string' } }, ['court_id']),
  T('update_court', "Modifie les champs d'un terrain publié (nom, type, sol, état, description, adresse…).", { court_id: { type: 'string' }, fields: { type: 'object', properties: COURT_FIELDS } }, ['court_id', 'fields']),
  T('delete_court', 'Supprime définitivement un terrain publié.', { court_id: { type: 'string' }, reason: { type: 'string' } }, ['court_id', 'reason']),
  T('find_duplicate_courts', 'Trouve les terrains en doublon (à moins de 60 m les uns des autres) autour d\'un point.', { lat: { type: 'number' }, lng: { type: 'number' }, radius_km: { type: 'number' } }, ['lat', 'lng']),
  T('reverse_geocode', 'Adresse et lieu nommé (parc, école, quartier…) à des coordonnées.', { lat: { type: 'number' }, lng: { type: 'number' } }, ['lat', 'lng']),
  T('geocode_city', "Coordonnées d'une ville ou d'une adresse.", { query: { type: 'string' } }, ['query']),
  T('list_reports', 'Signalements ouverts (contenu signalé, auteur, motif).'),
  T('resolve_report', 'Marque un signalement comme traité.', { report_id: { type: 'string' }, note: { type: 'string' } }, ['report_id']),
  T('search_players', 'Cherche des joueurs par nom, email ou ville.', { query: { type: 'string' } }, ['query']),
  T('get_player', "Profil complet d'un joueur avec ses dernières publications.", { player_id: { type: 'string' } }, ['player_id']),
  T('warn_player', 'Envoie un avertissement officiel à un joueur.', { player_id: { type: 'string' }, message: { type: 'string' } }, ['player_id', 'message']),
  T('ban_player', 'Suspend le compte d\'un joueur.', { player_id: { type: 'string' }, reason: { type: 'string' } }, ['player_id', 'reason']),
  T('unban_player', 'Lève la suspension d\'un joueur.', { player_id: { type: 'string' } }, ['player_id']),
  T('list_recent_posts', 'Dernières publications du fil.', { limit: { type: 'integer' } }),
  T('delete_post', 'Supprime une publication.', { post_id: { type: 'string' }, reason: { type: 'string' } }, ['post_id']),
  T('list_matches', 'Matchs à venir et récents.'),
  T('delete_match', 'Supprime une annonce de match.', { match_id: { type: 'string' } }, ['match_id']),
  T('send_broadcast', 'Envoie une annonce à tous les joueurs (notification).', { message: { type: 'string' } }, ['message']),
  T('open_court_renamer', "Ouvre l'outil de renommage intelligent des terrains par lots (pour les noms génériques).")
];
const AI_CONFIRM = { delete_court: 1, reject_court: 1, warn_player: 1, ban_player: 1, unban_player: 1, delete_post: 1, delete_match: 1, send_broadcast: 1 };
const AI_WRITE = { approve_court: 1, update_court: 1, resolve_report: 1 };
const AI_LABEL = {
  approve_court: i => `Valider le terrain ${i.pending_id}${i.corrections && i.corrections.name ? ' sous le nom « ' + i.corrections.name + ' »' : ''}`,
  reject_court: i => `Refuser le terrain ${i.pending_id} : ${i.reason}`,
  update_court: i => `Modifier le terrain ${i.court_id} : ${Object.entries(i.fields || {}).map(([k, v]) => k + ' = « ' + v + ' »').join(', ')}`,
  delete_court: i => `Supprimer le terrain ${i.court_id} (${i.reason})`,
  warn_player: i => `Avertir le joueur ${i.player_id} : « ${i.message} »`,
  ban_player: i => `Suspendre le joueur ${i.player_id} (${i.reason})`,
  unban_player: i => `Lever la suspension de ${i.player_id}`,
  delete_post: i => `Supprimer la publication ${i.post_id}${i.reason ? ' (' + i.reason + ')' : ''}`,
  delete_match: i => `Supprimer le match ${i.match_id}`,
  send_broadcast: i => `Envoyer à tous les joueurs : « ${i.message} »`,
  resolve_report: i => `Clore le signalement ${i.report_id}`
};
const slimCourt = t => t && ({ id: t.id, name: t.name, lat: +(+t.lat).toFixed(5), lng: +(+t.lng).toFixed(5), type: t.type, sol: t.sol, etat: t.etat, address: t.address || undefined, city: t.city || undefined, rating: courtRating(t).n ? +courtRating(t).avg.toFixed(1) : undefined, source: t.addedBy === 'osm_import' ? 'OpenStreetMap' : 'joueur' });
const pick = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => keys.includes(k) && v !== undefined && v !== ''));
async function nominatimReverse(lat, lng) {
  await nomThrottle();
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&namedetails=1&accept-language=fr`);
  const d = await r.json(); const a = d.address || {};
  return {
    place: d.name || a.leisure || a.park || a.school || a.amenity || '', category: d.category + '/' + d.type,
    road: [a.house_number, a.road || a.pedestrian || a.square].filter(Boolean).join(' '), quartier: a.neighbourhood || a.quarter || a.suburb || '',
    postcode: a.postcode || '', city: a.city || a.town || a.village || a.municipality || '', display: d.display_name || ''
  };
}
let nomLast = 0;
async function nomThrottle() { const w = 1100 - (Date.now() - nomLast); if (w > 0) await sleep(w); nomLast = Date.now(); }

async function runTool(name, i) {
  const notifyPending = (t, data) => t.addedBy && notify(t.addedBy, data);
  switch (name) {
    case 'get_overview': {
      const [p, pend, rep, mt, fd] = await Promise.all([db.collection('players').get(), db.collection('terrains_pending').where('status', '==', 'pending').get(), db.collection('reports').limit(200).get(), db.collection('matches').get(), db.collection('feed').orderBy('createdAt', 'desc').limit(200).get()]);
      const ps = p.docs.map(d => d.data()); const week = Date.now() - 7 * 864e5;
      return { joueurs: p.size, en_ligne: ps.filter(isOnline).length, suspendus: ps.filter(x => x.banned).length, nouveaux_7j: ps.filter(x => (toDate(x.createdAt) || 0) > week).length, terrains_en_attente: pend.size, signalements_ouverts: rep.docs.filter(d => d.data().status !== 'resolved').length, matchs_a_venir: mt.docs.filter(d => !matchExpired(d.data())).length, publications_7j: fd.docs.filter(d => (toDate(d.data().createdAt) || 0) > week).length, terrains_publies: '≈15 000' };
    }
    case 'list_pending_courts': {
      const s = await db.collection('terrains_pending').where('status', '==', 'pending').limit(Math.min(i.limit || 30, 50)).get();
      const out = [];
      for (const d of s.docs) {
        const t = d.data();
        await loadCourtsAround(t.lat, t.lng, 0.02);
        const near = S.courts.filter(c => distM(c.lat, c.lng, t.lat, t.lng) < 80).map(c => ({ id: c.id, name: c.name, distance_m: Math.round(distM(c.lat, c.lng, t.lat, t.lng)) }));
        out.push({ pending_id: d.id, name: t.name, lat: t.lat, lng: t.lng, type: t.type, sol: t.sol, etat: t.etat, panneau: t.panneau, arceau: t.arceau, parking: t.parking, description: t.description || '', has_photo: !!safeUrl(t.imageUrl), propose_par: t.addedByName, propose_le: toDate(t.createdAt) ? toDate(t.createdAt).toLocaleDateString('fr-FR') : '', terrains_proches_80m: near });
      }
      return { total: out.length, terrains: out };
    }
    case 'approve_court': {
      const d = await db.collection('terrains_pending').doc(i.pending_id).get(); if (!d.exists) return { erreur: 'introuvable' };
      const t = d.data(); if (t.status !== 'pending') return { erreur: 'déjà traité (' + t.status + ')' };
      const { status, ...data } = t; const corr = pick(i.corrections, Object.keys(COURT_FIELDS));
      const ref = await db.collection('terrains').add({ ...data, ...corr, ratings: data.ratings || {}, status: 'approved', approvedBy: S.uid, approvedByAI: true, approvedAt: TS(), createdAt: data.createdAt || TS() });
      await db.collection('terrains_pending').doc(i.pending_id).update({ status: 'approved', approvedId: ref.id, reviewedBy: S.uid, reviewedAt: TS() });
      notifyPending(t, { type: 'match', title: 'Terrain validé', body: `« ${corr.name || t.name} » est maintenant sur la carte. Merci !`, courtId: ref.id });
      logAction('IA : terrain validé — ' + (corr.name || t.name), '🤖');
      return { ok: true, court_id: ref.id };
    }
    case 'reject_court': {
      const d = await db.collection('terrains_pending').doc(i.pending_id).get(); if (!d.exists) return { erreur: 'introuvable' };
      await d.ref.update({ status: 'rejected', rejectReason: i.reason, reviewedBy: S.uid, reviewedAt: TS() });
      notifyPending(d.data(), { type: 'warning', title: 'Terrain refusé', body: `« ${d.data().name} » n'a pas été retenu : ${i.reason}` });
      logAction('IA : terrain refusé — ' + d.data().name, '🤖');
      return { ok: true };
    }
    case 'search_courts': {
      let list = [];
      if (i.lat != null && i.lng != null) {
        const km = Math.min(i.radius_km || 2, 30);
        await loadCourtsAround(i.lat, i.lng, km / 111 + 0.01);
        list = S.courts.filter(c => distM(c.lat, c.lng, i.lat, i.lng) <= km * 1000);
      }
      if (i.name_prefix) { const f = await searchCourtsByName(i.name_prefix); list = list.length ? list.filter(c => (c.name || '').toLowerCase().startsWith(i.name_prefix.toLowerCase())) : f; }
      return { total: list.length, terrains: list.slice(0, Math.min(i.limit || 40, 80)).map(slimCourt) };
    }
    case 'get_court': { const t = await getCourt(i.court_id, true); return t ? { ...slimCourt(t), panneau: t.panneau, arceau: t.arceau, parking: t.parking, description: t.description, osm: t.osmTags, photos: [t.imageUrl, ...(t.photos || [])].filter(Boolean).length, notes: Object.keys(t.ratings || {}).length } : { erreur: 'introuvable' }; }
    case 'update_court': {
      const f = pick(i.fields, Object.keys(COURT_FIELDS)); if (!Object.keys(f).length) return { erreur: 'aucun champ valide' };
      const t = await getCourt(i.court_id); if (!t) return { erreur: 'introuvable' };
      if (f.name && !t.originalName) f.originalName = t.name;
      await db.collection('terrains').doc(i.court_id).update({ ...f, editedByAI: TS() });
      Object.assign(courtMap.get(i.court_id) || {}, f); syncCourtsSoon();
      logAction('IA : terrain modifié — ' + (f.name || t.name), '🤖');
      return { ok: true };
    }
    case 'delete_court': {
      const t = await getCourt(i.court_id);
      await db.collection('terrains').doc(i.court_id).delete(); courtMap.delete(i.court_id); syncCourtsSoon();
      logAction('IA : terrain supprimé — ' + ((t && t.name) || i.court_id) + ' (' + i.reason + ')', '🤖');
      return { ok: true };
    }
    case 'find_duplicate_courts': {
      const km = Math.min(i.radius_km || 3, 30); await loadCourtsAround(i.lat, i.lng, km / 111 + 0.01);
      const list = S.courts.filter(c => distM(c.lat, c.lng, i.lat, i.lng) <= km * 1000); const pairs = [];
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) { const d = distM(list[a].lat, list[a].lng, list[b].lat, list[b].lng); if (d < 60) pairs.push({ a: slimCourt(list[a]), b: slimCourt(list[b]), distance_m: Math.round(d) }); }
      return { terrains_analyses: list.length, doublons: pairs.slice(0, 40) };
    }
    case 'reverse_geocode': return nominatimReverse(i.lat, i.lng);
    case 'geocode_city': { await nomThrottle(); const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(i.query)}&format=json&limit=1&accept-language=fr`); const d = await r.json(); return d[0] ? { lat: +d[0].lat, lng: +d[0].lon, nom: d[0].display_name } : { erreur: 'introuvable' }; }
    case 'list_reports': return { signalements: adminReports.slice(0, 40).map(r => ({ id: r.id, type: r.type, motif: r.reason, details: r.details, cible: r.targetName, cible_id: r.targetId, post_id: r.postId, auteur_id: r.authorId, extrait: r.preview, par: r.reporterName, quand: toDate(r.createdAt) ? toDate(r.createdAt).toLocaleString('fr-FR') : '' })) };
    case 'resolve_report': { const r = adminReports.find(x => x.id === i.report_id) || { id: i.report_id }; await resolveReport(r, i.note || 'Traité par l\'assistant'); return { ok: true }; }
    case 'search_players': {
      const q = i.query.toLowerCase(); const s = await db.collection('players').get();
      return { joueurs: s.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => [p.name, p.email, p.city].some(v => (v || '').toLowerCase().includes(q))).slice(0, 25).map(p => ({ id: p.id, nom: p.name, email: p.email, ville: p.city, xp: p.xp || 0, avertissements: p.warnings || 0, suspendu: !!p.banned })) };
    }
    case 'get_player': {
      const d = await db.collection('players').doc(i.player_id).get(); if (!d.exists) return { erreur: 'introuvable' };
      const p = d.data(); const posts = await db.collection('feed').where('authorId', '==', i.player_id).limit(10).get();
      return { id: d.id, nom: p.name, email: p.email, ville: p.city, poste: p.position, bio: p.bio, xp: p.xp, abonnes: (p.followers || []).length, avertissements: p.warnings || 0, dernier_avertissement: p.lastWarning, suspendu: !!p.banned, inscrit: toDate(p.createdAt) ? toDate(p.createdAt).toLocaleDateString('fr-FR') : '', publications: posts.docs.map(x => ({ id: x.id, type: x.data().type, texte: (x.data().text || x.data().question || '').slice(0, 140) })) };
    }
    case 'warn_player': {
      await db.collection('players').doc(i.player_id).set({ warnings: FV.increment(1), lastWarning: i.message, lastWarningAt: TS() }, { merge: true });
      await db.collection('notifications').add({ toId: i.player_id, fromId: 'system', fromName: 'Modération', type: 'warning', title: 'Avertissement', body: i.message, read: false, createdAt: TS() });
      logAction('IA : avertissement — ' + i.player_id, '🤖'); return { ok: true };
    }
    case 'ban_player': await db.collection('players').doc(i.player_id).set({ banned: true, bannedAt: TS(), bannedBy: S.uid, banReason: i.reason, online: false }, { merge: true }); logAction('IA : suspension — ' + i.player_id + ' (' + i.reason + ')', '🤖'); return { ok: true };
    case 'unban_player': await db.collection('players').doc(i.player_id).set({ banned: false }, { merge: true }); logAction('IA : suspension levée — ' + i.player_id, '🤖'); return { ok: true };
    case 'list_recent_posts': { const s = await db.collection('feed').orderBy('createdAt', 'desc').limit(Math.min(i.limit || 20, 50)).get(); return { publications: s.docs.map(d => ({ id: d.id, auteur: d.data().authorName, auteur_id: d.data().authorId, type: d.data().type, texte: (d.data().text || d.data().question || '').slice(0, 200), likes: Object.keys(d.data().likes || {}).length, quand: toDate(d.data().createdAt) ? toDate(d.data().createdAt).toLocaleString('fr-FR') : '' })) }; }
    case 'delete_post': await db.collection('feed').doc(i.post_id).delete(); logAction('IA : publication supprimée' + (i.reason ? ' (' + i.reason + ')' : ''), '🤖'); return { ok: true };
    case 'list_matches': return { matchs: matches.slice(0, 40).map(m => ({ id: m.id, titre: m.title, format: matchFormat(m), quand: whenLabel(m), lieu: m.loc, inscrits: (m.playerIds || []).length, max: m.max, organisateur: m.createdByName, termine: matchExpired(m) })) };
    case 'delete_match': await db.collection('matches').doc(i.match_id).delete(); logAction('IA : match supprimé', '🤖'); return { ok: true };
    case 'send_broadcast': {
      const s = await db.collection('players').get(); const ids = s.docs.map(d => d.id).filter(id => id !== S.uid);
      for (let k = 0; k < ids.length; k += 400) { const b = db.batch(); ids.slice(k, k + 400).forEach(id => b.set(db.collection('notifications').doc(), { toId: id, fromId: 'system', fromName: 'CourtUp', type: 'broadcast', title: 'Annonce', body: i.message, read: false, createdAt: TS() })); await b.commit(); }
      logAction('IA : annonce à ' + ids.length + ' joueurs', '🤖'); return { ok: true, destinataires: ids.length };
    }
    case 'open_court_renamer': setTimeout(openRenamer, 200); return { ok: true, info: "L'outil de renommage est ouvert pour l'admin." };
  }
  return { erreur: 'outil inconnu' };
}

/* ───────── Interface de l'assistant ───────── */
let aiHistory = [], aiBusy = false;
function adminAI(body) {
  if (!aiKey()) return aiSetup(body);
  const auto = lsGet('cu_ai_auto', true);
  body.innerHTML = `<div class="ai-wrap">
    <div class="ai-head"><span class="ai-badge">🤖</span><div style="flex:1"><b>Assistant CourtUp</b><small>${esc((AI_MODELS.find(m => m[0] === aiModel()) || [, aiModel()])[1])}</small></div>
      <button class="icon-btn" data-act="aiSettings" aria-label="Réglages de l'IA"><i class="fa-solid fa-sliders"></i></button><button class="icon-btn" data-act="aiReset" aria-label="Nouvelle conversation"><i class="fa-solid fa-rotate-left"></i></button></div>
    <label class="ai-auto"><span>Exécuter sans confirmation : validations, corrections de terrain, signalements traités</span><span class="switch"><input type="checkbox" id="ai-auto" ${auto ? 'checked' : ''}><i></i></span></label>
    <div id="ai-log" class="ai-log"></div>
    <div class="quick-replies" id="ai-quick">${['Fais le point sur l\'app', 'Traite les terrains en attente', 'Signalements ouverts', 'Doublons autour de moi', 'Renommer les terrains génériques', 'Dernières publications à vérifier'].map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="chat-foot" style="position:sticky;bottom:0"><textarea id="ai-in" rows="1" placeholder="Demande à l'assistant…"></textarea><button class="send" id="ai-send" aria-label="Envoyer"><i class="fa-solid fa-paper-plane"></i></button></div></div>`;
  $('#ai-auto').addEventListener('change', e => lsSet('cu_ai_auto', e.target.checked));
  $('#ai-quick').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) aiSend(b.dataset.q); });
  const inp = $('#ai-in');
  inp.addEventListener('input', () => autoGrow(inp));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ai-send').click(); } });
  $('#ai-send').addEventListener('click', () => { const t = inp.value.trim(); if (!t) return; inp.value = ''; autoGrow(inp); aiSend(t); });
  drawAI();
}
function aiSetup(body) {
  body.innerHTML = `<div class="set-group" style="padding:18px">
    <div style="font-size:40px">🤖</div><h2 style="margin:8px 0 6px">Activer l'assistant IA</h2>
    <p class="muted-sm" style="font-weight:500;line-height:1.5">L'assistant utilise Claude d'Anthropic. Crée une clé API sur platform.claude.com (Settings → API keys) puis colle-la ici. Elle reste uniquement sur cet appareil (jamais dans le code ni dans la base) et n'est utilisée que par les admins.</p>
    <label class="field" style="margin-top:14px"><span>Clé API Anthropic</span><input id="ai-key" type="password" placeholder="sk-ant-…" autocomplete="off"></label>
    <label class="field"><span>Modèle</span><select id="ai-model">${AI_MODELS.map(([v, l]) => `<option value="${v}" ${v === aiModel() ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn btn-ball btn-block" id="ai-save">Activer</button></div>`;
  $('#ai-save').addEventListener('click', async e => {
    const k = $('#ai-key').value.trim(); if (!/^sk-ant-/.test(k)) return toast('Colle une clé qui commence par sk-ant-', '🔑', 'err');
    localStorage.setItem('cu_ai_key', k); localStorage.setItem('cu_ai_model', $('#ai-model').value);
    btnBusy(e.currentTarget, true, 'Vérification…');
    try { await claude({ system: 'Réponds OK.', messages: [{ role: 'user', content: 'Test' }], max_tokens: 5 }); toast('Assistant activé', '🤖'); adminAI(body); }
    catch (err) { localStorage.removeItem('cu_ai_key'); btnBusy(e.currentTarget, false); toast(err.message, '⚠️', 'err'); }
  });
}
A.aiSettings = () => {
  const sh = sheet({ title: "Réglages de l'IA", body: `<label class="field"><span>Modèle</span><select id="ais-model">${AI_MODELS.map(([v, l]) => `<option value="${v}" ${v === aiModel() ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn btn-danger btn-block" id="ais-forget"><i class="fa-solid fa-key"></i> Retirer la clé de cet appareil</button>` });
  $('#ais-model', sh.el).addEventListener('change', e => { localStorage.setItem('cu_ai_model', e.target.value); toast('Modèle changé', '🤖'); renderAdmin(); });
  $('#ais-forget', sh.el).addEventListener('click', () => { localStorage.removeItem('cu_ai_key'); sh.close(); renderAdmin(); });
};
A.aiReset = () => { aiHistory = []; drawAI(); };
function mdLite(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] /gm, '• ').replace(/\n/g, '<br>'); }
function drawAI() {
  const log = $('#ai-log'); if (!log) return;
  if (!aiHistory.length) { log.innerHTML = `<div class="ai-msg bot"><div class="bub">Salut ${esc(S.name)} ! Je connais CourtUp par cœur et je peux agir sur la base : valider, corriger, refuser ou supprimer des terrains, traiter les signalements, gérer les joueurs, renommer les terrains… Que veux-tu faire ?</div></div>`; return; }
  let html = '';
  aiHistory.forEach(m => {
    if (m.role === 'user' && typeof m.content === 'string') html += `<div class="ai-msg me"><div class="bub">${esc(m.content)}</div></div>`;
    if (m.role === 'assistant') (m.content || []).forEach(b => {
      if (b.type === 'text' && b.text.trim()) html += `<div class="ai-msg bot"><div class="bub">${mdLite(b.text)}</div></div>`;
      if (b.type === 'tool_use') html += `<div class="ai-tool ${b._state || ''}" data-tool="${b.id}"><i class="fa-solid ${b._state === 'done' ? 'fa-check' : b._state === 'refused' ? 'fa-xmark' : b._state === 'wait' ? 'fa-hand' : 'fa-gear fa-spin'}"></i><span>${esc(AI_LABEL[b.name] ? AI_LABEL[b.name](b.input) : toolLabel(b.name))}</span>
        ${b._state === 'wait' ? `<div class="ai-confirm"><button class="btn btn-ghost btn-xs" data-ai="no" data-id="${b.id}">Annuler</button><button class="btn ${AI_CONFIRM[b.name] && /delete|ban|reject/.test(b.name) ? 'btn-danger' : 'btn-ball'} btn-xs" data-ai="yes" data-id="${b.id}">Confirmer</button></div>` : ''}</div>`;
    });
  });
  if (aiBusy) html += `<div class="typing on" style="margin:6px 0"><i></i><i></i><i></i></div>`;
  log.innerHTML = html;
  const sc = log.closest('.scroll'); if (sc) sc.scrollTop = sc.scrollHeight;
}
function toolLabel(n) { return ({ get_overview: 'Lecture des chiffres clés', list_pending_courts: 'Lecture des terrains en attente', search_courts: 'Recherche de terrains', get_court: 'Lecture du terrain', find_duplicate_courts: 'Recherche de doublons', reverse_geocode: 'Recherche de l\'adresse', geocode_city: 'Localisation', list_reports: 'Lecture des signalements', search_players: 'Recherche de joueurs', get_player: 'Lecture du profil', list_recent_posts: 'Lecture du fil', list_matches: 'Lecture des matchs', open_court_renamer: 'Ouverture de l\'outil de renommage' })[n] || n; }
let aiPending = null;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ai]'); if (!b || !aiPending) return;
  aiPending(b.dataset.id, b.dataset.ai === 'yes');
});
async function aiSend(text) {
  if (aiBusy) return;
  aiHistory.push({ role: 'user', content: text });
  aiBusy = true; drawAI();
  try {
    for (let turn = 0; turn < 25; turn++) {
      const res = await claude({ system: aiSystem(), messages: aiHistory.map(m => ({ role: m.role, content: Array.isArray(m.content) ? m.content.map(({ _state, ...b }) => b) : m.content })), tools: AI_TOOLS, max_tokens: 4096 });
      const msg = { role: 'assistant', content: res.content };
      aiHistory.push(msg); drawAI();
      const uses = res.content.filter(b => b.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || !uses.length) break;
      const results = [];
      for (const u of uses) {
        const needs = AI_CONFIRM[u.name] || (AI_WRITE[u.name] && !lsGet('cu_ai_auto', true));
        let ok = true;
        if (needs) {
          u._state = 'wait'; aiBusy = false; drawAI();
          ok = await new Promise(r => { aiPending = (id, yes) => { if (id === u.id) { aiPending = null; r(yes); } }; });
          aiBusy = true;
        }
        if (!ok) { u._state = 'refused'; results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify({ refuse: "L'admin a refusé cette action." }) }); drawAI(); continue; }
        u._state = ''; drawAI();
        let out;
        try { out = await runTool(u.name, u.input || {}); } catch (err) { out = { erreur: err.message }; }
        u._state = 'done'; drawAI();
        const s = JSON.stringify(out); results.push({ type: 'tool_result', tool_use_id: u.id, content: s.length > 24000 ? s.slice(0, 24000) + '…(tronqué)' : s });
      }
      aiHistory.push({ role: 'user', content: results });
    }
  } catch (err) {
    aiHistory.push({ role: 'assistant', content: [{ type: 'text', text: '⚠️ ' + err.message }] });
    if (/Clé API/.test(err.message)) { localStorage.removeItem('cu_ai_key'); }
  }
  aiBusy = false; drawAI();
}

/* ═════════ Renommage intelligent des terrains ═════════ */
const GENERIC_RE = /^\s*(city[\s-]?stade|citystade|city|terrain( de)?( de)?( basket(-?ball)?)?|terrain multi-?sports?|playground|basket(-?ball)?|plateau( sportif)?|gymnase|salle( de sport)?|panier|aire de jeux|street ?basket|[a-z]{1,5}|test\w*|\W*)\s*\d*\s*$/i;
const isGeneric = t => !t.name || GENERIC_RE.test(t.name) || /^\d+$/.test(t.name);
const ren = { running: false, stop: false, done: 0, total: 0, changed: 0, log: [] };

/* ───── Renommage gratuit, sans IA : règles à partir d'OpenStreetMap ───── */
const MASC = /^(parc|square|jardin|stade|gymnase|complexe|coll[eè]ge|lyc[eé]e|groupe|espace|[eé]tablissement|enclos|[iî]lot|centre|quartier|bois|domaine|plateau|parking|port|march[eé]|camping|village|hameau|lotissement|clos|mail|cours|quai|boulevard|chemin|parvis|pr[eé]|val|mont|fort|palais|foyer|club|city|terrain|site|secteur|square|rond-point|carrefour|campus|p[oô]le|plan)\b/i;
const FEM = /^(place|plaine|base|r[eé]sidence|cit[eé]|salle|halle|promenade|avenue|rue|all[eé]e|prairie|maison|zone|ferme|for[eê]t|colline|esplanade|coul[eé]e|route|impasse|butte|marina|plage|[eé]cole|aire|[iî]le|[eé]glise|cour|ville|for[eê]t|base|piscine|patinoire|m[eé]diath[eè]que|universit[eé]|facult[eé]|voie|traverse|mont[eé]e|descente|sente|cit[eé])\b/i;
const SELF = /^(stade|gymnase|city[\s-]?stade|playground|terrain|complexe sportif|salle (de sport|omnisports|des sports)|palais des sports|halle des sports|plateau sportif|street)/i;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function ofPlace(p) {
  const low = p.charAt(0).toLowerCase() + p.slice(1), vowel = /^[aeiouyéèêàâîôûh]/i.test(p) && !/^h[aâ]/i.test(p);
  if (MASC.test(p)) return (vowel ? "de l'" : 'du ') + low;
  if (FEM.test(p)) return (vowel ? "de l'" : 'de la ') + low;
  return '– ' + p; // nom propre (quartier, lieu-dit…) : pas d'article
}
function freeProposal(t, geo, tags, used) {
  if (!geo && !tags.name) return null;
  geo = geo || {};
  const indoor = tags.indoor === 'yes' || /sports_hall|sports_centre/.test(tags.building || tags.leisure || '');
  const multi = (tags.sport || '').includes(';') || /multi/.test(tags.sport || '');
  const kind = indoor ? 'Gymnase' : tags.covered === 'yes' ? 'Terrain couvert' : multi ? 'City stade' : 'Terrain de basket';
  const street = (geo.road || '').replace(/^\d+\w?\s+/, '');
  const osmName = tags.name && !GENERIC_RE.test(tags.name) ? tags.name.trim() : '';
  const place = geo.place && !GENERIC_RE.test(geo.place) && geo.place !== street && !/^\d/.test(geo.place) ? geo.place.trim() : '';
  let name;
  if (osmName) name = SELF.test(osmName) ? osmName : `${kind} ${ofPlace(osmName)}`;
  else if (place) name = SELF.test(place) ? place : `${kind} ${ofPlace(place)}`;
  else if (geo.quartier) name = `${kind} ${ofPlace(geo.quartier)}`;
  else if (street) name = `${kind} ${ofPlace(street)}`;
  else if (geo.city) name = `${kind} – ${geo.city}`;
  else return null;
  name = cap(name.replace(/\s+/g, ' ')).slice(0, 70);
  // pas deux terrains du même nom dans la même ville
  const key = (name + '|' + (geo.city || '')).toLowerCase();
  const k2 = n => (n + '|' + (geo.city || '')).toLowerCase();
  if (used.has(key)) {
    // même lieu déjà pris : on précise la rue si elle est différente, sinon on numérote (« – terrain 2 »)
    const withStreet = street && !name.toLowerCase().includes(street.toLowerCase()) ? `${name} (${street})`.slice(0, 70) : '';
    if (withStreet && !used.has(k2(withStreet))) name = withStreet;
    else { let i = 2; while (used.has(k2(`${name} – terrain ${i}`))) i++; name = `${name} – terrain ${i}`; }
  }
  used.add(k2(name));
  const type = indoor ? 'Intérieur' : tags.covered === 'yes' ? 'Couvert' : tags.hoops === '1' ? 'Demi-terrain' : 'Extérieur';
  const sol = { asphalt: 'Bitume', concrete: 'Béton', wood: 'Parquet', tartan: 'Sol synthétique', acrylic: 'Sol synthétique', rubber: 'Sol synthétique', artificial_turf: 'Sol synthétique', gravel: 'Gravier', paving_stones: 'Béton' }[tags.surface] || '';
  const bits = [`${type === 'Intérieur' ? 'Terrain intérieur' : type === 'Couvert' ? 'Terrain couvert' : type === 'Demi-terrain' ? 'Demi-terrain' : 'Terrain extérieur'}${sol ? ' en ' + sol.toLowerCase() : ''}`];
  if (+tags.hoops > 0) bits.push(`${tags.hoops} panier${+tags.hoops > 1 ? 's' : ''}`);
  if (tags.lit === 'yes') bits.push('éclairé le soir');
  if (tags.access === 'private' || tags.access === 'customers') bits.push('accès restreint');
  const low = name.toLowerCase();
  const near = [place && !low.includes(place.toLowerCase()) ? place : '', geo.quartier && !low.includes(geo.quartier.toLowerCase()) ? 'quartier ' + geo.quartier : ''].filter(Boolean).join(', ');
  const description = bits.join(', ') + '.' + (near ? ` Près de : ${near}.` : '');
  const address = [geo.road, [geo.postcode, geo.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { id: t.id, name, address, city: geo.city || '', type, sol, description, confidence: osmName || place ? .8 : .5 };
}
function openRenamer() {
  const hasKey = !!aiKey();
  const sh = sheet({
    title: 'Renommer les terrains', full: true,
    body: `<p class="muted-sm" style="font-weight:500;line-height:1.5;margin-bottom:14px">Cherche le vrai nom de chaque terrain (parc, école, quartier, rue…) et complète l'adresse, la ville, le type, le sol et une description. Les anciens noms sont gardés dans « originalName ».</p>
      <div class="step-label">Moteur</div>
      <div class="choice-grid c2" id="rn-engine"><button class="choice ${hasKey ? '' : 'on'}" data-v="free"><span>🆓</span>Gratuit, sans IA<br><small style="font-weight:500;color:var(--muted)">Noms tirés d'OpenStreetMap</small></button><button class="choice ${hasKey ? 'on' : ''}" data-v="claude"><span>🤖</span>IA Claude<br><small style="font-weight:500;color:var(--muted)">${hasKey ? 'Noms plus naturels, payant' : 'Clé API nécessaire'}</small></button></div>
      <div class="step-label">Quels terrains ?</div>
      <div class="choice-grid c2" id="rn-scope"><button class="choice on" data-v="view"><span>🗺️</span>Zone visible sur la carte</button><button class="choice" data-v="me"><span>📍</span>Autour de moi (10 km)</button><button class="choice" data-v="city"><span>🏙️</span>Une ville…</button><button class="choice" data-v="all"><span>🇫🇷</span>Toute la base</button></div>
      <label class="field hidden" id="rn-city-w"><span>Ville</span><input id="rn-city" placeholder="Paris, Lyon, Cholet…"></label>
      <div class="step-label">Quels noms ?</div>
      <div class="choice-grid c2" id="rn-filter"><button class="choice on" data-v="generic"><span>🏷️</span>Seulement les noms génériques</button><button class="choice" data-v="redo"><span>🔁</span>Génériques + refaire les renommages automatiques</button><button class="choice" data-v="any"><span>✏️</span>Tous (y compris corrects)</button></div>
      <div class="step-label">Mode</div>
      <div class="choice-grid c2" id="rn-mode"><button class="choice on" data-v="preview"><span>👀</span>Aperçu : je valide chaque lot</button><button class="choice" data-v="auto"><span>⚡</span>Automatique</button></div>
      <label class="field ${hasKey ? '' : 'hidden'}" id="rn-model-w"><span>Modèle</span><select id="rn-model"><option value="claude-haiku-5-5">Claude Haiku 5.5 — économique, conseillé pour la masse</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 — plus précis</option></select></label>
      <div class="ren-stats" id="rn-stats">${ren.running ? '' : 'Prêt.'}</div>
      <div class="progress"><i id="rn-prog"></i></div>
      <div id="rn-preview"></div>
      <div class="ai-log" id="rn-log" style="margin-top:10px"></div>`,
    foot: `<button class="btn btn-ghost" id="rn-stop" style="flex:0 0 auto" disabled><i class="fa-solid fa-pause"></i> Pause</button><button class="btn btn-ball" id="rn-go"><i class="fa-solid fa-wand-magic-sparkles"></i> Lancer</button>`
  });
  const val = id => $('#' + id + ' .choice.on', sh.el).dataset.v;
  sh.el.addEventListener('click', e => { const c = e.target.closest('.choice'); if (!c) return; $$('.choice', c.parentElement).forEach(x => x.classList.toggle('on', x === c)); $('#rn-city-w', sh.el).classList.toggle('hidden', val('rn-scope') !== 'city'); $('#rn-model-w', sh.el).classList.toggle('hidden', val('rn-engine') !== 'claude'); });
  $('#rn-stop', sh.el).addEventListener('click', () => { ren.stop = true; $('#rn-stats', sh.el).textContent = 'Pause demandée, fin du lot en cours…'; });
  $('#rn-go', sh.el).addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (ren.running) return;
    const scope = val('rn-scope'), filter = val('rn-filter'), mode = val('rn-mode'), model = $('#rn-model', sh.el).value, engine = val('rn-engine');
    if (engine === 'claude' && !aiKey()) { toast("Ajoute d'abord ta clé API dans l'onglet Assistant IA, ou choisis le mode gratuit", '🔑', 'err'); return; }
    if (scope === 'all' && !await confirmBox('Traiter toute la base ?', engine === 'free'
      ? 'Environ 15 000 terrains, gratuitement. L\'adresse est vérifiée à raison d\'un terrain par seconde : compte environ 4 heures pour toute la base, en laissant cette page ouverte. Tu peux mettre en pause et reprendre plus tard : la progression est gardée.'
      : 'Environ 15 000 terrains. Avec Haiku, compte quelques dollars de crédit API et plusieurs heures (adresse vérifiée à raison d\'un terrain par seconde). Tu peux mettre en pause et reprendre plus tard : la progression est gardée.', 'Lancer', false)) return;
    let city = null;
    if (scope === 'city') { const q = $('#rn-city', sh.el).value.trim(); if (!q) return toast('Indique une ville', '🏙️'); city = await runTool('geocode_city', { query: q }); if (city.erreur) return toast('Ville introuvable', '⚠️', 'err'); }
    btn.disabled = true; $('#rn-stop', sh.el).disabled = false;
    try { await runRenamer({ scope, filter, mode, model, city, sh, engine }); } catch (err) { toast(err.message, '⚠️', 'err'); }
    btn.disabled = false; $('#rn-stop', sh.el).disabled = true;
  });
}
window.openRenamer = openRenamer;
A.openRenamer = openRenamer;

async function* courtsForScope(scope, city, filter = 'generic') {
  if (scope === 'all') {
    // bandes de 0,25° du sud au nord, reprise possible (mémorisée par type de traitement)
    const key = 'cu_ren_lat_' + filter;
    let lat = lsGet(key, -22);
    while (lat < 52 && !ren.stop) {
      const s = await db.collection('terrains').where('lat', '>=', lat).where('lat', '<', lat + 0.25).get();
      const list = s.docs.map(d => { upsertCourt(d.id, d.data()); return courtMap.get(d.id); }).filter(Boolean);
      const at = lat;
      yield { list, next: () => lsSet(key, at + 0.25) };
      lat += 0.25;
    }
    if (!ren.stop) lsSet(key, -22);
    return;
  }
  let c, km;
  if (scope === 'view' && map) { c = map.getCenter(); const b = map.getBounds(); km = Math.max(1, Math.min(30, distM(b.getSouth(), b.getWest(), b.getNorth(), b.getEast()) / 2000)); }
  else if (scope === 'city' && city) { c = { lat: city.lat, lng: city.lng }; km = 12; }
  else { c = S.coords || { lat: CU_CONFIG.defaultCenter[0], lng: CU_CONFIG.defaultCenter[1] }; km = 10; }
  await loadCourtsAround(c.lat, c.lng, km / 111 + 0.01);
  yield { list: S.courts.filter(t => distM(t.lat, t.lng, c.lat, c.lng) <= km * 1000), next: () => {} };
}
/* ───── Contexte OpenStreetMap par zone (Overpass) : 1 requête pour des dizaines de terrains ───── */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let ovIdx = 0;
let ovFails = 0;
async function overpass(q) {
  if (ovFails >= 3) throw new Error('OpenStreetMap (Overpass) indisponible pour le moment');
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = OVERPASS[ovIdx++ % OVERPASS.length];
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 100000);
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(to);
      if (r.status === 429 || r.status >= 500) { last = new Error('Overpass occupé (' + r.status + ')'); await sleep(1500 * (attempt + 1)); continue; }
      if (!r.ok) throw new Error('Overpass ' + r.status);
      const j = await r.json(); ovFails = 0; return j;
    } catch (e) { last = e; await sleep(1000 * (attempt + 1)); }
  }
  ovFails++; // après 3 zones en échec on passe directement au repli (adresse terrain par terrain)
  setTimeout(() => { ovFails = Math.max(0, ovFails - 1); }, 5 * 60000);
  throw last || new Error('Overpass injoignable');
}
const PLACE_RANK = t => {
  if (t.leisure === 'pitch') return 1;
  if (/^(school|college|university|kindergarten)$/.test(t.amenity || '') || /^(school|college)$/.test(t.building || '') || t.landuse === 'education') return 2;
  if (/^(sports_centre|stadium|track)$/.test(t.leisure || '') || t.building === 'sports_hall') return 2;
  if (/^(park|garden|recreation_ground|playground|fitness_station)$/.test(t.leisure || '') || t.landuse === 'recreation_ground') return 3;
  if (/^(community_centre|youth_centre)$/.test(t.amenity || '')) return 3;
  if (t.landuse === 'residential') return 4;
  return 5;
};
const KIND_OF = t => t.leisure || t.amenity || t.building || t.landuse || '';
function segDist(lat, lng, a, b) {
  // distance approximative (m) d'un point à un segment, en projection locale
  const k = Math.cos(lat * Math.PI / 180) * 111320, m = 110540;
  const px = lng * k, py = lat * m, ax = a.lon * k, ay = a.lat * m, bx = b.lon * k, by = b.lat * m;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
}
/** Renvoie Map(id terrain → { place, placeKind, road, quartier, city, postcode }) pour un groupe de terrains proches */
async function osmContext(courts) {
  const lats = courts.map(t => t.lat), lngs = courts.map(t => t.lng);
  const S_ = Math.min(...lats) - .006, N_ = Math.max(...lats) + .006, W_ = Math.min(...lngs) - .008, E_ = Math.max(...lngs) + .008;
  const bb = `${S_.toFixed(5)},${W_.toFixed(5)},${N_.toFixed(5)},${E_.toFixed(5)}`;
  const bbWide = `${(S_ - .12).toFixed(4)},${(W_ - .16).toFixed(4)},${(N_ + .12).toFixed(4)},${(E_ + .16).toFixed(4)}`;
  const q = `[out:json][timeout:90];
(
  nwr["name"]["leisure"~"^(park|pitch|sports_centre|playground|recreation_ground|stadium|garden|fitness_station|track)$"](${bb});
  nwr["name"]["amenity"~"^(school|college|university|community_centre|youth_centre|kindergarten)$"](${bb});
  nwr["name"]["building"~"^(sports_hall|school|college)$"](${bb});
  nwr["name"]["landuse"~"^(recreation_ground|residential|education)$"](${bb});
)->.f;
node.f; out qt;
(way.f; rel.f;); out tags bb qt;
node["name"]["place"~"^(neighbourhood|quarter|suburb|city|town|village)$"](${bbWide}); out qt;
(
${courts.map(t => `  way(around:70,${t.lat.toFixed(6)},${t.lng.toFixed(6)})["highway"]["name"];`).join('\n')}
); out tags geom qt;
${courts.map(t => `is_in(${t.lat.toFixed(6)},${t.lng.toFixed(6)})->.a;area.a["boundary"="administrative"]["admin_level"="8"]->.c;.c out tags;.c out count;`).join('\n')}`;
  const d = await overpass(q);
  const feats = [], places = [], streets = [], communes = []; let cur = null;
  (d.elements || []).forEach(e => {
    // communes : une ou zéro zone puis un élément « count » par terrain, dans l'ordre
    if (e.type === 'count') { communes.push(cur); cur = null; return; }
    if (e.type === 'area') { cur = e.tags || {}; return; }
    const tg = e.tags || {}; if (!tg.name) return;
    if (tg.highway && e.geometry) streets.push(e);
    else if (tg.place) places.push(e);
    else if (e.type === 'node') feats.push({ tags: tg, lat: e.lat, lon: e.lon, node: true });
    else if (e.bounds) feats.push({ tags: tg, b: e.bounds, lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 });
  });
  const out = new Map();
  for (const [ci, t] of courts.entries()) {
    const com = communes.length === courts.length ? communes[ci] : null;
    // 1) lieu qui contient le terrain (le plus précis), sinon lieu nommé à moins de 90 m
    let best = null, bestScore = Infinity;
    for (const f of feats) {
      if (GENERIC_RE.test(f.tags.name)) continue;
      const rank = PLACE_RANK(f.tags); let score;
      if (f.b) {
        const tol = .00025;
        const inside = t.lat >= f.b.minlat - tol && t.lat <= f.b.maxlat + tol && t.lng >= f.b.minlon - tol && t.lng <= f.b.maxlon + tol;
        const area = (f.b.maxlat - f.b.minlat) * (f.b.maxlon - f.b.minlon);
        if (inside && area < .0004) score = rank * 10 + Math.min(9, area * 1e5);           // contenu dedans
        else { const dm = distM(t.lat, t.lng, f.lat, f.lon); if (dm < 90) score = 60 + rank * 10 + dm / 10; }
      } else { const dm = distM(t.lat, t.lng, f.lat, f.lon); if (dm < (rank === 1 ? 60 : 90)) score = (dm < 30 ? rank * 10 + 5 : 60 + rank * 10) + dm / 10; }
      if (score !== undefined && score < bestScore) { bestScore = score; best = f; }
    }
    // 2) rue la plus proche
    let road = '', rd = 80;
    for (const w of streets) {
      for (let k = 1; k < w.geometry.length; k++) { const dm = segDist(t.lat, t.lng, w.geometry[k - 1], w.geometry[k]); if (dm < rd) { rd = dm; road = w.tags.name; } }
    }
    // 3) quartier et ville les plus proches
    let quartier = '', qd = 1800, city = '', cd = Infinity, cityTags = {};
    for (const p of places) {
      const dm = distM(t.lat, t.lng, p.lat, p.lon);
      if (/^(neighbourhood|quarter|suburb)$/.test(p.tags.place)) { if (dm < qd) { qd = dm; quartier = p.tags.name; } }
      else { const w = p.tags.place === 'city' ? dm * .55 : p.tags.place === 'town' ? dm * .8 : dm; if (w < cd) { cd = w; city = p.tags.name; cityTags = p.tags; } }
    }
    if (quartier && quartier === city) quartier = '';
    const ft = best ? best.tags : {};
    out.set(t.id, {
      place: best ? best.tags.name : '', placeKind: best ? KIND_OF(ft) : '',
      road: ft['addr:street'] && !road ? [ft['addr:housenumber'], ft['addr:street']].filter(Boolean).join(' ') : road,
      quartier, city: (com && com.name) || ft['addr:city'] || city,
      postcode: (com && (com.postal_code || com['addr:postcode'])) || (!com || !ft['addr:city'] || ft['addr:city'] === com.name ? ft['addr:postcode'] : '') || (!com || com.name === city ? cityTags.postal_code || cityTags['addr:postcode'] : '') || ''
    });
  }
  return out;
}
/* Regroupe les terrains par cases d'environ 5 km pour interroger OpenStreetMap par zone */
function cellsOf(list) {
  const m = new Map();
  list.forEach(t => { const k = Math.floor(t.lat / .045) + ':' + Math.floor(t.lng / .06); if (!m.has(k)) m.set(k, []); m.get(k).push(t); });
  const cells = [];
  m.forEach(arr => { for (let i = 0; i < arr.length; i += 60) cells.push(arr.slice(i, i + 60)); });
  return cells;
}
function needsRename(t, filter) {
  if (filter === 'redo') return t.renamedBy === 'osm' || t.aiSkipped || (!t.aiRenamedAt && isGeneric(t));
  if (filter === 'any') return !t.aiRenamedAt || t.renamedBy === 'osm';
  return !t.aiRenamedAt && isGeneric(t);
}
async function runRenamer({ scope, filter, mode, model, city, sh, engine = 'claude' }) {
  // noms déjà pris (terrains connus) pour éviter les doublons dans une même ville
  const used = new Set([...courtMap.values()].filter(t => t.name && !isGeneric(t) && t.renamedBy !== 'osm').map(t => (t.name + '|' + (t.city || '')).toLowerCase()));
  let wake = null; try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}
  Object.assign(ren, { running: true, stop: false, done: 0, changed: 0, total: 0, t0: Date.now() });
  const stats = () => {
    const st = $('#rn-stats', sh.el); if (!st) return;
    const min = (Date.now() - ren.t0) / 60000, rate = min > .2 ? ren.done / min : 0;
    const left = ren.total - ren.done, eta = rate ? Math.ceil(left / rate) : 0;
    st.innerHTML = `<b>${ren.done}</b> terrains analysés · <b>${ren.changed}</b> renommés${ren.total ? ' · ' + ren.total + ' à traiter' : ''}${rate ? ` · ${Math.round(rate)}/min${eta && ren.running ? ` · encore ~${eta < 60 ? eta + ' min' : Math.round(eta / 6) / 10 + ' h'} pour cette zone` : ''}` : ''}`;
    const p = $('#rn-prog', sh.el); if (p && ren.total) p.style.width = Math.min(100, ren.done / ren.total * 100) + '%';
  };
  const log = t => { const l = $('#rn-log', sh.el); if (l) { l.insertAdjacentHTML('afterbegin', `<div class="ai-tool done"><i class="fa-solid fa-check"></i><span>${t}</span></div>`); while (l.children.length > 150) l.lastChild.remove(); } };
  const parseTags = t => { try { return typeof t.osmTags === 'string' ? JSON.parse(t.osmTags) : (t.osmTags || {}); } catch (e) { return {}; } };

  async function proposeCell(cell) {
    let ctxMap;
    try { ctxMap = await osmContext(cell); }
    catch (e) {
      // OpenStreetMap (Overpass) indisponible : repli sur l'adresse terrain par terrain
      console.warn('overpass', e); ctxMap = new Map();
      for (const t of cell) { if (ren.stop) break; try { ctxMap.set(t.id, await nominatimReverse(t.lat, t.lng)); } catch (_) {} }
    }
    // ville manquante : complétée par une adresse (rare)
    for (const t of cell) { const g = ctxMap.get(t.id); if (g && !g.city && !ren.stop) { try { const n = await nominatimReverse(t.lat, t.lng); Object.assign(g, { city: n.city, postcode: g.postcode || n.postcode, road: g.road || n.road, quartier: g.quartier || n.quartier }); } catch (_) {} } }
    if (engine === 'free') return cell.map(t => freeProposal(t, ctxMap.get(t.id), parseTags(t), used)).filter(Boolean);
    const props = [];
    for (let k = 0; k < cell.length && !ren.stop; k += 15) {
      const part = cell.slice(k, k + 15);
      const ctx = part.map(t => { const g = ctxMap.get(t.id) || {}; return { id: t.id, nom_actuel: t.originalName || t.name || '', osm: parseTags(t), lieu: g.place, type_lieu: g.placeKind, rue: g.road, quartier: g.quartier, code_postal: g.postcode, ville: g.city, type_actuel: t.type, sol_actuel: t.sol }; });
      const res = await claude({ model, max_tokens: 3500, system: RENAME_PROMPT, messages: [{ role: 'user', content: JSON.stringify(ctx) }] });
      const txt = (res.content.find(b => b.type === 'text') || {}).text || '[]';
      try { props.push(...JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1))); } catch (e) { console.warn('JSON IA', txt); }
    }
    return props.filter(p => p && p.id && p.name && cell.some(t => t.id === p.id));
  }
  async function applyCell(cell, props) {
    if (mode === 'preview' && props.length) { const ok = await previewBatch(sh, props); props = props.filter(p => ok.has(p.id)); }
    const writes = db.batch(); let n = 0;
    props.forEach(p => {
      const t = courtMap.get(p.id); if (!t) return;
      const upd = { name: String(p.name).slice(0, 70), aiRenamedAt: TS(), renamedBy: engine === 'free' ? 'osm2' : 'ia', aiSkipped: FV.delete(), originalName: t.originalName || t.name || '' };
      ['address', 'city', 'description'].forEach(k => { if (p[k]) upd[k] = String(p[k]).slice(0, 300); });
      if (COURT_OPTS.type.includes(p.type)) upd.type = p.type;
      if (COURT_OPTS.sol.includes(p.sol)) upd.sol = p.sol;
      writes.update(db.collection('terrains').doc(p.id), upd);
      Object.assign(t, upd, { aiRenamedAt: new Date(), aiSkipped: false }); n++;
      log(`${esc(t.originalName || '—')} → <b>${esc(upd.name)}</b>`);
    });
    cell.filter(t => !props.some(p => p.id === t.id)).forEach(t => { writes.update(db.collection('terrains').doc(t.id), { aiRenamedAt: TS(), aiSkipped: true }); t.aiRenamedAt = new Date(); t.aiSkipped = true; });
    await writes.commit();
    ren.done += cell.length; ren.changed += n; stats(); syncCourtsSoon();
  }
  try {
    // 3 zones interrogées en parallèle (1 seule en mode aperçu pour valider dans l'ordre)
    const conc = mode === 'preview' ? 1 : 3;
    for await (const { list, next } of courtsForScope(scope, city, filter)) {
      const todo = list.filter(t => needsRename(t, filter));
      ren.total += todo.length; stats();
      const cells = cellsOf(todo); let ci = 0;
      const worker = async () => {
        while (ci < cells.length && !ren.stop) {
          const cell = cells[ci++];
          try { await applyCell(cell, await proposeCell(cell)); }
          catch (e) { console.warn('zone', e); log(`<span style="color:var(--red)">Zone ignorée : ${esc(e.message)}</span>`); ren.done += cell.length; stats(); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(conc, cells.length) }, worker));
      if (!ren.stop) next();
    }
    if (ren.changed) logAction(`${engine === 'free' ? 'OpenStreetMap' : 'IA'} : ${ren.changed} terrains renommés`, engine === 'free' ? '🗺️' : '🤖');
    toast(ren.stop ? 'Renommage en pause' : `Terminé : ${ren.changed} terrains renommés`, '✨');
  } finally { ren.running = false; ren.stop = false; stats(); try { wake && wake.release(); } catch (e) {} }
}
const RENAME_PROMPT = `Tu nommes des terrains de basket de rue en France pour l'app CourtUp. Pour chaque terrain, à partir des tags OpenStreetMap du terrain et du lieu réel qui le contient ou le touche (lieu + type_lieu : park, school, sports_centre…), de la rue, du quartier et de la ville, propose :
- name : un nom court, naturel et unique, comme les joueurs l'appellent (ex. « City stade du parc de la Mosson », « Playground Jules Ferry », « Terrain de basket de la Croix-Rousse », « Gymnase Léo Lagrange »). Utilise le nom OSM du terrain s'il est bon. Jamais de numéro, jamais « Terrain 123 ». Majuscules françaises correctes.
- address : « rue, code postal ville » si connu
- city
- type : Extérieur | Intérieur | Couvert | Demi-terrain (indoor=yes ou gymnase → Intérieur ; covered=yes → Couvert ; hoops=1 → Demi-terrain)
- sol : Bitume | Béton | Parquet | Sol synthétique | Carrelage | Gravier (surface=asphalt→Bitume, concrete→Béton, wood→Parquet, tartan/acrylic/rubber/artificial→Sol synthétique, gravel→Gravier)
- description : une phrase utile (accès, éclairage si lit=yes, nombre de paniers si hoops connu, environnement)
- confidence : 0 à 1
Réponds UNIQUEMENT par un tableau JSON [{"id","name","address","city","type","sol","description","confidence"}].`;
function previewBatch(sh, props) {
  return new Promise(resolve => {
    const box = $('#rn-preview', sh.el);
    box.innerHTML = `<div class="ren-prev"><b>Propositions à valider</b>${props.map(p => { const t = courtMap.get(p.id) || {}; return `<label class="ren-row"><input type="checkbox" checked value="${esc(p.id)}"><div><small>${esc(t.name || 'Sans nom')}</small><b>${esc(p.name)}</b><span>${esc([p.address, p.type, p.sol].filter(Boolean).join(' · '))}</span></div></label>`; }).join('')}
      <div class="dialog-btns"><button class="btn btn-ghost btn-sm" data-r="skip">Ignorer ce lot</button><button class="btn btn-ball btn-sm" data-r="ok">Appliquer la sélection</button></div></div>`;
    box.scrollIntoView({ behavior: 'smooth' });
    box.onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      const ok = new Set(b.dataset.r === 'ok' ? $$('input:checked', box).map(i => i.value) : []);
      box.innerHTML = ''; box.onclick = null; resolve(ok);
    };
  });
}
