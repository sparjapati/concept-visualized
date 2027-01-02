import { expect, it } from "vitest";
import { centralConcepts } from "@/components/mobile-concept-prefetch";

it("chooses two distinct fully visible concepts nearest the screen centre", () => {
  expect(centralConcepts([
    { path: "edge", top: 30, bottom: 80 },
    { path: "middle", top: 300, bottom: 430 },
    { path: "middle", top: 440, bottom: 480 },
    { path: "next", top: 490, bottom: 590 },
    { path: "clipped", top: -10, bottom: 790 },
    { path: "hidden", top: 0, bottom: 0 },
  ], 800)).toEqual(["middle", "next"]);
});
