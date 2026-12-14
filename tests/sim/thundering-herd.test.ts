import { describe, expect, it } from "vitest";
import {
  BUCKET_SEC,
  COLD_DB_CAPACITY_PER_SEC,
  COLD_EVENT_SEC,
  COLD_FIXES,
  COLD_KEYS,
  COLD_SCENARIOS,
  DB_CAPACITY_PER_SEC,
  INSTANCES,
  KEYS,
  MITIGATIONS,
  RETRY_ATTEMPTS,
  RETRY_CLIENTS,
  RETRY_POLICIES,
  TTL_SEC,
  retryHistogram,
  runColdCache,
  runHerd,
  type ColdFix,
  type ColdScenario,
  type Mitigation,
} from "@/lib/sim/thundering-herd";

const run = (m: Mitigation) => runHerd(m);
const peakPerSec = (m: Mitigation) => Math.max(...run(m).buckets.map((b) => b.queries)) / BUCKET_SEC;

describe("every mitigation", () => {
  for (const m of MITIGATIONS) {
    it(`${m}: accounts for every request and is repeatable`, () => {
      const { totals, buckets } = run(m);
      expect(totals.hits + totals.stale + totals.waited + totals.failed).toBeLessThanOrEqual(totals.requests);
      expect(totals.requests - (totals.hits + totals.stale + totals.waited + totals.failed)).toBeLessThan(KEYS * INSTANCES);
      expect(buckets.reduce((n, b) => n + b.queries, 0)).toBe(totals.queries);
      expect(buckets.reduce((n, b) => n + b.failed, 0)).toBe(totals.failed);
      for (const k of ["hits", "stale", "waited"] as const) expect(buckets.reduce((n, b) => n + b[k], 0)).toBe(totals[k]);
      expect(Math.max(...buckets.map((b) => b.queue))).toBe(totals.peakQueue);
      expect(run(m)).toEqual(run(m));
    });
  }
});

describe("the stampede", () => {
  it("with no mitigation, every miss queries the database: far over capacity, and requests time out", () => {
    const { totals } = run("none");
    expect(peakPerSec("none")).toBeGreaterThan(2 * DB_CAPACITY_PER_SEC);
    expect(totals.failed).toBeGreaterThan(0);
    expect(totals.peakQueue).toBeGreaterThan(DB_CAPACITY_PER_SEC);
  });

  it("nothing reaches the database before the first expiry", () => {
    for (const m of ["none", "distributed-lock", "stale-while-revalidate"] as const) {
      expect(run(m).buckets.filter((b) => b.t < TTL_SEC - 1).every((b) => b.queries === 0)).toBe(true);
    }
  });
});

describe("the mitigations", () => {
  it("a fleet-wide lock loads each key once per expiry; sync=true once per key per instance", () => {
    expect(run("distributed-lock").totals.queries).toBe(KEYS * 2);
    expect(run("sync-per-jvm").totals.queries).toBe(KEYS * INSTANCES * 2);
    expect(run("distributed-lock").totals.failed).toBe(0);
  });

  it("stale-while-revalidate never makes anyone wait: it serves stale while one refresh runs", () => {
    const { totals } = run("stale-while-revalidate");
    expect(totals.waited).toBe(0);
    expect(totals.failed).toBe(0);
    expect(totals.stale).toBeGreaterThan(0);
    expect(totals.queries).toBe(KEYS * 2);
  });

  it("jittered TTL keeps the query count but spreads it, so nothing times out", () => {
    expect(run("jittered-ttl").totals.failed).toBe(0);
    expect(peakPerSec("jittered-ttl")).toBeLessThan(peakPerSec("none"));
    expect(new Set(run("jittered-ttl").expiries.map((e) => e.toFixed(1))).size).toBeGreaterThan(1);
    expect(new Set(run("none").expiries).size).toBe(1);
  });

  it("early expiry and background refresh reload before expiry, so readers barely ever miss", () => {
    for (const m of ["early-expiry", "background-refresh"] as const) {
      const { totals } = run(m);
      expect(totals.failed).toBe(0);
      expect(totals.waited).toBeLessThanOrEqual(KEYS);
      expect(totals.queries).toBeLessThanOrEqual(KEYS * 3);
    }
    expect(run("background-refresh").totals.hits).toBe(run("background-refresh").totals.requests);
  });
});

describe("retry storms", () => {
  it("every policy sends the same number of retries", () => {
    for (const p of RETRY_POLICIES) expect(retryHistogram(p).reduce((a, b) => a + b, 0)).toBe(RETRY_CLIENTS * RETRY_ATTEMPTS);
  });

  it("fixed and exponential backoff retry in lockstep; jitter flattens the spikes", () => {
    expect(Math.max(...retryHistogram("fixed"))).toBe(RETRY_CLIENTS);
    expect(Math.max(...retryHistogram("exponential"))).toBe(RETRY_CLIENTS);
    expect(Math.max(...retryHistogram("exponential-jitter"))).toBeLessThan(RETRY_CLIENTS / 2);
  });

  it("exponential backoff spreads the waves further apart than fixed", () => {
    const lastWave = (h: number[]) => h.findLastIndex((n) => n > 0);
    expect(lastWave(retryHistogram("exponential"))).toBeGreaterThan(lastWave(retryHistogram("fixed")));
  });
});

