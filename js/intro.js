/* CourtUp — intro de lancement en WebGL (v2)
   Mise en scène : les projecteurs de l'arène s'allument, un hypercube 4D se dessine et tourne dans 4 dimensions,
   le ballon (cuir grainé, coutures, bords lissés) tombe dans le faisceau, s'étire en chute, s'écrase à l'impact
   (onde de choc, étincelles, légère secousse de caméra), rebondit, puis la caméra plonge dans le ballon pour ouvrir l'app.
   Fluidité : le rendu tourne dans un worker (OffscreenCanvas) pour ne jamais être freiné par le chargement de l'app,
   et tout le mouvement est calculé à partir du temps exact (aucune accumulation, aucun à-coup).
   Repli sur le fil principal si OffscreenCanvas n'est pas dispo, version fixe sans WebGL ou avec « réduire les animations ». */
(function () {
  const root = document.getElementById('splash');
  if (!root) return;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastIntro = 0;
  try { lastIntro = +localStorage.getItem('cu_intro_at') || 0; localStorage.setItem('cu_intro_at', Date.now()); } catch (e) {}
  const SHORT = Date.now() - lastIntro < 10 * 60 * 1000;
  const nowAbs = () => performance.timeOrigin + performance.now();
  const START = nowAbs();
  let MIN = RM ? 250 : SHORT ? 1500 : 3100;
  let ready = false, done = false, R = null, worker = null, raf = 0;

  /* ── Logo HTML (net à toutes les tailles), synchronisé avec le premier impact ── */
  const brand = document.createElement('div');
  brand.className = 'intro-brand' + (SHORT ? ' quick' : '');
  brand.innerHTML = '<div class="intro-word" data-text="CourtUp">' + 'CourtUp'.split('').map((c, i) => `<i style="--i:${i}"${i >= 5 ? ' class="up"' : ''}>${c}</i>`).join('') + '</div><p>Le réseau du streetball</p>';
  root.appendChild(brand);
  root.classList.add('intro');

  function tryEnd() {
    if (done || !ready) return;
    const left = MIN - (nowAbs() - START);
    if (left > 0) return void setTimeout(tryEnd, left);
    done = true;
    const at = nowAbs();
    if (worker) worker.postMessage({ type: 'exit', at }); else if (R) R.exit(at);
    root.classList.add('out');
    document.body.classList.add('app-enter');
    setTimeout(() => document.body.classList.remove('app-enter'), 2100);
    setTimeout(() => {
      root.style.display = 'none';
      if (worker) { worker.postMessage({ type: 'stop' }); setTimeout(() => worker && worker.terminate(), 100); }
      if (R) { cancelAnimationFrame(raf); R.destroy(); }
    }, 950);
  }
  window.splashDone = () => { ready = true; tryEnd(); };
  root.addEventListener('pointerdown', () => { MIN = Math.min(MIN, nowAbs() - START + 120); tryEnd(); });

  if (RM) { root.classList.add('intro-static'); return; }

  function legacy() {
  let acc = [1, 0.42, 0];
  try { const a = (localStorage.getItem('cu_accent') || '').replace('#', ''); if (/^[0-9a-f]{6}$/i.test(a)) acc = [0, 2, 4].map(i => parseInt(a.substr(i, 2), 16) / 255); } catch (e) {}
  const cfg = { startAbs: START, short: SHORT, acc, dpr: Math.min(window.devicePixelRatio || 1, 2), w: innerWidth, h: innerHeight };

  const cv = document.createElement('canvas');
  cv.className = 'intro-gl';
  root.insertBefore(cv, root.firstChild);
  const fail = () => { cv.remove(); root.classList.add('intro-static'); };

  /* 1) rendu dans un worker si possible : le chargement de l'app ne peut plus faire saccader l'animation */
  let offOK = false;
  if (!window.__INTRO_MAIN && 'OffscreenCanvas' in window && cv.transferControlToOffscreen && window.Worker) {
    try { const t = new OffscreenCanvas(1, 1).getContext('webgl'); offOK = !!t; if (t) { const e = t.getExtension('WEBGL_lose_context'); e && e.loseContext(); } } catch (e) {}
  }
  if (offOK) {
    try {
      const src = `const createRenderer = (${RENDERER.toString()})();
let R = null, run = true;
const now = () => performance.timeOrigin + performance.now();
const raf = self.requestAnimationFrame ? f => self.requestAnimationFrame(f) : f => setTimeout(f, 16);
const loop = () => { if (!run) return; R.frame(now()); raf(loop); };
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      const gl = m.canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      R = createRenderer(gl, m.canvas, m.cfg);
    } catch (err) { self.postMessage({ type: 'fail', err: String(err) }); return; }
    raf(loop);
  } else if (!R) return;
  else if (m.type === 'resize') R.resize(m.w, m.h);
  else if (m.type === 'exit') R.exit(m.at);
  else if (m.type === 'stop') { run = false; R.destroy(); }
};`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url);
      const off = cv.transferControlToOffscreen();
      worker.onmessage = e => { if (e.data.type === 'fail') { console.warn('[intro]', e.data.err); worker.terminate(); worker = null; fail(); } };
      worker.onerror = () => { if (worker) worker.terminate(); worker = null; fail(); };
      worker.postMessage({ type: 'init', canvas: off, cfg }, [off]);
      addEventListener('resize', () => worker && worker.postMessage({ type: 'resize', w: innerWidth, h: innerHeight }));
      return;
    } catch (e) { worker = null; }
  }

  /* 2) sinon, rendu sur le fil principal */
  try {
    const gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return fail();
    R = RENDERER()(gl, cv, cfg);
    const loop = () => { R.frame(nowAbs()); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    addEventListener('resize', () => R && R.resize(innerWidth, innerHeight));
    document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden && !done) raf = requestAnimationFrame(loop); });
  } catch (e) { console.warn('[intro]', e); fail(); }
  }


  /* ══════════ Film d'intro (vidéo 4K préparée image par image : ballon 3D, parquet, rebonds, logo) ══════════
     Lecture depuis le cache de l'appareil (aucune attente réseau). Au tout premier lancement, l'intro WebGL joue,
     et la vidéo se télécharge discrètement en arrière-plan pour les lancements suivants.
     Écrans en portrait seulement (ordinateur / paysage : intro WebGL). Toute erreur → retour à l'intro WebGL. */
  const FILM_CACHE = 'cu-intro', FILM_FLAG = 'cu_film', FILM_V = '1';
  const portrait = innerHeight / Math.max(1, innerWidth) >= 1.25;
  function filmSrc() {
    const c = navigator.connection || {}, px = Math.min(screen.width, screen.height) * (devicePixelRatio || 1);
    const slow = c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '');
    return !slow && px >= 1500 ? './assets/intro-4k.mp4' : './assets/intro-1080.mp4';
  }
  async function playFilm() {
    const cache = await caches.open(FILM_CACHE), hit = await cache.match(filmSrc());
    if (!hit) throw new Error('pas en cache');
    const url = URL.createObjectURL(await hit.blob());
    const v = document.createElement('video');
    v.className = 'intro-film'; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true; v.volume = 0.9;
    v.setAttribute('playsinline', ''); v.src = url;
    // son : essayé d'abord ; si le navigateur le refuse (pas de geste de l'utilisateur), lecture muette.  Désactivable : localStorage cu_intro_sound = '0'
    let wantSound = true; try { wantSound = localStorage.getItem('cu_intro_sound') !== '0'; } catch (e) {}
    v.muted = !wantSound;
    brand.remove(); root.insertBefore(v, root.firstChild);
    if (SHORT) v.addEventListener('loadedmetadata', () => { try { v.currentTime = 2.0; } catch (e) {} }, { once: true });
    MIN = SHORT ? 2300 : 4300;
    await new Promise((ok, ko) => {
      v.addEventListener('playing', ok, { once: true });
      v.addEventListener('error', () => ko(new Error('lecture')), { once: true });
      v.play().catch(err => { if (!v.muted) { v.muted = true; v.play().catch(ko); } else ko(err); });
      setTimeout(() => ko(new Error('trop lent')), 2500);
    });
    setTimeout(() => { try { v.pause(); URL.revokeObjectURL(url); } catch (e) {} }, 15000 + 1500);
    root.classList.add('intro-vid');
  }
  function warmFilm() {
    const c = navigator.connection || {};
    if (!portrait || c.saveData || !('caches' in window) || navigator.onLine === false) return;
    const go = () => setTimeout(async () => {
      try {
        const src = filmSrc(), cache = await caches.open(FILM_CACHE);
        if (!(await cache.match(src))) { const r = await fetch(src); if (!r.ok) return; await cache.put(src, r); }
        localStorage.setItem(FILM_FLAG, FILM_V);
      } catch (e) {}
    }, 6000);
    document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true });
  }
  let filmFlag = ''; try { filmFlag = localStorage.getItem(FILM_FLAG) || ''; } catch (e) {}
  if (portrait && filmFlag === FILM_V) {
    playFilm().catch(e => { console.warn('[intro film]', e); try { localStorage.removeItem(FILM_FLAG); } catch (_) {} document.querySelectorAll('#splash video.intro-film').forEach(v => v.remove()); root.appendChild(brand); legacy(); warmFilm(); });
  } else { legacy(); warmFilm(); }

  /* ══════════ Moteur de rendu (autonome : il est copié tel quel dans le worker) ══════════ */
  function RENDERER() {
    const FS = `
precision highp float;
uniform vec2 uRes; uniform float uT, uExit, uPA, uFoc;
uniform vec4 uBall;            // y du centre, écrasement(+)/étirement(-), temps depuis l'impact, force de l'impact
uniform vec4 uCam;             // position caméra xyz, lumières
uniform vec3 uTa;              // cible caméra
uniform mat3 uRot; uniform vec3 uAcc;
uniform vec4 uSeg[32]; uniform float uSegA[32];

float ss(float a, float b, float x){ return a < b ? smoothstep(a, b, x) : 1.0 - smoothstep(b, a, x); }
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 RAD(){ float s = uBall.y; return s > 0.0 ? vec3(1.0+0.45*s, 1.0-s, 1.0+0.45*s) : vec3(1.0+0.5*s, 1.0-s, 1.0+0.5*s); }
vec3 CEN(){ return vec3(0.0, uBall.x - max(uBall.y, 0.0), 0.0); }

// rayon / ballon, avec la couverture du bord pour un contour lisse (anticrénelage analytique)
float ballHit(vec3 ro, vec3 rd, out float cov, out vec3 pos){
  vec3 r = RAD(), c0 = CEN(); vec3 o = (ro - c0)/r, d = rd/r;
  float a = dot(d,d), b = dot(o,d), c = dot(o,o) - 1.0;
  float tc = -b/a;
  float dist = sqrt(max(dot(o,o) - b*b/a, 0.0));
  float fw = max(tc, 0.0)*uPA*1.3;
  cov = tc > 0.0 ? ss(1.0 + fw, 1.0 - fw, dist) : 0.0;
  pos = vec3(0.0);
  if (cov <= 0.0) return -1.0;
  float h = b*b - a*c;
  float th = h > 0.0 ? (-b - sqrt(h))/a : tc;
  vec3 q = h > 0.0 ? o + d*th : normalize(o + d*tc);
  pos = c0 + q*r;
  return th;
}
float seam(vec3 p){
  float s = min(abs(p.x), abs(p.y));
  return min(s, abs(abs(p.z) - 0.66 + 0.30*(p.x*p.x - p.y*p.y)));
}
vec3 ballColor(vec3 pos, vec3 rd, float lite){
  vec3 r = RAD(); vec3 q = normalize((pos - CEN())/r);
  vec3 nW = normalize((pos - CEN())/(r*r));
  vec3 p = uRot*q;
  float grain = noise(p*60.0);
  vec3 n = nW;
  if (lite < 0.5) n = normalize(nW + 0.11*(vec3(grain, noise(p*60.0+13.7), noise(p*60.0+29.3)) - 0.5));
  float sd = seam(p);
  float sm = ss(0.042, 0.024, sd), groove = ss(0.10, 0.03, sd);
  vec3 base = mix(vec3(0.50,0.07,0.006), vec3(0.80,0.17,0.018), noise(p*4.5)) * (0.80 + 0.32*grain);
  base = mix(base, vec3(0.006,0.003,0.002), sm) * (1.0 - 0.25*groove*(1.0 - sm));
  float lights = uCam.w;
  vec3 Lk = normalize(vec3(-0.25, 1.0, 0.35));
  float dif = max(dot(n, Lk), 0.0);
  float spec = pow(max(dot(reflect(-Lk, n), -rd), 0.0), 26.0)*(0.25 + 0.3*grain)*(1.0 - sm);
  float fre = pow(1.0 - max(dot(nW, -rd), 0.0), 3.0);
  vec3 col = base*(0.035 + 1.7*dif*lights) + vec3(1.0,0.86,0.7)*spec*0.9*lights;
  col += uAcc*0.5*fre;
  col += uAcc*0.18*max(-nW.y, 0.0)*base*lights;
  col += vec3(0.06,0.12,0.5)*0.2*pow(max(dot(n, normalize(vec3(0.8,0.15,-0.6))), 0.0), 2.0);
  return col;
}
float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/max(dot(ba,ba), 1e-6), 0.0, 1.0); return length(pa - ba*h); }

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
  float ex = uExit*uExit*(3.0 - 2.0*uExit);
  vec3 ro = uCam.xyz, ta = uTa;
  vec3 ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0,1,0))), vv = cross(uu, ww);
  vec3 rd = normalize(uv.x*uu + uv.y*vv + uFoc*ww);
  float lights = uCam.w;

  // ciel : halo + hypercube 4D
  float glow = exp(-2.4*dot(uv - vec2(0.0, 0.1), uv - vec2(0.0, 0.1)));
  vec3 sky = vec3(0.0004, 0.0004, 0.0009) + uAcc*0.022*glow*(0.3 + 0.7*lights);
  float tes = 0.0;
  for (int i = 0; i < 32; i++){
    float d = segD(uv, uSeg[i].xy, uSeg[i].zw);
    tes += uSegA[i]*(ss(0.0026, 0.0, d) + 0.10*exp(-d*90.0));
  }
  vec3 tc = mix(uAcc, vec3(1.0,0.78,0.5), 0.3);
  sky += tc*tes*0.32;
  vec3 col = sky;
  float tScene = 1e9;

  // sol : parquet laqué, tache du projecteur, lignes, onde de choc, reflet du ballon
  if (rd.y < 0.0){
    float tf = -ro.y/rd.y; tScene = tf;
    vec3 fp = ro + rd*tf;
    float r = length(fp.xz);
    float plank = noise(vec3(fp.x*0.7, 0.0, floor(fp.z*2.2)*3.1))*0.5 + noise(vec3(fp.x*9.0, 0.0, fp.z*0.8))*0.5;
    vec3 fl = mix(vec3(0.0022,0.0014,0.001), vec3(0.008,0.0045,0.0024), plank);
    fl *= 1.0 - 0.35*ss(0.02, 0.0, abs(fract(fp.z*2.2) - 0.5) - 0.48);
    fl += vec3(0.05,0.032,0.018)*exp(-r*r*0.16)*lights*(0.7 + 0.3*plank);
    float h = max(uBall.x - 1.0, 0.0);
    fl *= 1.0 - (0.9/(1.0 + 1.3*h))*exp(-r*r*(1.7/(1.0 + h*1.1)));
    float lines = ss(0.03, 0.0, abs(r - 2.6)) + ss(0.03, 0.0, abs(fp.z))*step(2.6, abs(fp.x));
    fl += uAcc*lines*0.2*smoothstep(1.0, 2.2, uT)*(0.4 + 0.6*exp(-r*0.15));
    float ti = uBall.z;
    fl += uAcc*0.75*uBall.w*pow(max(1.0 - ti, 0.0), 2.0)*ss(0.12, 0.0, abs(r - ti*5.5))*step(0.0, ti);
    vec3 rr = reflect(rd, vec3(0,1,0)); float cv2; vec3 p2;
    float tr = ballHit(fp + rr*0.002, rr, cv2, p2);
    float fres = 0.07 + 0.55*pow(1.0 - max(-rd.y, 0.0), 4.0);
    if (tr > 0.0) fl += ballColor(p2, rr, 1.0)*0.32*fres*exp(-0.35*tr)*cv2;
    col = mix(fl, sky, 1.0 - exp(-0.010*tf*tf));
    col += tc*tes*0.07;
  }

  // ballon
  float cov; vec3 bp;
  float tb = ballHit(ro, rd, cov, bp);
  if (tb > 0.0){ col = mix(col, ballColor(bp, rd, 0.0), cov); tScene = min(tScene, tb); }

  // faisceau du projecteur et poussière qui flotte dedans
  vec2 rh = rd.xz; float ts = -dot(ro.xz, rh)/max(dot(rh, rh), 1e-4);
  if (ts > 0.0 && ts < tScene){
    vec3 P = ro + rd*ts; float rad = 0.45 + 0.13*(9.0 - P.y);
    float beam = exp(-2.2*dot(P.xz, P.xz)/(rad*rad))*smoothstep(-0.3, 1.2, P.y)*ss(10.0, 5.0, P.y);
    vec2 g = uv*46.0 + vec2(0.0, uT*0.35); vec2 id = floor(g);
    vec2 f = fract(g) - 0.5 - (vec2(hash2(id), hash2(id + 7.3)) - 0.5)*0.7;
    float dust = ss(0.07, 0.0, length(f))*step(0.86, hash2(id + 3.1))*(0.5 + 0.5*sin(uT*3.0 + hash2(id)*30.0));
    col += vec3(1.0,0.82,0.6)*(0.016*beam + 0.22*dust*beam)*lights;
  }

  // étincelles à l'impact
  if (uBall.z >= 0.0 && uBall.z < 0.8){
    float tau = uBall.z, life = 1.0 - tau/0.8, sp = 0.0;
    for (int i = 0; i < 16; i++){
      float fi = float(i), hr = hash2(vec2(fi, 3.7)), ha = fi*2.399 + hr*0.8;
      vec3 dir = vec3(cos(ha), 0.55 + 0.7*hash2(vec2(fi, 9.1)), sin(ha));
      float s = (2.5 + 3.5*hr)*uBall.w;
      vec3 P = vec3(cos(ha)*0.85, 0.04, sin(ha)*0.85) + vec3(dir.x*s*tau, dir.y*s*tau - 7.0*tau*tau, dir.z*s*tau);
      if (P.y > 0.0){
        vec3 q = P - ro; float z = dot(q, ww);
        vec2 sp2 = vec2(dot(q, uu), dot(q, vv))/z*uFoc;
        float d = length(uv - sp2);
        sp += ss(0.0045, 0.0, d) + 0.25*exp(-d*140.0);
      }
    }
    col += mix(uAcc, vec3(1.0,0.9,0.7), 0.5)*sp*life*life*1.4;
  }

  col *= 1.0 - 0.62*dot(uv*0.9, uv*0.9);
  col = mix(col, uAcc*0.9, smoothstep(0.75, 1.0, ex));
  col = col*(2.51*col + 0.03)/(col*(2.43*col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));
  col += (hash(vec3(gl_FragCoord.xy, fract(uT)*91.0)) - 0.5)/255.0;
  gl_FragColor = vec4(col*smoothstep(0.0, 0.25, uT), 1.0);
}`;
    return function createRenderer(gl, canvas, cfg) {
      if (!gl) throw new Error('webgl indisponible');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const U = {}; ['uRes', 'uT', 'uExit', 'uPA', 'uFoc', 'uBall', 'uCam', 'uTa', 'uRot', 'uAcc', 'uSeg', 'uSegA'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
      gl.uniform3fv(U.uAcc, cfg.acc.map(c => Math.pow(c, 2.2)));

      /* définition adaptative : si l'appareil n'arrive pas à suivre, on baisse la résolution, pas la fluidité */
      let W = cfg.w, H = cfg.h, q = Math.min(cfg.dpr, 1.5);
      function resize(w, h) {
        W = w; H = h;
        let s = q; if (w * h * s * s > 1.6e6) s = Math.sqrt(1.6e6 / (w * h));
        canvas.width = Math.max(1, Math.round(w * s)); canvas.height = Math.max(1, Math.round(h * s));
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        const foc = Math.min(1.3, Math.max(0.82, (w / h) * 1.8));
        gl.uniform1f(U.uFoc, foc); gl.uniform1f(U.uPA, 1 / (canvas.height * foc));
      }
      resize(W, H);

      /* hypercube 4D : 16 sommets, 32 arêtes qui se dessinent l'une après l'autre */
      const V = []; for (let i = 0; i < 16; i++) V.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
      const E = []; for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) { const j = i ^ (1 << b); if (j > i) E.push([i, j]); }
      const seg = new Float32Array(128), segA = new Float32Array(32);
      const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);
      function tesseract(t, k) {
        const a = t * 0.5, b = t * 0.33, c = t * 0.21 + 0.6, TS = Math.min(W / H > 1 ? 0.82 : 1, (W / H) * 1.25), YO = W / H > 1 ? 0.13 : 0.2;
        const P = V.map(v => {
          let [x, y, z, w] = v;
          [x, w] = [x * Math.cos(a) - w * Math.sin(a), x * Math.sin(a) + w * Math.cos(a)];
          [y, z] = [y * Math.cos(c) - z * Math.sin(c), y * Math.sin(c) + z * Math.cos(c)];
          [z, w] = [z * Math.cos(b) - w * Math.sin(b), z * Math.sin(b) + w * Math.cos(b)];
          const s4 = 1 / (2.6 - w); x *= s4; y *= s4; z *= s4;
          const s3 = 0.62 / (3.2 - z);
          return [x * s3 * 1.9 * TS, y * s3 * 1.9 * TS + YO, w];
        });
        E.forEach(([i, j], n) => {
          const g = cfg.short ? 1 : ease((t - 0.2 - n * 0.022) / 0.5);
          const A = P[i], B = P[j];
          seg[n * 4] = A[0]; seg[n * 4 + 1] = A[1];
          seg[n * 4 + 2] = A[0] + (B[0] - A[0]) * g; seg[n * 4 + 3] = A[1] + (B[1] - A[1]) * g;
          segA[n] = g > 0 ? k * (0.3 + 0.38 * ((A[2] + B[2]) / 2 + 1)) : 0;
        });
        gl.uniform4fv(U.uSeg, seg); gl.uniform1fv(U.uSegA, segA);
      }

      /* trajectoire analytique : chute, rebonds amortis, repos, puis dribble régulier tant que l'app charge */
      const G = 18, EL = 0.56, Y0 = cfg.short ? 3.2 : 6.5, T0 = cfg.short ? 0.05 : 0.35, DV = 6, PER = 2 * DV / G, REST = 0.9;
      function ball(t) {
        if (t < T0) return { y: Y0, v: 0, imp: -9, iv: 0 };
        let tt = t - T0; const tf = Math.sqrt(2 * (Y0 - 1) / G);
        if (tt < tf) return { y: Y0 - 0.5 * G * tt * tt, v: -G * tt, imp: -9, iv: 0 };
        let v = G * tf, imp = T0 + tf; tt -= tf;
        for (let n = 0; n < 40; n++) {
          const vb = v * EL;
          if (vb < 2.3) {
            if (tt < REST) return { y: 1, v: 0, imp, iv: v };
            const k = tt - REST, m = Math.floor(k / PER), u = k - m * PER;
            return { y: 1 + DV * u - 0.5 * G * u * u, v: DV - G * u, imp: imp + REST + m * PER, iv: DV };
          }
          const fl = 2 * vb / G;
          if (tt < fl) return { y: 1 + vb * tt - 0.5 * G * tt * tt, v: vb - G * tt, imp, iv: v };
          tt -= fl; imp += fl; v = vb;
        }
        return { y: 1, v: 0, imp, iv: 0 };
      }
      // projecteurs de l'arène qui s'allument (« clac… clac »), fondu simple en version courte
      const lightsAt = t => cfg.short ? Math.min(1, t / 0.3) : t < 0.12 ? 0 : t < 0.17 ? 0.9 : t < 0.23 ? 0.15 : 1;

      let exitAt = 0, frames = 0, sum = 0, lastF = 0, dead = false;
      const rot = new Float32Array(9);
      function frame(abs) {
        if (dead) return;
        const t = (abs - cfg.startAbs) / 1000;
        if (lastF && frames < 80) {
          sum += abs - lastF; frames++;
          if (frames % 40 === 0) { if (sum / 40 > 21 && q > 0.5) { q *= 0.72; resize(W, H); } sum = 0; }
        }
        lastF = abs;
        const B = ball(t), ti = t - B.imp;
        const sq = Math.min(0.24, B.iv * 0.019) * Math.exp(-ti * 9) * Math.cos(ti * 26);
        const st = B.y > 1.02 ? -Math.min(0.06, Math.abs(B.v) * 0.0045) : 0;
        const s = ti >= 0 && ti < 0.6 ? Math.max(-0.07, sq) + st * (1 - Math.exp(-ti * 12)) : st;
        // caméra : travelling circulaire lent, secousse aux gros impacts, plongée finale dans le ballon
        const ex = exitAt ? Math.min(1, (abs - exitAt) / 750) : 0, exE = ex * ex * (3 - 2 * ex);
        const k = ease(t / 3.4), yaw = -0.55 * (1 - k) + 0.05 * Math.sin(t * 0.45);
        const shake = ti >= 0 && ti < 0.5 && B.iv > 8 ? 0.03 * (B.iv / 14) * Math.exp(-ti * 12) : 0;
        const dist = 6.4 * (1 - exE) + 1.15 * exE, asp = W / H;
        const tay = (asp > 1 ? 0.5 + 0.55 * Math.max(0, 1.6 - asp) / 0.6 : 1.05) * (1 - exE) + B.y * exE;
        const cy = (2.05 - 0.35 * k) * (1 - exE) + B.y * exE + shake * Math.sin(ti * 75);
        gl.uniform4f(U.uCam, Math.sin(yaw) * dist + shake * Math.sin(ti * 61), cy, Math.cos(yaw) * dist, lightsAt(t));
        gl.uniform3f(U.uTa, 0, tay, 0);
        gl.uniform1f(U.uT, t); gl.uniform1f(U.uExit, ex);
        gl.uniform4f(U.uBall, B.y, s, ti >= 0 ? ti : -1, Math.min(1.2, B.iv / 12));
        const ang = 2.2 * t + 3.6 * (1 - Math.exp(-t / 0.7)), ax = 0.35;
        const c1 = Math.cos(ang), s1 = Math.sin(ang), c2 = Math.cos(ax), s2 = Math.sin(ax);
        rot.set([c1, s2 * s1, -c2 * s1, 0, c2, s2, s1, -s2 * c1, c2 * c1]);
        gl.uniformMatrix3fv(U.uRot, false, rot);
        tesseract(t, Math.min(1, t / 0.6) * (1 - exE));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return {
        frame, resize, exit(at) { exitAt = at; },
        destroy() { dead = true; const e = gl.getExtension('WEBGL_lose_context'); e && e.loseContext(); }
      };
    };
  }
})();
