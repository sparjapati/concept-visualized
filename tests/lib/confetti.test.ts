import { describe, expect, it } from "vitest";
import { popperBurst, stepConfetti } from "@/lib/confetti";

let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("confetti", () => {
  it("fires from both bottom corners, upwards and towards the middle", () => {
    const ps = popperBurst(40, 1000, 800, 4, random);
    expect(ps.filter((p) => p.x === 0)).toHaveLength(20);
    expect(ps.filter((p) => p.x === 1000)).toHaveLength(20);
    for (const p of ps) {
      expect(p.y).toBe(800);
      expect(p.vy).toBeLessThan(0);
      expect(p.x === 0 ? p.vx : -p.vx).toBeGreaterThan(0);
      expect(p.colour).toBeGreaterThanOrEqual(0);
      expect(p.colour).toBeLessThan(4);
    }
  });

  it("rises, then falls back down under gravity", () => {
    const [p] = popperBurst(1, 1000, 800, 4, random);
    stepConfetti([p], 0.1);
    expect(p.y).toBeLessThan(800);
    for (let t = 0; t < 30; t++) stepConfetti([p], 0.1);
    expect(p.vy).toBeGreaterThan(0);
    expect(p.y).toBeGreaterThan(800);
  });
});
