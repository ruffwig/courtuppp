// CourtUp — tests d'intrusion des règles de sécurité (émulateur Firebase)
// Lancement : firebase emulators:exec --only firestore,storage "node --test tests/"
// Chaque test « ATTAQUE » doit être refusé ; chaque test « OK » vérifie qu'un usage normal marche toujours.
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { writeBatch, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs, query, where, serverTimestamp, Timestamp, arrayUnion, increment, deleteField } from 'firebase/firestore';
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
    // groupes : gc = groupe entraîneur (alice coach), gn = groupe normal
    const G = { ownerId: 'alice', coachIds: ['alice'], memberIds: ['alice', 'bob'], names: { alice: 'alice', bob: 'bob' }, color: '#FF6A00', desc: '' };
    await setDoc(doc(d, 'groups', 'gc'), { ...G, name: 'U15 Entraînement', kind: 'coach', inviteCode: 'CODEcoach0123456789' });
    await setDoc(doc(d, 'groups', 'gn'), { ...G, name: 'Potes du lundi', kind: 'normal', inviteCode: 'CODEnormal012345678' });
    await setDoc(doc(d, 'groupInvites', 'CODEcoach0123456789'), { gid: 'gc', by: 'alice', name: 'U15 Entraînement', kind: 'coach' });
    await setDoc(doc(d, 'groupInvites', 'CODEnormal012345678'), { gid: 'gn', by: 'alice', name: 'Potes du lundi', kind: 'normal' });
    await setDoc(doc(d, 'groups', 'gc', 'posts', 'poll1'), { type: 'poll', from: 'alice', fromName: 'alice', text: 'Samedi ?', options: ['10h', '14h'], votes: {} });
    await setDoc(doc(d, 'groups', 'gc', 'posts', 'poll2'), { type: 'poll', from: 'alice', fromName: 'alice', text: 'Clos', options: ['a', 'b'], votes: {}, closed: true });
    await setDoc(doc(d, 'groups', 'gc', 'posts', 'msg1'), { type: 'msg', from: 'bob', fromName: 'bob', text: 'salut', votes: {} });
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

