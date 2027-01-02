import { expect, it } from "vitest";
import { simulateQueue } from "@/lib/sim/autoscaling";

it("keeps pending workers on their original startup schedule", () => {
  const rows = simulateQueue(10, 2, 2);
  expect(rows[3]).toMatchObject({ requested: 11, target: 10, ready: 2, queued: 120 });
  expect(rows[4].ready).toBe(8);
  expect(rows[5].ready).toBe(10);
  expect(rows[15].queued).toBe(0);
});

it("avoids backlog with instant startup and sufficient workers", () => {
  expect(simulateQueue(8, 0, 2).every(row => !row.queued)).toBe(true);
});

it("cannot drain queued jobs at the baseline capacity", () => {
  expect(simulateQueue(2, 2, 2)[15].queued).toBe(240);
});

it("requests more workers for a shorter drain target", () => {
  expect(simulateQueue(16, 2, 1)[3].target).toBeGreaterThan(simulateQueue(16, 2, 6)[3].target);
});
