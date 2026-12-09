/* ════════════════════════════════════════════════════════
   CourtUp — Beats : instrumentales originales générées en direct
   (aucun fichier audio, aucun droit d'auteur : tout est synthétisé)
   ════════════════════════════════════════════════════════ */
const BEATS = [
  { id: 'boombap', title: 'Boom Bap 90', mood: 'Old school', color: '#FF6A00', bpm: 90, swing: .14, kit: 'warm',
    kick: 'x.....x...x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xo',
    chords: [[57, 60, 64, 67], [50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64]], keys: 'x.....x.....x...', bass: 'x.....x...x..x..', lead: 'keys' },
  { id: 'trap', title: 'Trap 140', mood: 'Lourd', color: '#7A5CFF', bpm: 140, swing: 0, kit: 'trap',
    kick: 'x......x..x.....', snare: '........x.......', hat: 'xxxxxxxxxxxrxxxr',
    chords: [[48, 51, 55], [44, 48, 51], [51, 55, 58], [46, 50, 53]], keys: 'x...............', bass: 'x......x..x.....', lead: 'pad', b808: true },
  { id: 'lofi', title: 'Lo-fi Chill', mood: 'Détente', color: '#14B8C4', bpm: 78, swing: .2, kit: 'soft',
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x...x...x...x.',
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]], keys: 'x..x....x..x.x..', bass: 'x.......x.x.....', lead: 'keys', crackle: true },
  { id: 'drill', title: 'Drill 142', mood: 'Sombre', color: '#FF4D5E', bpm: 142, swing: 0, kit: 'trap',
    kick: 'x.........x.....', snare: '........x.....x.', hat: 'x..x..x.x..x..x.',
    chords: [[49, 52, 56], [47, 51, 54], [45, 49, 52], [44, 47, 51]], keys: 'x.......x.......', bass: 'x..x......x..x..', lead: 'pad', b808: true, slide: true },
  { id: 'afro', title: 'Afro Run 108', mood: 'Ensoleillé', color: '#2FD18B', bpm: 108, swing: .06, kit: 'perc',
    kick: 'x...x...x...x...', snare: '...x..x....x..x.', hat: 'xxx.xxx.xxx.xxx.',
    chords: [[55, 59, 62, 66], [52, 55, 59, 62], [48, 52, 55, 59], [50, 54, 57, 60]], keys: '..x..x..x...x.x.', bass: 'x..x..x.x..x....', lead: 'pluck' },
  { id: 'funk', title: 'Funk Court 104', mood: 'Groove', color: '#FFD23F', bpm: 104, swing: .1, kit: 'warm',
    kick: 'x..x..x...x.x...', snare: '....x..x....x...', hat: 'x.xxx.xxx.xxx.xx',
    chords: [[52, 55, 59, 62], [57, 60, 64, 67], [52, 55, 59, 62], [50, 54, 57, 60]], keys: '.x..x.x..x..x.x.', bass: 'x..x..x.xx.x..x.', lead: 'clav' },
  { id: 'hype', title: 'Hype Warmup 128', mood: 'Énergie', color: '#FF4D8D', bpm: 128, swing: 0, kit: 'club',
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..o...o...o...o.',
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], keys: 'x.x..x.x..x..x..', bass: '..x...x...x...x.', lead: 'saw' }
];
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
let beatCtx = null;
function audioCtx() {
  if (!beatCtx || beatCtx.state === 'closed') beatCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (beatCtx.state === 'suspended') beatCtx.resume().catch(() => {});
  return beatCtx;
}
let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
/** Lance une instrumentale ; renvoie { stop(), setVolume(v) } */
function playBeat(id, volume = .8) {
  const b = BEATS.find(x => x.id === id); if (!b) return { stop() {}, setVolume() {} };
  const ctx = audioCtx();
  const out = ctx.createGain(); out.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  out.connect(comp); comp.connect(ctx.destination);
  out.gain.linearRampToValueAtTime(volume, ctx.currentTime + .4);
  const step = 60 / b.bpm / 4;
  let n = 0, next = ctx.currentTime + .08, lastBass = null;
  const env = (node, t, a, peak, d) => { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const kick = t => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(b.kit === 'soft' ? 110 : 160, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
    env(g, t, .004, b.kit === 'soft' ? .7 : 1, b.kit === 'club' ? .3 : .38); o.connect(g); g.connect(out); o.start(t); o.stop(t + .5);
  };
  const snare = t => {
    const s = ctx.createBufferSource(); s.buffer = noise(ctx);
    const f = ctx.createBiquadFilter(); f.type = b.kit === 'soft' ? 'bandpass' : 'highpass'; f.frequency.value = b.kit === 'soft' ? 2600 : 1400;
    const g = ctx.createGain(); env(g, t, .002, b.kit === 'soft' ? .25 : .55, b.kit === 'trap' || b.kit === 'club' ? .22 : .16);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * .5); s.stop(t + .3);
    if (b.kit !== 'soft') { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 190; env(og, t, .002, .3, .08); o.connect(og); og.connect(out); o.start(t); o.stop(t + .12); }
    if (b.kit === 'trap' || b.kit === 'club') [.012, .024].forEach(dt => { const s2 = ctx.createBufferSource(); s2.buffer = noise(ctx); const g2 = ctx.createGain(); env(g2, t + dt, .001, .3, .05); s2.connect(f); s2.connect(g2); g2.connect(out); s2.start(t + dt, Math.random() * .5); s2.stop(t + dt + .08); });
  };
  const hat = (t, open, roll) => {
    const reps = roll ? 3 : 1;
    for (let r = 0; r < reps; r++) {
      const tt = t + r * step / reps;
      const s = ctx.createBufferSource(); s.buffer = noise(ctx);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = b.kit === 'perc' ? 5200 : 7500;
      const g = ctx.createGain(); env(g, tt, .001, (b.kit === 'soft' ? .09 : .16) * (r ? .7 : 1), open ? .22 : .035);
      s.connect(f); f.connect(g); g.connect(out); s.start(tt, Math.random() * .5); s.stop(tt + .3);
    }
  };
  const bass = (t, note, len) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = b.b808 ? 'sine' : 'triangle'; f.type = 'lowpass'; f.frequency.value = b.b808 ? 400 : 700;
    const hz = midiHz(note - (b.b808 ? 24 : 12));
    if (b.slide && lastBass) { o.frequency.setValueAtTime(lastBass, t); o.frequency.exponentialRampToValueAtTime(hz, t + .08); } else o.frequency.setValueAtTime(hz, t);
    lastBass = hz;
    env(g, t, .006, b.b808 ? .9 : .5, len); o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + len + .05);
  };
  const chord = (t, notes, len) => notes.forEach((m, i) => {
    const hz = midiHz(m);
    if (b.lead === 'pad' || b.lead === 'saw') {
      [-6, 6].forEach(det => {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det; f.type = 'lowpass'; f.frequency.value = b.lead === 'saw' ? 2200 : 900;
        const peak = b.lead === 'saw' ? .035 : .028;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + (b.lead === 'saw' ? .01 : .25));
        g.gain.setValueAtTime(peak, t + len * .8); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + len + .05);
      });
    } else {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = b.lead === 'clav' ? 'square' : b.lead === 'pluck' ? 'triangle' : 'sine';
      o.frequency.value = hz * (b.lead === 'pluck' ? 2 : 1); f.type = 'lowpass'; f.frequency.value = b.lead === 'clav' ? 1800 : 2600;
      env(g, t + i * .008, .005, b.lead === 'clav' ? .05 : .09, b.lead === 'keys' ? .9 : .18);
      o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 1.2);
    }
  });
  let crack = null;
  if (b.crackle) { crack = ctx.createBufferSource(); crack.buffer = noise(ctx); crack.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = .8; const g = ctx.createGain(); g.gain.value = .018; crack.connect(f); f.connect(g); g.connect(out); crack.start(); }
  const at = (pat, i) => pat[i % 16];
  const tick = () => {
    while (next < ctx.currentTime + .12) {
      const i = n % 16, bar = Math.floor(n / 16) % b.chords.length;
      const t = next + (i % 2 ? b.swing * step : 0);
      if (at(b.kick, i) === 'x') kick(t);
      if (at(b.snare, i) === 'x') snare(t);
      const h = at(b.hat, i); if (h !== '.') hat(t, h === 'o', h === 'r');
      if (at(b.bass, i) === 'x') bass(t, b.chords[bar][0], b.b808 ? step * 5 : step * 2.5);
      if (at(b.keys, i) === 'x') chord(t, b.chords[bar], b.lead === 'pad' ? step * 16 : step * 3);
      n++; next += step;
    }
  };
  tick(); const iv = setInterval(tick, 25);
  return {
    stop() {
      clearInterval(iv);
      try { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setValueAtTime(out.gain.value, ctx.currentTime); out.gain.linearRampToValueAtTime(0, ctx.currentTime + .25); } catch (e) {}
      setTimeout(() => { try { crack && crack.stop(); out.disconnect(); comp.disconnect(); } catch (e) {} }, 400);
    },
    setVolume(v) { try { out.gain.setTargetAtTime(v, ctx.currentTime, .1); } catch (e) {} }
  };
}
/** Musique d'une story : instrumentale CourtUp ou son importé (extrait de 15 s) */
function playStoryMusic(m, volume = .85) {
  if (!m) return null;
  if (m.kind === 'beat') return playBeat(m.id, volume);
  if ((m.kind === 'file' || m.kind === 'itunes') && safeUrl(m.url)) {
    const a = new Audio(m.url); a.volume = volume; a.preload = 'auto';
    const start = +m.start || 0, len = +m.len || 15;
    a.currentTime = start;
    const loop = () => { if (a.currentTime > start + len) a.currentTime = start; };
    a.addEventListener('timeupdate', loop);
    a.addEventListener('loadedmetadata', () => { a.currentTime = start; }, { once: true });
    a.play().catch(() => {});
    return { stop() { a.pause(); a.removeEventListener('timeupdate', loop); a.src = ''; }, setVolume(v) { a.volume = v; }, pause() { a.pause(); }, resume() { a.play().catch(() => {}); } };
  }
  return null;
}
window.BEATS = BEATS; window.playBeat = playBeat; window.playStoryMusic = playStoryMusic;
