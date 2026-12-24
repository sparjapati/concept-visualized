import { describe, expect, it } from "vitest";
import {
  CONDITIONS,
  DEFAULT_SETUP,
  MODES,
  conditionsFor,
  demoSetup,
  dumpExcerpt,
  findLockCycle,
  initialSim,
  runTicks,
  step,
  threadState,
  waitForGraph,
  type Mode,
  type SimState,
} from "@/lib/sim/java-deadlock";

const run = (mode: Mode, ticks: number, setup = DEFAULT_SETUP, seed = 1) => runTicks(initialSim(mode, setup, seed), ticks);
const totalProgress = (sim: SimState) => sim.threads.reduce((sum, t) => sum + t.progress, 0);

describe("initial state", () => {
  it("opposite order gives the threads lock pairs that form a ring", () => {
    const sim = initialSim("opposite", { ...DEFAULT_SETUP, threads: 3 }, 1);
    expect(sim.threads.map((t) => `${t.first}${t.second}`)).toEqual(["AB", "BC", "CA"]);
  });

  it("global order sorts every thread's pair, so the last thread takes A before C", () => {
    const sim = initialSim("ordered", { ...DEFAULT_SETUP, threads: 3 }, 1);
    expect(sim.threads.map((t) => `${t.first}${t.second}`)).toEqual(["AB", "BC", "AC"]);
  });

  it("two threads use two locks", () => {
    const sim = initialSim("opposite", DEFAULT_SETUP, 1);
    expect(sim.threads.map((t) => `${t.first}${t.second}`)).toEqual(["AB", "BA"]);
    expect(sim.lockIds).toEqual(["A", "B"]);
  });
});

describe("manual interleaving", () => {
  it("T1 takes A, T2 takes B, then each blocks on the other's lock: a cycle and BLOCKED threads", () => {
    let sim = initialSim("opposite", DEFAULT_SETUP, 1);
    // Skip the thinking phase so both stand at their first lock.
    sim = { ...sim, threads: sim.threads.map((t) => ({ ...t, pc: "first" as const, thinkLeft: 0 })) };
    sim = step(sim, "T1"); // T1 locks A
    sim = step(sim, "T2"); // T2 locks B
    expect(sim.locks).toEqual({ A: "T1", B: "T2" });
    sim = step(sim, "T1"); // T1 wants B: blocked
    expect(sim.outcome).toBe("running");
    sim = step(sim, "T2"); // T2 wants A: cycle
    expect(sim.outcome).toBe("deadlock");
    expect(sim.cycle).toEqual(["T1", "B", "T2", "A"]);
    expect(sim.threads.map((t) => threadState(sim, t))).toEqual(["BLOCKED", "BLOCKED"]);
  });

  it("running one thread through its whole transfer first avoids the deadlock", () => {
    let sim = initialSim("opposite", DEFAULT_SETUP, 1);
    sim = { ...sim, threads: sim.threads.map((t) => ({ ...t, pc: "first" as const, thinkLeft: 0 })) };
    for (let i = 0; i < 4; i++) sim = step(sim, "T1"); // lock A, lock B, move, release
    expect(sim.threads[0].progress).toBe(1);
    expect(sim.locks).toEqual({ A: null, B: null });
    expect(sim.outcome).toBe("running");
  });

  it("a blocked thread cannot be stepped while its lock is held", () => {
    let sim = initialSim("opposite", DEFAULT_SETUP, 1);
    sim = { ...sim, threads: sim.threads.map((t) => ({ ...t, pc: "first" as const, thinkLeft: 0 })) };
    sim = step(sim, "T1");
    sim = step(sim, "T2");
    sim = step(sim, "T1"); // T1 blocks on B
    const before = sim;
    sim = step(sim, "T1");
    expect(sim.tick).toBe(before.tick);
    expect(sim.threads).toEqual(before.threads);
  });
});

