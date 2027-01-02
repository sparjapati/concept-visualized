import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://concepts.example";
const SOURCE = readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");

/** A minimal Cache Storage: named caches of URL → Response, in insertion order, with ignoreSearch matching. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const keyOf = (r: Request | string) => (typeof r === "string" ? new URL(r, ORIGIN).href : r.url);
  const strip = (u: string) => u.split("?")[0];
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const s = stores.get(name)!;
    return {
      put: async (r: Request | string, res: Response) => void s.set(keyOf(r), res),
      match: async (r: Request | string, o?: { ignoreSearch?: boolean }) => {
        const k = keyOf(r);
        if (s.has(k)) return s.get(k)!.clone();
        if (o?.ignoreSearch) for (const [key, v] of s) if (strip(key) === strip(k)) return v.clone();
        return undefined;
      },
      addAll: async (urls: string[]) => {
        for (const u of urls) s.set(keyOf(u), new Response(`precached ${u}`));
      },
      keys: async () => [...s.keys()].map((u) => new Request(u)),
      delete: async (r: Request | string) => s.delete(keyOf(r)),
    };
  };
  return {
    stores,
    api: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
      match: async (r: Request | string, o?: { ignoreSearch?: boolean }) => {
        for (const name of stores.keys()) {
          const hit = await (await open(name)).match(r, o);
          if (hit) return hit;
        }
        return undefined;
      },
    },
  };
}

type Handler = (event: {
  request?: Request;
  resultingClientId?: string;
  respondWith?: (p: Promise<Response>) => void;
  waitUntil?: (p: Promise<unknown>) => void;
  data?: unknown;
  source?: { id: string; postMessage: (m: unknown) => void };
}) => void;

function loadWorker(fetchImpl: (r: Request | string) => Promise<Response>) {
  const handlers: Record<string, Handler> = {};
  const caches = fakeCaches();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  vm.runInNewContext(SOURCE, {
    self,
    caches: caches.api,
    fetch: fetchImpl,
    Response,
    Request,
    Headers,
    URL,
    Set,
    Map,
    Promise,
    Math,
    Date,
    Number,
    String,
    Error,
    Symbol,
    // Looked up at call time, so vi.useFakeTimers() reaches the worker too.
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  });
  /** Background work (saving copies) that fetch events handed to waitUntil. */
  const pending: Promise<unknown>[] = [];
  const settled = () => Promise.all(pending.splice(0));
  const lifecycle = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({ waitUntil: (p) => (done = p) });
    await done;
  };
  /** Dispatches a fetch event; undefined means the worker let the browser handle it. */
  const request = async (url: string, init: RequestInit & { mode?: RequestMode; clientId?: string } = {}, wait = true) => {
    // The Request constructor refuses mode "navigate", so set it after construction like a browser would.
    const { mode, clientId, ...rest } = init;
    const req = new Request(new URL(url, ORIGIN).href, rest);
    if (mode) Object.defineProperty(req, "mode", { value: mode });
    let reply: Promise<Response> | undefined;
    handlers.fetch({ request: req, resultingClientId: clientId, respondWith: (p) => (reply = p), waitUntil: (p) => void pending.push(p) });
    if (!wait) return reply;
    // Like a browser keeping the worker alive: the reply first, then its background saves.
    const res = reply && (await reply.catch((e) => Promise.reject(e)));
    await settled();
    return res;
  };
  /** What the worker replies when the tab with this client id asks whether its page came from the cache. */
  const status = (id: string) => {
    const postMessage = vi.fn();
    handlers.message({ data: { type: "cv-status" }, source: { id, postMessage } });
    return postMessage.mock.calls[0]?.[0];
  };
  return { caches, lifecycle, request, status, self, settled };
}

// The worker passes a Request, or a plain path when precaching.
const online = vi.fn(async (r: Request | string) => new Response(`fresh ${new URL(typeof r === "string" ? r : r.url, ORIGIN).pathname}`));
const offline = vi.fn(async () => {
  throw new TypeError("Failed to fetch");
});

