import { describe, expect, it } from "vitest";
import {
  dropRatio,
  excessRps,
  mulberry32,
  shouldReject,
  simulateControlLoop,
  simulateSecond,
  splitEvenly,
  sumRates,
} from "@/lib/sim/probabilistic-drop";

describe("dropRatio", () => {
  it("is excess / incoming: 1200 RPS against 1000 capacity drops 200 / 1200 = 16.7%", () => {
    expect(excessRps(1200, 1000)).toBe(200);
    expect(dropRatio(1200, 1000)).toBeCloseTo(200 / 1200, 10);
    expect(Math.round(dropRatio(1200, 1000) * 1000) / 10).toBe(16.7);
  });

  it("is zero at or under capacity", () => {
    expect(dropRatio(1000, 1000)).toBe(0);
    expect(dropRatio(400, 1000)).toBe(0);
    expect(excessRps(400, 1000)).toBe(0);
  });

  it("is zero with no traffic at all", () => {
    expect(dropRatio(0, 1000)).toBe(0);
  });

  it("leaves exactly the capacity through on average", () => {
    for (const incoming of [1001, 1500, 3000, 10_000]) {
      expect(incoming * (1 - dropRatio(incoming, 1000))).toBeCloseTo(1000, 6);
    }
  });

  it("1400 RPS against a 1190 limit is the policy “drop 15%”", () => {
    expect(dropRatio(1400, 1190)).toBeCloseTo(0.15, 10);
  });
});

describe("shouldReject", () => {
  it("rejects when the random number is below the drop ratio", () => {
    expect(shouldReject(0.1, 0.167)).toBe(true);
    expect(shouldReject(0.5, 0.167)).toBe(false);
    expect(shouldReject(0.167, 0.167)).toBe(false);
  });

  it("never rejects with a zero ratio", () => {
    expect(shouldReject(0, 0)).toBe(false);
  });
});

describe("mulberry32", () => {
  it("is deterministic for a seed and stays in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it("differs between seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe("splitEvenly and sumRates", () => {
  it("splits a total across parts, the remainder going to the first ones", () => {
    expect(splitEvenly(1200, 10)).toEqual(Array(10).fill(120));
    expect(splitEvenly(7, 3)).toEqual([3, 2, 2]);
    expect(sumRates(splitEvenly(1234, 10))).toBe(1234);
  });

  it("adds host rates into a zone total, and zone totals into a global total", () => {
    expect(sumRates([120, 180, 100])).toBe(400);
    expect(sumRates([400, 700, 300])).toBe(1400);
  });
});

describe("simulateSecond", () => {
  it("drops nothing under capacity", () => {
    const r = simulateSecond({ incomingRps: 800, capacityRps: 1000, proxies: 10, seed: 1 });
    expect(r.ratio).toBe(0);
    expect(r.dropped).toBe(0);
    expect(r.allowed).toBe(800);
  });

  it("each proxy decides its own requests; totals add up", () => {
    const r = simulateSecond({ incomingRps: 1200, capacityRps: 1000, proxies: 10, seed: 7 });
    expect(r.perProxy).toHaveLength(10);
    expect(r.perProxy.map((p) => p.incoming)).toEqual(Array(10).fill(120));
    expect(sumRates(r.perProxy.map((p) => p.dropped))).toBe(r.dropped);
    expect(r.allowed + r.dropped).toBe(1200);
  });

  it("is deterministic for a seed", () => {
    const cfg = { incomingRps: 1200, capacityRps: 1000, proxies: 10, seed: 3 };
    expect(simulateSecond(cfg)).toEqual(simulateSecond(cfg));
  });

  it("drops roughly the ratio in one second, and converges over many", () => {
    const one = simulateSecond({ incomingRps: 1200, capacityRps: 1000, proxies: 10, seed: 11 });
    expect(one.dropped / 1200).toBeGreaterThan(0.12);
    expect(one.dropped / 1200).toBeLessThan(0.22);

    let allowed = 0;
    const seconds = 200;
    for (let s = 0; s < seconds; s++) {
      allowed += simulateSecond({ incomingRps: 1200, capacityRps: 1000, proxies: 10, seed: 1000 + s }).allowed;
    }
    expect(allowed / seconds).toBeGreaterThan(990);
    expect(allowed / seconds).toBeLessThan(1010);
  });

  it("individual proxies vary around the ratio with no coordination", () => {
    const r = simulateSecond({ incomingRps: 1200, capacityRps: 1000, proxies: 10, seed: 5 });
    const fractions = new Set(r.perProxy.map((p) => p.dropped));
    expect(fractions.size).toBeGreaterThan(1);
  });
});

describe("simulateControlLoop", () => {
  it("a spike passes for one reporting interval, then the new policy caps it", () => {
    const r = simulateControlLoop({ traffic: [800, 800, 1500, 1500, 1500], capacity: 1000 });
    expect(r.map((s) => s.ratio)).toEqual([0, 0, 0, 500 / 1500, 500 / 1500]);
    expect(r[2].admitted).toBe(1500);
    expect(r[2].overCapacity).toBe(500);
    expect(r[3].admitted).toBeCloseTo(1000, 6);
    expect(r[3].overCapacity).toBeCloseTo(0, 6);
  });

  it("when traffic falls, the stale policy still drops until the next update", () => {
    const r = simulateControlLoop({ traffic: [1500, 800, 800], capacity: 1000 });
    expect(r[1].ratio).toBeCloseTo(1 / 3, 10);
    expect(r[1].admitted).toBeCloseTo(800 * (2 / 3), 6);
    expect(r[2].ratio).toBe(0);
  });

  it("starts from initialRatio when given", () => {
    const r = simulateControlLoop({ traffic: [1200], capacity: 1000, initialRatio: dropRatio(1200, 1000) });
    expect(r[0].admitted).toBeCloseTo(1000, 6);
  });

  it("with the controller down, proxies keep the last policy and fail open", () => {
    const start = dropRatio(1200, 1000);
    const r = simulateControlLoop({
      traffic: [1200, 1200, 1500, 1500],
      capacity: 1000,
      initialRatio: start,
      controllerUp: [true, false, false, false],
    });
    expect(r.map((s) => s.ratio)).toEqual([start, start, start, start]);
    expect(r[2].admitted).toBeCloseTo(1250, 6);
    expect(r[2].overCapacity).toBeCloseTo(250, 6);
    expect(r[1].controllerUp).toBe(false);
  });
});
