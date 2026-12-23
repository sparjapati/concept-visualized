import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  PATTERNS,
  PRESETS,
  SAMPLE_MS,
  advance,
  clampConfig,
  counts,
  goetzThreads,
  initialPool,
  littlesLaw,
  scheduleRuns,
  type Arrivals,
  type PoolConfig,
  type PoolSim,
  type Route,
} from "@/lib/sim/java-thread-pools";

const base: PoolConfig = { ...DEFAULT_CONFIG, keepAliveMs: 2000 };

/** `n` tasks all planned at t = 0, each taking `serviceMs`. */
const atOnce = (n: number, serviceMs = 1000): Arrivals => ({ plannedAt: () => 0, serviceMs, count: n });

/** The route of every decided task, in submission order (decisions are logged in `log`). */
const routes = (sim: PoolSim): Route[] => sim.log.map((d) => d.route);

describe("execute() decision order", () => {
  it("starts a new thread below core even when another thread is idle", () => {
    const arrivals: Arrivals = { plannedAt: (i) => i * 1000, serviceMs: 100, count: 4 };
    const sim = advance(initialPool({ ...base, core: 3, max: 3, queue: "unbounded" }, arrivals), 3500);
    expect(routes(sim)).toEqual(["new-core", "new-core", "new-core", "reused"]);
    expect(counts(sim).pool).toBe(3);
  });

  it("queues once core threads exist, grows past core only when the queue is full, then rejects", () => {
    const sim = advance(initialPool({ ...base, core: 1, max: 3, queue: "bounded", capacity: 2, policy: "abort" }, atOnce(6)), 0);
    expect(routes(sim)).toEqual(["new-core", "queued", "queued", "new-extra", "new-extra", "aborted"]);
    expect(counts(sim)).toMatchObject({ pool: 3, active: 3, queued: 2 });
    expect(sim.totals.rejected).toBe(1);
    expect(sim.log.map((d) => d.step)).toEqual([1, 2, 2, 3, 3, 4]);
  });

  it("gives a new non-core thread the NEW task, so it overtakes the queued ones", () => {
    let sim = initialPool({ ...base, core: 1, max: 2, queue: "bounded", capacity: 2, policy: "abort" }, atOnce(4));
    sim = advance(sim, 1000);
    // Task 0 (core) and task 3 (the extra thread) ran first; tasks 1 and 2 waited in the queue.
    const finishedFirst = sim.recent.filter((o) => o.atMs === 1000).map((o) => o.taskId).sort();
    expect(finishedFirst).toEqual([0, 3]);
    sim = advance(sim, 2000);
    expect(sim.recent.find((o) => o.taskId === 1)?.latencyMs).toBe(2000);
  });

  it("never grows past core with an unbounded queue, whatever max says", () => {
    const sim = advance(initialPool({ ...base, core: 2, max: 8, queue: "unbounded" }, atOnce(20)), 0);
    expect(counts(sim)).toMatchObject({ pool: 2, queued: 18 });
    expect(sim.totals.rejected).toBe(0);
  });

  it("starts one thread for a queued task when core is 0", () => {
    const sim = advance(initialPool({ ...base, core: 0, max: 4, queue: "unbounded" }, atOnce(3)), 0);
    expect(routes(sim)).toEqual(["queued", "queued", "queued"]);
    expect(counts(sim)).toMatchObject({ pool: 1, active: 1, queued: 2 });
  });

  it("hands every task to a new thread with a SynchronousQueue and no idle thread", () => {
    const sim = advance(initialPool({ ...base, core: 0, max: Infinity, queue: "synchronous" }, atOnce(10)), 0);
    expect(routes(sim)).toEqual(Array(10).fill("new-extra"));
    expect(counts(sim)).toMatchObject({ pool: 10, queued: 0 });
  });

  it("reuses an idle thread through the SynchronousQueue", () => {
    const arrivals: Arrivals = { plannedAt: (i) => i * 500, serviceMs: 100, count: 3 };
    const sim = advance(initialPool({ ...base, core: 0, max: Infinity, queue: "synchronous" }, arrivals), 1200);
    expect(routes(sim)).toEqual(["new-extra", "reused", "reused"]);
    expect(sim.totals.largestPool).toBe(1);
  });
});

describe("rejection policies", () => {
  const full = { ...base, core: 1, max: 1, queue: "bounded" as const, capacity: 1 };

  it("CallerRunsPolicy runs the task on the submitter, which delays its next submissions", () => {
    let sim = advance(initialPool({ ...full, policy: "callerRuns" }, atOnce(4)), 0);
    expect(routes(sim)).toEqual(["new-core", "queued", "caller"]);
    expect(sim.totals.callerRan).toBe(1);
    // Task 3 can't be submitted until the submitter finishes task 2 at t = 1000.
    sim = advance(sim, 999);
    expect(sim.log).toHaveLength(3);
    sim = advance(sim, 1000);
    expect(sim.log[3]).toMatchObject({ taskId: 3, atMs: 1000, route: "queued" });
    expect(sim.totals.rejected).toBe(0);
  });

  it("DiscardPolicy drops the new task silently", () => {
    const sim = advance(initialPool({ ...full, policy: "discard" }, atOnce(3)), 0);
    expect(routes(sim)).toEqual(["new-core", "queued", "discarded"]);
    expect(sim.totals.rejected).toBe(1);
  });

  it("DiscardOldestPolicy evicts the queue head and queues the new task", () => {
    const sim = advance(initialPool({ ...full, policy: "discardOldest" }, atOnce(3)), 0);
    expect(sim.log[2]).toMatchObject({ taskId: 2, route: "queued", evictedId: 1 });
    expect(sim.recent.find((o) => o.taskId === 1)?.route).toBe("evicted");
    expect(sim.queue.map((t) => t.id)).toEqual([2]);
  });
});

