/* CourtUp — intro de lancement (v3, 13.12)
   Le ballon tombe dans le projecteur, rebondit (écrasement à chaque impact) et se pose À LA PLACE DU « o » de CourtUp :
   au premier impact, les lettres jaillissent de part et d'autre, le ballon tourne, puis la caméra plonge dedans.
   100 % CSS + SVG (net à toutes les tailles, léger, aucun téléchargement). « Réduire les animations » : logo fixe. */
(function () {
  const root = document.getElementById('splash');
  if (!root) return;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastIntro = 0;
  try { lastIntro = +localStorage.getItem('cu_intro_at') || 0; localStorage.setItem('cu_intro_at', Date.now()); localStorage.removeItem('cu_film'); } catch (e) {}
  const SHORT = Date.now() - lastIntro < 10 * 60 * 1000;
  const START = performance.now();
  let MIN = RM ? 250 : SHORT ? 1400 : 2700;
  let ready = false, done = false;
  if ('caches' in window) caches.delete('cu-intro').catch(() => {}); // ancien film vidéo : on libère la place

  const BALL = `<svg viewBox="0 0 64 64" aria-hidden="true"><defs>
      <radialGradient id="ibG" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#FFA65C"/><stop offset=".45" stop-color="#F26200"/><stop offset="1" stop-color="#9A3A00"/></radialGradient>
      <radialGradient id="ibS" cx="35%" cy="28%" r="30%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <circle cx="32" cy="32" r="30" fill="url(#ibG)"/>
    <g class="ib-seams" fill="none" stroke="#1a0d05" stroke-width="2.6" stroke-linecap="round"><path d="M32 2v60M2 32h60"/><path d="M11 11c8 6.5 12 13.5 12 21s-4 14.5-12 21"/><path d="M53 11c-8 6.5-12 13.5-12 21s4 14.5 12 21"/></g>
    <circle cx="32" cy="32" r="30" fill="url(#ibS)"/></svg>`;
  const L = (t, i, cls) => `<i class="ib-l ${cls}" style="--i:${i}">${t}</i>`;
  const stage = document.createElement('div');
  stage.className = 'ib-stage' + (SHORT ? ' quick' : '');
  stage.innerHTML = `<div class="ib-spot"></div>
    <div class="ib-word" role="img" aria-label="CourtUp">${L('C', 0, 'left')}<span class="ib-slot"><span class="ib-drop"><span class="ib-ball">${BALL}</span></span><span class="ib-shadow"></span><span class="ib-ring"></span></span>${L('u', 0, 'right')}${L('r', 1, 'right')}${L('t', 2, 'right')}${L('U', 3, 'right up')}${L('p', 4, 'right up')}</div>
    <p class="ib-tag">Le réseau du streetball</p>`;
  root.appendChild(stage);
  root.classList.add('intro2');
  if (RM) root.classList.add('intro-static');

  function tryEnd() {
    if (done || !ready) return;
    const left = MIN - (performance.now() - START);
    if (left > 0) return void setTimeout(tryEnd, left);
    done = true;
    root.classList.add('out');
    document.body.classList.add('app-enter');
    setTimeout(() => document.body.classList.remove('app-enter'), 2100);
    setTimeout(() => { root.style.display = 'none'; stage.remove(); }, 1000);
  }
  window.splashDone = () => { ready = true; tryEnd(); };
  root.addEventListener('pointerdown', () => { MIN = Math.min(MIN, performance.now() - START + 120); tryEnd(); });
})();
