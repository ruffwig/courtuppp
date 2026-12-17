// Ajoute aux terrains CourtUp des photos libres de droits (Wikimedia Commons) prises à moins de 150 m,
// avec l'auteur et la licence (photoCredits). MODE=dry : rien n'est écrit, on compte seulement.
import { GoogleAuth } from 'google-auth-library';
const PROJECT = 'court-social', DRY = process.env.MODE !== 'write';
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/datastore'] }).getClient();
const UA = { 'User-Agent': 'CourtUp/1.0 (https://ruffwig.github.io/courtuppp/; courtupsocial@gmail.com)' };
const KEY = /basket|panier|streetball|city.?stade|citystade|playground|terrain de sport/i;
const BALL = /basket|panier|streetball/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const val = v => v == null ? null : 'stringValue' in v ? v.stringValue : 'doubleValue' in v ? +v.doubleValue : 'integerValue' in v ? +v.integerValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : null;

async function commons(params) {
  const u = 'https://commons.wikimedia.org/w/api.php?format=json&maxlag=5&' + new URLSearchParams(params);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { headers: UA });
    if (r.ok) { const d = await r.json(); if (!d.error) return d; }
    await sleep(2000 * (i + 1));
  }
  return {};
}
const strip = h => String(h || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function photosNear(lat, lng) {
  const g = await commons({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lng}`, gsradius: 150, gsnamespace: 6, gslimit: 100 });
  const hits = ((g.query && g.query.geosearch) || []).filter(h => KEY.test(h.title)).slice(0, 20);
  if (!hits.length) return [];
  const d = await commons({ action: 'query', titles: hits.map(h => h.title).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: 1200 });
  return Object.values((d.query && d.query.pages) || {}).map(p => {
    const i = (p.imageinfo || [])[0] || {}, m = i.extmetadata || {};
    const lic = strip(m.LicenseShortName && m.LicenseShortName.value);
    return { title: p.title, url: i.thumburl || i.url, page: i.descriptionurl, mime: i.mime, author: strip(m.Artist && m.Artist.value).slice(0, 80) || 'Wikimedia Commons', license: lic,
      desc: strip(m.ImageDescription && m.ImageDescription.value) };
  }).filter(p => /^image\/(jpeg|png|webp)$/.test(p.mime) && /^https:\/\/upload\.wikimedia\.org\//.test(p.url || '')
    && /^(CC0|CC BY|CC BY-SA|Public domain|PD)/i.test(p.license))
    .sort((a, b) => BALL.test(b.title + b.desc) - BALL.test(a.title + a.desc))
    .filter(p => BALL.test(p.title + ' ' + p.desc) || /city.?stade|citystade/i.test(p.title))   // la photo doit parler de basket / city-stade
    .slice(0, 6);
}

// tous les terrains
const courts = []; let token = '';
do {
  const r = await client.request({ url: `${FS}/terrains?pageSize=300${token ? '&pageToken=' + token : ''}` });
  (r.data.documents || []).forEach(d => courts.push({ name: d.name, id: d.name.split('/').pop(), f: d.fields || {} }));
  token = r.data.nextPageToken || '';
} while (token);
const todo = courts.filter(c => !val(c.f.imageUrl) && !(val(c.f.photos) || []).length && typeof val(c.f.lat) === 'number' && typeof val(c.f.lng) === 'number');
console.log(`Terrains : ${courts.length} · sans photo : ${todo.length} · mode : ${DRY ? 'essai (rien n\'est écrit)' : 'écriture'}`);

let found = 0, total = 0, n = 0, errs = 0;
const T0 = Date.now(), BUDGET = 95 * 60000;   // on s'arrête proprement avant la limite de GitHub ; une relance reprend où on en était
async function one(c) {
  let ph = [];
  try { ph = await photosNear(val(c.f.lat), val(c.f.lng)); } catch (e) { errs++; return; }
  if (!ph.length) return;
  found++; total += ph.length;
  console.log(`📸 ${(val(c.f.name) || c.id).slice(0, 50)} : ${ph.length} — ${ph.map(p => p.title.replace(/^File:/, '').slice(0, 45) + ' [' + p.license + ']').join(' | ')}`);
  if (DRY) return;
  const credits = ph.map(p => ({ mapValue: { fields: { url: { stringValue: p.url }, page: { stringValue: p.page }, author: { stringValue: p.author }, license: { stringValue: p.license }, source: { stringValue: 'Wikimedia Commons' } } } }));
  try {
    await client.request({ method: 'PATCH', url: `https://firestore.googleapis.com/v1/${c.name}?updateMask.fieldPaths=photos&updateMask.fieldPaths=photoCredits&currentDocument.exists=true`,
      data: { fields: { photos: { arrayValue: { values: ph.map(p => ({ stringValue: p.url })) } }, photoCredits: { arrayValue: { values: credits } } } } });
  } catch (e) { errs++; console.log('✖ écriture', c.id, e.message); }
}
let idx = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (idx < todo.length && Date.now() - T0 < BUDGET) { const c = todo[idx++]; n++; await one(c); await sleep(120); }
}));
console.log(`Parcourus : ${n}/${todo.length}${n < todo.length ? ' (temps écoulé : relancer pour continuer)' : ''} · erreurs : ${errs}`);
console.log(`Fini : ${found} terrain(s) avec photo, ${total} photo(s) ${DRY ? 'trouvées (essai)' : 'ajoutées'}.`);
