// Publie firestore.rules et storage.rules via l'API Firebase Rules (sans firebase-tools).
// Utilise la clé du compte de service fournie par le secret GitHub (GOOGLE_APPLICATION_CREDENTIALS).
import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';

const PROJECT = 'court-social';
const BUCKET = 'court-social.firebasestorage.app';
const API = `https://firebaserules.googleapis.com/v1/projects/${PROJECT}`;
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'] });
const client = await auth.getClient();

async function call(method, url, data) {
  try { return (await client.request({ method, url, data })).data; }
  catch (e) {
    const r = e.response;
    const err = new Error(`${method} ${url.replace(API, '')} → ${r ? r.status : '?'} ${JSON.stringify(r ? r.data : e.message).slice(0, 1500)}`);
    err.status = r && r.status; throw err;
  }
}
async function publish(file, releaseId) {
  const content = readFileSync(file, 'utf8');
  const rs = await call('POST', `${API}/rulesets`, { source: { files: [{ name: file, content }] } });
  console.log(`✔ ${file} compilé → ${rs.name}`);
  const name = `projects/${PROJECT}/releases/${releaseId}`;
  try {
    await call('PATCH', `${API}/releases/${releaseId}`, { release: { name, rulesetName: rs.name } });
  } catch (e) {
    if (e.status !== 404) throw e;
    await call('POST', `${API}/releases`, { name, rulesetName: rs.name });
  }
  console.log(`✔ ${releaseId} publié`);
}
let failed = false;
for (const [file, rel] of [['firestore.rules', 'cloud.firestore'], ['storage.rules', `firebase.storage/${BUCKET}`]]) {
  try { await publish(file, rel); } catch (e) { failed = true; console.error(`✖ ${file} : ${e.message}`); }
}
process.exit(failed ? 1 : 0);
