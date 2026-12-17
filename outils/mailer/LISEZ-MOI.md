# Emails CourtUp (courtupsocial@gmail.com)

Ce petit service envoie les emails de compte CourtUp **depuis courtupsocial@gmail.com**, en français, avec le design CourtUp (bannière, bouton orange, logo) :

- **validation de l'adresse email** à l'inscription : un **code à 6 chiffres** au centre de l'email, à entrer dans l'app (le lien de secours marche aussi) ;
- **mot de passe oublié**.

Le lien de l'email ouvre la page CourtUp `action.html` (et non plus la page grise de Firebase).
C'est gratuit (Google Apps Script) : environ 100 emails par jour avec un compte Gmail. Tant que le service n'est pas installé, l'app envoie les emails classiques de Firebase, en français.

## Installation (10 minutes, une seule fois)

### 1. Donner à courtupsocial@gmail.com le droit de créer les liens
1. Ouvre https://console.cloud.google.com/iam-admin/iam?project=court-social avec **ruffwig@gmail.com**.
2. **Accorder l'accès** → nouveau compte principal : `courtupsocial@gmail.com`.
3. Ajoute les deux rôles **Administrateur Firebase Authentication** et **Consommateur Service Usage**, puis **Enregistrer**.

### 2. Créer le script
1. Connecte-toi à **courtupsocial@gmail.com**, puis ouvre https://script.google.com → **Nouveau projet**, nomme-le « CourtUp emails ».
2. Remplace le contenu de `Code.gs` par celui de ce dossier.
3. **Paramètres du projet** (roue dentée) → coche **Afficher le fichier manifeste "appsscript.json"**, puis colle le contenu de `appsscript.json` de ce dossier.
4. En haut, choisis la fonction **testEmail** → **Exécuter** → accepte les autorisations (« Google n'a pas validé cette application » → *Paramètres avancés* → *Accéder à CourtUp emails*). Un email d'exemple arrive sur courtupsocial@gmail.com.

### 3. Le mettre en ligne
1. **Déployer** → **Nouveau déploiement** → type **Application Web**.
2. *Exécuter en tant que* : **Moi** · *Qui a accès* : **Tout le monde**.
3. **Déployer**, puis copie l'**URL de l'application Web** (elle finit par `/exec`).
4. Colle-la dans `js/config.js` → `mailerUrl: "https://script.google.com/macros/s/…/exec"` (ou envoie-la à Claude, qui le fera).

## Relancer les comptes non validés
Dans l'éditeur Apps Script, choisis la fonction **relancerNonValides** → **Exécuter**. Chaque compte email non validé reçoit un nouveau code, valable 6 heures. Le journal affiche le nombre d'emails envoyés.

## Bon à savoir
- Le script ne contient **aucun secret** : la clé `AIza…` est la clé web publique déjà présente dans l'app.
- Validation : le service ne répond qu'au joueur connecté (son jeton Firebase est vérifié).
- Mot de passe oublié : la réponse est identique que le compte existe ou non ; 1 email toutes les 2 minutes par adresse, 40 par heure au total.
- Après une modification du script : **Déployer → Gérer les déploiements → modifier → Nouvelle version** (l'URL ne change pas).
- Si l'email arrive dans les spams : ouvre-le et clique **Non spam**. Les premiers jours, Gmail apprend que l'adresse est fiable.
- Pour que les liens des emails Firebase classiques ouvrent aussi la page CourtUp : console Firebase → Authentication → Modèles → crayon → **personnaliser l'URL d'action** → `https://ruffwig.github.io/courtuppp/action.html`.
