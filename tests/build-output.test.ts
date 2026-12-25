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

  it("ships the web app manifest, service worker and icons, and links the manifest from the home page", () => {
    for (const f of ["manifest.webmanifest", "sw.js", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "apple-icon.png"]) {
      expect(existsSync(path.join(OUT, f)), f).toBe(true);
    }
    const manifest = JSON.parse(readFileSync(path.join(OUT, "manifest.webmanifest"), "utf8"));
    expect(manifest.display).toBe("standalone");
    expect(readFileSync(path.join(OUT, "index.html"), "utf8")).toMatch(/<link rel="manifest" href="\/manifest\.webmanifest"/);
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

  it("has no internal link to a missing anchor", () => {
    const pages = readdirSync(OUT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"));
    const idsOf = new Map<string, Set<string>>();
    const ids = (file: string) => {
      if (!idsOf.has(file)) {
        const html = readFileSync(file, "utf8");
        idsOf.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
      }
      return idsOf.get(file)!;
    };
    for (const page of pages) {
      const html = readFileSync(path.join(OUT, page), "utf8");
      for (const [, href, anchor] of html.matchAll(/href="(\/[^"#?]*)#([^"]+)"/g)) {
        if (href.startsWith("/_next/")) continue;
        const target = href.endsWith("/") ? path.join(OUT, href, "index.html") : path.join(OUT, href);
        if (!existsSync(target)) continue; // the missing-page test reports this
        expect(ids(target).has(anchor), `${page} -> ${href}#${anchor}`).toBe(true);
      }
    }
  });
});
