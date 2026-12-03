import { describe, expect, it } from "vitest";
import {
  BUCKET_SEC,
  DB_CAPACITY_PER_SEC,
  INSTANCES,
  KEYS,
  MITIGATIONS,
  RETRY_ATTEMPTS,
  RETRY_CLIENTS,
  RETRY_POLICIES,
  TTL_SEC,
  retryHistogram,
  runHerd,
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
