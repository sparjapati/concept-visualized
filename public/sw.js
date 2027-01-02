/*
 * Service worker for Concepts Visualized: lets the installed app open pages without a connection.
 *
 * - Pages: network first, so a new deploy shows on the next online visit; the last copy is kept and served when
 *   offline. The response goes to the page as soon as it arrives and is saved in the background. A full page load
 *   that gets no answer within NAV_TIMEOUT_MILLIS is answered from the saved copy, if there is one.
 * - Three caches, so cheap background requests can't push out pages the reader opened:
 *   PAGES holds full page loads (HTML); DATA holds other requests (the RSC payload of a client-side navigation,
 *   the manifest, icons); PREFETCH holds Next's link prefetches (route tree and segment files), which scrolling a
 *   list of links fires by the dozen.
 * - /_next/static/*: cache first. Those files are content-hashed and never change under the same URL.
 * - Offline and never visited: a small page that lists the concept pages this device has cached, with their titles
 *   from /concept-titles.json (written at build time, saved on install).
 * - Saved pages carry the time they were saved (SAVED_AT header). When a full page load is answered from the cache,
 *   the worker remembers that tab and why (the network failed, or was slow), and the page asks on load
 *   ({ type: "cv-status" }) so the offline bar can say which.
 *
 * Bump VERSION to drop every cached copy on the next visit.
 */
const VERSION = "v1";
const PAGES = `cv-pages-${VERSION}`;
const DATA = `cv-data-${VERSION}`;
const PREFETCH = `cv-prefetch-${VERSION}`;
const ASSETS = `cv-assets-${VERSION}`;
const MAX_PAGES = 200;
const MAX_DATA = 200;
const MAX_PREFETCH = 100;
const MAX_ASSETS = 400;
const PRECACHE = ["/", "/roadmap/"];
const TITLES = "/concept-titles.json";
const NAV_TIMEOUT_MILLIS = 3.5 * 1000;
const SAVED_AT = "X-CV-Saved-At";
/** Tabs whose current page load was answered from the cache: client id → { savedAt (or null), slow }. */
const fromCache = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      for (const url of PRECACHE) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`precache ${url}: ${response.status}`);
        await store(PAGES, url, await stamped(response), MAX_PAGES);
      }
      // Only for nicer titles on the offline page: a failure here must not stop the install.
      try {
        const titles = await fetch(TITLES);
        if (titles.ok) await store(ASSETS, TITLES, titles, MAX_ASSETS);
      } catch {
        // The offline page falls back to titles made from the slug.
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  const keep = [PAGES, DATA, PREFETCH, ASSETS];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cv-") && !keep.includes(k)).map((k) => caches.delete(k))))
      .then(prunePages)
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(event));
    return;
  }
  event.respondWith(networkFirst(event));
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "cv-status" || !event.source) return;
  const id = event.source.id;
  const hit = fromCache.get(id);
  event.source.postMessage({ type: "cv-status", fromCache: !!hit, savedAt: hit?.savedAt ?? null, slow: hit?.slow ?? false });
  fromCache.delete(id);
});

/** Which cache a request's copy belongs in, and that cache's cap. */
function cacheFor(request) {
  if (request.mode === "navigate") return [PAGES, MAX_PAGES];
  const prefetch = request.headers.get("Next-Router-Prefetch") === "1" || /\/__next\.[^/]*\.txt$/.test(new URL(request.url).pathname);
  return prefetch ? [PREFETCH, MAX_PREFETCH] : [DATA, MAX_DATA];
}

/** Before PAGES held only page loads it held every request: drop what isn't a page (pages end in "/"). */
async function prunePages() {
  const cache = await caches.open(PAGES);
  for (const key of await cache.keys()) if (!new URL(key.url).pathname.endsWith("/")) await cache.delete(key);
}

async function cacheFirst(event) {
  const request = event.request;
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Return the stream immediately. Disk writes and eviction must not delay script execution.
  if (response.ok) event.waitUntil(store(ASSETS, request, response.clone(), MAX_ASSETS).catch(() => {}));
  return response;
}

const LATE = Symbol("late");

async function networkFirst(event) {
  const request = event.request;
  const navigate = request.mode === "navigate";
  const network = fetch(request);
  // Registered before anything hands the response out, so the copy is taken before the page reads the body.
  const copy = network.then(
    (response) => (response.ok ? response.clone() : null),
    () => null,
  );
  const [cacheName, max] = cacheFor(request);
  event.waitUntil(
    copy.then(async (c) => {
      if (c) await store(cacheName, request, await stamped(c), max);
    }).catch(() => {}),
  );
  try {
    if (!navigate) return await network;
    let timer;
    const late = new Promise((resolve) => (timer = setTimeout(resolve, NAV_TIMEOUT_MILLIS, LATE)));
    const first = await Promise.race([network, late]);
    clearTimeout(timer);
    if (first !== LATE) return first;
    // A slow connection: answer with the saved copy now (the fetch still finishes and refreshes it).
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return servedFromCache(event, cached, true);
    return await network;
  } catch (error) {
    // RSC payload URLs carry a changing ?_rsc= value, so match on the path alone.
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return navigate ? servedFromCache(event, cached, false) : cached;
    if (navigate) return offlinePage();
    throw error;
  }
}

/**
 * Remembers that this tab's page load came from the cache, so the page can show the offline bar. `slow`: the
 * network was still working on it after NAV_TIMEOUT_MILLIS, rather than failing.
 */
function servedFromCache(event, cached, slow) {
  if (event.resultingClientId) {
    // Old entries only: a tab that never asks (closed at once) must not make the map grow forever.
    if (fromCache.size >= 50) fromCache.delete(fromCache.keys().next().value);
    fromCache.set(event.resultingClientId, { savedAt: Number(cached.headers.get(SAVED_AT)) || null, slow });
  }
  return cached;
}

/** A copy of the response carrying the time it was saved, so the offline bar can say how old it is. */
async function stamped(response) {
  const headers = new Headers(response.headers);
  headers.set(SAVED_AT, String(Date.now()));
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers });
}

async function store(cacheName, request, response, max) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  // Oldest entries first: drop them once the cache passes its cap.
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

/** slug → title, from the copy of /concept-titles.json saved on install; empty if there is none. */
async function conceptTitles() {
  try {
    const saved = await caches.match(TITLES);
    const titles = saved ? await saved.json() : {};
    return titles && typeof titles === "object" ? titles : {};
  } catch {
    return {};
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function offlinePage() {
  const titles = await conceptTitles();
  const cache = await caches.open(PAGES);
  const paths = (await cache.keys())
    .map((r) => new URL(r.url).pathname)
    .filter((p) => /^\/concepts\/[a-z0-9-]+\/$/.test(p));
  const items = [...new Set(paths)]
    .sort()
    .map((p) => {
      const slug = p.split("/")[2];
      const title = titles[slug] || slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
      return `<li><a href="${p}">${escapeHtml(title)}</a></li>`;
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
