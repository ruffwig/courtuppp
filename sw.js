/* CourtUp — service worker
   - Coquille de l'app en cache (fonctionne hors ligne une fois chargée)
   - Réseau d'abord pour les pages et le code (les mises à jour arrivent tout de suite)
   - Jamais de cache pour Firebase / API */
const VERSION = 'courtup-v6.0.0';
const SHELL = [
  './', './index.html', './css/style.css', './manifest.json',
  './js/config.js', './js/core.js', './js/auth.js', './js/feed.js', './js/map.js', './js/matches.js',
  './js/messages.js', './js/profile.js', './js/notifs.js', './js/admin.js', './js/app.js',
  './icons/icon.svg', './icons/court-default.jpg', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const NEVER = /firestore\.googleapis|identitytoolkit|securetoken|firebasestorage|firebaseinstallations|open-meteo|nominatim|rss2json/;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (NEVER.test(req.url)) return;
  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin) {
    // réseau d'abord, cache en secours
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
    return;
  }
  // CDN (polices, icônes, Leaflet, SDK Firebase, tuiles de carte) : cache d'abord
  if (/fonts\.(googleapis|gstatic)|cdnjs|unpkg|gstatic\.com\/firebasejs|basemaps\.cartocdn/.test(req.url)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION + '-cdn').then(c => c.put(req, copy)); }
      return res;
    })));
  }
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
