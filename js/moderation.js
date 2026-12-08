/* ════════════════════════════════════════════════════════
   CourtUp — bot de modération des photos et vidéos
   Analyse faite sur le téléphone avant l'envoi (modèle de détection de nudité,
   aucune image envoyée à un service externe). Verdicts :
   ok · sensitive (flouté chez le destinataire) · block (pas envoyé) · unchecked (analyse impossible → flouté)
   ════════════════════════════════════════════════════════ */
const MOD = {
  tfUrl: 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
  modelUrl: './models/nsfw/model.json',
  model: null, loading: null,
  // classes du modèle : 0 dessin, 1 hentai, 2 neutre, 3 porno, 4 sexy
  BLOCK: .55, SENSITIVE: .3, SEXY: .7
};
function loadScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some(s => s.src === src)) return window.tf ? res() : setTimeout(res, 300);
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.appendChild(s);
  });
}
/** Prépare le bot (chargé à la demande, ~4 Mo une seule fois puis en cache) */
function modLoad() {
  if (MOD.model) return Promise.resolve(MOD.model);
  if (MOD.loading) return MOD.loading;
  MOD.loading = (async () => {
    if (!window.tf) await loadScript(MOD.tfUrl);
    try { await tf.setBackend('webgl'); } catch (e) {}
    await tf.ready();
    const m = await tf.loadLayersModel(MOD.modelUrl);
    tf.tidy(() => m.predict(tf.zeros([1, 224, 224, 3]))); // préchauffage
    MOD.model = m; return m;
  })().catch(e => { MOD.loading = null; throw e; });
  return MOD.loading;
}
window.modLoad = modLoad;
function modScore(source) {
  const c = document.createElement('canvas'); c.width = c.height = 224;
  const ctx = c.getContext('2d');
  const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
  // recadrage carré au centre, comme le modèle a été entraîné
  const s = Math.min(w, h); ctx.drawImage(source, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 224, 224);
  const p = tf.tidy(() => {
    const x = tf.browser.fromPixels(c).toFloat().div(255).reshape([1, 224, 224, 3]);
    let y = MOD.model.predict(x);
    const sum = y.sum().dataSync()[0]; if (Math.abs(sum - 1) > .05) y = tf.softmax(y);
    return y.dataSync();
  });
  return { drawing: p[0], hentai: p[1], neutral: p[2], porn: p[3], sexy: p[4] };
}
function verdictOf(sc) {
  const explicit = sc.porn + sc.hentai;
  if (explicit >= MOD.BLOCK) return 'block';
  if (explicit >= MOD.SENSITIVE || sc.sexy >= MOD.SEXY) return 'sensitive';
  return 'ok';
}
const worst = list => list.reduce((a, b) => (b.porn + b.hentai + b.sexy * .5) > (a.porn + a.hentai + a.sexy * .5) ? b : a);
/** Analyse un fichier image ou vidéo. Renvoie { verdict, score } */
async function modCheckFile(file) {
  try { await modLoad(); } catch (e) { console.warn('bot modération indisponible', e); return { verdict: 'unchecked' }; }
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith('image/')) {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const sc = modScore(img); return { verdict: verdictOf(sc), score: sc };
    }
    // vidéo : 6 images réparties sur toute la durée
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(rej, 15000); });
    const d = v.duration || 1, scores = [];
    for (const f of [.04, .2, .37, .54, .71, .9]) {
      await new Promise(res => { v.onseeked = res; v.currentTime = Math.min(d - .05, d * f); setTimeout(res, 3000); });
      scores.push(modScore(v));
      if (verdictOf(scores[scores.length - 1]) === 'block') break;
    }
    const sc = worst(scores); return { verdict: verdictOf(sc), score: sc };
  } catch (e) { console.warn('analyse impossible', e); return { verdict: 'unchecked' }; }
  finally { URL.revokeObjectURL(url); }
}
window.modCheckFile = modCheckFile;

/* Avertissements : 3 médias bloqués en 24 h → envoi de médias suspendu 24 h */
function modStrikes() { const now = Date.now(); return lsGet('cu_mod_strikes_' + S.uid, []).filter(t => now - t < 24 * 3600e3); }
function modAddStrike() { const s = modStrikes(); s.push(Date.now()); lsSet('cu_mod_strikes_' + S.uid, s); return s.length; }
function modMediaLocked() {
  if (S.me && S.me.mediaBanUntil && toDate(S.me.mediaBanUntil) > new Date()) return true;
  return modStrikes().length >= 3;
}
window.modMediaLocked = modMediaLocked; window.modAddStrike = modAddStrike;