describe("opposite order", () => {
  it("deadlocks under play for every seed tried, sooner or later", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = run("opposite", 400, DEFAULT_SETUP, seed);
      expect(sim.outcome, `seed ${seed}`).toBe("deadlock");
      expect(sim.cycle.length).toBe(4);
    }
  });

  it("three threads can deadlock in a three-way cycle, but only under some schedules", () => {
    const outcomes = Array.from({ length: 20 }, (_, i) => run("opposite", 600, { ...DEFAULT_SETUP, threads: 3 }, i + 1));
    const deadlocked = outcomes.filter((s) => s.outcome === "deadlock");
    expect(deadlocked.length).toBeGreaterThan(0);
    expect(deadlocked.length).toBeLessThan(outcomes.length);
    for (const s of deadlocked) expect(s.cycle).toEqual(["T1", "B", "T2", "C", "T3", "A"]);
  });

  it("the dump excerpt names the HotSpot report and each thread's wait", () => {
    const sim = run("opposite", 400, DEFAULT_SETUP, 1);
    const text = dumpExcerpt(sim);
    expect(text).toContain("Found one Java-level deadlock:");
    expect(text).toContain("waiting to lock monitor");
    expect(text).toContain('which is held by "T2"');
    expect(text).toContain("Found 1 deadlock.");
  });

  it("the deadlock is deterministic for a seed", () => {
    const a = run("opposite", 400, DEFAULT_SETUP, 7);
    const b = run("opposite", 400, DEFAULT_SETUP, 7);
    expect(a.tick).toBe(b.tick);
    expect(a.cycle).toEqual(b.cycle);
  });
});

describe("global lock order", () => {
  it.each([2, 3] as const)("never deadlocks and keeps making progress with %i threads", (threads) => {
    for (let seed = 1; seed <= 10; seed++) {
      const sim = run("ordered", 400, { ...DEFAULT_SETUP, threads }, seed);
      expect(sim.outcome).toBe("running");
      expect(findLockCycle(sim)).toEqual([]);
      for (const t of sim.threads) expect(t.progress).toBeGreaterThan(0);
    }
  });
});

describe("tryLock with back-off", () => {
  it("fixed back-off livelocks: retries climb, nothing completes, and the state repeats", () => {
    const sim = run("tryFixed", 200);
    expect(sim.outcome).toBe("livelock");
    expect(totalProgress(sim)).toBe(0);
    expect(sim.threads.every((t) => t.retries > 0)).toBe(true);
  });

  it("fixed back-off livelocks with three threads too", () => {
    const sim = run("tryFixed", 200, { ...DEFAULT_SETUP, threads: 3 });
    expect(sim.outcome).toBe("livelock");
    expect(totalProgress(sim)).toBe(0);
  });

  it("randomised back-off makes progress for every seed and never deadlocks", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = run("tryRandom", 300, DEFAULT_SETUP, seed);
      expect(sim.outcome, `seed ${seed}`).toBe("running");
      expect(totalProgress(sim), `seed ${seed}`).toBeGreaterThan(3);
    }
  });

  it("no thread ever holds a lock while blocked, so there is never a cycle", () => {
    let sim = initialSim("tryRandom", { ...DEFAULT_SETUP, threads: 3 }, 3);
    for (let i = 0; i < 300; i++) {
      sim = step(sim);
      for (const t of sim.threads) {
        if (t.waitingFor) expect(Object.values(sim.locks).filter((o) => o === t.id)).toEqual([]);
      }
      expect(findLockCycle(sim)).toEqual([]);
    }
  });

  it("a thread that backs off is TIMED_WAITING (sleeping)", () => {
    let sim = initialSim("tryFixed", DEFAULT_SETUP, 1);
    let seen = false;
    for (let i = 0; i < 30 && !seen; i++) {
      sim = step(sim);
      seen = sim.threads.some((t) => threadState(sim, t) === "TIMED_WAITING");
    }
    expect(seen).toBe(true);
  });

  it("the dump for a livelock has no deadlock report", () => {
    const sim = run("tryFixed", 200);
    expect(dumpExcerpt(sim)).not.toContain("Found one Java-level deadlock");
  });
});

