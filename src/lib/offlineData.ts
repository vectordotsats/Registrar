"use client";

// The service worker keeps the last pages and data loaded, so the app opens
// without a connection (public/sw.js). Cleared on sign-out so the next
// person on this phone doesn't see it.
export const DATA_CACHE = "registrar-data-v1";
export const PAGE_CACHE = "registrar-pages-v1";

export async function clearOfflineData() {
  try {
    await Promise.all([caches.delete(DATA_CACHE), caches.delete(PAGE_CACHE)]);
  } catch {}
}