describe("service worker", () => {
  beforeEach(() => {
    online.mockClear();
    offline.mockClear();
  });

  it("precaches the home and roadmap pages on install and takes over at once", async () => {
    const w = loadWorker(online);
    await w.lifecycle("install");
    const pages = w.caches.stores.get("cv-pages-v1")!;
    expect([...pages.keys()]).toEqual([`${ORIGIN}/`, `${ORIGIN}/roadmap/`]);
    expect(Number(pages.get(`${ORIGIN}/`)!.headers.get("X-CV-Saved-At"))).toBeGreaterThan(0);
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });

  it("deletes caches from older versions on activate, and leaves other apps' caches alone", async () => {
    const w = loadWorker(online);
    await w.caches.api.open("cv-pages-v0");
    await w.caches.api.open("someone-else");
    await w.caches.api.open("cv-pages-v1");
    await w.lifecycle("activate");
    expect([...w.caches.stores.keys()].sort()).toEqual(["cv-pages-v1", "someone-else"]);
    expect(w.self.clients.claim).toHaveBeenCalled();
  });

  it("serves pages network first and keeps a copy", async () => {
    const w = loadWorker(online);
    const res = await (await w.request("/concepts/cdn/", { mode: "navigate" }))!;
    expect(await res.text()).toBe("fresh /concepts/cdn/");
    expect(w.caches.stores.get("cv-pages-v1")!.has(`${ORIGIN}/concepts/cdn/`)).toBe(true);
  });

  it("serves the saved copy of a visited page when offline", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    await w.request("/concepts/cdn/", { mode: "navigate" });
    net = offline;
    const res = await (await w.request("/concepts/cdn/", { mode: "navigate" }))!;
    expect(await res.text()).toBe("fresh /concepts/cdn/");
  });

  it("matches a saved RSC payload offline even though its ?_rsc= value changed", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    await w.request("/concepts/cdn/index.txt?_rsc=aaa");
    net = offline;
    const res = await (await w.request("/concepts/cdn/index.txt?_rsc=bbb"))!;
    expect(await res.text()).toBe("fresh /concepts/cdn/index.txt");
  });

  it("shows an offline page listing the saved concepts for a page never visited", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    await w.request("/concepts/cdn/", { mode: "navigate" });
    await w.request("/concepts/bloom-filters/", { mode: "navigate" });
    net = offline;
    const res = await (await w.request("/concepts/raft-leader-election/", { mode: "navigate" }))!;
    const html = await res.text();
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(html).toContain("You’re offline");
    expect(html).toContain('<a href="/concepts/bloom-filters/">Bloom filters</a>');
    expect(html).toContain('<a href="/concepts/cdn/">Cdn</a>');
  });

  it("titles the offline page's links from the concept titles saved on install, escaped", async () => {
    let net = async (r: Request | string) => {
      const path = new URL(typeof r === "string" ? r : r.url, ORIGIN).pathname;
      if (path === "/concept-titles.json") return Response.json({ cdn: "CDN", mfa: "2FA & MFA" });
      return new Response(`fresh ${path}`);
    };
    const w = loadWorker((r) => net(r));
    await w.lifecycle("install");
    await w.request("/concepts/cdn/", { mode: "navigate" });
    await w.request("/concepts/mfa/", { mode: "navigate" });
    await w.request("/concepts/bloom-filters/", { mode: "navigate" });
    net = offline;
    const html = await (await w.request("/concepts/raft-leader-election/", { mode: "navigate" }))!.text();
    expect(html).toContain('<a href="/concepts/cdn/">CDN</a>');
    expect(html).toContain('<a href="/concepts/mfa/">2FA &amp; MFA</a>');
    expect(html).toContain('<a href="/concepts/bloom-filters/">Bloom filters</a>');
  });

  it("still installs when the concept titles can't be fetched", async () => {
    const w = loadWorker(async (r) => {
      const path = new URL(typeof r === "string" ? r : r.url, ORIGIN).pathname;
      if (path === "/concept-titles.json") throw new TypeError("Failed to fetch");
      return new Response(`fresh ${path}`);
    });
    await w.lifecycle("install");
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });

  it("tells a tab its page load came from the cache, with the time the copy was saved, once", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    const before = Date.now();
    await w.request("/concepts/cdn/", { mode: "navigate", clientId: "first" });
    expect(w.status("first")).toEqual({ type: "cv-status", fromCache: false, savedAt: null, slow: false });
    net = offline;
    await w.request("/concepts/cdn/", { mode: "navigate", clientId: "second" });
    const reply = w.status("second");
    expect(reply.fromCache).toBe(true);
    expect(reply.savedAt).toBeGreaterThanOrEqual(before);
    expect(reply.slow).toBe(false);
    expect(w.status("second").fromCache).toBe(false);
  });

  it("does not flag a tab when only a background request fell back to the cache", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    await w.request("/concepts/cdn/index.txt?_rsc=a");
    net = offline;
    await w.request("/concepts/cdn/index.txt?_rsc=b", { clientId: "tab" });
    expect(w.status("tab").fromCache).toBe(false);
  });

  it("fails a non-page request that was never saved instead of inventing a response", async () => {
    const w = loadWorker(offline);
    await expect(w.request("/concepts/cdn/index.txt?_rsc=x")).rejects.toThrow("Failed to fetch");
  });

  it("serves hashed static files cache first, fetching each only once", async () => {
    const w = loadWorker(online);
    await w.request("/_next/static/chunks/app.js");
    const res = await (await w.request("/_next/static/chunks/app.js"))!;
    expect(await res.text()).toBe("fresh /_next/static/chunks/app.js");
    expect(online).toHaveBeenCalledTimes(1);
  });

  it("does not cache failed responses", async () => {
    const w = loadWorker(async () => new Response("nope", { status: 404 }));
    await w.request("/concepts/missing/", { mode: "navigate" });
    expect(w.caches.stores.get("cv-pages-v1")?.size ?? 0).toBe(0);
  });

  it.each([
    ["/concepts/cdn/", "cv-pages-v1"],
    ["/_next/static/chunks/app.js", "cv-assets-v1"],
  ])("serves %s before the offline copy finishes saving", async (url, cacheName) => {
    const w = loadWorker(online);
    const open = w.caches.api.open;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    w.caches.api.open = async (name: string) => {
      const cache = await open(name);
      return { ...cache, put: async (r: Request | string, res: Response) => (await gate, cache.put(r, res)) };
    };
    const res = await w.request(url, cacheName === "cv-pages-v1" ? { mode: "navigate" } : {}, false);
    expect(await res!.text()).toBe("fresh " + url);
    expect(w.caches.stores.get(cacheName)?.has(ORIGIN + url) ?? false).toBe(false);
    release();
    await w.settled();
    expect(w.caches.stores.get(cacheName)!.has(ORIGIN + url)).toBe(true);
  });

  describe("on a slow connection", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("answers a page load from the saved copy after 3.5 s, and flags the tab", async () => {
      let net: (r: Request | string) => Promise<Response> = online;
      const w = loadWorker((r) => net(r));
      await w.request("/concepts/cdn/", { mode: "navigate" });
      net = () => new Promise(() => {});
      const reply = w.request("/concepts/cdn/", { mode: "navigate", clientId: "slow" }, false);
      await vi.advanceTimersByTimeAsync(3.5 * 1000);
      expect(await (await reply)!.text()).toBe("fresh /concepts/cdn/");
      expect(w.status("slow")).toMatchObject({ fromCache: true, slow: true });
    });

    it("keeps waiting for the network when there is no saved copy", async () => {
      let finish: (r: Response) => void = () => {};
      const w = loadWorker(() => new Promise((r) => (finish = r)));
      let done = false;
      const reply = w.request("/concepts/cdn/", { mode: "navigate" }, false)!.then((r) => ((done = true), r));
      await vi.advanceTimersByTimeAsync(10 * 1000);
      expect(done).toBe(false);
      finish(new Response("late but fresh"));
      expect(await (await reply)!.text()).toBe("late but fresh");
    });

    it("does not time out background requests", async () => {
      let finish: (r: Response) => void = () => {};
      const w = loadWorker(() => new Promise((r) => (finish = r)));
      let done = false;
      const reply = w.request("/concepts/cdn/index.txt?_rsc=a", {}, false)!.then((r) => ((done = true), r));
      await vi.advanceTimersByTimeAsync(10 * 1000);
      expect(done).toBe(false);
      finish(new Response("payload"));
      expect(await (await reply)!.text()).toBe("payload");
    });
  });

  it("keeps page loads, navigation payloads and prefetches in separate caches", async () => {
    const w = loadWorker(online);
    await w.request("/concepts/cdn/", { mode: "navigate" });
    await w.request("/concepts/cdn/index.txt?_rsc=a", { headers: { RSC: "1" } });
    await w.request("/concepts/zookeeper/__next._tree.txt?_rsc=b", { headers: { RSC: "1", "Next-Router-Prefetch": "1" } });
    await w.request("/concepts/zookeeper/__next.concepts.zookeeper.__PAGE__.txt?_rsc=b");
    const keys = (name: string) => [...(w.caches.stores.get(name)?.keys() ?? [])].map((u) => new URL(u).pathname);
    expect(keys("cv-pages-v1")).toEqual(["/concepts/cdn/"]);
    expect(keys("cv-data-v1")).toEqual(["/concepts/cdn/index.txt"]);
    expect(keys("cv-prefetch-v1")).toEqual(["/concepts/zookeeper/__next._tree.txt", "/concepts/zookeeper/__next.concepts.zookeeper.__PAGE__.txt"]);
  });

  it("never lets a flood of prefetches evict a saved page", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    await w.request("/concepts/cdn/", { mode: "navigate" });
    for (let i = 0; i < 300; i++) await w.request(`/concepts/page-${i}/__next._tree.txt?_rsc=x`, { headers: { "Next-Router-Prefetch": "1" } });
    expect(w.caches.stores.get("cv-prefetch-v1")!.size).toBe(100);
    net = offline;
    expect(await (await w.request("/concepts/cdn/", { mode: "navigate" }))!.text()).toBe("fresh /concepts/cdn/");
  });

  it("drops non-page entries an older worker left in the pages cache, on activate", async () => {
    const w = loadWorker(online);
    const pages = await w.caches.api.open("cv-pages-v1");
    await pages.put(`${ORIGIN}/concepts/cdn/`, new Response("page"));
    await pages.put(`${ORIGIN}/concepts/cdn/__next._tree.txt?_rsc=a`, new Response("tree"));
    await pages.put(`${ORIGIN}/concepts/cdn/index.txt?_rsc=a`, new Response("rsc"));
    await w.lifecycle("activate");
    expect([...w.caches.stores.get("cv-pages-v1")!.keys()]).toEqual([`${ORIGIN}/concepts/cdn/`]);
  });

  it("leaves non-GET and cross-origin requests to the browser", async () => {
    const w = loadWorker(online);
    expect(await w.request("/concepts/cdn/", { method: "POST" })).toBeUndefined();
    expect(await w.request("https://fonts.example/a.woff2")).toBeUndefined();
  });
});
