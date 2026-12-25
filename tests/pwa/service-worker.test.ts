import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  vm.runInNewContext(SOURCE, { self, caches: caches.api, fetch: fetchImpl, Response, Request, Headers, URL, Set, Map, Promise, Math, Date, Number, String, Error });
  const lifecycle = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({ waitUntil: (p) => (done = p) });
    await done;
  };
  /** Dispatches a fetch event; undefined means the worker let the browser handle it. */
  const request = async (url: string, init: RequestInit & { mode?: RequestMode; clientId?: string } = {}) => {
    // The Request constructor refuses mode "navigate", so set it after construction like a browser would.
    const { mode, clientId, ...rest } = init;
    const req = new Request(new URL(url, ORIGIN).href, rest);
    if (mode) Object.defineProperty(req, "mode", { value: mode });
    let reply: Promise<Response> | undefined;
    handlers.fetch({ request: req, resultingClientId: clientId, respondWith: (p) => (reply = p), waitUntil: () => {} });
    return reply;
  };
  /** What the worker replies when the tab with this client id asks whether its page came from the cache. */
  const status = (id: string) => {
    const postMessage = vi.fn();
    handlers.message({ data: { type: "cv-status" }, source: { id, postMessage } });
    return postMessage.mock.calls[0]?.[0];
  };
  return { caches, lifecycle, request, status, self };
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

  it("tells a tab its page load came from the cache, with the time the copy was saved, once", async () => {
    let net = online;
    const w = loadWorker((r) => net(r));
    const before = Date.now();
    await w.request("/concepts/cdn/", { mode: "navigate", clientId: "first" });
    expect(w.status("first")).toEqual({ type: "cv-status", fromCache: false, savedAt: null });
    net = offline;
    await w.request("/concepts/cdn/", { mode: "navigate", clientId: "second" });
    const reply = w.status("second");
    expect(reply.fromCache).toBe(true);
    expect(reply.savedAt).toBeGreaterThanOrEqual(before);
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

  it("leaves non-GET and cross-origin requests to the browser", async () => {
    const w = loadWorker(online);
    expect(await w.request("/concepts/cdn/", { method: "POST" })).toBeUndefined();
    expect(await w.request("https://fonts.example/a.woff2")).toBeUndefined();
  });
});
