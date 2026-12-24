import { describe, expect, it } from "vitest";
import {
  MARK_TAG,
  SCENARIOS,
  apply,
  availableMoves,
  findDeadlock,
  initialSim,
  monitorOf,
  scenarioFrames,
  type ScenarioId,
  type Sim,
  type SimAction,
} from "@/lib/sim/java-synchronized";
import { initialSyncStore, syncReducer } from "@/components/sims/java-synchronized/state";

const run = (actions: SimAction[], from: Sim = initialSim()) => actions.reduce(apply, from);
const enter = (t: number, ref: string): SimAction => ({ type: "enter", t, ref });
const exit = (t: number): SimAction => ({ type: "exit", t });
const last = (id: ScenarioId) => {
  const frames = scenarioFrames(id);
  return frames[frames.length - 1];
};

describe("the free world", () => {
  it("starts with three RUNNABLE threads and two free, unlocked monitors", () => {
    const sim = initialSim();
    expect(sim.threads.map((t) => t.state)).toEqual(["RUNNABLE", "RUNNABLE", "RUNNABLE"]);
    expect(sim.monitors.map((m) => m.obj)).toEqual(["A", "B"]);
    for (const m of sim.monitors) {
      expect(m).toMatchObject({ owner: null, holds: 0, entry: [], waitSet: [], lock: "unlocked" });
    }
  });

  it("maps the lock states to the mark word's two tag bits", () => {
    expect(MARK_TAG).toEqual({ unlocked: "01", fast: "00", inflated: "10" });
  });
});

describe("entering and leaving", () => {
  it("a free monitor is taken at once and fast-locked (pushed on the owner's lock stack)", () => {
    const sim = apply(initialSim(), enter(0, "A"));
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, holds: 1, lock: "fast" });
    expect(sim.threads[0]).toMatchObject({ state: "RUNNABLE", held: ["A"], lockStack: ["A"] });
  });

  it("two threads on different objects never contend", () => {
    const sim = run([enter(0, "A"), enter(1, "B")]);
    expect(sim.threads.map((t) => t.state)).toEqual(["RUNNABLE", "RUNNABLE", "RUNNABLE"]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, lock: "fast", entry: [] });
    expect(monitorOf(sim, "B")).toMatchObject({ owner: 1, lock: "fast", entry: [] });
  });

  it("a second thread on the same object is BLOCKED in the entry set, and the monitor inflates", () => {
    const sim = run([enter(0, "A"), enter(1, "A")]);
    expect(sim.threads[1]).toMatchObject({ state: "BLOCKED", blockedOn: "A" });
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, holds: 1, entry: [1], lock: "inflated" });
    // Inflation moves the owner's fast-lock entry into the ObjectMonitor.
    expect(sim.threads[0].lockStack).toEqual([]);
  });

  it("leaving a fast-locked monitor with nobody waiting unlocks it (00 → 01)", () => {
    const sim = run([enter(0, "A"), exit(0)]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: null, holds: 0, lock: "unlocked" });
    expect(sim.threads[0]).toMatchObject({ held: [], lockStack: [] });
  });

  it("leaving hands a contended monitor to the longest-blocked thread", () => {
    const sim = run([enter(0, "A"), enter(1, "A"), enter(2, "A"), exit(0)]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 1, holds: 1, entry: [2] });
    expect(sim.threads[1]).toMatchObject({ state: "RUNNABLE", blockedOn: null, held: ["A"] });
    expect(sim.threads[2].state).toBe("BLOCKED");
  });

  it("an inflated monitor stays inflated when idle, until deflation turns it back to unlocked", () => {
    const idle = run([enter(0, "A"), enter(1, "A"), exit(0), exit(1)]);
    expect(monitorOf(idle, "A")).toMatchObject({ owner: null, entry: [], lock: "inflated" });
    const again = apply(idle, enter(2, "A"));
    expect(monitorOf(again, "A")).toMatchObject({ owner: 2, lock: "inflated" });
    const deflated = apply(idle, { type: "deflate" });
    expect(monitorOf(deflated, "A").lock).toBe("unlocked");
  });

  it("deflation leaves a busy monitor alone", () => {
    const busy = run([enter(0, "A"), enter(1, "A")]);
    expect(monitorOf(apply(busy, { type: "deflate" }), "A").lock).toBe("inflated");
  });

  it("a thread can only leave its innermost synchronized block", () => {
    const sim = run([enter(0, "A"), enter(0, "B"), exit(0)]);
    expect(sim.threads[0].held).toEqual(["A"]);
    expect(monitorOf(sim, "B").owner).toBeNull();
    expect(monitorOf(sim, "A").owner).toBe(0);
  });

  it("a thread that is not RUNNABLE can't make calls", () => {
    const blocked = run([enter(0, "A"), enter(1, "A")]);
    const after = apply(blocked, enter(1, "B"));
    expect(after.event?.tone).toBe("error");
    expect(monitorOf(after, "B").owner).toBeNull();
  });
});

