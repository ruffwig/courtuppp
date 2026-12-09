/* ════════════════════════════════════════════════════════
   CourtUp — connexion / inscription / session
   ════════════════════════════════════════════════════════ */
let authMode = 'login';

A.authMode = el => {
  authMode = el.dataset.mode;
  setSeg(el.closest('.seg'), el);
  $('#auth').classList.toggle('signup', authMode === 'signup');
  $('#auth-submit span').textContent = authMode === 'login' ? 'Se connecter' : 'Créer mon compte';
  $('#auth-pass').autocomplete = authMode === 'login' ? 'current-password' : 'new-password';
  $('#auth-err').textContent = '';
};

const AUTH_ERRORS = {
  'auth/email-already-in-use': 'Cet email a déjà un compte. Connecte-toi plutôt.',
  'auth/user-not-found': 'Aucun compte avec cet email.',
  'auth/wrong-password': 'Mot de passe incorrect.',
  'auth/invalid-credential': 'Email ou mot de passe incorrect.',
  'auth/invalid-login-credentials': 'Email ou mot de passe incorrect.',
  'auth/invalid-email': "Cet email n'est pas valide.",
  'auth/weak-password': 'Mot de passe trop faible (6 caractères minimum).',
  'auth/too-many-requests': 'Trop de tentatives. Réessaie dans quelques minutes.',
  'auth/network-request-failed': 'Pas de connexion internet.',
  'auth/operation-not-allowed': "Ce mode de connexion n'est pas activé dans Firebase.",
  'auth/admin-restricted-operation': "La visite sans compte n'est pas activée dans Firebase."
};

async function submitAuth(e) {
  e.preventDefault();
  const email = $('#auth-email').value.trim();
  const pass = $('#auth-pass').value;
  const pseudo = $('#auth-pseudo').value.trim();
  const err = $('#auth-err');
  const btn = $('#auth-submit');
  err.textContent = '';
  if (authMode === 'signup' && pseudo.length < 2) return err.textContent = 'Choisis un pseudo (2 caractères minimum).';
  if (!email || !pass) return err.textContent = 'Renseigne ton email et ton mot de passe.';
  if (pass.length < 6) return err.textContent = 'Le mot de passe doit faire 6 caractères minimum.';
  if (authMode === 'signup' && isOffensive(pseudo)) return err.textContent = 'Ce pseudo contient un mot interdit.';
  if (authMode === 'signup' && !$('#auth-terms').checked) return err.textContent = "Accepte les conditions d'utilisation pour créer ton compte.";
  btnBusy(btn, true, authMode === 'login' ? 'Connexion…' : 'Création…');
  try {
    if (authMode === 'signup') {
      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      const uid = cred.user.uid;
      S.pendingSignupName = pseudo;
      await db.collection('players').doc(uid).set({
        id: uid, name: pseudo, level: 'Rookie', position: 'Meneur (PG)', city: '', bio: '',
        avatarUrl: '', online: true, xp: 0, followers: [], following: [],
        createdAt: TS(), lastSeen: TS(), termsVersion: TERMS_VERSION, acceptedTermsAt: TS()
      }, { merge: true });
      await db.collection('userStats').doc(uid).set({ xp: 0, games: 0, wins: 0, msgCount: 0, courtCount: 0 }, { merge: true });
      db.collection('emailQueue').add({ to: email, subject: 'Bienvenue sur CourtUp, ' + pseudo + ' !', template: 'welcome', name: pseudo, sentAt: TS(), status: 'pending' }).catch(() => {});
      cred.user.updateProfile({ displayName: pseudo }).catch(() => {});
    } else {
      await auth.signInWithEmailAndPassword(email, pass);
    }
  } catch (e2) {
    err.textContent = AUTH_ERRORS[e2.code] || e2.message;
    btnBusy(btn, false);
  }
}

A.guestLogin = async el => {
  btnBusy(el, true, 'Ouverture…');
  try { await auth.signInAnonymously(); }
  catch (e) { $('#auth-err').textContent = AUTH_ERRORS[e.code] || e.message; btnBusy(el, false); }
};

