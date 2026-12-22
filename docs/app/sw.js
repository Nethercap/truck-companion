const CACHE_NAME = 'truckdash-v389';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './app.css?v=20261222b',
  './app.js?v=20261222b',
  './convoy.js?v=20261222b',
  './livemap.js?v=20261222b',
  './variants.js?v=20261222b',
  './pure.js?v=20261222b',
  './i18n.js?v=20261222b',
  './i18n_en_es.js?v=20261222b',
  '../dash/dash.js?v=20261222b',
  '../dash/dash.css?v=20261222b',
  '../dash/classic.js?v=20261222b',
  '../dash/classic.css?v=20261222b',
  '../dash/trucks.js?v=20261222b',
  '../dash/trucks.css?v=20261222b',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './vendor/maplibre-gl-5.24.0.js',
  './vendor/maplibre-gl-5.24.0.css',
  './vendor/pmtiles-4.5.0.js',
  './vendor/proj4-2.15.0.js',
];

// Lo que se guarda para tener sin red: el sitio y los datos del mapa. El
// relay no: /health o /version sacados de la cache dicen algo que ya no es
// cierto.
const CACHEABLE_ORIGINS = [self.location.origin, 'https://maps.trucksim-dash.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// Sin llegar al sitio. El cliente abre la app con ?backend=...&code=..., y con cada
// version nueva la cache arranca solo con './': esa direccion no estaba y el navegador
// daba ERR_FAILED teniendo la app guardada (Discord 22-12, algo cortaba
// trucksim-dash.com). Los parametros los lee la pagina, el HTML es el mismo. Solo para
// abrir la pagina: en los archivos el ?v= es la version y no se ignora.
async function fromCache(req) {
  const exact = await caches.match(req);
  if (exact || req.mode !== 'navigate') return exact || Response.error();
  return (await caches.match(req, { ignoreSearch: true })) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (!CACHEABLE_ORIGINS.includes(new URL(req.url).origin)) return;
  // Los tiles del mapa se piden por rango (pmtiles) y llegan como 206, que
  // la Cache API rechaza: cada tile se clonaba para nada y tiraba un error.
  if (req.headers.has('range')) return;
  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => fromCache(req))
  );
});
