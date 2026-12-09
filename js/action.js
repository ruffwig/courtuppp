/* CourtUp — page des liens reçus par email (validation de l'adresse, nouveau mot de passe) */
'use strict';
(function () {
  const box = document.getElementById('box');
  const q = new URLSearchParams(location.search);
  const mode = q.get('mode'), code = q.get('oobCode');
  const APP = './';
  const MAIL = (window.CU_CONFIG && CU_CONFIG.supportEmail) || 'courtupsocial@gmail.com';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const foot = '<div class="foot">Besoin d’aide ? <a href="mailto:' + esc(MAIL) + '">' + esc(MAIL) + '</a></div>';
  const show = (h, ok) => { box.className = 'in' + (ok ? ' ok' : ''); box.innerHTML = h + foot; };
  const fail = (title, text) => show('<div class="ico" aria-hidden="true">!</div><h1>' + esc(title) + '</h1><p>' + esc(text) + '</p><a class="btn" href="' + APP + '">Ouvrir CourtUp</a>');
  const ERR = {
    'auth/expired-action-code': ['Lien expiré', 'Ce lien n’est plus valable. Ouvre CourtUp et demande un nouvel email.'],
    'auth/invalid-action-code': ['Lien déjà utilisé', 'Ce lien a déjà servi ou il est incomplet. Si ton email est déjà validé, tu peux te connecter.'],
    'auth/user-disabled': ['Compte désactivé', 'Ce compte a été désactivé. Écris-nous si tu penses que c’est une erreur.'],
    'auth/user-not-found': ['Compte introuvable', 'Ce compte n’existe plus.'],
    'auth/weak-password': ['Mot de passe trop faible', 'Choisis au moins 8 caractères avec des lettres et des chiffres.'],
    'auth/network-request-failed': ['Pas de connexion', 'Vérifie ta connexion internet puis recharge la page.'],
    'auth/too-many-requests': ['Trop d’essais', 'Attends quelques minutes puis réessaie.']
  };
  const err = e => { const m = ERR[e && e.code] || ['Ça n’a pas marché', 'Le lien n’a pas pu être utilisé. Réessaie depuis l’app.']; fail(m[0], m[1]); };

  if (!window.firebase || !window.CU_CONFIG) return fail('Page indisponible', 'Vérifie ta connexion internet puis recharge la page.');
  firebase.initializeApp(CU_CONFIG.firebase);
  const auth = firebase.auth(); auth.languageCode = 'fr';
  if (!code) return fail('Lien incomplet', 'Copie le lien complet reçu par email, ou demande un nouvel email depuis l’app.');

  if (mode === 'verifyEmail') {
    auth.applyActionCode(code).then(() => {
      try { localStorage.setItem('cu_verified_at', String(Date.now())); } catch (e) {}
      show('<div class="ico" aria-hidden="true">✓</div><h1>Email validé !</h1><p>Ton compte CourtUp est prêt. Retourne dans l’app : elle se met à jour toute seule.</p><a class="btn" href="' + APP + '">Ouvrir CourtUp</a>', true);
    }).catch(err);
  } else if (mode === 'resetPassword') {
    auth.verifyPasswordResetCode(code).then(email => {
      show('<h1>Nouveau mot de passe</h1><p>Pour le compte <b>' + esc(email) + '</b>.</p>'
        + '<form id="f" novalidate><label for="p1">Nouveau mot de passe</label><input id="p1" type="password" autocomplete="new-password" minlength="8" required>'
        + '<label for="p2">Confirme-le</label><input id="p2" type="password" autocomplete="new-password" minlength="8" required>'
        + '<div class="err" id="e" role="alert"></div><button class="btn" id="go" type="submit">Enregistrer</button></form>');
      const f = document.getElementById('f'), e = document.getElementById('e'), go = document.getElementById('go');
      document.getElementById('p1').focus();
      f.addEventListener('submit', ev => {
        ev.preventDefault();
        const p1 = document.getElementById('p1').value, p2 = document.getElementById('p2').value;
        if (p1.length < 8 || !/[a-z]/i.test(p1) || !/\d/.test(p1)) { e.textContent = 'Au moins 8 caractères, avec des lettres et des chiffres.'; return; }
        if (p1 !== p2) { e.textContent = 'Les deux mots de passe ne sont pas identiques.'; return; }
        go.disabled = true; go.textContent = 'Enregistrement…'; e.textContent = '';
        auth.confirmPasswordReset(code, p1).then(() => {
          show('<div class="ico" aria-hidden="true">✓</div><h1>Mot de passe changé</h1><p>Tu peux te connecter à CourtUp avec ton nouveau mot de passe.</p><a class="btn" href="' + APP + '">Se connecter</a>', true);
        }).catch(x => { go.disabled = false; go.textContent = 'Enregistrer'; if (x.code === 'auth/weak-password') e.textContent = ERR[x.code][1]; else err(x); });
      });
    }).catch(err);
  } else if (mode === 'recoverEmail') {
    auth.checkActionCode(code).then(info => auth.applyActionCode(code).then(() => {
      show('<div class="ico" aria-hidden="true">✓</div><h1>Adresse restaurée</h1><p>Ton compte utilise de nouveau <b>' + esc(info.data.email || '') + '</b>. Par sécurité, change ton mot de passe.</p><a class="btn" href="' + APP + '">Ouvrir CourtUp</a>', true);
    })).catch(err);
  } else fail('Lien inconnu', 'Ce lien ne correspond à aucune action CourtUp.');
})();
