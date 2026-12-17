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
  'auth/operation-not-allowed': "Ce mode de connexion n'est pas encore activé (console Firebase → Authentication).",
  'auth/admin-restricted-operation': "Ce mode de connexion n'est pas activé.",
  'auth/popup-closed-by-user': 'Connexion annulée.',
  'auth/cancelled-popup-request': 'Connexion annulée.',
  'auth/popup-blocked': 'Fenêtre bloquée par le navigateur, on réessaie…',
  'auth/unauthorized-domain': "Ce site n'est pas autorisé dans Firebase (Authentication → Paramètres → Domaines autorisés).",
  'auth/account-exists-with-different-credential': 'Un compte existe déjà avec cet email : connecte-toi avec ton mot de passe, ou avec Google.',
  'auth/user-disabled': 'Ce compte est désactivé.',
  'auth/requires-recent-login': 'Par sécurité, reconnecte-toi puis réessaie.'
};
const authErr = e => AUTH_ERRORS[e && e.code] || (e && e.message) || 'Erreur inconnue';
/* lien de validation : renvoie vers l'app */
const verifySettings = () => ({ url: location.origin + location.pathname.replace(/index\.html$/, ''), handleCodeInApp: false });
// app native (Capacitor + @capacitor-firebase/authentication) : connexion Google/Apple avec l'écran natif du téléphone
const nativeAuth = () => {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
  return (C.Plugins && C.Plugins.FirebaseAuthentication) || (C.registerPlugin ? C.registerPlugin('FirebaseAuthentication') : null);
};
async function providerLogin(kind, btn) {
  const err = $('#auth-err'); err.textContent = '';
  btnBusy(btn, true, 'Connexion…');
  try {
    const nat = nativeAuth();
    if (!nat && IS_NATIVE) throw Object.assign(new Error("La connexion Google / Apple arrive bientôt dans l'app : utilise ton email pour l'instant."), { code: 'cu/native' });
    if (nat) {
      if (kind === 'google') {
        const r = await nat.signInWithGoogle({ skipNativeAuth: true });
        await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(r.credential.idToken));
      } else {
        const r = await nat.signInWithApple({ skipNativeAuth: true });
        await auth.signInWithCredential(new firebase.auth.OAuthProvider('apple.com').credential({ idToken: r.credential.idToken, rawNonce: r.credential.nonce }));
      }
      return;
    }
    const provider = kind === 'google' ? new firebase.auth.GoogleAuthProvider() : new firebase.auth.OAuthProvider('apple.com');
    if (kind === 'google') provider.setCustomParameters({ prompt: 'select_account' });
    else { provider.addScope('email'); provider.addScope('name'); provider.setCustomParameters({ locale: 'fr_FR' }); }
    try { await auth.signInWithPopup(provider); }
    catch (e) {
      // fenêtre bloquée (Safari, appli installée) : on passe par une redirection
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) { await auth.signInWithRedirect(provider); return; }
      throw e;
    }
  } catch (e) {
    if (!/popup-closed|cancelled-popup|canceled|cancelled/i.test(String(e.code || e.message))) err.textContent = authErr(e);
    btnBusy(btn, false);
  }
}
// boutons Google / Apple affichés seulement si le mode est activé dans Firebase (CU_CONFIG.authProviders)
afterLoad(() => {
  const on = CU_CONFIG.authProviders || [];
  $$('[data-act="googleLogin"]').forEach(b => b.classList.toggle('hidden', !on.includes('google')));
  $$('[data-act="appleLogin"]').forEach(b => b.classList.toggle('hidden', !on.includes('apple')));
  if (!on.length) { $$('.auth-social, .auth-or').forEach(x => x.classList.add('hidden')); }
});
A.googleLogin = el => providerLogin('google', el);
A.appleLogin = el => providerLogin('apple', el);
auth.getRedirectResult && auth.getRedirectResult().catch(e => afterLoad(() => { showAuth(authErr(e)); }));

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
  // nouveaux comptes : mot de passe solide (8 caractères, lettres et chiffres, pas un mot de passe courant)
  if (authMode === 'signup') {
    if (pass.length < 8 || !/[A-Za-zÀ-ÿ]/.test(pass) || !/\d/.test(pass)) return err.textContent = 'Mot de passe trop faible : 8 caractères minimum, avec des lettres et des chiffres.';
    if (/^(azerty|qwerty|password|motdepasse|basket|courtup|123456|abc123)/i.test(pass) || pass.toLowerCase().includes(pseudo.toLowerCase()) && pseudo.length > 2) return err.textContent = 'Mot de passe trop facile à deviner : choisis-en un autre.';
    if (/court ?up|admin|mod[ée]rat/i.test(pseudo)) return err.textContent = 'Ce pseudo est réservé.';
  }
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
      await sendVerify(cred.user, true);                  // marqué « envoyé » seulement si l'envoi a vraiment réussi
    } else {
      await auth.signInWithEmailAndPassword(email, pass);
    }
  } catch (e2) {
    err.textContent = authErr(e2);
    btnBusy(btn, false);
  }
}

