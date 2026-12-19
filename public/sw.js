/*
 * Compassion Care service worker.
 *
 * Purpose: satisfy the "install as app" (PWA) criteria and give a graceful
 * offline message. Deliberately minimal and privacy-safe:
 *   - only same-origin GET requests are considered;
 *   - page navigations are network-first, so authenticated pages are never
 *     served from cache;
 *   - only the known public static assets (icons, manifest) are cached, so
 *     app code and API responses always come from the network.
 */

const CACHE = "compassion-care-static-v1";

const STATIC_ASSETS = [
  "/favicon.svg",
  "/favicon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
];

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Offline - Compassion Care</title>
  </head>
  <body style="font-family: system-ui, sans-serif; padding: 2rem; text-align: center;">
    <h1>You're offline</h1>
    <p>Reconnect to the internet to continue using Compassion Care.</p>
  </body>
</html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: always try the network first, with an offline fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
      ),
    );
    return;
  }

  // Only the known static assets are served cache-first. Everything else
  // (app bundles, Supabase requests, etc.) is left untouched.
  if (!STATIC_ASSETS.includes(url.pathname)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
