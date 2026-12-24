/* ════════════════════════════════════════════════════════
   CourtUp — Rappels des convocations de groupe
   - la veille (dans les 24 h) : « tu viens ? » aux membres qui n'ont pas répondu ;
   - 1 h avant : rappel aux membres « Présent » ou « Peut-être ».
   - le coach peut relancer les sans-réponse (un message dans le groupe, 1 fois par jour et par convocation).
   Chargé après la connexion (need('rappels') dans app.js). Aucune règle Firestore nouvelle :
   lecture des posts de mes groupes (déjà permise aux membres), message de type 'msg'.
   ════════════════════════════════════════════════════════ */

/* ───────── Fonctions pures (testées dans tests/rappels.test.mjs) ───────── */
const remDate = t => !t ? null : t.toDate ? t.toDate() : (t instanceof Date ? t : new Date(t));

/* Rappels dus maintenant. events : [{gid, gname, id, text, loc, when, votes, closed, from}] ; done : Set des clés déjà faites */
function dueGroupReminders(events, uid, now, done) {
  const out = [];
  for (const e of events || []) {
    const w = remDate(e.when); if (!w || isNaN(w) || e.closed) continue;
    const mins = Math.round((w.getTime() - now) / 60000), my = ((e.votes || {})[uid] || [])[0], base = `g:${e.gid}:${e.id}`;
    if (mins <= 60 && mins > -15 && (my === 'y' || my === 'm') && !done.has(base + ':h')) out.push({ key: base + ':h', kind: 'h', mins, ev: e });
    else if (mins <= 1440 && mins > 60 && !my && e.from !== uid && !done.has(base + ':d')) out.push({ key: base + ':d', kind: 'd', mins, ev: e });
  }
  return out.sort((a, b) => a.mins - b.mins);
}

/* Texte du message de relance (borné à 2000 caractères, limite des règles) */
function relanceText(p, names, whenTxt) {
  const head = `📣 Rappel : convocation « ${p.text || 'Convocation'} »${whenTxt ? ' · ' + whenTxt : ''}. Sans réponse : `;
  const tail = '. Réponds Présent, Peut-être ou Absent dans la convocation 🙏';
  let list = names.join(', ');
  const room = 2000 - head.length - tail.length;
  if (list.length > room) { let n = names.length; while (n > 0 && (names.slice(0, n).join(', ') + ` et ${names.length - n} autres`).length > room) n--; list = names.slice(0, n).join(', ') + ` et ${names.length - n} autres`; }
  return head + list + tail;
}

/* Une relance par convocation et par jour (24 h glissantes) */
const relanceAllowed = (lastTs, now) => !lastTs || now - lastTs >= 24 * 3600e3;

/* « Aujourd'hui », « Demain » ou « Samedi 9 janvier » */
function remDay(w, now = Date.now()) {
  const t = new Date(now), tm = new Date(now); tm.setDate(t.getDate() + 1);
  if (w.toDateString() === t.toDateString()) return "Aujourd'hui";
  if (w.toDateString() === tm.toDateString()) return 'Demain';
  return w.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
}

/* ───────── Écoute des convocations à venir de mes groupes ───────── */
let remGroupsUnsub = null;
const remPostUnsubs = new Map(), remEvents = new Map();
const remDone = new Set(typeof lsGet === 'function' ? lsGet('cu_grem', []) : []);

function startGroupReminders() {
  if (remGroupsUnsub || !S.uid || S.isGuest) return;
  remGroupsUnsub = db.collection('groups').where('memberIds', 'array-contains', S.uid).onSnapshot(snap => {
    const ids = new Set(snap.docs.slice(0, 15).map(d => d.id)), names = {};
    snap.docs.forEach(d => { names[d.id] = d.data().name || 'Groupe'; });
    for (const [gid, u] of remPostUnsubs) if (!ids.has(gid)) { u(); remPostUnsubs.delete(gid); remEvents.delete(gid); }
    for (const gid of ids) {
      if (remPostUnsubs.has(gid)) continue;
      // seules les convocations ont un champ « when » : filtre simple, sans index composite
      const u = db.collection('groups').doc(gid).collection('posts').where('when', '>=', new Date(Date.now() - 3600e3)).limit(10)
        .onSnapshot(s => { remEvents.set(gid, s.docs.map(d => ({ gid, gname: names[gid], id: d.id, ...d.data() })).filter(p => p.type === 'event')); checkGroupReminders(); }, e => console.warn('Rappels groupe', e));
      remPostUnsubs.set(gid, u);
    }
  }, e => console.warn('Rappels groupes', e));
  S.unsubs.push(() => { remGroupsUnsub && remGroupsUnsub(); remGroupsUnsub = null; remPostUnsubs.forEach(u => u()); remPostUnsubs.clear(); remEvents.clear(); });
  setInterval(checkGroupReminders, 60000);
}

function checkGroupReminders() {
  if (!S.uid) return;
  const due = dueGroupReminders([...remEvents.values()].flat(), S.uid, Date.now(), remDone);
  for (const r of due.slice(0, 2)) {
    remDone.add(r.key); lsSet('cu_grem', [...remDone].slice(-80));
    const e = r.ev, w = remDate(e.when), at = clock(w), where = e.loc ? ' · ' + e.loc : '';
    const body = r.kind === 'h'
      ? (r.mins > 0 ? `« ${e.text} » (${e.gname}) commence dans ${r.mins} min${where}` : `« ${e.text} » (${e.gname}) commence maintenant !`)
      : `${remDay(w)} à ${at} · « ${e.text} » (${e.gname}) : tu viens ? Réponds dans le groupe`;
    toast(body, r.kind === 'h' ? '⏰' : '📋');
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(r.kind === 'h' ? 'Convocation bientôt' : 'Convocation : tu viens ?', { body, tag: r.key, icon: './icons/icon-192.png' }); } catch (err) {}
    }
  }
}

/* Coach : relancer les membres sans réponse (message dans le groupe) */
async function relanceSansReponse(g, p, names, whenTxt) {
  const key = 'cu_relance_' + g.id + '_' + p.id, last = lsGet(key, 0);
  if (!relanceAllowed(last, Date.now())) return toast('Déjà relancé aujourd\'hui : réessaie demain', 'ℹ️'), false;
  if (!names.length) return toast('Tout le monde a répondu', '✅'), false;
  await db.collection('groups').doc(g.id).collection('posts').doc('p' + rid(16))
    .set({ type: 'msg', from: S.uid, fromName: S.name, text: relanceText(p, names, whenTxt), votes: {}, createdAt: TS() });
  lsSet(key, Date.now());
  toast(`Relance envoyée à ${names.length} membre${names.length > 1 ? 's' : ''}`, '📣');
  return true;
}

window.startGroupReminders = startGroupReminders; window.relanceSansReponse = relanceSansReponse;
