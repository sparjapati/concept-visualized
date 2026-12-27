import { describe, expect, it } from "vitest";
import {
  BURST_END_S,
  BURST_START_S,
  CONSUME_PER_PARTITION,
  DISK_BUFFER_LINES,
  INDEX_DELAY_S,
  LEVEL_MIX,
  MEMORY_BUFFER_LINES,
  PRODUCE_PER_PARTITION,
  RUN_S,
  admit,
  estimate,
  indexCompare,
  rateAt,
  retentionCost,
  simulatePipeline,
  tickAt,
  type PipelineConfig,
} from "@/lib/sim/distributed-logging";

const base: PipelineConfig = { normalRate: 50_000, burstFactor: 10, partitions: 8, buffer: "memory", policy: "drop-debug" };
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe("level mix", () => {
  it("adds up to 1", () => {
    expect(sum(LEVEL_MIX)).toBeCloseTo(1, 9);
  });
});

describe("rateAt", () => {
  it("multiplies the normal rate during the burst window only", () => {
    expect(rateAt(base, BURST_START_S - 1)).toBe(50_000);
    expect(rateAt(base, BURST_START_S)).toBe(500_000);
    expect(rateAt(base, BURST_END_S - 1)).toBe(500_000);
    expect(rateAt(base, BURST_END_S)).toBe(50_000);
  });
});

describe("admit", () => {
  const offered = { error: 30, warn: 70, info: 300, debug: 600 };
  it("admits everything when there is room", () => {
    const r = admit(offered, 2_000, "drop-newest");
    expect(r.admitted).toEqual(offered);
    expect(sum(r.lost)).toBe(0);
    expect(r.heldBack).toBe(0);
  });
  it("drop newest loses every level in proportion", () => {
    const r = admit(offered, 500, "drop-newest");
    expect(sum(r.admitted)).toBeCloseTo(500, 9);
    expect(r.lost.error).toBeCloseTo(15, 9);
    expect(r.lost.debug).toBeCloseTo(300, 9);
  });
  it("drop debug first keeps error, warn and info and loses only debug while that suffices", () => {
    const r = admit(offered, 500, "drop-debug");
    expect(r.lost.error).toBe(0);
    expect(r.lost.warn).toBe(0);
    expect(r.lost.info).toBe(0);
    expect(r.lost.debug).toBe(500);
  });
  it("drop debug first moves on to info, then warn, when space is tighter", () => {
    const r = admit(offered, 50, "drop-debug");
    expect(r.admitted.error).toBe(30);
    expect(r.admitted.warn).toBe(20);
    expect(r.admitted.info).toBe(0);
  });
  it("block holds the excess in the app instead of losing it", () => {
    const r = admit(offered, 400, "block");
    expect(sum(r.lost)).toBe(0);
    expect(sum(r.admitted)).toBeCloseTo(400, 9);
    expect(r.heldBack).toBeCloseTo(600, 9);
  });
});

