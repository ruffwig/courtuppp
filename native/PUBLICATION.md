# Publier CourtUp sur le Play Store et l'App Store

L'app native est un conteneur **Capacitor** autour de l'app web : le même code, installé comme une vraie application.

- `native/android` : projet Android Studio.
- `native/ios` : projet Xcode.
- Identifiant de l'app : **`fr.courtup.app`**. On peut encore le changer avant la première publication, mais plus du tout après.

## Ce qui est déjà prêt

- Les projets Android et iOS, avec les icônes et l'écran de démarrage.
- Les autorisations, chacune avec son texte d'explication : position, caméra, micro, photos.
- La construction automatique de l'APK de test à chaque mise à jour, publiée dans la release **« android-test »** du dépôt GitHub.
  - Sur un téléphone Android : télécharge `CourtUp-test.apk`, ouvre-le et autorise l'installation.
- La connexion obligatoire, avec validation de l'email, Google et Apple. Le mode invité n'existe plus.
- Les pages exigées par les stores, en ligne :
  - conditions d'utilisation : https://ruffwig.github.io/courtuppp/legal/cgu.html
  - confidentialité : https://ruffwig.github.io/courtuppp/legal/confidentialite.html
  - mentions légales : https://ruffwig.github.io/courtuppp/legal/mentions.html
  - suppression du compte : https://ruffwig.github.io/courtuppp/legal/suppression.html
- Les exigences pour les contenus publiés par les joueurs :
  - acceptation des conditions ;
  - filtre automatique ;
  - signalement et blocage des joueurs ;
  - suppression complète du compte depuis l'app.

## À faire de ton côté

### 1. Firebase (avec le compte Google propriétaire du projet)

1. **Authentication → Sign-in method** :
   - Active **Google**, en choisissant ton adresse de support.
   - Active **Apple**. Il faut d'abord un compte Apple Developer (étape 3) pour obtenir le *Services ID*, le *Team ID*, le *Key ID* et la clé privée `.p8`.
2. **Authentication → Paramètres → Domaines autorisés** : vérifie que `ruffwig.github.io` est dans la liste.
3. **Authentication → Modèles → Validation de l'adresse email** :
   - langue : **français** ;
   - nom de l'expéditeur : **CourtUp**.
4. **Paramètres du projet → Ajouter une application → Android** :
   - nom du package : `fr.courtup.app` ;
   - empreinte **SHA-1** de ta clé d'envoi (étape 2) ;
   - télécharge `google-services.json`, puis colle tout son contenu dans un secret GitHub nommé **`GOOGLE_SERVICES_JSON`** (dépôt → Settings → Secrets and variables → Actions).
   - Sans ce fichier, la connexion Google et Apple ne marche que sur le site, pas dans l'app Android.
5. **Ajouter une application → iOS** :
   - bundle : `fr.courtup.app` ;
   - place `GoogleService-Info.plist` dans `native/ios/App/App` (dans Xcode).

### 2. Google Play (25 $, une seule fois)

1. Crée le compte développeur sur https://play.google.com/console.
   - Un compte **personnel** créé après le 13 novembre 2023 doit faire un **test fermé avec au moins 12 testeurs pendant 14 jours d'affilée** avant de pouvoir publier pour tout le monde.
   - Un compte **organisation** n'a pas cette obligation, mais il faut un numéro D-U-N-S.
2. Crée ta **clé d'envoi** une seule fois et garde-la précieusement. Sur un ordinateur avec Java :
   ```
   keytool -genkeypair -v -keystore courtup-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias courtup
   base64 -w0 courtup-upload.jks > courtup-upload.b64
   keytool -list -v -keystore courtup-upload.jks -alias courtup   # affiche le SHA-1 pour Firebase
   ```
   Ajoute ensuite ces secrets GitHub :

   | Secret | Valeur |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | le contenu de `courtup-upload.b64` |
   | `ANDROID_KEYSTORE_PASSWORD` | le mot de passe du fichier `.jks` |
   | `ANDROID_KEY_ALIAS` | `courtup` |
   | `ANDROID_KEY_PASSWORD` | le mot de passe de la clé |

   À la construction suivante, GitHub produit `CourtUp-playstore.aab`, le fichier à envoyer dans la Play Console. Active **« Signature des applications par Google Play »** : si tu perds ta clé d'envoi, elle peut être réinitialisée.
