// CourtUp — tests unitaires des fonctions pures de js/groups.js (sans émulateur)
// Lancement : node --test tests/groups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { A: {}, window: {}, crypto: globalThis.crypto, location: { origin: 'https://ruffwig.github.io', pathname: '/courtuppp/' }, Date };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../js/groups.js', import.meta.url), 'utf8'), ctx);
const { eventIcs, shuffled, rsvpIds } = ctx;

const g = { id: 'gabc', name: 'U15 Montpellier', memberIds: ['a', 'b', 'c', 'd'] };
const p = { id: 'p123', text: 'Entraînement; tirs, défense', loc: 'Gymnase Nord, salle 2', when: new Date(Date.UTC(2027, 0, 8, 18, 0)), votes: {} };

test('ICS : un événement valide, en UTC, lignes CRLF', () => {
  const ics = eventIcs(p, g, new Date(Date.UTC(2026, 11, 23, 8, 0, 0)));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /\r\nUID:p123-gabc@courtup\r\n/);
  assert.match(ics, /\r\nDTSTART:20270108T180000Z\r\n/);
  assert.match(ics, /\r\nDTEND:20270108T200000Z\r\n/);
  assert.match(ics, /\r\nDTSTAMP:20261223T080000Z\r\n/);
  assert.ok(!/[^\r]\n/.test(ics), 'toutes les fins de ligne sont CRLF');
});

test('ICS : virgules, points-virgules et retours à la ligne échappés', () => {
  const ics = eventIcs({ ...p, text: 'A;B,C\\D\nE' }, g, new Date());
  assert.match(ics, /\r\nSUMMARY:A\\;B\\,C\\\\D\\nE\r\n/);
  assert.match(ics, /\r\nLOCATION:Gymnase Nord\\, salle 2\r\n/);
  assert.match(ics, /\r\nDESCRIPTION:Convocation du groupe « U15 Montpellier » sur CourtUp\r\n/);
});

test('ICS : pas de LOCATION sans lieu, rien sans date', () => {
  assert.ok(!/LOCATION/.test(eventIcs({ ...p, loc: '' }, g, new Date())));
  assert.equal(eventIcs({ ...p, when: null }, g, new Date()), '');
});

test('ICS : accepte un Timestamp Firestore (toDate)', () => {
  const ts = { toDate: () => new Date(Date.UTC(2027, 1, 1, 9, 30)) };
  assert.match(eventIcs({ ...p, when: ts }, g, new Date()), /DTSTART:20270201T093000Z/);
});

test('mélange : garde tous les éléments, ne modifie pas la liste', () => {
  const a = ['a', 'b', 'c', 'd', 'e'];
  const r = shuffled(a);
  assert.deepEqual([...r].sort(), a);
  assert.deepEqual(a, ['a', 'b', 'c', 'd', 'e']);
});

test('mélange : uniforme (Fisher-Yates), chaque élément en tête ~1 fois sur 3', () => {
  const n = 30000, first = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < n; i++) first[shuffled(['a', 'b', 'c'])[0]]++;
  for (const k in first) assert.ok(Math.abs(first[k] / n - 1 / 3) < 0.02, k + ' : ' + first[k]);
});

test('réponses : seuls les membres actuels comptent', () => {
  const votes = { a: ['y'], b: ['y'], x: ['y'], c: ['n'], d: ['m'] };
  assert.deepEqual(rsvpIds({ votes }, g, 'y'), ['a', 'b']);
  assert.deepEqual(rsvpIds({ votes }, g, 'n'), ['c']);
  assert.deepEqual(rsvpIds({ votes: { a: ['y'] } }, g, null), ['b', 'c', 'd']);
});