/* ───────── Validation de l'email (comptes email + mot de passe) ───────── */
const needsVerify = u => u && !u.emailVerified && u.providerData.some(p => p.providerId === 'password') && !u.providerData.some(p => ['google.com', 'apple.com'].includes(p.providerId));
/* Vérification sans harceler Firebase : quelques contrôles espacés (15 s, 30 s, 1 min…), puis seulement
   quand on revient dans l'app (après avoir cliqué le lien dans sa boîte mail) ou avec le bouton.
   (Avant : une requête toutes les 5 s sans fin → Firebase bloquait l'appareil pour « activité inhabituelle ».) */
let verifyPoll = null, verifyTries = 0, verifyBlockedUntil = 0;
const VERIFY_STEPS = [15, 30, 60, 120, 300];
function scheduleVerifyPoll() {
  clearTimeout(verifyPoll);
  if (verifyTries >= VERIFY_STEPS.length) return;
  verifyPoll = setTimeout(() => { verifyTries++; if (!document.hidden) checkVerified(true); scheduleVerifyPoll(); }, VERIFY_STEPS[verifyTries] * 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#auth-verify').classList.contains('hidden')) checkVerified(true); });
// lien validé dans un autre onglet (page action.html) : on met à jour tout de suite
window.addEventListener('storage', e => { if (e.key === 'cu_verified_at' && !$('#auth-verify').classList.contains('hidden')) checkVerified(true); });
function showVerify(user) {
  window.splashDone ? splashDone() : $('#splash').classList.add('out');
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  $$('#auth .auth-card:not(.auth-verify)').forEach(c => c.classList.add('hidden'));
  $('#auth-verify').classList.remove('hidden');
  $('#av-email').textContent = user.email || '';
  $('#av-err').textContent = '';
  // où trouver l'email : expéditeur, recherche, lien direct vers la boîte mail
  const own = !!CU_CONFIG.mailerUrl;
  // avec le service d'emails CourtUp : un code à 6 chiffres à entrer ici (le lien de l'email marche aussi)
  if (own) $('#av-lead').innerHTML = 'On a envoyé un <b>code à 6 chiffres</b> à <b id="av-email"></b>. Entre-le ici pour activer ton compte.';
  $('#av-email').textContent = user.email || '';
  $('#av-code').classList.toggle('hidden', !own);
  if (own) $('#av-tip').textContent = "Le code est valable 30 minutes. Tu peux aussi cliquer sur le lien de l'email.";
  $('#av-from').textContent = own ? 'CourtUp · ' + CU_CONFIG.supportEmail : 'noreply@' + CU_CONFIG.firebase.authDomain;
  $('#av-search').textContent = own ? 'CourtUp' : CU_CONFIG.firebase.projectId;
  const box = inboxUrl(user.email);
  $('#av-inbox').classList.toggle('hidden', !box); if (box) $('#av-inbox').href = box;
  verifyBlockedUntil = Math.max(verifyBlockedUntil, lsGet('cu_verify_block', 0));
  if (Date.now() < verifyBlockedUntil) $('#av-err').textContent = verifyMsg({ code: 'auth/too-many-requests' });
  // un seul envoi automatique (s'il n'est jamais parti depuis cet appareil) : les renvois répétés font bloquer l'appareil par Firebase
  setTimeout(() => { if (auth.currentUser === user && !lsGet('cu_verify_sent_' + user.uid, 0)) sendVerify(user, true); }, 3000);
  resendTimer(); verifyTries = 0; scheduleVerifyPoll();
}
// lien direct vers la boîte mail (et la recherche du mail pour Gmail)
function inboxUrl(email) {
  const d = String(email || '').split('@')[1] || '';
  if (/^(gmail|googlemail)\.com$/.test(d)) return 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent('in:anywhere from:(' + CU_CONFIG.firebase.authDomain + ' OR ' + CU_CONFIG.supportEmail + ') newer_than:2d');
  const M = [[/^(outlook|hotmail|live|msn)\./, 'https://outlook.live.com/mail/0/'], [/^yahoo\./, 'https://mail.yahoo.com/'], [/^(icloud|me|mac)\.com$/, 'https://www.icloud.com/mail'],
    [/^(orange|wanadoo)\.fr$/, 'https://mail.orange.fr/'], [/^free\.fr$/, 'https://webmail.free.fr/'], [/^(sfr|neuf)\.fr$/, 'https://webmail.sfr.fr/'], [/^laposte\.net$/, 'https://www.laposte.net/accueil'],
    [/^(proton\.me|protonmail\.com)$/, 'https://mail.proton.me/'], [/^gmx\./, 'https://www.gmx.fr/'], [/^bbox\.fr$/, 'https://www.bbox.fr/webmail/']];
  const m = M.find(x => x[0].test(d)); return m ? m[1] : '';
}
// bouton « Renvoyer » : compte à rebours de 2 min après chaque envoi, désactivé si Firebase a bloqué l'appareil
let resendTick = null;
function resendTimer() {
  clearInterval(resendTick);
  const b = $('#av-resend'), u = auth.currentUser; if (!b || !u) return;
  const upd = () => {
    const blocked = verifyBlockedUntil - Date.now(), left = 120000 - (Date.now() - lsGet('cu_verify_sent_' + u.uid, 0));
    if (blocked > 0) { b.disabled = true; b.textContent = `Renvoi possible dans ${Math.ceil(blocked / 60000)} min`; }
    else if (left > 0) { b.disabled = true; b.textContent = `Renvoyer l'email (${Math.ceil(left / 1000)} s)`; }
    else { b.disabled = false; b.textContent = "Renvoyer l'email"; clearInterval(resendTick); }
  };
  upd(); resendTick = setInterval(upd, 1000);
}
const verifyMsg = e => e && e.code === 'auth/too-many-requests'
  ? "Trop de renvois : Firebase bloque cet appareil pendant environ une heure. Utilise le dernier email déjà reçu, ou réessaie depuis ton téléphone en 4G/5G."
  : authErr(e);
// Emails CourtUp envoyés par courtupsocial@gmail.com (outils/mailer). Renvoie vrai si l'email est parti ;
// faux = on se rabat sur l'email Firebase classique (service non configuré ou en panne).
async function cuMail(payload) {
  const url = CU_CONFIG.mailerUrl; if (!url) return false;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(payload), signal: ctl.signal });   // text/plain : pas de pré-requête CORS
    clearTimeout(t);
    const d = await r.json();
    if (d.ok) return true;
    console.warn('email CourtUp', d.error);
    if (/attends|Trop de demandes/i.test(d.error || '')) { toast(d.error, '⏳'); return true; }   // déjà parti récemment : pas de doublon Firebase
  } catch (e) { console.warn('email CourtUp indisponible', e); }
  return false;
}
async function sendVerify(user, silent) {
  if (Date.now() < verifyBlockedUntil) { if (!silent) $('#av-err').textContent = verifyMsg({ code: 'auth/too-many-requests' }); return; }
  const done = () => { lsSet('cu_verify_sent_' + user.uid, Date.now()); if (!silent) toast('Email envoyé à ' + user.email, '📧'); $('#av-err').textContent = ''; resendTimer(); };
  if (await cuMail({ type: 'verify', idToken: await user.getIdToken() })) return done();   // email CourtUp (design pro)
  try { await user.sendEmailVerification(verifySettings()); return done(); }
  catch (e) {
    // domaine du site pas autorisé dans Firebase : on envoie le lien sans adresse de retour (il marche quand même)
    if (/continue-uri|unauthorized-domain|invalid-dynamic-link|argument-error/i.test(e.code || '')) {
      try { await user.sendEmailVerification(); return done(); } catch (e2) { e = e2; }
    }
    if (e.code === 'auth/too-many-requests') { verifyBlockedUntil = Date.now() + 60 * 60000; lsSet('cu_verify_block', verifyBlockedUntil); resendTimer(); }
    console.warn('email de validation', e.code, e.message);
    $('#av-err').textContent = verifyMsg(e);                 // toujours affiché : l'utilisateur doit savoir que rien n'est parti
  }
}
async function checkVerified(silent) {
  const u = auth.currentUser; if (!u) return;
  if (Date.now() < verifyBlockedUntil) { if (!silent) $('#av-err').textContent = verifyMsg({ code: 'auth/too-many-requests' }); return; }
  try { await u.reload(); }
  catch (e) { if (e.code === 'auth/too-many-requests') { verifyBlockedUntil = Date.now() + 15 * 60000; clearTimeout(verifyPoll); } if (!silent || e.code === 'auth/too-many-requests') $('#av-err').textContent = verifyMsg(e); return; }
  if (auth.currentUser.emailVerified) {
    clearTimeout(verifyPoll);
    await auth.currentUser.getIdToken(true);           // jeton à jour : les règles voient email_verified
    $('#auth-verify').classList.add('hidden'); $$('#auth .auth-card:not(.auth-verify)').forEach(c => c.classList.remove('hidden'));
    toast('Email validé, bienvenue !', '✅');
    onAuth(auth.currentUser);
  } else if (!silent) $('#av-err').textContent = "Pas encore validé : ouvre le lien reçu par email, puis réessaie.";
}
// code reçu par email : vérifié par le service d'emails CourtUp, qui valide l'adresse dans Firebase
async function submitVerifyCode(e) {
  e && e.preventDefault();
  const u = auth.currentUser; if (!u || !CU_CONFIG.mailerUrl) return;
  const inp = $('#av-code-in'), btn = $('#av-code button'), code = inp.value.replace(/\D/g, '');
  if (code.length !== 6) { $('#av-err').textContent = 'Le code fait 6 chiffres.'; inp.focus(); return; }
  btnBusy(btn, true, 'Vérification…'); $('#av-err').textContent = '';
  try {
    const r = await fetch(CU_CONFIG.mailerUrl, { method: 'POST', body: JSON.stringify({ type: 'confirm', idToken: await u.getIdToken(), code }) });
    const d = await r.json();
    if (!d.ok) { $('#av-err').textContent = d.error || 'Code refusé, réessaie.'; inp.select(); return; }
    await checkVerified(false);
  } catch (err) { $('#av-err').textContent = 'Pas de connexion au service : réessaie dans un instant.'; }
  finally { btnBusy(btn, false); }
}
afterLoad(() => {
  const f = $('#av-code'); if (!f) return;
  f.addEventListener('submit', submitVerifyCode);
  $('#av-code-in').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); if (e.target.value.length === 6) submitVerifyCode(); });
});
A.verifyCheck = el => { btnBusy(el, true, 'Vérification…'); checkVerified(false).finally(() => btnBusy(el, false)); };
A.verifyResend = el => {
  const u = auth.currentUser; if (!u) return;
  const left = 120000 - (Date.now() - lsGet('cu_verify_sent_' + u.uid, 0));
  if (left > 0) return toast(`Un email vient de partir : attends ${Math.ceil(left / 1000)} s et regarde aussi dans les spams`, '⏳');
  el.disabled = true; sendVerify(u, false).finally(resendTimer);
};
// accès en lecture seule sans valider l'email (les règles Firebase refusent toujours toute publication tant qu'il n'est pas validé)
A.verifySkip = () => {
  const u = auth.currentUser; if (!u) return;
  clearTimeout(verifyPoll); clearInterval(resendTick);
  lsSet('cu_skip_verify_' + u.uid, Date.now());
  $('#auth-verify').classList.add('hidden'); $$('#auth .auth-card:not(.auth-verify)').forEach(c => c.classList.remove('hidden'));
  onAuth(u);
};
A.togglePass = el => {
  const i = $('#auth-pass'); if (!i) return;
  const show = i.type === 'password'; i.type = show ? 'text' : 'password';
  el.setAttribute('aria-pressed', show); el.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
  el.classList.toggle('on', show);
};
A.verifyLogout = async () => { clearTimeout(verifyPoll); await auth.signOut(); location.reload(); };

