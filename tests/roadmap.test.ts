import { describe, expect, it } from "vitest";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { ROADMAP, isPublishedStep } from "@/lib/roadmap";

const steps = ROADMAP.flatMap((s) => s.steps);
const slugs = steps.filter(isPublishedStep).map((s) => s.slug);

describe("roadmap", () => {
  it("places every published concept exactly once", () => {
    for (const slug of PUBLISHED) expect(slugs.filter((s) => s === slug), slug).toHaveLength(1);
  });

  it("only links concepts that are published", () => {
    for (const slug of slugs) expect(PUBLISHED.has(slug), slug).toBe(true);
    for (const slug of slugs) expect(CONCEPTS.some((c) => c.slug === slug)).toBe(true);
  });

  it("has no duplicate upcoming topics and says why each step is where it is", () => {
    const upcoming = steps.filter((s) => !isPublishedStep(s)).map((s) => ("upcoming" in s ? s.upcoming : ""));
    expect(new Set(upcoming).size).toBe(upcoming.length);
    for (const s of steps) expect(s.why.trim()).not.toBe("");
  });
});
