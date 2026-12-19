// CourtUp — tests d'intrusion des règles de sécurité (émulateur Firebase)
// Lancement : firebase emulators:exec --only firestore,storage "node --test tests/"
// Chaque test « ATTAQUE » doit être refusé ; chaque test « OK » vérifie qu'un usage normal marche toujours.
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs, query, where, serverTimestamp, Timestamp, arrayUnion, increment, deleteField } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';

let env;
const PID = 'demo-courtup';
const user = (uid, extra = {}) => env.authenticatedContext(uid, { email: uid + '@exemple.fr', email_verified: true, firebase: { sign_in_provider: 'password' }, ...extra });
const db = (uid, extra) => user(uid, extra).firestore();
const later = h => Timestamp.fromMillis(Date.now() + h * 3600e3);
const URL_OK = 'https://firebasestorage.googleapis.com/v0/b/court-social/o/courts%2Feve_1.jpg?alt=media';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PID,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') }
  });
  await env.withSecurityRulesDisabled(async c => {
    const d = c.firestore();
    const P = (id, x = {}) => setDoc(doc(d, 'players', id), { id, name: id, xp: 100, followers: [], blocked: [], ...x });
    await P('alice'); await P('bob', { blocked: ['eve'] }); await P('eve'); await P('carl'); await P('banni', { banned: true });
    await setDoc(doc(d, 'admins', 'adm'), { name: 'adm' });
    await setDoc(doc(d, 'private', 'alice'), { email: 'alice@exemple.fr' });
    await setDoc(doc(d, 'userStats', 'eve'), { xp: 100 });
    await setDoc(doc(d, 'matches', 'm1'), { creatorId: 'alice', title: 'Run', playerIds: ['alice', 'bob'], playerNames: ['alice', 'bob'], waitIds: ['carl'], waitNames: ['carl'], max: 10, when: later(-2) });
    await setDoc(doc(d, 'matches', 'm2'), { creatorId: 'alice', title: 'Vieux match', playerIds: ['alice', 'bob', 'carl'], playerNames: ['alice', 'bob'], waitIds: [], waitNames: [], max: 10 });
    await setDoc(doc(d, 'feed', 'p1'), { authorId: 'alice', text: 'salut', likes: {}, commentCount: 0, votes: {}, totalVotes: 0 });
    await setDoc(doc(d, 'terrains', 't1'), { name: 'Terrain', lat: 43.6, lng: 3.8, photos: [URL_OK], ratings: {}, imageUrl: URL_OK });
    await setDoc(doc(d, 'teams', 'T1'), { name: 'Les As', tag: 'AS', color: '#FF6A00', open: false, ownerId: 'alice', memberIds: ['alice', 'bob'], memberNames: ['alice', 'bob'] });
    await setDoc(doc(d, 'conversations', 'alice_bob'), { members: ['alice', 'bob'] });
    await setDoc(doc(d, 'conversations', 'alice_bob', 'messages', 'x1'), { from: 'alice', to: 'bob', text: 'secret' });
    await setDoc(doc(d, 'calls', 'c1'), { from: 'alice', to: 'bob', status: 'ringing' });
    await setDoc(doc(d, 'notifications', 'n1'), { toId: 'alice', fromId: 'bob', type: 'like', read: false });
    await setDoc(doc(d, 'reports', 'r1'), { reporterId: 'alice', reason: 'test' });
  });
});
after(async () => { await env.cleanup(); });

