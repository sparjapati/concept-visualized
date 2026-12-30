# concept-visualized (Concepts Visualized)

A static Next.js + shadcn site of interactive concept pages, grouped into tracks (`TRACKS` in `lib/concepts.ts`): System design, Java, Spring Boot and General. **This repo is the source of truth**: new concepts are researched and written here, straight into the page (`app/concepts/<slug>/content.tsx` + `page.tsx`). The early pages were first written from notes in a separate `learning-things` repo; that repo is no longer a source and is never edited from here.

## Mobile-first development

- Keep every page and interaction mobile friendly. Start at 320 CSS pixels, use readable text and wrapping layouts, and aim for 44 × 44 px touch controls. Keep keyboard focus visible and prevent horizontal page scrolling or overlapping controls.
- Before pushing or deploying UI changes, test the affected flows on a local server first. Use headless Chromium at 320, 375 and 390 px and a desktop width. Check navigation, touch interaction, light and dark themes, and persistence after reload where relevant. Fix regressions before release.

## Stack and constraints

- Keep personal learning data browser-local and preserve existing notes, bookmarks and progress.
- Next.js (App Router), static export only: `output: "export"`, `trailingSlash: true`, `images: { unoptimized: true }`. No API routes, no basePath.
- shadcn/ui components in `components/ui/`, Tailwind, animation via `requestAnimationFrame` (`useSimClock` in `hooks/use-sim-clock.ts`) and CSS transitions (no animation library), `next-themes` for light/dark, Vitest for tests.
- Site URL lives in one place: `lib/site.ts` (`SITE_URL`).
- Colour tokens (light + dark, in `app/globals.css`): `--flow-success` green = success/happy path, `--flow-failure` red = failure/rollback, `--flow-primary` blue = neutral primary flow, `--flow-side` orange = side path. `--entity-1…6` are categorical identity colours for servers, replicas or services (no success/failure meaning); use `entityColour(i)` / `entityColourOf(names, name)` from `components/viz/palette.ts`, never inline colour constants.
- Controls must be keyboard-operable and respect `prefers-reduced-motion`.
- Deploy: Cloudflare Pages (project `concept-visualized`, custom domain `concepts.sanjay-verma.in` via a CNAME at Hostinger, builds every push to `main`: build command `npm run build`, output `out`, framework preset None, no wrangler). Response headers (cache, service worker, CSP) live in `public/_headers`.

## Writing a concept (before any code)

A page is the whole explanation, so get the content right first:

