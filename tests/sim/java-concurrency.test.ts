import { describe, expect, it } from "vitest";
import {
  backlogAfter,
  canStep,
  cpuUtilisation,
  deadlockStatus,
  enumerate,
  enumerateDeadlock,
  expectedFinal,
  findDeadlockSchedule,
  hasCycle,
  initWorld,
  isBlocked,
  lostUpdateSchedule,
  optimalPoolSize,
  poolThroughput,
  randomSchedule,
  replay,
  replayDeadlock,
  step,
  threadsInFlight,
  verdictOf,
  virtualThroughput,
  waitFor,
  type ThreadId,
} from "@/lib/sim/java-concurrency";

const A = 0 as const;
const B = 1 as const;

describe("count++ with no protection", () => {
  it("loses an update when both threads read before either writes", () => {
    const w = replay("plain", 1, [A, B, A, B, A, B]);
    expect(w.shared).toBe(1);
    expect(verdictOf(w)).toBe("lost-update");
    expect(w.events.map((e) => e.text)[0]).toBe("A reads count = 0");
  });

  it("is correct only when one thread runs all three steps before the other starts", () => {
    expect(verdictOf(replay("plain", 1, [A, A, A, B, B, B]))).toBe("correct");
    const e = enumerate("plain", 1);
    expect(e.schedules).toBe(20); // C(6,3) interleavings
    expect(e.outcomes).toEqual([
      { final: 2, schedules: 2 },
      { final: 1, schedules: 18 },
    ]);
  });

  it("is no better with volatile: visibility is not atomicity", () => {
    expect(enumerate("volatile", 1)).toEqual(enumerate("plain", 1));
  });

  it("can lose several updates with two increments each", () => {
    const e = enumerate("plain", 2);
    expect(e.schedules).toBe(924); // C(12,6)
    expect(e.outcomes.map((o) => o.final)).toEqual([4, 3, 2]);
    expect(e.outcomes[0].schedules).toBe(6);
  });

  it("finds a losing schedule that alternates the threads", () => {
    expect(lostUpdateSchedule("plain", 1)).toEqual([A, B, A, B, A, B]);
  });
});

describe("synchronized", () => {
  it("blocks the second thread until the lock is released", () => {
    let w = step(initWorld("synchronized", 1), A);
    expect(w.lockOwner).toBe(A);
    expect(isBlocked(w, B)).toBe(true);
    expect(canStep(w, B)).toBe(false);
    expect(step(w, B)).toBe(w);
    w = [A, A, A, A].reduce((x, t) => step(x, t as ThreadId), w);
    expect(w.lockOwner).toBeNull();
    expect(canStep(w, B)).toBe(true);
  });

  it("only ever leaves the full count, in just two schedules", () => {
    expect(enumerate("synchronized", 1)).toMatchObject({ schedules: 2, outcomes: [{ final: 2, schedules: 2 }] });
    expect(enumerate("synchronized", 2).outcomes.map((o) => o.final)).toEqual([4]);
    expect(lostUpdateSchedule("synchronized", 1)).toBeNull();
  });
});

describe("AtomicInteger (CAS)", () => {
  it("never loses an update, but retries whenever the other thread got in between", () => {
    const e = enumerate("atomic", 1);
    expect(e.outcomes).toEqual([{ final: 2, schedules: 20 }]);
    expect(e.casRetrySchedules).toBe(18); // exactly the schedules that lose updates without it
    expect(enumerate("atomic", 2).outcomes.map((o) => o.final)).toEqual([4]);
  });

  it("makes the slower thread's CAS fail and go round again", () => {
    const w = replay("atomic", 1, [A, B, A, B, A]);
    expect(w.shared).toBe(1);
    const failed = step(w, B);
    expect(failed.casFailures).toBe(1);
    expect(failed.events.at(-1)?.text).toContain("CAS fails");
    expect(failed.threads[B].pc).toBe(0);
  });
});