/* ── Groupes (normal / entraîneur) ── */
const GNEW = { ownerId: 'eve', coachIds: ['eve'], memberIds: ['eve'], names: { eve: 'eve' }, name: 'Mon groupe', kind: 'normal', color: '#FF6A00', desc: '', inviteCode: 'NEWcode0123456789abc' };
test('ATTAQUE : lire un groupe dont je ne fais pas partie', () => assertFails(getDoc(doc(db('eve'), 'groups', 'gc'))));
test('ATTAQUE : lister tous les groupes', () => assertFails(getDocs(collection(db('eve'), 'groups'))));
test('ATTAQUE : lire les posts d\'un groupe étranger', () => assertFails(getDocs(collection(db('eve'), 'groups', 'gc', 'posts'))));
test('ATTAQUE : lister les invitations', () => assertFails(getDocs(collection(db('eve'), 'groupInvites'))));
test('ATTAQUE : entrer dans un groupe sans code', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve' })));
test('ATTAQUE : entrer en recopiant le code stocké dans le groupe (sans le connaître)', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve' })));
test('ATTAQUE : entrer avec un faux code', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve', 'joined.eve': 'FAUXcode0123456789xx' })));
test('ATTAQUE : entrer avec le code d\'un autre groupe', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve', inviteCode: 'CODEnormal012345678' })));
test('ATTAQUE : faire entrer quelqu\'un d\'autre avec le code', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'carl'], 'names.carl': 'carl', inviteCode: 'CODEcoach0123456789' })));
test('ATTAQUE : se nommer coach en entrant', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve', 'joined.eve': 'CODEcoach0123456789', coachIds: ['alice', 'eve'] })));
test('ATTAQUE : un membre se nomme coach', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc'), { coachIds: ['alice', 'bob'] })));
test('ATTAQUE : un membre vire le créateur', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc'), { memberIds: ['bob'], 'names.alice': deleteField() })));
test('ATTAQUE : le créateur quitte son propre groupe (groupe orphelin)', () => assertFails(updateDoc(doc(db('alice'), 'groups', 'gn'), { memberIds: ['bob'] })));
test('ATTAQUE : supprimer le groupe d\'un autre', () => assertFails(deleteDoc(doc(db('bob'), 'groups', 'gc'))));
test('ATTAQUE : créer un groupe au nom d\'un autre', () => assertFails(setDoc(doc(db('eve'), 'groups', 'faux1'), { ...GNEW, ownerId: 'alice' })));
test('ATTAQUE : créer un groupe avec un faux type', () => assertFails(setDoc(doc(db('eve'), 'groups', 'faux2'), { ...GNEW, kind: 'admin' })));
test('ATTAQUE : créer un groupe « Équipe CourtUp »', () => assertFails(setDoc(doc(db('eve'), 'groups', 'faux3'), { ...GNEW, name: 'Équipe CourtUp' })));
test('ATTAQUE : créer un groupe avec des membres déjà dedans', () => assertFails(setDoc(doc(db('eve'), 'groups', 'faux4'), { ...GNEW, memberIds: ['eve', 'alice'] })));
test('ATTAQUE : code d\'invitation trop court', () => assertFails(setDoc(doc(db('eve'), 'groups', 'faux5'), { ...GNEW, inviteCode: 'abc' })));
test('ATTAQUE : invitation pour le groupe d\'un autre', () => assertFails(setDoc(doc(db('eve'), 'groupInvites', 'PIRATEcode0123456789'), { gid: 'gc', by: 'eve', name: 'x', kind: 'coach' })));
test('ATTAQUE : membre publie un sondage dans un groupe entraîneur', () => assertFails(setDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'x1'), { type: 'poll', from: 'bob', fromName: 'bob', text: 'Qui ?', options: ['a', 'b'], votes: {} })));
test('ATTAQUE : membre publie une vidéo dans un groupe entraîneur', () => assertFails(setDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'x2'), { type: 'video', from: 'bob', fromName: 'bob', text: '', videoUrl: URL_OK, votes: {} })));
test('ATTAQUE : poster dans un groupe sans en être membre', () => assertFails(setDoc(doc(db('eve'), 'groups', 'gn', 'posts', 'x3'), { type: 'msg', from: 'eve', fromName: 'eve', text: 'coucou', votes: {} })));
test('ATTAQUE : poster au nom d\'un autre', () => assertFails(setDoc(doc(db('bob'), 'groups', 'gn', 'posts', 'x4'), { type: 'msg', from: 'alice', fromName: 'alice', text: 'faux', votes: {} })));
test('ATTAQUE : vidéo hébergée n\'importe où', () => assertFails(setDoc(doc(db('bob'), 'groups', 'gn', 'posts', 'x5'), { type: 'video', from: 'bob', fromName: 'bob', text: '', videoUrl: 'https://site-douteux.example/v.mp4', votes: {} })));
test('ATTAQUE : sondage avec une seule option', () => assertFails(setDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'x6'), { type: 'poll', from: 'alice', fromName: 'alice', text: 'q', options: ['a'], votes: {} })));
test('ATTAQUE : poster avec des votes déjà truqués', () => assertFails(setDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'x7'), { type: 'poll', from: 'alice', fromName: 'alice', text: 'q', options: ['a', 'b'], votes: { bob: [0], eve: [0] } })));
test('ATTAQUE : voter à la place d\'un autre', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'), { 'votes.alice': [1] })));
test('ATTAQUE : voter dans un sondage clos', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll2'), { 'votes.bob': [0] })));
test('ATTAQUE : voter sans être membre', () => assertFails(updateDoc(doc(db('eve'), 'groups', 'gc', 'posts', 'poll1'), { 'votes.eve': [0] })));
test('ATTAQUE : voter pour trop d\'options', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'), { 'votes.bob': [0, 1, 2, 3, 4, 5, 6] })));
test('ATTAQUE : membre réécrit le texte d\'un sondage', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'), { text: 'piraté' })));
test('ATTAQUE : membre clôture le sondage du coach', () => assertFails(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'), { closed: true })));
test('ATTAQUE : membre supprime le post du coach', () => assertFails(deleteDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'))));
test('OK : créer un groupe + son invitation', async () => {
  const d = db('eve'); const b = writeBatch(d);
  b.set(doc(d, 'groups', 'ok1'), GNEW);
  b.set(doc(d, 'groupInvites', 'NEWcode0123456789abc'), { gid: 'ok1', by: 'eve', name: 'Mon groupe', kind: 'normal' });
  await assertSucceeds(b.commit());
});
test('OK : lire un invitation avec le code', () => assertSucceeds(getDoc(doc(db('eve'), 'groupInvites', 'CODEcoach0123456789'))));
test('OK : rejoindre avec un code valide', () => assertSucceeds(updateDoc(doc(db('eve'), 'groups', 'gn'), { memberIds: ['alice', 'bob', 'eve'], 'names.eve': 'eve', 'joined.eve': 'CODEnormal012345678' })));
test('OK : lire mes groupes', () => assertSucceeds(getDocs(query(collection(db('bob'), 'groups'), where('memberIds', 'array-contains', 'bob')))));
test('OK : le coach publie un sondage', () => assertSucceeds(setDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'ok2'), { type: 'poll', from: 'alice', fromName: 'alice', text: 'Samedi ?', options: ['10h', '14h'], votes: {} })));
test('OK : le coach publie une vidéo', () => assertSucceeds(setDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'ok3'), { type: 'video', from: 'alice', fromName: 'alice', text: 'Revoir la défense', videoUrl: URL_OK, votes: {} })));
test('OK : le coach publie une convocation', () => assertSucceeds(setDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'ok4'), { type: 'event', from: 'alice', fromName: 'alice', text: 'Entraînement', when: later(48), loc: 'Gymnase', votes: {} })));
test('OK : un membre écrit un message dans un groupe entraîneur', () => assertSucceeds(setDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'ok5'), { type: 'msg', from: 'bob', fromName: 'bob', text: 'Présent !', votes: {} })));
test('OK : un membre publie un sondage dans un groupe normal', () => assertSucceeds(setDoc(doc(db('bob'), 'groups', 'gn', 'posts', 'ok6'), { type: 'poll', from: 'bob', fromName: 'bob', text: 'Pizza ?', options: ['oui', 'non'], votes: {} })));
test('OK : voter', () => assertSucceeds(updateDoc(doc(db('bob'), 'groups', 'gc', 'posts', 'poll1'), { 'votes.bob': [1] })));
test('OK : le coach épingle et clôture', () => assertSucceeds(updateDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'poll1'), { pinned: true, closed: true })));
test('OK : le coach supprime le message d\'un membre', () => assertSucceeds(deleteDoc(doc(db('alice'), 'groups', 'gc', 'posts', 'msg1'))));
test('OK : le créateur nomme un second coach', () => assertSucceeds(updateDoc(doc(db('alice'), 'groups', 'gc'), { coachIds: ['alice', 'bob'] })));
test('OK : le créateur retire un membre', () => assertSucceeds(updateDoc(doc(db('alice'), 'groups', 'gc'), { memberIds: ['alice'], 'names.bob': deleteField() })));
test('OK : un membre quitte le groupe', () => assertSucceeds(updateDoc(doc(db('bob'), 'groups', 'gn'), { memberIds: ['alice', 'eve'], 'names.bob': deleteField() })));

/* ── Fichiers (Storage) ── */
test('ATTAQUE : déposer un fichier au nom d\'un autre', () => assertFails(uploadBytes(ref(user('eve').storage(), 'posts/alice_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
test('ATTAQUE : déposer une page web piégée', () => assertFails(uploadBytes(ref(user('eve').storage(), 'posts/eve_1.html'), new Uint8Array([1, 2, 3]), { contentType: 'text/html' })));
test('ATTAQUE : déposer un fichier sans email validé', () => assertFails(uploadBytes(ref(user('nv', { email_verified: false }).storage(), 'posts/nv_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
test('OK : déposer sa photo', () => assertSucceeds(uploadBytes(ref(user('eve').storage(), 'posts/eve_1.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' })));
