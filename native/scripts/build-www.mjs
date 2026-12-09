// Copie l'app web (racine du dépôt) dans native/www pour Capacitor, sans les fichiers de dev.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..'), out = join(here, '..', 'www');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'manifest.json', 'sw.js', 'css', 'js', 'icons', 'legal', 'models']) if (existsSync(join(root, f))) cpSync(join(root, f), join(out, f), { recursive: true });
// marqueur : l'app sait qu'elle tourne dans le conteneur natif
const idx = join(out, 'index.html');
writeFileSync(idx, readFileSync(idx, 'utf8').replace('<head>', '<head>\n<meta name="courtup-native" content="1">'));
console.log('www prêt :', out);
