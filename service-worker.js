const CACHE_PREFIX = "stride-app-";
const CACHE_NAME = CACHE_PREFIX + "v12";

// Keep this list explicit: installation only succeeds after a complete,
// internally consistent copy of the app shell has been downloaded.
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.v12.css",
  "./exercises.js",
  "./script.js",
  "./active-workout.v12.js",
  "./history.v12.js",
  "./exercise-progress.js",
  "./pwa.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", event => {
  const requests = APP_SHELL.map(path => new Request(path, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(requests)));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data === "stride-release") {
    event.ports[0]?.postMessage(CACHE_NAME);
  }
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    const appRoot = new URL("./", self.location.href);
    const appIndex = new URL("./index.html", self.location.href);
    if ([appRoot.pathname, appIndex.pathname].includes(url.pathname)) {
      // Keep app HTML paired with the scripts from this worker's release.
      event.respondWith(caches.open(CACHE_NAME).then(async cache =>
        (await cache.match("./index.html")) || fetch(request)
      ));
      return;
    }
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () =>
          (await caches.match(request, { cacheName: CACHE_NAME, ignoreSearch: true })) ||
          caches.match("./index.html", { cacheName: CACHE_NAME })
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: CACHE_NAME }).then(cached => cached || fetch(request))
  );
});
