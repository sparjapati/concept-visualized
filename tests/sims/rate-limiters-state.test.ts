import { describe, expect, it } from "vitest";
import { simulateControlLoop } from "@/lib/sim/probabilistic-drop";
import {
  CONTROL_LOOP_CAPACITY,
  SPIKE_TRAFFIC,
  BURST_SIZE,
  LIMIT,
  MAX_TICK_MS,
  VIEW_MS,
  WINDOW_MS,
  LEAK_CAPACITY,
  LEAK_PER_SEC,
  initialLeakyState,
  initialLimiterState,
  isLeakyActive,
  isLimiterActive,
  leakyReducer,
  limiterReducer,
  type LimiterSimState,
  type LimiterAction,
} from "@/components/sims/rate-limiters/state";

function run(state: LimiterSimState, ...actions: LimiterAction[]): LimiterSimState {
  return actions.reduce(limiterReducer, state);
}

/** Ticks in MAX_TICK_MS steps for `ms` of simulated time. */
function advance(state: LimiterSimState, ms: number): LimiterSimState {
  for (let left = ms; left > 0; left -= MAX_TICK_MS) {
    state = limiterReducer(state, { type: "tick", dtMs: Math.min(MAX_TICK_MS, left) });
  }
  return state;
}

describe("limiterReducer", () => {
  it("sends one request through every lane", () => {
    const s = run(initialLimiterState(), { type: "send", count: 1 });
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0].results).toEqual({ token: true, fixed: true, sliding: true });
    expect(s.totals.token).toEqual({ allowed: 1, rejected: 0 });
  });

  it("a burst from fresh lets the limit through on every lane and stacks its dots", () => {
    const s = run(initialLimiterState(), { type: "send", count: BURST_SIZE });
    expect(s.summary?.allowed).toEqual({ token: LIMIT, fixed: LIMIT, sliding: LIMIT });
    expect(s.summary?.sent).toBe(BURST_SIZE);
    expect(s.requests.map((r) => r.stack)).toEqual([...Array(BURST_SIZE).keys()]);
  });

  it("caps a long tick, so returning to a hidden tab does not replay a backlog", () => {
    const streaming = run(initialLimiterState(), { type: "setRate", perSec: 10 }, { type: "setStreaming", on: true });
    const s = limiterReducer(streaming, { type: "tick", dtMs: 30_000 });
    expect(s.now - streaming.now).toBe(MAX_TICK_MS);
    expect(s.requests.length).toBeLessThanOrEqual(2);
  });

  it("does nothing on tick while paused", () => {
    const paused = run(initialLimiterState(), { type: "setRunning", on: false });
    expect(limiterReducer(paused, { type: "tick", dtMs: 50 })).toBe(paused);
  });

  it("a steady stream under the limit is always allowed", () => {
    let s = run(initialLimiterState(), { type: "setRate", perSec: 2 }, { type: "setStreaming", on: true });
    s = advance(s, 5000);
    expect(s.totals.token.allowed).toBeGreaterThanOrEqual(10);
    for (const lane of ["token", "fixed", "sliding"] as const) expect(s.totals[lane].rejected).toBe(0);
  });

  it("a steady stream over the limit gets rejections on every lane", () => {
    let s = run(initialLimiterState(), { type: "setRate", perSec: 8 }, { type: "setStreaming", on: true });
    s = advance(s, 6000);
    for (const lane of ["token", "fixed", "sliding"] as const) expect(s.totals[lane].rejected).toBeGreaterThan(0);
  });

  it("hitting the window boundary lets fixed window pass double the limit, but not the others", () => {
    let s = run(initialLimiterState(), { type: "send", count: 3 }, { type: "boundary" });
    expect(s.requests).toHaveLength(0);
    expect(s.running).toBe(true);
    s = advance(s, 3 * WINDOW_MS);
    expect(s.summary?.sent).toBe(2 * LIMIT);
    expect(s.summary?.allowed).toEqual({ token: LIMIT, fixed: 2 * LIMIT, sliding: LIMIT + 1 });
    // The two halves straddle a fixed-window boundary.
    const times = [...new Set(s.requests.map((r) => r.t))];
    expect(times).toHaveLength(2);
    expect(Math.floor(times[0] / WINDOW_MS)).toBe(Math.floor(times[1] / WINDOW_MS) - 1);
  });

  it("a new send starts a new summary and later boundary halves don't add to it", () => {
    let s = run(initialLimiterState(), { type: "boundary" }, { type: "send", count: 1 });
    s = advance(s, 3 * WINDOW_MS);
    expect(s.summary?.sent).toBe(1);
  });

  it("forgets requests that have scrolled off the timeline", () => {
    let s = run(initialLimiterState(), { type: "send", count: 1 });
    s = advance(s, VIEW_MS + 1000);
    expect(s.requests).toHaveLength(0);
    expect(s.totals.token.allowed).toBe(1);
  });

  it("reset clears requests, totals and the stream but keeps time and rate", () => {
    let s = run(initialLimiterState(), { type: "setRate", perSec: 7 }, { type: "setStreaming", on: true });
    s = advance(s, 1000);
    const r = limiterReducer(s, { type: "reset" });
    expect(r.requests).toHaveLength(0);
    expect(r.streaming).toBe(false);
    expect(r.ratePerSec).toBe(7);
    expect(r.now).toBe(s.now);
    expect(r.totals.fixed).toEqual({ allowed: 0, rejected: 0 });
  });

  it("demo steady starts a fresh stream at the given rate", () => {
    const s = run(initialLimiterState(), { type: "send", count: 4 }, { type: "demo", demo: { stream: 5 } });
    expect(s).toMatchObject({ streaming: true, ratePerSec: 5, running: true });
    expect(s.requests).toHaveLength(0);
  });

  it("demo burst resets then sends a burst", () => {
    const s = run(initialLimiterState(), { type: "send", count: 4 }, { type: "demo", demo: "burst" });
    expect(s.summary?.sent).toBe(BURST_SIZE);
    expect(s.totals.token.allowed).toBe(LIMIT);
  });
});

