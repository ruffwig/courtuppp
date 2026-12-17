/**
 * CourtUp — envoi des emails de compte (validation de l'email, mot de passe oublié)
 * depuis courtupsocial@gmail.com, avec le design CourtUp.
 *
 * Gratuit : Google Apps Script, sur le compte Gmail courtupsocial@gmail.com (environ 100 emails par jour).
 * Le lien sécurisé est généré par Firebase grâce au compte Google du script (membre du projet court-social),
 * puis il pointe vers la page CourtUp action.html. Aucune clé secrète n'est stockée ici.
 * Installation : voir LISEZ-MOI.md dans ce dossier.
 */
const PROJECT = 'court-social';
const API_KEY = 'AIzaSyBLsQaK-LuoowogBkQu5R7QYRCPBY-3KDU';   // clé web publique de Firebase (déjà présente dans l'app)
const SITE = 'https://ruffwig.github.io/courtuppp/';
const ASSETS = SITE + 'icons/email/';
const CONTACT = 'courtupsocial@gmail.com';

function doGet() { return json({ ok: true, service: 'CourtUp — emails', quota: MailApp.getRemainingDailyQuota() }); }

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) {}
  try {
    if (body.type === 'verify') return json(sendVerify(String(body.idToken || '')));
    if (body.type === 'confirm') return json(confirmCode(String(body.idToken || ''), String(body.code || '')));
    if (body.type === 'reset') return json(sendReset(String(body.email || '').trim().toLowerCase()));
    return json({ ok: false, error: 'demande inconnue' });
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  }
}

/* ── validation de l'email : un code à 6 chiffres (et un lien de secours), seulement pour le joueur connecté ── */
function sendVerify(idToken) {
  if (!idToken) throw new Error('jeton manquant');
  const u = (itk('accounts:lookup', { idToken: idToken }).users || [])[0];
  if (!u || !u.email) throw new Error('compte introuvable');
  if (u.emailVerified) return { ok: true, already: true };
  limit('v:' + u.localId, 60, 'Un email vient de partir : attends une minute.');
  verifyMail(u, 30 * 60, false);
  return { ok: true };
}
// envoie l'email de validation avec un nouveau code (validité en secondes, 6 h au plus)
function verifyMail(u, ttl, relance) {
  const code = newCode(u.localId, ttl);
  const link = oobLink('VERIFY_EMAIL', u.email);
  const name = (u.displayName || '').trim();
  const duree = ttl >= 3600 ? Math.round(ttl / 3600) + ' heures' : Math.round(ttl / 60) + ' minutes';
  mail(u.email, code + ' est ton code CourtUp', {
    title: relance ? (name ? name + ', ton compte t’attend' : 'Ton compte t’attend') : (name ? 'Bienvenue sur CourtUp, ' + name + ' !' : 'Bienvenue sur CourtUp !'),
    intro: relance ? 'Ton adresse email n’est pas encore validée. Entre ce code dans l’app CourtUp pour activer ton compte :' : 'Entre ce code dans l’app CourtUp pour confirmer ton adresse email :',
    code: code, codeNote: 'Valable ' + duree + '. Ne le partage avec personne.',
    button: 'Valider avec un lien', link: link,
    after: 'Ensuite, tu pourras trouver un terrain, rejoindre un match et monter ton équipe.',
    note: 'Tu n’as pas créé de compte CourtUp ? Ignore simplement cet email : rien ne sera activé.'
  });
}
function newCode(uid, ttl) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now() + uid);
  const n = ((b[0] & 255) * 16777216 + (b[1] & 255) * 65536 + (b[2] & 255) * 256 + (b[3] & 255)) % 1000000;
  const code = ('00000' + n).slice(-6);
  const c = CacheService.getScriptCache();
  c.put('code:' + uid, hash(code), Math.min(ttl, 21600));
  c.remove('try:' + uid);
  return code;
}
function hash(code) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'courtup:' + code)); }
// le joueur entre le code dans l'app : 5 essais, puis il faut un nouveau code
function confirmCode(idToken, code) {
  if (!idToken) throw new Error('jeton manquant');
  code = code.replace(/\D/g, '');
  if (code.length !== 6) throw new Error('Le code fait 6 chiffres.');
  const u = (itk('accounts:lookup', { idToken: idToken }).users || [])[0];
  if (!u) throw new Error('compte introuvable');
  if (u.emailVerified) return { ok: true, already: true };
  const c = CacheService.getScriptCache();
  const saved = c.get('code:' + u.localId);
  if (!saved) throw new Error('Code expiré : demande un nouvel email.');
  const tries = +(c.get('try:' + u.localId) || 0);
  if (tries >= 5) { c.remove('code:' + u.localId); throw new Error('Trop d’essais : demande un nouvel email.'); }
  if (saved !== hash(code)) { c.put('try:' + u.localId, String(tries + 1), 21600); throw new Error('Code incorrect, vérifie et réessaie.'); }
  itk('projects/' + PROJECT + '/accounts:update', { localId: u.localId, emailVerified: true }, true);
  c.remove('code:' + u.localId); c.remove('try:' + u.localId);
  return { ok: true };
}

