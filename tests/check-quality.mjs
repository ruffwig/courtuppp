// Contrôles de qualité sans dépendance : node tests/check-quality.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const errs = [], ok = m => console.log('✓ ' + m), bad = m => { errs.push(m); console.log('✗ ' + m); };
const read = f => readFileSync(f, 'utf8');

// 1) syntaxe de tous les fichiers JS
const js = readdirSync('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f).concat(['sw.js']);
let bads = 0;
for (const f of js) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bads++; bad(`syntaxe JS : ${f}\n${e.stderr}`); } }
if (!bads) ok(`${js.length} fichiers JS valides`);

// 2) JSON valides
for (const f of ['manifest.json', 'firebase.json', '.firebaserc']) { try { JSON.parse(read(f)); ok(f + ' valide'); } catch (e) { bad(`${f} invalide : ${e.message}`); } }

// 3) un seul numéro de version partout (cache des fichiers versionnés)
const html = read('index.html'), sw = read('sw.js');
const vs = new Set([...html.matchAll(/\?v=(\d+\.\d+\.\d+)/g)].map(m => m[1]));
const swv = (/VERSION = 'courtup-v([\d.]+)'/.exec(sw) || [])[1];
if (vs.size === 1 && swv && vs.has(swv)) ok(`version ${swv} cohérente (index.html et sw.js)`); else bad(`versions incohérentes : index.html ${[...vs]} / sw.js ${swv}`);
const act = read('action.html'), av = new Set([...act.matchAll(/\?v=(\d+\.\d+\.\d+)/g)].map(m => m[1]));
if ([...av].every(v => v === swv)) ok('action.html à la même version'); else bad('action.html : version différente de sw.js');

// 4) tous les fichiers référencés par index.html existent
const refs = [...html.matchAll(/(?:src|href)="\.\/([^"?#]+)/g)].map(m => m[1]);
const missing = refs.filter(r => !existsSync(r));
if (missing.length) bad('fichiers référencés introuvables : ' + missing.join(', ')); else ok(`${refs.length} fichiers référencés présents`);

// 5) pages et fichiers attendus
for (const f of ['robots.txt', 'sitemap.xml', 'legal/cgu.html', 'legal/confidentialite.html', 'assets/intro-1080.mp4', 'assets/intro-4k.mp4']) existsSync(f) ? ok(f) : bad('manquant : ' + f);

// 6) pas de secret évident dans l'app web
const secret = /(AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|sk_live_[0-9a-zA-Z]{10,})/;
let leak = 0; for (const f of [...js, 'index.html', 'action.html']) if (secret.test(read(f))) { leak++; bad('secret possible dans ' + f); }
if (!leak) ok('aucun secret évident');

console.log(errs.length ? `\n${errs.length} problème(s)` : '\nTout est bon');
process.exit(errs.length ? 1 : 0);
