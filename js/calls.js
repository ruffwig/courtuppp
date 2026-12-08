/* ════════════════════════════════════════════════════════
   CourtUp — appels vocaux / vidéo (WebRTC) — v2
   • Signalisation : calls/{id} + callerCandidates / calleeCandidates
   • Canal de contrôle direct (DataChannel) : raccrochage instantané pour les deux,
     état de la caméra, battements de cœur (détection d'un correspondant disparu)
   • Reconnexion automatique (redémarrage ICE) si le réseau change
   • Qualité vidéo adaptative selon le réseau (débit, résolution) + indicateur
   • Passage en vidéo à tout moment, sans renégociation
   ════════════════════════════════════════════════════════ */
const ICE = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...(CU_CONFIG.turnServers || [])],
  iceCandidatePoolSize: 4, bundlePolicy: 'max-bundle'
};
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const VIDEO_MAX = MOBILE ? 900000 : 1500000;          // débit vidéo max (bit/s)
const call = { id: null, role: null, pc: null, dc: null, peer: null, local: null, camTrack: null, videoTx: null, el: null, unsubs: [], startedAt: 0, timer: null, ring: null, facing: 'user', closeFn: null, ending: false, lastPing: 0, hb: null, stats: null, quality: 'good', restartN: 0, handledRestart: 0, lost: null, wake: null, prefetch: null };

/* ───────── Écoute des appels entrants ───────── */
function listenCalls() {
  if (S.isGuest || !window.RTCPeerConnection) return;
  const since = Date.now() - 60000;
  const unsub = db.collection('calls').where('to', '==', S.uid).onSnapshot(snap => {
    snap.docChanges().forEach(ch => {
      const c = { id: ch.doc.id, ...ch.doc.data() };
      const at = toDate(c.createdAt); if (at && at.getTime() < since) return;
      if (c.status === 'ringing' && ch.type !== 'removed') {
        if (call.id && call.id !== c.id) { db.collection('calls').doc(c.id).update({ status: 'busy', endedAt: TS() }).catch(() => {}); return; }
        if (!call.id) incoming(c);
      }
    });
  }, err => console.warn('calls', err));
  S.unsubs.push(unsub);
}

