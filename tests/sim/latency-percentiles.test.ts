import { describe, expect, it } from "vitest";
import {
  BUCKET_LAYOUTS,
  CO_STALL_MS,
  SAMPLE_SIZES,
  SLO_MS,
  averagingReport,
  bucketSample,
  coordinatedOmission,
  expand,
  fanOutSlowShare,
  histogramQuantile,
  percentile,
  rankOf,
  summarise,
  workload,
} from "@/lib/sim/latency-percentiles";

describe("nearest-rank percentiles", () => {
  it("ranks scale with the sample count, not the percentile’s digits", () => {
    expect(rankOf(99, 100)).toBe(99);
    expect(rankOf(99, 200)).toBe(198);
    expect(rankOf(99, 1000)).toBe(990);
    expect(rankOf(99.9, 10000)).toBe(9990);
    expect(rankOf(99.9, 1000)).toBe(999); // not 1000: floating point would round 999.0000000000001 up
    expect(rankOf(50, 1000)).toBe(500);
  });

  it("below ~100 samples p99 is the maximum", () => {
    expect(rankOf(99, 50)).toBe(50);
    expect(rankOf(99, 10)).toBe(10);
  });

  it("reads off the sorted list", () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
  });
});

describe("the mean lies", () => {
  it("reproduces the note’s 1000 requests: mean 230 ms, p50 20, p90 300, p99 8000", () => {
    const s = summarise(expand(workload(1000, 0.02)));
    expect(s.mean).toBe(230);
    const at = (p: number) => s.percentiles.find((x) => x.p === p)!.ms;
    expect(at(50)).toBe(20);
    expect(at(90)).toBe(300);
    expect(at(99)).toBe(8000);
    expect(s.meanDescribesNobody).toBe(true);
  });

  it("every sample size keeps the right count", () => {
    for (const n of SAMPLE_SIZES) expect(expand(workload(n, 0.02))).toHaveLength(n);
  });

  it("with no tail, p99 drops to the mid group", () => {
    expect(summarise(expand(workload(1000, 0))).percentiles.find((x) => x.p === 99)!.ms).toBe(300);
  });
});

describe("percentiles can’t be averaged", () => {
  it("averaging A’s and B’s p99 says 500 ms; the merged p99 is 100 ms", () => {
    const r = averagingReport();
    expect(r.perServer.map((s) => s.p99)).toEqual([100, 900]);
    expect(r.averaged).toBe(500);
    expect(r.merged).toBe(100);
  });
});

describe("histogram buckets", () => {
  const sample = bucketSample();
  it("the true p99 meets the SLO", () => {
    expect(percentile(sample, 99)).toBeLessThan(SLO_MS);
  });
  it("coarse buckets report a p99 over the SLO; an edge at the SLO doesn’t", () => {
    expect(histogramQuantile([...BUCKET_LAYOUTS.coarse], sample, 0.99)).toBeGreaterThan(SLO_MS);
    expect(histogramQuantile([...BUCKET_LAYOUTS["slo-edge"]], sample, 0.99)).toBeLessThanOrEqual(SLO_MS);
  });
});

describe("tail amplification", () => {
  it("100 calls at p99 make ~63% of user requests slow", () => {
    expect(fanOutSlowShare(100, 0.01)).toBeCloseTo(0.634, 2);
    expect(fanOutSlowShare(1, 0.01)).toBeCloseTo(0.01);
  });
});

describe("coordinated omission", () => {
  it("the closed-loop generator under-samples the stall and reports a tiny p99", () => {
    const naive = coordinatedOmission(false);
    const fixed = coordinatedOmission(true);
    expect(naive.filter((x) => x > 1)).toHaveLength(1);
    expect(fixed).toHaveLength(1000);
    expect(percentile(naive, 99)).toBe(1);
    expect(percentile(fixed, 99)).toBeGreaterThan(CO_STALL_MS / 2);
  });
});
