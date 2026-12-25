/**
 * A service worker answering a page's requests with one of the five standard caching strategies
 * (the ones Workbox names: cache first, network first, stale-while-revalidate, network only, cache
 * only), against a Cache Storage cache and a network that can be online, slow or offline.
 *
 * The strategy logic is the real one; the latencies are illustrative.
 */

export const RESOURCES = ["page", "asset", "api"] as const;
export type Resource = (typeof RESOURCES)[number];

export const RESOURCE_INFO: Record<Resource, { label: string; url: string }> = {
  page: { label: "Page", url: "/feed/" },
  asset: { label: "JS / CSS", url: "/app.js" },
  api: { label: "API data", url: "/api/feed" },
};

export type StrategyId = "cache-first" | "network-first" | "swr" | "network-only" | "cache-only";

export const STRATEGIES: readonly { id: StrategyId; label: string; short: string }[] = [
  { id: "cache-first", label: "Cache first", short: "Cache 1st" },
  { id: "network-first", label: "Network first", short: "Net 1st" },
  { id: "swr", label: "Stale-while-revalidate", short: "SWR" },
  { id: "network-only", label: "Network only", short: "Net only" },
  { id: "cache-only", label: "Cache only", short: "Cache only" },
];

export const NETWORKS = ["online", "slow", "offline"] as const;
export type Network = (typeof NETWORKS)[number];

/** Illustrative: reading a response from Cache Storage on the device. */
export const CACHE_MS = 10;
/** Illustrative: one request over the network, on a good connection and on a poor one ("lie-fi"). */
export const NETWORK_MS: Record<Exclude<Network, "offline">, number> = { online: 150, slow: 2500 };
/** Illustrative: offline, `fetch()` rejects almost at once (no connection to wait on). */
export const OFFLINE_FAIL_MS = 20;

/** Versions the server would send now, and the version stored in the cache (null = not cached). */
export type PwaWorld = { server: Record<Resource, number>; cache: Record<Resource, number | null> };

export type Hop = {
  to: "cache" | "network";
  kind: "read" | "fetch" | "write";
  /** A read that hit, a fetch that got a response, a write that stored. */
  ok: boolean;
  /** Time this hop adds to the response (0 for work after the response, e.g. a cache write). */
  ms: number;
  /** Work done after the response has gone back to the page (stale-while-revalidate's refresh). */
  background?: boolean;
};

export type Outcome = {
  resource: Resource;
  strategy: StrategyId;
  network: Network;
  /** Where the page's response came from; null when the request failed. */
  source: "cache" | "network" | null;
  version: number | null;
  latencyMs: number;
  /** The response is older than what the server has now. */
  stale: boolean;
  failed: boolean;
  /** A background refresh stored a newer copy for next time. */
  background: boolean;
  hops: Hop[];
};

export function emptyWorld(): PwaWorld {
  return { server: { page: 1, asset: 1, api: 1 }, cache: { page: null, asset: null, api: null } };
}

/** The server publishes a new version of everything; caches on devices still hold the old one. */
export function deploy(world: PwaWorld): PwaWorld {
  return { ...world, server: { page: world.server.page + 1, asset: world.server.asset + 1, api: world.server.api + 1 } };
}

export function clearCache(world: PwaWorld): PwaWorld {
  return { ...world, cache: { page: null, asset: null, api: null } };
}

type Fetched = { hop: Hop; version: number | null };

function fetchNetwork(world: PwaWorld, r: Resource, network: Network, background = false): Fetched {
  if (network === "offline") return { hop: { to: "network", kind: "fetch", ok: false, ms: OFFLINE_FAIL_MS, background }, version: null };
  return { hop: { to: "network", kind: "fetch", ok: true, ms: NETWORK_MS[network], background }, version: world.server[r] };
}

const readHop = (hit: boolean): Hop => ({ to: "cache", kind: "read", ok: hit, ms: CACHE_MS });
const writeHop = (background = false): Hop => ({ to: "cache", kind: "write", ok: true, ms: 0, background });
const store = (world: PwaWorld, r: Resource, version: number): PwaWorld => ({ ...world, cache: { ...world.cache, [r]: version } });

