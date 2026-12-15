# CourtUp — plan de lancement sur 30 jours

Objectif : rendre la carte **vivante** sur 3 à 5 terrains d'une seule ville (Montpellier, position par défaut de l'app). Une carte où il y a toujours quelqu'un fait revenir les joueurs ; une carte vide les perd.

**Mesure du succès (chiffres lisibles sans rien coder)**
| Chiffre | Où le lire |
|---|---|
| Inscrits | console Firebase → Authentication → Utilisateurs |
| Matchs créés | console Firebase → Firestore → collection `matches` |
| Joueurs qui reviennent | Authentication → colonne « Dernière connexion » (combien se sont reconnectés 7 jours après l'inscription) |
| Objectif jour 30 | 100 joueurs inscrits dont 40 reconnectés ; 15 matchs organisés ; au moins 1 terrain avec des joueurs présents chaque soir |

## Avant de commencer (bloquants)
1. **Inscription fiable** : installer `outils/mailer` (voir son LISEZ-MOI) ou activer Google / Apple dans Firebase (Authentication → Sign-in method, puis `authProviders` dans `js/config.js`). Sans cela, les nouveaux inscrits n'arrivent pas dans l'app.
2. **Choisir 3 à 5 terrains** proches les uns des autres et vérifier qu'ils sont sur la carte.
3. **Imprimer les affiches** : `outils/affiches/affiche-terrain.pdf` (A4, QR vers l'app). Autre adresse ? `python3 outils/affiches/generer.py https://…`.

## Semaine 1 — la base
- Vérifier le parcours complet sur 2 téléphones (inscription, check-in, match, chat).
- Inviter 20 personnes de votre entourage qui jouent vraiment, en leur écrivant à chacune (message type dans `POSTS.md`).
- Coller les affiches sur 3 terrains (grillage, panneau, entrée), avec un adhésif résistant à la pluie.

## Semaine 2 — la raison de revenir
- Fixer **un créneau régulier** : « tous les mardis et jeudis à 19h au terrain X, match CourtUp ». Créer chaque semaine le match dans l'app.
- Demander à chaque joueur d'inviter un ami (bouton « Inviter un pote » de l'accueil).
- Poster 3 stories / vidéos de matchs réels (voir `POSTS.md`).

## Semaine 3 — la compétition
- Annoncer le classement du quartier : « qui sera n°1 du terrain X ? ».
- Contacter 2 clubs, salles ou associations de quartier : proposer l'app pour organiser leurs sessions libres.
- Relancer chaque joueur inactif depuis 5 jours avec un message personnel (pas d'automatisme).

## Semaine 4 — l'événement
- **Mini-tournoi 3x3 de quartier** (8 équipes) organisé via l'app : inscriptions des équipes, scores dans l'app, remise d'un titre.
- Photos et vidéos de l'événement → 5 posts.
- Bilan : relire les chiffres du tableau, garder ce qui a marché, répéter sur 3 nouveaux terrains.

## Règles d'or
- Ne jamais écrire que l'app est sur l'App Store ou Google Play tant qu'elle n'y est pas (APK de test seulement).
- Ne jamais inventer de chiffres (joueurs, notes).
- Répondre vite : les premiers joueurs sont des partenaires, pas des clients. Chaque bug signalé doit être corrigé et annoncé.
- Ne pas s'étaler : tant que 3 terrains ne sont pas vivants, ne pas ouvrir une deuxième ville.
