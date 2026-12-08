/* CourtUp — animations de l'app
   • entrée en cascade du contenu à chaque changement d'onglet
   • rebond des icônes de la barre du bas
   • chiffres qui défilent (stats, abonnés, équipes)
   • confettis pour les moments forts (score validé, équipe créée, match publié, niveau atteint)
   • légère inclinaison 3D des cartes au survol (souris uniquement)
   Tout est coupé si l'appareil demande de réduire les animations. */
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fx = window.fx = { confetti() {}, countUp() {} };
  if (RM) return;

  /* ── entrée en cascade quand on change d'onglet ── */
  if (typeof go === 'function') {
    const _go = go;
    go = function () {
      const before = document.body.dataset.view;
      const r = _go.apply(this, arguments);
      const v = document.querySelector('.view.active');
      if (v && document.body.dataset.view !== before && v.id !== 'v-shorts') {
        v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
        clearTimeout(v._fx); v._fx = setTimeout(() => v.classList.remove('enter'), 800);
      }
      return r;
    };
  }

  /* ── rebond des icônes de navigation ── */
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('#nav .nav-btn, .comm-pill, .seg button');
    if (!b) return;
    b.classList.remove('tap'); void b.offsetWidth; b.classList.add('tap');
    setTimeout(() => b.classList.remove('tap'), 500);
  }, { passive: true });

  /* ── chiffres qui défilent ── */
  const fmt = (n, dec, comma) => { const s = dec ? n.toFixed(1).replace('.0', '') : Math.round(n).toLocaleString('fr-FR'); return comma ? s.replace('.', ',') : s; };
  fx.countUp = (el, dur = 900) => {
    if (el._counted) return; el._counted = true;
    const txt = el.textContent.trim(), m = txt.match(/^(\d[\d\s ]*)(?:[.,](\d))?$/);
    if (!m) return;
    const to = parseFloat(m[1].replace(/[\s ]/g, '') + (m[2] ? '.' + m[2] : ''));
    if (!(to > 0)) return;
    const dec = !!m[2], comma = txt.includes(','), t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = k < 1 ? fmt(to * e, dec, comma) : txt;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const COUNT_SEL = '.prof-counts b, .stat-grid b, .team-stats b';
  new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches && n.matches(COUNT_SEL)) fx.countUp(n);
      else if (n.querySelectorAll && n.childElementCount) n.querySelectorAll(COUNT_SEL).forEach(b => fx.countUp(b));
    }
  }).observe(document.body, { childList: true, subtree: true });

  /* ── confettis (canvas 2D léger, nettoyé après 2 s) ── */
  fx.confetti = (opts = {}) => {
    const cv = document.createElement('canvas'), dpr = Math.min(devicePixelRatio || 1, 2);
    cv.className = 'fx-confetti'; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    document.body.appendChild(cv);
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--ball').trim() || '#FF6A00';
    const COLORS = [acc, '#FFD60A', '#30D158', '#0A84FF', '#FF375F', '#ffffff'];
    const ox = opts.x ?? innerWidth / 2, oy = opts.y ?? innerHeight * 0.38, N = opts.n || 140;
    const P = Array.from({ length: N }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25, sp = 7 + Math.random() * 11;
      return { x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
        w: 6 + Math.random() * 6, h: 8 + Math.random() * 10, col: COLORS[i % COLORS.length], ball: i % 23 === 0 };
    });
    const t0 = performance.now();
    (function tick(now) {
      const t = (now - t0) / 1000;
      c.clearRect(0, 0, innerWidth, innerHeight);
      c.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.3) / 0.7);
      for (const p of P) {
        p.vy += 0.38; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        c.save(); c.translate(p.x, p.y); c.rotate(p.r);
        if (p.ball) { c.font = '20px serif'; c.fillText('🏀', -10, 7); }
        else { c.fillStyle = p.col; c.scale(1, Math.cos(p.r * 3)); c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        c.restore();
      }
      if (t < 2) requestAnimationFrame(tick); else cv.remove();
    })(t0);
    try { if (lsGet('cu_prefs', {}).haptics !== false && navigator.vibrate) navigator.vibrate([12, 40, 18]); } catch (e) {}
  };

  /* ── inclinaison 3D au survol (ordinateur) ── */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let cur = null;
    document.addEventListener('pointermove', e => {
      const el = e.target.closest('.team-hero, .hc-card, .install-card');
      if (cur && cur !== el) { cur.style.transform = ''; cur = null; }
      if (!el) return;
      cur = el;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(700px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) translateZ(0)`;
    }, { passive: true });
  }
})();
