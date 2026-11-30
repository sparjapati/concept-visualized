# system-design-visualized

A static Next.js + shadcn site of interactive system-design concept pages. Each page is a small, hands-on visualisation of one concept from Sanjay's notes in `learning-things/system-design/`.

## Stack and constraints

- Next.js (App Router), static export only: `output: "export"`, `trailingSlash: true`, `images: { unoptimized: true }`. No API routes, no basePath.
- shadcn/ui components in `components/ui/`, Tailwind, `motion` for animation, `next-themes` for light/dark, Vitest for tests.
- Site URL and notes URL live in one place: `lib/site.ts` (`SITE_URL`, `NOTES_BASE_URL`).
- Colour tokens (light + dark, in `app/globals.css`): `--flow-success` green = success/happy path, `--flow-failure` red = failure/rollback, `--flow-primary` blue = neutral primary flow, `--flow-side` orange = side path.
- Controls must be keyboard-operable and respect `prefers-reduced-motion`.
- Deploy: Netlify (`netlify.toml`, `npm run build` publishes `out/`).

## Adding a concept

1. Add (or confirm) its entry in `lib/concepts.ts` (`CONCEPTS`): slug, title, tagline, area, `noteFile`, `related`.
2. Write the pure simulation logic in `lib/sim/<x>.ts` with its tests in `tests/sim/<x>.test.ts` (test first).
3. Build the interactive UI in `components/sims/<x>/`.
4. Add the page `app/concepts/<slug>/page.tsx`.
5. Add the slug to `PUBLISHED` in `lib/concepts.ts`. The home page only lists published concepts, and `tests/build-output.test.ts` checks `out/concepts/<slug>/index.html` exists for each one.

## Content rules

- **Site and note must agree.** The page must say nothing the source note in `learning-things/system-design/` contradicts. If the site needs a correction, the note is fixed first (by Sanjay, in that repo); never edit `learning-things` from here.
- **Core only, with a "go deeper" link.** Each page covers the core idea interactively; depth lives in the note. Every page links to `noteUrl(concept)` (`https://github.com/sparjapati/learning-things/blob/main/system-design/<noteFile>`).
- **Analogies must keep the mapping to the original concept inline.** When giving a real-life analogy, label each element of the analogy with the technical thing it stands for, in the same sentence, e.g. "one key hangs by the door (**the object's monitor**); if someone has it you wait in the corridor (**the blocked queue**)". Don't tell a self-contained story and leave the reader to infer which part is the lock and which is incidental colour. If an element of the analogy has no counterpart in the real concept, drop it or mark it as incidental.
- **When a concept involves choosing between two or more approaches/options** (e.g. CP vs AP, SQL vs NoSQL, orchestration vs choreography), always answer "when designing a system, how do you decide which one applies?" with its own section: a decision checklist/criteria (questions to ask about the system's requirements, not just a description of each option), plus named real-world examples for each option.
  - The decision checklist itself must include a concrete real-life example for each option, per question, not just a separate "worked examples" list at the end. For every row/question add a real-life scenario illustrating each option's answer (e.g. a "Real-life example (CP)" / "Real-life example (AP)" column per row).
- Never put a real email address anywhere (code, copy, tests, docs); use `user@example.com`.

## Working agreements

- Commit only when Sanjay explicitly asks. Never push unasked.
- Never start the dev server in the background. If a browser check is needed, ask Sanjay to run `npm run dev`.
- Verify with `npm run lint`, `npm test`, `npm run build`. Run `npm test` again after the build so the build-output test executes against `out/`.
