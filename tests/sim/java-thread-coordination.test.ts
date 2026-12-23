import { describe, expect, it } from "vitest";
import {
  BUSY_CONFIG,
  DEFAULT_CONFIG,
  WORK_STEPS,
  MODES,
  canRun,
  demoSeed,
  initialSim,
  run,
  spuriousWakeup,
  step,
  type BufferConfig,
  type Mode,
  type SimState,
} from "@/lib/sim/java-thread-coordination";
import {
  SEM_THREADS,
  extraRelease,
  initialSemaphore,
  runSemaphore,
  semaphoreTick,
  throughput,
} from "@/lib/sim/java-thread-coordination";

const cfg = (over: Partial<BufferConfig> = {}): BufferConfig => ({ ...DEFAULT_CONFIG, ...over });

/** Runs a fixed list of picks (thread ids), failing if any pick isn't runnable. */
function script(sim: SimState, picks: string[]): SimState {
  return picks.reduce((s, id) => {
    const t = s.threads.find((x) => x.id === id);
    if (!t || !canRun(s, t)) throw new Error(`${id} cannot run at step ${s.steps}`);
    return step(s, id);
  }, sim);
}

describe("bounded buffer: basic mechanics", () => {
  it("starts with an empty buffer, a free lock and every thread ready to lock", () => {
    const s = initialSim("condition", cfg(), 1);
    expect(s.buffer).toEqual([]);
    expect(s.lockOwner).toBeNull();
    expect(s.threads.map((t) => t.id)).toEqual(["P1", "P2", "C1", "C2"]);
    expect(s.threads.every((t) => t.status === "ready" && t.pc === "acquire")).toBe(true);
  });

  it("a consumer that finds the buffer empty waits and releases the lock", () => {
    const s = script(initialSim("condition", cfg(), 1), ["C1"]);
    const c1 = s.threads.find((t) => t.id === "C1")!;
    expect(c1.status).toBe("waiting");
    expect(c1.waitOn).toBe("notEmpty");
    expect(s.lockOwner).toBeNull();
  });

  it("monitor modes share one wait set", () => {
    const s = script(initialSim("notifyAll", cfg(), 1), ["C1"]);
    expect(s.threads.find((t) => t.id === "C1")!.waitOn).toBe("monitor");
  });

  it("trying to lock a held lock blocks the thread", () => {
    const s = script(initialSim("condition", cfg(), 1), ["P1", "P2"]);
    expect(s.lockOwner).toBe("P1");
    const p2 = s.threads.find((t) => t.id === "P2")!;
    expect(p2.status).toBe("blocked");
    expect(canRun(s, p2)).toBe(false);
  });

  it("a put signals notEmpty and wakes only a consumer", () => {
    // C1 waits, P1 locks, P1 puts + signals + unlocks.
    const s = script(initialSim("condition", cfg(), 1), ["C1", "P1", "P1"]);
    expect(s.buffer.length).toBe(1);
    const c1 = s.threads.find((t) => t.id === "C1")!;
    expect(c1.status).toBe("blocked");
    expect(c1.wokenBy).toBe("signal");
    expect(s.wakeups).toBe(1);
  });

  it("the buffer never exceeds its capacity and items are consumed in order (correct modes)", () => {
    for (const mode of ["notifyAll", "condition", "queue"] as Mode[]) {
      for (let seed = 1; seed <= 20; seed++) {
        let s = initialSim(mode, cfg({ producers: 3, consumers: 2, capacity: 2 }), seed);
        let lastTaken = 0;
        for (let i = 0; i < 300; i++) {
          const before = s.consumed;
          s = step(s);
          expect(s.buffer.length).toBeLessThanOrEqual(2);
          if (s.consumed > before) {
            expect(s.lastTaken!).toBeGreaterThan(lastTaken);
            lastTaken = s.lastTaken!;
          }
        }
        expect(s.outcome).toBe("running");
        expect(s.consumed).toBeGreaterThan(10);
      }
    }
  });

  it("is deterministic for a seed", () => {
    const a = run(initialSim("notifyAll", cfg(), 7), 100);
    const b = run(initialSim("notifyAll", cfg(), 7), 100);
    expect(a).toEqual(b);
  });
});

