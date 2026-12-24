import { describe, expect, it } from "vitest";
import {
  COUNTER_MODES,
  MAX_THREADS,
  NCPU,
  PER_THREAD,
  abaFrames,
  callSum,
  expectedTotal,
  initialCounter,
  lostUpdates,
  runCounter,
  stepCounter,
  throughputCurve,
  total,
  type CounterMode,
  type CounterState,
} from "@/lib/sim/java-atomics";

const SEEDS = [1, 2, 3, 4, 5];
const CORRECT: CounterMode[] = ["synchronized", "atomic", "adder"];

/** Steps until finished, checking invariants after every round. */
function runChecked(s: CounterState): CounterState {
  let cur = s;
  for (let i = 0; i < 5000 && !cur.finished; i++) {
    cur = stepCounter(cur);
    expect(lostUpdates(cur)).toBeGreaterThanOrEqual(0);
    if (cur.mode === "synchronized") {
      const inside = cur.threads.filter((t) => ["read", "compute", "write", "unlock"].includes(t.pc) && t.status !== "done");
      expect(inside.every((t) => t.id === cur.lockOwner)).toBe(true);
    }
  }
  expect(cur.finished).toBe(true);
  return cur;
}

describe("counter race: setup", () => {
  it("starts every thread at its first step with the counter at zero", () => {
    const s = initialCounter("atomic", 4, 1);
    expect(s.threads).toHaveLength(4);
    expect(s.threads.every((t) => t.pc === "read" && t.done === 0)).toBe(true);
    expect(total(s)).toBe(0);
    expect(expectedTotal(s)).toBe(4 * PER_THREAD);
    expect(initialCounter("synchronized", 2, 1).threads[0].pc).toBe("lock");
  });

  it("clamps the thread count to 1…MAX_THREADS", () => {
    expect(initialCounter("plain", 0, 1).threads).toHaveLength(1);
    expect(initialCounter("plain", 99, 1).threads).toHaveLength(MAX_THREADS);
  });

  it("is deterministic for a seed", () => {
    const a = runCounter(initialCounter("atomic", 6, 7));
    const b = runCounter(initialCounter("atomic", 6, 7));
    expect(a).toEqual(b);
  });
});

describe("counter race: plain and volatile lose updates", () => {
  it("one thread never loses an update", () => {
    for (const mode of ["plain", "volatile"] as const) {
      const s = runChecked(initialCounter(mode, 1, 1));
      expect(total(s)).toBe(PER_THREAD);
      expect(lostUpdates(s)).toBe(0);
    }
  });

  it("many threads racing on read-compute-write lose updates", () => {
    for (const seed of SEEDS) {
      const s = runChecked(initialCounter("plain", 8, seed));
      expect(total(s)).toBeLessThan(expectedTotal(s));
      expect(lostUpdates(s)).toBe(expectedTotal(s) - total(s));
    }
  });

  it("volatile changes nothing about the race: the same schedule loses the same updates", () => {
    for (const seed of SEEDS) {
      const p = runCounter(initialCounter("plain", 5, seed));
      const v = runCounter(initialCounter("volatile", 5, seed));
      expect(total(v)).toBe(total(p));
      expect(v.round).toBe(p.round);
    }
  });

  it("flags the write that overwrote another thread's update", () => {
    let s = initialCounter("plain", 4, 2);
    let sawLost = false;
    while (!s.finished) {
      s = stepCounter(s);
      if (s.threads.some((t) => t.note?.kind === "lost")) sawLost = true;
    }
    expect(sawLost).toBe(true);
  });
});

describe("counter race: synchronized, AtomicLong and LongAdder are exact", () => {
  it("reach the expected total for every thread count", () => {
    for (const mode of CORRECT) {
      for (let t = 1; t <= MAX_THREADS; t++) {
        for (const seed of [1, 2, 3]) {
          const s = runChecked(initialCounter(mode, t, seed));
          expect(total(s), `${mode} T=${t} seed=${seed}`).toBe(t * PER_THREAD);
          expect(lostUpdates(s)).toBe(0);
        }
      }
    }
  });

  it("synchronized parks contending threads and pays a wake-up for each; the lock-free modes never park", () => {
    const sync = runCounter(initialCounter("synchronized", 4, 1));
    expect(sync.parks).toBeGreaterThan(0);
    expect(sync.wakes).toBeGreaterThan(0);
    expect(sync.casFailures).toBe(0);
    for (const mode of ["atomic", "adder"] as const) {
      const s = runCounter(initialCounter(mode, 4, 1));
      expect(s.parks).toBe(0);
      expect(s.wakes).toBe(0);
    }
    expect(runCounter(initialCounter("synchronized", 1, 1)).parks).toBe(0);
  });

  it("a lone thread's CAS never fails; contending threads' CASes do, and each failure is a retry", () => {
    expect(runCounter(initialCounter("atomic", 1, 1)).casFailures).toBe(0);
    for (const seed of SEEDS) {
      const s = runCounter(initialCounter("atomic", 6, seed));
      expect(s.casFailures).toBeGreaterThan(0);
      expect(s.casAttempts).toBe(s.casFailures + expectedTotal(s));
    }
  });

  it("a failed CAS sends the thread back to re-read the value", () => {
    let s = initialCounter("atomic", 4, 3);
    while (!s.finished) {
      s = stepCounter(s);
      for (const t of s.threads) if (t.note?.kind === "cas-fail") expect(t.pc).toBe("read");
    }
  });
});