describe("leakyReducer", () => {
  it("accepts one straight through plus a full bucket, drops the rest, and spaces departures evenly", () => {
    const s = leakyReducer(initialLeakyState(), { type: "send", count: LEAK_CAPACITY + 3 });
    const accepted = s.arrivals.filter((a) => a.accepted);
    expect(accepted).toHaveLength(LEAK_CAPACITY + 1);
    const gaps = accepted.slice(1).map((a, i) => (a.departAt ?? 0) - (accepted[i].departAt ?? 0));
    for (const gap of gaps) expect(gap).toBeCloseTo(1000 / LEAK_PER_SEC);
    expect(s.arrivals.filter((a) => !a.accepted).every((a) => a.departAt === null)).toBe(true);
  });

  it("caps a long tick and pauses", () => {
    const s = leakyReducer(initialLeakyState(), { type: "tick", dtMs: 60_000 });
    expect(s.now).toBe(MAX_TICK_MS);
    const paused = leakyReducer(s, { type: "setRunning", on: false });
    expect(leakyReducer(paused, { type: "tick", dtMs: 50 })).toBe(paused);
  });

  it("forgets arrivals once they have left and scrolled off", () => {
    let s = leakyReducer(initialLeakyState(), { type: "send", count: 3 });
    for (let i = 0; i < 200; i++) s = leakyReducer(s, { type: "tick", dtMs: MAX_TICK_MS });
    expect(s.arrivals).toHaveLength(0);
  });
});

describe("idle detection (stop the clock when nothing is moving)", () => {
  it("a fresh limiter sim is idle, so nothing ticks until the first interaction", () => {
    expect(isLimiterActive(initialLimiterState())).toBe(false);
  });

  it("is active while dots are on the timeline, a stream runs or a boundary burst is pending", () => {
    expect(isLimiterActive(limiterReducer(initialLimiterState(), { type: "send", count: 1 }))).toBe(true);
    expect(isLimiterActive(limiterReducer(initialLimiterState(), { type: "setStreaming", on: true }))).toBe(true);
    expect(isLimiterActive(limiterReducer(initialLimiterState(), { type: "boundary" }))).toBe(true);
  });

  it("goes idle once the last dot has scrolled off, by which time every lane has settled", () => {
    let s = limiterReducer(initialLimiterState(), { type: "send", count: BURST_SIZE });
    s = advance(s, VIEW_MS + 1000);
    expect(isLimiterActive(s)).toBe(false);
  });

  it("the leaky bucket is idle until something is sent, and again once it has all left and scrolled off", () => {
    expect(isLeakyActive(initialLeakyState())).toBe(false);
    let s = leakyReducer(initialLeakyState(), { type: "send", count: 3 });
    expect(isLeakyActive(s)).toBe(true);
    for (let i = 0; i < 200; i++) s = leakyReducer(s, { type: "tick", dtMs: MAX_TICK_MS });
    expect(isLeakyActive(s)).toBe(false);
  });
});

describe("control-loop spike scenario", () => {
  it("lets only a small excess through before the new policy arrives, then drops 20%", () => {
    const r = simulateControlLoop({ traffic: SPIKE_TRAFFIC, capacity: CONTROL_LOOP_CAPACITY });
    const firstSpike = r.find((s) => s.incoming > CONTROL_LOOP_CAPACITY)!;
    expect(firstSpike.ratio).toBe(0);
    expect(firstSpike.overCapacity).toBe(250);
    expect(firstSpike.overCapacity / CONTROL_LOOP_CAPACITY).toBeLessThanOrEqual(0.25);
    expect(r[firstSpike.second + 1].ratio).toBeCloseTo(0.2, 10);
    expect(r[firstSpike.second + 1].admitted).toBeCloseTo(CONTROL_LOOP_CAPACITY, 6);
  });
});
