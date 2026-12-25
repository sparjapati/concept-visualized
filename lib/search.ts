/**
 * Site search over the published concept pages (plus Home and the Roadmap) and the site’s actions
 * (theme, settings), used by the header’s concept switcher and the ⌘K palette. Every word of the
 * query must appear somewhere in an entry; entries rank by where the words matched: title first,
 * then the subtitle, then the hidden keywords. Pure.
 */
import { CONCEPTS, PUBLISHED, TRACKS, type Track } from "@/lib/concepts";
import { ROADMAP, isPublishedStep } from "@/lib/roadmap";
import { SPEEDS, speedLabel, type Speed } from "@/lib/sim-speed";

export type SearchEntry = {
  /** Unique key: the slug, "home" / "roadmap", or an action id. */
  id: string;
  /** Where a page lives; null for an action, which the caller runs by id. */
  href: string | null;
  title: string;
  /** A short second line: the concept’s area, or what the page is. */
  subtitle: string;
  /** Extra text that can match but isn’t shown. */
  body: string;
  kind: "concept" | "page" | "track" | "action";
  /** For a concept: the track it belongs to, which is also its palette group. */
  track?: Track;
  /** For an action that is a setting: whether it is currently on. */
  checked?: boolean;
};

export type Theme = "light" | "dark" | "system";
export type ActionId = "theme-light" | "theme-dark" | "theme-system" | "resume-toggle" | `speed-${Speed}` | "open-settings";

/** The palette’s actions, labelled for the current theme and settings. */
export function actionEntries(state: { theme: Theme | undefined; resume: boolean; speed?: Speed }): SearchEntry[] {
  const action = (id: ActionId, title: string, subtitle: string, body: string, checked?: boolean): SearchEntry => ({
    id,
    href: null,
    title,
    subtitle,
    body,
    kind: "action",
    ...(checked === undefined ? {} : { checked }),
  });
  return [
    action("theme-light", "Light theme", "Theme", "white day bright appearance mode colour color switch", state.theme === "light"),
    action("theme-dark", "Dark theme", "Theme", "black night dim appearance mode colour color switch", state.theme === "dark"),
    action("theme-system", "Match device theme", "Theme", "system auto automatic os default appearance mode", state.theme === "system"),
    action(
      "resume-toggle",
      "Resume simulations when I come back",
      state.resume ? "Setting · on: turn off" : "Setting · off: turn on",
      "settings preference pause play tab app return toggle",
    ),
    ...SPEEDS.map((s) =>
      action(
        `speed-${s}`,
        `Simulation speed ${speedLabel(s)}`,
        s === 1 ? "Speed · normal" : s < 1 ? "Speed · slower" : "Speed · faster",
        "slow fast faster slower pace animation play rate setting",
        (state.speed ?? 1) === s,
      ),
    ),
    action("open-settings", "Open settings", "Settings menu", "preferences options gear configure"),
  ];
}

export function searchEntries(): SearchEntry[] {
  const concepts: SearchEntry[] = CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map((c) => ({
    id: c.slug,
    href: `/concepts/${c.slug}/`,
    title: c.title,
    subtitle: c.area,
    body: `${c.tagline} ${c.tryIt} ${TRACKS.find((t) => t.id === c.track)!.title}`,
    kind: "concept",
    track: c.track,
  }));
  return [
    ...concepts,
    { id: "roadmap", href: "/roadmap/", title: "Roadmap", subtitle: "Learn the concepts in order", body: "path order stages learn", kind: "page" },
    { id: "home", href: "/", title: "Home", subtitle: "Every concept", body: "all concepts index", kind: "page" },
  ];
}

export const trackEntryId = (t: Track) => `track:${t}`;

/**
 * The tracks, for the header's track switcher. Each opens the track's first published concept in
 * roadmap order (so the header then offers that track's concepts), or its home section if none.
 */