/** One request from the page, through the service worker, using `strategy`. */
export function handleRequest(
  world: PwaWorld,
  resource: Resource,
  strategy: StrategyId,
  network: Network,
): { world: PwaWorld; outcome: Outcome } {
  const cached = world.cache[resource];
  const hops: Hop[] = [];
  let next = world;
  let source: Outcome["source"] = null;
  let version: number | null = null;
  let background = false;

  const fromNetwork = (storeIt: boolean) => {
    const f = fetchNetwork(world, resource, network);
    hops.push(f.hop);
    if (f.version !== null) {
      source = "network";
      version = f.version;
      if (storeIt) {
        hops.push(writeHop());
        next = store(next, resource, f.version);
      }
    }
    return f.version !== null;
  };

  switch (strategy) {
    case "cache-first":
      hops.push(readHop(cached !== null));
      if (cached !== null) {
        source = "cache";
        version = cached;
      } else fromNetwork(true);
      break;
    case "network-first":
      if (!fromNetwork(true)) {
        hops.push(readHop(cached !== null));
        if (cached !== null) {
          source = "cache";
          version = cached;
        }
      }
      break;
    case "swr":
      hops.push(readHop(cached !== null));
      if (cached !== null) {
        source = "cache";
        version = cached;
        // The response has gone back; the refresh runs on (kept alive with event.waitUntil).
        const f = fetchNetwork(world, resource, network, true);
        hops.push({ ...f.hop, ms: 0 });
        if (f.version !== null) {
          hops.push(writeHop(true));
          next = store(next, resource, f.version);
          background = true;
        }
      } else fromNetwork(true);
      break;
    case "network-only":
      fromNetwork(false);
      break;
    case "cache-only":
      hops.push(readHop(cached !== null));
      if (cached !== null) {
        source = "cache";
        version = cached;
      }
      break;
  }

  const latencyMs = hops.reduce((sum, h) => sum + h.ms, 0);
  const v = version as number | null;
  return {
    world: next,
    outcome: {
      resource,
      strategy,
      network,
      source,
      version: v,
      latencyMs,
      stale: v !== null && v < world.server[resource],
      failed: source === null,
      background,
      hops,
    },
  };
}

// --- The service worker lifecycle, as a step-through -------------------------------------------

export type WorkerState = "none" | "installing" | "waiting" | "activating" | "active" | "controlling" | "redundant";

export type LifecycleStep = {
  title: string;
  v1: WorkerState;
  v2: WorkerState;
  /** Which worker's fetch handler sees the open page's requests. */
  pageController: "none" | "v1" | "v2";
  detail: string;
};

export const LIFECYCLE_STEPS: readonly LifecycleStep[] = [
  {
    title: "Page calls register()",
    v1: "installing",
    v2: "none",
    pageController: "none",
    detail:
      "The browser downloads /sw.js and runs its install event. A typical handler precaches the app shell; if any precache request fails, installation fails and the worker is discarded.",
  },
  {
    title: "v1 activates",
    v1: "activating",
    v2: "none",
    pageController: "none",
    detail:
      "There is no older worker, so the first one doesn't wait. Its activate event is the place to delete caches that older versions left behind.",
  },
  {
    title: "Active, but this page isn't controlled",
    v1: "active",
    v2: "none",
    pageController: "none",
    detail:
      "A document keeps the worker it started with for its whole life, and this one started with none. It stays uncontrolled until a reload, unless the worker calls clients.claim().",
  },
  {
    title: "Next navigation: v1 controls",
    v1: "controlling",
    v2: "none",
    pageController: "v1",
    detail: "Pages opened in scope from now on send every request through v1's fetch event, which decides cache or network.",
  },
  {
    title: "A deploy changes sw.js",
    v1: "controlling",
    v2: "installing",
    pageController: "v1",
    detail:
      "On a navigation in scope the browser re-fetches /sw.js (skipping the HTTP cache by default since Chrome 68). It is byte-different, so v2 installs alongside v1.",
  },
  {
    title: "v2 waits",
    v1: "controlling",
    v2: "waiting",
    pageController: "v1",
    detail:
      "v1 still controls open tabs, and only one version may run them, so v2 waits. Reloading doesn't help: the old page and the new one overlap during the navigation.",
  },
  {
    title: "Every v1 tab closes (or v2 calls skipWaiting())",
    v1: "redundant",
    v2: "activating",
    pageController: "none",
    detail: "With no clients left on v1 (or with skipWaiting()), v1 is retired and v2's activate event runs, deleting v1's caches.",
  },
  {
    title: "v2 controls",
    v1: "redundant",
    v2: "controlling",
    pageController: "v2",
    detail: "The next page opened (or every open page, if v2 calls clients.claim()) is controlled by v2.",
  },
];
