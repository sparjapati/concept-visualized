import { describe, expect, it } from "vitest";
import {
  INITIAL_LEAVE_STATE,
  decideOnPresence,
  forgetSim,
  isAway,
  nextPresence,
  type LeaveState,
  type Presence,
} from "@/lib/stop-on-leave";

const HERE: Presence = { hidden: false, focused: true };
const TAB_HIDDEN: Presence = { hidden: true, focused: false };
const OTHER_APP: Presence = { hidden: false, focused: false };

const ctx = (running: string[], registered: string[], resumeOnReturn: boolean) => ({ running, registered, resumeOnReturn });

describe("isAway", () => {
  it("is away when the tab is hidden or the window has lost focus", () => {
    expect(isAway(HERE)).toBe(false);
    expect(isAway(TAB_HIDDEN)).toBe(true);
    expect(isAway(OTHER_APP)).toBe(true);
    expect(isAway({ hidden: true, focused: true })).toBe(true);
  });
});

describe("decideOnPresence", () => {
  it("does nothing while the reader stays", () => {
    const d = decideOnPresence(INITIAL_LEAVE_STATE, HERE, ctx(["a"], ["a", "b"], false));
    expect(d).toEqual({ state: INITIAL_LEAVE_STATE, stop: [], resume: [], settle: [] });
  });

  it("stops every running sim when the tab is hidden, and remembers them", () => {
    const d = decideOnPresence(INITIAL_LEAVE_STATE, TAB_HIDDEN, ctx(["a", "c"], ["a", "b", "c"], false));
    expect(d.stop).toEqual(["a", "c"]);
    expect(d.state).toEqual({ away: true, interrupted: ["a", "c"] });
    expect(d.resume).toEqual([]);
  });

  it("stops running sims on a window blur too (switching app while the tab stays visible)", () => {
    const d = decideOnPresence(INITIAL_LEAVE_STATE, OTHER_APP, ctx(["b"], ["a", "b"], true));
    expect(d.stop).toEqual(["b"]);
    expect(d.state.away).toBe(true);
  });

  it("keeps what it stopped across a second leave event (blur then hidden)", () => {
    const blurred = decideOnPresence(INITIAL_LEAVE_STATE, OTHER_APP, ctx(["a"], ["a", "b"], true)).state;
    // By the time the tab hides, "a" is already stopped, so nothing reports as running.
    const d = decideOnPresence(blurred, TAB_HIDDEN, ctx([], ["a", "b"], true));
    expect(d.stop).toEqual([]);
    expect(d.state.interrupted).toEqual(["a"]);
  });

  it("also stops anything that started while away, and remembers it once", () => {
    const away: LeaveState = { away: true, interrupted: ["a"] };
    const d = decideOnPresence(away, TAB_HIDDEN, ctx(["a", "b"], ["a", "b"], true));
    expect(d.stop).toEqual(["a", "b"]);
    expect(d.state.interrupted).toEqual(["a", "b"]);
  });

  it("with the setting off, leaves interrupted sims stopped on return (they only settle)", () => {
    const away: LeaveState = { away: true, interrupted: ["a", "c"] };
    const d = decideOnPresence(away, HERE, ctx([], ["a", "b", "c"], false));
    expect(d.resume).toEqual([]);
    expect(d.settle).toEqual(["a", "c"]);
    expect(d.stop).toEqual([]);
    expect(d.state).toEqual(INITIAL_LEAVE_STATE);
  });

  it("with the setting on, resumes only the sims that were running when the reader left", () => {
    const away: LeaveState = { away: true, interrupted: ["a", "c"] };
    const d = decideOnPresence(away, HERE, ctx([], ["a", "b", "c"], true));
    expect(d.resume).toEqual(["a", "c"]);
    expect(d.settle).toEqual([]);
    expect(d.state).toEqual(INITIAL_LEAVE_STATE);
  });

  it("does not return while the tab is visible again but the window is still unfocused", () => {
    const away: LeaveState = { away: true, interrupted: ["a"] };
    const d = decideOnPresence(away, OTHER_APP, ctx([], ["a"], true));
    expect(d.resume).toEqual([]);
    expect(d.state).toEqual(away);
  });

  it("skips sims that unmounted while away", () => {
    const away: LeaveState = { away: true, interrupted: ["a", "gone"] };
    const d = decideOnPresence(away, HERE, ctx([], ["a"], true));
    expect(d.resume).toEqual(["a"]);
  });
});

describe("forgetSim", () => {
  it("drops an unmounted sim from the interrupted list", () => {
    expect(forgetSim({ away: true, interrupted: ["a", "b"] }, "a")).toEqual({ away: true, interrupted: ["b"] });
  });

  it("returns the same state when the sim was not interrupted", () => {
    const s: LeaveState = { away: true, interrupted: ["b"] };
    expect(forgetSim(s, "a")).toBe(s);
  });
});

describe("nextPresence", () => {
  const fold = (start: Presence, steps: [Parameters<typeof nextPresence>[1], boolean][]) =>
    steps.reduce<Presence[]>((seen, [event, hasFocus]) => [...seen, nextPresence(seen[seen.length - 1], event, hasFocus)], [start]);

  it("tracks a tab switch that blurs first: blur, hidden, visible, focus", () => {
    const seen = fold(HERE, [
      [{ type: "blur" }, false],
      [{ type: "visibility", hidden: true }, false],
      [{ type: "visibility", hidden: false }, false],
      [{ type: "focus" }, true],
    ]);
    expect(seen.map(isAway)).toEqual([false, true, true, true, false]);
    expect(seen[4]).toEqual(HERE);
  });

  it("tracks a tab switch that hides first: hidden, blur, focus, visible", () => {
    const seen = fold(HERE, [
      [{ type: "visibility", hidden: true }, true],
      [{ type: "blur" }, false],
      [{ type: "focus" }, true],
      [{ type: "visibility", hidden: false }, true],
    ]);
    // Focus while still hidden is not a return; only becoming visible again completes it.
    expect(seen.map(isAway)).toEqual([false, true, true, true, false]);
  });

  it("counts a tab that becomes visible with focus as back even without a focus event", () => {
    const away: Presence = { hidden: true, focused: false };
    expect(nextPresence(away, { type: "visibility", hidden: false }, true)).toEqual(HERE);
  });

  it("stays away when the tab becomes visible but the page has no focus", () => {
    const away: Presence = { hidden: true, focused: false };
    expect(nextPresence(away, { type: "visibility", hidden: false }, false)).toEqual(OTHER_APP);
  });
});