/* ── Comptes, admins, données privées ── */
test('ATTAQUE : lire l\'email privé d\'un autre joueur', () => assertFails(getDoc(doc(db('eve'), 'private', 'alice'))));
test('OK : lire son propre email privé (alice)', () => assertSucceeds(getDoc(doc(db('alice'), 'private', 'alice'))));
test('ATTAQUE : se nommer administrateur', () => assertFails(setDoc(doc(db('eve'), 'admins', 'eve'), { name: 'eve' })));
test('ATTAQUE : se débannir soi-même', () => assertFails(updateDoc(doc(db('banni'), 'players', 'banni'), { banned: false })));
test('ATTAQUE : modifier le profil d\'un autre joueur', () => assertFails(updateDoc(doc(db('eve'), 'players', 'alice'), { bio: 'piraté' })));
test('ATTAQUE : créer le profil d\'un autre joueur', () => assertFails(setDoc(doc(db('eve'), 'players', 'zed'), { name: 'zed', xp: 0 })));
test('ATTAQUE : s\'ajouter de faux abonnés', () => assertFails(updateDoc(doc(db('eve'), 'players', 'eve'), { followers: ['alice', 'bob', 'carl'] })));
test('OK : suivre un joueur', () => assertSucceeds(updateDoc(doc(db('eve'), 'players', 'carl'), { followers: arrayUnion('eve') })));
test('ATTAQUE : faire suivre quelqu\'un d\'autre à sa place', () => assertFails(updateDoc(doc(db('eve'), 'players', 'carl'), { followers: ['eve', 'alice'] })));
test('ATTAQUE : se donner 1 000 000 d\'XP', () => assertFails(updateDoc(doc(db('eve'), 'players', 'eve'), { xp: 1000000 })));
test('ATTAQUE : XP truqué dans les statistiques', () => assertFails(updateDoc(doc(db('eve'), 'userStats', 'eve'), { xp: 999999 })));
test('OK : gagner de l\'XP normalement', () => assertSucceeds(updateDoc(doc(db('eve'), 'players', 'eve'), { xp: increment(15) })));
test('ATTAQUE : se faire passer pour l\'équipe CourtUp (pseudo)', () => assertFails(updateDoc(doc(db('eve'), 'players', 'eve'), { name: 'Équipe CourtUp' })));
test('OK : inscription avec email pas encore validé (création du profil)', () => assertSucceeds(setDoc(doc(db('nouveau', { email_verified: false }), 'players', 'nouveau'), { id: 'nouveau', name: 'Nouveau', xp: 0, followers: [] })));

/* ── Publications ── */
test('ATTAQUE : publier sans avoir validé son email', () => assertFails(addDoc(collection(db('nv', { email_verified: false }), 'feed'), { authorId: 'nv', text: 'spam', likes: {} })));
test('ATTAQUE : publier en visiteur anonyme', () => assertFails(addDoc(collection(env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore(), 'feed'), { authorId: 'anon', text: 'spam' })));
test('ATTAQUE : publier en étant banni', () => assertFails(addDoc(collection(db('banni'), 'feed'), { authorId: 'banni', text: 'je reviens', likes: {} })));
test('ATTAQUE : publier au nom d\'un autre', () => assertFails(addDoc(collection(db('eve'), 'feed'), { authorId: 'alice', text: 'faux', likes: {} })));
test('ATTAQUE : injection de code par l\'identifiant d\'un document', () => assertFails(setDoc(doc(db('eve'), 'feed', 'x"><img src=x onerror=alert(1)>'), { authorId: 'eve', text: 'x', likes: {} })));
test('OK : publier normalement', () => assertSucceeds(addDoc(collection(db('alice'), 'feed'), { authorId: 'alice', text: 'Run ce soir', likes: {}, commentCount: 0 })));
test('ATTAQUE : supprimer la publication d\'un autre', () => assertFails(deleteDoc(doc(db('eve'), 'feed', 'p1'))));
test('ATTAQUE : modifier le texte d\'un autre', () => assertFails(updateDoc(doc(db('eve'), 'feed', 'p1'), { text: 'piraté' })));
test('ATTAQUE : liker au nom d\'un autre', () => assertFails(updateDoc(doc(db('eve'), 'feed', 'p1'), { 'likes.bob': true })));
test('OK : liker', () => assertSucceeds(updateDoc(doc(db('eve'), 'feed', 'p1'), { 'likes.eve': true })));
test('ATTAQUE : gonfler le compteur de commentaires', () => assertFails(updateDoc(doc(db('eve'), 'feed', 'p1'), { commentCount: 9999 })));
test('ATTAQUE : truquer un sondage', () => assertFails(updateDoc(doc(db('eve'), 'feed', 'p1'), { 'votes.eve': 0, totalVotes: 500 })));
test('ATTAQUE : story « 24 h » qui ne disparaît jamais', () => assertFails(addDoc(collection(db('eve'), 'stories'), { authorId: 'eve', type: 'text', expiresAt: later(24 * 30) })));
test('OK : story de 24 h', () => assertSucceeds(addDoc(collection(db('eve'), 'stories'), { authorId: 'eve', type: 'text', expiresAt: later(24) })));

