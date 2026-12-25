/** Text and data for the Progressive Web Apps page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const WEBSITE_LIMITS: Term[] = [
  {
    term: "No place on the device",
    detail: "It lives in a browser tab. There is no home-screen icon, no window of its own, and the app switcher shows the browser, not your app.",
  },
  {
    term: "Dies without a network",
    detail: "Every visit fetches from the server. On a train, in a lift or on a weak signal, the reader gets the browser’s offline error page.",
  },
  {
    term: "Nothing happens when it isn’t open",
    detail: "Close the tab and its code stops: no push notifications, no retrying a failed upload later.",
  },
];

export const NATIVE_COSTS: Term[] = [
  {
    term: "Two or three builds",
    detail: "An iOS app (Swift), an Android app (Kotlin) and still a website, or a cross-platform framework that brings its own layer.",
  },
  {
    term: "A store in the way",
    detail: "Every release waits for review, every user has to find, download and update the app, and the store takes a cut of in-app purchases.",
  },
  {
    term: "Install friction",
    detail: "A tap on a link lands on a store page and a download of tens of megabytes before the reader sees anything.",
  },
];

export const PWA_PATH: FlowStep[] = [
  { label: "Website", detail: "HTTPS, one codebase" },
  { label: "+ manifest", detail: "name, icons, display", tone: "primary" },
  { label: "+ service worker", detail: "offline, push", tone: "primary" },
  { label: "Installable app", detail: "icon, own window", tone: "success" },
];

export const PWA_PROS = [
  "One codebase and one URL for every platform; a link still opens it",
  "Installs from the browser in a tap, often a few hundred KB, no store needed",
  "Works offline or on bad networks once cached",
  "Updates reach users on their next visit, with no review queue",
];

export const PWA_CONS = [
  "Capabilities depend on the browser: Safari and Firefox lack many Chromium APIs",
  "No store listing unless you package it (TWA, PWABuilder)",
  "A service worker is a cache layer you must version and debug",
  "iOS install is manual (Share → Add to Home Screen), and push needs it installed",
];

export const ASSISTANT_ANALOGY: AnalogyItem[] = [
  {
    analogy: "you hire an assistant who sits at your office door and takes every errand you send out",
    stands_for: "the service worker, which receives every fetch from pages in its scope",
  },
  { analogy: "a filing cabinet beside the assistant holds copies of documents fetched before", stands_for: "Cache Storage, which the worker reads and writes itself" },
  { analogy: "the assistant can send a courier to head office", stands_for: "the network and the origin server" },
  {
    analogy: "you leave a standing instruction per kind of errand: “check the cabinet first”, or “always ask head office, use the cabinet if the courier can’t get through”",
    stands_for: "a caching strategy per kind of request",
  },
  {
    analogy: "a replacement assistant shadows until the old one’s last meeting ends, so two people never answer at once",
    stands_for: "a new worker waiting until no page uses the old one",
  },
  {
    analogy: "the assistant keeps working after you leave the room and hands you messages when they arrive",
    stands_for: "push and sync events, which wake the worker with no page open",
  },
];

export const MANIFEST_JSON = `{
  "id": "/",
  "name": "Concepts Visualized",
  "short_name": "Concepts",
  "description": "Interactive visualisations of computing concepts.",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#1f6fd6",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}`;

export const HEAD_HTML = `<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#1f6fd6">
<!-- iOS uses this for the home-screen icon -->
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`;

export const CHROME_CRITERIA: DataTableRow[] = [
  row("https", "Served over HTTPS", "localhost counts as secure for development."),
  row("name", <code key="c">name</code>, <>or <code>short_name</code>; the short one is used under the icon.</>),
  row("icons", <code key="c">icons</code>, "Including a 192 px and a 512 px icon."),
  row("start_url", <code key="c">start_url</code>, "The page the installed app opens on."),
  row(
    "display",
    <code key="c">display</code>,
    <>
      <code>fullscreen</code>, <code>standalone</code>, <code>minimal-ui</code> or <code>window-controls-overlay</code> (not <code>browser</code>).
    </>,
  ),
  row(
    "related",
    <code key="c">prefer_related_applications</code>,
    <>
      Absent or <code>false</code> (true tells Chrome to offer your store app instead).
    </>,
  ),
  row("engagement", "User engagement", "For the automatic prompt: at least one click or tap, and 30 seconds on the page at some point."),
  row("installed", "Not already installed", "Chrome offers nothing for an app the user already has."),
];

export const PLATFORM_INSTALL: DataTableRow[] = [
  row(
    "android",
    "Chrome on Android",
    "An install prompt (or menu → Install app) when the criteria are met. Chrome builds a WebAPK, so the app appears in the launcher and the system’s app list.",
  ),
  row(
    "ios",
    "Safari on iOS / iPadOS",
    "No prompt and no beforeinstallprompt event: the reader uses Share → Add to Home Screen. Since iOS 26 any site added this way opens as a web app by default; before, it needed a manifest display of standalone or fullscreen (or Apple’s meta tag). Web push works only for home-screen apps, since iOS 16.4.",
  ),
  row("desktop-chromium", "Chrome and Edge on desktop", "An install icon in the address bar; the app gets its own window, a taskbar or Dock icon and an entry in the OS app list."),
  row("safari-mac", "Safari on macOS", "File → Add to Dock, since Safari 17 (macOS Sonoma)."),
  row("firefox", "Firefox on Windows", "“Add to taskbar” web apps since Firefox 143 (September 2025); Windows only so far."),
];

export const SW_REGISTER = `// main.js: register after the page has loaded, so the worker's downloads don't compete with it
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js"); // scope defaults to the script's folder: "/"
  });
}`;

export const SW_FETCH = `// sw.js
const VERSION = "v3";
const SHELL = \`shell-\${VERSION}\`;
const RUNTIME = \`runtime-\${VERSION}\`;

self.addEventListener("install", (event) => {
  // If any of these fail, installation fails and the old worker stays in charge.
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/offline.html", "/app.3f9c2b.js"])));
});

self.addEventListener("activate", (event) => {
  // Delete every cache an older version left behind.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // not handled: goes to the network as usual
  const url = new URL(request.url);
  if (request.mode === "navigate") event.respondWith(networkFirst(request));
  else if (url.pathname.startsWith("/api/")) event.respondWith(staleWhileRevalidate(request, event));
  else event.respondWith(cacheFirst(request)); // fingerprinted assets only
});

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(RUNTIME)).put(request, response.clone());
    return response;
  } catch {
    return (await caches.match(request)) ?? caches.match("/offline.html");
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(RUNTIME)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(RUNTIME);
  const cached = await cache.match(request);
  const refresh = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  event.waitUntil(refresh.catch(() => {})); // keeps the worker alive for the background fetch
  return cached ?? refresh;
}`;

export const SW_HEADERS = `HTTP/1.1 200 OK
Content-Type: text/javascript
Cache-Control: no-cache`;

export const SKIP_WAITING = `// In the new sw.js: take over as soon as installed (only if old pages can cope)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));`;

export const LIFECYCLE_TERMS: Term[] = [
  {
    term: "Scope",
    detail: (
      <>
        A worker controls pages under its script’s folder by default: <code>/sw.js</code> can control the whole site, <code>/js/sw.js</code>{" "}
        only <code>/js/…</code>, unless the script is served with a <code>Service-Worker-Allowed</code> header.
      </>
    ),
  },
  {
    term: "Secure context",
    detail: "Registration needs HTTPS (localhost is treated as secure for development). A worker sees every request in its scope, so it must not be injectable.",
  },
  {
    term: "Update checks",
    detail:
      "On a navigation in scope, after push or sync events if there hasn’t been a check in the last 24 hours, or when you call registration.update(). The new script must differ byte for byte.",
  },
  {
    term: "updateViaCache",
    detail: (
      <>
        Since Chrome 68 the default (<code>&quot;imports&quot;</code>) skips the HTTP cache for the worker script itself but not for scripts
        it imports. Before that, a <code>max-age</code> on <code>sw.js</code> delayed updates, capped at 24 hours. <code>&quot;all&quot;</code>{" "}
        restores the old behaviour; <code>&quot;none&quot;</code> skips the cache for imports too.
      </>
    ),
  },
];

export const APPCACHE_TERMS: Term[] = [
  {
    term: "What AppCache was",
    detail: "A manifest file listing URLs to keep offline (part of HTML5). The browser applied fixed rules; you wrote no code.",
  },
  {
    term: "Why it failed",
    detail:
      "The rules were fixed and surprising: a cached page came from the cache even when online, any change meant re-downloading the whole list, and there was no way to say “network first for this, cache for that”.",
  },
  {
    term: "What replaced it",
    detail:
      "Service workers hand the decision to your JavaScript, per request. Firefox deprecated AppCache in Firefox 44 and removed it in Firefox 84 (December 2020); Chrome removed it from Chrome 85 (August 2020), with an opt-in trial that ended in October 2021.",
  },
];

const CF = "Cache first";
const NF = "Network first";
const SWR = "Stale-while-revalidate";
const NO = "Network only";
const CO = "Cache only";

export const STRATEGY_OPTIONS = [CF, NF, SWR, NO, CO];

export const STRATEGY_ROWS: DecisionRow[] = [
  {
    question: "Can the response under this URL change?",
    answers: {
      [CF]: "Never: the URL changes when the content does",
      [NF]: "Yes, and the reader should see the latest",
      [SWR]: "Yes, but a slightly old copy is fine",
      [NO]: "Yes, and any stored copy would be wrong",
      [CO]: "Not while this worker version is installed",
    },
    examples: {
      [CF]: "app.3f9c2b.js from a Vite or Next.js build, or a self-hosted web font",
      [NF]: "A news site’s article HTML, or this site’s concept pages",
      [SWR]: "User avatars, or a weather widget’s last forecast",
      [NO]: "POST /checkout, or an account balance",
      [CO]: "The offline.html fallback precached at install",
    },
  },
  {
    question: "What does the reader get offline?",
    answers: {
      [CF]: "The cached copy, once fetched",
      [NF]: "The last copy fetched online, after the fetch fails",
      [SWR]: "The cached copy; the refresh fails quietly",
      [NO]: "An error you must handle",
      [CO]: "The precached copy, always",
    },
    examples: {
      [CF]: "A PWA’s icons and stylesheet load on a plane",
      [NF]: "A docs site shows the page you read yesterday",
      [SWR]: "A podcast app shows the episode list from its last sync",
      [NO]: "A payment form says “You’re offline, try again”",
      [CO]: "A puzzle game’s app shell opens with no signal",
    },
  },
  {
    question: "What does the reader wait for on a slow connection?",
    answers: {
      [CF]: "Nothing after the first visit",
      [NF]: "The whole slow round trip, unless you add a timeout",
      [SWR]: "Nothing; they see the old copy at once",
      [NO]: "The whole round trip",
      [CO]: "Nothing",
    },
    examples: {
      [CF]: "A returning visitor on 3G sees styled pages at once",
      [NF]: "Workbox’s networkTimeoutSeconds: 3 falls back to the cache after 3 s of lie-fi",
      [SWR]: "A social feed renders cached posts, then shows “new posts” when the refresh lands",
      [NO]: "A login request shows a spinner",
      [CO]: "The offline page appears immediately",
    },
  },
  {
    question: "How does a new version reach the reader?",
    answers: {
      [CF]: "Only through a new URL in fresh HTML",
      [NF]: "On the next request",
      [SWR]: "One request late: this response is old, the next is new",
      [NO]: "Immediately",
      [CO]: "Only when a new service worker precaches it",
    },
    examples: {
      [CF]: "A deploy emits app.8d1e07.js and the page’s HTML links to it",
      [NF]: "A price fix shows on the next page view",
      [SWR]: "An edited avatar shows on the second visit",
      [NO]: "A stock level is current on every call",
      [CO]: "A new offline.html ships with sw.js v4",
    },
  },
];

const WEB = "Plain website";
const PWA = "PWA";
const NATIVE = "Native app";

export const APP_OPTIONS = [WEB, PWA, NATIVE];

export const APP_ROWS: DecisionRow[] = [
  {
    question: "How often do people come back?",
    answers: {
      [WEB]: "Once, or rarely, usually from search or a link",
      [PWA]: "Regularly, but not enough to go to a store for it",
      [NATIVE]: "Daily, as a core tool",
    },
    examples: {
      [WEB]: "A restaurant’s menu page found on a map",
      [PWA]: "Ordering coffee ahead from a chain’s web app",
      [NATIVE]: "A bank’s app used every day",
    },
  },
  {
    question: "Must it work offline or on a bad network?",
    answers: {
      [WEB]: "No",
      [PWA]: "Yes: reading cached content, retrying actions later",
      [NATIVE]: "Yes, with large offline data or long background work, including on iOS",
    },
    examples: {
      [WEB]: "A company’s marketing site",
      [PWA]: "Twitter Lite, built for slow mobile networks",
      [NATIVE]: "Downloading offline map areas or a music library",
    },
  },
  {
    question: "Which device features does it need?",
    answers: {
      [WEB]: "Only what any page gets",
      [PWA]: "Camera, location, notifications; Bluetooth or USB only on Chromium browsers",
      [NATIVE]: "Anything the OS exposes: Bluetooth on iPhone, background location, health data, NFC",
    },
    examples: {
      [WEB]: "A blog with a contact form",
      [PWA]: "A web QR-code scanner using the camera",
      [NATIVE]: "A fitness app pairing a heart-rate strap on an iPhone",
    },
  },
  {
    question: "Do you need a store listing or store payments?",
    answers: {
      [WEB]: "No; discovery is search and links",
      [PWA]: "Not necessarily; package it as a TWA or with PWABuilder if you want a listing",
      [NATIVE]: "Yes: store discovery, ratings and in-app purchases",
    },
    examples: {
      [WEB]: "A documentation site",
      [PWA]: "A web app wrapped with Bubblewrap and listed on Google Play",
      [NATIVE]: "A mobile game selling in-app items",
    },
  },
  {
    question: "How many platforms and teams can you fund?",
    answers: {
      [WEB]: "One web team",
      [PWA]: "One web team, plus service-worker know-how",
      [NATIVE]: "An iOS and an Android team (or a cross-platform one), plus web",
    },
    examples: {
      [WEB]: "A two-person startup’s landing page",
      [PWA]: "A small team shipping one app to Android, iOS and desktop",
      [NATIVE]: "A large consumer app with dedicated mobile teams",
    },
  },
  {
    question: "How fast must fixes reach users?",
    answers: {
      [WEB]: "Next page load",
      [PWA]: "Next visit, once the new worker activates",
      [NATIVE]: "After store review and each user updating",
    },
    examples: {
      [WEB]: "Fixing a typo on a pricing page",
      [PWA]: "A same-day fix to a checkout bug",
      [NATIVE]: "A fix that waits for review, then for stragglers to update",
    },
  },
];

export const REAL_PWAS: Term[] = [
  {
    term: "Twitter Lite (2017)",
    detail:
      "Became the default mobile web experience for all users in April 2017. Twitter reported 65% more pages per session, 75% more Tweets sent and a 20% lower bounce rate, using under 3% of the device storage of the Android app.",
  },
  {
    term: "Starbucks ordering",
    detail:
      "A PWA for ordering on the web; customers can browse the menu and build an order offline. The agency that built it reports it at 233 KB, 99.84% smaller than the existing mobile app.",
  },
  {
    term: "This site",
    detail: (
      <>
        Concepts Visualized ships a manifest (Next.js <code>app/manifest.ts</code>) and a service worker (<code>public/sw.js</code>): network
        first for pages with an offline fallback, cache first for the hashed files under <code>/_next/static/</code>, and capped caches named
        with a version.
      </>
    ),
  },
];

export const LIMITS: Term[] = [
  {
    term: "Storage on Safari",
    detail:
      "Since 2020, Safari’s ITP deletes a site’s script-writable storage, service worker registrations and caches included, after 7 days of Safari use without interaction with the site. Home-screen web apps keep their own day counter, so regular use protects them. Since Safari 17, quotas are a share of disk, and persist() is granted by heuristics such as being a home-screen app.",
  },
  {
    term: "Eviction everywhere",
    detail:
      "Browsers evict whole origins, least recently used first, when storage runs short. Treat the cache as a cache: the app must still work, more slowly, after it is wiped.",
  },
  {
    term: "Device and background APIs",
    detail:
      "Web Bluetooth, WebUSB, Web Serial, Background Sync and Periodic Background Sync ship in Chromium browsers only, not in Safari or Firefox.",
  },
  {
    term: "Store presence",
    detail:
      "A PWA isn’t in any store by default. A Trusted Web Activity (generated with Bubblewrap, verified with Digital Asset Links) puts it on Google Play; PWABuilder also packages for other stores, including Microsoft’s.",
  },
  {
    term: "Install on iOS",
    detail: "No install prompt and no beforeinstallprompt event: you can only explain Share → Add to Home Screen, and push needs that install first.",
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Serving sw.js with a long max-age through a CDN",
    consequence:
      "The browser skips its own HTTP cache for sw.js, but an edge cache still hands out the old worker, so fixes don’t ship. Serve sw.js with Cache-Control: no-cache, and never under a fingerprinted name.",
  },
  {
    mistake: "Cache first for HTML",
    consequence:
      "The page is served from the cache forever, keeps linking to old assets, and users never see a deploy. Use network first (or SWR) for navigations.",
  },
  {
    mistake: "Never versioning or cleaning caches",
    consequence:
      "Old caches pile up until storage runs short and the browser evicts the whole origin. Put a version in cache names and delete old ones in activate.",
  },
  {
    mistake: "Unbounded runtime caches",
    consequence: "Caching every API response and image forever grows without limit. Cap the entries (this site keeps 200 pages and 400 assets) or expire them.",
  },
  {
    mistake: "No offline fallback for navigations",
    consequence:
      "An uncached page offline shows the browser’s error, which looks like the app is broken. Precache an offline page and return it when a navigation fails.",
  },
  {
    mistake: "skipWaiting() without thinking",
    consequence:
      "A page loaded under v1 starts talking to v2, which may already have deleted the v1 chunks it lazy-loads next. Keep old assets for a while, or ask the user to reload.",
  },
  {
    mistake: "Caching failed responses",
    consequence: "Storing a 500 or a login redirect means serving it from the cache later. Check response.ok before cache.put().",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A PWA is a website plus two files: a manifest that makes it installable (name, icons, start_url, display, over HTTPS) and a service worker that makes it work offline.",
  "The service worker is a programmable proxy in the browser: every request in its scope goes through its fetch handler, which picks the cache, the network or both.",
  "Pick a strategy per kind of resource: cache first for fingerprinted assets, network first for pages, stale-while-revalidate for data that may be a little old, network only for writes and personal data.",
  "A new worker waits until no page uses the old one; skipWaiting() and clients.claim() skip that, at the cost of mixing versions.",
  "Version your caches, cap their size, never cache sw.js for long, and precache an offline fallback.",
  "Choose a PWA when reach, one codebase and instant updates matter more than a store listing and deep device APIs, especially on iOS.",
];
