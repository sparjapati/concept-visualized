import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  LOCK_VARIANTS,
  PRESETS,
  TIMING,
  canAcquire,
  compareLocks,
  demoSim,
  initialSim,
  javaState,
  run,
  step,
  throughput,
  type LockConfig,
  type LockSim,
  type SimThread,
} from "@/lib/sim/java-locks";

const cfg = (over: Partial<LockConfig> = {}): LockConfig => ({ ...DEFAULT_CONFIG, ...over });

/** A state with the given holders and queue, for testing the acquisition rules directly. */
function withState(
  config: LockConfig,
  opts: { readHolders?: string[]; writeHolder?: string | null; queue?: string[] },
): LockSim {
  const sim = initialSim(config, 1);
  const queue = opts.queue ?? [];
  const threads: SimThread[] = sim.threads.map((t) =>
    queue.includes(t.id)
      ? { ...t, phase: "wait", want: t.role === "writer" ? "write" : "read", waitedSince: 0 }
      : t,
  );
  return { ...sim, threads, readHolders: opts.readHolders ?? [], writeHolder: opts.writeHolder ?? null, queue };
}

describe("setup", () => {
  it("creates R reader and W writer threads, all thinking, with a free lock", () => {
    const s = initialSim(cfg({ readers: 3, writers: 2 }), 1);
    expect(s.threads.map((t) => t.id)).toEqual(["R1", "R2", "R3", "W1", "W2"]);
    expect(s.threads.every((t) => t.phase === "think")).toBe(true);
    expect(s.writeHolder).toBeNull();
    expect(s.readHolders).toEqual([]);
    expect(s.queue).toEqual([]);
  });

  it("is deterministic for a seed", () => {
    const a = run(initialSim(cfg(), 7), 300);
    const b = run(initialSim(cfg(), 7), 300);
    expect(a.stats).toEqual(b.stats);
    expect(a.queue).toEqual(b.queue);
  });
});

describe("acquisition rules", () => {
  it("synchronized and ReentrantLock are exclusive: a reader can't share with another reader", () => {
    for (const lock of ["synchronized", "reentrant"] as const) {
      const s = withState(cfg({ lock }), { writeHolder: "R1" });
      expect(canAcquire(s, "R2", "read", false)).toBe(false);
    }
  });

  it("a non-fair ReentrantLock lets a newcomer barge past queued threads when it is free", () => {
    const s = withState(cfg({ lock: "reentrant", fair: false }), { queue: ["R2"] });
    expect(canAcquire(s, "R1", "read", false)).toBe(true);
  });

  it("a fair ReentrantLock makes a newcomer queue behind waiting threads", () => {
    const s = withState(cfg({ lock: "reentrant", fair: true }), { queue: ["R2"] });
    expect(canAcquire(s, "R1", "read", false)).toBe(false);
    expect(canAcquire(s, "R2", "read", true)).toBe(true);
  });

  it("a read-write lock lets readers share but keeps writers exclusive", () => {
    const s = withState(cfg({ lock: "rrwl" }), { readHolders: ["R1"] });
    expect(canAcquire(s, "R2", "read", false)).toBe(true);
    expect(canAcquire(s, "W1", "write", false)).toBe(false);
    const w = withState(cfg({ lock: "rrwl" }), { writeHolder: "W1" });
    expect(canAcquire(w, "R1", "read", false)).toBe(false);
  });

  it("non-fair RRWL: a new reader blocks if a writer is first in the queue (the JDK's anti-starvation heuristic)", () => {
    const s = withState(cfg({ lock: "rrwl", fair: false }), { readHolders: ["R1"], queue: ["W1"] });
    expect(canAcquire(s, "R2", "read", false)).toBe(false);
  });

  it("non-fair RRWL: a new reader can still get in if the writer is queued behind other readers", () => {
    const s = withState(cfg({ lock: "rrwl", fair: false, readers: 4 }), { readHolders: ["R1"], queue: ["R3", "W1"] });
    expect(canAcquire(s, "R2", "read", false)).toBe(true);
  });

  it("fair RRWL: a new reader queues whenever anyone is waiting", () => {
    const s = withState(cfg({ lock: "rrwl", fair: true, readers: 4 }), { readHolders: ["R1"], queue: ["R3"] });
    expect(canAcquire(s, "R2", "read", false)).toBe(false);
  });

  it("a reader holding the read lock can never get the write lock (no upgrade)", () => {
    const s = withState(cfg({ lock: "rrwl" }), { readHolders: ["R1"] });
    expect(canAcquire(s, "R1", "write", true)).toBe(false);
  });
});

