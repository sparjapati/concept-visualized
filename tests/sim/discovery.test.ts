import { expect, it } from "vitest";
import { initial, replay } from "@/lib/sim/discovery";

it("separates lease expiry from consumer refresh", () => {
  const frames = replay(initial);
  expect(frames[1].registry).toContain("B");
  expect(frames[6].registry).not.toContain("B");
  expect(frames[6].routes).toContain("B");
  expect(frames[10].routes).not.toContain("B");
  expect(frames[10].failed).toBe(54);
});
it("pushes registry changes to a watching proxy", () => {
  const frame = replay({ ...initial, strategy: "watch" })[6];
  expect(frame.routes).toEqual(["A", "C"]);
  expect(frame.failed).toBe(26);
});
it("keeps the last snapshot during a registry outage", () => {
  const frames = replay({ ...initial, outage: true });
  expect(frames[15].routes).toEqual(["A", "B"]);
  expect(frames[20].routes).toEqual(["A", "C"]);
});
it("allows a healthy replacement to join before the old lease expires", () => {
  expect(replay({ ...initial, poll: 2 })[4].errors).toBe(4);
});
