/*
 * TebbDesk service worker. It does exactly one thing: when a page can't be loaded because there is no connection, show
 * the "no connection" page. It never stores pages, API answers, patient data or anything else: no cache but the
 * offline page itself and the icons.
 */
const CACHE = "tebbak-offline-v1";
const OFFLINE = ["/offline", "/en/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(OFFLINE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Only page navigations, only when the network fails; everything else goes straight to the network, untouched.
  if (req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(() => {
      const path = new URL(req.url).pathname;
      return caches
        .match(path.startsWith("/en") ? "/en/offline" : "/offline")
        .then((r) => r || Response.error());
    }),
  );
});