describe("reentrancy", () => {
  it("the owner re-enters: hold count 2, still fast-locked with two lock-stack entries", () => {
    const sim = run([enter(0, "A"), enter(0, "A")]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, holds: 2, lock: "fast" });
    expect(sim.threads[0].lockStack).toEqual(["A", "A"]);
  });

  it("releasing once from hold count 2 keeps the lock", () => {
    const sim = run([enter(0, "A"), enter(0, "A"), enter(1, "A"), exit(0)]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, holds: 1, entry: [1] });
    expect(sim.threads[1].state).toBe("BLOCKED");
    const freed = apply(sim, exit(0));
    expect(monitorOf(freed, "A")).toMatchObject({ owner: 1, holds: 1 });
  });

  it("re-entering an object that isn't on top of the lock stack inflates it", () => {
    const sim = run([enter(0, "A"), enter(0, "B"), enter(0, "A")]);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, holds: 2, lock: "inflated" });
    expect(monitorOf(sim, "B").lock).toBe("fast");
    expect(sim.threads[0].lockStack).toEqual(["B"]);
  });
});

describe("wait() and notify()", () => {
  it("wait() without owning the monitor throws IllegalMonitorStateException", () => {
    const sim = apply(initialSim(), { type: "wait", t: 0, obj: "A" });
    expect(sim.event?.error).toBe("IllegalMonitorStateException");
    expect(sim.threads[0].state).toBe("RUNNABLE");
  });

  it("notify() without owning the monitor throws IllegalMonitorStateException", () => {
    const sim = run([enter(0, "A"), { type: "notify", t: 1, obj: "A" }]);
    expect(sim.event?.error).toBe("IllegalMonitorStateException");
  });

  it("wait() inflates, releases every hold on that monitor and joins its wait set", () => {
    const sim = run([enter(0, "A"), enter(0, "A"), { type: "wait", t: 0, obj: "A" }]);
    expect(sim.threads[0]).toMatchObject({ state: "WAITING", waitingOn: "A" });
    expect(monitorOf(sim, "A")).toMatchObject({ owner: null, holds: 0, waitSet: [0], lock: "inflated" });
  });

  it("wait() releases only that monitor: other monitors stay held", () => {
    const sim = run([enter(0, "A"), enter(0, "B"), { type: "wait", t: 0, obj: "B" }, enter(1, "B"), enter(2, "A")]);
    expect(monitorOf(sim, "B").owner).toBe(1);
    expect(monitorOf(sim, "A")).toMatchObject({ owner: 0, entry: [2] });
    expect(sim.threads[2]).toMatchObject({ state: "BLOCKED", blockedOn: "A" });
  });

  it("notify() moves a waiter to the entry set (BLOCKED, re-locking); it gets its hold count back", () => {
    const waiting = run([enter(0, "A"), enter(0, "A"), { type: "wait", t: 0, obj: "A" }, enter(1, "A")]);
    const notified = apply(waiting, { type: "notify", t: 1, obj: "A" });
    expect(notified.threads[0]).toMatchObject({ state: "BLOCKED", blockedOn: "A", reason: "relock", waitingOn: null });
    expect(monitorOf(notified, "A")).toMatchObject({ owner: 1, waitSet: [], entry: [0] });
    const back = apply(notified, exit(1));
    expect(monitorOf(back, "A")).toMatchObject({ owner: 0, holds: 2 });
    expect(back.threads[0].state).toBe("RUNNABLE");
  });

  it("notify() on a fast-locked monitor returns without inflating: nobody can be waiting", () => {
    const sim = run([enter(0, "A"), { type: "notify", t: 0, obj: "A" }]);
    expect(monitorOf(sim, "A").lock).toBe("fast");
    expect(sim.event?.error).toBeUndefined();
  });
});

