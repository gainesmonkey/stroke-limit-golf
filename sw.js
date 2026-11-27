// Stroke Limit Golf - Offline-First Service Worker (v1.3)
// Cache-first for static app shell so offline scoring never breaks on Hole 14.
// Network-first for map tiles and external CDN assets.

const CACHE_NAME = "slg-static-v1.3";
const TILE_CACHE_NAME = "slg-tiles-v1.3";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/scorecard.js",
  "/qr.js",
  "/gps.js",
  "/courses.js",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== TILE_CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isMapTileRequest(url) {
  const host = url.hostname.toLowerCase();
  return (
    host.includes("arcgisonline.com") ||
    host.includes("openstreetmap.org") ||
    host.includes("tile.")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Network-first for map tiles so satellite/map imagery stays fresh when online
  // and falls back gracefully to cached tiles when cell signal drops.
  if (isMapTileRequest(url)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(TILE_CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Same-origin static assets: cache-first with network fallback and index.html fallback on navigation
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === "basic") {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => {
            if (req.mode === "navigate") {
              return caches.match("/index.html");
            }
            return new Response("Offline", { status: 503, statusText: "Offline" });
          });
      })
    );
    return;
  }

  // External static CDNs (Leaflet, Google Fonts): network-first with cache fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