/* ── Matchs, scores, équipes ── */
test('ATTAQUE : virer tous les joueurs d\'un match', () => assertFails(updateDoc(doc(db('eve'), 'matches', 'm1'), { playerIds: ['eve'], playerNames: ['eve'] })));
test('ATTAQUE : inscrire quelqu\'un d\'autre à un match', () => assertFails(updateDoc(doc(db('eve'), 'matches', 'm1'), { playerIds: ['alice', 'bob', 'eve', 'carl'], playerNames: ['alice', 'bob', 'eve', 'carl'] })));
test('OK : rejoindre un match', () => assertSucceeds(updateDoc(doc(db('carl'), 'matches', 'm1'), { playerIds: ['alice', 'bob', 'carl'], playerNames: ['alice', 'bob', 'carl'], waitIds: [], waitNames: [] })));
test('OK : liste d\'attente sur un ancien match aux listes désynchronisées', () => assertSucceeds(updateDoc(doc(db('eve'), 'matches', 'm2'), { waitIds: arrayUnion('eve'), waitNames: arrayUnion('eve') })));
test('OK : couper les notifications d\'un match', () => assertSucceeds(updateDoc(doc(db('eve'), 'matches', 'm2'), { mutedBy: arrayUnion('eve') })));
test('ATTAQUE : message « CourtUp » dans le chat d\'un terrain', () => assertFails(addDoc(collection(db('eve'), 'courtChats', 'court_t1', 'messages'), { from: 'courtup_bot_v1', isBot: true, fromName: 'CourtUp Bot', text: 'Bienvenue' })));
test('ATTAQUE : modifier le titre d\'un match des autres', () => assertFails(updateDoc(doc(db('eve'), 'matches', 'm1'), { title: 'Annulé' })));
test('ATTAQUE : saisir le score d\'un match qu\'on n\'organise pas', () => assertFails(setDoc(doc(db('eve'), 'matchResults', 'm1'), { matchId: 'm1', by: 'eve', scoreA: 21, scoreB: 0, players: ['eve'], teamA: ['eve'], teamB: ['bob'] })));
test('ATTAQUE : score avec un joueur absent du match (gonfler sa cote)', () => assertFails(setDoc(doc(db('alice'), 'matchResults', 'm1'), { matchId: 'm1', by: 'alice', scoreA: 21, scoreB: 0, players: ['alice', 'eve'], teamA: ['alice'], teamB: ['eve'] })));
test('ATTAQUE : score absurde', () => assertFails(setDoc(doc(db('alice'), 'matchResults', 'm1'), { matchId: 'm1', by: 'alice', scoreA: 99999, scoreB: 0, players: ['alice', 'bob'], teamA: ['alice'], teamB: ['bob'] })));
test('OK : l\'organisateur saisit le score', () => assertSucceeds(setDoc(doc(db('alice'), 'matchResults', 'm1'), { matchId: 'm1', by: 'alice', scoreA: 21, scoreB: 17, players: ['alice', 'bob'], teamA: ['alice'], teamB: ['bob'] })));
test('ATTAQUE : entrer dans une équipe fermée', () => assertFails(updateDoc(doc(db('eve'), 'teams', 'T1'), { memberIds: ['alice', 'bob', 'eve'], memberNames: ['alice', 'bob', 'eve'] })));
test('ATTAQUE : exclure un membre d\'une équipe des autres', () => assertFails(updateDoc(doc(db('eve'), 'teams', 'T1'), { memberIds: ['alice'], memberNames: ['alice'] })));
test('ATTAQUE : injection dans la couleur d\'équipe', () => assertFails(addDoc(collection(db('eve'), 'teams'), { name: 'X', tag: 'X', color: 'red;"><script>', ownerId: 'eve', memberIds: ['eve'], open: true })));
test('OK : le membre quitte son équipe', () => assertSucceeds(updateDoc(doc(db('bob'), 'teams', 'T1'), { memberIds: ['alice'], memberNames: ['alice'] })));

