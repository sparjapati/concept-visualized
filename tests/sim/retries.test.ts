import { describe, expect, it } from "vitest";
import {
  BASE_SEC,
  BUCKET_SEC,
  CAP_SEC,
  CAPACITY_PER_SEC,
  CLIENTS,
  FIXED_SEC,
  MAX_ATTEMPTS,
  OUTAGE_SEC,
  STRATEGIES,
  amplification,
  backoffDelay,
  budgetedLoadFactor,
  loadFactor,
  runRetries,
  type Strategy,
} from "@/lib/sim/retries";

const fixedRand = (v: number) => () => v;

describe("backoffDelay: the formulas", () => {
  it("no retry never schedules one", () => {
    expect(backoffDelay("none", 0, BASE_SEC, fixedRand(0.5))).toBeNull();
  });

  it("immediate retry waits nothing, fixed delay always waits the same", () => {
    for (const n of [0, 1, 5]) {
      expect(backoffDelay("immediate", n, BASE_SEC, fixedRand(0.9))).toBe(0);
      expect(backoffDelay("fixed", n, BASE_SEC, fixedRand(0.9))).toBe(FIXED_SEC);
    }
  });

  it("capped exponential: min(cap, base × 2^n)", () => {
    const delays = [0, 1, 2, 3, 4, 5, 6].map((n) => backoffDelay("exponential", n, BASE_SEC, fixedRand(0.3)));
    expect(delays).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => Math.min(CAP_SEC, BASE_SEC * 2 ** n)));
    expect(delays.at(-1)).toBe(CAP_SEC);
  });

  it("full jitter: random(0, min(cap, base × 2^n))", () => {
    expect(backoffDelay("full-jitter", 2, BASE_SEC, fixedRand(0))).toBe(0);
    expect(backoffDelay("full-jitter", 2, BASE_SEC, fixedRand(0.5))).toBeCloseTo((BASE_SEC * 4) / 2);
    expect(backoffDelay("full-jitter", 20, BASE_SEC, fixedRand(0.999))).toBeLessThanOrEqual(CAP_SEC);
  });

  it("equal jitter: v/2 + random(0, v/2), never under half the backoff", () => {
    const v = BASE_SEC * 2 ** 3;
    expect(backoffDelay("equal-jitter", 3, BASE_SEC, fixedRand(0))).toBeCloseTo(v / 2);
    expect(backoffDelay("equal-jitter", 3, BASE_SEC, fixedRand(1))).toBeCloseTo(v);
  });

  it("decorrelated jitter: min(cap, random(base, previous sleep × 3))", () => {
    expect(backoffDelay("decorrelated", 0, BASE_SEC, fixedRand(0))).toBeCloseTo(BASE_SEC);
    expect(backoffDelay("decorrelated", 0, BASE_SEC, fixedRand(1))).toBeCloseTo(3 * BASE_SEC);
    expect(backoffDelay("decorrelated", 4, 2, fixedRand(1))).toBeCloseTo(Math.min(CAP_SEC, 6));
    expect(backoffDelay("decorrelated", 9, CAP_SEC, fixedRand(1))).toBe(CAP_SEC);
  });
});

describe("runRetries: every strategy", () => {
  for (const s of STRATEGIES) {
    it(`${s}: accounts for every client and call, and is repeatable`, () => {
      const run = runRetries(s);
      const { totals, buckets, samples } = run;
      expect(totals.succeeded + totals.gaveUp).toBe(CLIENTS);
      expect(buckets.reduce((n, b) => n + b.ok + b.failed, 0)).toBe(totals.calls);
      expect(buckets.reduce((n, b) => n + b.ok, 0)).toBe(totals.succeeded);
      expect(buckets.reduce((n, b) => n + b.gaveUp, 0)).toBe(totals.gaveUp);
      expect(totals.calls).toBeLessThanOrEqual(CLIENTS * MAX_ATTEMPTS);
      expect(totals.calls).toBeGreaterThanOrEqual(CLIENTS);
      expect(Math.max(...buckets.map((b) => b.ok + b.failed)) / BUCKET_SEC).toBe(totals.peakPerSec);
      const after = buckets.filter((b) => b.t >= OUTAGE_SEC);
      expect(Math.max(...after.map((b) => b.ok + b.failed)) / BUCKET_SEC).toBe(totals.peakAfterRecoveryPerSec);
      // nothing succeeds while the server is down, and it never serves more than its capacity
      for (const b of buckets) {
        if (b.t + BUCKET_SEC <= OUTAGE_SEC) expect(b.ok).toBe(0);
        expect(b.ok / BUCKET_SEC).toBeLessThanOrEqual(CAPACITY_PER_SEC);
      }
      for (const c of samples) expect(c.attempts.length).toBeLessThanOrEqual(MAX_ATTEMPTS);
      expect(runRetries(s)).toEqual(run);
    });
  }
});

