---
name: courtup-music
description: Musique dans CourtUp — ajouter ou modifier les beats des stories (js/beats.js), choisir une musique libre de droits, générer une bande-son pour les vidéos (intro, teaser) et savoir ce qui est interdit (titres commerciaux, Spotify, YouTube). À utiliser pour « mets de la musique », « ajoute un beat », « bande-son », « sons de l'app », « musique des stories/vidéos ».
---

# Musique dans CourtUp

## Règle d'or (droits d'auteur)
- **Interdit** : extraits de morceaux du commerce, rips YouTube/Spotify, musiques « trouvées sur le web ». Une appli publique qui les diffuse risque retrait, plainte, refus des stores.
- **Autorisé** : (1) musique **synthétisée par l'app** (beats), (2) musique **libre de droits avec licence écrite** (CC0 / licence qui autorise l'usage commercial), (3) musique **générée** par un outil dont la licence autorise l'usage commercial.
- Garder une preuve : un fichier `assets/audio/CREDITS.md` avec titre, auteur, licence, URL, date. Sans preuve, on n'ajoute pas.

## 1. Beats des stories (déjà en place)
`js/beats.js` : tableau `BEATS`, 7 instrumentales générées avec WebAudio (`boombap, trap, lofi, drill, afro, funk, hype`). Aucun fichier audio, aucun droit.
Pour en ajouter un, copier une entrée de `BEATS` et changer :
`id` (unique, sans espace), `title`, `mood`, `color`, `bpm`, `swing` (0–.2), `kit` (`warm|trap|soft|perc|club`), motifs 16 pas `kick/snare/hat/keys/bass` (`x` = coup, `o` = hat ouvert, `.` = silence, `r` = roll), `chords` (4 accords en notes MIDI), `lead` (`keys|pad|pluck|clav|saw`), options `b808`, `slide`, `crackle`.
Vérifier : `node --check js/beats.js`, ouvrir le studio de stories, écouter chaque beat 8 secondes, contrôler qu'il boucle sans clic ni saturation (volume ≤ −6 dBFS).
Puis : version +1 (`?v=` dans `index.html`, `action.html`, `VERSION` dans `sw.js`) et entrée dans `LISEZ-MOI.md`.

## 2. Musique libre de droits (fichiers)
Sources à licence claire : Mixkit (licence gratuite), Pixabay Music, Free Music Archive (filtrer CC0/CC-BY), YouTube Audio Library (vérifier la mention). Pour CC-BY : créditer dans l'app (Réglages > Crédits) et dans `CREDITS.md`.
Fichiers : MP3/AAC 128–192 kbps, ≤ 1 Mo par piste, dans `assets/audio/`. Charger à la demande (jamais au démarrage), mettre en cache dans le service worker seulement si utilisé souvent. Lecture : démarrer **après** un geste de l'utilisateur (règle des navigateurs), bouton muet visible, respecter `prefers-reduced-motion` et le mode silencieux.

## 3. Musique générée (bandes-son de vidéos, jingles)
- Intro de l'app : script de synthèse dans la session (numpy/scipy), muxé en AAC dans `assets/intro-*.mp4`.
- Outils connectés (ElevenLabs, vidIQ…) : **ils consomment des crédits** → toujours demander l'accord et le prix avant. Vérifier la licence d'usage commercial du plan utilisé.
- Vidéos HyperFrames : voir les skills `hyperframes`, `media-use`.

## 4. Ce qu'on ne fait pas sans licence
- Lecteur Spotify/Apple Music/Deezer intégré (SDK soumis à contrat, comptes Premium des utilisateurs) ; recherche de musique du commerce ; import d'audio depuis YouTube.
- Si l'utilisateur veut « les musiques du moment » : proposer à la place (a) des beats originaux, (b) un lien « Écouter sur… » qui ouvre l'appli musicale, sans copier l'audio.

## Check final
Écoute faite (ou dit honnêtement « non écoutée »), licence documentée, pas de crédit dépensé sans accord, version et `LISEZ-MOI.md` à jour, push sur la branche (pas `main` sans accord).