describe("LongAdder: cells", () => {
  it("one thread only ever touches base", () => {
    const s = runCounter(initialCounter("adder", 1, 1));
    expect(s.cells).toBeNull();
    expect(s.base).toBe(PER_THREAD);
  });

  it("contention on base creates a power-of-two table, capped at the CPU count", () => {
    for (const seed of SEEDS) {
      const s = runCounter(initialCounter("adder", 8, seed));
      expect(s.cells).not.toBeNull();
      const n = s.cells!.length;
      expect(n & (n - 1)).toBe(0);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(NCPU);
      expect(total(s)).toBe(s.base + s.cells!.reduce<number>((a, c) => a + (c ?? 0), 0));
    }
  });

  it("fails far fewer CASes than AtomicLong under the same contention", () => {
    let adder = 0;
    let atomic = 0;
    for (const seed of SEEDS) {
      adder += runCounter(initialCounter("adder", 8, seed)).casFailures;
      atomic += runCounter(initialCounter("atomic", 8, seed)).casFailures;
    }
    expect(adder).toBeLessThan(atomic / 2);
  });

  it("sum() walks base then each cell while updates continue, so it may miss some: never an atomic snapshot", () => {
    let s = initialCounter("adder", 8, 4);
    for (let i = 0; i < 25; i++) s = stepCounter(s);
    s = callSum(s);
    expect(s.sumReader).not.toBeNull();
    const startTotal = total(s);
    while (s.sumReader) s = stepCounter(s);
    const r = s.lastSum!;
    expect(r.atStart).toBe(startTotal);
    expect(r.value).toBeGreaterThanOrEqual(r.atStart);
    expect(r.value).toBeLessThanOrEqual(r.atEnd);
    expect(r.atEnd).toBe(total(s));
  });

  it("callSum does nothing outside LongAdder mode or while a sum is running", () => {
    const s = initialCounter("atomic", 4, 1);
    expect(callSum(s)).toBe(s);
    const a = callSum(initialCounter("adder", 4, 1));
    expect(callSum(a)).toBe(a);
  });
});

describe("illustrative cost model", () => {
  it("LongAdder scales with threads, AtomicLong flattens and wastes retries, synchronized drops under contention", () => {
    const c = throughputCurve();
    const at = (mode: CounterMode, t: number) => c.find((p) => p.mode === mode && p.threads === t)!;
    expect(at("adder", 8).perRound).toBeGreaterThan(at("atomic", 8).perRound);
    expect(at("atomic", 8).perRound).toBeGreaterThan(at("synchronized", 8).perRound);
    expect(at("adder", 8).perRound).toBeGreaterThan(at("adder", 1).perRound * 3);
    expect(at("synchronized", 8).perRound).toBeLessThan(at("synchronized", 1).perRound);
    expect(at("atomic", 8).failuresPerOp).toBeGreaterThan(at("atomic", 2).failuresPerOp);
    expect(c.every((p) => COUNTER_MODES.includes(p.mode))).toBe(true);
  });
});

describe("ABA on a lock-free stack", () => {
  it("with a plain AtomicReference, T1's stale CAS succeeds and corrupts the stack", () => {
    const frames = abaFrames("reference");
    expect(frames[0].chain).toEqual(["A", "B", "C"]);
    const last = frames[frames.length - 1];
    expect(last.outcome).toBe("corrupt");
    expect(last.top).toBe("B");
    expect(last.chain).toEqual(["B"]);
    expect(last.lost).toEqual(["C"]);
    expect(frames.some((f) => f.actor === "T1" && f.cas === "ok" && f.text.includes("A"))).toBe(true);
  });

  it("with AtomicStampedReference, the stale CAS fails on the stamp and the retry pops correctly", () => {
    const frames = abaFrames("stamped");
    const fail = frames.find((f) => f.actor === "T1" && f.cas === "fail");
    expect(fail).toBeDefined();
    expect(fail!.top).toBe("A");
    const last = frames[frames.length - 1];
    expect(last.outcome).toBe("ok");
    expect(last.chain).toEqual(["C"]);
    expect(last.lost).toEqual([]);
    expect(last.stamp).toBe(4);
  });

  it("both variants run the same interleaving up to T1's CAS", () => {
    const r = abaFrames("reference");
    const s = abaFrames("stamped");
    for (let i = 0; i < 5; i++) expect(s[i].chain).toEqual(r[i].chain);
  });
});