describe("keep-alive", () => {
  it("lets an idle thread above core die after keepAliveTime, and keeps core threads", () => {
    const cfg = { ...base, core: 1, max: 2, queue: "bounded" as const, capacity: 1, keepAliveMs: 2000 };
    let sim = advance(initialPool(cfg, atOnce(3)), 0);
    expect(counts(sim).pool).toBe(2);
    sim = advance(sim, 2000); // all three done by t = 2000 (two at 1000, the queued one at 2000)
    expect(counts(sim).pool).toBe(2);
    sim = advance(sim, 3000); // the thread idle since 1000 times out at 3000
    expect(counts(sim).pool).toBe(1);
    sim = advance(sim, 60_000);
    expect(counts(sim).pool).toBe(1);
  });
});

describe("accounting", () => {
  it("measures latency from the planned arrival to completion", () => {
    const sim = advance(initialPool({ ...base, core: 1, max: 1, queue: "unbounded" }, atOnce(2)), 2000);
    expect(sim.recent.map((o) => o.latencyMs)).toEqual([1000, 2000]);
    expect(sim.totals.completed).toBe(2);
  });

  it("samples queue length and pool size every SAMPLE_MS", () => {
    const sim = advance(initialPool({ ...base, core: 2, max: 2, queue: "unbounded" }, atOnce(5)), 1000);
    expect(sim.samples[0]).toEqual({ t: 0, queue: 0, pool: 0 });
    expect(sim.samples[1]).toEqual({ t: SAMPLE_MS, queue: 3, pool: 2 });
    expect(sim.samples.at(-1)?.t).toBe(1000);
  });

  it("is deterministic regardless of tick size", () => {
    const cfg = { ...base, ...PRESETS.callerRuns };
    let small = initialPool(cfg);
    for (let t = 16; t <= 10_000; t += 16) small = advance(small, t);
    small = advance(small, 10_000);
    const big = advance(initialPool(cfg), 10_000);
    expect(small.totals).toEqual(big.totals);
    expect(small.samples).toEqual(big.samples);
  });
});

describe("clampConfig", () => {
  it("keeps max at least core and at least 1, like the constructor's IllegalArgumentException rule", () => {
    expect(clampConfig({ ...base, core: 6, max: 2 }).max).toBe(6);
    expect(clampConfig({ ...base, core: 0, max: 0 }).max).toBe(1);
  });
});

describe("presets", () => {
  const run = (key: keyof typeof PRESETS, ms = 20_000) => advance(initialPool({ ...DEFAULT_CONFIG, ...PRESETS[key] }), ms);

  it("unbounded queue: the pool never passes core and nothing is rejected", () => {
    const sim = run("unbounded");
    expect(sim.totals.largestPool).toBe(PRESETS.unbounded.core);
    expect(sim.totals.rejected).toBe(0);
    expect(Math.max(...sim.samples.map((s) => s.queue))).toBeGreaterThan(10);
  });

  it("cached pool: threads grow to match the slow tasks", () => {
    const sim = run("cached");
    expect(sim.totals.largestPool).toBeGreaterThanOrEqual(PATTERNS.slowIo.serviceMs / 100 - 1);
    expect(sim.totals.rejected).toBe(0);
  });

  it("CallerRunsPolicy: no rejections, the submitter runs some tasks", () => {
    const sim = run("callerRuns");
    expect(sim.totals.rejected).toBe(0);
    expect(sim.totals.callerRan).toBeGreaterThan(0);
  });

  it("AbortPolicy: a burst loses tasks", () => {
    const sim = run("abortBurst");
    expect(sim.totals.rejected).toBeGreaterThan(0);
    expect(sim.totals.largestPool).toBe(PRESETS.abortBurst.max);
  });
});

describe("sizing", () => {
  it("computes Goetz's N_cpu × U_cpu × (1 + W/C)", () => {
    expect(goetzThreads(8, 1, 0, 10)).toBe(8);
    expect(goetzThreads(8, 1, 90, 10)).toBe(80);
    expect(goetzThreads(4, 0.5, 30, 10)).toBe(8);
  });
  it("computes Little's law", () => {
    expect(littlesLaw(200, 0.05)).toBeCloseTo(10);
  });
});

describe("scheduleRuns", () => {
  it("fixed rate keeps the grid and starts late, never overlapping, after a long run", () => {
    const runs = scheduleRuns("fixedRate", 1000, [300, 2500, 300, 300, 300], 6000);
    expect(runs.map((r) => r.start)).toEqual([0, 1000, 3500, 3800, 4100, 5000]);
    for (let i = 1; i < runs.length; i++) expect(runs[i].start).toBeGreaterThanOrEqual(runs[i - 1].end);
  });
  it("fixed delay waits the delay after each run ends", () => {
    const runs = scheduleRuns("fixedDelay", 1000, [300, 2500, 300], 6000);
    expect(runs.map((r) => r.start)).toEqual([0, 1300, 4800]);
  });
  it("stops for good after a run throws", () => {
    const runs = scheduleRuns("fixedRate", 1000, [300], 10_000, 2);
    expect(runs).toHaveLength(3);
    expect(runs[2].failed).toBe(true);
  });
});
