// Ouverture instantanée et hors ligne : la page, les horaires et les icônes sont servis tout de suite depuis le cache,
// puis remis à jour en arrière-plan (la nouvelle version sert à l'ouverture suivante ; les horaires ne changent
// qu'une fois par semaine). Sans cache (première visite), le réseau. Le temps réel (/api/) et les sites tiers
// (polices, carte) ne passent pas par le cache.
const CACHE = 'bus-v2';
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
  const cle = url.pathname; // sans paramètres : une seule entrée par fichier
  const reseau = fetch(e.request).then((r) => {
    if (r.ok) {
      const copie = r.clone();
      caches.open(CACHE).then((c) => c.put(cle, copie));
    }
    return r;
  });
  e.waitUntil(reseau.catch(() => {}));
  e.respondWith(
    caches.match(cle).then((enCache) => enCache || reseau.catch(() => caches.match('/'))),
  );
});
