// Service worker: aplikasi bisa dibuka tanpa internet dan dipasang di layar utama.
// - File aplikasi: ambil dari jaringan dulu (selalu versi terbaru), cadangan dari cache saat offline.
// - Mesin OCR dari CDN (tesseract): simpan di cache setelah dipakai sekali, supaya OCR jalan offline.
// - /api/*: tidak pernah di-cache.
const VERSION = 'kulak-v17';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app.js', '/core.js', '/idb.js', '/sync.js',
  '/master-ui.js', '/fab.js', '/mode.js', '/bantuan.js', '/laporan-ui.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png',
];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'unpkg.com', 'tessdata.projectnaptha.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION && key !== 'kulak-cdn') await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/dev-foto/')) return;
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(VERSION)).put(req, res.clone());
        return res;
      } catch {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') return caches.match('/index.html');
        throw new Error('offline');
      }
    })());
    return;
  }

  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open('kulak-cdn');
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })());
  }
});
