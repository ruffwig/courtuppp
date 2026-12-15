/* ════════════════════════════════════════════════════════
   CourtUp — QR codes (terrain, profil) : carte à télécharger / partager
   Chargé à la demande (need('qr')). Générateur : js/qrcode-lib.js (qrcode-generator, MIT), sans service externe.
   ════════════════════════════════════════════════════════ */
async function openQR({ title = 'CourtUp', sub = '', url, file = 'courtup-qr' } = {}) {
  await need('qrcode-lib');
  const qr = qrcode(0, 'Q'); qr.addData(url); qr.make();
  const n = qr.getModuleCount();
  const W = 1080, H = 1450, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a1204'); bg.addColorStop(.35, '#0b0b0b'); bg.addColorStop(1, '#1c0b03');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '900 italic 120px Inter, system-ui, sans-serif';
  const wC = c.measureText('Court').width, wU = c.measureText('Up').width, x0 = (W - wC - wU) / 2;
  c.textAlign = 'left'; c.fillText('Court', x0, 170); c.fillStyle = '#FF6A00'; c.fillText('Up', x0 + wC, 170);
  c.textAlign = 'center'; c.fillStyle = '#fff';
  let fs = 84; c.font = `800 ${fs}px Inter, system-ui, sans-serif`;
  while (c.measureText(title).width > W - 140 && fs > 40) { fs -= 4; c.font = `800 ${fs}px Inter, system-ui, sans-serif`; }
  c.fillText(title, W / 2, 330);
  const box = Math.floor(640 / n), S = box * n, pad = 50, card = S + pad * 2, qx = (W - card) / 2, qy = 400;
  c.fillStyle = '#FF6A00'; c.beginPath(); c.roundRect(qx - 10, qy - 10, card + 20, card + 20, 56); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.roundRect(qx, qy, card, card, 46); c.fill();
  c.fillStyle = '#0b0b0b';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect(qx + pad + k * box, qy + pad + r * box, box, box);
  c.fillStyle = '#FF6A00'; c.font = '900 italic 64px Inter, system-ui, sans-serif'; c.fillText('SCANNE POUR JOUER', W / 2, qy + card + 110);
  c.fillStyle = '#d8d0c8'; c.font = '600 38px Inter, system-ui, sans-serif'; c.fillText(sub, W / 2, qy + card + 180);
  c.fillStyle = '#9a928a'; c.font = '500 32px Inter, system-ui, sans-serif'; c.fillText(location.host + location.pathname.replace(/\/$/, ''), W / 2, qy + card + 240);
  cv.style.cssText = 'width:100%;max-width:340px;height:auto;border-radius:20px;display:block;margin:4px auto 14px';
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'QR code : ' + title);
  const sh = sheet({ title: 'QR code', body: '<div id="qr-slot"></div><div class="hc-actions" style="margin-top:0"><button class="btn btn-ball" data-q="dl"><i class="fa-solid fa-download"></i> Télécharger</button><button class="btn btn-ghost" data-q="share"><i class="fa-solid fa-share-nodes"></i> Partager</button></div><p style="color:var(--muted);font-size:13px;text-align:center;margin:12px 0 4px">Imprime-le et colle-le sur le terrain, ou envoie-le à tes potes.</p>' });
  $('#qr-slot', sh.el).replaceWith(cv);
  const blob = () => new Promise(r => cv.toBlob(r, 'image/png'));
  sh.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const bl = await blob(), f = new File([bl], file + '.png', { type: 'image/png' });
    if (b.dataset.q === 'share' && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title, text: sub, url }); } catch (er) {} return; }
    if (b.dataset.q === 'share') { try { await navigator.clipboard.writeText(url); toast('Lien copié', '📋'); } catch (er) {} return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('QR enregistré', '✅');
  });
}
window.openQR = openQR;
