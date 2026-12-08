/* ════════════════════════════════════════════════════════
   CourtUp — appels vocaux / vidéo (WebRTC)
   Signalisation : calls/{id} + sous-collections callerCandidates / calleeCandidates
   Un appel vocal peut passer en vidéo à tout moment (sans renégociation :
   un canal vidéo est réservé dès le départ, la caméra y est branchée à la demande).
   ════════════════════════════════════════════════════════ */
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...(CU_CONFIG.turnServers || [])] };
const call = { id: null, role: null, pc: null, peer: null, local: null, camTrack: null, el: null, unsubs: [], startedAt: 0, timer: null, ring: null, facing: 'user', closeFn: null, ending: false };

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
    <video class="call-remote" id="call-remote" autoplay playsinline></video>
    <audio id="call-audio" autoplay></audio>
    <div class="call-peer" id="call-peer">${avatar(peer.name, peer.avatar, peer.id)}<b>${esc(peer.name || 'Joueur')}</b><span id="call-status">${esc(statusTxt)}</span></div>
    <div class="call-top"><span class="call-badge"><i class="fa-solid fa-lock"></i> Appel CourtUp</span><span class="call-time" id="call-time"></span></div>
    <video class="call-local hidden" id="call-local" autoplay playsinline muted></video>
    <div class="call-bar" id="call-bar"></div>`;
  $('#layers').appendChild(el);
  requestAnimationFrame(() => el.classList.add('open'));
  return el;
}
function setStatus(t) { const s = $('#call-status'); if (s) s.textContent = t; }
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

/* Sonnerie (générée, sans fichier audio) */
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

/* ───────── Connexion ───────── */
async function getMic() {
  try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Autorise le micro pour appeler' : 'Micro indisponible', '🎙️', 'err'); throw e; }
}
function makePC(candCol) {
  const pc = new RTCPeerConnection(ICE);
  const ref = db.collection('calls').doc(call.id);
  pc.onicecandidate = e => { if (e.candidate) ref.collection(candCol).add(e.candidate.toJSON()).catch(() => {}); };
  const remote = new MediaStream();
  pc.ontrack = e => {
    remote.addTrack(e.track);
    if (e.track.kind === 'audio') { const a = $('#call-audio'); if (a) { a.srcObject = new MediaStream([e.track]); a.play().catch(() => {}); } }
    if (e.track.kind === 'video') { const v = $('#call-remote'); if (v) { v.srcObject = new MediaStream([e.track]); v.play().catch(() => {}); } }
  };
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (st === 'connected') { if (!call.startedAt) startTimer(); setStatus(''); }
    if (st === 'disconnected') setStatus('Connexion instable…');
    if (st === 'failed') { setStatus('Connexion impossible'); toast("L'appel n'a pas pu se connecter (réseau trop restrictif)", '📶', 'err'); setTimeout(() => endLocal('failed'), 1500); }
  };
  return pc;
}
function startTimer() {
  call.startedAt = Date.now();
  clearInterval(call.timer);
  call.timer = setInterval(() => { const s = Math.floor((Date.now() - call.startedAt) / 1000); const t = $('#call-time'); if (t) t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
}
function watchCall() {
  call.unsubs.push(db.collection('calls').doc(call.id).onSnapshot(async d => {
    if (!d.exists) return endLocal('ended');
    const c = d.data();
    if (call.role === 'caller' && c.answer && call.pc && !call.pc.currentRemoteDescription) {
      stopRing(); setStatus('Connexion…');
      await call.pc.setRemoteDescription(new RTCSessionDescription(c.answer)).catch(e => console.warn(e));
      activeBar();
    }
    // la caméra de l'autre : on affiche sa vidéo ou son avatar
    const vid = (c.videoOn || {})[call.peer.id];
    const view = $('.call-view'); if (view) view.classList.toggle('remote-video', !!vid);
    if (['declined', 'ended', 'missed', 'busy', 'failed'].includes(c.status)) {
      const msg = { declined: 'Appel refusé', busy: 'Occupé', missed: 'Pas de réponse', ended: 'Appel terminé', failed: 'Échec de l\'appel' }[c.status];
      setStatus(msg); endLocal(c.status);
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
  Object.assign(call, { id: ref.id, role: 'caller', peer, local, startedAt: 0, ending: false, facing: 'user' });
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
  // pas de réponse au bout de 40 s
  setTimeout(() => {
    if (call.id === ref.id && !call.startedAt && call.pc && !call.pc.currentRemoteDescription) {
      ref.update({ status: 'missed', endedAt: TS() }).catch(() => {});
      notify(pid, { type: 'message', title: 'Appel manqué', body: S.name + " a essayé de t'appeler" });
    }
  }, 40000);
}
window.startCall = startCall;

function incoming(c) {
  Object.assign(call, { id: c.id, role: 'callee', peer: { id: c.from, name: c.fromName, avatar: c.fromAvatar }, startedAt: 0, ending: false, offer: c.offer, facing: 'user' });
  call.el = callUI(call.peer, 'Appel entrant…');
  call.el.classList.add('incoming');
  call.closeFn = () => decline(); pushLayer(call.closeFn);
  bar(`<button class="call-btn end" data-call="decline"><i class="fa-solid fa-phone-slash"></i><small>Refuser</small></button>
    <button class="call-btn accept" data-call="acceptVideo"><i class="fa-solid fa-video"></i><small>Vidéo</small></button>
    <button class="call-btn accept" data-call="accept"><i class="fa-solid fa-phone"></i><small>Répondre</small></button>`);
  startRing(false);
  call.unsubs.push(db.collection('calls').doc(c.id).onSnapshot(d => {
    const s = d.exists ? d.data().status : 'ended';
    if (s !== 'ringing' && !call.startedAt && call.role === 'callee' && !call.pc) { setStatus(s === 'missed' ? 'Appel manqué' : 'Appel annulé'); endLocal(s); }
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
  if (call.id) await db.collection('calls').doc(call.id).update({ status: 'declined', endedAt: TS() }).catch(() => {});
  endLocal('declined');
}

/* ───────── Vidéo à tout moment ───────── */
async function toggleCam() {
  if (!call.pc || !call.videoTx) return;
  const ref = db.collection('calls').doc(call.id);
  if (call.camTrack && call.camTrack.readyState === 'live') {
    call.camTrack.stop(); call.camTrack = null;
    await call.videoTx.sender.replaceTrack(null);
    $('#call-local').classList.add('hidden');
    ref.update({ ['videoOn.' + S.uid]: false }).catch(() => {});
  } else {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: call.facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
      call.camTrack = s.getVideoTracks()[0];
      await call.videoTx.sender.replaceTrack(call.camTrack);
      const lv = $('#call-local'); lv.srcObject = new MediaStream([call.camTrack]); lv.classList.remove('hidden'); lv.classList.toggle('mirror', call.facing === 'user');
      ref.update({ ['videoOn.' + S.uid]: true }).catch(() => {});
    } catch (e) { toast(e.name === 'NotAllowedError' ? 'Autorise la caméra pour passer en vidéo' : 'Caméra indisponible', '📷', 'err'); }
  }
  if (call.startedAt || call.role === 'callee' || (call.pc && call.pc.currentRemoteDescription)) activeBar();
}
async function flipCam() {
  if (!call.camTrack) return;
  call.facing = call.facing === 'user' ? 'environment' : 'user';
  call.camTrack.stop(); call.camTrack = null;
  await toggleCam();
}

/* ───────── Fin d'appel ───────── */
async function hangUp() {
  if (!call.id) return;
  const wasConnected = !!call.startedAt;
  await db.collection('calls').doc(call.id).update({ status: call.startedAt || call.role === 'callee' ? 'ended' : 'missed', endedAt: TS() }).catch(() => {});
  if (!wasConnected && call.role === 'caller') notify(call.peer.id, { type: 'message', title: 'Appel manqué', body: S.name + " a essayé de t'appeler" });
  endLocal('ended');
}
function endLocal(reason) {
  if (call.ending || !call.id) return; call.ending = true;
  stopRing(); clearInterval(call.timer);
  const dur = call.startedAt ? Math.round((Date.now() - call.startedAt) / 1000) : 0;
  const hadVideo = !!call.camTrack || ($('.call-view') && $('.call-view').classList.contains('remote-video'));
  call.unsubs.forEach(u => { try { u(); } catch (e) {} }); call.unsubs = [];
  try { call.pc && call.pc.close(); } catch (e) {}
  [call.local, call.camTrack && new MediaStream([call.camTrack])].forEach(s => s && s.getTracks().forEach(t => t.stop()));
  // trace dans la discussion (écrite par l'appelant)
  if (call.role === 'caller' && call.peer) {
    const txt = dur ? `📞 Appel ${hadVideo ? 'vidéo' : 'vocal'} · ${Math.floor(dur / 60)} min ${String(dur % 60).padStart(2, '0')} s` : (reason === 'declined' ? '📞 Appel refusé' : reason === 'busy' ? '📞 Correspondant occupé' : '📞 Appel manqué');
    sendDirect(call.peer.id, call.peer.name, call.peer.avatar, txt).catch(() => {});
  }
  const el = call.el;
  if (call.closeFn) dropLayer(call.closeFn);
  Object.assign(call, { id: null, role: null, pc: null, peer: null, local: null, camTrack: null, videoTx: null, el: null, startedAt: 0, closeFn: null, offer: null });
  setTimeout(() => { if (el) { el.classList.remove('open'); setTimeout(() => el.remove(), 350); } call.ending = false; }, reason === 'ended' ? 300 : 1400);
}
window.addEventListener('pagehide', () => { if (call.id) db.collection('calls').doc(call.id).update({ status: 'ended', endedAt: TS() }).catch(() => {}); });

A.callAudio = () => { if (chat.peer) startCall(chat.peer.id, chat.peer.name, chat.peer.avatar, false); };
A.callVideo = () => { if (chat.peer) startCall(chat.peer.id, chat.peer.name, chat.peer.avatar, true); };
