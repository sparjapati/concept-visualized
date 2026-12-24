import { describe, expect, it } from "vitest";
import {
  HISTORY_S,
  OBJECT_COUNT,
  ORIGIN_BASE_MS,
  ORIGIN_MAX_MS,
  ORIGIN_OVERLOAD_RPS,
  ORIGIN_CAPACITY_RPS,
  REGIONS,
  SPIKE_FACTOR,
  createModel,
  originServiceMs,
  purgeAll,
  requestsPerSecond,
  runSeconds,
  setConfig,
  stepSecond,
  windowStats,
  zipfCdf,
  zipfIndex,
  type CdnConfig,
} from "@/lib/sim/cdn";

const base: CdnConfig = { setup: "cdn", ttlS: 60, collapsing: true, spike: false };
const warm = (patch: Partial<CdnConfig>, seconds = 120) => runSeconds(createModel({ ...base, ...patch }), seconds);
const last = (m: ReturnType<typeof createModel>) => m.history[m.history.length - 1];

describe("Zipf popularity", () => {
  it("the CDF ends at 1 and object 0 is the most popular, about 1/H(n) of requests", () => {
    const cdf = zipfCdf(OBJECT_COUNT);
    expect(cdf[cdf.length - 1]).toBeCloseTo(1, 10);
    let h = 0;
    for (let k = 1; k <= OBJECT_COUNT; k++) h += 1 / k;
    expect(cdf[0]).toBeCloseTo(1 / h, 10);
    expect(cdf[1] - cdf[0]).toBeCloseTo(cdf[0] / 2, 10);
  });

  it("maps a uniform draw to an object index by the CDF", () => {
    const cdf = zipfCdf(OBJECT_COUNT);
    expect(zipfIndex(cdf, 0)).toBe(0);
    expect(zipfIndex(cdf, cdf[0] - 1e-9)).toBe(0);
    expect(zipfIndex(cdf, cdf[0] + 1e-9)).toBe(1);
    expect(zipfIndex(cdf, 0.999999999)).toBe(OBJECT_COUNT - 1);
  });
});

describe("origin service time", () => {
  it("grows as load approaches capacity and caps when overloaded", () => {
    expect(originServiceMs(0)).toBe(ORIGIN_BASE_MS);
    expect(originServiceMs(ORIGIN_CAPACITY_RPS / 2)).toBe(ORIGIN_BASE_MS * 2);
    expect(originServiceMs(ORIGIN_CAPACITY_RPS * 2)).toBe(ORIGIN_MAX_MS);
    expect(originServiceMs(ORIGIN_OVERLOAD_RPS)).toBe(ORIGIN_MAX_MS);
    expect(originServiceMs(ORIGIN_OVERLOAD_RPS - 1)).toBeLessThan(ORIGIN_MAX_MS);
  });
});

describe("no CDN", () => {
  it("sends every request to the origin, and far regions pay the long round trip", () => {
    const m = warm({ setup: "none" }, 10);
    const s = last(m);
    expect(s.origin).toBe(s.requests);
    expect(s.requests).toBe(requestsPerSecond(false));
    const w = windowStats(m, 5);
    expect(w.hitRatio).toBe(0);
    const asia = REGIONS.findIndex((r) => r.id === "asia");
    const na = REGIONS.findIndex((r) => r.id === "na");
    expect(w.avgLatencyMs[asia]!).toBeGreaterThan(w.avgLatencyMs[na]! + 100);
  });

  it("a 5× spike overloads the origin", () => {
    const m = warm({ setup: "none", spike: true }, 10);
    expect(last(m).requests).toBe(requestsPerSecond(true));
    expect(requestsPerSecond(true)).toBe(requestsPerSecond(false) * SPIKE_FACTOR);
    expect(windowStats(m, 5).overloaded).toBe(true);
  });
});