/* ── Messages, appels, chats ── */
test('ATTAQUE : lire la discussion privée de deux autres joueurs', () => assertFails(getDocs(collection(db('eve'), 'conversations', 'alice_bob', 'messages'))));
test('ATTAQUE : écrire dans la discussion de deux autres', () => assertFails(addDoc(collection(db('eve'), 'conversations', 'alice_bob', 'messages'), { from: 'eve', to: 'bob', text: 'coucou' })));
test('ATTAQUE : écrire à quelqu\'un qui m\'a bloqué (sans destinataire)', () => assertFails(addDoc(collection(db('eve'), 'conversations', 'bob_eve', 'messages'), { from: 'eve', text: 'tu me bloques ?' })));
test('ATTAQUE : écrire à quelqu\'un qui m\'a bloqué', () => assertFails(addDoc(collection(db('eve'), 'conversations', 'bob_eve', 'messages'), { from: 'eve', to: 'bob', text: 'tu me bloques ?' })));
test('OK : message privé normal', () => assertSucceeds(addDoc(collection(db('alice'), 'conversations', 'alice_bob', 'messages'), { from: 'alice', to: 'bob', text: 'ça joue ?' })));
test('ATTAQUE : se faire passer pour le bot CourtUp dans un match', () => assertFails(addDoc(collection(db('eve'), 'courtChats', 'match_m1', 'messages'), { from: 'courtup_bot_v1', isBot: true, fromName: 'CourtUp', text: 'Match annulé, payez ici' })));
test('OK : message automatique envoyé par un joueur du match', () => assertSucceeds(addDoc(collection(db('bob'), 'courtChats', 'match_m1', 'messages'), { from: 'courtup_bot_v1', isBot: true, fromName: 'CourtUp', text: '🏀 bob a rejoint le match' })));
test('ATTAQUE : pseudo « CourtUp » dans un chat', () => assertFails(addDoc(collection(db('eve'), 'courtChats', 'court_t1', 'messages'), { from: 'eve', fromName: 'CourtUp Support', text: 'envoie ton mot de passe' })));
test('ATTAQUE : espionner un appel', () => assertFails(getDoc(doc(db('eve'), 'calls', 'c1'))));
test('ATTAQUE : détourner un appel vers un autre joueur', () => assertFails(updateDoc(doc(db('bob'), 'calls', 'c1'), { to: 'eve' })));
test('OK : décrocher un appel', () => assertSucceeds(updateDoc(doc(db('bob'), 'calls', 'c1'), { status: 'active' })));
test('ATTAQUE : appeler quelqu\'un qui m\'a bloqué', () => assertFails(addDoc(collection(db('eve'), 'calls'), { from: 'eve', to: 'bob', status: 'ringing' })));