describe("the broken variants", () => {
  it("if + notifyAll: two woken consumers, the second takes from an empty buffer", () => {
    // C1 and C2 wait; P1 puts one item and notifyAll wakes both; C1 takes it; C2 doesn't re-check.
    const s = script(initialSim("if", cfg(), 1), ["C1", "C2", "P1", "P1", "C1", "C1", "C2", "C2"]);
    expect(s.outcome).toBe("broken");
    expect(s.event.kind).toBe("error");
    expect(s.event.thread).toBe("C2");
  });

  it("while + notify(): a wrong-kind wakeup leaves every thread waiting", () => {
    const c = cfg({ capacity: 1 });
    // P1 fills, P2 and P1 wait on full; C1 takes and notify wakes P2 (longest waiter);
    // C1 and C2 then wait on empty; P2 puts and notify wakes P1 (a producer!);
    // P2 waits on full; P1 re-checks, full, waits. Nobody is left to notify.
    const s = script(initialSim("notify", c, 1), [
      "P1", "P1", // P1 locks, puts (no one waiting), unlocks
      "P2", // full → waits
      "P1", "P1", // P1 works, then locks: full → waits
      "C1", "C1", // C1 locks; takes, notify() wakes P2
      "C1", "C1", "C1", "C1", // C1 uses its item (3 steps), locks: empty → waits
      "C2", // empty → waits
      "P2", "P2", // P2 reacquires (full? no, empty) → puts; notify wakes P1 (longest)
      "P2", "P2", // P2 works, locks: full → waits
      "P1", // P1 reacquires, full → waits again
    ]);
    expect(s.threads.every((t) => t.status === "waiting")).toBe(true);
    const after = step(s);
    expect(after.outcome).toBe("stalled");
    expect(after.wasted).toBeGreaterThan(0);
  });

  it("while + notifyAll never breaks but wastes wakeups", () => {
    let wasted = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = run(initialSim("notifyAll", cfg({ producers: 3, consumers: 3 }), seed), 300);
      expect(s.outcome).toBe("running");
      wasted += s.wasted;
    }
    expect(wasted).toBeGreaterThan(0);
  });

  it("Condition wastes fewer wakeups than notifyAll over the same seeds", () => {
    let all = 0;
    let cond = 0;
    for (let seed = 1; seed <= 30; seed++) {
      all += run(initialSim("notifyAll", cfg({ producers: 3, consumers: 3 }), seed), 300).wasted;
      cond += run(initialSim("condition", cfg({ producers: 3, consumers: 3 }), seed), 300).wasted;
    }
    expect(cond).toBeLessThan(all);
  });

  it("a spurious wakeup breaks `if` but is harmless with `while`", () => {
    const waitingC1 = (mode: Mode) => script(initialSim(mode, cfg(), 1), ["C1"]);
    const broken = script(spuriousWakeup(waitingC1("if")), ["C1", "C1"]);
    expect(broken.outcome).toBe("broken");
    const fine = script(spuriousWakeup(waitingC1("notifyAll")), ["C1"]);
    expect(fine.outcome).toBe("running");
    expect(fine.threads.find((t) => t.id === "C1")!.status).toBe("waiting");
    expect(fine.wasted).toBe(1);
  });

  it("stops stepping once broken or stalled", () => {
    const s = script(initialSim("if", cfg(), 1), ["C1", "C2", "P1", "P1", "C1", "C1", "C2", "C2"]);
    expect(step(s)).toBe(s);
  });

  it("finds a demo seed that reaches each mode's outcome", () => {
    const broken = demoSeed("if");
    expect(run(initialSim("if", DEFAULT_CONFIG, broken.seed), broken.steps).outcome).toBe("broken");
    const stalled = demoSeed("notify");
    expect(run(initialSim("notify", stalled.config, stalled.seed), stalled.steps).outcome).toBe("stalled");
  });

  it("correct modes demo with more producers than consumers, and Condition wastes less there", () => {
    const all = demoSeed("notifyAll");
    const cond = demoSeed("condition");
    expect(all.config).toEqual(BUSY_CONFIG);
    expect(demoSeed("queue").config).toEqual(BUSY_CONFIG);
    const a = run(initialSim("notifyAll", all.config, all.seed), 300);
    const c = run(initialSim("condition", cond.config, cond.seed), 300);
    expect(c.wasted).toBeLessThan(a.wasted);
    expect(c.wakeups).toBeLessThan(a.wakeups);
  });

  it("a consumer spends WORK_STEPS outside the lock after each take", () => {
    let s = script(initialSim("condition", cfg(), 1), ["P1", "P1", "C1", "C1"]);
    for (let i = 0; i < WORK_STEPS.consumer - 1; i++) s = script(s, ["C1"]);
    expect(s.threads.find((t) => t.id === "C1")!.pc).toBe("work");
    s = script(s, ["C1"]);
    expect(s.threads.find((t) => t.id === "C1")!.pc).toBe("acquire");
  });

  it("lists five modes", () => {
    expect(MODES).toEqual(["if", "notify", "notifyAll", "condition", "queue"]);
  });
});

describe("semaphore", () => {
  it("never lets more than N threads hold a permit", () => {
    for (let n = 1; n <= SEM_THREADS; n++) {
      let s = initialSemaphore(n);
      for (let i = 0; i < 200; i++) {
        s = semaphoreTick(s);
        expect(s.holders.length).toBeLessThanOrEqual(n);
        expect(s.holders.length + s.available).toBe(n);
      }
    }
  });

  it("N = 1 behaves like a mutex: one holder at a time", () => {
    const s = runSemaphore(initialSemaphore(1), 100);
    expect(Math.max(...s.history.map((h) => h.holders))).toBe(1);
  });

  it("throughput grows with N until every thread can hold at once", () => {
    const t = (n: number) => throughput(runSemaphore(initialSemaphore(n), 200));
    expect(t(2)).toBeGreaterThan(t(1));
    expect(t(4)).toBeGreaterThan(t(2));
    expect(t(SEM_THREADS)).toBeGreaterThanOrEqual(t(SEM_THREADS - 1));
  });

  it("waiters are served in FIFO order (a fair semaphore)", () => {
    let s = initialSemaphore(1);
    for (let i = 0; i < 50; i++) s = semaphoreTick(s);
    const order = s.grants;
    // Each grant goes to whoever has waited longest: no thread is granted twice while another waits.
    expect(new Set(order.slice(0, SEM_THREADS)).size).toBe(Math.min(SEM_THREADS, order.length));
  });

  it("an extra release grows the permits beyond the initial count", () => {
    const s = extraRelease(initialSemaphore(2));
    expect(s.permits).toBe(3);
    const after = runSemaphore(s, 100);
    expect(Math.max(...after.history.map((h) => h.holders))).toBe(3);
  });
});