A.forgotPassword = async () => {
  const email = await promptBox('Réinitialiser le mot de passe', { text: 'On t’envoie un lien par email.', placeholder: 'toi@exemple.fr', type: 'email', value: $('#auth-email').value.trim(), okText: 'Envoyer le lien', required: true });
  if (!email) return;
  try { await auth.sendPasswordResetEmail(email); toast('Lien envoyé à ' + email, '📧'); }
  catch (e) { toast(AUTH_ERRORS[e.code] || e.message, '⚠️', 'err'); }
};

async function logout() {
  if (S.isGuest) { lsSet('cu_open_signup', true); await auth.signOut(); location.reload(); return; }
  const ok = await confirmBox('Se déconnecter ?', '', 'Se déconnecter', false);
  if (!ok) return;
  await setOffline();
  S.unsubs.forEach(u => { try { u(); } catch (e) {} });
  await auth.signOut();
  location.reload();
}
A.logout = logout;

/* ───────── Présence ───────── */
function publishPresence(extra = {}) {
  if (!S.uid || S.isGuest) return;
  const prefs = lsGet('cu_prefs', {});
  const data = { id: S.uid, name: S.name, avatarUrl: S.avatar || '', online: prefs.online !== false, lastSeen: TS(), ...extra };
  // position arrondie à ~1 km (distance approximative dans la liste des joueurs) + terrain où je suis, jamais l'adresse exacte
  if (S.coords && prefs.geo !== false) { data.lat = +S.coords.lat.toFixed(2); data.lng = +S.coords.lng.toFixed(2); data.atCourt = typeof courtHere === 'function' ? courtHere() : null; }
  lastPresenceAt = Date.now();
  db.collection('players').doc(S.uid).set(data, { merge: true }).catch(() => {});
}
let lastPresenceAt = 0, lastOfflineAt = 0;
function setOffline() {
  if (!S.uid || S.isGuest) return Promise.resolve();
  return db.collection('players').doc(S.uid).set({ online: false, lastSeen: TS() }, { merge: true }).catch(() => {});
}
// changer d'appli ne doit pas écrire à chaque fois : une écriture par minute au plus dans chaque sens
document.addEventListener('visibilitychange', () => {
  if (!S.uid) return;
  if (document.hidden) { if (Date.now() - lastOfflineAt > 60000) { lastOfflineAt = Date.now(); setOffline(); } }
  else if (Date.now() - lastPresenceAt > 60000 || lastOfflineAt > lastPresenceAt) publishPresence();
});
window.addEventListener('pagehide', () => setOffline());

function savePrivateEmail(cleanPublic) {
  const key = 'cu_priv_' + S.uid;
  if (!cleanPublic && lsGet(key, '') === S.email) return;
  db.collection('private').doc(S.uid).set({ email: S.email, updatedAt: TS() }, { merge: true })
    .then(() => { lsSet(key, S.email); if (cleanPublic) return db.collection('players').doc(S.uid).update({ email: FV.delete() }); })
    .catch(e => console.warn('email privé', e));
}
function isAdminEmail(email) { return !!email && CU_CONFIG.adminEmails.map(e => e.toLowerCase()).includes(email.toLowerCase()); }