/* ── Notifications ── */
test('ATTAQUE : fausse annonce officielle', () => assertFails(addDoc(collection(db('eve'), 'notifications'), { toId: 'alice', fromId: 'eve', fromName: 'eve', type: 'broadcast', title: 'Annonce', body: 'Clique ici', read: false })));
test('ATTAQUE : notification au nom du système', () => assertFails(addDoc(collection(db('eve'), 'notifications'), { toId: 'alice', fromId: 'system', type: 'like', read: false })));
test('ATTAQUE : notification signée « Équipe CourtUp »', () => assertFails(addDoc(collection(db('eve'), 'notifications'), { toId: 'alice', fromId: 'eve', fromName: 'Équipe CourtUp', type: 'follow', read: false })));
test('ATTAQUE : notifier quelqu\'un qui m\'a bloqué', () => assertFails(addDoc(collection(db('eve'), 'notifications'), { toId: 'bob', fromId: 'eve', fromName: 'eve', type: 'follow', read: false })));
test('ATTAQUE : lire les notifications d\'un autre', () => assertFails(getDoc(doc(db('eve'), 'notifications', 'n1'))));
test('OK : notification normale', () => assertSucceeds(addDoc(collection(db('eve'), 'notifications'), { toId: 'alice', fromId: 'eve', fromName: 'eve', type: 'follow', read: false, seen: false, createdAt: serverTimestamp() })));

/* ── Terrains, modération, réglages ── */
test('ATTAQUE : créer un terrain sans validation admin', () => assertFails(setDoc(doc(db('eve'), 'terrains', 'faux'), { name: 'Faux', lat: 1, lng: 1 })));
test('ATTAQUE : effacer les photos d\'un terrain', () => assertFails(updateDoc(doc(db('eve'), 'terrains', 't1'), { photos: [] })));
test('ATTAQUE : photo de terrain hébergée n\'importe où', () => assertFails(updateDoc(doc(db('eve'), 'terrains', 't1'), { photos: [URL_OK, 'https://site-douteux.example/image.jpg'] })));
test('OK : ajouter une photo de terrain', () => assertSucceeds(updateDoc(doc(db('eve'), 'terrains', 't1'), { photos: [URL_OK, URL_OK + '&2'] })));
test('ATTAQUE : note de terrain à 99/5', () => assertFails(updateDoc(doc(db('eve'), 'terrains', 't1'), { 'ratings.eve': 99 })));
test('OK : noter un terrain', () => assertSucceeds(updateDoc(doc(db('eve'), 'terrains', 't1'), { 'ratings.eve': 4 })));
test('ATTAQUE : proposer un terrain avec des coordonnées piégées', () => assertFails(addDoc(collection(db('eve'), 'terrains_pending'), { name: 'x', addedBy: 'eve', status: 'pending', lat: '43" onmouseover="x', lng: 3 })));
test('ATTAQUE : lire les signalements', () => assertFails(getDoc(doc(db('eve'), 'reports', 'r1'))));
test('ATTAQUE : modifier les réglages de l\'app', () => assertFails(setDoc(doc(db('eve'), 'config', 'media'), { cloud: 'pirate', preset: 'x' })));
test('OK : un admin lit les signalements', () => assertSucceeds(getDoc(doc(db('adm'), 'reports', 'r1'))));
test('OK : lire les chiffres anonymes du widget sans compte', () => assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'publicStats', 'live'))));
test('ATTAQUE : truquer les chiffres du widget', () => assertFails(setDoc(doc(db('eve'), 'publicStats', 'live'), { players: 999999 })));
test('ATTAQUE : un admin écrit les chiffres à la main', () => assertFails(setDoc(doc(db('adm'), 'publicStats', 'live'), { players: 1 })));

/* ── Fichiers (Storage) ── */
test('ATTAQUE : déposer un fichier au nom d\'un autre', () => assertFails(uploadBytes(ref(user('eve').storage(), 'posts/alice_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
test('ATTAQUE : déposer une page web piégée', () => assertFails(uploadBytes(ref(user('eve').storage(), 'posts/eve_1.html'), new Uint8Array([1, 2, 3]), { contentType: 'text/html' })));
test('ATTAQUE : déposer un fichier sans email validé', () => assertFails(uploadBytes(ref(user('nv', { email_verified: false }).storage(), 'posts/nv_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
test('OK : déposer sa photo', () => assertSucceeds(uploadBytes(ref(user('eve').storage(), 'posts/eve_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
