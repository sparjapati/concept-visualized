import { describe, expect, it } from "vitest";
import {
  CORES,
  DEFAULT_CONFIG,
  MODES,
  PRESETS,
  SHARED,
  STRIP,
  advanceView,
  compareModes,
  initialView,
  makeCost,
  simulate,
  speedup,
  streamThreshold,
  type FjConfig,
  type Run,
} from "@/lib/sim/java-fork-join";

const cfg = (patch: Partial<FjConfig>): FjConfig => ({ ...DEFAULT_CONFIG, ...patch });

/** Replays the run's queue events against real deques and checks every take is legal. */
function checkQueueDiscipline(run: Run) {
  const deques = run.workers.map(() => [] as number[]);
  const shared: number[] = [];
  const q = (i: number) => (i === SHARED ? shared : deques[i]);
  let last = -Infinity;
  for (const e of run.events) {
    expect(e.t).toBeGreaterThanOrEqual(last);
    last = e.t;
    if (e.type === "push") q(e.q).push(e.task);
    if (e.type === "take") {
      const queue = q(e.q);
      if (e.how === "pop") {
        // The owner works LIFO at the top of its own deque.
        expect(e.q).toBe(e.w);
        expect(queue.at(-1)).toBe(e.task);
        queue.pop();
      } else {
        // Thieves, helpers and takers from a shared FIFO queue take the oldest task: the base.
        expect(queue[0]).toBe(e.task);
        queue.shift();
      }
    }
  }
  return { deques, shared };
}

/** Every element index in [0, n) is covered by exactly one executed leaf. */
function checkCoverage(run: Run) {
  const leaves = run.tasks
    .map((t, id) => ({ ...t, id }))
    .filter((t) => t.leaf)
    .sort((a, b) => a.lo - b.lo);
  let at = 0;
  for (const l of leaves) {
    expect(l.lo).toBe(at);
    at = l.hi;
  }
  expect(at).toBe(run.config.n);
  const doneIds = new Set(run.events.filter((e) => e.type === "done").map((e) => (e.type === "done" ? e.task : -1)));
  for (const l of leaves) expect(doneIds.has(l.id)).toBe(true);
}

describe("cost model", () => {
  it("costs one illustrative nanosecond per element when work is even", () => {
    const cost = makeCost(cfg({ n: 1000, uneven: false }));
    expect(cost(0, 1000)).toBeCloseTo(1000);
    expect(cost(250, 500)).toBeCloseTo(250);
  });

  it("makes some regions dearer when uneven, deterministically by seed", () => {
    const a = makeCost(cfg({ n: 64 * 1000, uneven: true }));
    const b = makeCost(cfg({ n: 64 * 1000, uneven: true }));
    const segs = Array.from({ length: 64 }, (_, i) => a(i * 1000, (i + 1) * 1000));
    expect(Math.max(...segs) / Math.min(...segs)).toBeGreaterThan(4);
    expect(b(0, 64 * 1000)).toBeCloseTo(a(0, 64 * 1000));
    // Additive over adjacent ranges.
    expect(a(0, 1500) + a(1500, 5000)).toBeCloseTo(a(0, 5000));
  });
});

describe("single thread", () => {
  it("takes exactly the summed element cost, with speedup 1", () => {
    const run = simulate(cfg({ mode: "single", n: 1000 * 1000 }));
    expect(run.totalNs).toBeCloseTo(1000 * 1000);
    expect(run.seqNs).toBeCloseTo(run.totalNs);
    expect(speedup(run)).toBeCloseTo(1);
  });
});

describe("ForkJoin with work-stealing", () => {
  const run = simulate(cfg({ mode: "forkJoin" }));

  it("splits the array into leaves no bigger than the threshold, covering it once", () => {
    checkCoverage(run);
    for (const t of run.tasks) {
      if (t.leaf) expect(t.hi - t.lo).toBeLessThanOrEqual(DEFAULT_CONFIG.threshold);
      else expect(t.hi - t.lo).toBeGreaterThan(DEFAULT_CONFIG.threshold);
    }
  });

  it("pops its own deque at the top (LIFO) and is stolen from at the base (FIFO)", () => {
    const { deques, shared } = checkQueueDiscipline(run);
    expect(deques.every((d) => d.length === 0)).toBe(true);
    expect(shared.length).toBe(0);
    expect(run.steals).toBeGreaterThan(0);
  });

  it("gets close to linear speedup on 4 workers at a sensible threshold", () => {
    expect(speedup(run)).toBeGreaterThan(3);
    expect(speedup(run)).toBeLessThan(CORES);
    expect(run.deadlock).toBe(false);
  });

  it("is deterministic", () => {
    const again = simulate(cfg({ mode: "forkJoin" }));
    expect(again.totalNs).toBe(run.totalNs);
    expect(again.events.length).toBe(run.events.length);
  });

  it("joins a left half still in its own deque by popping and running it", () => {
    expect(run.events.some((e) => e.type === "take" && e.how === "pop")).toBe(true);
  });
});

