import { describe, expect, it } from "vitest";
import {
  CACHE_MS,
  LIFECYCLE_STEPS,
  NETWORK_MS,
  OFFLINE_FAIL_MS,
  RESOURCES,
  STRATEGIES,
  clearCache,
  deploy,
  emptyWorld,
  handleRequest,
  type PwaWorld,
} from "@/lib/sim/pwa";

/** A world whose cache holds v1 of every resource and whose server is on `serverVersion`. */
function cachedWorld(serverVersion = 1): PwaWorld {
  let world = emptyWorld();
  for (const r of RESOURCES) world = handleRequest(world, r, "network-first", "online").world;
  for (let v = 1; v < serverVersion; v++) world = deploy(world);
  return world;
}

describe("starting state", () => {
  it("starts with every resource on v1 at the server and nothing cached", () => {
    const w = emptyWorld();
    for (const r of RESOURCES) {
      expect(w.server[r]).toBe(1);
      expect(w.cache[r]).toBeNull();
    }
  });

  it("deploy bumps every server version and leaves the cache alone; clearCache empties it", () => {
    const w = deploy(cachedWorld());
    for (const r of RESOURCES) {
      expect(w.server[r]).toBe(2);
      expect(w.cache[r]).toBe(1);
    }
    for (const r of RESOURCES) expect(clearCache(w).cache[r]).toBeNull();
  });
});

describe("cache first", () => {
  it("a miss goes to the network and stores the response", () => {
    const { world, outcome } = handleRequest(emptyWorld(), "asset", "cache-first", "online");
    expect(outcome.source).toBe("network");
    expect(outcome.latencyMs).toBe(CACHE_MS + NETWORK_MS.online);
    expect(world.cache.asset).toBe(1);
    expect(outcome.hops.map((h) => `${h.to}:${h.kind}:${h.ok}`)).toEqual(["cache:read:false", "network:fetch:true", "cache:write:true"]);
  });

  it("a hit answers from the cache without touching the network, even when stale", () => {
    const { outcome } = handleRequest(cachedWorld(2), "asset", "cache-first", "online");
    expect(outcome.source).toBe("cache");
    expect(outcome.latencyMs).toBe(CACHE_MS);
    expect(outcome.version).toBe(1);
    expect(outcome.stale).toBe(true);
    expect(outcome.hops.some((h) => h.to === "network")).toBe(false);
  });

  it("offline with nothing cached fails", () => {
    const { outcome } = handleRequest(emptyWorld(), "page", "cache-first", "offline");
    expect(outcome.failed).toBe(true);
    expect(outcome.source).toBeNull();
  });
});

describe("network first", () => {
  it("online: always the network's latest version, and it refreshes the cache", () => {
    const { world, outcome } = handleRequest(cachedWorld(3), "page", "network-first", "online");
    expect(outcome.source).toBe("network");
    expect(outcome.version).toBe(3);
    expect(outcome.stale).toBe(false);
    expect(world.cache.page).toBe(3);
  });

  it("slow network: the reader waits the whole slow round trip", () => {
    const { outcome } = handleRequest(cachedWorld(), "page", "network-first", "slow");
    expect(outcome.latencyMs).toBe(NETWORK_MS.slow);
  });

  it("offline: falls back to the cached copy after the fetch fails", () => {
    const { outcome } = handleRequest(cachedWorld(2), "page", "network-first", "offline");
    expect(outcome.source).toBe("cache");
    expect(outcome.latencyMs).toBe(OFFLINE_FAIL_MS + CACHE_MS);
    expect(outcome.stale).toBe(true);
  });

  it("offline with nothing cached fails", () => {
    expect(handleRequest(emptyWorld(), "page", "network-first", "offline").outcome.failed).toBe(true);
  });
});

describe("stale-while-revalidate", () => {
  it("a hit answers from the cache at once and refreshes it in the background", () => {
    const first = handleRequest(cachedWorld(2), "api", "swr", "online");
    expect(first.outcome.source).toBe("cache");
    expect(first.outcome.latencyMs).toBe(CACHE_MS);
    expect(first.outcome.stale).toBe(true);
    expect(first.outcome.background).toBe(true);
    expect(first.world.cache.api).toBe(2);
    const bg = first.outcome.hops.filter((h) => h.background);
    expect(bg.map((h) => `${h.to}:${h.kind}`)).toEqual(["network:fetch", "cache:write"]);

    // The next request gets what the background fetch stored.
    const second = handleRequest(first.world, "api", "swr", "online");
    expect(second.outcome.version).toBe(2);
    expect(second.outcome.stale).toBe(false);
  });

  it("slow network: still answers in cache time", () => {
    expect(handleRequest(cachedWorld(), "api", "swr", "slow").outcome.latencyMs).toBe(CACHE_MS);
  });

  it("offline: answers from the cache and the background refresh fails without storing", () => {
    const { world, outcome } = handleRequest(cachedWorld(2), "api", "swr", "offline");
    expect(outcome.source).toBe("cache");
    expect(outcome.background).toBe(false);
    expect(world.cache.api).toBe(1);
    expect(outcome.hops.find((h) => h.background && h.to === "network")?.ok).toBe(false);
  });

  it("a miss behaves like a network fetch that is then stored", () => {
    const { world, outcome } = handleRequest(emptyWorld(), "api", "swr", "online");
    expect(outcome.source).toBe("network");
    expect(world.cache.api).toBe(1);
  });
});

describe("network only and cache only", () => {
  it("network only never reads or writes the cache", () => {
    const { world, outcome } = handleRequest(emptyWorld(), "api", "network-only", "online");
    expect(outcome.source).toBe("network");
    expect(world.cache.api).toBeNull();
    expect(outcome.hops.every((h) => h.to === "network")).toBe(true);
    expect(handleRequest(cachedWorld(), "api", "network-only", "offline").outcome.failed).toBe(true);
  });

  it("cache only answers from the cache or fails, never the network", () => {
    expect(handleRequest(emptyWorld(), "asset", "cache-only", "online").outcome.failed).toBe(true);
    const hit = handleRequest(cachedWorld(), "asset", "cache-only", "offline").outcome;
    expect(hit.source).toBe("cache");
    expect(hit.hops.every((h) => h.to === "cache")).toBe(true);
  });
});

describe("every strategy", () => {
  it("never claims a fresh response that is older than the server's version", () => {
    for (const s of STRATEGIES) {
      for (const n of ["online", "slow", "offline"] as const) {
        const { outcome } = handleRequest(cachedWorld(2), "page", s.id, n);
        if (outcome.version !== null) expect(outcome.stale).toBe(outcome.version < 2);
      }
    }
  });
});

describe("service worker lifecycle steps", () => {
  it("only ever has one worker controlling pages, and a v2 waits while v1 still controls", () => {
    for (const step of LIFECYCLE_STEPS) {
      const controllers = [step.v1, step.v2].filter((s) => s === "controlling");
      expect(controllers.length).toBeLessThanOrEqual(1);
      if (step.v2 === "waiting") expect(step.v1).toBe("controlling");
    }
    expect(LIFECYCLE_STEPS.some((s) => s.v2 === "waiting")).toBe(true);
    expect(LIFECYCLE_STEPS[LIFECYCLE_STEPS.length - 1].v2).toBe("controlling");
  });
});
