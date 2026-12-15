# CourtUp — le réseau du streetball

Application pour trouver un terrain de basket, lancer un match, monter sa cote et retrouver les joueurs de sa ville.

**Démo en ligne : https://ruffwig.github.io/courtuppp/** (PWA : « Ajouter à l'écran d'accueil »)

## Fonctions
- **Terrains** : carte avec les joueurs présents en direct, chat de terrain
- **Matchs** : inscription, liste d'attente, rappels
- **Cote et classement** : score, cote de type Elo, paliers Bronze → Diamant
- **Équipes** : sigle, défier une autre équipe
- **Stories et shorts** : studio d'édition (textes, autocollants, filtres, musique, dessin)
- **Appels** voix et vidéo, **entraînement**, **défis et XP**
- **Sécurité et vie privée** : email validé, modération des photos sur l'appareil, blocage, suppression complète du compte

L'application n'est pas encore publiée sur l'App Store ni sur Google Play (un APK de test est construit automatiquement, voir `native/PUBLICATION.md`).

## Organisation du dépôt
| Dossier / fichier | Rôle |
|---|---|
| `index.html`, `css/`, `js/` | l'application web (sans étape de build) |
| `sw.js`, `manifest.json` | PWA : hors ligne, installation |
| `assets/` | film d'intro (vidéo 4K et 1080) |
| `firestore.rules`, `storage.rules`, `tests/` | règles de sécurité Firebase et leurs tests d'intrusion |
| `native/` | projets Android / iOS (Capacitor) |
| `outils/mailer/` | envoi des emails de compte |
| `legal/` | conditions, confidentialité, mentions, suppression du compte |
| `.claude/skills/` | skills Claude Code (marketing, design, vidéo) |

Historique détaillé des versions : [`LISEZ-MOI.md`](LISEZ-MOI.md). Audit de sécurité : [`SECURITE.md`](SECURITE.md).

## Lancer en local
```bash
python3 -m http.server 8000   # puis ouvrir http://localhost:8000
node tests/check-quality.mjs   # contrôles de qualité (syntaxe, versions, fichiers)
```

## Publier une mise à jour
1. Modifier les fichiers.
2. Si un fichier JS ou CSS change, **changer le numéro de version** (`?v=…` dans `index.html` et `action.html`, `VERSION` dans `sw.js`) : les téléphones gardent les fichiers versionnés en cache.
3. `node tests/check-quality.mjs` doit passer (il est aussi lancé par GitHub à chaque envoi).

Contact : courtupsocial@gmail.com
