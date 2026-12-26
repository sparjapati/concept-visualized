import { expect, it } from "vitest";
import { capacity, defaults, simulate } from "@/lib/sim/scaling";

it("distinguishes per-host headroom from the downstream ceiling", () => {
  expect(capacity(4, 1, 600, false)).toBe(600);
  expect(capacity(4, 1, 1000, true)).toBe(600);
  expect(capacity(1, 4, 1000, true)).toBe(0);
});
it("counts pending replicas once and only routes to ready ones", () => {
  const { frames, missed } = simulate(defaults);
  expect(frames[4]).toMatchObject({ ready: 2, pending: 4, demand: 900, served: 400 });
  expect(frames[5].pending).toBe(4);
  expect(frames[6]).toMatchObject({ ready: 6, pending: 0, served: 900 });
  expect(missed).toBe(10000);
});
it("prepares for forecast demand but still reacts to surprises", () => {
  const forecast = { ...defaults, policy: "predictive" as const };
  expect(simulate(forecast).missed).toBe(0);
  expect(simulate({ ...forecast, surprise: true }).missed).toBeGreaterThan(0);
});
it("delays scale-in across a short lull", () => {
  expect(simulate(defaults).frames[9].ready).toBe(6);
  expect(simulate({ ...defaults, hold: 0 }).frames[9].ready).toBe(2);
});
it("reconciles served and missed requests under every policy", () => {
  for (const policy of ["fixed", "reactive", "predictive"] as const) {
    const { frames, missed } = simulate({ ...defaults, policy, limit: 600 });
    expect(missed).toBe(frames.reduce((sum, f) => sum + 10 * (f.demand - f.served), 0));
    expect(frames.every(f => f.served <= 600 && f.ready + f.pending <= 8)).toBe(true);
  }
});
