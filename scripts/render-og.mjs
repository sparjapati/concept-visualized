/**
 * Renders the site-wide link-preview image, public/og.png (1200×630), in a headless Chromium.
 * Run after changing the design below:
 *   PW=<path to playwright-core> EXE=<path to chrome-headless-shell> node scripts/render-og.mjs
 */
import { createRequire } from "module";
import { readFileSync } from "fs";
import path from "path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const font = (f) => readFileSync(path.join(root, "node_modules/next/dist/next-devtools/server/font", f)).toString("base64");

const html = `<!doctype html><html><head><style>
@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font("geist-latin.woff2")}) format("woff2"); font-weight: 100 900; }
@font-face { font-family: GeistMono; src: url(data:font/woff2;base64,${font("geist-mono-latin.woff2")}) format("woff2"); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; font-family: Geist, system-ui, sans-serif; color: #0a0a0a; background: #fff; position: relative; overflow: hidden; }
.grid { position: absolute; inset: 0; background-image: radial-gradient(circle, oklch(0.87 0 0) 1.2px, transparent 1.2px); background-size: 28px 28px; mask-image: linear-gradient(90deg, transparent 0%, #000 55%); }
.text { position: absolute; left: 80px; top: 92px; width: 640px; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; }
.eyebrow { margin-top: 64px; display: flex; align-items: center; gap: 10px; font-family: GeistMono, monospace; font-size: 18px; letter-spacing: 0.18em; text-transform: uppercase; color: #525252; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: oklch(0.55 0.19 255); }
h1 { margin-top: 18px; font-size: 68px; line-height: 1.04; font-weight: 600; letter-spacing: -0.035em; }
p { margin-top: 26px; font-size: 26px; line-height: 1.4; color: #525252; }
.tracks { position: absolute; left: 80px; bottom: 64px; display: flex; gap: 12px; }
.tracks span { border: 1.5px solid #e5e5e5; border-radius: 10px; padding: 8px 16px; font-size: 20px; font-weight: 500; background: #fff; }
svg.flow { position: absolute; right: 40px; top: 120px; }
</style></head><body>
<div class="grid"></div>
<div class="text">
  <div class="brand">
    <svg width="52" height="52" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#1f6fd6"/><g transform="translate(4 4)" fill="none" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m10.586 5.414-5.172 5.172"/><path d="m18.586 13.414-5.172 5.172"/><path d="M6 12h12"/><circle cx="12" cy="20" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="20" cy="12" r="2"/><circle cx="4" cy="12" r="2"/></g></svg>
    Concepts Visualized
  </div>
  <div class="eyebrow"><span class="dot"></span>Interactive explainers</div>
  <h1>Concepts, one simulation at a time</h1>
  <p>Change the inputs, break something, and watch how the system responds.</p>
</div>
<div class="tracks"><span>System design</span><span>Java</span><span>Spring Boot</span><span>General</span></div>
<svg class="flow" width="400" height="400" viewBox="0 0 400 400" fill="none" stroke-linecap="round">
  <g stroke-width="5">
    <path d="M70 200 H170" stroke="oklch(0.55 0.19 255)"/>
    <path d="M230 200 C270 200 270 90 320 90" stroke="oklch(0.62 0.17 150)"/>
    <path d="M230 200 H320" stroke="oklch(0.62 0.17 150)"/>
    <path d="M230 200 C270 200 270 310 320 310" stroke="oklch(0.58 0.22 27)" stroke-dasharray="2 14"/>
    <path d="M200 230 C200 290 120 300 110 340" stroke="oklch(0.65 0.18 55)" stroke-dasharray="14 12"/>
  </g>
  <circle cx="50" cy="200" r="22" fill="#fff" stroke="oklch(0.55 0.19 255)" stroke-width="5"/>
  <rect x="170" y="170" width="60" height="60" rx="14" fill="oklch(0.55 0.19 255)"/>
  <rect x="320" y="66" width="56" height="48" rx="12" fill="#fff" stroke="oklch(0.62 0.17 150)" stroke-width="5"/>
  <rect x="320" y="176" width="56" height="48" rx="12" fill="#fff" stroke="oklch(0.62 0.17 150)" stroke-width="5"/>
  <rect x="320" y="286" width="56" height="48" rx="12" fill="#fff" stroke="oklch(0.58 0.22 27)" stroke-width="5"/>
  <path d="M338 300 l20 20 M358 300 l-20 20" stroke="oklch(0.58 0.22 27)" stroke-width="5"/>
  <circle cx="110" cy="352" r="16" fill="oklch(0.65 0.18 55)"/>
</svg>
</body></html>`;

const { chromium } = createRequire(import.meta.url)(process.env.PW);
const browser = await chromium.launch({ headless: true, executablePath: process.env.EXE });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(root, "public/og.png") });
await browser.close();
console.log("wrote public/og.png");