describe("tryLock", () => {
  it("never corrupts the count, but declines work when the lock is busy", () => {
    const w = replay("trylock", 1, [A, B, A, A, A, A]);
    expect(w.skipped).toBe(1);
    expect(w.shared).toBe(1);
    expect(verdictOf(w)).toBe("skipped");
    expect(verdictOf(replay("trylock", 1, [A, A, A, A, A, B, B, B, B, B]))).toBe("correct");
  });
});

describe("schedules", () => {
  it("random schedules are reproducible and always finish", () => {
    for (const mode of ["plain", "synchronized", "atomic", "trylock"] as const) {
      const s = randomSchedule(mode, 2, 7);
      expect(s).toEqual(randomSchedule(mode, 2, 7));
      expect(verdictOf(replay(mode, 2, s))).not.toBeNull();
    }
    expect(randomSchedule("plain", 1, 1)).not.toEqual(randomSchedule("plain", 1, 2));
  });

  it("expects two increments per count", () => {
    expect(expectedFinal(3)).toBe(6);
  });
});

describe("deadlock", () => {
  it("opposite lock order can deadlock: A holds X waiting for Y, B holds Y waiting for X", () => {
    const schedule = findDeadlockSchedule("opposite");
    expect(schedule).toEqual([A, B]);
    const w = replayDeadlock("opposite", schedule as ThreadId[]);
    expect(deadlockStatus(w)).toBe("deadlock");
    expect(hasCycle(w)).toBe(true);
    expect(waitFor(w)).toEqual([
      { waiter: A, lock: "Y", holder: B },
      { waiter: B, lock: "X", holder: A },
    ]);
  });

  it("deadlocks in some schedules but not others", () => {
    expect(enumerateDeadlock("opposite")).toEqual({ schedules: 6, finished: 4, deadlocked: 2, backedOff: 0 });
  });

  it("a single global lock order can never deadlock", () => {
    expect(enumerateDeadlock("same")).toMatchObject({ deadlocked: 0, finished: 2 });
    expect(findDeadlockSchedule("same")).toBeNull();
  });

  it("tryLock with a timeout breaks the cycle by backing off", () => {
    const e = enumerateDeadlock("trylock");
    expect(e.deadlocked).toBe(0);
    expect(e.backedOff).toBeGreaterThan(0);
    const w = replayDeadlock("trylock", [A, B, B]);
    expect(w.backedOff[B]).toBe(true);
    expect(w.owner).toEqual({ X: A, Y: null });
  });
});

describe("executor sizing", () => {
  const io = { cores: 8, waitMs: 90, computeMs: 10 };
  const cpu = { cores: 8, waitMs: 0, computeMs: 10 };

  it("sizes a pool as cores × (1 + wait/compute)", () => {
    expect(optimalPoolSize(io)).toBe(80);
    expect(optimalPoolSize(cpu)).toBe(8);
    expect(optimalPoolSize(io, 0.5)).toBe(40);
  });

  it("is limited by threads below the optimum and by cores above it", () => {
    expect(poolThroughput(40, io)).toBe(400); // 40 / 100 ms
    expect(poolThroughput(80, io)).toBe(800); // 8 cores / 10 ms
    expect(poolThroughput(500, io)).toBe(800);
    expect(poolThroughput(64, cpu)).toBe(800);
  });

  it("virtual threads reach the CPU limit with one thread per task", () => {
    expect(virtualThroughput(io)).toBe(800);
    expect(threadsInFlight(800, io)).toBe(80);
    expect(cpuUtilisation(400, io)).toBeCloseTo(0.5);
    expect(cpuUtilisation(10_000, io)).toBe(1);
  });

  it("grows an unbounded queue silently, and a bounded one rejects the overflow", () => {
    expect(backlogAfter(1000, 800, 60, null)).toEqual({ queued: 12_000, rejected: 0 });
    expect(backlogAfter(1000, 800, 60, 500)).toEqual({ queued: 500, rejected: 11_500 });
    expect(backlogAfter(700, 800, 60, null)).toEqual({ queued: 0, rejected: 0 });
  });
});
