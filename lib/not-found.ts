/**
 * Suggestions for the 404 page: published concepts whose slug or title shares a word with the
 * path that wasn't found, allowing a plural or a small typo ("bloom-filter", "zookeper"). Pure.
 */
export type PageRef = { slug: string; title: string };

/** Path words that say nothing about which page was meant. */
const NOISE = new Set(["concepts", "concept", "index", "html", "the", "and"]);

const wordsOf = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !NOISE.has(w));

/** Levenshtein distance, stopping early once it passes `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (Math.min(...row) > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** How well one path word matches one page word: 3 exact, 2 a prefix of the other or a typo away, else 0. */
function wordScore(wanted: string, word: string): number {
  if (wanted === word) return 3;
  const shorter = Math.min(wanted.length, word.length);
  if (shorter >= 4 && (word.startsWith(wanted) || wanted.startsWith(word))) return 2;
  const allowed = shorter >= 8 ? 2 : shorter >= 4 ? 1 : 0;
  return allowed > 0 && distance(wanted, word, allowed) <= allowed ? 2 : 0;
}

export function suggestConcepts(pathname: string, pages: PageRef[], max = 5): PageRef[] {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A malformed escape: match on the raw text.
  }
  const wanted = [...new Set(wordsOf(path))];
  if (wanted.length === 0) return [];
  return pages
    .map((page) => {
      const words = [...new Set([...wordsOf(page.slug), ...wordsOf(page.title)])];
      const score = wanted.reduce((sum, w) => sum + Math.max(0, ...words.map((x) => wordScore(w, x))), 0);
      return { page, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title))
    .slice(0, max)
    .map((s) => s.page);
}
