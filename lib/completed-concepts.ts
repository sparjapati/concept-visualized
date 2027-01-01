/**
 * Which concept pages this reader has marked as completed (the checkbox at the end of each page), saved in
 * localStorage so the roadmap can tick them off. Every storage access is guarded: blocked or missing storage
 * (private mode, server rendering) reads as nothing completed, and marks still count for the rest of the session.
 */

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "sdv:completed-concepts";
/** Pages that were only opened used to be recorded here automatically; they don't count as completed. */
const OLD_VISITED_KEY = "sdv:visited-concepts";

/** The snapshot for server rendering and hydration: nothing completed yet. */
export const NONE_COMPLETED: ReadonlySet<string> = new Set();

function parse(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    return new Set(Array.isArray(value) ? value.filter((s): s is string => typeof s === "string") : []);
  } catch {
    return new Set();
  }
}

export function createCompletedConcepts(getStorage: () => StorageLike | undefined) {
  return createConceptSet(getStorage, KEY);
}

export const BOOKMARK_KEY = "sdv:bookmarks";

export function createConceptSet(getStorage: () => StorageLike | undefined, key: string) {
  // A new Set on every change and the same one otherwise, so useSyncExternalStore sees changes and nothing else.
  let cached: ReadonlySet<string> | null = null;
  const listeners = new Set<() => void>();

  const load = (): ReadonlySet<string> => {
    try {
      const storage = getStorage();
      if (key === KEY) storage?.removeItem(OLD_VISITED_KEY);
      return parse(storage?.getItem(key) ?? null);
    } catch {
      return new Set();
    }
  };
  const get = (): ReadonlySet<string> => (cached ??= load());
  const notify = () => listeners.forEach((l) => l());
  const save = (next: ReadonlySet<string>) => {
    cached = next;
    try {
      getStorage()?.setItem(key, JSON.stringify([...next]));
    } catch {
      // Not saved; the mark still counts until the page is closed.
    }
    notify();
  };

  return {
    get,
    has: (slug: string): boolean => get().has(slug),
    add(slug: string): void {
      if (!get().has(slug)) save(new Set(get()).add(slug));
    },
    remove(slug: string): void {
      if (!get().has(slug)) return;
      const next = new Set(get());
      next.delete(slug);
      save(next);
    },
    clear(): void {
      cached = new Set();
      try {
        getStorage()?.removeItem(key);
      } catch {
        // Nothing saved to remove, or storage is blocked.
      }
      notify();
    },
    /** Forgets the cached value, e.g. after another tab changed it, and tells subscribers. */
    reload(): void {
      cached = null;
      notify();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
createCompletedConcepts.KEY = KEY;
createCompletedConcepts.OLD_VISITED_KEY = OLD_VISITED_KEY;

/** How many of `slugs` (e.g. one track's published steps) are in `completed`. */
export function countCompleted(slugs: readonly string[], completed: ReadonlySet<string>): number {
  return slugs.filter((s) => completed.has(s)).length;
}

const browserStorage = () => typeof window === "undefined" ? undefined : window.localStorage;
export const completedConcepts = createCompletedConcepts(browserStorage);
export const bookmarks = createConceptSet(browserStorage, BOOKMARK_KEY);

export const SOLVED_KEY = "sdv:solved-challenges";
export const solved = createConceptSet(browserStorage, SOLVED_KEY);