/* ───────── Interface ───────── */
function callUI(peer, statusTxt) {
  const el = document.createElement('section');
  el.className = 'call-view'; el.setAttribute('aria-label', 'Appel');
  el.innerHTML = `
    <video class="call-remote" id="call-remote" autoplay playsinline muted></video>
    <audio id="call-audio" autoplay></audio>
    <div class="call-peer" id="call-peer">${avatar(peer.name, peer.avatar, peer.id)}<b>${esc(peer.name || 'Joueur')}</b><span id="call-status">${esc(statusTxt)}</span></div>
    <div class="call-top"><span class="call-badge"><i class="fa-solid fa-lock"></i> Appel CourtUp</span><span class="call-q" id="call-q" title="Qualité de la connexion"><i></i><i></i><i></i></span><span class="call-time" id="call-time"></span></div>
    <video class="call-local hidden" id="call-local" autoplay playsinline muted></video>
    <div class="call-bar" id="call-bar"></div>`;
  $('#layers').appendChild(el);
  requestAnimationFrame(() => el.classList.add('open'));
  return el;
}
function setStatus(t) { const s = $('#call-status'); if (s) s.textContent = t; const v = $('.call-view'); if (v) v.classList.toggle('has-status', !!t); }
function bar(html) { const b = $('#call-bar'); if (b) b.innerHTML = html; }
function activeBar() {
  const mic = call.local && call.local.getAudioTracks()[0];
  const micOn = mic ? mic.enabled : false;
  const camOn = !!(call.camTrack && call.camTrack.readyState === 'live');
  bar(`<button class="call-btn ${micOn ? '' : 'off'}" data-call="mic" aria-label="Micro"><i class="fa-solid ${micOn ? 'fa-microphone' : 'fa-microphone-slash'}"></i><small>${micOn ? 'Micro' : 'Coupé'}</small></button>
    <button class="call-btn ${camOn ? 'on' : ''}" data-call="cam" aria-label="Caméra"><i class="fa-solid ${camOn ? 'fa-video' : 'fa-video-slash'}"></i><small>${camOn ? 'Vidéo' : 'Passer en vidéo'}</small></button>
    ${camOn ? `<button class="call-btn" data-call="flip" aria-label="Changer de caméra"><i class="fa-solid fa-camera-rotate"></i><small>Retourner</small></button>` : ''}
    <button class="call-btn end" data-call="hang" aria-label="Raccrocher"><i class="fa-solid fa-phone-slash"></i><small>Raccrocher</small></button>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-call]'); if (!b) return;
  const k = b.dataset.call;
  if (k === 'hang') hangUp();
  if (k === 'mic') { const t = call.local && call.local.getAudioTracks()[0]; if (t) { t.enabled = !t.enabled; activeBar(); } }
  if (k === 'cam') toggleCam();
  if (k === 'flip') flipCam();
  if (k === 'accept') accept(false);
  if (k === 'acceptVideo') accept(true);
  if (k === 'decline') decline();
});

/* Sonnerie générée */
function startRing(outgoing) {
  stopRing();
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const beep = () => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = outgoing ? 425 : 660; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(outgoing ? 0.05 : 0.12, ctx.currentTime + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (outgoing ? 1.2 : 0.8));
      o.start(); o.stop(ctx.currentTime + 1.3);
      if (!outgoing && navigator.vibrate) navigator.vibrate([400, 200, 400]);
    };
    beep(); const iv = setInterval(beep, outgoing ? 3000 : 1800);
    call.ring = () => { clearInterval(iv); ctx.close().catch(() => {}); };
  } catch (e) {}
}
function stopRing() { if (call.ring) { call.ring(); call.ring = null; } }

/* ───────── Médias ───────── */
const AUDIO_C = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
async function getMic() {
  if (call.prefetch) { const p = call.prefetch; call.prefetch = null; try { const s = await p; if (s) return s; } catch (e) {} }
  try { return await navigator.mediaDevices.getUserMedia({ audio: AUDIO_C, video: false }); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Autorise le micro pour appeler' : 'Micro indisponible', '🎙️', 'err'); throw e; }
}
function videoConstraints() {
  return { facingMode: call.facing, width: { ideal: MOBILE ? 960 : 1280 }, height: { ideal: MOBILE ? 540 : 720 }, frameRate: { ideal: 24, max: 30 } };
}
async function tuneVideoSender(level = call.quality) {
  const s = call.videoTx && call.videoTx.sender; if (!s || !s.track) return;
  try {
    const p = s.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}];
    const e = p.encodings[0];
    e.maxBitrate = level === 'poor' ? 300000 : level === 'fair' ? 600000 : VIDEO_MAX;
    e.scaleResolutionDownBy = level === 'poor' ? 2 : 1;
    e.maxFramerate = level === 'poor' ? 15 : 30;
    p.degradationPreference = 'maintain-framerate';
    await s.setParameters(p);
  } catch (err) {}
}

/* ───────── Connexion ───────── */
function makePC(candCol) {
  const pc = new RTCPeerConnection(ICE);
  const ref = db.collection('calls').doc(call.id);
  pc.onicecandidate = e => { if (e.candidate) ref.collection(candCol).add(e.candidate.toJSON()).catch(() => {}); };
  pc.ontrack = e => {
    if (e.track.kind === 'audio') { const a = $('#call-audio'); if (a) { a.srcObject = new MediaStream([e.track]); a.play().catch(() => {}); } }
    if (e.track.kind === 'video') { const v = $('#call-remote'); if (v) { v.srcObject = new MediaStream([e.track]); v.play().catch(() => {}); } }
  };
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (st === 'connected') {
      clearTimeout(call.lost); call.lost = null;
      if (!call.startedAt) { startTimer(); startMonitors(); }
      setStatus(''); tuneVideoSender();
    }
    if (st === 'disconnected') { setStatus('Reconnexion…'); scheduleRestart(3000); }
    if (st === 'failed') { setStatus('Reconnexion…'); scheduleRestart(0); }
    if (st === 'closed') endLocal('ended');
  };
  // canal de contrôle direct, créé des deux côtés (négocié) : disponible dès la connexion
  const dc = pc.createDataChannel('ctl', { negotiated: true, id: 0, ordered: true });
  dc.onmessage = e => { let m = {}; try { m = JSON.parse(e.data); } catch (_) {} onCtl(m); };
  call.dc = dc;
  return pc;
}
function sendCtl(m) { try { if (call.dc && call.dc.readyState === 'open') call.dc.send(JSON.stringify(m)); } catch (e) {} }
function onCtl(m) {
  call.lastPing = Date.now();
  if (m.t === 'bye') { setStatus('Appel terminé'); endLocal('ended', false); }
  if (m.t === 'video') { const v = $('.call-view'); if (v) v.classList.toggle('remote-video', !!m.on); }
}
function startTimer() {
  call.startedAt = Date.now();
  clearInterval(call.timer);
  call.timer = setInterval(() => { const s = Math.floor((Date.now() - call.startedAt) / 1000); const t = $('#call-time'); if (t) t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
}
/* Battements de cœur + qualité réseau */
function startMonitors() {
  call.lastPing = Date.now();
  clearInterval(call.hb);
  call.hb = setInterval(() => {
    sendCtl({ t: 'ping' });
    // plus de nouvelles du correspondant depuis 15 s alors que le canal est fermé : appel perdu
    if (Date.now() - call.lastPing > 15000 && call.pc && call.pc.connectionState !== 'connected') { setStatus('Connexion perdue'); endLocal('ended', true); }
  }, 2000);
  clearInterval(call.stats);
  call.stats = setInterval(checkQuality, 3000);
  try { navigator.wakeLock && navigator.wakeLock.request('screen').then(w => call.wake = w).catch(() => {}); } catch (e) {}
}
let prevStats = null;
async function checkQuality() {
  if (!call.pc) return;
  try {
    const r = await call.pc.getStats(); let rtt = 0, lost = 0, recv = 0;
    r.forEach(s => {
      if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated) rtt = s.currentRoundTripTime || rtt;
      if (s.type === 'inbound-rtp') { lost += s.packetsLost || 0; recv += s.packetsReceived || 0; }
    });
    const dl = prevStats ? lost - prevStats.lost : 0, dr = prevStats ? recv - prevStats.recv : 0;
    prevStats = { lost, recv };
    const loss = dr + dl > 0 ? dl / (dr + dl) : 0;
    const q = rtt > 0.6 || loss > 0.08 ? 'poor' : rtt > 0.3 || loss > 0.03 ? 'fair' : 'good';
    const el = $('#call-q'); if (el) el.className = 'call-q ' + q;
    if (q !== call.quality) { call.quality = q; tuneVideoSender(q); }
  } catch (e) {}
}
/* Reconnexion : l'appelant relance la négociation ICE */
function scheduleRestart(delay) {
  if (call.restartTO || !call.pc) return;
  call.restartTO = setTimeout(async () => {
    call.restartTO = null;
    if (!call.pc || call.pc.connectionState === 'connected') return;
    if (call.role === 'caller') {
      try {
        call.restartN++;
        const offer = await call.pc.createOffer({ iceRestart: true });
        await call.pc.setLocalDescription(offer);
        await db.collection('calls').doc(call.id).update({ restart: { n: call.restartN, offer: { type: offer.type, sdp: offer.sdp } } });
      } catch (e) {}
    }
    // abandon si toujours coupé au bout de 20 s
    clearTimeout(call.lost);
    call.lost = setTimeout(() => { if (call.pc && call.pc.connectionState !== 'connected') { setStatus('Connexion perdue'); hangUp(); } }, 20000);
  }, delay);
}
function watchCall() {
  call.unsubs.push(db.collection('calls').doc(call.id).onSnapshot(async d => {
    if (!d.exists) return endLocal('ended', true);
    const c = d.data();
    if (call.role === 'caller' && c.answer && call.pc && !call.pc.currentRemoteDescription) {
      stopRing(); setStatus('Connexion…');
      await call.pc.setRemoteDescription(new RTCSessionDescription(c.answer)).catch(e => console.warn(e));
      activeBar();
    }
    // reconnexion demandée par l'appelant
    if (call.role === 'callee' && c.restart && c.restart.n > call.handledRestart && call.pc) {
      call.handledRestart = c.restart.n;
      try {
        await call.pc.setRemoteDescription(new RTCSessionDescription(c.restart.offer));
        const ans = await call.pc.createAnswer(); await call.pc.setLocalDescription(ans);
        await db.collection('calls').doc(call.id).update({ restartAnswer: { n: c.restart.n, answer: { type: ans.type, sdp: ans.sdp } } });
      } catch (e) {}
    }
    if (call.role === 'caller' && c.restartAnswer && c.restartAnswer.n === call.restartN && call.pc && call.pc.signalingState === 'have-local-offer') {
      call.pc.setRemoteDescription(new RTCSessionDescription(c.restartAnswer.answer)).catch(() => {});
    }
    const vid = (c.videoOn || {})[call.peer && call.peer.id];
    const view = $('.call-view'); if (view && vid !== undefined && !(call.dc && call.dc.readyState === 'open')) view.classList.toggle('remote-video', !!vid);
    if (['declined', 'ended', 'missed', 'busy', 'failed'].includes(c.status)) {
      const msg = { declined: 'Appel refusé', busy: 'Occupé', missed: 'Pas de réponse', ended: 'Appel terminé', failed: 'Échec de l\'appel' }[c.status];
      setStatus(msg); endLocal(c.status, false);
    }
  }));
  const other = call.role === 'caller' ? 'calleeCandidates' : 'callerCandidates';
  call.unsubs.push(db.collection('calls').doc(call.id).collection(other).onSnapshot(s => {
    s.docChanges().forEach(ch => { if (ch.type === 'added' && call.pc) call.pc.addIceCandidate(new RTCIceCandidate(ch.doc.data())).catch(() => {}); });
  }));
}

/** Lancer un appel (video = démarrer directement en vidéo) */
async function startCall(pid, name, av, video = false) {
  if (!requireAccount('passer des appels')) return;
  if (!window.RTCPeerConnection || !navigator.mediaDevices) return toast('Ton navigateur ne gère pas les appels', '⚠️', 'err');
  if (call.id) return toast('Un appel est déjà en cours', 'ℹ️');
  const peer = { id: pid, name: name || (S.playersById[pid] || {}).name || 'Joueur', avatar: av || (S.playersById[pid] || {}).avatarUrl || '' };
  let local;
  try { local = await getMic(); } catch (e) { return; }
  const ref = db.collection('calls').doc();
  Object.assign(call, { id: ref.id, role: 'caller', peer, local, startedAt: 0, ending: false, facing: 'user', restartN: 0, quality: 'good' });
  prevStats = null;
  call.el = callUI(peer, 'Appel en cours…');
  call.closeFn = () => hangUp(); pushLayer(call.closeFn);
  bar(`<button class="call-btn end" data-call="hang" aria-label="Annuler"><i class="fa-solid fa-phone-slash"></i><small>Annuler</small></button>`);
  startRing(true);
  call.pc = makePC('callerCandidates');
  local.getAudioTracks().forEach(t => call.pc.addTrack(t, local));
  call.videoTx = call.pc.addTransceiver('video', { direction: 'sendrecv' });
  const offer = await call.pc.createOffer();
  await call.pc.setLocalDescription(offer);
  await ref.set({
    from: S.uid, fromName: S.name, fromAvatar: S.avatar || '', to: pid, toName: peer.name, toAvatar: peer.avatar,
    status: 'ringing', offer: { type: offer.type, sdp: offer.sdp }, videoOn: { [S.uid]: false }, createdAt: TS()
  });
  watchCall();
  if (video) toggleCam();
  setTimeout(() => {
    if (call.id === ref.id && !call.startedAt && call.pc && !call.pc.currentRemoteDescription) {
      ref.update({ status: 'missed', endedAt: TS() }).catch(() => {});
      notify(pid, { type: 'message', title: 'Appel manqué', body: S.name + " a essayé de t'appeler" });
    }
  }, 40000);
}
window.startCall = startCall;

function incoming(c) {
  if (isBlocked(c.from)) { db.collection('calls').doc(c.id).update({ status: 'declined', endedAt: TS() }).catch(() => {}); return; }
  Object.assign(call, { id: c.id, role: 'callee', peer: { id: c.from, name: c.fromName, avatar: c.fromAvatar }, startedAt: 0, ending: false, offer: c.offer, facing: 'user', handledRestart: 0, quality: 'good' });
  prevStats = null;
  call.el = callUI(call.peer, 'Appel entrant…');
  call.el.classList.add('incoming');
  call.closeFn = () => decline(); pushLayer(call.closeFn);
  bar(`<button class="call-btn end" data-call="decline"><i class="fa-solid fa-phone-slash"></i><small>Refuser</small></button>
    <button class="call-btn accept" data-call="acceptVideo"><i class="fa-solid fa-video"></i><small>Vidéo</small></button>
    <button class="call-btn accept" data-call="accept"><i class="fa-solid fa-phone"></i><small>Répondre</small></button>`);
  startRing(false);
  // micro préparé pendant la sonnerie si déjà autorisé : décroché instantané
  try { navigator.permissions && navigator.permissions.query({ name: 'microphone' }).then(p => { if (p.state === 'granted' && call.role === 'callee' && !call.pc) call.prefetch = navigator.mediaDevices.getUserMedia({ audio: AUDIO_C }); }).catch(() => {}); } catch (e) {}
  call.unsubs.push(db.collection('calls').doc(c.id).onSnapshot(d => {
    const s = d.exists ? d.data().status : 'ended';
    if (s !== 'ringing' && !call.startedAt && call.role === 'callee' && !call.pc) { setStatus(s === 'missed' ? 'Appel manqué' : 'Appel annulé'); endLocal(s, true); }
  }));
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Appel CourtUp', { body: (c.fromName || 'Un joueur') + " t'appelle", tag: 'call-' + c.id, icon: './icons/icon-192.png' }); } catch (e) {}
  }
}
async function accept(withVideo) {
  stopRing();
  call.unsubs.forEach(u => u()); call.unsubs = [];
  let local;
  try { local = await getMic(); } catch (e) { return decline(); }
  call.local = local;
  call.el.classList.remove('incoming');
  setStatus('Connexion…');
  call.pc = makePC('calleeCandidates');
  await call.pc.setRemoteDescription(new RTCSessionDescription(call.offer));
  local.getAudioTracks().forEach(t => call.pc.addTrack(t, local));
  call.videoTx = call.pc.getTransceivers().find(t => t.receiver.track && t.receiver.track.kind === 'video');
  if (call.videoTx) call.videoTx.direction = 'sendrecv';
  const answer = await call.pc.createAnswer();
  await call.pc.setLocalDescription(answer);
  await db.collection('calls').doc(call.id).update({ answer: { type: answer.type, sdp: answer.sdp }, status: 'accepted', acceptedAt: TS(), ['videoOn.' + S.uid]: false });
  watchCall();
  activeBar();
  if (withVideo) toggleCam();
}
async function decline() {
  stopRing();
  if (call.prefetch) { call.prefetch.then(s => s && s.getTracks().forEach(t => t.stop())).catch(() => {}); call.prefetch = null; }
  if (call.id) await db.collection('calls').doc(call.id).update({ status: 'declined', endedAt: TS() }).catch(() => {});
  endLocal('declined', true);
}

/* ───────── Vidéo à tout moment ───────── */
async function toggleCam() {
  if (!call.pc || !call.videoTx) return;
  const ref = db.collection('calls').doc(call.id);
  if (call.camTrack && call.camTrack.readyState === 'live') {
    call.camTrack.stop(); call.camTrack = null;
    await call.videoTx.sender.replaceTrack(null);
    $('#call-local').classList.add('hidden');
    sendCtl({ t: 'video', on: false });
    ref.update({ ['videoOn.' + S.uid]: false }).catch(() => {});
  } else {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: videoConstraints() });
      call.camTrack = s.getVideoTracks()[0];
      try { call.camTrack.contentHint = 'motion'; } catch (e) {}
      await call.videoTx.sender.replaceTrack(call.camTrack);
      tuneVideoSender();
      const lv = $('#call-local'); lv.srcObject = new MediaStream([call.camTrack]); lv.classList.remove('hidden'); lv.classList.toggle('mirror', call.facing === 'user');
      sendCtl({ t: 'video', on: true });
      ref.update({ ['videoOn.' + S.uid]: true }).catch(() => {});
    } catch (e) { toast(e.name === 'NotAllowedError' ? 'Autorise la caméra pour passer en vidéo' : 'Caméra indisponible', '📷', 'err'); }
  }
  if (call.startedAt || call.role === 'callee' || (call.pc && call.pc.currentRemoteDescription)) activeBar();
}
async function flipCam() {
  if (!call.camTrack) return;
  call.facing = call.facing === 'user' ? 'environment' : 'user';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: videoConstraints() });
    const t = s.getVideoTracks()[0]; const old = call.camTrack;
    await call.videoTx.sender.replaceTrack(t); call.camTrack = t; old && old.stop();
    const lv = $('#call-local'); lv.srcObject = new MediaStream([t]); lv.classList.toggle('mirror', call.facing === 'user');
  } catch (e) { toast('Impossible de changer de caméra', '📷', 'err'); }
}
// appli en arrière-plan : on met la caméra en pause (batterie, données), le son continue
document.addEventListener('visibilitychange', () => {
  if (!call.camTrack || call.camTrack.readyState !== 'live') return;
  call.camTrack.enabled = !document.hidden;
  sendCtl({ t: 'video', on: !document.hidden });
});

/* ───────── Fin d'appel (pour les deux) ───────── */
async function hangUp() {
  if (!call.id) return;
  // 1) signal direct instantané au correspondant
  sendCtl({ t: 'bye' }); sendCtl({ t: 'bye' });
  // 2) état dans la base (secours si le canal direct n'est pas ouvert)
  const wasConnected = !!call.startedAt;
  const id = call.id, role = call.role, peer = call.peer;
  endLocal('ended', true);
  await db.collection('calls').doc(id).update({ status: wasConnected || role === 'callee' ? 'ended' : 'missed', endedAt: TS(), endedBy: S.uid }).catch(() => {});
  if (!wasConnected && role === 'caller') notify(peer.id, { type: 'message', title: 'Appel manqué', body: S.name + " a essayé de t'appeler" });
}
function endLocal(reason, quick) {
  if (call.ending || !call.id) return; call.ending = true;
  stopRing(); clearInterval(call.timer); clearInterval(call.hb); clearInterval(call.stats); clearTimeout(call.lost); clearTimeout(call.restartTO); call.restartTO = null;
  const dur = call.startedAt ? Math.round((Date.now() - call.startedAt) / 1000) : 0;
  const hadVideo = !!call.camTrack || ($('.call-view') && $('.call-view').classList.contains('remote-video'));
  call.unsubs.forEach(u => { try { u(); } catch (e) {} }); call.unsubs = [];
  const pc = call.pc; setTimeout(() => { try { pc && pc.close(); } catch (e) {} }, 300); // laisse partir le « bye »
  [call.local, call.camTrack && new MediaStream([call.camTrack])].forEach(s => s && s.getTracks().forEach(t => t.stop()));
  try { call.wake && call.wake.release(); } catch (e) {}
  if (call.role === 'caller' && call.peer) {
    const txt = dur ? `📞 Appel ${hadVideo ? 'vidéo' : 'vocal'} · ${Math.floor(dur / 60)} min ${String(dur % 60).padStart(2, '0')} s` : (reason === 'declined' ? '📞 Appel refusé' : reason === 'busy' ? '📞 Correspondant occupé' : '📞 Appel manqué');
    sendDirect(call.peer.id, call.peer.name, call.peer.avatar, txt).catch(() => {});
  }
  const el = call.el;
  if (call.closeFn) dropLayer(call.closeFn);
  if (dur) toast(`Appel terminé · ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`, '📞');
  Object.assign(call, { id: null, role: null, pc: null, dc: null, peer: null, local: null, camTrack: null, videoTx: null, el: null, startedAt: 0, closeFn: null, offer: null, wake: null });
  setTimeout(() => { if (el) { el.classList.remove('open'); setTimeout(() => el.remove(), 350); } call.ending = false; }, quick ? 250 : 1200);
}
window.addEventListener('pagehide', () => { if (call.id) { sendCtl({ t: 'bye' }); db.collection('calls').doc(call.id).update({ status: 'ended', endedAt: TS() }).catch(() => {}); } });

A.callAudio = () => { if (chat.peer) startCall(chat.peer.id, chat.peer.name, chat.peer.avatar, false); };
A.callVideo = () => { if (chat.peer) startCall(chat.peer.id, chat.peer.name, chat.peer.avatar, true); };
