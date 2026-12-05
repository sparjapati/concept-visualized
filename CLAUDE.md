# system-design-visualized (Concepts Visualized)

A static Next.js + shadcn site of interactive concept pages, grouped into tracks (`TRACKS` in `lib/concepts.ts`): System design, Java, Spring Boot and General. Each page is a small, hands-on visualisation of one concept from Sanjay's notes in the matching `learning-things/` folder (`system-design/`, `java/`, `spring-boot/`, `general/`).

## Stack and constraints

- Next.js (App Router), static export only: `output: "export"`, `trailingSlash: true`, `images: { unoptimized: true }`. No API routes, no basePath.
- shadcn/ui components in `components/ui/`, Tailwind, animation via `requestAnimationFrame` (`useSimClock` in `hooks/use-sim-clock.ts`) and CSS transitions (`motion` is installed but not used so far), `next-themes` for light/dark, Vitest for tests.
- Site URL lives in one place: `lib/site.ts` (`SITE_URL`).
- Colour tokens (light + dark, in `app/globals.css`): `--flow-success` green = success/happy path, `--flow-failure` red = failure/rollback, `--flow-primary` blue = neutral primary flow, `--flow-side` orange = side path. `--entity-1…6` are categorical identity colours for servers, replicas or services (no success/failure meaning); use `entityColour(i)` / `entityColourOf(names, name)` from `components/viz/palette.ts`, never inline colour constants.
- Controls must be keyboard-operable and respect `prefers-reduced-motion`.
- Deploy: Netlify (`netlify.toml`, `npm run build` publishes `out/`).

## Where concepts come from (the notes repo)

Every page starts from a note in `../learning-things/<category>/<name>.md` (sibling folder; its own `CLAUDE.md` holds the full rules). When adding or changing a concept, work in both repos:

1. **Fix or write the note first.** Check every claim is accurate and current (versions, defaults, names). The note needs:
   - an explanation with a real-life analogy whose every element is labelled inline with the technical thing it stands for;
   - a "how to decide" decision checklist with a real-life example per option per row whenever options are compared;
   - short illustrative snippets, JVM ones in **Kotlin** (Java only for Java-only syntax, and say so); query/request snippets as complete, runnable bodies;
   - cross-references as standard markdown links whose text is the bare concept name (`[java-concurrency](../java/java-concurrency.md)`), with a matching "See also" backlink in the related note;
   - no real email addresses (`user@example.com`).
2. **Diagrams** in a note live in its category's `images/` folder and are made only on Eraser.io via the `eraser` MCP; load the notes repo's `eraser-diagrams` skill first. Never draw them another way.
3. **Update `learning-things/README.md`**: one line per note under its category section, linking the category-prefixed path; refresh the line when a note's coverage changes; keep sections and entries sorted alphabetically.
4. A related small addition goes into the existing note as a section; a standalone concept gets a new note (in the right category folder; ask before creating a new category) plus cross-links.

## Tracks, areas and the roadmap

- Each concept has a `track` (`system-design`, `java`, `spring-boot`, `general`) and an `area` (`ConceptArea`, a grouping inside the track) in `lib/concepts.ts`.
- **A new track** means: add it to the `Track` type and `TRACKS` (title, blurb), add its stages to `lib/roadmap.ts`, and the home page, roadmap, header track switcher and ⌘K groups pick it up automatically. Update the search tests' expected group lists.
- The roadmap (`lib/roadmap.ts`) is one learning order per track. A planned topic is `{ upcoming, blurb, why }` and shows "coming soon"; a built one is `{ slug, why }`.

## Adding a concept