describe("pull CDN", () => {
  it("once warm, most requests are edge hits and the origin sees a fraction of the traffic", () => {
    const m = warm({ ttlS: 300 }, 400);
    const w = windowStats(m, 10);
    expect(w.hitRatio).toBeGreaterThan(0.8);
    expect(w.originRps).toBeLessThan(w.requestRps * 0.2);
  });

  it("a longer TTL means a higher hit ratio and fewer origin requests", () => {
    const short = windowStats(warm({ ttlS: 10 }, 400), 30);
    const long = windowStats(warm({ ttlS: 300 }, 400), 30);
    expect(long.hitRatio).toBeGreaterThan(short.hitRatio);
    expect(long.originRps).toBeLessThan(short.originRps);
  });

  it("cuts far regions' latency: Asia averages far below its no-CDN latency", () => {
    const asia = REGIONS.findIndex((r) => r.id === "asia");
    const none = windowStats(warm({ setup: "none" }, 30), 10).avgLatencyMs[asia]!;
    const cdn = windowStats(warm({ ttlS: 300 }, 400), 10).avgLatencyMs[asia]!;
    expect(cdn).toBeLessThan(none / 2);
  });

  it("absorbs a 5× spike without overloading the origin", () => {
    const m = warm({ ttlS: 300, spike: true }, 400);
    expect(windowStats(m, 10).overloaded).toBe(false);
  });

  it("an origin shield cuts origin requests further: the regions' misses share one cache", () => {
    const edge = windowStats(warm({ ttlS: 60 }, 400), 60);
    const shield = windowStats(warm({ setup: "shield", ttlS: 60 }, 400), 60);
    expect(shield.originRps).toBeLessThan(edge.originRps * 0.7);
    expect(shield.shieldHits).toBeGreaterThan(0);
  });
});

describe("purge", () => {
  it("empties every cache, so the next second sends a burst of misses to the origin", () => {
    const before = warm({ ttlS: 300 }, 400);
    const steady = windowStats(before, 10).originRps;
    const after = stepSecond(purgeAll(before));
    expect(last(after).origin).toBeGreaterThan(steady * 4);
    expect(after.purgedAt).toEqual([before.nowMs]);
  });

  it("collapsing sends fewer requests to the origin in the burst than letting every miss through", () => {
    const burst = (collapsing: boolean) => last(stepSecond(purgeAll(warm({ ttlS: 300, collapsing }, 400)))).origin;
    expect(burst(true)).toBeLessThan(burst(false));
    expect(last(stepSecond(purgeAll(warm({ ttlS: 300, collapsing: true }, 400)))).collapsed).toBeGreaterThan(0);
  });

  it("purging during a 5× spike: edges without collapsing saturate the origin; a shield with collapsing keeps it under", () => {
    const burst = (patch: Partial<CdnConfig>) =>
      windowStats(runSeconds(purgeAll(warm({ ttlS: 300, spike: true, ...patch }, 240)), 3), 3);
    expect(burst({ setup: "cdn", collapsing: false }).overloaded).toBe(true);
    expect(burst({ setup: "shield", collapsing: true }).overloaded).toBe(false);
  });

  it("every second's per-region misses add up to its misses", () => {
    const m = warm({ setup: "shield" }, 30);
    for (const s of m.history) expect(s.regionMisses.reduce((a, b) => a + b, 0)).toBe(s.misses);
  });

  it("with a shield the burst reaching the origin is smaller still", () => {
    const edge = last(stepSecond(purgeAll(warm({ ttlS: 300 }, 400)))).origin;
    // A purge clears the shield too, but the four regions' misses for one object meet there.
    const shield = last(stepSecond(purgeAll(warm({ setup: "shield", ttlS: 300 }, 400)))).origin;
    expect(shield).toBeLessThan(edge);
  });
});

describe("config changes", () => {
  it("a TTL change applies to the next fetch, not to copies already cached", () => {
    const m = warm({ ttlS: 300 }, 30);
    const changed = setConfig(m, { ttlS: 10 });
    expect(changed.edges[0].expiresAt).toEqual(m.edges[0].expiresAt);
    expect(changed.config.ttlS).toBe(10);
  });

  it("turning the CDN on starts with cold caches", () => {
    const m = warm({ setup: "none" }, 10);
    const on = setConfig(m, { setup: "cdn" });
    expect(Array.from(on.edges[0].expiresAt).every((e) => e === 0)).toBe(true);
  });
});

describe("the model", () => {
  it("is deterministic for the same seed and config", () => {
    const a = warm({ ttlS: 60 }, 50);
    const b = warm({ ttlS: 60 }, 50);
    expect(a.history).toEqual(b.history);
  });

  it("keeps only the last HISTORY_S seconds and never mutates its input", () => {
    const m = warm({}, HISTORY_S + 20);
    expect(m.history).toHaveLength(HISTORY_S);
    const snapshot = Array.from(m.edges[0].expiresAt);
    stepSecond(m);
    expect(Array.from(m.edges[0].expiresAt)).toEqual(snapshot);
  });

  it("accounts for every request: hits + collapsed + misses = requests", () => {
    const m = warm({ setup: "shield" }, 90);
    for (const s of m.history) expect(s.hits + s.collapsed + s.misses).toBe(s.requests);
  });
});