export function trackEntries(): SearchEntry[] {
  return TRACKS.map((t) => {
    const concepts = CONCEPTS.filter((c) => c.track === t.id && PUBLISHED.has(c.slug));
    const first = ROADMAP.filter((s) => s.track === t.id)
      .flatMap((s) => s.steps)
      .find((step) => isPublishedStep(step) && PUBLISHED.has(step.slug));
    const slug = first && isPublishedStep(first) ? first.slug : concepts[0]?.slug;
    return {
      id: trackEntryId(t.id),
      href: slug ? `/concepts/${slug}/` : `/#${t.id}`,
      title: t.title,
      subtitle: `${concepts.length} concept${concepts.length === 1 ? "" : "s"}`,
      body: `${t.blurb} ${concepts.map((c) => c.title).join(" ")}`,
      kind: "page",
    };
  });
}

/**
 * The tracks, for the ⌘K palette: each goes to the track's section on the home page. This is how phones switch
 * track, since the header hides its track switcher below the sm breakpoint. Only the track's own words match, so
 * a concept's name still finds the concept rather than its track.
 */
export function paletteTrackEntries(): SearchEntry[] {
  return TRACKS.map((t) => {
    const count = CONCEPTS.filter((c) => c.track === t.id && PUBLISHED.has(c.slug)).length;
    return {
      id: trackEntryId(t.id),
      href: `/#${t.id}`,
      title: `${t.title} track`,
      subtitle: `${count} concept${count === 1 ? "" : "s"} · on the home page`,
      body: `${t.blurb} switch track topic section`,
      kind: "track",
    };
  });
}

const normalise = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const words = (q: string) => normalise(q).split(/[^a-z0-9/.+]+/).filter(Boolean);

/** How well one query word matches a field: a word start beats the middle of a word. */
function fieldScore(field: string, word: string): number {
  const f = normalise(field);
  const at = f.indexOf(word);
  if (at === -1) return 0;
  if (at === 0) return 3;
  return /[^a-z0-9]/.test(f[at - 1]) ? 2 : 1;
}

/**
 * Entries matching every word of `query`, best first. An empty query returns every entry in its
 * original order (concepts in roadmap order, then the pages).
 */
export function search(query: string, entries: SearchEntry[] = searchEntries()): SearchEntry[] {
  const ws = words(query);
  if (ws.length === 0) return entries;
  const scored: { entry: SearchEntry; score: number; index: number }[] = [];
  entries.forEach((entry, index) => {
    let score = 0;
    for (const w of ws) {
      const title = fieldScore(entry.title, w) * 10;
      const subtitle = fieldScore(entry.subtitle, w) * 3;
      const body = fieldScore(entry.body, w);
      const best = Math.max(title, subtitle, body);
      if (best === 0) return;
      score += best;
    }
    scored.push({ entry, score, index });
  });
  return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((s) => s.entry);
}

/** Concepts are grouped by their track, so each track gets its own labelled section. */
export type Group = "actions" | "current" | "tracks" | Track | "pages";

export const GROUP_LABELS: Record<Group, string> = {
  actions: "Settings",
  current: "Current page",
  tracks: "Tracks",
  ...(Object.fromEntries(TRACKS.map((t) => [t.id, `${t.title} concepts`])) as Record<Track, string>),
  pages: "Pages",
};

const kindGroup = (e: SearchEntry): Group =>
  e.kind === "action" ? "actions" : e.kind === "track" ? "tracks" : e.kind === "concept" ? (e.track ?? "system-design") : "pages";

/**
 * The ⌘K palette’s list, grouped under labels. With an empty query: settings first, then the page
 * being viewed, then the tracks, then the concepts track by track, then the other pages. With a query: the ranked results, grouped
 * by kind, groups ordered by their best match and results keeping their rank inside each group.
 */
export function groupedResults(query: string, entries: SearchEntry[], currentId?: string): { entry: SearchEntry; group: Group }[] {
  if (query.trim() === "") {
    const order: Group[] = ["actions", "current", "tracks", ...TRACKS.map((t) => t.id), "pages"];
    const groupOf = (e: SearchEntry): Group => (e.kind !== "action" && e.id === currentId ? "current" : kindGroup(e));
    return order.flatMap((g) => entries.filter((e) => groupOf(e) === g).map((entry) => ({ entry, group: g })));
  }
  const ranked = search(query, entries);
  const order: Group[] = [];
  for (const e of ranked) if (!order.includes(kindGroup(e))) order.push(kindGroup(e));
  return order.flatMap((g) => ranked.filter((e) => kindGroup(e) === g).map((entry) => ({ entry, group: g })));
}
