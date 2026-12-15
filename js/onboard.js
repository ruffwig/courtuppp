/* ════════════════════════════════════════════════════════
   CourtUp — accueil des nouveaux joueurs (premier lancement)
   4 étapes : ville · poste et niveau · terrains favoris · notifications
   ════════════════════════════════════════════════════════ */
function openOnboarding() {
  if (S.isGuest || $('.onb')) return;
  const me = S.me || {};
  const st = { step: 0, city: me.city || '', position: me.position || '', skill: me.skill || '', saved: new Set(me.savedCourts || []), center: S.coords ? { ...S.coords } : null };
  const el = document.createElement('section');
  el.className = 'onb'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Bienvenue sur CourtUp');
  $('#layers').appendChild(el);
  const close = () => { el.classList.remove('open'); setTimeout(() => el.remove(), 350); dropLayer(close); lsSet('cu_onb_' + S.uid, 1); };
  pushLayer(close);
  const STEPS = 4;
  const dots = () => `<div class="onb-dots">${Array.from({ length: STEPS }, (_, i) => `<i class="${i === st.step ? 'on' : i < st.step ? 'done' : ''}"></i>`).join('')}</div>`;
  const chips = (list, val, key) => `<div class="onb-chips">${list.map(x => `<button class="chip ${val === x ? 'active' : ''}" data-set="${esc(key)}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
  const nearCourts = () => {
    const c = st.center; if (!c) return [];
    return S.courts.map(t => [distM(c.lat, c.lng, t.lat, t.lng), t]).filter(([d]) => d < 8000).sort((a, b) => a[0] - b[0]).slice(0, 6);
  };
  function draw() {
    let body = '';
    if (st.step === 0) body = `
      <div class="onb-hero"><svg viewBox="0 0 64 64"><use href="#ball"/></svg></div>
      <h1>Bienvenue, ${esc((S.name || '').split(' ')[0])}</h1>
      <p>Quelques réglages pour trouver les terrains et les joueurs autour de toi.</p>
      <label class="field"><span>Ta ville</span><input id="onb-city" value="${esc(st.city)}" placeholder="Montpellier, Lyon, Lille…" autocomplete="off"></label>
      <div class="rn-sugg" id="onb-sugg"></div>
      <button class="btn btn-ghost btn-block" data-onb="locate"><i class="fa-solid fa-location-crosshairs"></i> Me localiser</button>`;
    if (st.step === 1) body = `
      <h1>Ton jeu</h1><p>Pour te proposer des matchs à ton niveau.</p>
      <div class="onb-label">Poste</div>${chips(POSITIONS, st.position, 'position')}
      <div class="onb-label">Niveau</div>${chips(SKILLS, st.skill, 'skill')}`;
    if (st.step === 2) {
      const list = nearCourts();
      body = `<h1>Tes terrains</h1><p>Ajoute tes terrains habituels en favoris : tu verras qui y joue.</p>
        <div class="onb-courts">${list.length ? list.map(([d, t]) => `<button class="onb-court ${st.saved.has(t.id) ? 'on' : ''}" data-court="${esc(t.id)}">
          <img src="${esc(courtImg(t))}" alt="" loading="lazy" data-fb="court"><div><b>${esc(t.name || 'Terrain')}</b><small>${fmtDist(d)} · ${esc(t.type || 'Extérieur')}</small></div>
          <i class="fa-${st.saved.has(t.id) ? 'solid' : 'regular'} fa-heart"></i></button>`).join('')
          : `<div class="empty" style="padding:30px 10px"><b>Aucun terrain trouvé autour</b>Tu pourras en ajouter depuis l'onglet Terrains.</div>`}</div>`;
    }
    if (st.step === 3) body = `
      <div class="onb-hero"><i class="fa-solid fa-bell"></i></div>
      <h1>Reste dans le jeu</h1><p>Sois prévenu quand un ami publie, quand un match se remplit ou quand quelqu'un t'écrit.</p>
      <button class="btn btn-ghost btn-block" data-onb="notif" ${'Notification' in window && Notification.permission === 'granted' ? 'disabled' : ''}><i class="fa-regular fa-bell"></i> ${'Notification' in window && Notification.permission === 'granted' ? 'Notifications activées' : 'Activer les notifications'}</button>
      <button class="btn btn-ghost btn-block" data-onb="invite" style="margin-top:10px"><i class="fa-solid fa-user-plus"></i> Inviter un pote</button>
      ${typeof canInstall === 'function' && canInstall() ? `<button class="btn btn-ghost btn-block" data-onb="install" style="margin-top:10px"><i class="fa-solid fa-mobile-screen"></i> Installer l'app sur mon téléphone</button>` : ''}`;
    el.innerHTML = `<div class="onb-card">
      <div class="onb-top">${dots()}<button class="link-btn" data-onb="skip">Passer</button></div>
      <div class="onb-body" key="${st.step}">${body}</div>
      <div class="onb-foot">${st.step ? '<button class="btn btn-ghost" data-onb="back" style="flex:0 0 auto"><i class="fa-solid fa-chevron-left"></i></button>' : ''}
        <button class="btn btn-ball" data-onb="next" style="flex:1">${st.step === STEPS - 1 ? "C'est parti" : 'Continuer'}</button></div></div>`;
    const inp = $('#onb-city', el);
    if (inp) inp.addEventListener('input', debounce(async () => {
      st.city = inp.value.trim(); const q = st.city;
      if (q.length < 2) { $('#onb-sugg', el).innerHTML = ''; return; }
      try {
        const r = await (await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&fields=nom,centre,departement&boost=population&limit=4`)).json();
        $('#onb-sugg', el).innerHTML = r.map(c => `<button class="rn-s" data-city="${esc(c.nom)}" data-lat="${c.centre.coordinates[1]}" data-lng="${c.centre.coordinates[0]}"><b>${esc(c.nom)}</b><small>${esc(c.departement ? c.departement.nom : '')}</small></button>`).join('');
      } catch (e) {}
    }, 250));
  }
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-onb],[data-set],[data-court],[data-city]'); if (!b) return;
    if (b.dataset.set) { st[b.dataset.set] = b.dataset.v; $$(`[data-set="${b.dataset.set}"]`, el).forEach(x => x.classList.toggle('active', x === b)); return; }
    if (b.dataset.city) {
      st.city = b.dataset.city; st.center = { lat: +b.dataset.lat, lng: +b.dataset.lng };
      $('#onb-city', el).value = st.city; $('#onb-sugg', el).innerHTML = '';
      loadCourtsAround(st.center.lat, st.center.lng, .12).catch(() => {});
      return;
    }
    if (b.dataset.court) {
      const id = b.dataset.court; st.saved.has(id) ? st.saved.delete(id) : st.saved.add(id);
      b.classList.toggle('on'); b.querySelector('i').className = `fa-${st.saved.has(id) ? 'solid' : 'regular'} fa-heart`; haptic(8); return;
    }
    const k = b.dataset.onb;
    if (k === 'skip') return close();
    if (k === 'back') { st.step--; return draw(); }
    if (k === 'locate') {
      btnBusy(b, true, 'Localisation…');
      navigator.geolocation.getCurrentPosition(async pos => {
        st.center = { lat: pos.coords.latitude, lng: pos.coords.longitude }; S.coords = { ...st.center };
        try { const r = await (await fetch(`https://geo.api.gouv.fr/communes?lat=${st.center.lat}&lon=${st.center.lng}&fields=nom`)).json(); if (r[0]) { st.city = r[0].nom; $('#onb-city', el) && ($('#onb-city', el).value = st.city); } } catch (_) {}
        loadCourtsAround(st.center.lat, st.center.lng, .12).catch(() => {}); if (typeof startGeo === 'function') startGeo();
        btnBusy(b, false); b.innerHTML = '<i class="fa-solid fa-check"></i> Position trouvée';
      }, () => { btnBusy(b, false); toast('Localisation refusée : indique ta ville', '📍'); }, { enableHighAccuracy: false, timeout: 12000 });
      return;
    }
    if (k === 'notif') { try { const p = await Notification.requestPermission(); if (p === 'granted') { b.disabled = true; b.innerHTML = '<i class="fa-solid fa-check"></i> Notifications activées'; } } catch (_) {} return; }
    if (k === 'install') return A.installApp();
    if (k === 'invite') return A.inviteFriends();
    if (k === 'next') {
      if (st.step === 0 && st.city && !st.center) {
        try { const r = await (await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(st.city)}&fields=nom,centre&boost=population&limit=1`)).json(); if (r[0]) { st.center = { lat: r[0].centre.coordinates[1], lng: r[0].centre.coordinates[0] }; await loadCourtsAround(st.center.lat, st.center.lng, .12).catch(() => {}); } } catch (_) {}
      }
      if (st.step === 1 && st.center) await loadCourtsAround(st.center.lat, st.center.lng, .12).catch(() => {});
      if (st.step < STEPS - 1) { st.step++; return draw(); }
      btnBusy(b, true, 'Enregistrement…');
      const data = { onboarded: true, savedCourts: [...st.saved] };
      if (st.center) lsSet('cu_center', st.center);
      if (st.city) data.city = st.city.slice(0, 40);
      if (st.position) data.position = st.position;
      if (st.skill) data.skill = st.skill;
      try {
        await db.collection('players').doc(S.uid).set(data, { merge: true });
        Object.assign(S.me, data);
        addXP(25, 'Profil complété');
        close(); toast('Tout est prêt, bon jeu !', '🏀');
        if (typeof renderMyProfile === 'function' && S.view === 'profile') renderMyProfile();
      } catch (err) { btnBusy(b, false); toastErr('Enregistrement impossible', err); }
    }
  });
  draw();
  requestAnimationFrame(() => el.classList.add('open'));
}
window.openOnboarding = openOnboarding;
