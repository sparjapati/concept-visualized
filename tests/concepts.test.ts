import { describe, expect, it } from "vitest";
import { CONCEPTS, PUBLISHED, getConcept } from "@/lib/concepts";

describe("concept registry", () => {
  it("has unique slugs", () => {
    const slugs = CONCEPTS.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("only relates to other existing concepts", () => {
    const slugs = new Set(CONCEPTS.map((c) => c.slug));
    for (const c of CONCEPTS) {
      for (const r of c.related) {
        expect(slugs.has(r), `${c.slug} -> ${r}`).toBe(true);
        expect(r).not.toBe(c.slug);
      }
    }
  });

  it("names what each concept's simulation lets you do", () => {
    for (const c of CONCEPTS) expect(c.tryIt.trim(), c.slug).not.toBe("");
  });

  it("throws on an unknown slug", () => {
    expect(() => getConcept("nope")).toThrow();
  });

});

describe("related links", () => {
  const published = CONCEPTS.filter((c) => PUBLISHED.has(c.slug));

  it("gives every published page at least two related published pages, never itself", () => {
    for (const c of published) {
      expect(c.related, c.slug).not.toContain(c.slug);
      expect(c.related.filter((r) => PUBLISHED.has(r)).length, c.slug).toBeGreaterThanOrEqual(2);
    }
  });

  it("links every published page from at least one other page", () => {
    const linked = new Set(published.flatMap((c) => c.related.filter((r) => r !== c.slug)));
    for (const c of published) expect(linked.has(c.slug), c.slug).toBe(true);
  });
});
