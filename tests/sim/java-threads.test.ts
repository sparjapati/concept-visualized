import { describe, expect, it } from "vitest";
import {
  EDGES,
  SCENARIOS,
  THREAD_NAMES,
  apply,
  availableMoves,
  dump,
  initialSim,
  scenarioFrames,
  type Sim,
  type SimAction,
} from "@/lib/sim/java-threads";
import { initialThreadsStore, threadsReducer } from "@/components/sims/java-threads/state";

const run = (actions: SimAction[], from: Sim = initialSim()) => actions.reduce(apply, from);
const started = () => run([{ type: "start", t: 0 }, { type: "start", t: 1 }, { type: "start", t: 2 }]);
const st = (sim: Sim, t: number) => sim.threads[t].state;

describe("start()", () => {
  it("moves NEW to RUNNABLE", () => {
    const sim = apply(initialSim(), { type: "start", t: 0 });
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.event?.transitions).toEqual([{ thread: 0, from: "NEW", to: "RUNNABLE" }]);
  });

  it("throws IllegalThreadStateException the second time, and changes nothing", () => {
    const once = apply(initialSim(), { type: "start", t: 0 });
    const twice = apply(once, { type: "start", t: 0 });
    expect(twice.event?.error).toBe("IllegalThreadStateException");
    expect(twice.threads).toEqual(once.threads);
  });

  it("also refuses to restart a TERMINATED thread", () => {
    const sim = run([{ type: "start", t: 0 }, { type: "finish", t: 0 }, { type: "start", t: 0 }]);
    expect(st(sim, 0)).toBe("TERMINATED");
    expect(sim.event?.error).toBe("IllegalThreadStateException");
  });
});

describe("only a RUNNABLE thread runs code", () => {
  it("refuses a call from a NEW thread", () => {
    const sim = apply(initialSim(), { type: "sleep", t: 0, seconds: 2 });
    expect(st(sim, 0)).toBe("NEW");
    expect(sim.event?.tone).toBe("error");
  });
});

describe("synchronized: BLOCKED is waiting for a monitor", () => {
  it("lets the first thread in and blocks the second", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }], started());
    expect(sim.monitor.owner).toBe(0);
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(st(sim, 1)).toBe("BLOCKED");
    expect(sim.threads[1].wait).toBe("monitorEnter");
    expect(sim.monitor.entry).toEqual([1]);
  });

  it("hands the monitor to a blocked thread on exit", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }, { type: "exit", t: 0 }], started());
    expect(sim.monitor.owner).toBe(1);
    expect(st(sim, 1)).toBe("RUNNABLE");
    expect(sim.event?.transitions).toContainEqual({ thread: 1, from: "BLOCKED", to: "RUNNABLE" });
  });

  it("treats a second enter by the owner as reentrant", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 0 }], started());
    expect(sim.monitor.owner).toBe(0);
    expect(sim.monitor.entry).toEqual([]);
  });

  it("releases the monitor when the owner finishes", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }, { type: "finish", t: 0 }], started());
    expect(st(sim, 0)).toBe("TERMINATED");
    expect(sim.monitor.owner).toBe(1);
  });
});

describe("wait() and notify()", () => {
  it("wait() without owning the monitor throws IllegalMonitorStateException", () => {
    const before = started();
    const sim = apply(before, { type: "wait", t: 0 });
    expect(sim.event?.error).toBe("IllegalMonitorStateException");
    expect(sim.threads).toEqual(before.threads);
  });

  it("notify() without owning the monitor throws too", () => {
    expect(apply(started(), { type: "notify", t: 0 }).event?.error).toBe("IllegalMonitorStateException");
  });

  it("wait() releases the monitor, joins the wait set and is WAITING", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }, { type: "wait", t: 0 }], started());
    expect(st(sim, 0)).toBe("WAITING");
    expect(sim.threads[0].wait).toBe("objectWait");
    expect(sim.monitor.waitSet).toEqual([0]);
    expect(sim.monitor.owner).toBe(1);
    expect(st(sim, 1)).toBe("RUNNABLE");
  });

  it("notify() moves the waiter to BLOCKED (re-lock) while the notifier keeps the monitor", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "wait", t: 0 }, { type: "enter", t: 1 }, { type: "notify", t: 1 }], started());
    expect(st(sim, 0)).toBe("BLOCKED");
    expect(sim.threads[0].wait).toBe("relock");
    expect(sim.monitor.owner).toBe(1);
    expect(sim.event?.transitions).toEqual([{ thread: 0, from: "WAITING", to: "BLOCKED" }]);
    const after = apply(sim, { type: "exit", t: 1 });
    expect(after.monitor.owner).toBe(0);
    expect(st(after, 0)).toBe("RUNNABLE");
  });

  it("a notify() with nobody waiting is lost", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "notify", t: 0 }], started());
    expect(sim.event?.transitions).toEqual([]);
    expect(sim.event?.text).toMatch(/lost/);
  });

  it("notifyAll() wakes every waiter", () => {
    const sim = run(
      [
        { type: "enter", t: 0 },
        { type: "wait", t: 0 },
        { type: "enter", t: 1 },
        { type: "wait", t: 1 },
        { type: "enter", t: 2 },
        { type: "notify", t: 2, all: true },
      ],
      started(),
    );
    expect(st(sim, 0)).toBe("BLOCKED");
    expect(st(sim, 1)).toBe("BLOCKED");
    expect(sim.monitor.waitSet).toEqual([]);
    expect(sim.monitor.entry).toEqual([0, 1]);
  });

  it("wait(timeout) is TIMED_WAITING and re-locks when the time is up", () => {
    let sim = run([{ type: "enter", t: 0 }, { type: "wait", t: 0, timeout: 2 }], started());
    expect(st(sim, 0)).toBe("TIMED_WAITING");
    expect(sim.threads[0].wait).toBe("objectWaitTimed");
    sim = apply(sim, { type: "advance", seconds: 1 });
    expect(st(sim, 0)).toBe("TIMED_WAITING");
    sim = apply(sim, { type: "advance", seconds: 1 });
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.monitor.owner).toBe(0);
  });

  it("a timed-out waiter is BLOCKED if someone else holds the monitor", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "wait", t: 0, timeout: 1 }, { type: "enter", t: 1 }, { type: "advance", seconds: 1 }], started());
    expect(st(sim, 0)).toBe("BLOCKED");
    expect(sim.event?.transitions).toContainEqual({ thread: 0, from: "TIMED_WAITING", to: "BLOCKED" });
  });
});

