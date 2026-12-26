import { expect, it } from "vitest";
import { evaluate, initial, budget, preset } from "@/lib/sim/availability";

it("loses half the requests until routing converges", () => {
  const s = preset("failure");
  expect(evaluate(s).served).toBe(200);
  expect(evaluate({ ...s, time: 4 }).lost).toBe(800);
  expect(evaluate({ ...s, time: 4 }).served).toBe(400);
});
it("requires detection and promotion for the standby", () => {
  const s = preset("standby");
  expect(evaluate({ ...s, time: 9 }).served).toBe(0);
  expect(evaluate({ ...s, time: 10 }).lost).toBe(4000);
  expect(evaluate({ ...s, time: 10 }).served).toBe(400);
});
it("isolates a zone failure only when placement is independent", () => {
  const s = preset("zone");
  expect(evaluate(s).served).toBe(0);
  expect(evaluate({ ...s, split: true }).served).toBe(400);
  expect(evaluate({ ...s, fault: "node" }).served).toBe(400);
});
it("cannot route around a shared required database or a missing standby", () => {
  expect(evaluate(preset("database")).served).toBe(0);
  expect(evaluate({ ...preset("failure"), time: 30, mode: "single" }).served).toBe(0);
});
it("keeps reduced responses separate from failures", () => {
  expect(evaluate(preset("peak")).served).toBe(500);
  expect(evaluate({ ...preset("peak"), degrade: true })).toMatchObject({ served: 800, reduced: 800 });
  expect(evaluate({ ...initial, degrade: true }).reduced).toBe(0);
});
it("counts only the lost share of traffic against the budget", () => {
  expect(budget(99.99, 50, 600).used).toBeCloseTo(300 / 259.2 * 100);
  expect(budget(99.9, 0, 600).used).toBe(0);
});
