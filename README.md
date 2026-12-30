# Concepts Visualized

[![Quality](https://github.com/sparjapati/concept-visualized/actions/workflows/quality.yml/badge.svg)](https://github.com/sparjapati/concept-visualized/actions/workflows/quality.yml)

Explore how software works through interactive simulations. Follow a request through Spring, see how two Java threads end up waiting on each other, or watch a circuit breaker respond to repeated failures.

[Browse concepts](https://concepts.sanjay-verma.in/) · [Follow the learning roadmap](https://concepts.sanjay-verma.in/roadmap/)

## Try an explainer

| Track | Start here |
| --- | --- |
| System design | [Circuit breaker](https://concepts.sanjay-verma.in/concepts/circuit-breaker/) |
| Java | [Deadlock](https://concepts.sanjay-verma.in/concepts/java-deadlock/) |
| Spring Boot | [Request lifecycle](https://concepts.sanjay-verma.in/concepts/spring-request-lifecycle/) |
| General | [How GPS works](https://concepts.sanjay-verma.in/concepts/how-gps-works/) |

Search the directory, [bookmark concepts and track your progress](https://concepts.sanjay-verma.in/progress/), and revisit saved pages offline. Use **Continue learning** on the homepage or dashboard to reopen your last concept. Each explainer has a three-question quiz and an autosaving notes field. Open **My notes** on the dashboard to revisit your notes. Clearing the text deletes a note. Progress, recent activity and notes stay in this browser.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The Next.js app uses TypeScript and Tailwind CSS. No backend or API keys are required.

## Add a concept

1. Register the concept in [lib/concepts.ts](lib/concepts.ts) and place it in [lib/roadmap.ts](lib/roadmap.ts).
2. Add a page under `app/concepts/<slug>/`. Use `conceptMetadata(slug)` for its canonical URL and social preview. Add tests for the simulation.
3. Include the slug in `PUBLISHED` when ready. Run `npm run gen:index` and include the generated index in your commit.
4. Run `npm run build` to export the site, lint the code, and run the full test suite.

## Check and deploy

Cloudflare Pages builds the main branch with `npm run build` and serves `out/`. The static export includes the [sitemap](https://concepts.sanjay-verma.in/sitemap.xml) and a 1200 × 630 PNG at `/previews/<slug>.png` for every published concept. The homepage and roadmap use the shared preview.

The Quality workflow runs on pull requests and pushes to main. A new run replaces any earlier run on the same ref. You can also start it manually from Actions. After building, run `npm run lighthouse` with Chrome installed to reproduce its mobile audits. The workflow saves reports for 14 days. See [lighthouserc.cjs](lighthouserc.cjs) for the audited pages and thresholds. Lighthouse runs separately from the Pages deployment.

## Mobile checks

Serve the production export locally with `python3 -m http.server 4178 --bind 127.0.0.1 --directory out`. Check the directory, roadmap, progress page and changed explainers at 320, 375 and 390 CSS pixels. Check for overlapping controls and horizontal scrolling, then save a bookmark, mark a concept complete and reload the dashboard. The mobile Lighthouse job also checks tap targets on the audited pages.

With the local export running, set `PW` and `EXE` as described in [the layout checker](scripts/check-layout.mjs) and run `node scripts/check-learning.mjs` to exercise quiz scoring, retries, notes and resume links in headless Chromium.
