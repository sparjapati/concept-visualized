import { describe, expect, it } from "vitest";
import { nextHeaderHidden } from "@/lib/header-reveal";

describe("sticky header reveal", () => {
  it("always shows near the top of the page", () => {
    expect(nextHeaderHidden(true, 400, 40)).toBe(false);
    expect(nextHeaderHidden(false, 0, 50)).toBe(false);
  });

  it("hides while scrolling down and shows as soon as the reader scrolls up", () => {
    expect(nextHeaderHidden(false, 300, 340)).toBe(true);
    expect(nextHeaderHidden(true, 340, 320)).toBe(false);
  });

  it("ignores tiny jitter in either direction", () => {
    expect(nextHeaderHidden(true, 500, 497)).toBe(true);
    expect(nextHeaderHidden(false, 500, 503)).toBe(false);
  });
});
