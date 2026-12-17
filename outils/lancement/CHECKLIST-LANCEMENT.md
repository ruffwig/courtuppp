# Checklist de lancement CourtUp (17/12/2026)

## ✅ Vérifié aujourd'hui
- Site en ligne (HTTP 200), version **13.10.0** servie, cache à jour.
- Workflows GitHub (site + Android) **réussis** sur le dernier push.
- Pages légales présentes : CGU, confidentialité, mentions, suppression de compte (contact courtupsocial@gmail.com).
- Manifest PWA + icônes 192/512/maskable, image de partage (OG) définie.
- QR général + QR par terrain + affiche A4, plan de lancement 30 jours, posts, fiche store (textes).

## 🔴 Bloquants (toi, ~30 min)
1. **Emails de compte** : `mailerUrl` est vide dans `js/config.js` → les emails de validation partent par Firebase (spam/limites). Au choix : installer `outils/mailer` (10 min) **ou** activer Google/Apple dans Firebase > Authentication et mettre `authProviders: ['google']`.
2. **Firebase console** : vérifier que `ruffwig.github.io` est dans *Authentication > Paramètres > Domaines autorisés* et que les règles Firestore/Storage sont déployées (workflow `firebase.yml`).
3. **Boutons de test** : créer un compte neuf sur téléphone (inscription → email → connexion → ajout d'un terrain → création d'un match).

## 🟠 Avant la communication publique
4. 5 terrains réels ajoutés avec photo et nom exact (carte non vide).
5. 2 matchs réels créés (un par terrain) pour montrer que ça vit.
6. Imprimer 10 affiches (`outils/affiches/`) ; accord du gestionnaire avant de coller.
7. Compte Instagram/TikTok créé + teaser `outils/animations/courtup-teaser/` posté.

## 🟡 Stores (après 1 à 2 semaines de retours)
8. Google Play : compte développeur (25 $, une fois), fiche `native/FICHE-STORE.md`, captures, politique de confidentialité = `legal/confidentialite.html`.
9. Apple : compte développeur (99 $/an) + Mac pour compiler (ou service cloud). Voir `native/PUBLICATION.md`.

## 🟢 Après le lancement
10. Suivre chaque semaine : inscrits, retour à J+7, matchs créés. Corriger selon les retours (cf. PLAN-30-JOURS.md).
