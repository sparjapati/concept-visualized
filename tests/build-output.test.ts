import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLISHED, getConcept } from "@/lib/concepts";
import { SITE_URL } from "@/lib/site";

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

  it("ships a sitemap listing every published concept, and a robots.txt pointing at it", () => {
    const sitemap = readFileSync(path.join(OUT, "sitemap.xml"), "utf8");
    expect(sitemap).toContain(`<loc>${SITE_URL}/roadmap/</loc>`);
    for (const slug of PUBLISHED) expect(sitemap, slug).toContain(`<loc>${SITE_URL}/concepts/${slug}/</loc>`);
    expect(readFileSync(path.join(OUT, "robots.txt"), "utf8")).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
  });

  it("gives concept pages a canonical URL and link-preview tags, with an image that exists", () => {
    const slug = [...PUBLISHED][0];
    const html = readFileSync(path.join(OUT, "concepts", slug, "index.html"), "utf8");
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/concepts/${slug}/"/>`);
    const title = getConcept(slug).title.replace(/&/g, "&amp;");
    expect(html).toContain(`<meta property="og:title" content="${title}"/>`);
    expect(html).toContain(`<meta property="og:url" content="${SITE_URL}/concepts/${slug}/"/>`);
    expect(html).toContain(`<meta property="og:image" content="${SITE_URL}/previews/${slug}.png"/>`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image"/>');
    expect(existsSync(path.join(OUT, "og.png"))).toBe(true);
    const home = readFileSync(path.join(OUT, "index.html"), "utf8");
    expect(home).toContain(`<link rel="canonical" href="${SITE_URL}/"/>`);
  });

  it("exports a 1200×630 social card for each published concept", () => {
    for (const slug of PUBLISHED) {
      const html = readFileSync(path.join(OUT, "concepts", slug, "index.html"), "utf8");
      const file = `previews/${slug}.png`;
      for (const tag of ["og:image", "twitter:image"]) {
        expect(html, slug).toContain(`"${tag}" content="${SITE_URL}/${file}"`);
      }
      const png = readFileSync(path.join(OUT, file));
      expect(png.toString("ascii", 1, 4)).toBe("PNG");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });

  it("links the local progress dashboard and supports bookmarking every concept", () => {
    const dashboard = readFileSync(path.join(OUT, "progress/index.html"), "utf8");
    expect(dashboard).toContain('id="bookmarks"');
    expect(dashboard).toContain('id="completed"');
    for (const page of ["", "roadmap", ...[...PUBLISHED].map(slug => "concepts/" + slug)]) {
      const html = readFileSync(path.join(OUT, page, "index.html"), "utf8");
      expect(html, page).toContain('href="/progress/"');
      if (page.startsWith("concepts/")) expect(html, page).toContain('aria-label="Bookmark ');
    }
  });

  it("ships one quiz and a labelled notes field on every concept", () => {
    for (const slug of PUBLISHED) {
      const html = readFileSync(path.join(OUT, "concepts", slug, "index.html"), "utf8");
      expect(html.match(/id="quick-quiz"/g), slug).toHaveLength(1);
      expect(html.match(/id="personal-note"/g), slug).toHaveLength(1);
      expect(html, slug).toContain('for="personal-note"');
    }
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
