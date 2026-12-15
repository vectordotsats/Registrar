// Registrar service worker — installable app + works without a connection.
//
// - App code (/_next/static): cache-first (file names change on every build)
// - Pages and their data requests: network-first; the last good copy is kept
//   so the app still opens offline
// - Supabase data reads (GET /rest/v1/…): network-first; the last good copy
//   is used offline (writes are never cached — stock movements recorded
//   offline wait in the app's own queue and are sent later)
// Page/data caches are cleared on sign-out (src/lib/offlineData.ts).
const STATIC_CACHE = "registrar-v3";
const PAGE_CACHE = "registrar-pages-v1";
const DATA_CACHE = "registrar-data-v1";
const KEEP = [STATIC_CACHE, PAGE_CACHE, DATA_CACHE];

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// Try the network; keep a copy of good answers; use the copy when offline
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok && (res.type === "basic" || res.type === "cors")) {
      cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Supabase data reads
  if (url.origin !== self.location.origin) {
    if (url.pathname.startsWith("/rest/v1/")) {
      event.respondWith(networkFirst(request, DATA_CACHE));
    }
    return;
  }

  // Never cache API routes (sign-in, sessions, lookups)
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for immutable hashed assets only. (Icons are intentionally
  // NOT cached here so an updated logo shows immediately.)
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) cache.put(request, res.clone());
        return res;
      }),
    );
    return;
  }

  // Pages (and Next.js page data): network-first, last good copy offline
  event.respondWith(networkFirst(request, PAGE_CACHE));
});
