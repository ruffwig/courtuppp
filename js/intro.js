/* CourtUp — intro de lancement en WebGL
   Un ballon de basket rendu en 3D (cuir grainé, coutures, reflets) tombe et rebondit sur un parquet brillant,
   avec une onde de choc à chaque impact, devant un hypercube 4D (tesseract) qui tourne dans 4 dimensions.
   Chargé sans defer, juste après #splash : l'animation démarre avant Firebase. L'app appelle splashDone() quand elle est prête.
   Toucher l'écran raccourcit l'intro. Repli CSS si WebGL est indisponible, intro brève si « réduire les animations ». */
(function () {
  const root = document.getElementById('splash');
  if (!root) return;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastIntro = 0;
  try { lastIntro = +localStorage.getItem('cu_intro_at') || 0; localStorage.setItem('cu_intro_at', Date.now()); } catch (e) {}
  const SHORT = Date.now() - lastIntro < 10 * 60 * 1000;          // relancée il y a moins de 10 min : version courte
  let MIN = RM ? 250 : SHORT ? 1150 : 2700;
  const T0 = performance.now();
  let ready = false, done = false, exitAt = 0, raf = 0, gl = null;

  /* ── Logo (lettres qui arrivent une à une) ── */
  const brand = document.createElement('div');
  brand.className = 'intro-brand' + (SHORT ? ' quick' : '');
  brand.innerHTML = '<div class="intro-word">' + 'CourtUp'.split('').map((c, i) => `<i style="--i:${i}"${i >= 5 ? ' class="up"' : ''}>${c}</i>`).join('') + '</div><p>Le réseau du streetball</p>';
  root.appendChild(brand);
  root.classList.add('intro');

  /* ── Fin de l'intro ── */
  function tryEnd() {
    if (done || !ready) return;
    const left = MIN - (performance.now() - T0);
    if (left > 0) return void setTimeout(tryEnd, left);
    done = true; exitAt = performance.now();
    root.classList.add('out');
    document.body.classList.add('app-enter');
    setTimeout(() => document.body.classList.remove('app-enter'), 1400);
    setTimeout(() => {
      cancelAnimationFrame(raf); root.style.display = 'none';
      if (gl) { const ext = gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); }
    }, 700);
  }
  window.splashDone = () => { ready = true; tryEnd(); };
  root.addEventListener('pointerdown', () => { MIN = Math.min(MIN, performance.now() - T0 + 120); tryEnd(); });

  if (RM) { root.classList.add('intro-static'); return; }

  /* ── WebGL ── */
  const cv = document.createElement('canvas');
  cv.className = 'intro-gl';
  try { gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); } catch (e) {}
  if (!gl) { root.classList.add('intro-static'); return; }
  root.insertBefore(cv, root.firstChild);

  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `
precision highp float;
uniform vec2 uRes; uniform float uT, uY, uSq, uImp, uExit;
uniform mat3 uRot; uniform vec3 uAcc;
uniform vec4 uSeg[32]; uniform float uSegA[32];

float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 RAD(){ return vec3(1.0+0.45*uSq, 1.0-uSq, 1.0+0.45*uSq); }
vec3 CEN(){ return vec3(0.0, uY - uSq, 0.0); }
// intersection rayon / ballon (ellipsoïde quand il s'écrase au sol)
float hitBall(vec3 ro, vec3 rd){
  vec3 r = RAD(); vec3 o = (ro - CEN())/r, d = rd/r;
  float a = dot(d,d), b = dot(o,d), c = dot(o,o) - 1.0, h = b*b - a*c;
  if (h < 0.0) return -1.0;
  return (-b - sqrt(h))/a;
}
// coutures d'un ballon de basket : 2 grands cercles + 2 courbes
float seam(vec3 p){
  float s = min(abs(p.x), abs(p.y));
  s = min(s, abs(abs(p.z) - 0.70*(1.0 - 0.38*p.y*p.y)));
  return s;
}
vec3 ballColor(vec3 pos, vec3 rd, out vec3 nW){
  vec3 r = RAD(); vec3 q = (pos - CEN())/r;            // point sur la sphère unité
  nW = normalize((pos - CEN())/(r*r));
  vec3 p = uRot*normalize(q);                          // repère du ballon (rotation)
  float grain = noise(p*58.0);
  vec3 n = normalize(nW + 0.10*(vec3(noise(p*58.0+7.1), noise(p*58.0+13.7), noise(p*58.0+29.3)) - 0.5));
  float sd = seam(p);
  float sm = smoothstep(0.045, 0.022, sd);             // couture
  float groove = smoothstep(0.09, 0.03, sd);            // creux autour
  vec3 base = mix(vec3(0.52,0.075,0.006), vec3(0.78,0.16,0.016), noise(p*5.0)) * (0.82 + 0.3*grain);
  base = mix(base, vec3(0.006,0.003,0.002), sm) * (1.0 - 0.22*groove*(1.0-sm));
  vec3 L = normalize(vec3(-0.55, 0.95, 0.65));
  float dif = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-L, n), -rd), 0.0), 22.0) * (0.30 + 0.25*grain) * (1.0 - sm);
  float fre = pow(1.0 - max(dot(nW, -rd), 0.0), 3.0);
  vec3 col = base*(0.06 + 1.5*dif) + vec3(1.0,0.85,0.7)*spec*0.8;
  col += uAcc*0.45*fre;                                 // liseré lumineux
  col += uAcc*0.22*max(-nW.y, 0.0)*base;                // lumière renvoyée par le sol
  vec3 L2 = normalize(vec3(0.8, 0.2, -0.6));            // contre-jour bleuté
  col += vec3(0.08,0.16,0.6)*0.22*pow(max(dot(n, L2), 0.0), 2.0);
  return col;
}
float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h); }

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
  float ex = uExit*uExit*(3.0-2.0*uExit);
  vec3 ro = vec3(0.0, 1.7 + 0.3*ex, mix(6.4, 2.3, ex));
  float asp0 = uRes.x/uRes.y;
  vec3 ta = vec3(0.0, mix(1.05, 0.62, smoothstep(0.8, 1.6, asp0)), 0.0);
  vec3 ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0,1,0))), vv = cross(uu, ww);
  float asp = uRes.x/uRes.y;
  vec3 rd = normalize(uv.x*uu + uv.y*vv + min(1.3, max(0.95, asp*2.05))*ww);

  // fond : halo derrière le ballon + hypercube 4D
  float glow = exp(-2.6*dot(uv - vec2(0.0, 0.12), uv - vec2(0.0, 0.12)));
  vec3 col = vec3(0.0008, 0.0008, 0.0016) + uAcc*0.05*glow;
  float tes = 0.0;
  for (int i = 0; i < 32; i++){
    float d = segD(uv, uSeg[i].xy, uSeg[i].zw);
    tes += uSegA[i]*(smoothstep(0.0028, 0.0, d) + 0.12*exp(-d*90.0));
  }
  vec3 tc = mix(uAcc, vec3(1.0,0.75,0.45), 0.3);
  col += tc*tes*0.32;

  vec3 sky = col;
  float tb = hitBall(ro, rd);
  float tf = rd.y < 0.0 ? -ro.y/rd.y : -1.0;
  if (tb > 0.0){
    vec3 n; col = ballColor(ro + rd*tb, rd, n);
  } else if (tf > 0.0){
    vec3 fp = ro + rd*tf;
    float r = length(fp.xz);
    // parquet sombre et laqué
    float plank = noise(vec3(fp.x*0.7, 0.0, floor(fp.z*2.2)*3.1))*0.5 + noise(vec3(fp.x*9.0, 0.0, fp.z*0.8))*0.5;
    vec3 fl = mix(vec3(0.0022,0.0014,0.001), vec3(0.0075,0.004,0.0022), plank);
    fl *= 1.0 - 0.35*smoothstep(0.02, 0.0, abs(fract(fp.z*2.2) - 0.5) - 0.48);
    // ombre de contact (plus nette quand le ballon touche)
    float h = max(uY - 1.0, 0.0);
    fl *= 1.0 - (0.85/(1.0 + 1.4*h))*exp(-r*r*(1.6/(1.0 + h*1.2)));
    // lignes du terrain qui s'allument
    float lines = smoothstep(0.035, 0.0, abs(r - 2.6)) + smoothstep(0.035, 0.0, abs(fp.z + 0.0)) * step(2.6, abs(fp.x));
    fl += uAcc*lines*0.22*smoothstep(0.3, 1.4, uT);
    // onde de choc à l'impact
    float w = uImp*5.5;
    fl += uAcc*0.7*pow(max(1.0 - uImp, 0.0), 2.0)*smoothstep(0.12, 0.0, abs(r - w))*step(0.0, uImp);
    // reflet du ballon
    vec3 rr = reflect(rd, vec3(0,1,0));
    float tr = hitBall(fp + rr*0.001, rr);
    float fres = 0.08 + 0.6*pow(1.0 - max(-rd.y, 0.0), 4.0);
    if (tr > 0.0){ vec3 n2; fl += ballColor(fp + rr*tr, rr, n2)*0.32*fres*exp(-0.35*tr); }
    fl += uAcc*0.03*glow*fres;
    col = mix(fl, sky, 1.0 - exp(-0.010*tf*tf));
    col += tc*tes*0.08;  // l'hypercube se reflète un peu
  }
  // vignettage, tonemap, grain
  col *= 1.0 - 0.55*dot(uv*0.9, uv*0.9);
  col = col*(2.51*col + 0.03)/(col*(2.43*col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));
  col += (hash(vec3(gl_FragCoord.xy, uT*60.0)) - 0.5)/255.0;
  float fadeIn = smoothstep(0.0, 0.35, uT);
  gl_FragColor = vec4(col*fadeIn, 1.0);
}`;
  function sh(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('[intro]', gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  if (!vs || !fs) { cv.remove(); root.classList.add('intro-static'); gl = null; return; }
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.remove(); root.classList.add('intro-static'); gl = null; return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['uRes', 'uT', 'uY', 'uSq', 'uImp', 'uExit', 'uRot', 'uAcc', 'uSeg', 'uSegA'].forEach(n => U[n] = gl.getUniformLocation(prog, n));

  // couleur d'accent choisie par le joueur
  let acc = [1, 0.15, 0];
  try {
    const a = (localStorage.getItem('cu_accent') || '').replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(a)) acc = [0, 2, 4].map(i => parseInt(a.substr(i, 2), 16) / 255);
    acc = acc.map(c => Math.pow(c, 2.2));
  } catch (e) {}
  gl.uniform3fv(U.uAcc, acc);

  /* résolution : plafonnée et réduite automatiquement si l'appareil peine */
  let scale = Math.min(window.devicePixelRatio || 1, 1.5);
  function resize() {
    const w = innerWidth, h = innerHeight;
    let s = scale; if (w * h * s * s > 1.5e6) s = Math.sqrt(1.5e6 / (w * h));
    cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.uRes, cv.width, cv.height);
  }
  resize(); addEventListener('resize', resize);

  /* hypercube 4D : 16 sommets, 32 arêtes, rotations dans les plans XW, YZ, ZW */
  const V = []; for (let i = 0; i < 16; i++) V.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
  const E = []; for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) { const j = i ^ (1 << b); if (j > i) E.push([i, j]); }
  let TS = 1; const fitT = () => { TS = Math.min(1, (innerWidth / innerHeight) * 1.25); }; fitT(); addEventListener('resize', fitT);
  const seg = new Float32Array(128), segA = new Float32Array(32);
  function tesseract(t, k) {
    const a = t * 0.55, b = t * 0.37, c = t * 0.23 + 0.6;
    const P = V.map(v => {
      let [x, y, z, w] = v;
      [x, w] = [x * Math.cos(a) - w * Math.sin(a), x * Math.sin(a) + w * Math.cos(a)];
      [y, z] = [y * Math.cos(c) - z * Math.sin(c), y * Math.sin(c) + z * Math.cos(c)];
      [z, w] = [z * Math.cos(b) - w * Math.sin(b), z * Math.sin(b) + w * Math.cos(b)];
      const s4 = 1 / (2.6 - w); x *= s4; y *= s4; z *= s4;                    // 4D → 3D
      const s3 = 0.62 / (3.2 - z);                                           // 3D → écran
      return [x * s3 * 1.9 * TS, y * s3 * 1.9 * TS + 0.2, w];
    });
    E.forEach(([i, j], n) => {
      seg[n * 4] = P[i][0]; seg[n * 4 + 1] = P[i][1]; seg[n * 4 + 2] = P[j][0]; seg[n * 4 + 3] = P[j][1];
      segA[n] = k * (0.35 + 0.35 * ((P[i][2] + P[j][2]) / 2 + 1));
    });
    gl.uniform4fv(U.uSeg, seg); gl.uniform1fv(U.uSegA, segA);
  }

  /* physique du ballon : chute, rebonds amortis, écrasement, puis dribble tant que l'app charge */
  let y = SHORT ? 2.4 : 4.6, v = 0, last = 0, impactAt = -9, sqAmp = 0, rest = false, restAt = 0, spin = 0, spinV = 3.2;
  const G = 18;
  function rotM() {
    const ax = 0.35, cy = Math.cos(spin), sy = Math.sin(spin), cx = Math.cos(ax), sx = Math.sin(ax);
    // rotation autour d'un axe légèrement incliné
    return new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
  }
  let frames = 0, slow = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = (now - T0) / 1000, dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016); last = now;
    if (frames < 24) { frames++; if (dt > 0.028) slow++; if (frames === 24 && slow > 12 && scale > 0.6) { scale *= 0.66; resize(); } }
    if (!rest) {
      v -= G * dt; y += v * dt;
      if (y < 1) {
        y = 1; const imp = -v; v = imp * 0.58; impactAt = t; sqAmp = Math.min(0.22, imp * 0.022);
        spinV *= 0.75;
        if (v < 1.6) { v = 0; rest = true; restAt = t; }
      }
    } else if (t - restAt > 1.1 && !done) { rest = false; v = 6.2; spinV = 2.4; }  // dribble pendant le chargement
    spin += spinV * dt;
    const ts = t - impactAt, sq = sqAmp * Math.exp(-ts * 9) * Math.cos(ts * 28);
    const ex = done ? Math.min(1, (now - exitAt) / 650) : 0;
    gl.uniform1f(U.uT, t); gl.uniform1f(U.uY, y); gl.uniform1f(U.uSq, Math.max(-0.08, sq));
    gl.uniform1f(U.uImp, ts < 1 ? ts : 2); gl.uniform1f(U.uExit, ex);
    gl.uniformMatrix3fv(U.uRot, false, rotM());
    tesseract(t, Math.min(1, t / 0.9));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else if (!done) { last = 0; raf = requestAnimationFrame(frame); } });
})();