describe("stampede vs avalanche", () => {
  const cold = (s: ColdScenario, f: ColdFix) => runColdCache(s, f);
  const peak = (s: ColdScenario, f: ColdFix) => cold(s, f).totals.peakPerSec;

  for (const s of COLD_SCENARIOS) {
    for (const f of COLD_FIXES) {
      it(`${s} + ${f}: accounts for every request, and is repeatable`, () => {
        const { totals, buckets } = cold(s, f);
        expect(totals.hits + totals.stale + totals.waited + totals.failed).toBeLessThanOrEqual(totals.requests);
        expect(buckets.reduce((n, b) => n + b.queries, 0)).toBe(totals.queries);
        expect(buckets.reduce((n, b) => n + b.failed, 0)).toBe(totals.failed);
        expect(buckets.every((b) => b.keys.length === COLD_KEYS)).toBe(true);
        expect(new Set(buckets.flatMap((b) => b.queried)).size).toBe(totals.distinctKeys);
        expect(cold(s, f)).toEqual(cold(s, f));
      });
    }
  }

  it("nothing reaches the database before the event", () => {
    for (const s of COLD_SCENARIOS) {
      expect(cold(s, "none").buckets.filter((b) => b.t < COLD_EVENT_SEC - 1e-9).every((b) => b.queries === 0)).toBe(true);
    }
  });

  it("a stampede is one key: every query is for the hot key, far over capacity", () => {
    const { totals } = cold("stampede", "none");
    expect(totals.distinctKeys).toBe(1);
    expect(totals.queries).toBeGreaterThan(10);
    expect(peak("stampede", "none")).toBeGreaterThan(COLD_DB_CAPACITY_PER_SEC);
  });

  it("an avalanche is every key: many query shapes, and a far bigger burst than a stampede", () => {
    for (const s of ["batch-ttl", "restart"] as const) {
      const { totals } = cold(s, "none");
      expect(totals.distinctKeys).toBe(COLD_KEYS);
      expect(peak(s, "none")).toBeGreaterThan(2 * peak("stampede", "none"));
      expect(totals.failed).toBeGreaterThan(cold("stampede", "none").totals.failed);
    }
  });

  it("single-flight ends a stampede with one query, but an avalanche still sends one per key, over capacity", () => {
    expect(cold("stampede", "single-flight").totals.queries).toBe(1);
    expect(cold("stampede", "single-flight").totals.failed).toBe(0);
    for (const s of ["batch-ttl", "restart"] as const) {
      expect(cold(s, "single-flight").totals.queries).toBe(COLD_KEYS);
      expect(peak(s, "single-flight")).toBeGreaterThan(COLD_DB_CAPACITY_PER_SEC);
    }
  });

  it("serving stale needs an old value: it fixes expiry, not a restart", () => {
    for (const s of ["stampede", "batch-ttl"] as const) {
      const { totals } = cold(s, "serve-stale");
      expect(totals.failed).toBe(0);
      expect(totals.waited).toBe(0);
      expect(totals.stale).toBeGreaterThan(0);
    }
    expect(cold("restart", "serve-stale").totals).toEqual(cold("restart", "none").totals);
  });

  it("TTL jitter spreads a batch of keys, but does nothing for one key or a restart", () => {
    expect(peak("batch-ttl", "ttl-jitter")).toBeLessThan(peak("batch-ttl", "none") / 2);
    expect(cold("batch-ttl", "ttl-jitter").totals.failed).toBeLessThan(cold("batch-ttl", "none").totals.failed / 2);
    expect(cold("stampede", "ttl-jitter").totals.distinctKeys).toBe(1);
    expect(cold("stampede", "ttl-jitter").totals.queries).toBeGreaterThan(10);
    expect(cold("restart", "ttl-jitter").totals).toEqual(cold("restart", "none").totals);
  });

  it("a warm replica only helps when the cache tier goes away", () => {
    const { totals } = cold("restart", "warm-replica");
    expect(totals.queries).toBe(0);
    expect(totals.failed).toBe(0);
    for (const s of ["stampede", "batch-ttl"] as const) expect(cold(s, "warm-replica").totals).toEqual(cold(s, "none").totals);
  });

  it("the key strip shows one cold key in a stampede and every key cold after a restart", () => {
    const at = (s: ColdScenario) => cold(s, "none").buckets.find((b) => b.t >= COLD_EVENT_SEC)!.keys;
    expect(at("stampede").filter((k) => k === "cold")).toHaveLength(1);
    expect(at("stampede")[0]).toBe("cold");
    expect(at("restart").every((k) => k === "cold")).toBe(true);
    expect(cold("batch-ttl", "serve-stale").buckets.find((b) => b.t >= COLD_EVENT_SEC)!.keys.every((k) => k === "stale")).toBe(true);
  });
});
