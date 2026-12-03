import { describe, expect, it } from "vitest";
import {
  EVICTION_CAPACITY,
  EVICTION_POLICIES,
  EVICTION_TRACE,
  INVALIDATIONS,
  PATTERNS,
  READ_EVERY_SEC,
  TIMELINE_SEC,
  invalidationTimeline,
  patternFrames,
  simulateEviction,
  type CacheFrame,
} from "@/lib/sim/caching";

const value = (f: CacheFrame, where: "cache" | "db" | "pending", key = "user:5") => f[where].find((e) => e.key === key)?.value;
const final = (p: (typeof PATTERNS)[number]) => patternFrames(p).at(-1)!;

describe("pattern runs", () => {
  for (const p of PATTERNS) {
    it(`${p}: starts with a setup frame, ends with an outcome, never loses trips`, () => {
      const frames = patternFrames(p);
      expect(frames[0].op).toBeNull();
      expect(frames[0].hops).toEqual([]);
      expect(frames.at(-1)!.outcome).not.toBeNull();
      for (const f of frames.slice(0, -1)) expect(f.outcome).toBeNull();
      for (let i = 1; i < frames.length; i++) {
        expect(frames[i].trips.cache).toBeGreaterThanOrEqual(frames[i - 1].trips.cache);
        expect(frames[i].trips.db).toBeGreaterThanOrEqual(frames[i - 1].trips.db);
      }
    });
  }

  it("cache-aside: the app owns the fallback; a hit skips the database; a write invalidates", () => {
    const [, miss, hit, write, reload] = patternFrames("cache-aside");
    expect(miss.hops.map((h) => `${h.from}>${h.to}`)).toEqual(["app>cache", "app>db", "app>cache"]);
    expect(hit.trips.db).toBe(miss.trips.db);
    expect(value(write, "cache")).toBeUndefined();
    expect(value(reload, "cache")).toBe("v2");
  });

  it("read-through: the cache, not the app, talks to the database", () => {
    for (const f of patternFrames("read-through").filter((f) => f.op?.startsWith("read"))) {
      expect(f.hops.some((h) => h.from === "app" && h.to === "db")).toBe(false);
    }
    expect(patternFrames("read-through")[1].hops.some((h) => h.from === "cache" && h.to === "db")).toBe(true);
  });

  it("write-through: cache and database always agree", () => {
    for (const f of patternFrames("write-through")) expect(value(f, "cache")).toBe(value(f, "db"));
  });

  it("write-behind: the database lags, and a crash loses the queued write", () => {
    const frames = patternFrames("write-behind");
    expect(value(frames[1], "cache")).toBe("v2");
    expect(value(frames[1], "db")).toBe("v1");
    expect(value(frames[1], "pending")).toBe("v2");
    const crash = frames.at(-1)!;
    expect(crash.op).toBe("crash");
    expect(crash.pending).toEqual([]);
    expect(value(crash, "db")).toBe("v2");
    expect(crash.outcome!.tone).toBe("failure");
    expect(crash.outcome!.text).toContain("v3");
  });

  it("write-around: writes skip the cache; only what is read gets cached", () => {
    const [, imported, read] = patternFrames("write-around");
    expect(imported.cache).toEqual([]);
    expect(imported.db).toHaveLength(3);
    expect(read.cache.map((e) => e.key)).toEqual(["user:2"]);
  });

  it("write-through costs a trip to each system per write; write-behind only the cache", () => {
    const wt = patternFrames("write-through")[1];
    expect(wt.trips).toEqual({ cache: 1, db: 1 });
    const wb = patternFrames("write-behind")[1];
    expect(wb.trips).toEqual({ cache: 1, db: 0 });
    expect(final("write-around").trips.db).toBe(4);
  });
});

describe("eviction", () => {
  it("never holds more than the capacity", () => {
    for (const p of EVICTION_POLICIES) for (const s of simulateEviction(p)) expect(s.slots.length).toBeLessThanOrEqual(EVICTION_CAPACITY);
  });

  it("on this trace LFU keeps the hot key through the scan, LRU loses it, FIFO loses it soonest", () => {
    const hits = Object.fromEntries(EVICTION_POLICIES.map((p) => [p, simulateEviction(p).at(-1)!.hits]));
    expect(hits).toEqual({ fifo: 1, lru: 2, lfu: 3 });
    expect(simulateEviction("lfu").at(-1)!.hit).toBe(true);
    expect(simulateEviction("lru").at(-1)!.hit).toBe(false);
  });

  it("FIFO evicts A even though it was just read; LRU doesn't", () => {
    const at = EVICTION_TRACE.indexOf("D");
    expect(simulateEviction("fifo")[at].evicted).toBe("A");
    expect(simulateEviction("lru")[at].evicted).toBe("B");
  });
});

describe("invalidation", () => {
  const count = (s: (typeof INVALIDATIONS)[number], r: string) => invalidationTimeline(s).reads.filter((x) => x.result === r).length;

  it("reads every few seconds across the timeline", () => {
    expect(invalidationTimeline("ttl").reads).toHaveLength(TIMELINE_SEC / READ_EVERY_SEC + 1);
  });

  it("TTL serves stale data until expiry; the others never do", () => {
    expect(count("ttl", "stale")).toBeGreaterThan(0);
    for (const s of ["explicit", "versioned", "write-through"] as const) expect(count(s, "stale")).toBe(0);
  });

  it("write-through never misses after the first read; explicit and versioned miss once per change", () => {
    expect(count("write-through", "miss")).toBe(1);
    expect(count("explicit", "miss")).toBe(3);
    expect(count("versioned", "miss")).toBe(3);
  });

  it("versioned keys leave old entries orphaned rather than deleted", () => {
    expect(invalidationTimeline("versioned").orphaned).toEqual(["user:5:v1", "user:5:v2"]);
    expect(invalidationTimeline("explicit").orphaned).toEqual([]);
  });
});
