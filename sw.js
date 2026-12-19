// Offline-Funktion für die Slitherlink-App.
importScripts("version.js");
const CACHE_PREFIX = "slitherlink-";
const VERSION = CACHE_PREFIX + self.SLITHERLINK_VERSION.v;
const FILES = [
  "./", "./index.html", "./Slitherlink.html", "./manifest.webmanifest", "./version.js",
  "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.indexOf(CACHE_PREFIX) === 0 && key !== VERSION)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Eigene Dateien zuerst aus dem Cache, im Hintergrund aktualisieren.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.searchParams.has("check")) return;
  event.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(request, { ignoreSearch: true }).then((hit) => {
        const network = fetch(request, { cache: "no-cache" }).then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        }).catch(() => hit);
        return hit || network;
      })
    )
  );
});
