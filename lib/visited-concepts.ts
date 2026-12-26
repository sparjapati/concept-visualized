/**
 * Which concept pages this reader has opened, saved in localStorage so the roadmap can tick them off.
 * Every storage access is guarded: blocked or missing storage (private mode, server rendering) reads as nothing
 * visited, and visits still count for the rest of the session.
 */

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "sdv:visited-concepts";

/** The snapshot for server rendering and hydration: nothing visited yet. */
export const NO_VISITS: ReadonlySet<string> = new Set();

function parse(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    return new Set(Array.isArray(value) ? value.filter((s): s is string => typeof s === "string") : []);
  } catch {
    return new Set();
  }
}

export function createVisitedConcepts(getStorage: () => StorageLike | undefined) {
  // A new Set on every change and the same one otherwise, so useSyncExternalStore sees changes and nothing else.
  let cached: ReadonlySet<string> | null = null;
  const listeners = new Set<() => void>();

  const load = (): ReadonlySet<string> => {
    try {
      return parse(getStorage()?.getItem(KEY) ?? null);
    } catch {
      return new Set();
    }
  };
  const get = (): ReadonlySet<string> => (cached ??= load());
  const notify = () => listeners.forEach((l) => l());

  return {
    get,
    has: (slug: string): boolean => get().has(slug),
    add(slug: string): void {
      if (get().has(slug)) return;
      const next = new Set(get()).add(slug);
      cached = next;
      try {
        getStorage()?.setItem(KEY, JSON.stringify([...next]));
      } catch {
        // Not saved; the visit still counts until the page is closed.
      }
      notify();
    },
    clear(): void {
      cached = new Set();
      try {
        getStorage()?.removeItem(KEY);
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
createVisitedConcepts.KEY = KEY;

/** How many of `slugs` (e.g. one track's published steps) are in `visited`. */
export function countVisited(slugs: readonly string[], visited: ReadonlySet<string>): number {
  return slugs.filter((s) => visited.has(s)).length;
}

/** The site's one instance, backed by the browser's localStorage. */
export const visitedConcepts = createVisitedConcepts(() => (typeof window === "undefined" ? undefined : window.localStorage));
