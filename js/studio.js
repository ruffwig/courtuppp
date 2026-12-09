/* CourtUp — Studio : éditeur de stories et de shorts avant publication (façon Instagram)
   Textes (5 polices, couleurs, fond), autocollants (emoji, lieu, heure, hashtag, mention, cote), musique
   (titres du moment et recherche via les extraits officiels Apple Music, sons CourtUp, son importé), filtres
   (glisser à gauche/droite), dessin (stylo, marqueur, néon, gomme), coupe de la vidéo et son d'origine.
   Gestes : glisser pour déplacer, pincer pour agrandir/tourner, glisser vers la poubelle pour supprimer,
   toucher un texte pour le modifier. Chargé à la demande : need('studio'). */
(function () {
  const COLORS = ['#ffffff', '#000000', '#FF6A00', '#FF3B30', '#FF2D55', '#FFD60A', '#30D158', '#0A84FF', '#5E5CE6', '#BF5AF2', '#8E8E93', '#A2845E'];
  const EMOJIS = '🏀 🔥 💪 🏆 ⛹️ 🎯 👟 🥇 💯 😤 🤝 🙌 😎 🤯 😂 ❤️ 👀 ⚡ 🚀 🎉 🧊 🌆 🌙 ☀️ 🎧 📍 🗓️ ✅ ❌ 🐐 👑 💥 🫡 🥶 🤩 🙏 😅 💸 🏙️ 🌴'.split(' ');
  const fmtT = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const uid = () => Math.random().toString(36).slice(2, 9);

  /* ── recherche musicale : extraits officiels de 30 s (API publique iTunes, JSONP) ── */
  function jsonp(url) {
    return new Promise((res, rej) => {
      const cb = '__cuj' + uid(), s = document.createElement('script');
      const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
      const t = setTimeout(() => { done(); rej(new Error('délai dépassé')); }, 9000);
      window[cb] = d => { done(); res(d); };
      s.onerror = () => { done(); rej(new Error('réseau')); };
      s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
      document.head.appendChild(s);
    });
  }
  const mapTrack = r => r && r.previewUrl ? {
    kind: 'itunes', id: String(r.trackId), title: r.trackName || r.collectionName || 'Titre', artist: r.artistName || '',
    art: (r.artworkUrl100 || '').replace('100x100bb', '300x300bb'), url: r.previewUrl, link: r.trackViewUrl || '', explicit: r.trackExplicitness === 'explicit'
  } : null;
  async function searchMusic(q) {
    const d = await jsonp(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=fr&media=music&entity=song&limit=30`);
    return (d.results || []).map(mapTrack).filter(Boolean);
  }
  let trendCache = null;
  async function trending() {
    if (trendCache) return trendCache;
    try {
      const r = await fetch('https://rss.applemarketingtools.com/api/v2/fr/music/most-played/40/songs.json');
      const ids = (await r.json()).feed.results.map(x => x.id).slice(0, 40);
      const d = await jsonp(`https://itunes.apple.com/lookup?id=${ids.join(',')}&country=fr&entity=song`);
      trendCache = (d.results || []).map(mapTrack).filter(Boolean);
      if (trendCache.length) return trendCache;
    } catch (e) {}
    trendCache = await searchMusic('rap français 2026').catch(() => []);
    return trendCache;
  }

  /* ════════════════════════════════════════════════════════════ */
  window.openStudio = async function (opts) {
    const mode = opts.mode; // 'story' | 'short'
    const file = opts.file || null;
    const kind = !file ? 'bg' : (file.type || '').startsWith('video') || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(file.name || '') ? 'video' : 'image';
    const MAXLEN = mode === 'short' ? 180 : 30;
    try { await need('beats'); } catch (e) {}
    const E = { filter: 'none', items: [], music: null, mute: false, trim: null, bg: kind === 'bg' ? FX_BGS[0] : undefined };
    let musicFile = null, drawStrokes = [], vidDur = 0;
    const local = file ? URL.createObjectURL(file) : '';
    const el = document.createElement('div');
    el.className = 'studio';
    el.innerHTML = `
      <div class="st-stagewrap"><div class="fx-stage st-stage" id="st-stage">
        <div class="st-scene" id="st-scene"></div>
        <canvas class="st-draw" id="st-draw"></canvas>
        <div class="fx-items st-items" id="st-items"></div>
        <div class="st-guide v"></div><div class="st-guide h"></div>
        <div class="st-fname" id="st-fname"></div>
      </div></div>
      <div class="st-top">
        <button class="st-round" data-s="close" aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button>
        <div class="st-tools">
          <button data-s="text" aria-label="Texte"><b>Aa</b><span>Texte</span></button>
          <button data-s="stickers" aria-label="Autocollants"><i class="fa-solid fa-note-sticky"></i><span>Autocollants</span></button>
          <button data-s="music" aria-label="Musique"><i class="fa-solid fa-music"></i><span>Musique</span></button>
          <button data-s="filters" aria-label="Filtres"><i class="fa-solid fa-wand-magic-sparkles"></i><span>Filtres</span></button>
          <button data-s="draw" aria-label="Dessiner"><i class="fa-solid fa-pen-nib"></i><span>Dessin</span></button>
          ${kind === 'video' ? `<button data-s="trim" aria-label="Couper"><i class="fa-solid fa-scissors"></i><span>Couper</span></button>
          <button data-s="sound" aria-label="Son d'origine"><i class="fa-solid fa-volume-high"></i><span>Son</span></button>` : ''}
          ${kind === 'bg' ? `<button data-s="bgnext" aria-label="Changer le fond"><i class="fa-solid fa-palette"></i><span>Fond</span></button>` : ''}
        </div>
      </div>
      <div class="st-trash" id="st-trash"><i class="fa-solid fa-trash"></i></div>
      <div class="st-bottom">
        <div class="st-strip hidden" id="st-strip"></div>
        <div class="st-bar">
          ${mode === 'story' ? `<span class="st-who">${avatar(S.name, S.avatar, S.uid)}<small>Visible 24 h</small></span>` : `<span class="st-who"><small id="st-len"></small></span>`}
          <button class="st-go" data-s="publish">${mode === 'story' ? 'Ta story' : 'Suivant'} <i class="fa-solid fa-chevron-right"></i></button>
        </div>
      </div>
      <div class="st-panel hidden" id="st-panel"></div>
      <div class="st-busy hidden" id="st-busy"><div class="st-ring"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle id="st-ringv" cx="22" cy="22" r="19"/></svg><b id="st-pct">0 %</b></div><span>Publication…</span></div>`;
    $('#layers').appendChild(el);
    document.body.classList.add('in-studio');
    const $q = s => el.querySelector(s);
    const stage = $q('#st-stage'), itemsEl = $q('#st-items'), scene = $q('#st-scene');
    let audio = null, beat = null, closed = false;

    /* ── scène ── */
    const mediaHTML = kind === 'video' ? `<video src="${local}" autoplay loop playsinline ${E.mute ? 'muted' : ''}></video>` : kind === 'image' ? `<img src="${local}" alt="">` : '';
    function renderScene() {
      const v = scene.querySelector('video'); const t = v ? v.currentTime : 0;
      if (!v) scene.innerHTML = fxStageInner({ ...E, items: [] }, mediaHTML).replace('<div class="fx-items"></div>', '');
      else { const m = scene.querySelector('.fx-media'); m.setAttribute('style', fxFilterStyle(E.filter)); scene.querySelector('.fx-ov') && scene.querySelector('.fx-ov').remove(); m.insertAdjacentHTML('afterend', fxOverlayHTML(E.filter)); }
      const nv = scene.querySelector('video');
      if (nv && !v) {
        nv.muted = true; nv.play().catch(() => {});
        nv.addEventListener('loadedmetadata', () => {
          vidDur = nv.duration || 0;
          if (!E.trim) E.trim = { a: 0, b: Math.min(vidDur, MAXLEN) };
          updLen(); setTimeout(() => { nv.muted = E.mute; }, 50);
        }, { once: true });
        nv.addEventListener('timeupdate', () => { if (E.trim && nv.currentTime >= E.trim.b - .05) nv.currentTime = E.trim.a; });
      } else if (v) v.currentTime = t;
    }
    const updLen = () => { const l = $q('#st-len'); if (l && E.trim) l.textContent = `${fmtT(E.trim.b - E.trim.a)} · ${mode === 'short' ? 'Short' : 'Story'}`; };
    renderScene();
    if (kind === 'bg') stage.style.background = E.bg;

    /* ── éléments posés ── */
    function renderItems() { itemsEl.innerHTML = E.items.map((it, i) => fxItemHTML(it, E, i)).join(''); }
    function styleItem(i) {
      const n = itemsEl.querySelector(`[data-i="${i}"]`), it = E.items[i]; if (!n || !it) return;
      n.style.left = it.x * 100 + '%'; n.style.top = it.y * 100 + '%'; n.style.setProperty('--s', it.s); n.style.setProperty('--r', it.r + 'deg');
    }
    const addItem = it => { E.items.push({ x: .5, y: .45, s: 1, r: 0, ...it }); renderItems(); return E.items.length - 1; };

    /* ── gestes : déplacer, pincer/tourner, poubelle, aimant au centre, glisser pour les filtres ── */
    const ptrs = new Map(); let g = null, swipe = null, drawing = false;
    const trash = $q('#st-trash');
    stage.addEventListener('pointerdown', e => {
      if (drawing || el.querySelector('.st-texted')) return;
      e.preventDefault();                                   // pas de glisser-déposer natif de l'image
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      const n = e.target.closest('.fx-it');
      if (ptrs.size === 1) {
        if (n) { const i = +n.dataset.i; g = { i, it0: { ...E.items[i] }, p0: { x: e.clientX, y: e.clientY }, t0: Date.now(), moved: false }; E.items.push(E.items.splice(i, 1)[0]); renderItems(); g.i = E.items.length - 1; }
        else swipe = { x: e.clientX, y: e.clientY, t: Date.now() };
      } else if (ptrs.size === 2 && g) {
        const [a, b] = [...ptrs.values()];
        g.pin = { d: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x), s0: E.items[g.i].s, r0: E.items[g.i].r, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, x0: E.items[g.i].x, y0: E.items[g.i].y };
        g.moved = true;
      }
    });
    stage.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!g) return;
      const R = stage.getBoundingClientRect(), it = E.items[g.i];
      if (g.pin && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        it.s = Math.min(8, Math.max(.25, g.pin.s0 * Math.hypot(b.x - a.x, b.y - a.y) / g.pin.d));
        it.r = g.pin.r0 + (Math.atan2(b.y - a.y, b.x - a.x) - g.pin.ang) * 180 / Math.PI;
        it.x = g.pin.x0 + ((a.x + b.x) / 2 - g.pin.mx) / R.width; it.y = g.pin.y0 + ((a.y + b.y) / 2 - g.pin.my) / R.height;
      } else {
        const dx = e.clientX - g.p0.x, dy = e.clientY - g.p0.y;
        if (Math.hypot(dx, dy) > 6) g.moved = true;
        if (!g.moved) return;
        it.x = g.it0.x + dx / R.width; it.y = g.it0.y + dy / R.height;
        // aimant au centre
        const sv = Math.abs(it.x - .5) < .02, shz = Math.abs(it.y - .5) < .015;
        if (sv) it.x = .5; if (shz) it.y = .5;
        stage.classList.toggle('gv', sv); stage.classList.toggle('gh', shz);
        el.classList.add('dragging');
        const T = trash.getBoundingClientRect();
        g.over = e.clientY > T.top - 30 && Math.abs(e.clientX - (T.left + T.width / 2)) < 70;
        trash.classList.toggle('over', g.over);
        itemsEl.querySelector(`[data-i="${g.i}"]`)?.classList.toggle('dying', g.over);
        if (g.over && !g.buzz) { g.buzz = 1; haptic(12); } else if (!g.over) g.buzz = 0;
      }
      styleItem(g.i);
    });
    const endPtr = e => {
      if (!ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
      if (g && ptrs.size === 0) {
        const it = E.items[g.i];
        if (g.over) { E.items.splice(g.i, 1); renderItems(); haptic(20); }
        else if (!g.moved && Date.now() - g.t0 < 350) tapItem(g.i);
        g = null; el.classList.remove('dragging'); trash.classList.remove('over'); stage.classList.remove('gv', 'gh');
      } else if (g && g.pin && ptrs.size === 1) { const [a] = [...ptrs.values()]; g.pin = null; g.p0 = a; g.it0 = { ...E.items[g.i] }; }
      if (swipe && e.type === 'pointercancel') swipe = null;
      if (swipe && ptrs.size === 0) {
        const dx = p.x - swipe.x, dy = p.y - swipe.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { const i = FX_FILTERS.findIndex(f => f.id === E.filter); setFilter(FX_FILTERS[(i + (dx < 0 ? 1 : -1) + FX_FILTERS.length) % FX_FILTERS.length].id, true); }
        else if (Math.hypot(dx, dy) < 8 && Date.now() - swipe.t < 300 && !$q('#st-panel:not(.hidden)')) openText();
        swipe = null;
      }
    };
    stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
    stage.addEventListener('wheel', e => {
      const n = e.target.closest('.fx-it'); if (!n) return; e.preventDefault();
      const it = E.items[+n.dataset.i]; if (e.shiftKey) it.r += e.deltaY * .2; else it.s = Math.min(8, Math.max(.25, it.s * (1 - e.deltaY * .0015)));
      styleItem(+n.dataset.i);
    }, { passive: false });
    function tapItem(i) {
      const it = E.items[i];
      if (it.k === 'text') openText(i);
      else if (it.k === 'music' || it.k === 'tag') { it.v = ((it.v | 0) + 1) % 3; renderItems(); }
    }

    /* ── filtres ── */
    let fnTO = null;
    function setFilter(id, announce) {
      E.filter = id; renderScene();
      $$('#st-strip [data-f]', el).forEach(b => b.classList.toggle('on', b.dataset.f === id));
      if (announce) { const n = $q('#st-fname'); n.textContent = FX_FILTER[id].name; n.classList.remove('show'); void n.offsetWidth; n.classList.add('show'); clearTimeout(fnTO); fnTO = setTimeout(() => n.classList.remove('show'), 900); haptic(6); }
    }
    function toggleStrip() {
      const s = $q('#st-strip');
      if (!s.childElementCount) {
        const thumb = kind === 'image' ? `<img src="${local}" alt="">` : kind === 'video' ? `<canvas></canvas>` : `<i style="background:${E.bg}"></i>`;
        s.innerHTML = FX_FILTERS.map(f => `<button data-f="${esc(f.id)}" class="${f.id === E.filter ? 'on' : ''}"><span style="${f.css ? `filter:${f.css}` : ''}">${thumb}${f.ov ? `<em style="background:${f.ov};mix-blend-mode:${f.blend}"></em>` : ''}</span><small>${f.name}</small></button>`).join('');
        if (kind === 'video') { const v = scene.querySelector('video'); $$('canvas', s).forEach(c => { c.width = 90; c.height = 160; const x = c.getContext('2d'); const draw = () => { try { const r = Math.max(90 / v.videoWidth, 160 / v.videoHeight); x.drawImage(v, (90 - v.videoWidth * r) / 2, (160 - v.videoHeight * r) / 2, v.videoWidth * r, v.videoHeight * r); } catch (e) {} }; v.readyState >= 2 ? draw() : v.addEventListener('loadeddata', draw, { once: true }); }); }
        s.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) setFilter(b.dataset.f, true); });
      }
      s.classList.toggle('hidden');
    }

    /* ── panneau générique ── */
    let panel = $q('#st-panel');
    let panelClose = null;
    // chaque panneau repart d'un élément neuf : les écouteurs du panneau précédent disparaissent avec lui
    const freshPanel = () => { const n = panel.cloneNode(false); panel.replaceWith(n); panel = n; return n; };
    function openPanel(html, cls = '', onClose) {
      if (panelClose) { const f = panelClose; panelClose = null; f(); }
      freshPanel();
      panel.className = 'st-panel ' + cls; panel.innerHTML = html; panelClose = onClose || null;
      el.classList.add('panel-open');
      return panel;
    }
    function closePanel() { if (panelClose) { const f = panelClose; panelClose = null; f(); } freshPanel(); panel.className = 'st-panel hidden'; panel.innerHTML = ''; el.classList.remove('panel-open'); }

    /* ── texte ── */
    function openText(i) {
      if (el.querySelector('.st-texted')) return;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const editing = i != null;
      const it = editing ? E.items[i] : { k: 'text', t: '', font: 'classic', color: '#ffffff', bgm: 'none', align: 'center', x: .5, y: .42, s: 1, r: 0 };
      if (editing) itemsEl.querySelector(`[data-i="${i}"]`)?.classList.add('editing');
      const ov = document.createElement('div'); ov.className = 'st-texted';
      ov.style.setProperty('--stw', stage.getBoundingClientRect().width + 'px');
      ov.innerHTML = `<div class="st-tx-top"><button class="st-round" data-t="align" aria-label="Alignement"><i class="fa-solid fa-align-center"></i></button>
          <button class="st-round" data-t="bgm" aria-label="Fond du texte"><b class="st-abox">A</b></button>
          <button class="st-done" data-t="ok">OK</button></div>
        <div class="st-tx-mid"><div class="fx-stage st-tx-stage"><div class="fx-it fx-text" id="st-tx"><span contenteditable="plaintext-only" spellcheck="false" id="st-tx-in"></span></div></div></div>
        <div class="st-tx-bottom">
          <div class="st-colors">${COLORS.map(c => `<button data-c="${c}" style="--c:${c}" aria-label="Couleur ${c}"></button>`).join('')}</div>
          <div class="st-fonts">${Object.entries(FX_FONTS).map(([k, n]) => `<button data-font="${k}" class="f-${k}">${n}</button>`).join('')}</div>
        </div>`;
      el.appendChild(ov);
      const box = $('#st-tx', ov), inp = $('#st-tx-in', ov);
      if (inp.contentEditable !== 'plaintext-only') inp.contentEditable = 'true';
      inp.textContent = it.t;
      const paint = () => {
        const c = fxColor(it.color);
        box.className = `fx-it fx-text f-${it.font} b-${it.bgm} a-${it.align}${fxLight(c) ? ' lt' : ''}`; box.style.setProperty('--c', c);
        $$('[data-font]', ov).forEach(b => b.classList.toggle('on', b.dataset.font === it.font));
        $$('[data-c]', ov).forEach(b => b.classList.toggle('on', b.dataset.c === it.color));
        $('[data-t="align"] i', ov).className = 'fa-solid fa-align-' + it.align;
        $('.st-abox', ov).className = 'st-abox m-' + it.bgm;
      };
      paint();
      // focus immédiat (dans le geste de l'utilisateur) : sinon l'iPhone n'ouvre pas le clavier
      inp.focus(); try { const r = document.createRange(); r.selectNodeContents(inp); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch (e) {}
      ov.addEventListener('pointerdown', e => { if (!e.target.closest('button,#st-tx-in')) e.preventDefault(); });
      ov.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) { if (!e.target.closest('#st-tx')) done(); return; }
        if (b.dataset.c) it.color = b.dataset.c;
        if (b.dataset.font) it.font = b.dataset.font;
        if (b.dataset.t === 'align') it.align = { center: 'left', left: 'right', right: 'center' }[it.align];
        if (b.dataset.t === 'bgm') it.bgm = { none: 'box', box: 'soft', soft: 'none' }[it.bgm];
        if (b.dataset.t === 'ok') return done();
        paint(); inp.focus();
      });
      function done() {
        box.className = 'fx-it';                                   // sans la police « Fort » en majuscules
        it.t = inp.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 300);
        ov.remove();
        if (!editing && it.t) addItem(it);
        else if (editing && !it.t) { E.items.splice(i, 1); renderItems(); }
        else renderItems();
        if (it.t && isOffensive(it.t)) toast('Ce texte contient un mot interdit : il sera refusé à la publication', '🤖', 'err');
      }
    }

    /* ── autocollants ── */
    function openStickers() {
      const p = openPanel(`<div class="st-ph"><b>Autocollants</b><button class="st-x" data-p="close"><i class="fa-solid fa-xmark"></i></button></div>
        <div class="st-tagrow">
          <button data-tag="loc"><i class="fa-solid fa-location-dot"></i> Lieu</button>
          <button data-tag="time"><i class="fa-solid fa-clock"></i> ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</button>
          <button data-tag="date"><i class="fa-solid fa-calendar"></i> Date</button>
          <button data-tag="hash"><i class="fa-solid fa-hashtag"></i> Hashtag</button>
          <button data-tag="mention"><i class="fa-solid fa-at"></i> Mention</button>
          ${typeof eloLabel === 'function' ? `<button data-tag="elo"><i class="fa-solid fa-ranking-star"></i> Ma cote</button>` : ''}
        </div>
        <div class="st-ask hidden" id="st-ask"><input id="st-ask-in" maxlength="40" autocomplete="off"><button class="btn btn-ball btn-sm" data-p="ask">Ajouter</button><div class="st-sugg" id="st-sugg"></div></div>
        <div class="st-emojis">${EMOJIS.map(x => `<button data-e="${x}">${x}</button>`).join('')}</div>`, 'st-sheet');
      let askKind = null;
      const ask = (k, ph, pre) => {
        askKind = k; const a = $('#st-ask', p); a.classList.remove('hidden');
        const i = $('#st-ask-in', a); i.placeholder = ph; i.value = pre || ''; i.focus();
        if (k === 'loc') suggestCourts('');
      };
      const suggestCourts = q => {
        const c = homeCenter(), d = t => (t.lat - c.lat) ** 2 + ((t.lng - c.lng) * Math.cos(c.lat * Math.PI / 180)) ** 2;
        const list = (S.courts || []).filter(t => !q || (t.name || '').toLowerCase().includes(q.toLowerCase())).sort((a, b) => d(a) - d(b)).slice(0, 6);
        $('#st-sugg', p).innerHTML = list.map(t => `<button data-sug="${esc(t.name)}"><i class="fa-solid fa-basketball"></i> ${esc(t.name)}</button>`).join('');
      };
      $('#st-ask-in', p).addEventListener('input', e => { if (askKind === 'loc') suggestCourts(e.target.value); });
      $('#st-ask-in', p).addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-p="ask"]', p).click(); });
      p.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p === 'close') return closePanel();
        if (b.dataset.e) { addItem({ k: 'emoji', t: b.dataset.e, y: .35 + Math.random() * .2, x: .3 + Math.random() * .4 }); closePanel(); }
        const t = b.dataset.tag;
        if (t === 'time') { addItem({ k: 'tag', style: 'time', t: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }); closePanel(); }
        if (t === 'date') { addItem({ k: 'tag', style: 'date', t: new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) }); closePanel(); }
        if (t === 'elo') { addItem({ k: 'tag', style: 'elo', t: eloLabel(S.uid).replace(/^\S+\s/, '') }); closePanel(); }
        if (t === 'loc') ask('loc', 'Nom du terrain ou de la ville');
        if (t === 'hash') ask('hash', 'streetball');
        if (t === 'mention') ask('mention', 'pseudo du joueur');
        if (b.dataset.sug) { $('#st-ask-in', p).value = b.dataset.sug; $('[data-p="ask"]', p).click(); }
        if (b.dataset.p === 'ask') {
          let v = $('#st-ask-in', p).value.trim().replace(/^[#@]/, ''); if (!v) return;
          if (isOffensive(v)) return toast('Mot interdit', '🤖', 'err');
          if (askKind === 'hash') v = v.replace(/\s+/g, '');
          addItem({ k: 'tag', style: askKind, t: askKind === 'hash' ? '#' + v : askKind === 'mention' ? '@' + v : v });
          closePanel();
        }
      });
    }

    /* ── musique ── */
    function stopAudio() { if (audio) { audio.pause(); audio.src = ''; audio = null; } if (beat) { beat.stop(); beat = null; } $$('.st-song.playing', el).forEach(x => x.classList.remove('playing')); }
    function playTrack(m, fromStart) {
      stopAudio();
      if (m.kind === 'beat') { beat = playBeat(m.id, .8); return; }
      audio = new Audio(m.url || m.localUrl); audio.preload = 'auto';
      const st = fromStart ? 0 : (m.start || 0), len = m.len || 15;
      audio.currentTime = st;
      audio.addEventListener('loadedmetadata', () => { audio && (audio.currentTime = st); }, { once: true });
      audio.addEventListener('timeupdate', () => { if (audio && !fromStart && audio.currentTime > st + len) audio.currentTime = st; });
      audio.play().catch(() => {});
    }
    function songRow(m, i) {
      return `<button class="st-song" data-song="${i}">${m.art ? `<img src="${esc(m.art)}" alt="" loading="lazy">` : `<span class="st-art" style="--c:${m.color || 'var(--ball)'}"><i class="fa-solid fa-music"></i></span>`}
        <div><b>${esc(m.title)}${m.explicit ? ' <em class="st-e">E</em>' : ''}</b><small>${esc(m.artist || m.mood || '')}</small></div>
        <span class="st-play" data-play="${i}"><i class="fa-solid fa-play"></i></span></button>`;
    }
    function openMusic() {
      let list = [], tab = 'trend';
      const p = openPanel(`<div class="st-ph"><b>Musique</b><button class="st-x" data-p="close"><i class="fa-solid fa-xmark"></i></button></div>
        <label class="st-search"><i class="fa-solid fa-magnifying-glass"></i><input id="st-mq" placeholder="Rechercher un titre ou un artiste" autocomplete="off" enterkeyhint="search"></label>
        <div class="st-tabs"><button data-tab="trend" class="on">Pour toi</button><button data-tab="beats">Sons CourtUp</button><button data-tab="file">Importer</button></div>
        <div class="st-songs" id="st-songs"><div class="st-load"><i></i><i></i><i></i></div></div>
        <p class="st-credit">Extraits officiels de 30 s fournis par Apple Music. Toucher l'autocollant ouvre le titre.</p>`, 'st-sheet tall', stopAudio);
      const box = $('#st-songs', p);
      const show = (items, empty) => { list = items; box.innerHTML = items.length ? items.map(songRow).join('') : `<div class="st-empty">${empty}</div>`; };
      const loadTrend = () => { box.innerHTML = '<div class="st-load"><i></i><i></i><i></i></div>'; trending().then(r => tab === 'trend' && show(r, 'Musique indisponible pour le moment (connexion ?)')).catch(() => show([], 'Musique indisponible pour le moment')); };
      loadTrend();
      const doSearch = debounce(async q => {
        if (!q) return tab === 'trend' && loadTrend();
        tab = 'trend'; $$('[data-tab]', p).forEach(b => b.classList.toggle('on', b.dataset.tab === 'trend'));
        box.innerHTML = '<div class="st-load"><i></i><i></i><i></i></div>';
        try { show(await searchMusic(q), `Aucun titre pour « ${esc(q)} »`); } catch (e) { show([], 'Recherche impossible (connexion ?)'); }
      }, 350);
      $('#st-mq', p).addEventListener('input', e => doSearch(e.target.value.trim()));
      p.addEventListener('click', async e => {
        const b = e.target.closest('button,[data-play]'); if (!b) return;
        if (b.dataset.p === 'close') return closePanel();
        if (b.dataset.tab) {
          tab = b.dataset.tab; stopAudio();
          $$('[data-tab]', p).forEach(x => x.classList.toggle('on', x === b));
          if (tab === 'trend') loadTrend();
          if (tab === 'beats') show(BEATS.map(x => ({ kind: 'beat', id: x.id, title: x.title, artist: 'CourtUp Beats · ' + x.mood, color: x.color })), '');
          if (tab === 'file') {
            const [f] = await pickFile('audio/*'); if (!f) return;
            if (f.size > 15 * 1024 * 1024) return toast('Son trop lourd (15 Mo max)', '⚠️', 'err');
            musicFile = f;
            const m = { kind: 'file', title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60), artist: 'Son importé', localUrl: URL.createObjectURL(f), start: 0, len: 15 };
            return pickSegment(m);
          }
          return;
        }
        const pl = e.target.closest('[data-play]');
        if (pl) { e.stopPropagation(); const row = pl.closest('.st-song'), on = row.classList.contains('playing'); stopAudio(); if (!on) { playTrack(list[+pl.dataset.play], true); row.classList.add('playing'); } return; }
        if (b.dataset.song != null) { const m = list[+b.dataset.song]; stopAudio(); m.kind === 'beat' ? setMusic(m) : pickSegment({ ...m, start: 0, len: 15 }); }
      });
    }
    // choix du passage (15 s) dans l'extrait, avec une forme d'onde stylisée
    function pickSegment(m) {
      const total = m.kind === 'itunes' ? 30 : 0;
      const p = openPanel(`<div class="st-ph"><button class="st-x" data-p="back"><i class="fa-solid fa-chevron-left"></i></button><b>Choisis le passage</b><button class="st-done sm" data-p="ok">OK</button></div>
        <div class="st-seg-head">${m.art ? `<img src="${esc(m.art)}" alt="">` : `<span class="st-art"><i class="fa-solid fa-music"></i></span>`}<div><b>${esc(m.title)}</b><small>${esc(m.artist || '')}</small></div></div>
        <div class="st-wave" id="st-wave"><div class="st-win" id="st-win"></div>${[...Array(60)].map((_, i) => `<i style="height:${18 + Math.abs(Math.sin(i * 1.7 + m.title.length) * 60 + Math.sin(i * .45) * 20)}%"></i>`).join('')}</div>
        <div class="st-seg-t"><span id="st-seg-a">0:00</span><span>15 s</span></div>
        <div class="st-looks"><span>Style de l'autocollant</span><div><button data-look="0" class="on">Pochette</button><button data-look="1">Compact</button><button data-look="2">Texte</button></div></div>`, 'st-sheet', stopAudio);
      let dur = total || 30, look = 0;
      const win = $('#st-win', p), wave = $('#st-wave', p);
      const place = () => { const w = Math.min(1, 15 / dur); win.style.width = w * 100 + '%'; win.style.left = (m.start / dur) * 100 + '%'; $('#st-seg-a', p).textContent = fmtT(m.start); };
      const a = new Audio(m.url || m.localUrl); a.preload = 'metadata';
      a.addEventListener('loadedmetadata', () => { dur = a.duration || dur; place(); }, { once: true });
      place(); playTrack(m);
      let drag = null;
      wave.addEventListener('pointerdown', e => { drag = { x: e.clientX, s: m.start }; wave.setPointerCapture(e.pointerId); });
      wave.addEventListener('pointermove', e => { if (!drag) return; const R = wave.getBoundingClientRect(); m.start = Math.max(0, Math.min(Math.max(0, dur - 15), drag.s + (e.clientX - drag.x) / R.width * dur)); place(); });
      wave.addEventListener('pointerup', () => { if (drag) { drag = null; m.start = Math.round(m.start * 10) / 10; playTrack(m); } });
      p.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.look) { look = +b.dataset.look; $$('[data-look]', p).forEach(x => x.classList.toggle('on', x === b)); }
        if (b.dataset.p === 'back') { closePanel(); openMusic(); }
        if (b.dataset.p === 'ok') { setMusic(m, look); }
      });
    }
    function setMusic(m, look = 0) {
      E.music = { ...m, len: 15 };
      if (m.kind !== 'file') musicFile = null;
      const ex = E.items.findIndex(x => x.k === 'music');
      if (ex < 0) addItem({ k: 'music', x: .5, y: .72, s: 1, r: -3, v: look }); else { E.items[ex].v = look; renderItems(); }
      closePanel(); playTrack(E.music);
      $q('[data-s="music"]').classList.add('on');
    }

    /* ── dessin ── */
    const cv = $q('#st-draw'), ctx = cv.getContext('2d');
    let brush = { type: 'pen', color: '#ffffff', size: 8 }, cur = null, base = null;
    function sizeCanvas() { const R = stage.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(R.width * d)) { cv.width = Math.round(R.width * d); cv.height = Math.round(R.height * d); redraw(); } }
    function strokePath(c, st, W) {
      const pts = st.pts; if (!pts.length) return;
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = st.size * W / 360 * (st.type === 'marker' ? 2.6 : 1);
      c.globalCompositeOperation = st.type === 'eraser' ? 'destination-out' : 'source-over';
      c.globalAlpha = st.type === 'marker' ? .5 : 1;
      c.strokeStyle = st.type === 'neon' ? '#ffffff' : st.color;
      if (st.type === 'neon') { c.shadowColor = st.color; c.shadowBlur = st.size * W / 360 * 2.2; }
      c.beginPath(); c.moveTo(pts[0][0] * W, pts[0][1] * cv.height);
      for (let i = 1; i < pts.length - 1; i++) { const xc = (pts[i][0] + pts[i + 1][0]) / 2, yc = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0] * W, pts[i][1] * cv.height, xc * W, yc * cv.height); }
      if (pts.length > 1) c.lineTo(pts[pts.length - 1][0] * W, pts[pts.length - 1][1] * cv.height); else c.lineTo(pts[0][0] * W + .1, pts[0][1] * cv.height);
      c.stroke();
      if (st.type === 'neon') { c.shadowBlur = st.size * W / 360; c.stroke(); }
      c.restore();
    }
    function redraw() {
      if (!base) base = document.createElement('canvas');
      base.width = cv.width; base.height = cv.height;
      const b = base.getContext('2d'); drawStrokes.forEach(s => strokePath(b, s, cv.width));
      ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(base, 0, 0);
    }
    function openDraw() {
      sizeCanvas(); drawing = true; el.classList.add('drawing');
      const p = openPanel(`<div class="st-dr-top"><button class="st-round" data-d="undo" aria-label="Annuler le dernier trait"><i class="fa-solid fa-rotate-left"></i></button>
          <div class="st-brushes">${[['pen', 'fa-pen', 'Stylo'], ['marker', 'fa-highlighter', 'Marqueur'], ['neon', 'fa-wand-sparkles', 'Néon'], ['eraser', 'fa-eraser', 'Gomme']].map(([k, ic, n]) => `<button data-b="${k}" class="${brush.type === k ? 'on' : ''}" aria-label="${n}"><i class="fa-solid ${ic}"></i></button>`).join('')}</div>
          <button class="st-done" data-d="ok">OK</button></div>
        <div class="st-dr-bottom"><input type="range" min="2" max="40" value="${brush.size}" id="st-size" aria-label="Épaisseur">
          <div class="st-colors">${COLORS.map(c => `<button data-c="${c}" style="--c:${c}" class="${c === brush.color ? 'on' : ''}"></button>`).join('')}</div></div>`, 'st-drawui', () => { drawing = false; el.classList.remove('drawing'); });
      p.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.b) { brush.type = b.dataset.b; $$('[data-b]', p).forEach(x => x.classList.toggle('on', x === b)); }
        if (b.dataset.c) { brush.color = b.dataset.c; if (brush.type === 'eraser') brush.type = 'pen'; $$('[data-c]', p).forEach(x => x.classList.toggle('on', x === b)); $$('[data-b]', p).forEach(x => x.classList.toggle('on', x.dataset.b === brush.type)); }
        if (b.dataset.d === 'undo') { drawStrokes.pop(); redraw(); }
        if (b.dataset.d === 'ok') closePanel();
      });
      $('#st-size', p).addEventListener('input', e => brush.size = +e.target.value);
    }
    cv.addEventListener('pointerdown', e => {
      if (!drawing) return; e.preventDefault(); cv.setPointerCapture(e.pointerId);
      const R = cv.getBoundingClientRect(); cur = { ...brush, pts: [[(e.clientX - R.left) / R.width, (e.clientY - R.top) / R.height]] };
      el.classList.add('stroking');
    });
    cv.addEventListener('pointermove', e => {
      if (!cur) return; const R = cv.getBoundingClientRect();
      (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).forEach(ev => cur.pts.push([(ev.clientX - R.left) / R.width, (ev.clientY - R.top) / R.height]));
      ctx.clearRect(0, 0, cv.width, cv.height); if (base) ctx.drawImage(base, 0, 0);
      if (cur.type === 'eraser') { ctx.save(); strokePath(ctx, cur, cv.width); ctx.restore(); } else strokePath(ctx, cur, cv.width);
    });
    const endStroke = () => { if (!cur) return; drawStrokes.push(cur); cur = null; redraw(); el.classList.remove('stroking'); };
    cv.addEventListener('pointerup', endStroke); cv.addEventListener('pointercancel', endStroke);

    /* ── coupe de la vidéo ── */
    function openTrim() {
      const v = scene.querySelector('video'); if (!v || !vidDur) return toast('Vidéo en cours de chargement…', '⏳');
      const p = openPanel(`<div class="st-ph"><b>Couper la vidéo</b><span class="st-trim-l" id="st-tl"></span><button class="st-done sm" data-p="ok">OK</button></div>
        <div class="st-trim" id="st-trim"><div class="st-frames" id="st-frames"></div>
          <div class="st-sel" id="st-sel"><i class="h l"></i><i class="h r"></i></div><div class="st-head" id="st-head"></div></div>
        <p class="st-hint">${mode === 'short' ? '3 minutes maximum' : '30 secondes maximum pour une story'} · glisse les poignées</p>`, 'st-sheet');
      const tr = $('#st-trim', p), sel = $('#st-sel', p), head = $('#st-head', p);
      const paint = () => { sel.style.left = E.trim.a / vidDur * 100 + '%'; sel.style.width = (E.trim.b - E.trim.a) / vidDur * 100 + '%'; $('#st-tl', p).textContent = `${fmtT(E.trim.a)} – ${fmtT(E.trim.b)} · ${Math.round(E.trim.b - E.trim.a)} s`; updLen(); };
      paint();
      // vignettes
      (async () => {
        const fr = $('#st-frames', p), n = 8, tv = document.createElement('video'); tv.muted = true; tv.playsInline = true; tv.preload = 'auto'; tv.src = local;
        await new Promise(r => { tv.onloadeddata = r; tv.onerror = r; setTimeout(r, 4000); });
        for (let i = 0; i < n; i++) {
          if (closed || !fr.isConnected) return;
          await new Promise(r => { tv.onseeked = r; try { tv.currentTime = (i + .5) / n * vidDur; } catch (e) { r(); } setTimeout(r, 1500); });
          const c = document.createElement('canvas'); c.width = 54; c.height = 96;
          try { const k = Math.max(54 / tv.videoWidth, 96 / tv.videoHeight); c.getContext('2d').drawImage(tv, (54 - tv.videoWidth * k) / 2, (96 - tv.videoHeight * k) / 2, tv.videoWidth * k, tv.videoHeight * k); } catch (e) {}
          fr.appendChild(c);
        }
        tv.src = '';
      })();
      const tick = () => { if (!head.isConnected) return; head.style.left = v.currentTime / vidDur * 100 + '%'; requestAnimationFrame(tick); }; tick();
      let drag = null;
      tr.addEventListener('pointerdown', e => {
        const h = e.target.closest('.h'); const R = tr.getBoundingClientRect();
        drag = { side: h ? (h.classList.contains('l') ? 'a' : 'b') : 'm', x: e.clientX, a: E.trim.a, b: E.trim.b, w: R.width };
        tr.setPointerCapture(e.pointerId); v.pause();
      });
      tr.addEventListener('pointermove', e => {
        if (!drag) return; const dt = (e.clientX - drag.x) / drag.w * vidDur;
        if (drag.side === 'a') E.trim.a = Math.max(0, Math.min(drag.a + dt, E.trim.b - 1)), E.trim.a = Math.max(E.trim.a, E.trim.b - MAXLEN);
        if (drag.side === 'b') E.trim.b = Math.min(vidDur, Math.max(drag.b + dt, E.trim.a + 1)), E.trim.b = Math.min(E.trim.b, E.trim.a + MAXLEN);
        if (drag.side === 'm') { const L = drag.b - drag.a, a = Math.max(0, Math.min(vidDur - L, drag.a + dt)); E.trim.a = a; E.trim.b = a + L; }
        v.currentTime = drag.side === 'b' ? E.trim.b - .1 : E.trim.a; paint();
      });
      tr.addEventListener('pointerup', () => { if (drag) { drag = null; v.currentTime = E.trim.a; v.play().catch(() => {}); } });
      p.addEventListener('click', e => { if (e.target.closest('[data-p="ok"]')) closePanel(); });
    }

    /* ── barre d'outils ── */
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      const k = b.dataset.s;
      if (k === 'close') return askClose();
      if (k !== 'filters') $q('#st-strip').classList.add('hidden');
      if (k === 'text') { closePanel(); openText(); }
      if (k === 'stickers') openStickers();
      if (k === 'music') openMusic();
      if (k === 'filters') { closePanel(); toggleStrip(); }
      if (k === 'draw') openDraw();
      if (k === 'trim') openTrim();
      if (k === 'sound') { E.mute = !E.mute; const v = scene.querySelector('video'); if (v) v.muted = E.mute; b.querySelector('i').className = 'fa-solid ' + (E.mute ? 'fa-volume-xmark' : 'fa-volume-high'); toast(E.mute ? 'Son d\'origine coupé' : 'Son d\'origine activé', E.mute ? '🔇' : '🔊'); }
      if (k === 'bgnext') { E.bg = FX_BGS[(FX_BGS.indexOf(E.bg) + 1) % FX_BGS.length]; stage.style.background = E.bg; renderScene(); }
      if (k === 'publish') publish();
    });

    /* ── fermeture ── */
    const cleanup = () => { if (closed) return; closed = true; stopAudio(); closePanel(); el.remove(); document.body.classList.remove('in-studio'); setTimeout(() => URL.revokeObjectURL(local), 1000); };
    const layerClose = () => cleanup();
    pushLayer(layerClose);
    async function askClose() {
      const dirty = E.items.length || drawStrokes.length || E.music || E.filter !== 'none';
      if (dirty && !(await confirmBox('Abandonner les modifications ?', 'Ta création ne sera pas publiée.', 'Abandonner'))) return;
      dropLayer(layerClose); cleanup();
    }

    /* ── publication ── */
    const busy = $q('#st-busy');
    const setPct = r => { const v = Math.round(r * 100); $q('#st-pct').textContent = v + ' %'; $q('#st-ringv').style.strokeDashoffset = 119.4 * (1 - r); };
    async function drawBlob() {
      if (!drawStrokes.length) return null;
      // on redessine en 720 px de large, indépendamment de l'écran
      const c = document.createElement('canvas'); c.width = 720; c.height = 1280;
      const cx = c.getContext('2d');
      drawStrokes.forEach(st => { cx.save(); strokeOn(cx, st, c.width, c.height); cx.restore(); });
      return await new Promise(r => c.toBlob(r, 'image/png'));
    }
    function strokeOn(c, st, W, H) {
      const pts = st.pts; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = st.size * W / 360 * (st.type === 'marker' ? 2.6 : 1);
      c.globalCompositeOperation = st.type === 'eraser' ? 'destination-out' : 'source-over'; c.globalAlpha = st.type === 'marker' ? .5 : 1;
      c.strokeStyle = st.type === 'neon' ? '#fff' : st.color; if (st.type === 'neon') { c.shadowColor = st.color; c.shadowBlur = st.size * W / 360 * 2.2; }
      c.beginPath(); c.moveTo(pts[0][0] * W, pts[0][1] * H);
      for (let i = 1; i < pts.length - 1; i++) { const xc = (pts[i][0] + pts[i + 1][0]) / 2, yc = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0] * W, pts[i][1] * H, xc * W, yc * H); }
      c.lineTo(pts[pts.length - 1][0] * W + (pts.length > 1 ? 0 : .1), pts[pts.length - 1][1] * H); c.stroke();
    }
    function cleanEdit() {
      const out = { v: 1, filter: E.filter, items: E.items.map(it => { const o = { ...it }; ['x', 'y', 's', 'r'].forEach(k => o[k] = Math.round(o[k] * 1000) / 1000); return o; }) };
      if (E.bg && kind === 'bg') out.bg = E.bg;
      if (E.trim && kind === 'video') out.trim = { a: Math.round(E.trim.a * 10) / 10, b: Math.round(E.trim.b * 10) / 10 };
      if (E.mute) out.mute = true;
      return out;
    }
    function checkWords() {
      const txt = E.items.filter(x => x.k === 'text' || x.k === 'tag').map(x => x.t).join(' ') + ' ' + (E.music ? E.music.title : '');
      if (isOffensive(txt)) { toast('Ta création contient un mot interdit', '🤖', 'err'); return false; }
      return true;
    }
    async function uploadAll(prog) {
      const edit = cleanEdit(); const parts = [];
      const steps = (file ? 1 : 0) + (drawStrokes.length ? 1 : 0) + (E.music && E.music.kind === 'file' ? 1 : 0) || 1;
      let k = 0; const sub = () => { const i = k++; return r => prog((i + r) / steps); };
      let media = null;
      if (file) media = await uploadMedia(file, mode === 'short' ? 'shorts' : 'stories', sub());
      if (drawStrokes.length) { const b = await drawBlob(); if (b) { const f = new File([b], 'dessin.png', { type: 'image/png' }); edit.draw = (await uploadMedia(f, 'stories', sub(), { keepPng: true })).url; } }
      if (E.music) {
        const m = { ...E.music }; delete m.localUrl; delete m.color;
        if (m.kind === 'file' && musicFile) m.url = (await uploadMedia(musicFile, 'music', sub())).url;
        edit.music = Object.fromEntries(Object.entries(m).filter(([, v]) => v != null && v !== ''));
      }
      prog(1);
      return { media, edit };
    }
    async function publish() {
      if (!checkWords()) return;
      if (kind === 'video' && E.trim && E.trim.b - E.trim.a > MAXLEN + .5) return toast(`Coupe ta vidéo : ${MAXLEN} s maximum`, '✂️', 'err');
      if (mode === 'short') return shortCaption();
      stopAudio(); closePanel(); busy.classList.remove('hidden'); setPct(0);
      try {
        const { media, edit } = await uploadAll(setPct);
        const texts = E.items.filter(x => x.k === 'text').map(x => x.t).join(' · ').slice(0, 150);
        const data = { edit, text: texts };
        if (media) Object.assign(data, { type: media.type, imageUrl: media.url, videoUrl: media.type === 'video' ? media.url : null });
        else Object.assign(data, { type: 'text', bg: E.bg });
        if (edit.music) data.music = { kind: edit.music.kind, title: edit.music.title + (edit.music.artist ? ' · ' + edit.music.artist : ''), ...(edit.music.kind === 'beat' ? { id: edit.music.id } : { url: edit.music.url, start: edit.music.start || 0, len: 15 }) };
        await saveStory(data);
        dropLayer(layerClose); cleanup();
      } catch (err) { busy.classList.add('hidden'); toastErr("La story n'a pas pu être publiée", err); }
    }
    function shortCaption() {
      const p = openPanel(`<div class="st-ph"><button class="st-x" data-p="back"><i class="fa-solid fa-chevron-left"></i></button><b>Nouveau short</b><span></span></div>
        <div class="st-cap"><div class="fx-stage st-mini" id="st-mini"></div>
          <textarea id="st-captxt" maxlength="300" placeholder="Décris ton action… #streetball #crossover"></textarea></div>
        <button class="btn btn-ball st-pub" data-p="pub"><i class="fa-solid fa-paper-plane"></i> Publier le short</button>`, 'st-sheet');
      const mini = $('#st-mini', p); mini.innerHTML = fxStageInner({ ...E, items: E.items }, `<video src="${local}" muted playsinline autoplay loop></video>`);
      const mv = mini.querySelector('video'); fxVideo(mv, cleanEdit());
      p.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p === 'back') return closePanel();
        if (b.dataset.p !== 'pub') return;
        const text = $('#st-captxt', p).value.trim();
        if (isOffensive(text)) return toast('La description contient un mot interdit', '🤖', 'err');
        stopAudio(); closePanel(); busy.classList.remove('hidden'); setPct(0);
        try {
          const { media, edit } = await uploadAll(setPct);
          const ref = await db.collection('feed').add({ authorId: S.uid, authorName: S.name, authorAvatar: S.avatar || '', text, type: 'short', videoUrl: media.url, media: [media], edit, likes: {}, commentCount: 0, createdAt: TS() });
          notifyFollowers('short', { postId: ref.id, preview: text.slice(0, 80) });
          toast('Short publié', '🎬'); addXP(15, 'Short'); window.fx && fx.confetti(); track('post');
          dropLayer(layerClose); cleanup();
        } catch (err) { busy.classList.add('hidden'); toastErr("Le short n'a pas pu être publié", err); }
      });
    }

    renderItems();
    el.classList.add('labels'); setTimeout(() => el.classList.remove('labels'), 2600);
    requestAnimationFrame(sizeCanvas);
    addEventListener('resize', () => !closed && sizeCanvas());
    if (kind === 'bg') setTimeout(openText, 250);
  };
})();
