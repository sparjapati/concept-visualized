import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONCEPTS, getConcept, noteUrl } from "@/lib/concepts";

const NOTES_DIR = path.resolve(__dirname, "../../learning-things/system-design");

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

  it("throws on an unknown slug", () => {
    expect(() => getConcept("nope")).toThrow();
  });

  it("builds the go-deeper note url", () => {
    expect(noteUrl(getConcept("cap-theorem"))).toBe(
      "https://github.com/sparjapati/learning-things/blob/main/system-design/cap-theorem.md",
    );
  });

  it.skipIf(!existsSync(NOTES_DIR))("points every concept at a note file that exists", () => {
    for (const c of CONCEPTS) {
      expect(existsSync(path.join(NOTES_DIR, c.noteFile)), c.noteFile).toBe(true);
    }
  });
});
