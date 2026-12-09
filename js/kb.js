/* CourtUp — clavier du téléphone
   Le navigateur ne déplace plus toute l'app quand le clavier s'ouvre : on mesure la place prise par le clavier
   (visualViewport) et on remonte seulement ce qui doit l'être (barre d'écriture, fenêtres, éditeur).
   • --kb : hauteur du clavier en px (0 quand il est fermé) · body.kb-open quand il est ouvert
   • iPhone : la page est remise en place si Safari tente de la faire défiler
   • Android : la meta « interactive-widget=resizes-content » redimensionne l'app, on masque juste la barre du bas */
(function () {
  const vv = window.visualViewport, root = document.documentElement;
  let lastKb = -1, baseH = innerHeight, baseW = innerWidth;
  const isField = el => el && (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select') || el.isContentEditable);
  function update() {
    if (innerWidth !== baseW) { baseW = innerWidth; baseH = innerHeight; }        // rotation de l'écran
    if (!isField(document.activeElement)) baseH = Math.max(baseH, innerHeight);
    const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    const resized = baseH - innerHeight > 140;                                    // Android : l'app a été redimensionnée
    const open = (kb > 80 || resized) && isField(document.activeElement);
    const k = open ? kb : 0;
    if (k !== lastKb) {
      lastKb = k; root.style.setProperty('--kb', k + 'px');
      // garde le bas des discussions visible
      $$('.chat.open .chat-body, .comments-list').forEach(b => { if (b.scrollHeight - b.scrollTop - b.clientHeight < 260 + k) requestAnimationFrame(() => b.scrollTop = b.scrollHeight); });
    }
    document.body.classList.toggle('kb-open', open);
    if (vv) root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
    if (scrollY || root.scrollTop) scrollTo(0, 0);                               // l'app ne bouge pas
  }
  if (vv) { vv.addEventListener('resize', update); vv.addEventListener('scroll', update); }
  addEventListener('resize', update);
  addEventListener('scroll', () => { if (scrollY) scrollTo(0, 0); }, { passive: true });
  document.addEventListener('focusin', e => { if (isField(e.target)) { update(); setTimeout(update, 120); setTimeout(update, 400); } });
  document.addEventListener('focusout', () => setTimeout(update, 80));
  update();
})();