describe("presets", () => {
  it("a tiny threshold drowns the work in task overhead: slower than one thread", () => {
    const tiny = simulate({ ...DEFAULT_CONFIG, ...PRESETS.overhead });
    const good = simulate(cfg({ mode: "forkJoin" }));
    expect(tiny.tasks.length).toBeGreaterThan(10 * 1000);
    expect(tiny.totalNs).toBeGreaterThan(3 * good.totalNs);
    expect(speedup(tiny)).toBeLessThan(1);
    checkQueueDiscipline(tiny);
  });

  it("uneven work: stealing keeps every worker busy, a static split leaves some idle", () => {
    const fj = simulate({ ...DEFAULT_CONFIG, ...PRESETS.uneven });
    const stat = simulate({ ...DEFAULT_CONFIG, ...PRESETS.static });
    expect(stat.tasks.length).toBe(CORES);
    expect(speedup(fj)).toBeGreaterThan(3);
    expect(speedup(stat)).toBeLessThan(speedup(fj) - 0.7);
    const idleShare = (r: Run, w: number) => (r.perWorker[w].idle + r.perWorker[w].wait) / r.totalNs;
    expect(Math.max(...stat.workers.map((_, w) => idleShare(stat, w)))).toBeGreaterThan(0.3);
    expect(Math.max(...fj.workers.map((_, w) => idleShare(fj, w)))).toBeLessThan(0.15);
  });

  it("a small input in a parallel stream is slower than a plain loop", () => {
    const run = simulate({ ...DEFAULT_CONFIG, ...PRESETS.small });
    expect(run.totalNs).toBeGreaterThan(run.seqNs);
  });

  it("a blocking call parked on the common pool eats its capacity", () => {
    const blocked = simulate({ ...DEFAULT_CONFIG, ...PRESETS.blocking });
    const free = simulate({ ...DEFAULT_CONFIG, ...PRESETS.blocking, blocking: false });
    expect(blocked.totalNs).toBeGreaterThan(1.4 * free.totalNs);
    expect(blocked.perWorker[0].work).toBe(0);
    expect(blocked.perWorker[1].work).toBe(0);
    expect(blocked.perWorker[0].blocked).toBeCloseTo(blocked.totalNs);
  });

  it("a recursive split in a bounded ThreadPoolExecutor deadlocks: every thread waits on a queued future", () => {
    const run = simulate({ ...DEFAULT_CONFIG, ...PRESETS.deadlock });
    expect(run.deadlock).toBe(true);
    expect(run.events.at(-1)?.type).toBe("deadlock");
  });
});

describe("parallel streams", () => {
  it("pick their own leaf size: about four leaves per common-pool thread", () => {
    expect(streamThreshold(1000)).toBe(Math.floor(1000 / (4 * (CORES - 1))));
    const run = simulate(cfg({ mode: "stream", n: 1000 }));
    expect(run.threshold).toBe(streamThreshold(1000));
    expect(run.tasks.filter((t) => t.leaf).length).toBe(16);
    checkCoverage(run);
    checkQueueDiscipline(run);
  });

  it("run on cores − 1 pool workers plus the calling thread", () => {
    const run = simulate(cfg({ mode: "stream" }));
    expect(run.workers.filter((w) => w.role === "worker").length).toBe(CORES - 1);
    expect(run.workers.at(-1)?.role).toBe("caller");
    expect(speedup(run)).toBeGreaterThan(3);
  });
});

describe("ThreadPoolExecutor modes", () => {
  it("pre-split chunks finish, but a tiny chunk size serialises on the shared queue's lock", () => {
    const fine = simulate(cfg({ mode: "poolChunks", threshold: 100 }));
    const ok = simulate(cfg({ mode: "poolChunks", threshold: 10 * 1000 }));
    checkCoverage(ok);
    checkQueueDiscipline(fine);
    expect(ok.deadlock).toBe(false);
    expect(fine.totalNs).toBeGreaterThan(3 * ok.totalNs);
  });

  it("a recursive split that fits in the pool completes", () => {
    const run = simulate(cfg({ mode: "poolRecursive", n: 10 * 1000, threshold: 10 * 1000 }));
    expect(run.deadlock).toBe(false);
    checkCoverage(run);
  });
});

describe("compareModes and replay", () => {
  it("compares every mode on the same input", () => {
    const rows = compareModes(DEFAULT_CONFIG);
    expect(rows.map((r) => r.mode)).toEqual(MODES);
    expect(rows.find((r) => r.mode === "single")?.speedup).toBeCloseTo(1);
  });

  it("replays to the end with empty deques and the whole array strip coloured", () => {
    const run = simulate(cfg({ mode: "forkJoin" }));
    const v = advanceView(run, initialView(run), run.totalNs);
    expect(v.idx).toBe(run.events.length);
    expect(v.deques.every((d) => d.length === 0)).toBe(true);
    expect(v.strip.length).toBe(STRIP);
    expect(v.strip.every((w) => w >= 0)).toBe(true);
    expect(v.done).toBe(true);
  });

  it("replays part-way without mutating the earlier view", () => {
    const run = simulate(cfg({ mode: "forkJoin" }));
    const v0 = initialView(run);
    const v1 = advanceView(run, v0, run.totalNs / 2);
    expect(v0.idx).toBe(0);
    expect(v1.idx).toBeGreaterThan(0);
    expect(v1.done).toBe(false);
  });
});
