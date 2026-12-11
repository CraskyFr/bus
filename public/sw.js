// Hors ligne : la page, les horaires et les icônes sont gardés en cache et resservis sans réseau
// (dans le bus, au parking). Toujours le réseau d'abord, pour ne jamais montrer un vieil horaire quand il y a du réseau.
// Le temps réel (/api/) et les sites tiers (polices, carte) ne passent pas par le cache.
const CACHE = 'bus-v1';
const COQUILLE = ['/', '/horaires.json', '/ponctualite.json', '/manifest.webmanifest', '/icone.svg', '/icone-180.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => Promise.all(COQUILLE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const copie = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copie));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('/'))),
  );
});
