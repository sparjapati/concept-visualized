/**
 * Layout check for every published page, in a headless Chromium (nothing opens on screen):
 * horizontal overflow at 390px, header overflow or overlap, sim frames wider than themselves, main sims
 * taller than the 852px a 1280x900 screen shows beside the prose, and console errors.
 * Needs the dev server on :3000 and a local playwright-core plus a Chromium headless shell:
 *   PW=<path to playwright-core> EXE=<path to chrome-headless-shell> node scripts/check-layout.mjs [slug...]
 * Screenshots of pages with problems go to OUT (default: /tmp). No slugs: every published page.
 */
import { createRequire } from "module";
import { readFileSync } from "fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW);
const published = () => {
  const src = readFileSync(new URL("../lib/concepts.ts", import.meta.url), "utf8");
  return src.split("new Set([")[1].split("]);")[0].match(/"([a-z0-9-]+)"/g).map((s) => s.slice(1, -1));
};
const slugs = process.argv.length > 2 ? process.argv.slice(2) : published();
const base = "http://localhost:3000";
const out = process.env.OUT ?? "/tmp";
const browser = await chromium.launch({ headless: true, executablePath: process.env.EXE });
const results = [];
for (const [vw, vh, tag] of [[1280, 900, "desktop"], [390, 844, "phone"]]) {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  for (const path of ["/", "/roadmap/", ...slugs.map((s) => `/concepts/${s}/`)]) {
    errors.length = 0;
    await page.goto(base + path, { waitUntil: "networkidle", timeout: 120000 });
    await page.waitForTimeout(300);
    // Scroll into the page first: the sticky header slides away on scroll down, giving the main sim its full height.
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(400);
    const r = await page.evaluate(([vw]) => {
      const doc = document.documentElement;
      const issues = [];
      if (doc.scrollWidth > vw + 1) issues.push(`page overflows horizontally: ${doc.scrollWidth}px`);
      const header = document.querySelector("header > div");
      if (header && header.scrollWidth > header.clientWidth + 1) issues.push(`header overflows by ${header.scrollWidth - header.clientWidth}px`);
      // The breadcrumb can shrink below its content without overflowing the header, sliding under the buttons instead.
      const crumbs = header ? [...header.querySelectorAll("nav *")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0) : [];
      const actions = header?.lastElementChild?.getBoundingClientRect();
      const crumbRight = Math.max(0, ...crumbs.map((r) => r.right));
      if (actions && crumbRight > actions.left + 1) issues.push(`header breadcrumb runs ${Math.round(crumbRight - actions.left)}px under the buttons`);
      const sticky = document.querySelector("div.lg\\:sticky");
      let stickyH = null;
      if (sticky) {
        stickyH = sticky.scrollHeight;
        if (vw >= 1024 && sticky.scrollHeight > sticky.clientHeight + 2) issues.push(`main sim ${sticky.scrollHeight}px > ${sticky.clientHeight}px visible (scrolls inside)`);
      }
      // anything wider than its sim frame
      document.querySelectorAll("section, [class*='rounded-2xl'][class*='border']").forEach((f) => {
        if (!f.className.includes("rounded-2xl")) return;
        if (f.scrollWidth > f.clientWidth + 2) {
          const label = f.querySelector("p")?.textContent?.slice(0, 40);
          issues.push(`frame "${label}" overflows by ${f.scrollWidth - f.clientWidth}px`);
        }
      });
      return { issues, stickyH };
    }, [vw, vh]);
    if (r.issues.length || errors.length) {
      const name = `${tag}-${path.replace(/\//g, "_")}.png`;
      await page.screenshot({ path: `${out}/${name}`, fullPage: false });
    }
    results.push({ tag, path, stickyH: r.stickyH, issues: r.issues, errors: [...new Set(errors)].slice(0, 3) });
  }
  await page.close();
}
await browser.close();
for (const r of results) {
  if (r.issues.length || r.errors.length) console.log(`${r.tag} ${r.path} sim=${r.stickyH}\n  - ${[...r.issues, ...r.errors.map((e) => "console: " + e)].join("\n  - ")}`);
}
const tall = results.filter((r) => r.tag === "desktop" && r.stickyH).sort((a, b) => b.stickyH - a.stickyH).slice(0, 12);
console.log("tallest main sims (desktop):", tall.map((r) => `${r.path.split("/")[2]}=${r.stickyH}`).join(", "));
console.log("checked", results.length, "page views");
