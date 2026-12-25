// CourtUp — tests unitaires des fonctions pures de js/pluie.js (sans réseau)
// Lancement : TZ=Europe/Paris node --test tests/pluie.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

process.env.TZ = 'Europe/Paris';
const ctx = { window: {}, Date, Map, Math, Number, Array };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../js/pluie.js', import.meta.url), 'utf8') + '\n;globalThis.__x = { rainOutlook, rainUrl, rainKey };', ctx);
const { rainOutlook, rainUrl, rainKey } = ctx.__x;

// 25/12/2026 16 h 20 à Paris (15 h 20 UTC) ; créneaux horaires à partir de 16 h
const h0 = Date.UTC(2026, 11, 25, 15, 0) / 1000;
const now = (h0 + 20 * 60) * 1000;
const hourly = (p, mm = []) => ({ time: p.map((_, i) => h0 + i * 3600), precipitation_probability: p, precipitation: p.map((_, i) => mm[i] || 0) });

test('sec sur toutes les heures : « Sec jusqu\'à … »', () => {
  const r = rainOutlook(hourly([0, 10, 20, 5, 0, 0]), now);
  assert.equal(r.kind, 'dry');
  assert.equal(r.text, 'Sec jusqu\'à 22 h au moins');
});

test('pluie annoncée plus tard : heure et probabilité', () => {
  const r = rainOutlook(hourly([10, 20, 70, 80, 30, 0]), now);
  assert.equal(r.kind, 'soon');
  assert.equal(r.text, 'Pluie probable vers 18 h (70 %)');
});

test('pluie en cours puis accalmie', () => {
  const r = rainOutlook(hourly([90, 60, 20, 10], [1.2, 0.4, 0, 0]), now);
  assert.equal(r.kind, 'now');
  assert.equal(r.text, 'Pluie en ce moment, accalmie vers 18 h');
});

test('pluie sur toute la période : conseil gymnase', () => {
  const r = rainOutlook(hourly([90, 90, 80, 85]), now);
  assert.equal(r.kind, 'now');
  assert.match(r.text, /gymnase/);
});

test('quantité mesurée sans probabilité : compte comme pluie', () => {
  const r = rainOutlook(hourly([0, 0, 0, 0], [0, 0.5, 0, 0]), now);
  assert.equal(r.kind, 'soon');
  assert.equal(r.text, 'Pluie probable vers 17 h');
});

test('heures passées ignorées, données absentes ou trop courtes : null', () => {
  const past = hourly([90, 0, 0, 0]); past.time = past.time.map(t => t - 3 * 3600);
  assert.equal(rainOutlook(past, now), null);
  assert.equal(rainOutlook(null, now), null);
  assert.equal(rainOutlook({ time: 'x' }, now), null);
  assert.equal(rainOutlook(hourly([0]), now), null);
});

test('URL Open-Meteo : coordonnées arrondies, sans clé', () => {
  const u = rainUrl(43.61092, 3.87723);
  assert.match(u, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/);
  assert.match(u, /latitude=43\.61&longitude=3\.88/);
  assert.match(u, /hourly=precipitation_probability,precipitation/);
  assert.match(u, /timeformat=unixtime/);
  assert.equal(rainKey(43.61092, 3.87723), rainKey(43.6111, 3.8771));
});
