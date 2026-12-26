import { describe, expect, it } from "vitest";
import {
  C_KM_PER_US,
  SATELLITES,
  circleIntersections,
  dilutionOfPrecision,
  distance,
  factoryFrequencyMhz,
  gaussianNoise,
  pseudoranges,
  rangeErrorKm,
  relativityPerDay,
  solvePosition,
  type Point,
  type Satellite,
} from "@/lib/sim/gps";

const spread: Satellite[] = [
  { id: "A", x: 50, y: 0 },
  { id: "B", x: 0, y: 90 },
  { id: "C", x: 100, y: 90 },
  { id: "D", x: 50, y: 100 },
];
const bunched: Satellite[] = [
  { id: "A", x: 40, y: 0 },
  { id: "B", x: 50, y: 0 },
  { id: "C", x: 60, y: 0 },
];
const truth: Point = { x: 47, y: 55 };

describe("distance and pseudoranges", () => {
  it("measures straight-line distance", () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it("turns a clock bias into c·Δt of extra range, the same for every satellite", () => {
    const clean = pseudoranges(spread, truth, 0);
    const biased = pseudoranges(spread, truth, 10);
    biased.forEach((r, i) => expect(r - clean[i]).toBeCloseTo(10 * C_KM_PER_US, 12));
  });

  it("a receiver clock running behind shortens every range", () => {
    const clean = pseudoranges(spread, truth, 0);
    const behind = pseudoranges(spread, truth, -5);
    behind.forEach((r, i) => expect(r).toBeLessThan(clean[i]));
  });

  it("adds per-satellite noise on top", () => {
    const clean = pseudoranges(spread, truth, 0);
    const noisy = pseudoranges(spread, truth, 0, [0.5, -0.5, 0, 1]);
    expect(noisy.map((r, i) => r - clean[i])).toEqual([0.5, -0.5, 0, 1].map((n) => expect.closeTo(n, 12)));
  });

  it("1 µs of clock error is about 300 m of range", () => {
    expect(rangeErrorKm(1) * 1000).toBeCloseTo(299.792458, 6);
  });
});

describe("solvePosition (Gauss-Newton least squares)", () => {
  it("recovers a known position and clock bias from three satellites in 2D", () => {
    const rho = pseudoranges(spread.slice(0, 3), truth, 12);
    const s = solvePosition(spread.slice(0, 3), rho);
    expect(s.status).toBe("ok");
    if (s.status !== "ok") return;
    expect(s.position.x).toBeCloseTo(truth.x, 6);
    expect(s.position.y).toBeCloseTo(truth.y, 6);
    expect(s.biasUs).toBeCloseTo(12, 6);
    s.residuals.forEach((r) => expect(Math.abs(r)).toBeLessThan(1e-6));
  });

  it("recovers a negative bias from four satellites with zero residuals when there is no noise", () => {
    const rho = pseudoranges(spread, truth, -30);
    const s = solvePosition(spread, rho);
    expect(s.status).toBe("ok");
    if (s.status !== "ok") return;
    expect(distance(s.position, truth)).toBeLessThan(1e-6);
    expect(s.biasUs).toBeCloseTo(-30, 6);
    expect(Math.max(...s.residuals.map(Math.abs))).toBeLessThan(1e-6);
  });

  it("with noise and a fourth satellite, leaves non-zero residuals and a small error", () => {
    const noise = [0.3, -0.2, 0.25, -0.35];
    const s = solvePosition(spread, pseudoranges(spread, truth, 5, noise));
    expect(s.status).toBe("ok");
    if (s.status !== "ok") return;
    expect(Math.max(...s.residuals.map(Math.abs))).toBeGreaterThan(0.01);
    expect(distance(s.position, truth)).toBeLessThan(2);
  });

  it("starts from any guess inside the map and still converges", () => {
    const rho = pseudoranges(spread, truth, 3);
    const s = solvePosition(spread, rho, { x: 10, y: 80 });
    expect(s.status).toBe("ok");
    if (s.status === "ok") expect(distance(s.position, truth)).toBeLessThan(1e-6);
  });

  it("refuses with fewer than three satellites: three unknowns need three ranges", () => {
    const s = solvePosition(spread.slice(0, 2), pseudoranges(spread.slice(0, 2), truth, 0));
    expect(s).toEqual({ status: "underdetermined", have: 2, need: 3 });
    expect(solvePosition([], []).status).toBe("underdetermined");
  });

  it("reports singular geometry when satellites sit on one line through the receiver's side", () => {
    // Two satellites at the same spot give identical rows: no unique answer.
    const twins: Satellite[] = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 0, y: 0 },
      { id: "C", x: 100, y: 0 },
    ];
    const s = solvePosition(twins, pseudoranges(twins, truth, 0));
    expect(s.status).toBe("singular");
  });

  it("throws when the range count doesn't match the satellites", () => {
    expect(() => solvePosition(spread, [1, 2])).toThrow();
  });
});

