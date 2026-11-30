import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLISHED } from "@/lib/concepts";

const OUT = path.resolve(__dirname, "../out");

describe.skipIf(!existsSync(OUT))("static build output", () => {
  it("has the home and 404 pages", () => {
    expect(existsSync(path.join(OUT, "index.html"))).toBe(true);
    expect(existsSync(path.join(OUT, "404.html"))).toBe(true);
  });

  it("has a page for every published concept", () => {
    for (const slug of PUBLISHED) {
      expect(existsSync(path.join(OUT, "concepts", slug, "index.html")), slug).toBe(true);
    }
  });
});
