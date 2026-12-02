import { describe, expect, it } from "vitest";
import { TICK_MS } from "@/lib/sim/load-balancing";
import {
  DEFAULT_SETTINGS,
  MAX_FRAME_MS,
  MAX_RATE,
  MIN_RATE,
  initialLbSimState,
  lbSimReducer,
  type LbSimAction,
  type LbSimState,
} from "@/components/sims/load-balancing/state";

function run(state: LbSimState, ...actions: LbSimAction[]): LbSimState {
  return actions.reduce(lbSimReducer, state);
}

/** Ticks in frame-sized steps for `ms` of simulated time. */
function advance(state: LbSimState, ms: number): LbSimState {
  for (let left = ms; left > 0; left -= 50) state = lbSimReducer(state, { type: "tick", dtMs: Math.min(50, left) });
  return state;
}

describe("lbSimReducer", () => {
  it("starts paused on the default settings, and ignores ticks until started", () => {
    const s = initialLbSimState();
    expect(s.running).toBe(false);
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(lbSimReducer(s, { type: "tick", dtMs: 100 })).toBe(s);
  });

  it("steps the balancer once per TICK_MS of frame time, carrying the remainder", () => {
    let s = run(initialLbSimState(), { type: "setRunning", on: true });
    s = lbSimReducer(s, { type: "tick", dtMs: TICK_MS * 1.5 });
    expect(s.lb.now).toBe(TICK_MS);
    expect(s.carryMs).toBeCloseTo(TICK_MS / 2, 6);
    s = lbSimReducer(s, { type: "tick", dtMs: TICK_MS / 2 });
    expect(s.lb.now).toBe(2 * TICK_MS);
  });

  it("caps a long frame, so returning to a hidden tab does not replay a backlog", () => {
    const s = lbSimReducer(run(initialLbSimState(), { type: "setRunning", on: true }), { type: "tick", dtMs: 60 * 1000 });
    expect(s.lb.now).toBeLessThanOrEqual(MAX_FRAME_MS);
  });

  it("switching algorithm, fleet or mix starts a fresh run on the same arrivals", () => {
    let s = advance(run(initialLbSimState(), { type: "setRunning", on: true }), 5 * 1000);
    expect(s.lb.totalSent).toBeGreaterThan(0);
    s = lbSimReducer(s, { type: "setAlgorithm", algorithm: "p2c" });
    expect(s.lb.now).toBe(0);
    expect(s.lb.config.algorithm).toBe("p2c");
    expect(s.running).toBe(true);
    expect(lbSimReducer(s, { type: "setFleet", fleet: "failing" }).lb.servers[2].failing).toBe(true);
    expect(lbSimReducer(s, { type: "setMix", mix: "hot-client" }).lb.config.mix).toBe("hot-client");
  });

  it("changes rate and outlier detection in place, keeping the run", () => {
    const s = advance(run(initialLbSimState(), { type: "setRunning", on: true }), 2 * 1000);
    const faster = lbSimReducer(s, { type: "setRate", perSec: 10 });
    expect(faster.lb.now).toBe(s.lb.now);
    expect(faster.lb.config.ratePerSec).toBe(10);
    expect(lbSimReducer(s, { type: "setRate", perSec: 99 }).settings.ratePerSec).toBe(MAX_RATE);
    expect(lbSimReducer(s, { type: "setRate", perSec: 0 }).settings.ratePerSec).toBe(MIN_RATE);
    expect(lbSimReducer(s, { type: "setOutlierDetection", on: true }).lb.config.outlierDetection).toBe(true);
  });

  it("a preset starts a fresh run from the defaults plus what the paragraph sets", () => {
    const s = advance(run(initialLbSimState(), { type: "setRunning", on: true }, { type: "setRate", perSec: 12 }), 2 * 1000);
    const p = lbSimReducer(s, { type: "preset", settings: { algorithm: "least-connections", fleet: "slow-node" } });
    expect(p.running).toBe(true);
    expect(p.lb.now).toBe(0);
    expect(p.settings).toEqual({ ...DEFAULT_SETTINGS, algorithm: "least-connections", fleet: "slow-node" });
  });

  it("reset keeps the settings and starts over", () => {
    const s = advance(run(initialLbSimState(), { type: "setRunning", on: true }), 2 * 1000);
    const r = lbSimReducer(s, { type: "reset" });
    expect(r.lb.now).toBe(0);
    expect(r.settings).toEqual(s.settings);
  });
});
