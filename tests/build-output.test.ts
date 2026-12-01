import { existsSync, readdirSync, readFileSync } from "node:fs";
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

  it("has no internal link to a missing page and never mentions learning-things", () => {
    const pages = readdirSync(OUT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"));
    for (const page of pages) {
      const html = readFileSync(path.join(OUT, page), "utf8");
      expect(html, page).not.toMatch(/learning-things/i);
      for (const [, href] of html.matchAll(/href="(\/[^"#?]*)/g)) {
        if (href.startsWith("/_next/")) continue;
        const target = href.endsWith("/") ? path.join(OUT, href, "index.html") : path.join(OUT, href);
        expect(existsSync(target), `${page} -> ${href}`).toBe(true);
      }
    }
  });
});
