/* CourtUp — service worker v7
   - Pages et code : réseau d'abord (mises à jour immédiates), cache en secours hors ligne
   - Bibliothèques (Firebase, Leaflet, polices, icônes) : cache d'abord
   - Jamais en cache : tuiles de carte, données Firebase, API */
const VERSION = 'courtup-v13.11.4';
const LIBS = VERSION + '-libs';
const SHELL = [
  './', './index.html', './css/style.css', './css/glass.css', './manifest.json',
  './js/config.js', './js/core.js', './js/auth.js', './js/feed.js', './js/map.js', './js/pluie.js', './js/matches.js',
  './js/messages.js', './js/profile.js', './js/notifs.js', './js/pro.js', './js/theme.js', './js/intro.js', './js/fx.js', './js/kb.js', './js/overlay.js', './js/hub.js', './js/calls.js', './js/app.js', './js/onboard.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/court-default.jpg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // supprime tous les anciens caches (dont les tuiles accumulées par les versions précédentes)
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== LIBS && k !== 'cu-intro').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const LIB_RE = /fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|unpkg\.com\/leaflet|gstatic\.com\/firebasejs|cdn\.jsdelivr\.net\/npm\/@tensorflow|\/models\/nsfw\//;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/\/assets\/intro-/.test(url.pathname)) return;   // vidéo d'intro : gérée par intro.js (cache dédié)
  // fichiers JS/CSS versionnés (?v=x.y.z, le numéro change à chaque version) : cache d'abord = démarrage plus rapide
  if (url.origin === self.location.origin && /\.(js|css)$/.test(url.pathname) && url.searchParams.has('v')) {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  if (url.origin === self.location.origin && !LIB_RE.test(req.url)) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok && !url.pathname.endsWith('/action.html')) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }   // liens email : jamais en cache
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
    return;
  }
  if (LIB_RE.test(req.url)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(LIBS).then(c => c.put(req, copy)); }
      return res;
    })));
  }
  // tout le reste (tuiles, Firebase, API) : réseau direct, sans cache
});
self.addEventListener('push', e => {
  let d = { title: 'CourtUp', body: 'Tu as une nouvelle notification' };
  try { d = { ...d, ...e.data.json() }; } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
