// CourtUp — tests unitaires des fonctions pures de js/rappels.js (sans émulateur)
// Lancement : node --test tests/rappels.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {}, Date, Map, Set, S: {} };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../js/rappels.js', import.meta.url), 'utf8') + '\n;globalThis.__x = { dueGroupReminders, relanceText, relanceAllowed, remDay };', ctx);
const { dueGroupReminders, relanceText, relanceAllowed, remDay } = ctx.__x;

const now = Date.UTC(2027, 0, 7, 17, 0);
const ev = (o = {}) => ({ gid: 'g1', gname: 'U15', id: 'p1', text: 'Entraînement', from: 'coach', votes: {}, when: new Date(now + 20 * 3600e3), ...o });

test('veille : rappel « tu viens ? » au membre sans réponse', () => {
  const r = dueGroupReminders([ev()], 'moi', now, new Set());
  assert.equal(r.length, 1); assert.equal(r[0].kind, 'd'); assert.equal(r[0].key, 'g:g1:p1:d');
});

test('veille : rien si j\'ai déjà répondu, si je suis l\'auteur ou si c\'est déjà fait', () => {
  assert.equal(dueGroupReminders([ev({ votes: { moi: ['n'] } })], 'moi', now, new Set()).length, 0);
  assert.equal(dueGroupReminders([ev({ from: 'moi' })], 'moi', now, new Set()).length, 0);
  assert.equal(dueGroupReminders([ev()], 'moi', now, new Set(['g:g1:p1:d'])).length, 0);
});

test('plus de 24 h avant ou convocation clôturée : rien', () => {
  assert.equal(dueGroupReminders([ev({ when: new Date(now + 30 * 3600e3) })], 'moi', now, new Set()).length, 0);
  assert.equal(dueGroupReminders([ev({ closed: true })], 'moi', now, new Set()).length, 0);
});

test('1 h avant : rappel aux présents et peut-être, pas aux absents ni aux sans-réponse', () => {
  const soon = { when: new Date(now + 45 * 60000) };
  const y = dueGroupReminders([ev({ ...soon, votes: { moi: ['y'] } })], 'moi', now, new Set());
  assert.equal(y.length, 1); assert.equal(y[0].kind, 'h'); assert.equal(y[0].mins, 45);
  assert.equal(dueGroupReminders([ev({ ...soon, votes: { moi: ['m'] } })], 'moi', now, new Set()).length, 1);
  assert.equal(dueGroupReminders([ev({ ...soon, votes: { moi: ['n'] } })], 'moi', now, new Set()).length, 0);
  assert.equal(dueGroupReminders([ev(soon)], 'moi', now, new Set()).length, 0);
});

test('date au format Timestamp Firestore et ordre chronologique', () => {
  const ts = d => ({ toDate: () => d });
  const r = dueGroupReminders([
    ev({ id: 'b', when: ts(new Date(now + 10 * 3600e3)) }),
    ev({ id: 'a', when: ts(new Date(now + 2 * 3600e3)) }),
    ev({ id: 'c', when: null })], 'moi', now, new Set());
  assert.equal(r.map(x => x.ev.id).join(','), 'a,b');
});

test('relance : texte avec les noms, borné à 2000 caractères', () => {
  const t = relanceText({ text: 'Match' }, ['Léa', 'Sam'], 'Demain à 19:00');
  assert.match(t, /« Match » · Demain à 19:00/); assert.match(t, /Léa, Sam/);
  const many = Array.from({ length: 400 }, (_, i) => 'Joueur numéro ' + i);
  const long = relanceText({ text: 'Match' }, many, '');
  assert.ok(long.length <= 2000); assert.match(long, / et \d+ autres\./);
});

test('relance : une fois par 24 h', () => {
  assert.equal(relanceAllowed(0, now), true);
  assert.equal(relanceAllowed(now - 3600e3, now), false);
  assert.equal(relanceAllowed(now - 25 * 3600e3, now), true);
});

test('libellé du jour : Aujourd\'hui, Demain, sinon jour de la semaine', () => {
  const base = new Date(2027, 0, 7, 10, 0).getTime();
  assert.equal(remDay(new Date(2027, 0, 7, 19, 0), base), "Aujourd'hui");
  assert.equal(remDay(new Date(2027, 0, 8, 19, 0), base), 'Demain');
  assert.match(remDay(new Date(2027, 0, 9, 19, 0), base), /^[A-Z]/);
});
