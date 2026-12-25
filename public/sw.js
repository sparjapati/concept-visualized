/*
 * Service worker for Concepts Visualized: lets the installed app open pages without a connection.
 *
 * - Pages (and Next's RSC payloads for client-side navigation): network first, so a new deploy shows on the next
 *   online visit; the last copy is kept and served when offline.
 * - /_next/static/*: cache first. Those files are content-hashed and never change under the same URL.
 * - Offline and never visited: a small page that lists the concept pages this device has cached.
 *
 * Bump VERSION to drop every cached copy on the next visit.
 */
const VERSION = "v1";
const PAGES = `cv-pages-${VERSION}`;
const ASSETS = `cv-assets-${VERSION}`;
const MAX_PAGES = 200;
const MAX_ASSETS = 400;
const PRECACHE = ["/", "/roadmap/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cv-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(networkFirst(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await store(ASSETS, request, response.clone(), MAX_ASSETS);
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) await store(PAGES, request, response.clone(), MAX_PAGES);
    return response;
  } catch (error) {
    // RSC payload URLs carry a changing ?_rsc= value, so match on the path alone.
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") return offlinePage();
    throw error;
  }
}

async function store(cacheName, request, response, max) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  // Oldest entries first: drop them once the cache passes its cap.
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

async function offlinePage() {
  const cache = await caches.open(PAGES);
  const paths = (await cache.keys())
    .map((r) => new URL(r.url).pathname)
    .filter((p) => /^\/concepts\/[a-z0-9-]+\/$/.test(p));
  const items = [...new Set(paths)]
    .sort()
    .map((p) => {
      const slug = p.split("/")[2];
      const title = slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
      return `<li><a href="${p}">${title}</a></li>`;
    })
    .join("");
  const list = items
    ? `<p>These pages are saved on this device:</p><ul>${items}</ul>`
    : "<p>Pages you open while online are saved here for next time.</p>";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline · Concepts Visualized</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.5;color:#171717;background:#fff}
@media (prefers-color-scheme:dark){body{color:#fafafa;background:#0a0a0a}a{color:#7ab0ff}}a{color:#1f6fd6}li{margin:.25rem 0}</style></head>
<body><h1>You’re offline</h1><p>This page hasn’t been saved on this device yet. <a href="/">Home</a> works offline.</p>${list}</body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