3. Fiche Play Console : textes ci-dessous, icône 512 × 512 (`native/assets/icon-only.png`), au moins 2 captures d'écran, et une bannière 1024 × 500.
4. Questionnaires : voir « Sécurité des données » et « Classification » plus bas.

### 3. App Store (99 € par an)

1. Inscris-toi à l'Apple Developer Program : https://developer.apple.com/programs/
2. Il faut un **Mac avec Xcode** pour construire et envoyer l'app :
   ```
   cd native && npm ci && npm run sync
   ```
   puis ouvre `ios/App/App.xcodeproj`.
3. Dans Xcode :
   - Signing & Capabilities : ton équipe ;
   - capacité **Sign in with Apple** ;
   - puis *Product → Archive → Distribute*.
4. App Store Connect :
   - fiche, captures, questionnaire de confidentialité ;
   - lien vers la politique de confidentialité ;
   - un **compte de démonstration** pour la revue : email validé et mot de passe.

## Fiche des stores

**Nom** : CourtUp, terrains et streetball

**Description courte (80 caractères max)** : Trouve un terrain, monte une équipe et joue ce soir avec les joueurs du coin.

**Description complète**

> CourtUp réunit les joueurs de basket de rue.
>
> • La carte de plus de 15 000 terrains en France : photos, notes, éclairage, état, joueurs présents en direct.
> • Les matchs : crée ou rejoins un match près de chez toi, avec liste d'attente, rappels et discussion de groupe.
> • La cote : saisis le score, gagne des points et grimpe au classement de ta ville (Bronze → Diamant).
> • Les équipes : monte ton crew, défie les autres équipes.
> • Le fil, les stories et les shorts : textes, autocollants, filtres, dessins et musique.
> • Messages, appels audio et vidéo entre joueurs.
>
> Une communauté saine : filtre automatique, signalement, blocage, et une équipe qui traite chaque signalement sous 24 h.

**Catégorie** : Sports. **Mots-clés (App Store)** : basket, streetball, terrain, playground, 3x3, match, équipe, sport.

## Sécurité des données (Play) et confidentialité (App Store)

| Donnée | Collectée | Partagée | Usage |
|---|---|---|---|
| Email | Oui | Non | Compte |
| Nom, photo | Oui | Non | Fonctionnalités de l'app |
| Position approximative | Oui | Non | Fonctionnalités de l'app |
| Position précise | Oui, sur l'appareil, pour détecter le terrain | Non | Fonctionnalités de l'app |
| Photos, vidéos, audio | Oui | Non | Fonctionnalités de l'app |
| Messages | Oui | Non | Fonctionnalités de l'app |
| Contenus publiés | Oui | Non | Fonctionnalités de l'app |

- Les données sont chiffrées en transit.
- L'utilisateur peut demander leur suppression (dans l'app ou par la page web).
- Pas de publicité, pas de pistage.

## Classification

Questionnaire IARC / Apple. L'app contient :

- des contenus publiés par les utilisateurs, modérés ;
- des échanges entre utilisateurs (messages, appels) ;
- le partage de la position (approximative).

Pas de violence, pas de contenu sexuel, pas d'achats. Classement attendu : **12 ans et plus**. L'âge minimum indiqué dans les conditions est de 15 ans, ou moins avec l'accord d'un parent.

## Avant d'envoyer

- [ ] Mentions légales complétées : nom, adresse, directeur de la publication (`legal/mentions.html`).
- [ ] Une vraie adresse de contact qui fonctionne, à la place de `support@courtup.gg` (`js/config.js` et pages légales).
- [ ] Google et Apple activés dans Firebase, `google-services.json` en secret GitHub.
- [ ] Tester l'APK sur un vrai téléphone : connexion, carte, position, photo, appel.
