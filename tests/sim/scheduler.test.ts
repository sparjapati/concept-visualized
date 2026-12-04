import { describe, expect, it } from "vitest";
import { HORIZON_MS, POLL_MS, STRATEGIES, TIMER_COUNTS, WHEEL_TICK_MS, formatCount, place, runStrategy, wakeTimes, wheelFrames } from "@/lib/sim/scheduler";

describe("runStrategy", () => {
  it("polls 10,000 times however few timers there are, mostly for nothing", () => {
    const r = runStrategy("poll", 10);
    expect(r.wakeUps).toBe(HORIZON_MS / POLL_MS);
    expect(r.emptyWakeUps).toBe(r.wakeUps - 10);
  });

  it("wakes a heap exactly once per timer, with no empty wake-ups", () => {
    expect(runStrategy("heap", 1_000)).toMatchObject({ wakeUps: 1_000, emptyWakeUps: 0 });
  });

  it("keeps the wheel’s work linear in timers, and its lateness at one tick", () => {
    const r = runStrategy("wheel", 1_000_000);
    expect(r.operations).toBe(2_000_000 + HORIZON_MS / WHEEL_TICK_MS);
    expect(r.worstLateMs).toBe(WHEEL_TICK_MS);
  });

  it("makes the wheel cheaper than the heap at a million timers, and polling the most expensive", () => {
    const ops = Object.fromEntries(STRATEGIES.map((s) => [s, runStrategy(s, 1_000_000).operations]));
    expect(ops.wheel).toBeLessThan(ops.heap);
    expect(ops.heap).toBeLessThan(ops.poll);
  });

  it("grows the heap’s work faster than linearly", () => {
    const per = (n: number) => runStrategy("heap", n).operations / n;
    expect(per(1_000_000)).toBeGreaterThan(per(1_000));
    for (const n of TIMER_COUNTS) expect(runStrategy("heap", n).operations).toBeGreaterThan(0);
  });
});

describe("wakeTimes", () => {
  it("marks every millisecond for polling and every tick for the wheel", () => {
    expect(wakeTimes("poll", 10, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(wakeTimes("wheel", 10, 50)).toEqual([10, 20, 30, 40, 50]);
  });

  it("caps how many it returns", () => {
    expect(wakeTimes("heap", 1_000_000, 50, 100)).toHaveLength(100);
  });
});

describe("formatCount", () => {
  it("abbreviates large counts", () => {
    expect([formatCount(950), formatCount(10_000), formatCount(2_000_000), formatCount(5e10)]).toEqual(["950", "10 K", "2 M", "50 B"]);
  });
});

describe("wheel", () => {
  it("places timers by tick, with a rounds count beyond one lap", () => {
    expect(place(300)).toEqual({ ticks: 3, bucket: 3, rounds: 0 });
    expect(place(1_100)).toEqual({ ticks: 11, bucket: 3, rounds: 1 });
    expect(place(250)).toEqual({ ticks: 3, bucket: 3, rounds: 0 });
    expect(place(800)).toEqual({ ticks: 8, bucket: 0, rounds: 0 });
  });

  it("fires every timer within one tick of its deadline, and B on its second lap", () => {
    const last = wheelFrames().at(-1)!;
    for (const t of last.timers) {
      expect(t.firedAtMs).not.toBeNull();
      expect(t.firedAtMs! - t.delayMs).toBeGreaterThanOrEqual(0);
      expect(t.firedAtMs! - t.delayMs).toBeLessThan(100);
    }
    const tick3 = wheelFrames()[3];
    expect(tick3.fired.sort()).toEqual(["A", "C"]);
    expect(tick3.timers.find((t) => t.name === "B")!.rounds).toBe(0);
  });
});