describe("sleep()", () => {
  it("is TIMED_WAITING (sleeping) and keeps the monitor", () => {
    let sim = run([{ type: "enter", t: 0 }, { type: "sleep", t: 0, seconds: 2 }, { type: "enter", t: 1 }], started());
    expect(st(sim, 0)).toBe("TIMED_WAITING");
    expect(sim.monitor.owner).toBe(0);
    expect(st(sim, 1)).toBe("BLOCKED");
    sim = apply(sim, { type: "advance", seconds: 2 });
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.monitor.owner).toBe(0);
  });
});

describe("join()", () => {
  it("is WAITING until the target terminates", () => {
    let sim = apply(started(), { type: "join", t: 1, target: 0 });
    expect(st(sim, 1)).toBe("WAITING");
    expect(sim.threads[1].wait).toBe("join");
    sim = apply(sim, { type: "finish", t: 0 });
    expect(st(sim, 1)).toBe("RUNNABLE");
    expect(sim.event?.transitions).toContainEqual({ thread: 1, from: "WAITING", to: "RUNNABLE" });
  });

  it("returns at once when the target was never started", () => {
    const sim = run([{ type: "start", t: 0 }, { type: "join", t: 0, target: 1 }]);
    expect(st(sim, 0)).toBe("RUNNABLE");
  });

  it("returns at once when the target has terminated", () => {
    const sim = run([{ type: "finish", t: 0 }, { type: "join", t: 1, target: 0 }], started());
    expect(st(sim, 1)).toBe("RUNNABLE");
  });
});

describe("LockSupport.park / unpark", () => {
  it("park is WAITING (parking) until unpark", () => {
    let sim = apply(started(), { type: "park", t: 0 });
    expect(st(sim, 0)).toBe("WAITING");
    expect(sim.threads[0].wait).toBe("parked");
    sim = apply(sim, { type: "unpark", t: 0 });
    expect(st(sim, 0)).toBe("RUNNABLE");
  });

  it("an unpark before park leaves a permit, so park returns at once", () => {
    const sim = run([{ type: "unpark", t: 0 }, { type: "park", t: 0 }], started());
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.threads[0].permit).toBe(false);
  });
});

describe("interrupt()", () => {
  it("wakes a sleeper with InterruptedException and clears the flag", () => {
    const sim = run([{ type: "sleep", t: 0, seconds: 5 }, { type: "interrupt", t: 0 }], started());
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.threads[0].interrupted).toBe(false);
    expect(sim.event?.error).toBe("InterruptedException");
  });

  it("does nothing to a thread BLOCKED entering synchronized, except set the flag", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }, { type: "interrupt", t: 1 }], started());
    expect(st(sim, 1)).toBe("BLOCKED");
    expect(sim.threads[1].interrupted).toBe(true);
  });

  it("returns a parked thread with the flag still set", () => {
    const sim = run([{ type: "park", t: 0 }, { type: "interrupt", t: 0 }], started());
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.threads[0].interrupted).toBe(true);
  });

  it("makes a waiter re-acquire the monitor before it throws", () => {
    let sim = run([{ type: "enter", t: 0 }, { type: "wait", t: 0 }, { type: "enter", t: 1 }, { type: "interrupt", t: 0 }], started());
    expect(st(sim, 0)).toBe("BLOCKED");
    expect(sim.threads[0].wait).toBe("relock");
    sim = apply(sim, { type: "exit", t: 1 });
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.monitor.owner).toBe(0);
    expect(sim.threads[0].interrupted).toBe(false);
    expect(sim.event?.error).toBe("InterruptedException");
  });

  it("makes the next sleep() throw at once when the flag is already set", () => {
    const sim = run([{ type: "interrupt", t: 0 }, { type: "sleep", t: 0, seconds: 2 }], started());
    expect(st(sim, 0)).toBe("RUNNABLE");
    expect(sim.event?.error).toBe("InterruptedException");
    expect(sim.threads[0].interrupted).toBe(false);
  });
});