const totals = (s: Strategy) => runRetries(s).totals;
const JITTERED: Strategy[] = ["full-jitter", "equal-jitter", "decorrelated"];

describe("the successor chain", () => {
  it("no retry: every client fails on the outage, one call each", () => {
    expect(totals("none")).toMatchObject({ calls: CLIENTS, succeeded: 0, gaveUp: CLIENTS });
  });

  it("immediate retry: burns every attempt during the outage and floods the server", () => {
    const t = totals("immediate");
    expect(t.succeeded).toBe(0);
    expect(t.calls).toBe(CLIENTS * MAX_ATTEMPTS);
    expect(t.peakPerSec).toBeGreaterThan(5 * CAPACITY_PER_SEC);
  });

  it("fixed delay outlasts the outage but every wave arrives together, so most still fail", () => {
    const t = totals("fixed");
    expect(t.succeeded).toBeGreaterThan(0);
    expect(t.gaveUp).toBeGreaterThan(CLIENTS / 2);
    expect(t.peakPerSec).toBeGreaterThan(2 * CAPACITY_PER_SEC);
  });

  it("exponential backoff without jitter keeps the clients in lockstep: spikes above capacity after recovery", () => {
    const run = runRetries("exponential");
    const afterRecovery = run.buckets.filter((b) => b.t >= OUTAGE_SEC);
    expect(Math.max(...afterRecovery.map((b) => b.ok + b.failed)) / BUCKET_SEC).toBeGreaterThan(2 * CAPACITY_PER_SEC);
    expect(run.totals.gaveUp).toBeGreaterThan(CLIENTS / 4);
  });

  it("every jitter variant serves more clients than any un-jittered strategy, with a lower peak after recovery", () => {
    const bestUnjittered = Math.max(...(["fixed", "exponential"] as Strategy[]).map((s) => totals(s).succeeded));
    const peakAfter = (s: Strategy) => totals(s).peakAfterRecoveryPerSec;
    for (const s of JITTERED) {
      expect(totals(s).succeeded).toBeGreaterThan(bestUnjittered);
      expect(peakAfter(s)).toBeLessThan(peakAfter("exponential"));
    }
  });

  it("full jitter: nearly every client gets through", () => {
    expect(totals("full-jitter").succeeded).toBeGreaterThanOrEqual(0.9 * CLIENTS);
  });
});

describe("retry amplification across layers", () => {
  it("multiplies the attempts per layer", () => {
    expect(amplification(3, 3)).toBe(27);
    expect(amplification(3, 4)).toBe(64); // Google SRE book: 3 layers × 4 attempts
    expect(amplification(5, 3)).toBe(243); // AWS Builders' Library: 5 layers
    expect(amplification(1, 1)).toBe(1);
  });
});

describe("retry budgets", () => {
  it("without a budget, a hard-down dependency gets up to maxAttempts × the load", () => {
    expect(loadFactor(0, 3)).toBe(1);
    expect(loadFactor(1, 3)).toBe(3);
    expect(loadFactor(0.5, 3)).toBeCloseTo(1.75);
  });

  it("a 10% per-client budget caps it at 1.1×", () => {
    expect(budgetedLoadFactor(1, 3, 0.1)).toBeCloseTo(1.1);
    expect(budgetedLoadFactor(0.05, 3, 0.1)).toBeCloseTo(loadFactor(0.05, 3));
  });
});
