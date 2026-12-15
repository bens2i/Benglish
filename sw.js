const CACHE_NAME = "fluentloop-cache-v2";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/css/styles.css",
  "./assets/icons/icon-192.svg",
  "./assets/icons/icon-512.svg",
  "./assets/js/app.js",
  "./assets/js/storage.js",
  "./assets/js/srs.js",
  "./assets/js/audio.js",
  "./assets/js/speechDiff.js",
  "./assets/js/geminiBridge.js",
  "./assets/js/ui.js",
  "./data/lessons.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL_ASSETS);
      try {
        const res = await fetch("./data/lessons.json");
        if (res.ok) {
          const lessons = await res.json();
          const audioUrls = [];
          for (const lesson of lessons) {
            if (lesson.source !== "base") continue;
            for (const phrase of lesson.phrases || []) {
              audioUrls.push(`./data/audio/${lesson.id}/${phrase.id}.mp3`);
            }
          }
          await Promise.allSettled(audioUrls.map((url) => cache.add(url)));
        }
      } catch {
        // Offline or audio unavailable; app shell remains cached.
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