describe("thread-starvation deadlock in a pool", () => {
  it.each([1, 2])("a pool of %i deadlocks when outer tasks wait on inner tasks in the same pool", (poolSize) => {
    const sim = run("pool", 50, { ...DEFAULT_SETUP, poolSize });
    expect(sim.outcome).toBe("deadlock");
    expect(sim.outerDone).toBe(0);
    expect(sim.workers.every((w) => w.task !== null)).toBe(true);
    expect(sim.queues.main.length).toBeGreaterThan(0);
  });

  it("a pool of 3 has a spare worker for the inner tasks, so both jobs finish", () => {
    const sim = run("pool", 50, { ...DEFAULT_SETUP, poolSize: 3 });
    expect(sim.outcome).toBe("done");
    expect(sim.outerDone).toBe(2);
  });

  it("a separate pool for the inner tasks fixes it at any size", () => {
    for (const poolSize of [1, 2, 3]) {
      const sim = run("pool", 50, { ...DEFAULT_SETUP, poolSize, separatePool: true });
      expect(sim.outcome).toBe("done");
      expect(sim.outerDone).toBe(2);
    }
  });

  it("the JVM's detector can't see it: the excerpt shows parked workers and no deadlock report", () => {
    const sim = run("pool", 50, { ...DEFAULT_SETUP, poolSize: 2 });
    const text = dumpExcerpt(sim);
    expect(text).not.toContain("Found one Java-level deadlock");
    expect(text).toContain("WAITING (parking)");
    expect(text).toContain("parking to wait for  <0x");
    expect(text).toContain("a java.util.concurrent.FutureTask");
  });

  it("the wait-for graph marks a cycle through the pool", () => {
    const sim = run("pool", 50, { ...DEFAULT_SETUP, poolSize: 1 });
    const g = waitForGraph(sim);
    expect(g.nodes.map((n) => n.id)).toContain("pool");
    expect(g.edges.filter((e) => e.inCycle).length).toBeGreaterThanOrEqual(3);
  });
});

describe("wait-for graph", () => {
  it("has holds and waits edges and highlights the cycle", () => {
    const sim = run("opposite", 400);
    const g = waitForGraph(sim);
    expect(g.edges.some((e) => e.kind === "holds" && e.inCycle)).toBe(true);
    expect(g.edges.some((e) => e.kind === "waits" && e.inCycle)).toBe(true);
    expect(g.nodes.filter((n) => n.kind === "thread").every((n) => n.inCycle)).toBe(true);
  });

  it("has no cycle edges under a global order", () => {
    const g = waitForGraph(run("ordered", 50));
    expect(g.edges.some((e) => e.inCycle)).toBe(false);
  });
});

describe("Coffman conditions per mode", () => {
  it("all four hold for opposite order; each fix breaks one", () => {
    expect(CONDITIONS).toHaveLength(4);
    expect(Object.values(conditionsFor("opposite")).every(Boolean)).toBe(true);
    expect(conditionsFor("ordered").circularWait).toBe(false);
    expect(conditionsFor("tryRandom").holdAndWait).toBe(false);
    expect(conditionsFor("pool").circularWait).toBe(true);
  });
});

describe("demo setups", () => {
  it.each(MODES)("%s demo reaches its outcome within 60 ticks", (mode) => {
    const demo = demoSetup(mode);
    const sim = runTicks(initialSim(mode, demo.setup, demo.seed), 60);
    const expected: Record<Mode, string> = {
      opposite: "deadlock",
      ordered: "running",
      tryFixed: "livelock",
      tryRandom: "running",
      pool: "deadlock",
    };
    expect(sim.outcome).toBe(expected[mode]);
    if (mode === "opposite") expect(sim.tick).toBeGreaterThan(4);
  });
});