describe("simulatePipeline", () => {
  it("normal load with enough partitions: no backlog, freshness is the indexing delay", () => {
    const run = simulatePipeline({ ...base, burstFactor: 1 });
    expect(run.peakAgent).toBe(0);
    expect(run.peakLag).toBe(0);
    expect(run.peakFreshnessS).toBeCloseTo(INDEX_DELAY_S, 9);
    expect(sum(run.lost)).toBe(0);
    expect(run.points).toHaveLength(RUN_S);
  });

  it("32 partitions absorb a 10x burst of 50k lines/s without queueing", () => {
    const run = simulatePipeline({ ...base, partitions: 32 });
    expect(32 * CONSUME_PER_PARTITION).toBeGreaterThanOrEqual(500_000);
    expect(run.peakLag).toBe(0);
    expect(sum(run.lost)).toBe(0);
  });

  it("8 partitions: the agent buffer fills during the burst and drop-debug loses only debug", () => {
    const run = simulatePipeline(base);
    expect(run.peakAgent).toBeCloseTo(MEMORY_BUFFER_LINES, 0);
    expect(run.lost.debug).toBeGreaterThan(0);
    expect(run.lost.error).toBe(0);
    expect(run.lost.warn).toBe(0);
    expect(run.lost.info).toBe(0);
    expect(run.peakLag).toBeGreaterThan(0);
    expect(run.caughtUpAtS).not.toBeNull();
    expect(run.caughtUpAtS!).toBeGreaterThan(BURST_END_S);
  });

  it("Kafka lag grows by produce minus consume capacity while the agent forwards at its cap", () => {
    const run = simulatePipeline(base);
    const produce = 8 * PRODUCE_PER_PARTITION;
    const consume = 8 * CONSUME_PER_PARTITION;
    const t = BURST_START_S + 5;
    expect(run.points[t].lag - run.points[t - 1].lag).toBeCloseTo(produce - consume, 6);
  });

  it("drop newest loses error lines too", () => {
    const run = simulatePipeline({ ...base, policy: "drop-newest" });
    expect(run.lost.error).toBeGreaterThan(0);
    expect(run.lost.error / sum(run.lost)).toBeCloseTo(LEVEL_MIX.error, 6);
  });

  it("block loses nothing but blocks the app", () => {
    const run = simulatePipeline({ ...base, policy: "block" });
    expect(sum(run.lost)).toBe(0);
    expect(run.appBlockedS).toBeGreaterThan(0);
    expect(run.points.some((p) => p.appBacklog > 0)).toBe(true);
  });

  it("sample thins debug and info once the buffer is half full, before it is full", () => {
    const run = simulatePipeline({ ...base, policy: "sample" });
    const dd = simulatePipeline(base);
    expect(run.lost.info).toBeGreaterThan(0);
    expect(run.lost.error).toBe(0);
    // Sampling starts earlier, so the buffer peaks lower than with drop-debug.
    expect(run.peakAgent).toBeLessThan(dd.peakAgent);
  });

  it("a disk buffer holds the whole burst: nothing lost, but lines arrive later", () => {
    const mem = simulatePipeline(base);
    const disk = simulatePipeline({ ...base, buffer: "disk" });
    expect(sum(disk.lost)).toBe(0);
    expect(disk.peakAgent).toBeLessThan(DISK_BUFFER_LINES);
    expect(disk.peakAgent).toBeGreaterThan(MEMORY_BUFFER_LINES);
    expect(disk.peakFreshnessS).toBeGreaterThan(mem.peakFreshnessS);
  });

  it("conserves lines: offered = indexed + lost + still queued", () => {
    for (const policy of ["block", "drop-newest", "drop-debug", "sample"] as const) {
      const run = simulatePipeline({ ...base, policy, partitions: 4 });
      const last = run.points[RUN_S - 1];
      const queued = last.agent + last.lag + last.appBacklog;
      expect(run.offered).toBeCloseTo(run.indexed + sum(run.lost) + queued, 0);
    }
  });

  it("4 partitions with a disk buffer do not catch up within the run, and say how long is left", () => {
    const run = simulatePipeline({ ...base, partitions: 4, buffer: "disk" });
    expect(run.caughtUpAtS).toBeNull();
    expect(run.remainingCatchUpS).toBeGreaterThan(0);
    expect(Number.isFinite(run.remainingCatchUpS!)).toBe(true);
  });

  it("flags a fleet whose normal rate already exceeds indexer capacity", () => {
    const run = simulatePipeline({ ...base, normalRate: 100_000, partitions: 4 });
    expect(run.underProvisioned).toBe(true);
    expect(run.remainingCatchUpS).toBe(Infinity);
  });

  it("tickAt reports the cumulative loss up to the cursor", () => {
    const run = simulatePipeline(base);
    expect(sum(tickAt(run, BURST_START_S - 1).lostSoFar)).toBe(0);
    expect(tickAt(run, RUN_S + 50).lostSoFar.debug).toBeCloseTo(run.lost.debug, 6);
  });
});

describe("estimate", () => {
  it("turns hosts x lines x bytes into a daily volume", () => {
    const e = estimate({ hosts: 2_000, linesPerHostPerS: 25, bytesPerLine: 500, peakFactor: 10, compression: 10, hotDays: 7, coldDays: 90 });
    expect(e.linesPerS).toBe(50_000);
    expect(e.mbPerS).toBeCloseTo(25, 9);
    expect(e.rawGbPerDay).toBeCloseTo(2_160, 6);
    expect(e.peakLinesPerS).toBe(500_000);
    expect(e.compressedGbPerDay).toBeCloseTo(216, 6);
  });
});

describe("indexCompare", () => {
  it("full-text index is larger and costs more CPU but answers a needle search fast", () => {
    const r = indexCompare({ dailyGb: 2_160, windowHours: 24, selectorFraction: 0.1 });
    expect(r.fullText.storedGbPerDay).toBeGreaterThan(r.labels.storedGbPerDay * 5);
    expect(r.fullText.ingestCores).toBeGreaterThan(r.labels.ingestCores);
    expect(r.fullText.queryS).toBeLessThan(r.labels.queryS);
    expect(r.labels.scannedGb).toBeCloseTo(216, 6);
  });
  it("a narrower label selector makes the label-only scan proportionally cheaper", () => {
    const wide = indexCompare({ dailyGb: 2_160, windowHours: 24, selectorFraction: 1 });
    const narrow = indexCompare({ dailyGb: 2_160, windowHours: 24, selectorFraction: 0.01 });
    expect(narrow.labels.scannedGb).toBeCloseTo(wide.labels.scannedGb / 100, 6);
    expect(narrow.labels.queryS).toBeLessThan(wide.labels.queryS);
  });
});

describe("retentionCost", () => {
  it("moving days from hot to cold lowers the monthly bill for a full-text store", () => {
    const allHot = retentionCost({ dailyGb: 2_160, strategy: "full-text", hotDays: 30, coldDays: 0 });
    const tiered = retentionCost({ dailyGb: 2_160, strategy: "full-text", hotDays: 7, coldDays: 23 });
    expect(tiered.monthlyUsd).toBeLessThan(allHot.monthlyUsd);
    expect(allHot.coldUsd).toBe(0);
  });
  it("cost grows linearly with retention", () => {
    const a = retentionCost({ dailyGb: 1_000, strategy: "labels", hotDays: 7, coldDays: 30 });
    const b = retentionCost({ dailyGb: 1_000, strategy: "labels", hotDays: 14, coldDays: 60 });
    expect(b.monthlyUsd).toBeCloseTo(a.monthlyUsd * 2, 6);
  });
});