1. **Agree the scope.** Which track and area it belongs to, which questions it answers, and whether it is one page or several. Ask when unsure; check first whether an existing page already covers it (then it's a new section there, not a new page).
   - **Ask whether it needs a simulation, with a recommendation.** Not every concept does. Recommend a main sim only when there is a real mechanism whose outcome the reader can change and compute (hash placement, quorum overlap, which cache answers when the network drops). For a concept that is mostly configuration, criteria or a fixed sequence (a manifest's fields, install requirements, a lifecycle diagram), recommend prose with static visuals, tables or a step-through instead. Say which you recommend and why, and let the user decide before building. A page without a sim skips the `lib/sim/` and `components/sims/` steps below and `StickySim`.
2. **Check every claim** against primary sources (specs, RFCs, official docs, source code) and make it current: versions, defaults, names, thresholds. Say which version a behaviour applies to when it changed. Never guess a default.
3. **Plan the content**: the core idea, the real mechanism the main sim will model, a real-life analogy, the "how to decide" table if options are compared, the limitation of whatever this replaced (successor rule), common mistakes, code snippets, takeaways.
4. **Snippets**: short and illustrative. JVM snippets in **Kotlin** (Java only when the point is Java-only syntax, and say so). Query/request snippets are complete, runnable bodies (e.g. `{ "query": { "match": { "title": "iphone" } } }`), not bare inner clauses; a genuine fragment (a `sort` option, a mapping property, a response excerpt) is labelled as one.

## Tracks, areas and the roadmap

- Each concept has a `track` (`system-design`, `java`, `spring-boot`, `general`) and an `area` (`ConceptArea`, a grouping inside the track) in `lib/concepts.ts`.
- **A new track** means: add it to the `Track` type and `TRACKS` (title, blurb), add its stages to `lib/roadmap.ts`, and the home page, roadmap, header track switcher and ⌘K groups pick it up automatically. Update the search tests' expected group lists.
- The roadmap (`lib/roadmap.ts`) is one learning order per track. A planned topic is `{ upcoming, blurb, why }` and shows "coming soon"; a built one is `{ slug, why }`.

## Adding a concept

1. Add (or confirm) its entry in `lib/concepts.ts` (`CONCEPTS`): slug, title, tagline, area, `track`, `tryIt` (what the main sim lets you do, shown on the home card), `related`.
2. Write the pure simulation logic in `lib/sim/<x>.ts` with its tests in `tests/sim/<x>.test.ts` (test first).
3. Build the interactive UI in `components/sims/<x>/`. The main sim models the real mechanism (real hash math, real thresholds, computed outcomes), not a slideshow; label illustrative numbers as illustrative.
4. Add the page `app/concepts/<slug>/page.tsx` (layout) and `content.tsx` (text and data), covering the whole planned content (see Content rules), built from the shared blocks in `components/concept/`.
5. Add three topic-specific quiz prompts and answers in `lib/quizzes.ts`. Add the slug to `PUBLISHED` in `lib/concepts.ts`. The home page only lists published concepts, and `tests/build-output.test.ts` checks `out/concepts/<slug>/index.html` exists for each one.
   Then `npm run gen:index` (also run by `npm run dev` / `npm run build`) refreshes `lib/site-index.generated.ts`, the slim index the header, ⌘K search and home page read; `tests/site-index.test.ts` fails while it is stale.
6. Replace its `upcoming` step in `lib/roadmap.ts` with `{ slug, why }` (or add one to its track's stage); `tests/roadmap.test.ts` checks every published concept appears exactly once.

## Shared components (reuse before building)

Before building a new visual or page section, reuse what exists; extract a new shared piece only once something is genuinely generic.

- `components/concept/` (page content): `ConceptPage` (title, tagline, the collapsible "On this page" list (`PageContents`, read on mount from every `data-toc` element, which `Section` sets), related links), `Section` (anchor-linked h2; `level={3}` when a page groups sections under its own h2s, e.g. chapters), `SubHeading` (h3 inside a section; `level={4}` under a level-3 section), `BulletList` (plain bullets; `spacing` tight for short points such as inside `ProsCons`, relaxed for sentence-length points in prose), `Analogy`, `DecisionTable`, `CheckMatrix` (criteria × options ticks), `Callout`, `InfoCard` + `InfoCardGrid`, `PitfallList` (common mistakes), `ProsCons` (strengths vs weaknesses side by side), `DataTable` (plain reference table: headers plus rows of cells), `Takeaways`, `TermList`, `CodeBlock`, `ConceptLink` (a link to another concept that renders as unlinked "coming soon" text until that slug is in `PUBLISHED`; use it for any link to a page not yet published, since `tests/build-output.test.ts` fails on dead internal links).
- `components/viz/` (interactive visuals): `SimFrame` (card with label, meta, controls area, footnote), `Legend`, `ShareBar`, `createSimStore` (one sim's reducer shared by the visual and the prose; gives `Provider`, `useSim` and a pre-wired `ShowMe` button), `ShowMeButton` (when it scrolls the page to its visual, it offers the `BackToText` chip from `back-to-text.tsx`, whose decisions are in `lib/back-to-text.ts`), `useStepPlayer` + `StepPlayer` (prev / next / play / reset for sequenced explanations), `framePlayerReducer` (`frame-player.ts`) + `useFramePlayer` (`use-frame-player.ts`) (a `createSimStore` reducer for a sim that steps through precomputed frames of a variant the reader or a prose "show me" picks; `useFramePlayer` drives auto-play, registers `useStopOnLeave`, and returns the shape `StepPlayer` renders), `OptionPicker` (a labelled single-choice toggle row, e.g. a sim's mode or fault), `FlowChain` (boxes joined by arrows, e.g. the hops a request takes), `StickySim` (keeps a page's main sim beside the prose from `lg` up, capped at the viewport height and scrolling inside if taller, so its controls stay reachable), `polar.ts` (circular SVG geometry), `palette.ts`.
- `components/ui/slider-value.ts`: `singleValue(v)` reads a single-thumb `Slider` callback value (scalar or array); the Slider renders one thumb for a scalar `value`/`defaultValue`, so pass a plain number rather than `[n]` for single sliders.
- `hooks/`: `useSimClock` (rAF tick that pauses when hidden or off-screen), `useReducedMotion`, `useStopOnLeave` (stops a sim when the reader leaves; see below), `useResumeSetting` (the header's "Resume simulations when I come back" setting, saved in localStorage via `lib/resume-setting.ts`, off by default, SSR-safe), `useCompletedConcepts` (concepts the reader marked completed with the end-of-page checkbox, `lib/completed-concepts.ts`; drives the roadmap ticks).
- `lib/stop-on-leave.ts`: the pure decisions behind `useStopOnLeave` (what to stop, resume or settle on leave and return), tested in `tests/viz/`.
- `components/settings-menu.tsx`: the header gear menu (beside the theme toggle) holding site settings, built on `DropdownMenuSwitchItem` from `components/ui/dropdown-menu.tsx`.
- **Every auto-running sim must register with `useStopOnLeave` so leaving the tab/app stops it.** That covers anything with a play, stream or timed animation state (`useStepPlayer` already registers itself). Pass `running`, a `stop` that flips the sim's own state so its controls visibly show it stopped (Play button showing, stream switch off), a `resume` that restarts what was running (only called when the reader turned the setting on), and `settle` for a one-shot transition with no Play control (jump to its end state). Scrolling a sim off-screen is not leaving: `useSimClock` just pauses its frames.
- Keep a page's text and data in a colocated `content.tsx`, and its layout in `page.tsx`.
- A page's metadata comes from `lib/metadata.ts`: `export const metadata: Metadata = conceptMetadata(SLUG)` on a concept page (title, tagline as description, canonical URL, Open Graph and Twitter tags with the shared `public/og.png`, which `scripts/render-og.mjs` renders), `pageMetadata(...)` on other pages.

## Layout and code rules

- **A main sim inside `StickySim` must fit 852px tall** (a 1280×900 screen beside the prose); taller ones scroll inside their box. Keep option rows short, reserve only the height a changing caption needs, and prefer showing only the controls that apply to the current choice.
- **No horizontal overflow at 390px wide.** Long inline code wraps (global rule in `app/globals.css`); don't add `shrink-0`/`whitespace-nowrap` to text that can be long; wrap rows of controls with `flex-wrap`.
- `OptionPicker` turns into a dropdown above 6 options (`MAX_BUTTON_OPTIONS`); keep button labels short so a row fits.
- **All sim timing goes through `useSimClock`** (directly or via the step/frame players). Never use `setInterval`, `setTimeout` loops or `performance.now()` for sim time: the clock applies the site-wide speed setting (`lib/sim-speed.ts`, 0.25×–2×) and stands still while paused.
- **A server `page.tsx` may import only components from a `"use client"` file.** Data (arrays, constants) it also needs goes in a plain `.ts` module, or the static export fails at prerender.
- Header: site / track switcher / concept switcher (`components/site-header.tsx`); the concept switcher lists only the current track's concepts.
- **Client components never import `lib/concepts.ts` or `lib/roadmap.ts`** (type-only imports are fine): they would ship the whole catalogue to every page. Read concepts and tracks from `lib/site-index.ts` instead; add a field to the generator (`scripts/gen-site-index.mjs`) only if a client component really needs it.

## Content rules

- **Complete, not a wall of prose.** A page covers its topic fully: the main sim (when the page has one) carries the core, and each further section gets a lighter visual where it helps (a small static or animated SVG, a step-through, or the main sim put into a preset state by a "show me" button). Where options are compared, use `DecisionTable` with a real-life example per option per row. A concept page ends with links to related published concepts (`related` in `lib/concepts.ts`).
- **Accuracy over completeness.** If a claim can't be verified, leave it out or say plainly that it is version-dependent or illustrative; label illustrative numbers in sims as illustrative.
- **Analogies must keep the mapping to the original concept inline.** When giving a real-life analogy, label each element of the analogy with the technical thing it stands for, in the same sentence, e.g. "one key hangs by the door (**the object's monitor**); if someone has it you wait in the corridor (**the blocked queue**)". Don't tell a self-contained story and leave the reader to infer which part is the lock and which is incidental colour. If an element of the analogy has no counterpart in the real concept, drop it or mark it as incidental.
- **When a concept involves choosing between two or more approaches/options** (e.g. CP vs AP, SQL vs NoSQL, orchestration vs choreography), always answer "when designing a system, how do you decide which one applies?" with its own section: a decision checklist/criteria (questions to ask about the system's requirements, not just a description of each option), plus named real-world examples for each option.
  - The decision checklist itself must include a concrete real-life example for each option, per question, not just a separate "worked examples" list at the end. For every row/question add a real-life scenario illustrating each option's answer (e.g. a "Real-life example (CP)" / "Real-life example (AP)" column per row).
- **A successor concept always explains the limitation of the one before it.** Whenever a page (or a section of one) presents something that replaced or improved on an earlier approach (HTTP/2 after HTTP/1.1, JWTs after server sessions, passkeys after passwords, G1/ZGC after older collectors, virtual threads after platform threads), first explain what the predecessor couldn't do or did badly, concretely and ideally shown in the sim or a small visual, then show how the successor fixes it and what it costs in return. In a chain of successors (1.0 → 1.1 → 2 → 3), every step names the limitation that motivated the next. Never introduce a successor as just "the newer way".
- Never put a real email address anywhere (code, copy, tests, docs); use `user@example.com`.

## Working agreements

- **Prioritise what system design interviews usually ask.** When picking what to build next from the backlog (or choosing without asking), take the most interview-essential topics first: the classic "design X" case studies (URL shortener, chat, news feed, video streaming, ride hailing, web crawler, key-value store, payment system…) and core building blocks, ahead of niche topics, even if that skips the file's order.
- **Case study pages** (area `"Case Studies"`, system-design track) follow the interview flow: requirements (functional and non-functional), back-of-the-envelope estimates, API, data model, high-level design (`FlowChain` or a diagram), deep dives (each with a sim, step-through or visual), bottlenecks and trade-offs, and the follow-up questions interviewers ask. The main sim models that system's core mechanism, and each deep dive links the concept page that covers it in depth.
- **Concept backlog: `concepts-to-be-added.md`.** When the user mentions a concept to add later, add one line there. At the start of every session, if the file lists anything, remind the user of what is still left (titles only, briefly). When a listed concept's page is published, remove its line in the same commit.
- **Standing instructions go in CLAUDE.md, not only in memory.** When the user says something should hold across sessions ("from now on", "always", "remind me", "keep track of"), write it into this file (or their global CLAUDE.md if it isn't specific to this repo) so every session sees it. Memory is only for supporting context.

- **Verify**, in this order: `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, then stop any running dev server and `npm run build` (a build while `next dev` runs leaves the dev server serving stale modules, e.g. "unknown concept slug" 500s), then `npx vitest run` again so the build-output test runs against `out/`. Restart the dev server afterwards if it was running.
- **Check layout without a browser window**: with the dev server up, `PW=<playwright-core path> EXE=<chrome-headless-shell path> node scripts/check-layout.mjs` (headless; a cached copy usually lives under `~/.npm/_npx/*/node_modules/playwright-core` and `~/Library/Caches/ms-playwright/chromium_headless_shell-*/`). It reports phone overflow, sims taller than 852px and console errors. Never open pages in the user's browser and never check the deployed Cloudflare Pages site; `curl` the dev server for 200s.
- Don't start the dev server unless the user asks; when asked, run it in the background and stop it before a build.
- **Once a change is verified, commit and push it without asking.** No AI attribution lines in commit messages. Never commit secrets or `.claude/settings.local.json`.
- Building several pages in parallel (subagents): each builder touches only its own `lib/sim/<x>.ts`, tests, `components/sims/<x>/` and `app/concepts/<slug>/`; the main session integrates the shared files (`lib/concepts.ts`, `lib/roadmap.ts`) and runs the full verification once.