1. Add (or confirm) its entry in `lib/concepts.ts` (`CONCEPTS`): slug, title, tagline, area, `track`, `tryIt` (what the main sim lets you do, shown on the home card), `related`.
2. Write the pure simulation logic in `lib/sim/<x>.ts` with its tests in `tests/sim/<x>.test.ts` (test first).
3. Build the interactive UI in `components/sims/<x>/`. The main sim models the real mechanism (real hash math, real thresholds, computed outcomes), not a slideshow; label illustrative numbers as illustrative.
4. Add the page `app/concepts/<slug>/page.tsx`, covering the whole source note (every section and fact; see Content rules), built from the shared blocks in `components/concept/`.
5. Add the slug to `PUBLISHED` in `lib/concepts.ts`. The home page only lists published concepts, and `tests/build-output.test.ts` checks `out/concepts/<slug>/index.html` exists for each one.
6. Replace its `upcoming` step in `lib/roadmap.ts` with `{ slug, why }` (or add one to its track's stage); `tests/roadmap.test.ts` checks every published concept appears exactly once.

## Shared components (reuse before building)

Before building a new visual or page section, reuse what exists; extract a new shared piece only once something is genuinely generic.

- `components/concept/` (page content): `ConceptPage` (title, tagline, related links), `Section` (anchor-linked h2; `level={3}` when a page groups sections under its own h2s, e.g. chapters), `SubHeading` (h3 inside a section; `level={4}` under a level-3 section), `BulletList` (plain bullets; `spacing` tight for short points such as inside `ProsCons`, relaxed for sentence-length points in prose), `Analogy`, `DecisionTable`, `CheckMatrix` (criteria × options ticks), `Callout`, `InfoCard` + `InfoCardGrid`, `PitfallList` (common mistakes), `ProsCons` (strengths vs weaknesses side by side), `DataTable` (plain reference table: headers plus rows of cells), `Takeaways`, `TermList`, `CodeBlock`.
- `components/viz/` (interactive visuals): `SimFrame` (card with label, meta, controls area, footnote), `Legend`, `ShareBar`, `createSimStore` (one sim's reducer shared by the visual and the prose; gives `Provider`, `useSim` and a pre-wired `ShowMe` button), `ShowMeButton`, `useStepPlayer` + `StepPlayer` (prev / next / play / reset for sequenced explanations), `framePlayerReducer` (`frame-player.ts`) + `useFramePlayer` (`use-frame-player.ts`) (a `createSimStore` reducer for a sim that steps through precomputed frames of a variant the reader or a prose "show me" picks; `useFramePlayer` drives auto-play, registers `useStopOnLeave`, and returns the shape `StepPlayer` renders), `OptionPicker` (a labelled single-choice toggle row, e.g. a sim's mode or fault), `FlowChain` (boxes joined by arrows, e.g. the hops a request takes), `StickySim` (keeps a page's main sim beside the prose from `lg` up, capped at the viewport height and scrolling inside if taller, so its controls stay reachable), `polar.ts` (circular SVG geometry), `palette.ts`.
- `components/ui/slider-value.ts`: `singleValue(v)` reads a single-thumb `Slider` callback value (scalar or array); the Slider renders one thumb for a scalar `value`/`defaultValue`, so pass a plain number rather than `[n]` for single sliders.
- `hooks/`: `useSimClock` (rAF tick that pauses when hidden or off-screen), `useReducedMotion`, `useStopOnLeave` (stops a sim when the reader leaves; see below), `useResumeSetting` (the header's "Resume simulations when I come back" setting, saved in localStorage via `lib/resume-setting.ts`, off by default, SSR-safe).
- `lib/stop-on-leave.ts`: the pure decisions behind `useStopOnLeave` (what to stop, resume or settle on leave and return), tested in `tests/viz/`.
- `components/settings-menu.tsx`: the header gear menu (beside the theme toggle) holding site settings, built on `DropdownMenuSwitchItem` from `components/ui/dropdown-menu.tsx`.
- **Every auto-running sim must register with `useStopOnLeave` so leaving the tab/app stops it.** That covers anything with a play, stream or timed animation state (`useStepPlayer` already registers itself). Pass `running`, a `stop` that flips the sim's own state so its controls visibly show it stopped (Play button showing, stream switch off), a `resume` that restarts what was running (only called when the reader turned the setting on), and `settle` for a one-shot transition with no Play control (jump to its end state). Scrolling a sim off-screen is not leaving: `useSimClock` just pauses its frames.
- Keep a page's text and data in a colocated `content.tsx`, and its layout in `page.tsx`.

## Layout and code rules

- **A main sim inside `StickySim` must fit 852px tall** (a 1280×900 screen beside the prose); taller ones scroll inside their box. Keep option rows short, reserve only the height a changing caption needs, and prefer showing only the controls that apply to the current choice.
- **No horizontal overflow at 390px wide.** Long inline code wraps (global rule in `app/globals.css`); don't add `shrink-0`/`whitespace-nowrap` to text that can be long; wrap rows of controls with `flex-wrap`.
- `OptionPicker` turns into a dropdown above 6 options (`MAX_BUTTON_OPTIONS`); keep button labels short so a row fits.
- **All sim timing goes through `useSimClock`** (directly or via the step/frame players). Never use `setInterval`, `setTimeout` loops or `performance.now()` for sim time: the clock applies the site-wide speed setting (`lib/sim-speed.ts`, 0.25×–2×) and stands still while paused.
- **A server `page.tsx` may import only components from a `"use client"` file.** Data (arrays, constants) it also needs goes in a plain `.ts` module, or the static export fails at prerender.
- Header: site / track switcher / concept switcher (`components/site-header.tsx`); the concept switcher lists only the current track's concepts.

## Content rules

- **Site and note must agree.** The page must say nothing its source note in `learning-things/` contradicts. If the site needs a correction, fix the note first (in that repo, following its `CLAUDE.md`), then the page.
- **The whole note, and no references to it.** A page covers every section and fact of its source note, not just the core, without becoming a wall of pasted prose: the main sim carries the core, and each further section gets a lighter visual where it helps (a small static or animated SVG, a step-through, or the main sim put into a preset state by a "show me" button). Where the note compares options, use `DecisionTable` with a real-life example per option per row. The notes are only the source for writing the page text: the site never links to them or mentions them. A concept page ends with links to related published concepts.
- **Analogies must keep the mapping to the original concept inline.** When giving a real-life analogy, label each element of the analogy with the technical thing it stands for, in the same sentence, e.g. "one key hangs by the door (**the object's monitor**); if someone has it you wait in the corridor (**the blocked queue**)". Don't tell a self-contained story and leave the reader to infer which part is the lock and which is incidental colour. If an element of the analogy has no counterpart in the real concept, drop it or mark it as incidental.
- **When a concept involves choosing between two or more approaches/options** (e.g. CP vs AP, SQL vs NoSQL, orchestration vs choreography), always answer "when designing a system, how do you decide which one applies?" with its own section: a decision checklist/criteria (questions to ask about the system's requirements, not just a description of each option), plus named real-world examples for each option.
  - The decision checklist itself must include a concrete real-life example for each option, per question, not just a separate "worked examples" list at the end. For every row/question add a real-life scenario illustrating each option's answer (e.g. a "Real-life example (CP)" / "Real-life example (AP)" column per row).
- **A successor concept always explains the limitation of the one before it.** Whenever a page (or a section of one) presents something that replaced or improved on an earlier approach (HTTP/2 after HTTP/1.1, JWTs after server sessions, passkeys after passwords, G1/ZGC after older collectors, virtual threads after platform threads), first explain what the predecessor couldn't do or did badly, concretely and ideally shown in the sim or a small visual, then show how the successor fixes it and what it costs in return. In a chain of successors (1.0 → 1.1 → 2 → 3), every step names the limitation that motivated the next. Never introduce a successor as just "the newer way".
- Never put a real email address anywhere (code, copy, tests, docs); use `user@example.com`.

## Working agreements

- **Verify**, in this order: `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, then stop any running dev server and `npm run build` (a build while `next dev` runs leaves the dev server serving stale modules, e.g. "unknown concept slug" 500s), then `npx vitest run` again so the build-output test runs against `out/`. Restart the dev server afterwards if it was running.
- **Check layout without a browser window**: with the dev server up, `PW=<playwright-core path> EXE=<chrome-headless-shell path> node scripts/check-layout.mjs` (headless; a cached copy usually lives under `~/.npm/_npx/*/node_modules/playwright-core` and `~/Library/Caches/ms-playwright/chromium_headless_shell-*/`). It reports phone overflow, sims taller than 852px and console errors. Never open pages in Sanjay's browser and never check the Netlify site; `curl` the dev server for 200s.
- Don't start the dev server unless Sanjay asks; when asked, run it in the background and stop it before a build.
- **Once a change is verified, commit and push it without asking**, here and in `learning-things` for the notes it touched. No AI attribution lines in commit messages. Never commit secrets or `.claude/settings.local.json`.
- Building several pages in parallel (subagents): each builder touches only its own note, `lib/sim/<x>.ts`, tests, `components/sims/<x>/` and `app/concepts/<slug>/`; the main session integrates the shared files (`lib/concepts.ts`, `lib/roadmap.ts`, `learning-things/README.md`) and runs the full verification once.
