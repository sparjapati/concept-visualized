import { describe, expect, it } from "vitest";
import {
  DEFAULT_CAPACITY,
  DEFAULT_INCOMING,
  MAX_INCOMING,
  MIN_CAPACITY,
  PROXIES,
  averageAllowed,
  dropReducer,
  initialDropState,
  type DropAction,
  type DropSimState,
} from "@/components/sims/probabilistic-drop/state";

function run(state: DropSimState, ...actions: DropAction[]): DropSimState {
  return actions.reduce(dropReducer, state);
}

describe("dropReducer", () => {
  it("starts on the worked example: 1200 RPS against 1000, one second simulated", () => {
    const s = initialDropState();
    expect(s.incoming).toBe(DEFAULT_INCOMING);
    expect(s.capacity).toBe(DEFAULT_CAPACITY);
    expect(DEFAULT_INCOMING).toBe(1200);
    expect(DEFAULT_CAPACITY).toBe(1000);
    expect(s.seconds).toBe(1);
    expect(s.last.ratio).toBeCloseTo(200 / 1200, 10);
    expect(s.last.perProxy).toHaveLength(PROXIES);
    expect(s.totals).toEqual({ incoming: 1200, allowed: s.last.allowed, dropped: s.last.dropped });
  });

  it("under capacity, nothing is dropped", () => {
    const s = run(initialDropState(), { type: "setIncoming", rps: 800 });
    expect(s.last.ratio).toBe(0);
    expect(s.totals.dropped).toBe(0);
  });

  it("changing a rate starts the running average over", () => {
    const s = run(initialDropState(), { type: "run", seconds: 5 }, { type: "setCapacity", rps: 1500 });
    expect(s.seconds).toBe(1);
    expect(s.totals.incoming).toBe(1200);
  });

  it("running more seconds accumulates, and the average converges on capacity", () => {
    const s = run(initialDropState(), { type: "run", seconds: 99 });
    expect(s.seconds).toBe(100);
    expect(s.totals.incoming).toBe(100 * 1200);
    expect(s.totals.allowed + s.totals.dropped).toBe(s.totals.incoming);
    expect(averageAllowed(s)).toBeGreaterThan(985);
    expect(averageAllowed(s)).toBeLessThan(1015);
  });

  it("each second uses fresh random numbers", () => {
    const a = initialDropState();
    const b = run(a, { type: "run", seconds: 1 });
    expect(b.last.perProxy).not.toEqual(a.last.perProxy);
  });

  it("is deterministic: reset gives back the starting picture", () => {
    const s = run(initialDropState(), { type: "setIncoming", rps: 2000 }, { type: "run", seconds: 3 }, { type: "reset" });
    expect(s).toEqual(initialDropState());
  });

  it("clamps rates to the slider ranges", () => {
    const s = run(initialDropState(), { type: "setIncoming", rps: 99_999 }, { type: "setCapacity", rps: -5 });
    expect(s.incoming).toBe(MAX_INCOMING);
    expect(s.capacity).toBe(MIN_CAPACITY);
  });

  it("preset sets both rates at once", () => {
    const s = run(initialDropState(), { type: "preset", incoming: 2000, capacity: 1000 });
    expect(s.last.ratio).toBeCloseTo(0.5, 10);
    expect(s.seconds).toBe(1);
  });
});
