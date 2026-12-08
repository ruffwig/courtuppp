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
  btnBusy(btn, true, authMode === 'login' ? 'Connexion…' : 'Création…');
  try {
    if (authMode === 'signup') {
      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      const uid = cred.user.uid;
      S.pendingSignupName = pseudo;
      await db.collection('players').doc(uid).set({
        id: uid, name: pseudo, email, level: 'Rookie', position: 'Meneur (PG)', city: '', bio: '',
        avatarUrl: '', online: true, xp: 0, followers: [], following: [],
        createdAt: TS(), lastSeen: TS()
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
  if (S.coords && prefs.geo !== false) { data.lat = S.coords.lat; data.lng = S.coords.lng; }
  db.collection('players').doc(S.uid).set(data, { merge: true }).catch(() => {});
}
function setOffline() {
  if (!S.uid || S.isGuest) return Promise.resolve();
  return db.collection('players').doc(S.uid).set({ online: false, lastSeen: TS() }, { merge: true }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!S.uid) return; document.hidden ? setOffline() : publishPresence(); });
window.addEventListener('pagehide', () => setOffline());

function isAdminEmail(email) { return !!email && CU_CONFIG.adminEmails.map(e => e.toLowerCase()).includes(email.toLowerCase()); }

/* ───────── État de session ───────── */
auth.onAuthStateChanged(async user => {
  if (!user) {
    $('#splash').classList.add('out');
    $('#app').classList.add('hidden');
    $('#auth').classList.remove('hidden');
    if (lsGet('cu_open_signup', false)) { localStorage.removeItem('cu_open_signup'); A.authMode($('#auth [data-mode="signup"]')); }
    requestAnimationFrame(() => placeInk($('#auth .seg')));
    return;
  }
  S.uid = user.uid;
  S.email = user.email || '';
  S.isGuest = user.isAnonymous;
  try {
    const [pSnap, aSnap, stSnap] = await Promise.all([
      db.collection('players').doc(S.uid).get(),
      db.collection('admins').doc(S.uid).get().catch(() => null),
      db.collection('userStats').doc(S.uid).get().catch(() => null)
    ]);
    const p = pSnap.exists ? pSnap.data() : {};
    if (p.banned) {
      await auth.signOut();
      $('#splash').classList.add('out');
      $('#auth').classList.remove('hidden');
      $('#auth-err').textContent = 'Ce compte a été suspendu. Contacte ' + CU_CONFIG.supportEmail + '.';
      return;
    }
    S.me = p;
    S.name = p.name || S.pendingSignupName || user.displayName || (S.isGuest ? 'Invité' : (S.email.split('@')[0] || 'Joueur'));
    S.avatar = safeUrl(p.avatarUrl) || '';
    S.following = new Set(p.following || []);
    S.isAdmin = !S.isGuest && (isAdminEmail(S.email) || !!(aSnap && aSnap.exists));
    if (stSnap && stSnap.exists) Object.assign(S.stats, stSnap.data());
    S.stats.xp = Math.max(S.stats.xp || 0, p.xp || 0);
    if (!pSnap.exists && !S.isGuest) {
      await db.collection('players').doc(S.uid).set({ id: S.uid, name: S.name, email: S.email, level: 'Rookie', xp: 0, createdAt: TS() }, { merge: true }).catch(() => {});
    }
  } catch (e) {
    console.warn('Chargement du profil', e);
  }
  startApp();
});

document.addEventListener('DOMContentLoaded', () => {
  $('#auth-form').addEventListener('submit', submitAuth);
});
