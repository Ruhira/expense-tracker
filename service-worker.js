
const CACHE_NAME = "expense-tracker-v1";

const APP_FILES = [
  "/expense-tracker/",
  "/expense-tracker/index.html",
  "/expense-tracker/style.css",
  "/expense-tracker/script.js",
  "/expense-tracker/manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_FILES);
    })
  );

  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Do not cache Supabase or other external requests.
  if (url.origin !== self.location.origin) {
    return;
  }

  // Only handle GET requests.
  if (request.method !== "GET") {
    return;
  }

  // Do not cache files outside this application.
  if (!url.pathname.startsWith("/expense-tracker/")) {
    return;
  }

  // For HTML navigation, try network first.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }
          return response;
        })
        .catch(async () => {
          return (
            await caches.match(request)
          ) || (
            await caches.match("/expense-tracker/index.html")
          );
        })
    );
    return;
  }

  // For static assets, use cache first.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, copy);
          });
        }

        return response;
      });
    })
  );
});