describe("dilutionOfPrecision", () => {
  it("is larger for bunched satellites than for spread ones", () => {
    const good = dilutionOfPrecision(spread.slice(0, 3), truth);
    const bad = dilutionOfPrecision(bunched, truth);
    expect(good).not.toBeNull();
    expect(bad).not.toBeNull();
    expect(bad!.hdop).toBeGreaterThan(good!.hdop * 3);
    expect(bad!.gdop).toBeGreaterThan(good!.gdop);
  });

  it("adding a satellite never makes the geometry worse", () => {
    const three = dilutionOfPrecision(spread.slice(0, 3), truth)!;
    const four = dilutionOfPrecision(spread, truth)!;
    expect(four.gdop).toBeLessThanOrEqual(three.gdop + 1e-12);
  });

  it("GDOP² = HDOP² + TDOP²", () => {
    const d = dilutionOfPrecision(spread, truth)!;
    expect(d.gdop ** 2).toBeCloseTo(d.hdop ** 2 + d.tdop ** 2, 10);
  });

  it("is null when there are too few satellites or the geometry is degenerate", () => {
    expect(dilutionOfPrecision(spread.slice(0, 2), truth)).toBeNull();
    const line: Satellite[] = [
      { id: "A", x: 47, y: 0 },
      { id: "B", x: 47, y: 10 },
      { id: "C", x: 47, y: 20 },
    ];
    expect(dilutionOfPrecision(line, truth)).toBeNull();
  });

  it("predicts the scatter: noisy solves from bunched satellites land much further away", () => {
    const err = (sats: Satellite[]) => {
      let total = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const s = solvePosition(sats, pseudoranges(sats, truth, 0, gaussianNoise(sats.length, 0.3, seed)), truth);
        if (s.status === "ok") total += distance(s.position, truth);
      }
      return total / 40;
    };
    expect(err(bunched)).toBeGreaterThan(err(spread.slice(0, 3)) * 2);
  });
});

describe("gaussianNoise", () => {
  it("is repeatable for a seed and differs between seeds", () => {
    expect(gaussianNoise(4, 1, 7)).toEqual(gaussianNoise(4, 1, 7));
    expect(gaussianNoise(4, 1, 7)).not.toEqual(gaussianNoise(4, 1, 8));
  });

  it("is all zeros with sigma 0, and has roughly the asked-for spread", () => {
    expect(gaussianNoise(3, 0, 1)).toEqual([0, 0, 0]);
    const xs = gaussianNoise(4000, 2, 3);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.15);
    expect(sd).toBeGreaterThan(1.8);
    expect(sd).toBeLessThan(2.2);
  });
});

describe("circleIntersections", () => {
  it("gives the two candidate points of two overlapping circles (the 2-satellite ambiguity)", () => {
    const pts = circleIntersections({ x: 0, y: 0 }, 5, { x: 8, y: 0 }, 5);
    expect(pts).toHaveLength(2);
    const ys = pts.map((p) => p.y).sort((a, b) => a - b);
    expect(pts[0].x).toBeCloseTo(4, 10);
    expect(ys[0]).toBeCloseTo(-3, 10);
    expect(ys[1]).toBeCloseTo(3, 10);
  });

  it("contains the true receiver when ranges are clean", () => {
    const [a, b] = spread;
    const pts = circleIntersections(a, distance(a, truth), b, distance(b, truth));
    expect(Math.min(...pts.map((p) => distance(p, truth)))).toBeLessThan(1e-9);
  });

  it("returns nothing for circles that are apart, nested or concentric", () => {
    expect(circleIntersections({ x: 0, y: 0 }, 1, { x: 10, y: 0 }, 1)).toEqual([]);
    expect(circleIntersections({ x: 0, y: 0 }, 10, { x: 1, y: 0 }, 1)).toEqual([]);
    expect(circleIntersections({ x: 0, y: 0 }, 2, { x: 0, y: 0 }, 2)).toEqual([]);
  });

  it("returns one point when the circles just touch", () => {
    const pts = circleIntersections({ x: 0, y: 0 }, 2, { x: 4, y: 0 }, 2);
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(2, 10);
  });
});

describe("relativity", () => {
  it("special relativity slows the satellite clock by about 7.2 µs a day", () => {
    expect(relativityPerDay().specialUs).toBeCloseTo(-7.2, 1);
  });

  it("weaker gravity speeds it up by about 45.8 µs a day (including the ground clock's rotation)", () => {
    expect(relativityPerDay().generalUs).toBeGreaterThan(45.6);
    expect(relativityPerDay().generalUs).toBeLessThan(45.9);
  });

  it("nets about +38.6 µs a day, i.e. a fractional rate of 4.4647e-10", () => {
    const r = relativityPerDay();
    expect(r.netUs).toBeCloseTo(38.57, 1);
    expect(r.fractional).toBeCloseTo(4.4647e-10, 13);
  });

  it("left uncorrected, the range error would grow by more than 11 km a day", () => {
    expect(relativityPerDay().rangeKmPerDay).toBeGreaterThan(11);
    expect(relativityPerDay().rangeKmPerDay).toBeLessThan(12);
  });

  it("the factory offset sets 10.23 MHz down to 10.22999999543 MHz", () => {
    expect(factoryFrequencyMhz()).toBeCloseTo(10.22999999543, 11);
  });
});

describe("SATELLITES", () => {
  it("offers six satellites with unique ids", () => {
    expect(SATELLITES).toHaveLength(6);
    expect(new Set(SATELLITES.map((s) => s.id)).size).toBe(6);
  });
});