/* À lancer à la main depuis l'éditeur : relance tous les comptes email dont l'adresse n'est pas validée (code valable 6 h). */
function relancerNonValides() {
  const d = itk('projects/' + PROJECT + '/accounts:query', { returnUserInfo: true, limit: '500' }, true);
  const users = (d.userInfo || []).filter(function (u) { return u.email && !u.emailVerified && !u.disabled && (u.providerUserInfo || []).some(function (p) { return p.providerId === 'password'; }); });
  let ok = 0;
  users.forEach(function (u) {
    try { verifyMail(u, 21600, true); ok++; Utilities.sleep(1500); }
    catch (e) { Logger.log('✖ ' + u.localId + ' : ' + e.message); }
  });
  Logger.log('Relance : ' + ok + ' email(s) envoyé(s) sur ' + users.length + ' compte(s) non validé(s). Quota restant : ' + MailApp.getRemainingDailyQuota());
}

/* ── mot de passe oublié : la réponse est la même que le compte existe ou non (rien n'est révélé) ── */
function sendReset(email) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('adresse email invalide');
  limit('r:' + email, 120, 'Un lien vient de partir : attends deux minutes.');
  limit('r:global:' + Math.floor(Date.now() / 3600000), 0, null, 40);   // 40 par heure au maximum
  let link;
  try { link = oobLink('PASSWORD_RESET', email); }
  catch (e) { if (/EMAIL_NOT_FOUND|USER_NOT_FOUND/.test(String(e.message))) return { ok: true }; throw e; }
  mail(email, 'Réinitialise ton mot de passe · CourtUp', {
    title: 'Nouveau mot de passe',
    intro: 'Tu as demandé à changer le mot de passe de ton compte CourtUp. Ce lien est valable une heure.',
    button: 'Choisir un nouveau mot de passe', link: link,
    after: '',
    note: 'Ce n’est pas toi ? Ne touche à rien : ton mot de passe actuel reste valable.'
  });
  return { ok: true };
}

