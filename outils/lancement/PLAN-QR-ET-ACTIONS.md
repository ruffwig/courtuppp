# Plan QR codes + plan d'action CourtUp

## 1. Le principe
Un QR code = un lien. Deux types :
- **QR général** (`https://ruffwig.github.io/courtuppp/`) : flyers, cartes, bio Instagram.
- **QR terrain** (`https://ruffwig.github.io/courtuppp/?t=ID_DU_TERRAIN`) : collé sur le terrain, il ouvre **directement la fiche de ce terrain** (nouveau en v13.9.1). Si la personne n'est pas connectée, elle se connecte puis la fiche s'ouvre.

L'ID d'un terrain : ouvrir la fiche du terrain dans l'app > bouton **Partager** : le lien copié contient `?t=ID`.

## 2. Fabriquer les affiches
```
cd outils/affiches
pip install "qrcode[pil]" pillow
python3 generer.py "https://ruffwig.github.io/courtuppp/?t=ID" "Nom du terrain" affiche-nom-du-terrain
```
Donne un PNG + un PDF A4 300 dpi. Sans argument : affiche générale « Ici, on joue ».
Impression : papier autocollant mat ou plastifié (résiste à la pluie), 1 affiche A4 par panneau/poteau, 1 de plus côté entrée du terrain.

## 3. Où placer les QR (par ordre d'efficacité)
1. **Sur les terrains** (poteau, grillage, panneau) : la personne est déjà là, motivée, avec son téléphone.
2. **Clubs, salles, MJC, services des sports** : panneau d'affichage + accord de la structure.
3. **Bio Instagram / TikTok / Story** : le lien général.
4. **Flyers/cartes** : à donner aux joueurs après un match (« scanne, on se retrouve ici samedi »).
5. **Capture écran de l'affiche** envoyée dans les groupes WhatsApp de joueurs.

Règles : demander l'accord (mairie / gestionnaire) avant d'afficher ; ne jamais coller sur du mobilier classé ; retirer les affiches abîmées.

## 4. Mesurer
Sans outil de suivi, mettre un repère par emplacement : `?t=ID` identifie déjà le terrain. Pour comparer les canaux, noter chaque semaine les inscriptions (console Firebase > Authentication) et demander « tu nous as connus où ? » aux premiers joueurs. À ajouter plus tard : un paramètre `&src=flyer` si on veut un suivi automatique (nécessite un outil d'analyse, pas encore installé).

## 5. Plan d'action (6 semaines)
| Semaine | Action | Résultat attendu |
|---|---|---|
| 0 (avant) | **Régler l'email** (installer `outils/mailer` ou activer Google/Apple dans Firebase) ; publier la version sur `main` | Les gens peuvent s'inscrire sans friction |
| 0 | Ajouter 5 terrains autour de toi avec photo et nom exact | Carte non vide |
| 1 | Imprimer 10 affiches terrain ; en coller 5 sur 5 terrains ; passer 1 h par terrain | 15 inscrits |
| 2 | Lancer 2 matchs toi-même (un par terrain), inviter 10 joueurs rencontrés | 2 matchs réels, 1er retour d'expérience |
| 3 | Contacter 3 clubs / MJC / services des sports : affiche + présentation de 5 min | 3 relais locaux |
| 4 | Poster 3 courts clips (terrain, match, scan du QR) selon `POSTS.md` | Notoriété locale |
| 5 | Mesurer : inscrits, matchs créés, retour (7 jours) ; corriger l'app selon les retours | Liste de 5 corrections |
| 6 | Dupliquer sur un 2e quartier / une 2e ville avec la méthode qui a le mieux marché | Plan reproductible |

Indicateurs à suivre : inscrits/semaine, % qui reviennent à J+7, matchs créés, terrains scannés.

## 6. Autres améliorations proposées (à valider)
- **Onboarding** : après le choix de la ville, proposer directement « Inviter un pote ».
- **Accueil vide** : carte placeholder grise → afficher un visuel + « Active ta position ».
- **Fiche terrain** : bouton « Générer l'affiche QR » pour les admins (aujourd'hui via le script).
- **Pitch** : écran de partage de profil avec son propre QR (« ajoute-moi »).
- **Notifications** : rappel de match la veille et 1 h avant.
