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
      await db.collection('terrains').doc(i.court_id).update({ ...f, editedByAI: TS() }); dropCourtCache();
      Object.assign(courtMap.get(i.court_id) || {}, f); syncCourtsSoon();
      logAction('IA : terrain modifié — ' + (f.name || t.name), '🤖');
      return { ok: true };
    }
    case 'delete_court': {
      const t = await getCourt(i.court_id);
      await db.collection('terrains').doc(i.court_id).delete(); courtMap.delete(i.court_id); syncCourtsSoon(); dropCourtCache();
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
      const q = i.query.toLowerCase(); const s = await db.collection('players').get(); const em = await privateEmails();
      return { joueurs: s.docs.map(d => ({ id: d.id, ...d.data(), email: em.get(d.id) || d.data().email || '' })).filter(p => [p.name, p.email, p.city].some(v => (v || '').toLowerCase().includes(q))).slice(0, 25).map(p => ({ id: p.id, nom: p.name, email: p.email, ville: p.city, xp: p.xp || 0, avertissements: p.warnings || 0, suspendu: !!p.banned })) };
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
      for (let k = 0; k < ids.length; k += 10) { const b = db.batch(); ids.slice(k, k + 10).forEach(id => b.set(db.collection('notifications').doc(), { toId: id, fromId: 'system', fromName: 'CourtUp', type: 'broadcast', title: 'Annonce', body: i.message, read: false, createdAt: TS() })); await b.commit(); }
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
      if (b.type === 'tool_use') html += `<div class="ai-tool ${b._state || ''}" data-tool="${esc(b.id)}"><i class="fa-solid ${b._state === 'done' ? 'fa-check' : b._state === 'refused' ? 'fa-xmark' : b._state === 'wait' ? 'fa-hand' : 'fa-gear fa-spin'}"></i><span>${esc(AI_LABEL[b.name] ? AI_LABEL[b.name](b.input) : toolLabel(b.name))}</span>
        ${b._state === 'wait' ? `<div class="ai-confirm"><button class="btn btn-ghost btn-xs" data-ai="no" data-id="${esc(b.id)}">Annuler</button><button class="btn ${AI_CONFIRM[b.name] && /delete|ban|reject/.test(b.name) ? 'btn-danger' : 'btn-ball'} btn-xs" data-ai="yes" data-id="${esc(b.id)}">Confirmer</button></div>` : ''}</div>`;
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
const GENERIC_RE = /^\s*(city[\s-]?stade|citystade|city|terrain( de)?( de)?( basket(-?ball)?)?|terrain multi-?sports?|playground|basket(-?ball)?|plateau( sportif)?|gymnase|salle( de sport)?|panier|aire de jeux|street ?basket|[a-z]{1,5}|test\w*|\W*)(\s*osm)?\s*[#n°]*\s*\d*\s*$/i;
const isGeneric = t => !t.name || GENERIC_RE.test(t.name) || /^\d+$/.test(t.name);
const ren = { running: false, stop: false, done: 0, total: 0, changed: 0, log: [] };

/* ───── Renommage gratuit, sans IA : règles à partir d'OpenStreetMap ───── */
const MASC = /^(parc|square|jardin|stade|gymnase|complexe|coll[eè]ge|lyc[eé]e|groupe|espace|[eé]tablissement|enclos|[iî]lot|centre|quartier|bois|domaine|plateau|parking|port|march[eé]|camping|village|hameau|lotissement|clos|mail|cours|quai|boulevard|chemin|parvis|pr[eé]|val|mont|fort|palais|foyer|club|city|terrain|site|secteur|square|rond-point|carrefour|campus|p[oô]le|plan)\b/i;
const FEM = /^(place|plaine|base|r[eé]sidence|cit[eé]|salle|halle|promenade|avenue|rue|all[eé]e|prairie|maison|zone|ferme|for[eê]t|colline|esplanade|coul[eé]e|route|impasse|butte|marina|plage|[eé]cole|aire|[iî]le|[eé]glise|cour|ville|for[eê]t|base|piscine|patinoire|m[eé]diath[eè]que|universit[eé]|facult[eé]|voie|traverse|mont[eé]e|descente|sente|cit[eé])\b/i;
const SELF = /^(stade|gymnase|city[\s-]?stade|playground|terrain|complexe sportif|salle (de sport|omnisports|des sports)|palais des sports|halle des sports|plateaux? (sportifs?|eps)|street)/i;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function ofPlace(p) {
  const low = p.charAt(0).toLowerCase() + p.slice(1), vowel = /^[aeiouyéèêàâîôûh]/i.test(p) && !/^h[aâ]/i.test(p);
  if (MASC.test(p)) return (vowel ? "de l'" : 'du ') + low;
  if (FEM.test(p)) return (vowel ? "de l'" : 'de la ') + low;
  return '– ' + p; // nom propre (quartier, lieu-dit…) : pas d'article
}
/** Pas deux terrains du même nom dans la même ville : on précise la rue, sinon « – terrain 2 » */
function uniqueName(name, city, street, used) {
  name = cap(String(name).replace(/\s+/g, ' ').trim()).slice(0, 70);
  const k = n => (n + '|' + (city || '')).toLowerCase();
  if (used.has(k(name))) {
    const withStreet = street && !name.toLowerCase().includes(street.toLowerCase()) ? `${name} (${street})`.slice(0, 70) : '';
    if (withStreet && !used.has(k(withStreet))) name = withStreet;
    else { let i = 2; while (used.has(k(`${name} – terrain ${i}`))) i++; name = `${name} – terrain ${i}`; }
  }
  used.add(k(name));
  return name;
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
  else if (geo.quartier) name = `${kind} – ${geo.quartier}`;
  else if (street) name = `${kind} ${ofPlace(street)}`;
  else if (geo.city) name = `${kind} – ${geo.city}`;
  else return null;
  name = uniqueName(name, geo.city, street, used);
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
/* ═════ Données officielles françaises (rapides, sans clé) ═════
   • Recensement des équipements sportifs (ministère des Sports) : vrais noms des terrains et city-stades
   • Base Adresse Nationale : rue, code postal, commune
   • Lieux IGN (Géoplateforme) : parc, école, stade, quartier autour du terrain
   • Découpage administratif (geo.api.gouv.fr) : communes et départements */
const FR = {
  geo: 'https://geo.api.gouv.fr',
  es: 'https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/data-es/records',
  ban: 'https://api-adresse.data.gouv.fr/reverse/',
  poi: 'https://data.geopf.fr/geocodage/reverse'
};
async function jget(url, tries = 5) {
  let last;
  for (let a = 0; a < tries; a++) {
    try {
      const r = await fetch(url);
      if (r.status === 429 || r.status >= 500) { last = new Error('Service occupé (' + r.status + ')'); await sleep(800 * (a + 1)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { last = e; await sleep(600 * (a + 1)); }
  }
  throw last;
}
/** Exécute fn sur chaque élément avec n appels en parallèle au maximum */
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length && !ren.stop) { const k = i++; await fn(items[k], k); } }));
}
const bboxOf = c => { const p = c.bbox && c.bbox.coordinates && c.bbox.coordinates[0]; if (!p) return null; const la = p.map(x => x[1]), ln = p.map(x => x[0]); return { s: Math.min(...la), n: Math.max(...la), w: Math.min(...ln), e: Math.max(...ln) }; };
const inBox = (t, b, tol = .002) => b && t.lat >= b.s - tol && t.lat <= b.n + tol && t.lng >= b.w - tol && t.lng <= b.e + tol;
async function communeAt(lat, lng) {
  const r = await jget(`${FR.geo}/communes?lat=${lat}&lon=${lng}&fields=nom,code,codesPostaux,departement`);
  return r && r[0] || null;
}
const ES_TYPES = ['Terrain de basket-ball', 'Multisports/City-stades', 'Plateau EPS', 'Terrain mixte', 'Salle multisports (gymnase)'];
async function equipmentsOf(code) {
  const where = `new_code="${code}" and equip_type_name in (${ES_TYPES.map(x => `"${x}"`).join(',')})`;
  const sel = 'inst_nom,equip_nom,equip_type_name,inst_adresse,inst_cp,equip_coordonnees,equip_sol,equip_nature,equip_eclair';
  const out = [];
  for (let off = 0; off < 1000; off += 100) {
    const r = await jget(`${FR.es}?limit=100&offset=${off}&select=${sel}&where=${encodeURIComponent(where)}`);
    (r.results || []).forEach(e => { if (e.equip_coordonnees && e.equip_coordonnees.lat) out.push(e); });
    if (!r.results || r.results.length < 100) break;
  }
  // « terrain mixte » seulement s'il s'agit de basket
  return out.filter(e => e.equip_type_name !== 'Terrain mixte' || /basket/i.test(e.equip_nom || ''));
}
const POI_OK = /parc|jardin|square|espace vert|enseignement|[eé]cole|coll[eè]ge|lyc[eé]e|universit|stade|sport|gymnase|terrain|loisir|aire de jeux|base de plein air|camping|cit[eé]|r[eé]sidence/i;
/* Un nom de lieu n'est retenu que s'il contient un vrai nom propre (pas « Petit terrain multi-sports ») */
const PLACE_GENERIC = /\b(petits?|grands?|terrains?|multi-?sports?|sports?|de|du|des|la|le|les|l|d|football|foot|tennis|rugby|p[eé]tanque|boules?|boulodrome|handball|volley(-?ball)?|skate(park)?|basket(-?ball)?|city|stade|aire|jeux|loisirs?|espace|vert|plateau|eps|sportifs?|parking|salle|gymnase|parc|jardin|square|groupe|scolaire|[eé]cole|coll[eè]ge|lyc[eé]e|maternelle|[eé]l[eé]mentaire|primaire|complexe|centre|public|municipale?|\d+)\b/gi;
const hasProperName = nm => nm.replace(PLACE_GENERIC, ' ').replace(/[^\p{L}]+/gu, '').length >= 3;
async function poiNear(lat, lng) {
  const r = await jget(`${FR.poi}?lon=${lng}&lat=${lat}&index=poi&limit=20`);
  let place = '', placeKind = '', quartier = '', best = Infinity;
  for (const f of r.features || []) {
    const p = f.properties || {}, cats = (p.category || []).join(' ').toLowerCase(), nm = titleFix(p.toponym || (p.name || [])[0] || '');
    if (!nm) continue;
    if (!quartier && /quartier/.test(cats) && p.distance < 1500) quartier = nm;
    if (p.distance > 140 || /quartier|transport|culte|lieu-dit|commerce|sant[eé]/.test(cats) || !POI_OK.test(cats) || GENERIC_RE.test(nm) || !hasProperName(nm)) continue;
    // écoles et parcs d'abord, puis équipements sportifs nommés, à distance égale
    const prio = /enseignement|[eé]cole|coll[eè]ge|lyc[eé]e|parc|jardin|square|espace vert/.test(cats) ? 0 : /sport|stade|gymnase/.test(cats) ? 40 : 80;
    const score = prio + p.distance;
    if (score < best) { best = score; place = nm; placeKind = (p.category || [])[0] || ''; }
  }
  return { place, placeKind, quartier };
}
async function banAt(lat, lng) {
  const r = await jget(`${FR.ban}?lon=${lng}&lat=${lat}&limit=1`);
  const p = (r.features && r.features[0] && r.features[0].properties) || {};
  return { road: p.street || (p.type === 'street' ? p.name : '') || '', postcode: p.postcode || '', city: p.city || '', citycode: p.citycode || '' };
}
/* Nom à partir de la fiche officielle de l'équipement */
const titleFix = s => {
  s = String(s || '').replace(/\s+-\s+/g, ' – ').replace(/\s+/g, ' ').trim();
  // mots écrits tout en majuscules → « Normal » (sigles courts gardés : EPS, UNSS…)
  s = s.replace(/[\p{Lu}][\p{Lu}'’-]{4,}/gu, w => w.charAt(0) + w.slice(1).toLowerCase())
       .replace(/\s(De|Du|Des|La|Le|Les|Et|Sur|Sous|En|Au|Aux)\s/g, w => w.toLowerCase())
       .replace(/\bPlateau EPS\b/gi, 'Plateau sportif').replace(/\s*\bCanton\s*\d+\b/gi, '');
  // noms communs en minuscules après le premier mot (« Terrain de basket du lycée Joffre »)
  return s.replace(/(\S)(\s+)(Terrains?|Basket(?:-[Bb]all)?|Ball|City|Stade|Plateaux?|Multisports?|Sportifs?|Sportives?|Lyc[ée]e|Coll[èe]ge|[ÉE]cole|Parc|Jardin|Square|Complexe|Gymnase|Salle|Haut|Bas|Ext[ée]rieurs?|Couverts?|Groupe|Scolaire|Municipal|Municipale|Maternelle|[ÉE]l[ée]mentaire|Primaire|Historique|Public|Publique)\b/g, (m, a, sp, w) => a + sp + w.toLowerCase());
};
const EQ_GENERIC = /\b(terrains?|de|du|des|la|le|basket|basket-?ball|ball|city|stade|citystade|city-stade|multisports?|multi|sports?|plateau|plateaux|eps|sportifs?|ext[eé]rieurs?|couverts?|aire|jeux|n°|no|num[eé]ro|petit|grand|\d+)\b/gi;
const KIND_ES = { 'Multisports/City-stades': 'City stade', 'Terrain de basket-ball': 'Terrain de basket', 'Plateau EPS': 'Plateau sportif', 'Salle multisports (gymnase)': 'Gymnase', 'Terrain mixte': 'Terrain de basket' };
function equipProposal(t, e, ctx, used) {
  const kind = KIND_ES[e.equip_type_name] || 'Terrain de basket';
  const eq = titleFix(e.equip_nom), inst = titleFix(e.inst_nom);
  const rest = eq.replace(EQ_GENERIC, ' ').replace(/[–\-()/.,]+/g, ' ').trim();
  const instOk = inst && !GENERIC_RE.test(inst) && !/^[A-Z.\s&]{2,12}$/.test(e.inst_nom || '');
  let name;
  if (rest.length >= 3) name = SELF.test(eq) ? eq : `${kind} – ${eq}`;                    // nom officiel précis
  else if (instOk) name = kind === 'Gymnase' && /^gymnase/i.test(inst) ? inst : `${kind} ${ofPlace(inst)}`;
  else if (ctx.place) name = `${kind} ${ofPlace(ctx.place)}`;
  else if (ctx.road) name = `${kind} ${ofPlace(ctx.road)}`;
  else name = `${kind} – ${ctx.city}`;
  name = uniqueName(name, ctx.city, ctx.road, used);
  const nat = e.equip_nature || '';
  const type = /int[eé]rieur|salle/i.test(nat) || kind === 'Gymnase' ? 'Intérieur' : /couvert|d[eé]couvrable/i.test(nat) && !/^d[eé]couvert$/i.test(nat) ? 'Couvert' : 'Extérieur';
  const solRaw = (e.equip_sol || '').toLowerCase();
  const sol = /bitume|enrob/.test(solRaw) ? 'Bitume' : /b[eé]ton/.test(solRaw) ? 'Béton' : /parquet|bois/.test(solRaw) ? 'Parquet' : /synth|r[eé]sine|caoutchouc|polyur/.test(solRaw) ? 'Sol synthétique' : /carrel/.test(solRaw) ? 'Carrelage' : /stabilis|cendr|gravier|sable/.test(solRaw) ? 'Gravier' : '';
  const lit = e.equip_eclair === true || e.equip_eclair === 'true';
  const bits = [`${type === 'Intérieur' ? 'Terrain intérieur' : type === 'Couvert' ? 'Terrain couvert' : 'Terrain extérieur'}${sol ? ' en ' + sol.toLowerCase() : ''}`];
  if (lit) bits.push('éclairé le soir');
  const lowN = name.toLowerCase();
  const near = [instOk && !lowN.includes(inst.toLowerCase()) ? inst : '', ctx.quartier && !lowN.includes(ctx.quartier.toLowerCase()) ? 'quartier ' + ctx.quartier : ''].filter(Boolean).join(', ');
  const description = bits.join(', ') + '.' + (near ? ` ${near}.` : '');
  const street = ctx.road || titleFix(e.inst_adresse || '');
  const address = [street, [ctx.postcode || e.inst_cp, ctx.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { id: t.id, name, address, city: ctx.city, citycode: ctx.citycode, type, sol, description, confidence: .95, source: 'officiel' };
}
/** Associe chaque terrain à l'équipement officiel le plus proche (100 m max, un équipement par terrain) */
function matchEquipments(courts, equips, indoorOk) {
  const pairs = [];
  courts.forEach(t => equips.forEach((e, k) => {
    if (e.equip_type_name === 'Salle multisports (gymnase)' && !indoorOk(t)) return;
    const d = distM(t.lat, t.lng, e.equip_coordonnees.lat, e.equip_coordonnees.lon);
    if (d <= 100) pairs.push([d, t.id, k]);
  }));
  pairs.sort((a, b) => a[0] - b[0]);
  const m = new Map(), usedE = new Set();
  pairs.forEach(([d, id, k]) => { if (!m.has(id) && !usedE.has(k)) { m.set(id, equips[k]); usedE.add(k); } });
  return m;
}

/* ═════ Renommeur ville par ville ═════ */
let renDeps = null;
async function departements() { if (!renDeps) renDeps = await jget(`${FR.geo}/departements?fields=nom,code`); return renDeps; }
function openRenamer() {
  const hasKey = !!aiKey();
  const st = { commune: null };
  const sh = sheet({
    title: 'Renommer les terrains', full: true,
    body: `<p class="muted-sm" style="font-weight:500;line-height:1.5;margin-bottom:14px">Ville par ville, à partir des données officielles : recensement des équipements sportifs (vrais noms des terrains et city-stades), Base Adresse Nationale et lieux IGN (parc, école, quartier). Adresse, commune, type, sol et éclairage sont complétés. L'ancien nom est gardé dans « originalName ».</p>
      <div class="step-label">Moteur</div>
      <div class="choice-grid c2" id="rn-engine"><button class="choice ${hasKey ? '' : 'on'}" data-v="free"><span>🆓</span>Gratuit<br><small style="font-weight:500;color:var(--muted)">Données officielles</small></button><button class="choice ${hasKey ? 'on' : ''}" data-v="claude"><span>🤖</span>IA Claude<br><small style="font-weight:500;color:var(--muted)">${hasKey ? 'Mêmes données, noms rédigés par l’IA' : 'Clé API nécessaire'}</small></button></div>
      <div class="step-label">Où ?</div>
      <div class="choice-grid c2" id="rn-scope"><button class="choice on" data-v="city"><span>🏙️</span>Une ville</button><button class="choice" data-v="dep"><span>🗺️</span>Un département<br><small style="font-weight:500;color:var(--muted)">ville par ville</small></button><button class="choice" data-v="all"><span>🇫🇷</span>Toute la France<br><small style="font-weight:500;color:var(--muted)">ville par ville</small></button></div>
      <div id="rn-city-w"><label class="field"><span>Ville</span><input id="rn-city" placeholder="Montpellier, Cholet, Paris…" autocomplete="off"></label><div class="rn-sugg" id="rn-sugg"></div></div>
      <label class="field hidden" id="rn-dep-w"><span>Département</span><select id="rn-dep"><option value="">Chargement…</option></select></label>
      <div class="step-label">Quels noms ?</div>
      <div class="choice-grid c2" id="rn-filter"><button class="choice on" data-v="generic"><span>🏷️</span>Seulement les noms génériques</button><button class="choice" data-v="redo"><span>🔁</span>Génériques + refaire les renommages automatiques</button><button class="choice" data-v="any"><span>✏️</span>Tous (y compris corrects)</button></div>
      <div class="step-label">Mode</div>
      <div class="choice-grid c2" id="rn-mode"><button class="choice on" data-v="preview"><span>👀</span>Aperçu : je valide chaque ville</button><button class="choice" data-v="auto"><span>⚡</span>Automatique</button></div>
      <label class="field ${hasKey ? '' : 'hidden'}" id="rn-model-w"><span>Modèle</span><select id="rn-model"><option value="claude-haiku-5-5">Claude Haiku 5.5 — économique, conseillé pour la masse</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 — plus précis</option></select></label>
      <div class="ren-city" id="rn-city-now"></div>
      <div class="ren-stats" id="rn-stats">${ren.running ? '' : 'Prêt.'}</div>
      <div class="progress"><i id="rn-prog"></i></div>
      <div id="rn-preview"></div>
      <div class="ai-log" id="rn-log" style="margin-top:10px"></div>`,
    foot: `<button class="btn btn-ghost" id="rn-stop" style="flex:0 0 auto" disabled><i class="fa-solid fa-pause"></i> Pause</button><button class="btn btn-ball" id="rn-go"><i class="fa-solid fa-wand-magic-sparkles"></i> Lancer</button>`
  });
  const $s = q => $(q, sh.el);
  const val = id => $('#' + id + ' .choice.on', sh.el).dataset.v;
  departements().then(d => { $s('#rn-dep').innerHTML = d.map(x => `<option value="${esc(x.code)}">${esc(x.code)} · ${esc(x.nom)}</option>`).join(''); }).catch(() => { $s('#rn-dep').innerHTML = '<option value="">Liste indisponible</option>'; });
  // recherche de ville
  const sugg = debounce(async q => {
    if (q.length < 2) { $s('#rn-sugg').innerHTML = ''; return; }
    try {
      const r = await jget(`${FR.geo}/communes?nom=${encodeURIComponent(q)}&fields=nom,code,codesPostaux,departement,bbox,population&boost=population&limit=6`, 2);
      $s('#rn-sugg').innerHTML = r.map((c, k) => `<button class="rn-s ${st.commune && st.commune.code === c.code ? 'on' : ''}" data-k="${k}"><b>${esc(c.nom)}</b><small>${esc((c.codesPostaux || [])[0] || '')} · ${esc(c.departement ? c.departement.nom : '')}</small></button>`).join('');
      $s('#rn-sugg').__list = r;
      if (r[0] && r[0].nom.toLowerCase() === q.toLowerCase()) st.commune = r[0];
    } catch (e) {}
  }, 250);
  $s('#rn-city').addEventListener('input', e => { st.commune = null; sugg(e.target.value.trim()); });
  $s('#rn-sugg').addEventListener('click', e => {
    const b = e.target.closest('.rn-s'); if (!b) return;
    st.commune = $s('#rn-sugg').__list[+b.dataset.k]; $s('#rn-city').value = st.commune.nom;
    $$('.rn-s', sh.el).forEach(x => x.classList.toggle('on', x === b));
  });
  sh.el.addEventListener('click', e => {
    const c = e.target.closest('.choice'); if (!c) return;
    $$('.choice', c.parentElement).forEach(x => x.classList.toggle('on', x === c));
    $s('#rn-city-w').classList.toggle('hidden', val('rn-scope') !== 'city');
    $s('#rn-dep-w').classList.toggle('hidden', val('rn-scope') !== 'dep');
    $s('#rn-model-w').classList.toggle('hidden', val('rn-engine') !== 'claude');
  });
  $s('#rn-stop').addEventListener('click', () => { ren.stop = true; $s('#rn-stats').textContent = 'Pause demandée, fin de la ville en cours…'; });
  $s('#rn-go').addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (ren.running) return;
    const scope = val('rn-scope'), filter = val('rn-filter'), mode = val('rn-mode'), model = $s('#rn-model').value, engine = val('rn-engine');
    if (engine === 'claude' && !aiKey()) return toast("Ajoute d'abord ta clé API dans l'onglet Assistant IA, ou choisis le moteur gratuit", '🔑', 'err');
    let target = null;
    if (scope === 'city') {
      if (!st.commune) { const q = $s('#rn-city').value.trim(); if (!q) return toast('Indique une ville', '🏙️'); try { st.commune = (await jget(`${FR.geo}/communes?nom=${encodeURIComponent(q)}&fields=nom,code,codesPostaux,departement,bbox,population&boost=population&limit=1`))[0]; } catch (_) {} }
      if (!st.commune) return toast('Ville introuvable', '⚠️', 'err');
      target = st.commune;
    }
    if (scope === 'dep') { target = $s('#rn-dep').value; if (!target) return toast('Choisis un département', '🗺️'); }
    if (scope === 'all' && !await confirmBox('Toute la France, ville par ville ?', 'Les départements sont traités un par un, et dans chaque département les villes une par une. Compte environ 20 à 40 minutes pour toute la base, en laissant cette page ouverte. Tu peux mettre en pause et reprendre plus tard : la progression est gardée.', 'Lancer', false)) return;
    btn.disabled = true; $s('#rn-stop').disabled = false;
    try { await runRenamer({ scope, target, filter, mode, model, engine, sh }); } catch (err) { toast(err.message, '⚠️', 'err'); }
    btn.disabled = false; $s('#rn-stop').disabled = true;
  });
}
window.openRenamer = openRenamer;
A.openRenamer = openRenamer;

function needsRename(t, filter) {
  if (filter === 'redo') return /^osm/.test(t.renamedBy || '') || t.aiSkipped || (!t.aiRenamedAt && isGeneric(t));
  if (filter === 'any') return !t.aiRenamedAt || /^osm/.test(t.renamedBy || '');
  return !t.aiRenamedAt && isGeneric(t);
}
/** Charge depuis la base tous les terrains d'un rectangle (par bandes de latitude) */
async function courtsInBox(b) {
  const out = [];
  for (let lat = b.s - .002; lat < b.n + .002; lat += .5) {
    const s = await db.collection('terrains').where('lat', '>=', lat).where('lat', '<', Math.min(lat + .5, b.n + .002)).get();
    s.docs.forEach(d => { const v = d.data(); if (v.lng >= b.w - .002 && v.lng <= b.e + .002) { upsertCourt(d.id, v); const t = courtMap.get(d.id); if (t) out.push(t); } });
  }
  return out;
}
async function runRenamer({ scope, target, filter, mode, model, engine, sh }) {
  const used = new Set([...courtMap.values()].filter(t => t.name && !isGeneric(t) && !/^osm/.test(t.renamedBy || '')).map(t => (t.name + '|' + (t.city || '')).toLowerCase()));
  let wake = null; try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}
  Object.assign(ren, { running: true, stop: false, done: 0, changed: 0, total: 0, t0: Date.now(), cities: 0, citiesTotal: 0 });
  const $s = q => $(q, sh.el);
  const stats = () => {
    const st = $s('#rn-stats'); if (!st) return;
    const min = (Date.now() - ren.t0) / 60000, rate = min > .2 ? ren.done / min : 0;
    st.innerHTML = `<b>${ren.done}</b> terrains analysés · <b>${ren.changed}</b> renommés${ren.citiesTotal ? ` · ville ${ren.cities}/${ren.citiesTotal}` : ''}${rate ? ` · ${Math.round(rate)} terrains/min` : ''}`;
    const p = $s('#rn-prog'); if (p) p.style.width = (ren.citiesTotal ? Math.min(100, ren.cities / ren.citiesTotal * 100) : ren.total ? Math.min(100, ren.done / ren.total * 100) : 0) + '%';
  };
  const cityNow = html => { const c = $s('#rn-city-now'); if (c) c.innerHTML = html; };
  const log = t => { const l = $s('#rn-log'); if (l) { l.insertAdjacentHTML('afterbegin', `<div class="ai-tool done"><i class="fa-solid fa-check"></i><span>${t}</span></div>`); while (l.children.length > 200) l.lastChild.remove(); } };
  const parseTags = t => { try { return typeof t.osmTags === 'string' ? JSON.parse(t.osmTags) : (t.osmTags || {}); } catch (e) { return {}; } };
  const indoorOk = t => t.type === 'Intérieur' || parseTags(t).indoor === 'yes';

  /* Une ville : équipements officiels (1 appel) + adresse/lieux pour les terrains restants */
  async function doCity(commune, courts, label) {
    if (!courts.length || ren.stop) return;
    cityNow(`<i class="fa-solid fa-city"></i> <b>${esc(commune.nom)}</b> ${label ? `<small>${esc(label)}</small>` : ''} · ${courts.length} terrain${courts.length > 1 ? 's' : ''}`);
    ren.total += courts.length; stats();
    let equips = [];
    try { equips = await equipmentsOf(commune.code); } catch (e) { console.warn('équipements', e); }
    const match = matchEquipments(courts, equips, indoorOk);
    const ctx = new Map();
    await pool(courts, 10, async t => {
      const [ban, poi] = await Promise.all([banAt(t.lat, t.lng).catch(() => ({})), poiNear(t.lat, t.lng).catch(() => ({}))]);
      ctx.set(t.id, { ...poi, road: ban.road || '', postcode: ban.postcode || (commune.codesPostaux || [])[0] || '', city: commune.nom, citycode: commune.code });
    });
    if (ren.stop) return;
    let props = [];
    if (engine === 'free') {
      // les terrains avec fiche officielle d'abord (noms les plus fiables), puis les autres
      courts.filter(t => match.has(t.id)).forEach(t => props.push(equipProposal(t, match.get(t.id), ctx.get(t.id), used)));
      courts.filter(t => !match.has(t.id)).forEach(t => { const p = freeProposal(t, ctx.get(t.id), parseTags(t), used); if (p) props.push({ ...p, citycode: commune.code, source: 'lieux' }); });
    } else {
      for (let k = 0; k < courts.length && !ren.stop; k += 15) {
        const part = courts.slice(k, k + 15).map(t => { const g = ctx.get(t.id) || {}, e = match.get(t.id); return { id: t.id, nom_actuel: t.originalName || t.name || '', equipement_officiel: e ? { installation: e.inst_nom, equipement: e.equip_nom, type: e.equip_type_name, nature: e.equip_nature, sol: e.equip_sol, eclairage: e.equip_eclair, adresse: e.inst_adresse, cp: e.inst_cp } : null, lieu_proche: g.place, type_lieu: g.placeKind, quartier: g.quartier, rue: g.road, code_postal: g.postcode, ville: commune.nom, osm: parseTags(t) }; });
        const res = await claude({ model, max_tokens: 3500, system: RENAME_PROMPT, messages: [{ role: 'user', content: JSON.stringify(part) }] });
        const txt = (res.content.find(b => b.type === 'text') || {}).text || '[]';
        try { JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1)).forEach(p => { if (p && p.id && p.name && courts.some(t => t.id === p.id)) { p.name = uniqueName(p.name, commune.nom, (ctx.get(p.id) || {}).road, used); p.citycode = commune.code; props.push(p); } }); } catch (e) { console.warn('JSON IA', txt); }
      }
    }
    if (mode === 'preview' && props.length) { const ok = await previewBatch(sh, props, commune.nom); props = props.filter(p => ok.has(p.id)); }
    const writes = db.batch(); let n = 0;
    props.forEach(p => {
      const t = courtMap.get(p.id); if (!t) return;
      const upd = { name: String(p.name).slice(0, 70), aiRenamedAt: TS(), renamedBy: engine === 'free' ? 'fr-' + (p.source || 'lieux') : 'ia', aiSkipped: FV.delete(), originalName: t.originalName || t.name || '' };
      ['address', 'city', 'description', 'citycode'].forEach(k => { if (p[k]) upd[k] = String(p[k]).slice(0, 300); });
      if (COURT_OPTS.type.includes(p.type)) upd.type = p.type;
      if (COURT_OPTS.sol.includes(p.sol)) upd.sol = p.sol;
      writes.update(db.collection('terrains').doc(p.id), upd);
      Object.assign(t, upd, { aiRenamedAt: new Date(), aiSkipped: false }); n++;
      log(`${p.source === 'officiel' ? '🏛️' : '📍'} ${esc(t.originalName || '—')} → <b>${esc(upd.name)}</b> <small style="color:var(--faint)">${esc(commune.nom)}</small>`);
    });
    courts.filter(t => !props.some(p => p.id === t.id)).forEach(t => { writes.update(db.collection('terrains').doc(t.id), { aiRenamedAt: TS(), aiSkipped: true }); t.aiRenamedAt = new Date(); t.aiSkipped = true; });
    await writes.commit(); dropCourtCache();
    ren.done += courts.length; ren.changed += n; stats(); syncCourtsSoon();
  }
  /* Un département : ses communes, puis ville par ville */
  async function doDep(code) {
    const dep = (await departements()).find(d => d.code === code) || { code, nom: code };
    cityNow(`<i class="fa-solid fa-map"></i> Département <b>${esc(dep.code)} · ${esc(dep.nom)}</b> : chargement…`);
    const communes = await jget(`${FR.geo}/departements/${code}/communes?fields=nom,code,codesPostaux,bbox,population`);
    const boxes = communes.map(c => ({ c, b: bboxOf(c) })).filter(x => x.b);
    if (!boxes.length) return;
    const box = { s: Math.min(...boxes.map(x => x.b.s)), n: Math.max(...boxes.map(x => x.b.n)), w: Math.min(...boxes.map(x => x.b.w)), e: Math.max(...boxes.map(x => x.b.e)) };
    const todo = (await courtsInBox(box)).filter(t => needsRename(t, filter));
    // commune de chaque terrain : rectangle unique, sinon question exacte au découpage officiel
    const byCode = new Map();
    await pool(todo, 8, async t => {
      const cands = boxes.filter(x => inBox(t, x.b, 0));
      let c = cands.length === 1 ? cands[0].c : null;
      if (!c) { try { const r = await communeAt(t.lat, t.lng); if (r && r.departement && r.departement.code === code) c = communes.find(x => x.code === r.code) || r; } catch (_) {} }
      if (!c) return;
      if (!byCode.has(c.code)) byCode.set(c.code, { c, list: [] });
      byCode.get(c.code).list.push(t);
    });
    const cities = [...byCode.values()].sort((a, b) => (b.c.population || 0) - (a.c.population || 0));
    ren.citiesTotal += cities.length; stats();
    for (const { c, list } of cities) {
      if (ren.stop) break;
      try { await doCity(c, list, `${dep.code} · ${dep.nom}`); } catch (e) { log(`<span style="color:var(--red)">${esc(c.nom)} ignorée : ${esc(e.message)}</span>`); }
      ren.cities++; stats();
    }
  }
  try {
    if (scope === 'city') {
      const c = target; ren.citiesTotal = 1;
      const all = await courtsInBox(bboxOf(c) || { s: c.centre.coordinates[1] - .05, n: c.centre.coordinates[1] + .05, w: c.centre.coordinates[0] - .07, e: c.centre.coordinates[0] + .07 });
      const todo = all.filter(t => needsRename(t, filter)), mine = [];
      cityNow(`<i class="fa-solid fa-city"></i> <b>${esc(c.nom)}</b> : vérification des limites de la commune…`);
      await pool(todo, 8, async t => { try { const r = await communeAt(t.lat, t.lng); if (r && r.code === c.code) mine.push(t); } catch (_) {} });
      if (!mine.length) toast(`Aucun terrain à renommer à ${c.nom}`, 'ℹ️');
      await doCity(c, mine);
      ren.cities = 1;
    } else if (scope === 'dep') {
      await doDep(target);
    } else {
      const deps = await departements();
      const key = 'cu_ren_dep_' + filter + '_' + engine;
      for (let i = lsGet(key, 0); i < deps.length && !ren.stop; i++) {
        await doDep(deps[i].code);
        if (!ren.stop) lsSet(key, i + 1);
      }
      if (!ren.stop) lsSet(key, 0);
    }
    if (ren.changed) logAction(`${engine === 'free' ? 'Données officielles' : 'IA'} : ${ren.changed} terrains renommés`, engine === 'free' ? '🏛️' : '🤖');
    cityNow(ren.stop ? '⏸️ En pause : relance pour reprendre là où tu t’es arrêté.' : '✅ Terminé.');
    toast(ren.stop ? 'Renommage en pause' : `Terminé : ${ren.changed} terrains renommés`, '✨');
  } finally { ren.running = false; ren.stop = false; stats(); try { wake && wake.release(); } catch (e) {} }
}
const RENAME_PROMPT = `Tu nommes des terrains de basket de rue en France pour l'app CourtUp. Pour chaque terrain tu reçois, si elle existe, la fiche officielle du recensement des équipements sportifs (installation, nom de l'équipement, type, nature, sol, éclairage, adresse) : c'est la source la plus fiable, garde son nom réel. Sinon utilise le lieu proche (parc, école, stade…), le quartier, la rue et la ville. Propose :
- name : un nom court, naturel et unique, comme les joueurs l'appellent (ex. « City stade du parc de la Mosson », « Playground Jules Ferry », « Terrain de basket du lycée Joffre », « Gymnase Léo Lagrange »). Jamais de numéro seul, jamais « Terrain 123 ». Majuscules françaises correctes (pas tout en majuscules).
- address : « rue, code postal ville »
- city
- type : Extérieur | Intérieur | Couvert | Demi-terrain
- sol : Bitume | Béton | Parquet | Sol synthétique | Carrelage | Gravier
- description : une phrase utile (éclairage, environnement, accès)
- confidence : 0 à 1
Réponds UNIQUEMENT par un tableau JSON [{"id","name","address","city","type","sol","description","confidence"}].`;
function previewBatch(sh, props, city) {
  return new Promise(resolve => {
    const box = $('#rn-preview', sh.el);
    box.innerHTML = `<div class="ren-prev"><b>${city ? esc(city) + ' : ' : ''}${props.length} proposition${props.length > 1 ? 's' : ''} à valider</b>${props.map(p => { const t = courtMap.get(p.id) || {}; return `<label class="ren-row"><input type="checkbox" checked value="${esc(p.id)}"><div><small>${esc(t.name || 'Sans nom')}</small><b>${esc(p.name)}</b><span>${esc([p.address, p.type, p.sol].filter(Boolean).join(' · '))}</span></div></label>`; }).join('')}
      <div class="dialog-btns"><button class="btn btn-ghost btn-sm" data-r="skip">Ignorer ce lot</button><button class="btn btn-ball btn-sm" data-r="ok">Appliquer la sélection</button></div></div>`;
    box.scrollIntoView({ behavior: 'smooth' });
    box.onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      const ok = new Set(b.dataset.r === 'ok' ? $$('input:checked', box).map(i => i.value) : []);
      box.innerHTML = ''; box.onclick = null; resolve(ok);
    };
  });
}