describe("deadlock detection", () => {
  it("finds the cycle when two threads take A and B in opposite orders", () => {
    const sim = run([enter(0, "A"), enter(1, "B"), enter(0, "B"), enter(1, "A")]);
    expect(findDeadlock(sim)?.sort()).toEqual([0, 1]);
    expect(sim.event?.deadlock?.sort()).toEqual([0, 1]);
  });

  it("is null when there is only contention", () => {
    expect(findDeadlock(run([enter(0, "A"), enter(1, "A")]))).toBeNull();
  });
});

describe("available moves", () => {
  it("offers entering each reference, and re-entering for the owner", () => {
    const sim = apply(initialSim(), enter(0, "A"));
    const labels = availableMoves(sim, 0).map((m) => m.id);
    expect(labels).toContain("enter-A");
    expect(labels).toContain("exit");
    expect(labels).toContain("wait-A");
    expect(labels).toContain("notify-A");
    expect(labels).not.toContain("wait-B");
    expect(availableMoves(sim, 0).find((m) => m.id === "enter-A")?.label).toMatch(/re-enter/);
  });

  it("offers nothing to a BLOCKED or WAITING thread", () => {
    const sim = run([enter(0, "A"), enter(1, "A")]);
    expect(availableMoves(sim, 1)).toEqual([]);
  });
});

describe("presets", () => {
  it("every preset is deterministic and replays without errors", () => {
    for (const s of SCENARIOS) {
      const a = scenarioFrames(s.id);
      const b = scenarioFrames(s.id);
      expect(a).toEqual(b);
      expect(a.length).toBe(s.steps.length + 1);
      for (const f of a) expect(f.event?.error).toBeUndefined();
    }
  });

  it("different objects: nobody is ever BLOCKED and nothing inflates", () => {
    for (const f of scenarioFrames("different")) {
      expect(f.threads.every((t) => t.state === "RUNNABLE")).toBe(true);
      expect(f.monitors.every((m) => m.lock !== "inflated")).toBe(true);
    }
  });

  it("same object: the others queue, get it in turn, and the idle monitor is deflated at the end", () => {
    const frames = scenarioFrames("contend");
    expect(frames.some((f) => f.monitors[0].entry.length === 2)).toBe(true);
    const end = frames[frames.length - 1];
    expect(monitorOf(end, "A")).toMatchObject({ owner: null, lock: "unlocked" });
  });

  it("reentrancy: one release from hold count 2 still holds the lock", () => {
    const frames = scenarioFrames("reentrant");
    expect(frames.some((f) => monitorOf(f, "A").holds === 2 && monitorOf(f, "A").lock === "fast")).toBe(true);
    expect(frames.some((f) => monitorOf(f, "A").holds === 1 && monitorOf(f, "A").owner === 0 && f.threads[1].state === "BLOCKED")).toBe(
      true,
    );
    expect(monitorOf(last("reentrant"), "A").owner).toBe(1);
  });

  it("string literal: two references in unrelated classes are one monitor, so they contend", () => {
    const frames = scenarioFrames("stringLiteral");
    const world = frames[0].world;
    expect(world.refs.length).toBe(2);
    expect(new Set(world.refs.map((r) => r.obj)).size).toBe(1);
    expect(frames.some((f) => f.threads[1].state === "BLOCKED")).toBe(true);
  });

  it("wait releases only that monitor: the waiter still blocks others on its outer lock", () => {
    const frames = scenarioFrames("waitReleases");
    expect(
      frames.some((f) => f.threads[0].state === "WAITING" && monitorOf(f, "A").owner === 0 && f.threads[2].state === "BLOCKED"),
    ).toBe(true);
    const end = last("waitReleases");
    expect(monitorOf(end, "A").owner).toBe(2);
    expect(end.threads[0]).toMatchObject({ state: "RUNNABLE", held: [] });
  });
});

describe("store", () => {
  it("a move made on an earlier frame branches from it, as free play", () => {
    let s = syncReducer(initialSyncStore(), { type: "scenario", id: "contend", play: false });
    s = syncReducer(s, { type: "setStep", step: 1 });
    s = syncReducer(s, { type: "act", action: enter(1, "B") });
    expect(s.variant).toBe("free");
    expect(s.frames.length).toBe(3);
    expect(monitorOf(s.frames[2], "B").owner).toBe(1);
  });

  it("reset returns to the free world", () => {
    let s = syncReducer(initialSyncStore(), { type: "scenario", id: "stringLiteral" });
    s = syncReducer(s, { type: "reset" });
    expect(s.frames[0].world.id).toBe("free");
    expect(s.playing).toBe(false);
  });
});
