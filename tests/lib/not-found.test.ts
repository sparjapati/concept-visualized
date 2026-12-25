import { describe, expect, it } from "vitest";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { suggestConcepts } from "@/lib/not-found";

const pages = CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map(({ slug, title }) => ({ slug, title }));
const slugs = (path: string) => suggestConcepts(path, pages).map((p) => p.slug);

describe("suggestConcepts", () => {
  it("suggests the page whose slug the bad URL nearly matches", () => {
    expect(slugs("/concepts/bloom-filter/")[0]).toBe("bloom-filters");
    expect(slugs("/concepts/zookeper")).toContain("zookeeper");
  });

  it("matches words of the title too, and ignores the concepts prefix", () => {
    expect(slugs("/redis")).toEqual(expect.arrayContaining(["redis-persistence", "redis-single-threaded"]));
    expect(slugs("/concepts/")).toEqual([]);
  });

  it("returns nothing for the home path or a path with no meaningful word", () => {
    expect(slugs("/")).toEqual([]);
    expect(slugs("/x/y")).toEqual([]);
    expect(slugs("/qwertyuiop/")).toEqual([]);
  });

  it("caps the list", () => {
    expect(suggestConcepts("/java", pages, 3)).toHaveLength(3);
  });
});

describe("suggestConcepts with a malformed path", () => {
  it("does not throw on a bad percent escape", () => {
    expect(() => suggestConcepts("/concepts/%E0%A4%A/", pages)).not.toThrow();
  });
});
