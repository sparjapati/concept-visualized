import { describe, expect, it } from "vitest";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { ROADMAP, isPublishedStep, roadmapPosition } from "@/lib/roadmap";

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

describe("roadmapPosition", () => {
  const sd = ROADMAP.filter((s) => s.track === "system-design").flatMap((s) => s.steps);
  const firstSd = sd.find(isPublishedStep)!.slug;

  it("numbers the step within its track, counting topics still to come", () => {
    const pos = roadmapPosition(firstSd, PUBLISHED)!;
    expect(pos).toMatchObject({ track: "system-design", step: sd.findIndex((s) => isPublishedStep(s) && s.slug === firstSd) + 1, total: sd.length });
    expect(pos.previous).toBeNull();
  });

  it("links each published concept to its published neighbours, and the chain covers the whole track", () => {
    for (const track of ["system-design", "java", "spring-boot", "general"] as const) {
      const live = ROADMAP.filter((s) => s.track === track)
        .flatMap((s) => s.steps)
        .filter(isPublishedStep)
        .map((s) => s.slug)
        .filter((s) => PUBLISHED.has(s));
      live.forEach((slug, i) => {
        const pos = roadmapPosition(slug, PUBLISHED)!;
        expect(pos.previous, slug).toBe(live[i - 1] ?? null);
        expect(pos.next, slug).toBe(live[i + 1] ?? null);
      });
    }
  });

  it("skips neighbours that aren't published", () => {
    const [a, b, c] = sd.filter(isPublishedStep).map((s) => s.slug);
    const pos = roadmapPosition(c, new Set([a, c]))!;
    expect(pos.previous).toBe(a);
    expect(pos.previous).not.toBe(b);
  });

  it("returns null for a slug the roadmap doesn't list", () => {
    expect(roadmapPosition("no-such-page", PUBLISHED)).toBeNull();
  });
});
