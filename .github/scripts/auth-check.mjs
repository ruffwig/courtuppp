// Diagnostic de la connexion Firebase (Authentication) pour CourtUp, sans afficher d'emails ni de secrets.
// MODE=fix : ajoute le domaine du site aux domaines autorisés et marque l'email de l'administrateur
// propriétaire (ruffwig@gmail.com) comme validé s'il est bloqué.
import { GoogleAuth } from 'google-auth-library';
const PROJECT = 'court-social', SITE = 'ruffwig.github.io', OWNER = 'ruffwig@gmail.com';
const FIX = process.env.MODE === 'fix';
const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'] }).getClient();
const call = async (method, url, data) => {
  try { return { ok: true, data: (await client.request({ method, url, data })).data }; }
  catch (e) { return { ok: false, status: e.response && e.response.status, msg: JSON.stringify(e.response ? e.response.data : e.message).slice(0, 400) }; }
};
const ADMIN = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}`;
const V1 = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;

const cfg = await call('GET', `${ADMIN}/config`);
if (!cfg.ok) console.log(`✖ Lecture des réglages Authentication refusée (${cfg.status}) : le compte de service n'a pas ce droit. ${cfg.msg}`);
else {
  const c = cfg.data;
  console.log('Domaines autorisés :', (c.authorizedDomains || []).join(', '));
  console.log('Connexion email/mot de passe :', c.signIn && c.signIn.email && c.signIn.email.enabled ? 'activée' : 'DÉSACTIVÉE');
  console.log('Visiteurs anonymes :', c.signIn && c.signIn.anonymous && c.signIn.anonymous.enabled ? 'activés' : 'désactivés');
  console.log("Protection contre l'énumération des emails :", c.emailPrivacyConfig && c.emailPrivacyConfig.enableImprovedEmailPrivacy ? 'activée' : 'désactivée');
  const notif = c.notification && c.notification.sendEmail;
  console.log("Langue des emails :", (c.notification && c.notification.defaultLocale) || 'par défaut (anglais)', '· expéditeur :', notif && notif.verifyEmailTemplate && notif.verifyEmailTemplate.senderDisplayName || 'par défaut');
  // détail de l'envoi des emails (modèles, domaine d'envoi) : un domaine personnalisé non vérifié bloque tout
  const n = c.notification || {};
  const t = (n.sendEmail || {}).verifyEmailTemplate || {};
  console.log('Envoi des emails :', JSON.stringify({ methode: (n.sendEmail || {}).method, callbackUri: (n.sendEmail || {}).callbackUri, dnsInfo: (n.sendEmail || {}).dnsInfo, validation: { expediteur: t.senderLocalPart, nom: t.senderDisplayName, objet: t.subject, repondreA: t.replyTo, personnalise: t.customized } }));
  if (!(c.authorizedDomains || []).includes(SITE)) {
    console.log(`⚠ ${SITE} n'est pas un domaine autorisé : les liens de validation avec retour au site et la connexion Google/Apple échouent.`);
    if (FIX) {
      const r = await call('PATCH', `${ADMIN}/config?updateMask=authorizedDomains`, { authorizedDomains: [...(c.authorizedDomains || []), SITE] });
      console.log(r.ok ? `✔ ${SITE} ajouté aux domaines autorisés` : `✖ Ajout du domaine refusé (${r.status}) ${r.msg}`);
    }
  }
  if (FIX && c.signIn && c.signIn.anonymous && c.signIn.anonymous.enabled) {
    const r = await call('PATCH', `${ADMIN}/config?updateMask=signIn.anonymous.enabled`, { signIn: { anonymous: { enabled: false } } });
    console.log(r.ok ? '✔ Connexion anonyme désactivée (le mode visiteur n\'existe plus)' : `✖ Désactivation des visiteurs refusée (${r.status})`);
  }
  if (FIX && !(c.emailPrivacyConfig && c.emailPrivacyConfig.enableImprovedEmailPrivacy)) {
    const r = await call('PATCH', `${ADMIN}/config?updateMask=emailPrivacyConfig.enableImprovedEmailPrivacy`, { emailPrivacyConfig: { enableImprovedEmailPrivacy: true } });
    console.log(r.ok ? "✔ Protection contre l'énumération des emails activée" : `✖ Protection refusée (${r.status})`);
  }
  if (FIX && (!c.notification || c.notification.defaultLocale !== 'fr')) {
    const r = await call('PATCH', `${ADMIN}/config?updateMask=notification.defaultLocale`, { notification: { defaultLocale: 'fr' } });
    console.log(r.ok ? '✔ Emails de Firebase en français' : `✖ Langue refusée (${r.status})`);
  }
}
const idps = await call('GET', `${ADMIN}/defaultSupportedIdpConfigs`);
if (idps.ok) console.log('Fournisseurs Google / Apple :', (idps.data.defaultSupportedIdpConfigs || []).map(x => `${x.name.split('/').pop()}=${x.enabled ? 'activé' : 'désactivé'}`).join(', ') || 'aucun activé');

// Comptes : combien attendent la validation de leur email
const list = await call('POST', `${V1}/accounts:query`, { returnUserInfo: true, limit: '500' });
if (!list.ok) console.log(`✖ Lecture des comptes refusée (${list.status}) ${list.msg}`);
else {
  const users = list.data.userInfo || [];
  const pw = users.filter(u => (u.providerUserInfo || []).some(p => p.providerId === 'password'));
  const anon = users.filter(u => !(u.providerUserInfo || []).length && !u.email);
  console.log(`Comptes : ${users.length} (${pw.length} email/mot de passe, ${anon.length} anonymes) · emails non validés : ${pw.filter(u => !u.emailVerified).length}`);
  const owner = users.find(u => (u.email || '').toLowerCase() === OWNER);
  if (owner) {
    console.log('Compte administrateur propriétaire : email', owner.emailVerified ? 'validé' : 'NON validé', owner.disabled ? '· DÉSACTIVÉ' : '');
    if (FIX && !owner.emailVerified) {
      const r = await call('POST', `${V1}/accounts:update`, { localId: owner.localId, emailVerified: true });
      console.log(r.ok ? '✔ Email du propriétaire marqué comme validé (il retrouve l\'accès sans attendre le déblocage de Firebase)' : `✖ Validation refusée (${r.status}) ${r.msg}`);
    }
  }
}