describe("transitions follow the Thread.State diagram", () => {
  it("every transition in every scenario is a known edge", () => {
    const edges = new Set(EDGES.map((e) => `${e.from}>${e.to}`));
    for (const s of SCENARIOS) {
      for (const frame of scenarioFrames(s.id)) {
        for (const tr of frame.event?.transitions ?? []) expect(edges.has(`${tr.from}>${tr.to}`)).toBe(true);
      }
    }
  });

  it("every move offered in a random walk produces only known edges", () => {
    const edges = new Set(EDGES.map((e) => `${e.from}>${e.to}`));
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let sim = initialSim();
    for (let i = 0; i < 2000; i++) {
      if (rand() < 0.15) sim = apply(sim, { type: "advance", seconds: 1 });
      const t = Math.floor(rand() * 3);
      const moves = availableMoves(sim, t);
      if (moves.length === 0) continue;
      sim = apply(sim, moves[Math.floor(rand() * moves.length)].action);
      for (const tr of sim.event?.transitions ?? []) expect(edges.has(`${tr.from}>${tr.to}`)).toBe(true);
      // Invariants: the owner is RUNNABLE or (TIMED_)WAITING with the monitor kept, never BLOCKED.
      if (sim.monitor.owner !== null) expect(st(sim, sim.monitor.owner)).not.toBe("BLOCKED");
      for (const b of sim.monitor.entry) expect(st(sim, b)).toBe("BLOCKED");
      if (sim.threads.every((th) => th.state === "TERMINATED")) sim = initialSim();
    }
  });

  it("scenarios are deterministic and start with an intro", () => {
    for (const s of SCENARIOS) {
      expect(scenarioFrames(s.id)).toEqual(scenarioFrames(s.id));
      expect(scenarioFrames(s.id)[0].event?.text).toBe(s.intro);
    }
  });
});

describe("the thread dump", () => {
  it("prints the state lines jstack prints", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "enter", t: 1 }, { type: "sleep", t: 0, seconds: 2 }, { type: "park", t: 2 }], started());
    const text = dump(sim).map((d) => d.lines.join("\n"));
    expect(text[0]).toContain("java.lang.Thread.State: TIMED_WAITING (sleeping)");
    expect(text[0]).toContain("- locked <");
    expect(text[1]).toContain("java.lang.Thread.State: BLOCKED (on object monitor)");
    expect(text[1]).toContain("- waiting to lock <");
    expect(text[2]).toContain("java.lang.Thread.State: WAITING (parking)");
    expect(text[0]).toContain(`"${THREAD_NAMES[0]}"`);
  });

  it("shows a notified waiter as waiting to re-lock", () => {
    const sim = run([{ type: "enter", t: 0 }, { type: "wait", t: 0 }, { type: "enter", t: 1 }, { type: "notify", t: 1 }], started());
    expect(dump(sim)[0].lines.join("\n")).toContain("- waiting to re-lock in wait() <");
  });

  it("leaves out threads that aren't alive", () => {
    const d = dump(initialSim());
    expect(d.every((x) => !x.live)).toBe(true);
  });
});

describe("the store", () => {
  it("appends a frame per move, and a move after scrubbing back branches", () => {
    let s = initialThreadsStore();
    s = threadsReducer(s, { type: "act", action: { type: "start", t: 0 } });
    s = threadsReducer(s, { type: "act", action: { type: "start", t: 1 } });
    expect(s.frames).toHaveLength(3);
    expect(s.step).toBe(2);
    s = threadsReducer(s, { type: "setStep", step: 1 });
    s = threadsReducer(s, { type: "act", action: { type: "start", t: 2 } });
    expect(s.frames).toHaveLength(3);
    expect(st(s.frames[2], 1)).toBe("NEW");
    expect(st(s.frames[2], 2)).toBe("RUNNABLE");
  });

  it("loads a scenario and plays it, then a move branches into free play", () => {
    let s = threadsReducer(initialThreadsStore(), { type: "scenario", id: "contention" });
    expect(s.variant).toBe("contention");
    expect(s.playing).toBe(true);
    expect(s.step).toBe(0);
    s = threadsReducer(s, { type: "act", action: { type: "advance", seconds: 1 } });
    expect(s.variant).toBe("free");
    expect(s.playing).toBe(false);
    expect(s.frames).toHaveLength(2);
  });

  it("advances through a scenario and stops at the end", () => {
    let s = threadsReducer(initialThreadsStore(), { type: "scenario", id: "lifecycle" });
    for (let i = 0; i < 50; i++) s = threadsReducer(s, { type: "advance" });
    expect(s.step).toBe(s.frames.length - 1);
    expect(s.playing).toBe(false);
  });
});