describe("running", () => {
  it("never has a writer together with any other holder", () => {
    for (const lock of ["synchronized", "reentrant", "rrwl", "stamped"] as const) {
      let s = initialSim(cfg({ lock, readers: 5, writers: 2 }), 3);
      for (let i = 0; i < 400; i++) {
        s = step(s);
        if (s.writeHolder) expect(s.readHolders).toEqual([]);
      }
    }
  });

  it("an exclusive lock never has two holders; RRWL does have concurrent readers", () => {
    let s = initialSim(cfg({ lock: "reentrant", readers: 5, writers: 1 }), 2);
    for (let i = 0; i < 300; i++) {
      s = step(s);
      expect(s.readHolders.length).toBe(0);
    }
    let r = initialSim(cfg({ lock: "rrwl", readers: 5, writers: 1, reads: "long" }), 2);
    let maxReaders = 0;
    for (let i = 0; i < 300; i++) {
      r = step(r);
      maxReaders = Math.max(maxReaders, r.readHolders.length);
    }
    expect(maxReaders).toBeGreaterThan(1);
  });

  it("parked threads report WAITING, threads entering synchronized report BLOCKED, timed waits TIMED_WAITING", () => {
    const sync = run(initialSim(cfg({ lock: "synchronized", readers: 6, writers: 2 }), 1), 50);
    const waiting = sync.threads.find((t) => t.phase === "wait")!;
    expect(javaState(sync, waiting)).toBe("BLOCKED");
    const rl = run(initialSim(cfg({ lock: "reentrant", readers: 6, writers: 2 }), 1), 50);
    expect(javaState(rl, rl.threads.find((t) => t.phase === "wait")!)).toBe("WAITING");
    const timed = run(initialSim(cfg({ lock: "reentrant", readers: 6, writers: 2, timeout: true }), 1), 50);
    const tw = timed.threads.find((t) => t.phase === "wait");
    if (tw) expect(javaState(timed, tw)).toBe("TIMED_WAITING");
  });

  it("timeout mode gives up after the timeout and counts it", () => {
    const s = run(initialSim(cfg({ lock: "reentrant", readers: 6, writers: 3, mix: "write-heavy", timeout: true }), 1), 800);
    expect(s.stats.timeouts).toBeGreaterThan(0);
    expect(s.stats.worstRead).toBeLessThanOrEqual(TIMING.timeoutTicks);
    expect(s.stats.worstWrite).toBeLessThanOrEqual(TIMING.timeoutTicks);
  });

  it("without timeout mode nothing times out", () => {
    const s = run(initialSim(cfg({ lock: "reentrant", readers: 6, writers: 3, mix: "write-heavy" }), 1), 800);
    expect(s.stats.timeouts).toBe(0);
  });

  it("StampedLock readers read optimistically and either validate or fall back to a read lock", () => {
    const s = run(initialSim(cfg({ lock: "stamped", readers: 4, writers: 2, mix: "balanced" }), 1), 1000);
    expect(s.stats.optimisticOk).toBeGreaterThan(0);
    expect(s.stats.optimisticFail).toBeGreaterThan(0);
    expect(s.stats.reads).toBe(s.stats.optimisticOk + s.stats.pessimisticReads);
  });
});

describe("upgrading a read lock deadlocks", () => {
  it("gets stuck with every thread waiting", () => {
    const s = run(initialSim(cfg({ lock: "rrwl", upgrade: true }), 1), 400);
    expect(s.outcome).toBe("deadlock");
    expect(s.threads.every((t) => t.phase === "wait" || t.phase === "woken")).toBe(true);
    expect(s.readHolders).toContain("R1");
  });

  it("with tryLock(timeout) the upgrade times out instead and the system keeps going", () => {
    const s = run(initialSim(cfg({ lock: "rrwl", upgrade: true, timeout: true }), 1), 400);
    expect(s.outcome).toBe("running");
    expect(s.stats.timeouts).toBeGreaterThan(0);
    expect(s.stats.writes).toBeGreaterThan(0);
  });
});

describe("presets show what the page claims", () => {
  const TICKS = 4000;

  it("read-heavy with long reads: a read-write lock reads far more than a mutex", () => {
    const rows = compareLocks(PRESETS.readHeavy.config, 1, TICKS);
    const by = Object.fromEntries(rows.map((r) => [r.variant, r]));
    expect(by["rrwl"].readsPerSec).toBeGreaterThan(by["reentrant"].readsPerSec * 1.5);
    expect(by["rrwl"].readsPerSec).toBeGreaterThan(by["synchronized"].readsPerSec * 1.5);
  });

  it("write-heavy with short reads: a read-write lock is no better than a mutex", () => {
    const rows = compareLocks(PRESETS.writeHeavy.config, 1, TICKS);
    const by = Object.fromEntries(rows.map((r) => [r.variant, r]));
    const total = (v: string) => by[v].readsPerSec + by[v].writesPerSec;
    expect(total("rrwl")).toBeLessThanOrEqual(total("reentrant"));
  });

  it("barging: non-fair gets more done, fair keeps the worst wait lower", () => {
    const rows = compareLocks(PRESETS.barging.config, 1, TICKS);
    const by = Object.fromEntries(rows.map((r) => [r.variant, r]));
    const total = (v: string) => by[v].readsPerSec + by[v].writesPerSec;
    expect(total("reentrant")).toBeGreaterThan(total("reentrant-fair"));
    const worst = (v: string) => Math.max(by[v].worstRead, by[v].worstWrite);
    expect(worst("reentrant-fair")).toBeLessThan(worst("reentrant"));
  });

  it("read-mostly StampedLock: most optimistic reads validate", () => {
    const s = run(initialSim(PRESETS.optimistic.config, 1), TICKS);
    const attempts = s.stats.optimisticOk + s.stats.optimisticFail;
    expect(s.stats.optimisticOk / attempts).toBeGreaterThan(0.8);
  });

  it("every preset's demo starts playable and matches its config", () => {
    for (const key of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
      const s = demoSim(key);
      expect(s.config).toEqual(PRESETS[key].config);
      expect(s.tick).toBe(PRESETS[key].prerun);
    }
  });

  it("compareLocks covers every variant and reports throughput per second of illustrative time", () => {
    const rows = compareLocks(DEFAULT_CONFIG, 1, 500);
    expect(rows.map((r) => r.variant)).toEqual(LOCK_VARIANTS.map((v) => v.key));
    const s = run(initialSim(DEFAULT_CONFIG, 1), 500);
    expect(throughput(s).readsPerSec).toBeCloseTo((s.stats.reads * 1000) / 500);
  });
});
