/**
 * Site search over the published concept pages (plus Home and the Roadmap), used by the header’s
 * concept switcher and the ⌘K palette. Every word of the query must appear somewhere in an entry;
 * entries rank by where the words matched: title first, then area, then the description. Pure.
 */
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";

export type SearchEntry = {
  /** Unique key: the slug, or "home" / "roadmap". */
  id: string;
  href: string;
  title: string;
  /** A short second line: the concept’s area, or what the page is. */
  subtitle: string;
  /** Extra text that can match but isn’t shown. */
  body: string;
  kind: "concept" | "page";
};

export function searchEntries(): SearchEntry[] {
  const concepts: SearchEntry[] = CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map((c) => ({
    id: c.slug,
    href: `/concepts/${c.slug}/`,
    title: c.title,
    subtitle: c.area,
    body: `${c.tagline} ${c.tryIt}`,
    kind: "concept",
  }));
  return [
    ...concepts,
    { id: "roadmap", href: "/roadmap/", title: "Roadmap", subtitle: "Learn the concepts in order", body: "path order stages learn", kind: "page" },
    { id: "home", href: "/", title: "Home", subtitle: "Every concept", body: "all concepts index", kind: "page" },
  ];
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
