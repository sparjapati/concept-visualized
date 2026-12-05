import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SPEED, createSpeedSetting, pauseClock, tickClock, type VirtualClock } from "@/lib/sim-speed";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe("createSpeedSetting", () => {
  it("is 1× by default and for anything unexpected in storage", () => {
    expect(createSpeedSetting(() => fakeStorage()).get()).toBe(DEFAULT_SPEED);
    expect(createSpeedSetting(() => fakeStorage({ [createSpeedSetting.KEY]: "3" })).get()).toBe(1);
    expect(createSpeedSetting(() => fakeStorage({ [createSpeedSetting.KEY]: "fast" })).get()).toBe(1);
  });

  it("reads a saved speed", () => {
    expect(createSpeedSetting(() => fakeStorage({ [createSpeedSetting.KEY]: "0.25" })).get()).toBe(0.25);
  });

  it("saves a change and tells subscribers", () => {
    const storage = fakeStorage();
    const s = createSpeedSetting(() => storage);
    const listener = vi.fn();
    s.subscribe(listener);
    s.set(2);
    expect(s.get()).toBe(2);
    expect(storage.data.get(createSpeedSetting.KEY)).toBe("2");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("keeps a change in memory when storage throws", () => {
    const boom = () => {
      throw new Error("blocked");
    };
    const s = createSpeedSetting(() => ({ getItem: boom, setItem: boom }));
    expect(s.get()).toBe(1);
    s.set(0.5);
    expect(s.get()).toBe(0.5);
  });
});

describe("tickClock", () => {
  const run = (frames: number[], speed: number, start: VirtualClock = { virtual: null, lastReal: null }) =>
    frames.reduce((c, t) => tickClock(c, t, speed), start);

  it("starts at the first real frame time", () => {
    expect(run([1000], 2).virtual).toBe(1000);
  });

  it("advances by real time times the speed", () => {
    expect(run([1000, 1100, 1200], 1).virtual).toBe(1200);
    expect(run([1000, 1100, 1200], 2).virtual).toBe(1400);
    expect(run([1000, 1100, 1200], 0.25).virtual).toBe(1050);
  });

  it("does not count time while paused", () => {
    const before = run([1000, 1100], 1);
    const after = run([5000, 5100], 1, pauseClock(before));
    expect(after.virtual).toBe(1200);
  });

  it("applies a speed change from the next frame on", () => {
    const c = run([0, 100], 1);
    expect(tickClock(c, 200, 2).virtual).toBe(300);
  });
});