A.forgotPassword = async () => {
  const email = await promptBox('Réinitialiser le mot de passe', { text: 'On t’envoie un lien par email.', placeholder: 'toi@exemple.fr', type: 'email', value: $('#auth-email').value.trim(), okText: 'Envoyer le lien', required: true });
  if (!email) return;
  if (await cuMail({ type: 'reset', email })) return toast('Si un compte existe, un lien est parti à ' + email, '📧');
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
  // plus de visite sans compte : les anciennes sessions invité sont fermées
  if (user.isAnonymous) { lsSet('cu_open_signup', true); auth.signOut().then(() => showAuth('Le mode visiteur a disparu : crée ton compte en 30 secondes (ou continue avec Google / Apple).')); return; }
  const skipped = lsGet('cu_skip_verify_' + user.uid, 0);
  if (needsVerify(user) && !skipped) return showVerify(user);
  if (needsVerify(user) && skipped) setTimeout(() => toast('Email non validé : tu peux regarder, mais pas publier. Valide-le pour publier.', 'ℹ️'), 2500);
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
    else if (!S.isGuest) {
      // premier passage (souvent via Google / Apple) : pseudo propre + photo du compte, puis conditions à accepter
      const nm = (S.name || 'Joueur').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 24) || 'Joueur';
      S.name = nm;
      await db.collection('players').doc(S.uid).set({ id: S.uid, name: nm, level: 'Rookie', position: 'Meneur (PG)', city: '', bio: '', avatarUrl: (user.photoURL && /^https:/.test(user.photoURL)) ? user.photoURL : '', online: true, xp: 0, followers: [], following: [], createdAt: TS(), lastSeen: TS() }, { merge: true }).catch(() => {});
      db.collection('userStats').doc(S.uid).set({ xp: 0, games: 0, wins: 0, msgCount: 0, courtCount: 0 }, { merge: true }).catch(() => {});
      setTimeout(() => askTerms(), 600);
    }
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
    openDeepLink();
  } catch (e) {
    console.warn('Profil', e);
    toast('Connexion lente : certaines infos arrivent en retard', '📶');
  }
}

/** Lien ou QR d'un terrain (?t=ID) : on garde l'ID jusqu'à la connexion, puis on ouvre la fiche */
try { const sp = new URLSearchParams(location.search), q = sp.get('t') || (sp.get('u') ? 'u:' + sp.get('u') : ''); if (q && /^(u:)?[\w-]{3,40}$/.test(q)) { sessionStorage.setItem('cu_deeplink', q); history.replaceState(null, '', location.pathname); } } catch (e) {}
function openDeepLink() {
  let id = null; try { id = sessionStorage.getItem('cu_deeplink'); } catch (e) {}
  if (!id || !window.openCourtById) return;
  try { sessionStorage.removeItem('cu_deeplink'); } catch (e) {}
  setTimeout(() => id.startsWith('u:') ? (window.openProfile && openProfile(id.slice(2))) : openCourtById(id), 1200);
}

document.addEventListener('DOMContentLoaded', () => {
  $('#auth-form').addEventListener('submit', submitAuth);
});
