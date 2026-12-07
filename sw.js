// CourtUp Service Worker — Push Notifications
// Caches versionnés : l'ancien cache « courtup-v1 » (qui contenait les anciennes tuiles CARTO
// et des pages périmées) est supprimé à l'activation.
const STATIC_CACHE  = 'courtup-static-v5';
const TILE_CACHE    = 'courtup-tiles-v1';
const TILEJSON_CACHE= 'courtup-tilejson-v1';
const TILE_MAX      = 900;   // nombre max de tuiles / polices gardées hors-ligne

// ── Installation ─────────────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Installed');
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  console.log('[SW] Activated');
  event.waitUntil((async () => {
    const keep = new Set([STATIC_CACHE, TILE_CACHE, TILEJSON_CACHE]);
    for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k);
    await clients.claim();
  })());
});

// ── Push Events ──────────────────────────────
self.addEventListener('push', event => {
  let data = { title: 'CourtUp 🏀', body: 'Tu as une nouvelle notification !', icon: '/icon-192.png', badge: '/icon-72.png' };
  if (event.data) {
    try { data = { ...data, ...event.data.json() }; } catch(e) {}
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-72.png',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
    actions: data.actions || [
      { action: 'open', title: 'Ouvrir l\'app' },
      { action: 'close', title: 'Fermer' },
    ],
    requireInteraction: false,
    silent: false,
  };

  event.waitUntil(
    self.registration.showNotification(`🏀 ${data.title}`, options)
  );
});

// ── Notification Click ────────────────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'close') return;

  const url = event.notification.data?.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      // Focus existing window
      for (const client of list) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      // Open new window
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});

// ── Background Sync (optionnel) ───────────────
self.addEventListener('sync', event => {
  if (event.tag === 'sync-messages') {
    // Handle offline message sync if needed
    console.log('[SW] Background sync: messages');
  }
});

// ── Stratégies de cache ───────────────────────
// Fond de carte (OpenFreeMap vectoriel + OSM de secours) : tuiles en « cache d'abord », plafonnées.
const TILE_HOST = /^(tiles\.openfreemap\.org|tile\.openstreetmap\.org|[abc]\.tile\.openstreetmap\.fr)$/;

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
async function cacheFirst(event, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  try {
    const res = await fetch(event.request);
    if (res && res.ok) {
      event.waitUntil(cache.put(event.request, res.clone()).then(() => max && trim(cache, max)).catch(() => {}));
    }
    return res;
  } catch (e) { return Response.error(); }
}
async function networkFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(event.request);
    if (res && res.ok) event.waitUntil(cache.put(event.request, res.clone()).catch(() => {}));
    return res;
  } catch (e) {
    const hit = await cache.match(event.request);
    return hit || Response.error();
  }
}
async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  const net = fetch(event.request).then(res => {
    if (res && res.ok) event.waitUntil(cache.put(event.request, res.clone()).catch(() => {}));
    return res;
  }).catch(() => null);
  if (hit) { event.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch (e) { return; }

  // 1) Fond de carte
  if (TILE_HOST.test(url.hostname)) {
    // Le TileJSON change à chaque mise à jour des tuiles → réseau d'abord
    if (url.hostname === 'tiles.openfreemap.org' && /^\/(planet|liberty|bright|positron|dark)\/?$/.test(url.pathname)) {
      event.respondWith(networkFirst(event, TILEJSON_CACHE));
    } else {
      event.respondWith(cacheFirst(event, TILE_CACHE, TILE_MAX));
    }
    return;
  }

  // 2) Fichiers de l'application (même origine)
  if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return;
    // Page principale : toujours la dernière version si le réseau répond
    if (req.mode === 'navigate' || url.pathname === '/' || /\.html$/.test(url.pathname)) {
      event.respondWith(networkFirst(event, STATIC_CACHE));
    } else {
      event.respondWith(staleWhileRevalidate(event, STATIC_CACHE));
    }
  }
  // 3) Tout le reste (Firebase, API, images distantes…) : on ne s'en mêle pas.
});
