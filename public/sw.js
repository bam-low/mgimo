/* global self, caches, fetch, URL, Response */
// Кампус: офлайн-просмотр последнего открытого расписания.
// Кешируются только страницы расписания и главной (сеть в приоритете) и статика сборки.
// API, файлы заявок и портфолио не кешируются никогда. При выходе кеш очищается.
const PAGES = "campus-pages-v1";
const STATIC = "campus-static-v1";
const OFFLINE_PAGES = ["/today", "/schedule", "/teacher"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.add("/offline.html")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![PAGES, STATIC].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "campus:logout")
    event.waitUntil(caches.delete(PAGES));
});

function offlinePage(url) {
  return OFFLINE_PAGES.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Статика сборки неизменна по адресу: сначала кеш.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (request.mode !== "navigate") return;
  event.respondWith(
    fetch(request)
      .then((res) => {
        // Только успешные страницы без перенаправления на вход.
        if (offlinePage(url) && res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(PAGES).then((c) => c.put(url.pathname + url.search, copy));
        }
        return res;
      })
      .catch(async () => {
        if (offlinePage(url)) {
          const cache = await caches.open(PAGES);
          const hit = (await cache.match(url.pathname + url.search)) || (await cache.match(url.pathname));
          if (hit) return hit;
        }
        return (await caches.match("/offline.html")) || Response.error();
      }),
  );
});
