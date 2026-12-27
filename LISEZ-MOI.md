# CourtUp v13.11.6

**Page publique « Trouver un terrain de basket près de chez toi »** (`terrains-de-basket.html`, référencement Google)
- Jusqu'ici, Google ne voyait de CourtUp que l'écran de connexion : aucune page à texte sur la recherche « terrain de basket près de moi ».
- Nouvelle page lisible sans compte : ce que fait l'appli (carte, joueurs présents, matchs, état du terrain, cote, groupes), 3 étapes pour commencer, 5 questions fréquentes, boutons vers l'appli.
- Données structurées (WebApplication gratuite + FAQ) pour les résultats enrichis ; page ajoutée au `sitemap.xml` et liée depuis l'écran de connexion.
- Aucun chiffre ni avis inventé ; seules des fonctions réellement présentes sont décrites. Première étape avant des pages par ville.

# CourtUp v13.11.1

**Bouton « Continuer avec Google » réactivé** (connexion et inscription). Google est bien activé dans Firebase et `ruffwig.github.io` est un domaine autorisé (vérifié). Apple reste masqué : pas encore configuré dans Firebase (il faut un compte Apple Developer).

# CourtUp v13.11

**Groupes (normal ou entraîneur)**
- Nouvel onglet « Groupes » (Communauté + tuile d'accueil) : crée un groupe « normal » (tout le monde publie) ou « entraîneur » (le coach publie, les joueurs répondent et discutent).
- Dans un groupe : messages, sondages (2 à 6 choix, plusieurs réponses possibles), vidéos, convocations avec Présent / Peut-être / Absent, annonces épinglées.
- Outils coach : qui vient / qui n'a pas répondu, tirage des équipes, clôturer un sondage, épingler, nommer d'autres coachs, retirer un membre.
- Invitation par lien / QR (`?g=…&c=…`), 60 membres max.
- Règles Firestore : `groups`, `groups/{id}/posts`, `groupInvites` (45 tests dans l'émulateur). **Les règles ne sont actives qu'après publication sur main.**

# CourtUp v13.10

**Les 5 améliorations de la liste**
1. Fin de l'accueil (onboarding) : bouton « Inviter un pote ».
2. Accueil sans position : bouton « Activer ma position » et « Ajouter un terrain » bien visibles.
3. Fiche terrain : bouton QR code (carte à télécharger, imprimer ou partager), générée dans l'app sans service externe.
4. Réglages : « Mon QR code » ; scanner ouvre ton profil (`?u=`).
5. Rappel de match la veille (en plus du rappel 1 h avant).

# CourtUp v13.9.1

**QR codes par terrain**
- Le bouton « Partager » d'un terrain donne maintenant un lien vers CourtUp (`?t=ID`) : le scanner ouvre directement la fiche du terrain, même après connexion.
- `outils/affiches/generer.py` accepte un nom de terrain et un nom de fichier pour fabriquer une affiche dédiée.
- `outils/lancement/PLAN-QR-ET-ACTIONS.md` : plan QR codes + plan d'action sur 6 semaines.

# CourtUp v13.9

**Revue du design (accessibilité et lisibilité)**
- Textes secondaires (dates, placeholders, sous-titres) : contraste porté de 3,9:1 à 5,2:1 en thème sombre et de 2,8:1 à 5:1 en thème clair (norme WCAG AA : 4,5:1).
- Boutons orange : dégradé légèrement plus profond et texte en gras pour que le blanc reste lisible (2,9:1 -> 3,5 à 4,5:1 selon la zone).
- Thème clair : orange un peu plus profond (#C94F00) pour les liens et textes orange (3,5:1 -> 4,6:1).
- Zones tactiles de 44 px minimum pour boutons-icônes, petits boutons et pastilles, sans changer le dessin.
- Anneau de focus clavier plus visible.

# CourtUp v13.8.1

**Faire vivre la carte : invitation, affiche, plan de lancement**
- Accueil : quand personne n'est sur les terrains, le bouton **« Inviter un pote »** (partage du lien de l'app) s'affiche à côté de « Trouver un terrain ».
- `outils/affiches/` : affiche A4 « Ici, on joue » avec QR code vers l'app (PNG + PDF, lisible vérifié) et son générateur.
- `outils/lancement/` : plan de lancement sur 30 jours (3 à 5 terrains, chiffres à suivre dans la console Firebase) et textes de posts prêts à publier.

# CourtUp v13.8

**10 améliorations de confort dans l'app**
1. Touche Échap : ferme la fenêtre ouverte (ordinateur).
2. Message « Tu es hors ligne » puis « De retour en ligne ».
3. Installation sur iPhone : barre d'état translucide, nom « CourtUp », pas de numéros soulignés automatiquement.
4. Champs de recherche (terrains, discussions, joueurs) : vrais champs de recherche, sans majuscule ni correction automatique, bouton « Rechercher » au clavier.
5. Champs de connexion : clavier adapté à l'email, pas de majuscule automatique sur l'email et le pseudo.
6. Bouton œil pour afficher / masquer le mot de passe.
7. Zones tactiles agrandies (puces, onglets, liens) sans changer le dessin.
8. Titres et messages : retours à la ligne équilibrés.
9. Contraste renforcé automatiquement si l'appareil le demande.
10. « Réduire les animations » respecté partout dans l'app.

# CourtUp v13.7.1

**Son de l'intro**
- Le film d'intro a maintenant sa bande-son (conçue pour suivre exactement les rebonds du ballon) : relais des projecteurs, balayage du plan, chute du ballon, impacts (grave, cuir, bois, onde de choc, étincelles), lettres du logo, accord final.
- Le son se joue si le navigateur l'autorise (app installée, ou site déjà utilisé) ; sinon l'intro reste muette, comme avant (iPhone : il faut généralement un geste de l'utilisateur, donc muette). Pour le couper : `localStorage.setItem('cu_intro_sound','0')`.

# CourtUp v13.7

**Nouvelle intro de lancement : film 4K**
- Mise en scène réalisée image par image (60 i/s, flou de mouvement cinéma, 4K 2160×3840) : projecteur qui s'allume, cible dessinée comme un plan d'ingénieur (cotes en mètres), ballon 3D en cuir grainé qui rebondit sur un parquet verni (reflets, ombre de contact, onde de choc, étincelles, poussière), logo CourtUp en relief avec éclat de lumière.
- Fichiers : `assets/intro-4k.mp4` (6 Mo, écrans haute densité) et `assets/intro-1080.mp4` (2,5 Mo). Lue depuis le cache de l'appareil : aucune attente.
- Premier lancement : l'ancienne intro WebGL joue et le film se télécharge en arrière-plan (Wi-Fi/données non limitées) ; dès le lancement suivant, le film est joué. Ordinateur / paysage, « réduire les animations », économiseur de données ou erreur de lecture : retour automatique à l'intro WebGL.
- Relancement rapide (moins de 10 min) : seule la fin du film est jouée (2,3 s).
- Sources du film (non incluses) : moteur de rendu HTML/canvas, reproductible.

# CourtUp v13.6

**Fluidité — v13.6**
- Démarrage plus rapide : les fichiers JS/CSS versionnés (`?v=…`) sont servis depuis le cache de l'appareil sans interroger le réseau à chaque ouverture. **À chaque modification de ces fichiers, changer le numéro de version** (index.html, action.html, sw.js) pour que les téléphones rechargent.
- Défilement plus léger : flou des barres et fenêtres réduit (22 px au lieu de 30 px), plus de flou sur le voile derrière les fenêtres, images décodées hors du fil principal.
- Animations des puces et choix : seules les propriétés utiles sont animées (au lieu de « all »).

# CourtUp v13.5.1

**Connexion même sans email validé**
- L'écran « Valide ton email » a un nouveau bouton « Continuer sans valider (lecture seule) » : on entre dans l'app, on peut tout regarder, mais pas publier (les règles Firebase l'exigent toujours). Un message le rappelle.
- Les emails de validation restent à fiabiliser avec outils/mailer.

# CourtUp v13.5

**Finitions graphiques — v13.5**
- Écran de connexion : accroche sur deux lignes équilibrées (plus de mot seul sur la dernière ligne), champs avec contour orange au focus.
- Boutons orange : dégradé et reflet léger, survol sur ordinateur.
- Animations des boutons coupées pour les personnes qui ont réduit les animations dans leur système.
- Numéro de version des fichiers (cache de l'app) passé à 13.5.0.

# CourtUp — mise à jour référencement (après v13.4)

**Aucun changement de code de l'app.**
- Partage et référencement : balises Open Graph / Twitter et lien canonique dans `index.html`, `robots.txt` et `sitemap.xml` (accueil + pages légales).
- Nouveau `native/FICHE-STORE.md` : brouillon de fiche App Store / Google Play (titre, sous-titre, mots-clés, descriptions), limites de caractères vérifiées.
- Nouveau `.agents/product-marketing.md` : contexte marketing utilisé par les skills marketing.
- 62 skills Claude ajoutés dans `.claude/skills/` (marketing, design, vidéo).

# CourtUp v13.4

**Emails plus faciles à trouver — v13.4**
- L'écran « Valide ton email » indique l'expéditeur exact, où chercher (Spam, Promotions, mot-clé) et propose un bouton « Ouvrir ma boîte mail » (Gmail ouvre directement la recherche du mail ; Outlook, Yahoo, iCloud, Orange, Free, SFR, La Poste, Proton, GMX, Bbox).
- Fini les blocages Firebase : un seul envoi automatique, puis bouton « Renvoyer » avec compte à rebours de 2 minutes ; si Firebase bloque l'appareil, le bouton l'indique pendant une heure au lieu de réessayer.

# CourtUp v13.3

**Emails CourtUp — v13.3**
- Adresse de contact : courtupsocial@gmail.com (app, pages légales, guide de publication).
- Emails de compte en français (validation de l'adresse, mot de passe oublié).
- Nouveau service d'envoi `outils/mailer` : emails au design CourtUp (bannière, bouton, logo) envoyés par courtupsocial@gmail.com. À installer une fois (voir son LISEZ-MOI) ; sans lui, l'app garde les emails Firebase classiques.
- Nouvelle page `action.html` : validation de l'email et choix d'un nouveau mot de passe aux couleurs de CourtUp. L'app se met à jour toute seule quand l'email est validé dans un autre onglet.

# CourtUp v13.2

**Corrections v13.2 — l'app redevient accessible**
- **Validation de l'email réparée** : le domaine du site n'étant pas autorisé dans Firebase, l'envoi du lien échouait en silence et l'inscription le notait quand même comme « envoyé » ; les 5 comptes restaient bloqués. L'app renvoie maintenant le lien sans adresse de retour si besoin, n'enregistre l'envoi que s'il a réussi, et affiche l'erreur sinon.
- **Plus de blocage « activité inhabituelle »** : l'écran de validation interrogeait Firebase toutes les 5 s sans fin ; vérifications espacées (15 s → 5 min), puis au retour dans l'app.
- **Bot de modération des photos** réparé (bloqué par la politique de sécurité ajoutée en 13.1).
- Liste d'attente et sourdine des anciens matchs à nouveau possibles ; message d'accueil des chats de terrain affiché localement.
- Boutons Google / Apple masqués tant qu'ils ne sont pas activés dans Firebase (js/config.js → authProviders).

# CourtUp v13.1

**Sécurité v13.1** — test d'intrusion complet, détail dans SECURITE.md : faille d'injection de code par les identifiants corrigée, règles Firebase durcies (matchs, cote, notifications, bot, appels, photos, XP, compteurs), politique CSP, mots de passe solides, et tests d'attaque automatiques qui bloquent tout déploiement de règles vulnérables.

# CourtUp v13

**Nouveautés v13 — connexion et passage sur les stores**
- **Connexion obligatoire** : le mode visiteur est supprimé (les anciennes sessions invité sont fermées).
- **Validation de l'email** à l'inscription : écran « Valide ton email » (vérification automatique toutes les 5 s, renvoi du lien), et les règles Firebase refusent toute publication tant que l'email n'est pas validé.
- **Continuer avec Google / Apple** (à activer dans la console Firebase, voir native/PUBLICATION.md) ; nouveau compte créé automatiquement avec le nom et la photo du compte, puis conditions à accepter.
- **Suppression du compte complète** (exigée par Apple et Google) : publications, stories, notifications, inscriptions aux matchs, équipes, profil, email, puis le compte, après confirmation du mot de passe (ou de Google / Apple).
- **Pages légales** en ligne : conditions d'utilisation, confidentialité, mentions légales, suppression du compte (liens dans l'écran de connexion et les Réglages).
- **Applications natives** (dossier native/, Capacitor 9) : projets Android et iOS, icônes, écran de démarrage, autorisations, connexion Google/Apple native prête à brancher. Un APK de test est construit automatiquement à chaque mise à jour (release « android-test » du dépôt GitHub). Guide pas à pas : native/PUBLICATION.md.

# CourtUp v12.1

**Corrections v12.1**
- **Confidentialité** : les emails ne sont plus dans les profils publics (tout joueur connecté pouvait les lire). Ils sont dans un espace privé lisible seulement par le joueur et les admins ; les comptes existants sont migrés automatiquement à l'ouverture de l'admin. La position publiée est arrondie à ~1 km, et « sur le terrain » ne dépend plus de la position exacte mais du terrain où l'on se trouve.
- **Quota Firebase** : les terrains sont gardés 6 h sur l'appareil (au lieu d'être relus à chaque ouverture), la présence n'est plus écrite à chaque changement d'appli ni à chaque mètre parcouru (seulement si on bouge de 150 m, si on change de terrain, ou toutes les 8 min). Beaucoup moins de lectures et d'écritures, donc de marge sur l'offre gratuite.
- **Notifications groupées** (arrivée sur un terrain, alertes admins, annonces) : envoyées par lots de 10, sinon les règles de sécurité refusaient tout le lot.
- **Accueil** : l'app démarre directement sur ta dernière position connue (terrains et météo), au lieu de Montpellier ; squelette de chargement au lieu de « aucun terrain » pendant le chargement.
- **Conditions d'utilisation** : la fenêtre ne peut plus être fermée sans accepter (ou se déconnecter).

# CourtUp v12

**Nouveautés v12 — stories et shorts façon Instagram**
- **Studio d'édition** avant publication, pour les stories comme pour les shorts :
  - **Textes** : 5 polices (Classique, Fort, Néon, Machine, Élégant), 12 couleurs, 3 styles de fond, alignement ; toucher un texte pour le modifier.
  - **Autocollants** : emoji, lieu (avec les terrains proches), heure, date, hashtag, mention, ta cote.
  - **Gestes** : glisser pour déplacer, pincer pour agrandir et tourner, aimant au centre, glisser vers la poubelle pour supprimer.
  - **Musique** : titres du moment et recherche dans tout le catalogue Apple Music (extraits officiels de 30 s, avec choix du passage de 15 s et 3 styles d'autocollant ; toucher l'autocollant ouvre le titre sur Apple Music), sons CourtUp, ou son importé.
  - **Filtres** : 12 filtres (Paris, Lagos, Tokyo, Oslo, Lisbonne, New York, Miami, Berlin, Rio, Vintage, Glace), en glissant à gauche/droite sur l'image ou depuis la bande d'aperçus.
  - **Dessin** : stylo, marqueur, néon, gomme, épaisseur, annulation.
  - **Vidéo** : coupe avec vignettes (30 s pour une story, 3 min pour un short), son d'origine coupé ou non.
  - Shorts : étape « Suivant » avec aperçu et description.
- **Lecture** : filtres, textes, autocollants, dessin, coupe et musique sont rendus dans les stories et dans les shorts (la musique d'un short démarre dès qu'on active le son).
- **Clavier** : la barre d'écriture reste collée au-dessus du clavier et l'app ne bouge plus (discussions, fenêtres, réponses aux stories, éditeur). La barre du bas se masque pendant la saisie.
- **Shorts** : le type de vidéo est détecté même quand le téléphone ne le donne pas, la durée ne bloque plus l'envoi, et si l'envoi échoue l'app explique pourquoi.
- **Hébergement des vidéos** : depuis le 3 février 2026, Firebase Storage exige le forfait Blaze. Admin → « Hébergement des vidéos » teste Storage et permet de brancher Cloudinary (offre gratuite) en attendant.

# CourtUp v11.2

**Nouveautés v11.2 — intro refaite, plus fluide et plus travaillée**
- **Fluidité** : l'animation tourne maintenant dans un fil séparé (worker + OffscreenCanvas). Le chargement de l'app (Firebase, accueil, carte) ne peut plus la faire saccader. Le mouvement est calculé à partir du temps exact : pas d'à-coups, même si une image saute. Sur un appareil qui peine, la définition baisse toute seule plutôt que la fluidité.
- **Mise en scène** : les projecteurs de l'arène s'allument en deux « clacs », l'hypercube 4D se dessine arête par arête, le ballon tombe dans le faisceau (poussière qui flotte dans la lumière), s'étire en chute et s'écrase à l'impact avec étincelles, onde de choc et légère secousse de caméra, pendant un lent travelling circulaire.
- **Logo synchronisé** avec le premier impact : flash de lumière, lettres qui arrivent avec un effet ressort, slogan qui se resserre.
- **Sortie** : la caméra plonge dans le ballon, puis l'app apparaît en fondu enchaîné (léger zoom arrière, barres et contenu en cascade).
- **Qualité d'image** : contour du ballon lissé (anticrénelage), vraies coutures courbes, noirs plus profonds, cadrage adapté au téléphone et aux écrans larges.

# CourtUp v11.1

**Nouveautés v11.1 — intro 3D et animations**
- **Intro de lancement en WebGL** : un ballon de basket rendu en 3D en temps réel (cuir grainé, coutures, reflets, liseré lumineux) tombe et rebondit sur un parquet laqué qui le reflète, avec une onde de choc à chaque impact et les lignes du terrain qui s'allument, devant un **hypercube 4D (tesseract)** qui tourne dans quatre dimensions. Le logo arrive lettre par lettre. Version courte si l'app est rouverte dans les 10 minutes, toucher l'écran pour passer, le ballon dribble tant que l'app charge. Couleur d'accent du joueur respectée, qualité réduite automatiquement sur les téléphones lents, repli simple sans WebGL ou si « réduire les animations » est activé.
- **Entrée dans l'app** : la caméra plonge vers le ballon, puis la barre du haut descend, la barre du bas remonte avec un ressort et l'accueil apparaît en cascade.
- **Animations partout** : contenu en cascade à chaque changement d'onglet, fenêtres avec un léger ressort, icônes de la barre du bas qui rebondissent, chiffres qui défilent (abonnés, stats, équipes), cartes qui s'enfoncent au toucher et s'inclinent en 3D à la souris.
- **Confettis** (avec ballons) pour les moments forts : score validé, équipe créée, match publié, nouveau niveau.

**Nouveautés v11 — fonctionnalités poussées**
- **Score des matchs et cote** : une fois l'heure du match passée, l'organisateur (ou un admin) touche « Saisir le score », répartit les joueurs en Équipe A / Équipe B et entre le score. Chaque joueur gagne ou perd des points de **cote** (système Elo, départ à 1000, plus de points en jeu sur les 10 premiers matchs, écart de score pris en compte). Le score final s'affiche sur la carte et la fiche du match ; les joueurs sont prévenus et peuvent le **contester** (signalement aux admins).
- **Paliers de cote** : Bronze, Argent, Or, Platine, Diamant, affichés sur chaque profil.
- **Classement refait** : par **Cote** ou par **XP**, et pour **Tous**, **Mes abonnements** ou **Ma ville**.
- **Équipes** (Communauté → Équipes) : créer son équipe (nom, sigle de 2 à 4 lettres, couleur, ville, ouverte ou sur invitation), la rejoindre, la quitter, discussion d'équipe, cote moyenne, et **« Défier une équipe »** qui prépare un match « ARC vs XYZ ». Le sigle de l'équipe apparaît à côté du nom des joueurs.
- **Bloquer un joueur** (menu « … » de son profil) : ses publications, shorts, stories, messages, appels et notifications disparaissent, et il ne peut plus t'écrire ni t'appeler (vérifié aussi côté serveur). Réglages → « Joueurs bloqués » pour débloquer.
- **Conditions d'utilisation** : case à cocher obligatoire à l'inscription (tolérance zéro pour les contenus choquants et le harcèlement), fenêtre d'acceptation pour les comptes existants, consultables dans les Réglages. C'est exigé par Apple et Google pour les apps avec contenus publiés par les utilisateurs.

**Nouveautés v10 — navigation repensée, app stable et adaptative**
- **Barre du bas** : Accueil · **Communauté** · ＋ · **Activité** · Profil. L'onglet Terrains disparaît du bas.
- **Communauté** : tout ce qui relie les joueurs, avec des pastilles en haut : Shorts · Messages · Joueurs · Matchs (la pastille Messages et l'onglet affichent les messages non lus ; l'app rouvre la dernière pastille utilisée).
- **Activité** : les notifications, avec leur pastille de nombre (la cloche a quitté la barre du haut).
- **Terrains sur l'accueil** : section « Terrains autour de toi » en tête, avec mini-carte (joueurs sur place en vert), les terrains les plus proches à faire défiler, « Rechercher un terrain » et « Ajouter ». Toucher la mini-carte ouvre la carte complète (bouton retour pour revenir).
- **Plus de déplacements inutiles** : sur téléphone, un doigt sur une carte fait défiler la page (toucher la carte l'ouvre en plein écran pour la manipuler) ; plus de rebond de toute l'app, plus de zoom automatique d'iPhone sur les champs, plus de décalage horizontal, hauteurs réservées pour que l'accueil ne saute pas pendant le chargement.
- **Adaptatif** : téléphone (capsule en bas), tablette (contenu élargi, capsule centrée, grilles plus larges), ordinateur (barre latérale à gauche, contenu centré, accueil sur deux colonnes avec les terrains toujours visibles à droite, shorts en colonne centrée), téléphone à l'horizontale (barres plus basses).


**Nouveautés v9.1**
- **Premier lancement** : présentation en 4 étapes (ville avec suggestions ou « Me localiser », poste et niveau, terrains favoris autour de soi, notifications et installation). Réglages → « Refaire la présentation ».
- **État des terrains** : dans la fiche d'un terrain, « Signaler un problème » (panier cassé, filet manquant, éclairage en panne, sol abîmé, fermé, sale). Les autres joueurs voient l'alerte, peuvent la confirmer (« Toujours vrai ») ou la clore (« Réparé »). Les admins reçoivent un signalement.
- **Filtres combinables** sur la carte : type, sol, éclairé, joueurs présents, bien notés, favoris ; nombre de terrains affiché en direct, filtres mémorisés.
- **Matchs** : liste d'attente quand c'est complet, avec passage automatique du premier en attente dès qu'une place se libère (il est prévenu) ; rappel 1 h avant le match et bandeau « Dans 40 min » sur l'accueil.
- **Installer l'app** : carte sur l'accueil (Android/ordinateur : installation directe ; iPhone : les 3 gestes à faire dans Safari) et ligne dans les Réglages.
- **Vibrations** légères au toucher (Android, désactivables).
- **Démarrage plus léger** : les modules admin, IA, musique et modération ne sont téléchargés que lorsqu'on en a besoin (≈ 125 Ko en moins pour un joueur).
- **Admin → Terrains → « Nettoyer la base »** : repère les terrains de test (« fvdsvf »…) et les doublons à moins de 25 m, suppression en un clic.
- ⚠️ **Republier `firestore.rules`** dans la console Firebase (état des terrains et liste d'attente).

**Nouveautés v9 — nouvelle interface « verre »**
- Style minimaliste inspiré d'Apple : police système (SF sur iPhone/Mac), graisses plus légères, fond noir ou gris clair avec de douces lueurs de couleur.
- Barre du haut et barre d'onglets en verre dépoli ; la barre d'onglets flotte en capsule, le contenu défile dessous.
- Cartes, feuilles, dialogues, notifications et discussion en verre ; contrôles segmentés et champs façon iOS ; boutons en capsule.
- Icônes sobres (glyphe de la couleur d'accent, sans pavé coloré) ; la couleur d'accent n'apparaît que sur les actions principales.
- Sur les shorts, barres transparentes au-dessus de la vidéo.
- Respecte le réglage « Réduire la transparence » du téléphone.
- Tout est dans `css/glass.css` (chargé après `style.css`).


**Nouveautés v8.2.3 — renommage ville par ville, données officielles**
- Le serveur public OpenStreetMap (Overpass) était saturé : le renommeur utilise maintenant les données officielles françaises, rapides et sans clé : recensement des équipements sportifs du ministère des Sports (vrais noms des terrains et city-stades, sol, éclairage, adresse), Base Adresse Nationale, lieux IGN (parc, école, quartier), découpage des communes.
- Ville par ville : « Une ville » (recherche avec suggestions), « Un département » ou « Toute la France » (départements un par un, villes une par une, les plus grandes d'abord). Ville en cours, ville n/N et vitesse affichées. Pause / reprise.
- Aperçu ville par ville : tu valides la liste d'une ville d'un coup.
- Les noms « Terrain de basket OSM 123456 » sont bien reconnus comme génériques (avant, ils étaient ignorés : c'est pour ça que « rien ne se passait »).
- Lieux IGN filtrés : plus de « Petit terrain multi-sports » ou « Terrain de football » comme nom ; écoles et parcs nommés en priorité, sinon le quartier.

**Nouveautés v8.2.2 — renommage des terrains optimisé**
- Beaucoup plus rapide : une seule requête OpenStreetMap (Overpass) par zone d'environ 5 km au lieu d'une requête par terrain, 3 zones en parallèle. Toute la base en environ 30 à 60 min au lieu de ~4 h. Vitesse et temps restant affichés.
- Recherche plus juste : on prend le lieu qui **contient** le terrain (le plus précis d'abord : terrain nommé, école, gymnase/complexe, parc, cité), la rue la plus proche par la géométrie réelle, le quartier, et la **commune exacte** (limites administratives).
- Noms plus propres : article seulement devant un nom commun (« du parc Montcalm », « de l'école Jules Ferry »), sinon « Terrain de basket – Antigone » ; plusieurs terrains dans le même parc → « … – terrain 2 ».
- Nouveau choix « Génériques + refaire les renommages automatiques » pour corriger les terrains déjà renommés par l'ancienne version.
- Si OpenStreetMap est saturé, repli automatique sur l'ancienne méthode (1 terrain/s).

**Nouveautés v8.2.1**
- **Renommage gratuit des terrains, sans IA ni clé API** : Administration → Terrains → « Renommer les terrains » → moteur « Gratuit, sans IA ». Le nom vient d'OpenStreetMap (parc, école, gymnase, quartier ou rue : « Terrain de basket du parc Montcalm », « City stade de l'école Jules Ferry »…), avec adresse, ville, type, sol et description. Pas de doublon dans une même ville. Environ 1 terrain par seconde (limite d'OpenStreetMap) : ~4 h pour toute la base, page ouverte, pause et reprise possibles. Le moteur « IA Claude » reste disponible avec une clé API.

**Nouveautés v8.2**
- **Bannière de profil** : bouton « Bannière » en haut de la couverture. Ta photo (avec réglage de la position) ou 8 bannières CourtUp (Asphalte, Coucher de soleil, Nuit urbaine, Playground, Parquet, Néon, Béton, Ma couleur).
- **Shorts** : jusqu'à 3 minutes et 250 Mo (avant 60 s / 80 Mo), barre de progression qu'on peut faire glisser, chargement par paquets de 30 (on peut en faire défiler autant qu'on veut), la vidéo suivante se précharge.
- **Notifications des joueurs suivis** : tes abonnés sont prévenus quand tu publies une photo, une vidéo, un post texte, un short, une story, un sondage ou un match (une alerte par type toutes les 10 min au plus). Réglable : Réglages → « Publications des joueurs suivis ».
- **Musique dans les stories** : 7 instrumentales CourtUp originales (Boom Bap, Trap, Lo-fi, Drill, Afro, Funk, Hype), générées dans l'app (aucun droit d'auteur), ou un son importé (extrait de 15 s au choix). Nouvel écran de création avec aperçu, fond coloré pour les stories texte.
- **Photos et vidéos dans les discussions privées et de match**, vérifiées par le **bot de modération** avant l'envoi (analyse sur le téléphone, rien n'est envoyé à un service extérieur) : contenu explicite bloqué et signalé aux admins ; contenu limite flouté chez le destinataire (« Touche pour afficher ») ; 3 contenus bloqués en 24 h → envoi de médias suspendu 24 h. Chaque média reçu a un bouton « Signaler » ; l'admin voit le média (flouté) et peut supprimer le message.
- ⚠️ **À republier dans Firebase** : `storage.rules` (nouveaux dossiers `chat` et `music`, tailles) **et** `firestore.rules` (suppression des messages signalés par un admin).

**Nouveautés v8.1**
- **Matchs** : l'organisateur et les inscrits sont notifiés quand un joueur quitte (ou rejoint) le match, avec le nombre de places restantes ; un message automatique l'annonce aussi dans la discussion du match.
- **Discussion de match** : chaque message notifie les autres inscrits (regroupé : une notification par personne toutes les 3 minutes au plus). Toucher la notification ouvre la discussion. Cloche dans la fiche du match ou menu ⋯ du chat pour couper/réactiver ces notifications.
- **Appels** : raccrocher coupe l'appel instantanément chez les deux (canal direct + base en secours, et fin automatique si l'autre ferme l'app ou perd le réseau). Reconnexion automatique quand le réseau change, qualité vidéo adaptée à la connexion (indicateur à 3 barres), caméra en pause quand l'app passe en arrière-plan, écran maintenu allumé, décroché plus rapide.
- ⚠️ **Règles Firestore modifiées** (option « couper les notifications du match ») : republie `firestore.rules` dans la console Firebase.

**Nouveautés v8**
- **Accueil** : météo du jour, 9 raccourcis (Matchs, Près de moi, En direct, Défis, Entraînement, Boutique *bientôt*, Classement, Joueurs, Tournois *bientôt*), terrains où l'on joue en ce moment, défis de la semaine avec XP, bannière boutique.
- **Entraînement** : 5 séances guidées (shoot, dribble, finitions, physique, défense) avec minuteur.
- **Boutique et tournois** : pages « bientôt disponible » avec liste d'attente (collection `waitlist`).
- **Fiche terrain** : « X joueurs sur le terrain en ce moment » (joueurs CourtUp localisés à moins de 120 m ou ayant fait « J'y suis »), avec leurs avatars, et le compteur sur l'épingle de la carte. Bouton « Je pars ».
- **Appels** : appel vocal ou vidéo depuis une discussion privée (icônes téléphone et caméra), passage en vidéo à tout moment, caméra avant/arrière, micro coupé, appel manqué notifié, trace de l'appel dans la discussion.
- **Assistant IA (admins)** : Administration → « Assistant IA ». Il connaît l'app et agit sur la base : chiffres clés, terrains en attente (valider avec correction, refuser avec motif), recherche et modification de terrains, doublons, signalements, joueurs (avertir, suspendre), publications, matchs, annonces. Les actions sensibles (suppression, refus, suspension, annonce) attendent ta confirmation.
- **Renommage IA des terrains** : Administration → Terrains → « Renommer les terrains avec l'IA ». Pour chaque terrain, l'IA récupère le lieu réel (parc, école, rue, quartier, ville via OpenStreetMap) et propose un vrai nom, l'adresse, le type, le sol et une description. Zone visible, autour de moi, une ville ou toute la base ; aperçu ou automatique ; pause et reprise. L'ancien nom est gardé dans `originalName`.

**Activer l'IA** : crée une clé API sur https://console.anthropic.com (paiement à l'usage), puis colle-la dans Administration → Assistant IA. Elle est enregistrée uniquement sur ton appareil, jamais dans le code ni dans Firebase. Pour le renommage en masse, garde le modèle Haiku (le moins cher).

⚠️ Republie `firestore.rules` (nouvelles collections `calls` et `waitlist`).


**v7 — performances** : la base contient ~15 000 terrains (import OpenStreetMap). L'app ne les télécharge plus tous : elle charge seulement ceux de la zone affichée sur la carte (≈ 500 au lieu de 15 000, soit environ 30 fois moins de lectures Firebase), dessine des points légers quand on est loin et des épingles quand on zoome, démarre immédiatement avec le profil gardé en local, n'utilise plus le cache disque Firestore (30 Mo qui bloquaient le démarrage) et ne met plus les tuiles de carte en cache (jusqu'à 200 Mo). Le fil se charge par 20 publications avec « Voir plus ».


**Nouveautés v6 (d'après ta maquette « interface premium »)** : palette Orange CourtUp #FF6A00 / Noir profond #0B0B0B / Gris surface #1A1A1A / Gris clair #F4F4F4, logo en italique, barre du bas Accueil · Terrains · + · Shorts · Profil, page Terrains (carte, fiche du terrain sélectionné, matchs à venir, terrains proches), nouvelle fiche terrain (galerie photos, adresse, note, affluence, météo, À propos, Itinéraire et Chat), profil avec photo de couverture et onglets Publications / Shorts / Enregistrés / Stats, bouton « enregistrer » sur les posts et les terrains.

Où trouver quoi : **Messages** = icône avion en haut à gauche de l'accueil ; **Notifications** = cloche ; **Matchs** = page Terrains (« Tout voir ») ou bouton + ; **Réglages** et **Administration** = en haut du Profil.

⚠️ Si tu avais déjà publié `firestore.rules` de la v5, publie à nouveau celui-ci (ajout des photos de terrain envoyées par les joueurs).


Version reconstruite : nouvelle interface animée, code découpé en modules et toutes les fonctions branchées sur ta base Firebase existante (`court-social`). Tes joueurs, terrains, matchs, posts et conversations sont conservés : les noms de collections et de champs n'ont pas changé.

## Mise en ligne sur GitHub Pages

1. Décompresse l'archive.
2. Envoie **tout le contenu** du dossier à la racine du dépôt : `index.html`, `manifest.json`, `sw.js`, les dossiers `css/`, `js/`, `icons/`. Supprime les anciens fichiers (`app.js`, `ui.js`, `chat.js`, `map.js`, `courts.js`, `helpers.js`, `profile.js`, `firebase.js`, `styles.css`), qui ne servent plus.
3. Settings → Pages → *Deploy from a branch*, branche `main`, dossier `/(root)`.
4. Dans la console Firebase → Authentication → Paramètres → **Domaines autorisés**, ajoute `ton-pseudo.github.io`.

## À faire une fois dans Firebase (important pour l'admin et les messages)

1. **Règles Firestore** : Firestore Database → Règles → colle le contenu de `firestore.rules` → Publier.
2. **Règles Storage** : Storage → Règles → colle `storage.rules` → Publier.
3. **Connexion visiteur** (facultatif) : Authentication → Méthodes de connexion → active « Anonyme ».

Les règles protègent les données : chacun ne modifie que son profil, ses posts et ses messages ; les messages privés ne sont lisibles que par les deux participants ; la modération est réservée aux admins.

## Administrateurs

Un compte est admin si son email est dans `js/config.js` (`adminEmails`), **ou** s'il a un document dans la collection `admins` (id = son uid). Depuis l'app, un admin peut en nommer d'autres (Administration → Vue d'ensemble → « Ajouter un admin », ou depuis la fiche d'un joueur). Si tu changes la liste d'emails dans `config.js`, change-la aussi dans `firestore.rules`.

Le panneau (bouclier en haut) contient : vue d'ensemble et statistiques, terrains à valider (valider / refuser avec motif / modifier / voir sur la carte), terrains en ligne (modifier photo et infos, supprimer, remettre les notes à zéro), joueurs (avertir, suspendre, lever la suspension, remettre l'XP à zéro, supprimer leurs publications, nommer admin), signalements, publications, matchs, journal de modération et annonce à tous les joueurs.

## Ce qui a changé

- **Interface** : nouveau design (thème sombre « asphalte », thème clair, 6 couleurs d'accent), animations, navigation à 5 onglets avec bouton ballon « Créer », fiches qui glissent du bas, bouton retour du téléphone pris en charge.
- **Messages** : discussions privées en temps réel, « en train d'écrire », vu, compteurs de non-lus corrigés, chat public par terrain, discussion de groupe par match, assistant intégré (répond sans clé d'API).
- **Fil** : posts avec jusqu'à 4 photos/vidéos, vrais commentaires, sondages, stories 24 h, shorts, mentions @ et #hashtags, signalement.
- **Carte** : fiche terrain complète (météo, note, joueurs sur place, itinéraire, check-in, chat), assistant en 3 étapes pour proposer un terrain, filtres, recherche.
- **Matchs** : création liée à un terrain, inscription avec contrôle des places, désinscription, partage.
- **Profil** : stats, niveaux, badges, abonnés/abonnements, édition, photo compressée automatiquement.
- **Optimisation** : 777 Ko et 16 000 lignes empilées en « patchs » remplacés par environ 280 Ko de code modulaire et lisible ; écouteurs Firebase qui ne s'accumulent plus ; mise en cache hors ligne (PWA installable).
- **Sécurité** : suppression du mot de passe admin en clair dans le code et de la commande `makeAdmin()` qui permettait à n'importe qui de devenir admin ; tout texte affiché est échappé.

## Supprimé volontairement

Les faux scores NBA, les faux tournois et le faux historique (données inventées codées en dur), ainsi que le système de live (déjà désactivé). L'onglet Actus affiche de vraies actus basket (BasketUSA, BeBasket, Basket Europe) et le vrai classement des joueurs.