/* ── Firebase ── */
function itk(path, payload, admin) {
  const url = 'https://identitytoolkit.googleapis.com/v1/' + path + (admin ? '' : '?key=' + API_KEY);
  const headers = admin ? { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJECT } : {};
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), headers: headers, muteHttpExceptions: true });
  const d = JSON.parse(r.getContentText() || '{}');
  if (r.getResponseCode() >= 300) throw new Error((d.error && d.error.message) || ('Firebase ' + r.getResponseCode()));
  return d;
}
// lien Firebase sécurisé, transformé en lien vers la page CourtUp (action.html)
function oobLink(type, email) {
  const d = itk('projects/' + PROJECT + '/accounts:sendOobCode', { requestType: type, email: email, returnOobLink: true }, true);
  const code = /[?&]oobCode=([^&]+)/.exec(d.oobLink || '');
  if (!code) throw new Error('lien Firebase introuvable');
  return SITE + 'action.html?mode=' + (type === 'VERIFY_EMAIL' ? 'verifyEmail' : 'resetPassword') + '&oobCode=' + code[1] + '&lang=fr';
}
// anti-abus : délai entre deux envois pour une même personne, plafond global
function limit(key, seconds, message, maxCount) {
  const c = CacheService.getScriptCache();
  if (maxCount) { const n = +(c.get(key) || 0); if (n >= maxCount) throw new Error('Trop de demandes, réessaie plus tard.'); c.put(key, String(n + 1), 3600); return; }
  if (c.get(key)) throw new Error(message);
  c.put(key, '1', seconds);
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ── l'email ── */
function mail(to, subject, t) {
  MailApp.sendEmail({
    to: to, subject: subject, name: 'CourtUp', replyTo: CONTACT,
    htmlBody: html(t),
    body: t.title + '\n\n' + t.intro + '\n\n' + (t.code ? t.code + '\n' + t.codeNote + '\n\nOu valide avec ce lien : ' : t.button + ' : ') + t.link + '\n\n' + (t.after ? t.after + '\n\n' : '') + t.note + '\n\nL’équipe CourtUp · ' + CONTACT
  });
}
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function html(t) {
  const F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>' + esc(t.title) + '</title></head>'
  + '<body style="margin:0;padding:0;background:#0B0B0D;">'
  + '<div style="display:none;max-height:0;overflow:hidden;">' + esc(t.intro) + '</div>'
  + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B0B0D;"><tr><td align="center" style="padding:24px 12px;">'
  + '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#16161A;border-radius:20px;overflow:hidden;border:1px solid #26262C;">'
  + '<tr><td><img src="' + ASSETS + 'banner.jpg" width="600" alt="CourtUp — Trouve un terrain. Monte une équipe. Joue ce soir." style="display:block;width:100%;max-width:600px;height:auto;border:0;"></td></tr>'
  + '<tr><td style="padding:34px 36px 8px;' + F + 'color:#F2F2F4;' + (t.code ? 'text-align:center;' : '') + '">'
  + '<h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;font-weight:800;color:#FFFFFF;">' + esc(t.title) + '</h1>'
  + '<p style="margin:0 0 26px;font-size:16px;line-height:1.6;color:#C9C9D1;">' + esc(t.intro) + '</p>'
  + (t.code
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:6px 0 4px;">'
      + '<table role="presentation" cellpadding="0" cellspacing="0" style="background:#0B0B0D;border:1px solid #33333B;border-radius:18px;"><tr>'
      + '<td align="center" style="padding:22px 30px 22px 40px;' + F + 'font-size:42px;line-height:1;font-weight:800;letter-spacing:12px;color:#FFFFFF;font-variant-numeric:tabular-nums;">' + esc(t.code) + '</td>'
      + '</tr></table>'
      + '<p style="margin:14px 0 0;' + F + 'font-size:13px;line-height:1.5;color:#8A8A94;">' + esc(t.codeNote) + '</p>'
      + '<p style="margin:22px 0 0;' + F + 'font-size:14px;"><a href="' + esc(t.link) + '" style="color:#FF8A3D;text-decoration:none;font-weight:600;">' + esc(t.button) + ' &rarr;</a></p>'
      + '</td></tr></table>'
    : ''
      + '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#FF6B1A;">'
      + '<a href="' + esc(t.link) + '" style="display:inline-block;padding:15px 32px;' + F + 'font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">' + esc(t.button) + '</a>'
      + '</td></tr></table>')
  + (t.after ? '<p style="margin:26px 0 0;font-size:15px;line-height:1.6;color:#C9C9D1;">' + esc(t.after) + '</p>' : '')
  + (t.code ? '' : '<p style="margin:26px 0 0;font-size:13px;line-height:1.6;color:#8A8A94;">Le bouton ne marche pas ? Copie ce lien dans ton navigateur :<br><a href="' + esc(t.link) + '" style="color:#FF8A3D;word-break:break-all;">' + esc(t.link) + '</a></p>')
  + '</td></tr>'
  + '<tr><td style="padding:26px 36px 30px;' + F + '"><div style="border-top:1px solid #26262C;padding-top:20px;font-size:13px;line-height:1.6;color:#8A8A94;">'
  + esc(t.note) + '<br><br>'
  + '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px;"><img src="' + ASSETS + 'logo.png" width="36" height="36" alt="" style="display:block;border-radius:9px;"></td>'
  + '<td style="' + F + 'font-size:13px;color:#8A8A94;">L’équipe <b style="color:#F2F2F4;">CourtUp</b><br><a href="mailto:' + CONTACT + '" style="color:#FF8A3D;text-decoration:none;">' + CONTACT + '</a></td></tr></table>'
  + '</div></td></tr></table>'
  + '<p style="' + F + 'font-size:12px;color:#5C5C66;margin:18px 0 0;">CourtUp · <a href="' + SITE + 'legal/confidentialite.html" style="color:#5C5C66;">Confidentialité</a> · <a href="' + SITE + 'legal/cgu.html" style="color:#5C5C66;">Conditions</a></p>'
  + '</td></tr></table></body></html>';
}

/* Test depuis l'éditeur Apps Script : envoie un exemple à courtupsocial@gmail.com */
function testEmail() {
  mail(CONTACT, '[Test] 482913 est ton code CourtUp', {
    title: 'Bienvenue sur CourtUp, Jean !', intro: 'Entre ce code dans l’app CourtUp pour confirmer ton adresse email :',
    code: '482913', codeNote: 'Valable 30 minutes. Ne le partage avec personne.',
    button: 'Valider avec un lien', link: SITE + 'action.html?mode=verifyEmail&oobCode=EXEMPLE',
    after: 'Ensuite, reviens dans l’app : tu pourras trouver un terrain, rejoindre un match et monter ton équipe.',
    note: 'Tu n’as pas créé de compte CourtUp ? Ignore simplement cet email : rien ne sera activé.'
  });
}
