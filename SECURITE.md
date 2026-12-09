# CourtUp — audit de sécurité (9 décembre 2026)

Test d'intrusion de l'application web, des règles Firebase et du dépôt GitHub.

Les règles sont maintenant attaquées automatiquement à chaque modification, dans l'émulateur Firebase :

- fichier de tests : `tests/rules.test.mjs` ;
- workflow GitHub : « Firebase ».
- **Si une seule attaque réussit, rien n'est déployé.**

## Failles trouvées et corrigées

| Gravité | Faille | Correction |
|---|---|---|
| Critique | **Code malveillant via l'identifiant d'un document.** Un pirate pouvait créer une publication ou une notification dont l'id contient du HTML. Ce code s'exécutait chez chaque joueur qui ouvrait l'accueil, les notifications, un profil ou une discussion, ce qui permettait de voler des comptes ou de publier à leur place. Confirmé par test sur la v13 : le code piégé s'exécutait. | Les ids sont échappés partout (68 endroits). Les règles refusent les ids avec des caractères spéciaux. |
| Élevée | **N'importe qui pouvait vider un match** (retirer tous les joueurs) ou inscrire d'autres joueurs. | Chacun ne peut ajouter ou retirer que lui-même. Exception : le premier de la liste d'attente monte quand quelqu'un part. La capacité maximale est contrôlée. |
| Élevée | **Cote truquée** : l'organisateur pouvait écrire n'importe quel gain de cote, ou mettre dans le score des joueurs absents du match. | La cote est recalculée par l'app à partir des scores. Les scores sont bornés (0 à 300) et les joueurs doivent être inscrits au match. |
| Élevée | **Usurpation du bot CourtUp** : n'importe qui pouvait poster « CourtUp : match annulé, payez ici » dans un match. | Seuls les joueurs et l'organisateur du match peuvent envoyer les messages automatiques, en texte court. Les pseudos « CourtUp », « admin » et « modérateur » sont réservés. |
| Élevée | **Fausses annonces officielles** : notifications de type « annonce » ou signées « Équipe CourtUp ». | Ces types sont réservés aux admins. Le nom affiché est contrôlé, la taille du texte est limitée. |
| Moyenne | Écrire à quelqu'un qui m'a bloqué, en omettant le destinataire. | Le destinataire est obligatoirement l'autre membre de la discussion. |
| Moyenne | Détourner un appel vers un autre joueur (en changeant `to`). | L'appelant et l'appelé ne peuvent plus être modifiés. |
| Moyenne | Effacer ou remplacer toutes les photos d'un terrain, ou ajouter une image hébergée n'importe où. | On ne peut qu'ajouter une photo, hébergée sur le stockage de CourtUp. |
| Moyenne | XP illimité et faux abonnés. | XP seulement à la hausse, par marches de 300 au plus. On ne peut pas s'ajouter d'abonnés. |
| Moyenne | Compteurs truqués (commentaires, votes de sondage), story « 24 h » qui ne disparaît jamais, note de terrain à 99/5. | Compteurs à +1 ou −1, story de 25 h au plus, note de 1 à 5. |
| Moyenne | Équipe fermée, couleur d'équipe piégée. | Couleur au format `#RRGGBB` obligatoire. Une équipe fermée n'est accessible que sur invitation. |
| Faible | Mots de passe faibles. | Nouveaux comptes : 8 caractères minimum, lettres et chiffres, mots de passe courants refusés. |

## Protections ajoutées

- **Politique de sécurité du contenu (CSP)** : seuls les scripts de CourtUp et de ses services connus peuvent s'exécuter.
  - Plus aucun code dans le HTML : tout est dans des fichiers séparés.
  - Même si une injection passait, son code serait bloqué par le navigateur (vérifié par test).
- **Données privées** :
  - les emails sont dans un espace lisible seulement par le joueur et les admins ;
  - la position publiée est arrondie à environ 1 km (v12.1).
- **Comptes** :
  - connexion obligatoire ;
  - email validé pour publier ;
  - les admins par email doivent avoir validé leur email.

## Vérifié sans problème

- **Historique Git** : aucun secret. La seule clé présente est la clé web Firebase, publique par conception ; sa protection vient des règles.
- **Échappement** : tous les textes affichés (pseudos, bios, publications, commentaires, messages, matchs, équipes, terrains, notifications) sont échappés.
  - Testé en injectant du code piégé dans 60 champs, puis en ouvrant tous les écrans : aucun code exécuté.
- **Liens et images** : les adresses `javascript:` sont neutralisées partout.

## À faire de ton côté (console Google)

1. **Restreindre la clé API web** : Google Cloud Console → API et services → Identifiants → la clé « Browser key ».
   - Restrictions d'application : sites web `ruffwig.github.io/*`, `court-social.firebaseapp.com/*`, `localhost/*`.
   - Pour l'app Android, crée une clé séparée, restreinte au package `fr.courtup.app`.
2. **Activer la protection contre l'énumération des emails** : Firebase → Authentication → Paramètres → Actions utilisateur.
3. **Activer App Check** (reCAPTCHA) : il bloque les scripts qui utilisent la base sans passer par l'app.
4. **Plus tard, avec le forfait Blaze** : déplacer XP, cote et notifications groupées dans des Cloud Functions.
   - Ce sont les seuls calculs encore confiés au téléphone du joueur. Ils sont bornés par les règles, mais pas impossibles à gonfler lentement.
