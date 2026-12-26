import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { CONCEPT_INDEX, TRACK_INDEX } from "@/lib/site-index";
import { SITE_INDEX_PATH, siteIndexSource } from "../scripts/gen-site-index.mjs";

describe("client site index", () => {
  it("is up to date with lib/concepts.ts and lib/roadmap.ts (run `node scripts/gen-site-index.mjs` to refresh it)", () => {
    expect(readFileSync(SITE_INDEX_PATH, "utf8")).toBe(siteIndexSource());
  });

  it("lists exactly the published concepts, with only the fields the client needs", () => {
    expect(CONCEPT_INDEX.map((c) => c.slug)).toEqual(CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map((c) => c.slug));
    expect(Object.keys(CONCEPT_INDEX[0]).sort()).toEqual(["area", "slug", "tagline", "title", "track", "tryIt"]);
  });

  it("points every track with pages at a published concept of that track", () => {
    for (const t of TRACK_INDEX) {
      if (t.first === null) continue;
      expect(CONCEPT_INDEX.find((c) => c.slug === t.first)?.track, t.id).toBe(t.id);
    }
  });
});
