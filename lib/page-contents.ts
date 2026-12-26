/** One heading of a concept page, in document order, as PageContents reads it from the DOM. */
export type ContentsHeading = { id: string; title: string; level: 2 | 3 };
export type ContentsEntry = { id: string; title: string; children: { id: string; title: string }[] };

/**
 * Nests a page's headings for its "On this page" list: a level-3 heading goes under the level-2 heading before it,
 * or stands on its own when no level-2 heading came first (a page made only of level-3 sections). Pure.
 */
export function nestContents(headings: ContentsHeading[]): ContentsEntry[] {
  const entries: (ContentsEntry & { level: 2 | 3 })[] = [];
  for (const { id, title, level } of headings) {
    const parent = entries.at(-1);
    if (level === 3 && parent?.level === 2) parent.children.push({ id, title });
    else entries.push({ id, title, level, children: [] });
  }
  return entries.map(({ id, title, children }) => ({ id, title, children }));
}

/** How many links the list holds. */
export const contentsCount = (entries: ContentsEntry[]) => entries.reduce((n, e) => n + 1 + e.children.length, 0);
