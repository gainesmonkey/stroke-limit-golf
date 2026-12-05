// Stroke Limit Golf - Offline-First Service Worker (v1.5)
// Cache-first for static app shell so offline scoring never breaks on Hole 14.
// Network-first for map tiles and external CDN assets; live course API calls pass through cleanly.

const CACHE_NAME = "slg-static-v3.5";
const TILE_CACHE_NAME = "slg-tiles-v1.5";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "./privacy.html",
  "./terms.html",
  "/styles.css",
  "/app.js",
  "/live-sync.js",
  "/scorecard.js",
  "/qr.js",
  "/gps.js",
  "/courses.js",
  "./course-search.js",
  "/manifest.json",
  "/logo-light.png",
  "/logo-dark.png",
  "/icon-192.png",
  "/icon-512.png",
  "/brand/slg_01_mully_mascot_transparent.png",
  "/brand/slg_03_varsity_monogram_transparent.png",
  "/brand/slg_04_pnw_woodblock_patch_transparent.png"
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

function isCourseApiRequest(url) {
  const host = url.hostname.toLowerCase();
  return (
    host.includes("nominatim.openstreetmap.org") ||
    host.includes("overpass-api.de") ||
    host.includes("overpass.kumi.systems") ||
    host.includes("overpass.private.coffee") ||
    host.includes("maps.mail.ru")
  );
}

function isMapTileRequest(url) {
  const host = url.hostname.toLowerCase();
  if (isCourseApiRequest(url)) return false;
  return (
    host.includes("arcgisonline.com") ||
    host.includes("tile.openstreetmap.org") ||
    host.includes("tile.")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Live course lookup APIs (Nominatim / Overpass) always go straight to network
  // (offline courses are cached locally in localStorage under slg_cached_courses_v1)
  if (isCourseApiRequest(url)) {
    return;
  }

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