/* ───────── État de session ───────── */
let authResolved = false;
function applyMe(p) {
  S.me = p || {};
  if (p && p.name) S.name = p.name;
  S.avatar = safeUrl(p && p.avatarUrl) || S.avatar || '';
  S.following = new Set((p && p.following) || []);
}
function showAuth(msg) {
  window.splashDone ? splashDone() : $('#splash').classList.add('out');
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  if (msg) $('#auth-err').textContent = msg;
  if (lsGet('cu_open_signup', false)) { localStorage.removeItem('cu_open_signup'); A.authMode($('#auth [data-mode="signup"]')); }
  requestAnimationFrame(() => placeInk($('#auth .seg')));
}
// Firebase peut répondre avant que tous les fichiers de l'app soient exécutés :
// on attend la fin du chargement (DOMContentLoaded arrive après les scripts « defer »).
function afterLoad(fn) {
  if (document.readyState !== 'loading' && typeof startApp === 'function') fn();
  else document.addEventListener('DOMContentLoaded', () => fn(), { once: true });
}
auth.onAuthStateChanged(user => afterLoad(() => onAuth(user)));
function onAuth(user) {
  authResolved = true;
  if (!user) return showAuth();
  S.uid = user.uid;
  S.email = user.email || '';
  S.isGuest = user.isAnonymous;
  // 1) démarrage immédiat avec le profil gardé en local
  const cached = lsGet('cu_me_' + S.uid, null);
  applyMe(cached || {});
  S.name = (cached && cached.name) || S.pendingSignupName || user.displayName || (S.isGuest ? 'Invité' : (S.email.split('@')[0] || 'Joueur'));
  Object.assign(S.stats, lsGet('cu_stats_' + S.uid, {}));
  S.isAdmin = !S.isGuest && (isAdminEmail(S.email) || lsGet('cu_admin_' + S.uid, false));
  startApp();
  // 2) données fraîches en arrière-plan
  refreshMe(user);
}
async function refreshMe(user) {
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('délai dépassé')), ms))]);
  try {
    const [pSnap, aSnap, stSnap] = await withTimeout(Promise.all([
      db.collection('players').doc(S.uid).get(),
      S.isGuest ? null : db.collection('admins').doc(S.uid).get().catch(() => null),
      S.isGuest ? null : db.collection('userStats').doc(S.uid).get().catch(() => null)
    ]), 20000);
    const p = pSnap.exists ? pSnap.data() : null;
    if (p && p.banned) { await auth.signOut(); return showAuth('Ce compte a été suspendu. Contacte ' + CU_CONFIG.supportEmail + '.'); }
    if (p) { applyMe(p); lsSet('cu_me_' + S.uid, { name: p.name, avatarUrl: p.avatarUrl, following: p.following || [], followers: p.followers || [], savedPosts: p.savedPosts || [], savedCourts: p.savedCourts || [], city: p.city, position: p.position, bio: p.bio, coverUrl: p.coverUrl, badges: p.badges || [] }); }
    else if (!S.isGuest) await db.collection('players').doc(S.uid).set({ id: S.uid, name: S.name, level: 'Rookie', xp: 0, createdAt: TS() }, { merge: true }).catch(() => {});
    // l'email ne doit jamais être dans le profil public : il vit dans private/{uid} (moi + admins)
    if (!S.isGuest && S.email) savePrivateEmail(p && 'email' in p);
    // conditions d'utilisation : à accepter une fois (comptes créés avant leur ajout)
    if (!S.isGuest && p && (p.termsVersion || 0) < TERMS_VERSION) setTimeout(() => askTerms(), 600);
    // premier lancement : accueil en 4 étapes (ville, jeu, terrains, notifications)
    if (!S.isGuest && !(p && p.onboarded) && !(p && p.city && p.skill) && !lsGet('cu_onb_' + S.uid, 0)) setTimeout(() => need('onboard').then(() => openOnboarding()).catch(() => {}), 900);
    if (stSnap && stSnap.exists) { Object.assign(S.stats, stSnap.data()); }
    S.stats.xp = Math.max(S.stats.xp || 0, (p && p.xp) || 0);
    lsSet('cu_stats_' + S.uid, S.stats);
    const wasAdmin = S.isAdmin;
    S.isAdmin = !S.isGuest && (isAdminEmail(S.email) || !!(aSnap && aSnap.exists));
    lsSet('cu_admin_' + S.uid, S.isAdmin);
    if (S.isAdmin !== wasAdmin) { renderTopbar(); if (S.isAdmin) startAdmin(); }
    (S.me.savedCourts || []).slice(0, 20).forEach(id => getCourt(id));
    renderStories(); refreshPostNodes && refreshPostNodes(); renderHub();
    if (S.view === 'profile') renderMyProfile();
    if (!S.isGuest) publishPresence({ level: levelOf(S.stats.xp).name });
    checkBadges();
  } catch (e) {
    console.warn('Profil', e);
    toast('Connexion lente : certaines infos arrivent en retard', '📶');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('#auth-form').addEventListener('submit', submitAuth);
});
