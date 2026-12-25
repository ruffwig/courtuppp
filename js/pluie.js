/* ════════════════════════════════════════════════════════
   CourtUp — pluie des prochaines heures (fiche terrain)
   Open-Meteo, gratuit et sans clé. Affiché seulement pour
   les terrains en plein air.
   ════════════════════════════════════════════════════════ */
const RAIN_P = 50;       // probabilité (%) à partir de laquelle on annonce la pluie
const RAIN_MM = 0.2;     // ou quantité (mm sur l'heure)
const RAIN_TTL = 15 * 60000;
const rainStore = new Map();   // clé de position -> { at, o }

const rainKey = (lat, lng) => (+lat).toFixed(2) + ',' + (+lng).toFixed(2);
const rainUrl = (lat, lng) => `https://api.open-meteo.com/v1/forecast?latitude=${(+lat).toFixed(2)}&longitude=${(+lng).toFixed(2)}&hourly=precipitation_probability,precipitation&forecast_hours=8&timeformat=unixtime`;

/* hourly : bloc « hourly » d'Open-Meteo (time en secondes Unix). now : ms.
   Renvoie { kind: 'dry' | 'soon' | 'now', ico, text } ou null. */
function rainOutlook(hourly, now) {
  if (!hourly || !Array.isArray(hourly.time)) return null;
  const P = hourly.precipitation_probability || [], M = hourly.precipitation || [];
  const pts = hourly.time
    .map((t, i) => ({ at: t * 1000, p: Number(P[i]) || 0, mm: Number(M[i]) || 0 }))
    .filter(x => x.at + 3600e3 > now)
    .slice(0, 6);
  if (pts.length < 2) return null;
  const wet = x => x.p >= RAIN_P || x.mm >= RAIN_MM;
  const hh = ms => new Date(ms).getHours() + ' h';
  if (wet(pts[0])) {
    const dry = pts.find(x => !wet(x));
    return { kind: 'now', ico: '🌧️', text: dry ? `Pluie en ce moment, accalmie vers ${hh(dry.at)}` : 'Pluie ces prochaines heures, plutôt gymnase' };
  }
  const r = pts.find(wet);
  if (r) return { kind: 'soon', ico: '🌦️', text: `Pluie probable vers ${hh(r.at)}${r.p ? ` (${Math.round(r.p)} %)` : ''}` };
  return { kind: 'dry', ico: '☀️', text: `Sec jusqu'à ${hh(pts[pts.length - 1].at + 3600e3)} au moins` };
}

async function fetchRain(lat, lng) {
  if (lat == null || lng == null || isNaN(+lat) || isNaN(+lng)) return null;
  const k = rainKey(lat, lng), c = rainStore.get(k);
  if (c && Date.now() - c.at < RAIN_TTL) return c.o;
  try {
    const r = await fetch(rainUrl(lat, lng)); if (!r.ok) return null;
    const d = await r.json();
    const o = rainOutlook(d && d.hourly, Date.now());
    rainStore.set(k, { at: Date.now(), o });
    return o;
  } catch (e) { return null; }
}

const rainIndoor = t => !t || t.type === 'Intérieur';
/* Bandeau de la fiche : rempli tout de suite si déjà en mémoire */
function courtRainHTML(t) {
  if (rainIndoor(t)) return '';
  const c = rainStore.get(rainKey(t.lat, t.lng));
  const o = c && Date.now() - c.at < RAIN_TTL ? c.o : null;
  return `<div class="pop-rain ${o ? o.kind : 'wait'}" id="pop-rain" ${o ? '' : 'hidden'} role="status">${o ? `<span aria-hidden="true">${o.ico}</span><span>${esc(o.text)}</span>` : ''}</div>`;
}
function loadCourtRain(t) {
  if (rainIndoor(t)) return;
  fetchRain(t.lat, t.lng).then(o => {
    const el = typeof $ === 'function' && $('#pop-rain'); if (!el || !o) return;
    el.className = 'pop-rain ' + o.kind; el.hidden = false;
    el.innerHTML = `<span aria-hidden="true">${o.ico}</span><span>${esc(o.text)}</span>`;
  });
}
window.courtRainHTML = courtRainHTML;
window.loadCourtRain = loadCourtRain;
