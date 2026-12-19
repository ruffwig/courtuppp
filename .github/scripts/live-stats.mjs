// Calcule les chiffres d'activité de CourtUp et les range dans publicStats/live (lisible par tous).
// Seulement des comptes et des noms de terrains : aucun nom de joueur, aucun id, aucun email.
// Lancé par .github/workflows/live-stats.yml avec la clé du secret FIREBASE_SERVICE_ACCOUNT.
import { GoogleAuth } from 'google-auth-library';

const PROJECT = 'court-social';
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/datastore'] });
const client = await auth.getClient();
const now = new Date();

async function call(method, url, data) {
  try { return (await client.request({ method, url, data })).data; }
  catch (e) {
    const r = e.response;
    throw new Error(`${method} ${url.replace(DOCS, '')} → ${r ? r.status : '?'} ${JSON.stringify(r ? r.data : e.message).slice(0, 800)}`);
  }
}
const ts = d => ({ timestampValue: d.toISOString() });
const filter = (field, op, value) => ({ fieldFilter: { field: { fieldPath: field }, op, value } });
// Compte les documents d'une collection (avec un filtre facultatif), sans les lire.
async function count(collectionId, where) {
  const structuredQuery = { from: [{ collectionId }], ...(where ? { where } : {}) };
  const res = await call('POST', `${DOCS}:runAggregationQuery`, { structuredAggregationQuery: { structuredQuery, aggregations: [{ alias: 'n', count: {} }] } });
  const v = res?.[0]?.result?.aggregateFields?.n?.integerValue;
  return v == null ? 0 : Number(v);
}
// Minuit à Paris, en UTC.
function parisMidnight(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, +x.value || 0]));
  return new Date(d.getTime() - ((p.hour * 60 + p.minute) * 60 + d.getUTCSeconds()) * 1000 - d.getUTCMilliseconds());
}
const since = min => ts(new Date(now.getTime() - min * 60000));

const [players, newToday, online, active24h, pendingCourts, openReports, openIssues] = await Promise.all([
  count('players'),
  count('players', filter('createdAt', 'GREATER_THAN_OR_EQUAL', ts(parisMidnight(now)))),
  count('players', filter('lastSeen', 'GREATER_THAN_OR_EQUAL', since(15))),
  count('players', filter('lastSeen', 'GREATER_THAN_OR_EQUAL', since(24 * 60))),
  count('terrains_pending', filter('status', 'EQUAL', { stringValue: 'pending' })),
  count('reports', filter('status', 'EQUAL', { stringValue: 'open' })),
  count('courtIssues', filter('resolved', 'EQUAL', { booleanValue: false })),
]);

// Check-ins en cours : on ne garde que le nom du terrain (un lieu public), jamais le joueur.
const live = await call('POST', `${DOCS}:runQuery`, { structuredQuery: { from: [{ collectionId: 'checkins' }], where: filter('expiresAt', 'GREATER_THAN', ts(now)), select: { fields: [{ fieldPath: 'courtName' }] }, limit: 500 } });
const byCourt = {};
for (const row of live || []) {
  if (!row.document) continue;
  const name = String(row.document.fields?.courtName?.stringValue || 'Terrain').slice(0, 40);
  byCourt[name] = (byCourt[name] || 0) + 1;
}
const checkins = Object.values(byCourt).reduce((a, b) => a + b, 0);
const hotCourts = Object.entries(byCourt).sort((a, b) => b[1] - a[1]).slice(0, 5);

// Historique : 1 point par passage (environ 15 min), les 24 dernières heures.
let history = [];
try {
  const prev = await call('GET', `${DOCS}/publicStats/live`);
  history = (prev.fields?.history?.arrayValue?.values || []).map(v => ({ t: Date.parse(v.mapValue.fields.t.timestampValue), online: Number(v.mapValue.fields.online.integerValue || 0), checkins: Number(v.mapValue.fields.checkins?.integerValue || 0) }));
} catch { /* premier passage */ }
history = [...history.filter(h => h.t > now.getTime() - 24 * 3600e3), { t: now.getTime(), online, checkins }].slice(-100);

const int = n => ({ integerValue: String(n) });
const fields = {
  updatedAt: ts(now),
  players: int(players), newToday: int(newToday), online: int(online), active24h: int(active24h),
  checkins: int(checkins), pendingCourts: int(pendingCourts), openReports: int(openReports), openIssues: int(openIssues),
  hotCourts: { arrayValue: { values: hotCourts.map(([name, n]) => ({ mapValue: { fields: { name: { stringValue: name }, n: int(n) } } })) } },
  history: { arrayValue: { values: history.map(h => ({ mapValue: { fields: { t: ts(new Date(h.t)), online: int(h.online), checkins: int(h.checkins) } } })) } },
};
await call('PATCH', `${DOCS}/publicStats/live`, { fields });
console.log(`✔ publicStats/live : ${players} joueurs, ${online} en ligne, ${checkins} check-ins, ${pendingCourts} terrains en attente, ${openReports} signalements, ${openIssues} problèmes`);
