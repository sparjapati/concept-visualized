/**
 * The "Resume simulations when I come back" setting: off by default, saved in localStorage.
 * Every storage access is guarded: blocked or missing storage (private mode, server rendering)
 * reads as off, and a change still holds for the rest of the session.
 */

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const KEY = "sdv:resume-sims-on-return";

export function createResumeSetting(getStorage: () => StorageLike | undefined) {
  let cached: boolean | null = null;
  const listeners = new Set<() => void>();

  const load = (): boolean => {
    try {
      return getStorage()?.getItem(KEY) === "on";
    } catch {
      return false;
    }
  };

  return {
    get(): boolean {
      if (cached === null) cached = load();
      return cached;
    },
    set(on: boolean): void {
      cached = on;
      try {
        getStorage()?.setItem(KEY, on ? "on" : "off");
      } catch {
        // Not saved; the in-memory value still applies until the page is closed.
      }
      listeners.forEach((l) => l());
    },
    /** Forgets the cached value, e.g. after another tab changed it, and tells subscribers. */
    reload(): void {
      cached = null;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
createResumeSetting.KEY = KEY;

/** The site's one instance, backed by the browser's localStorage. */
export const resumeSetting = createResumeSetting(() =>
  typeof window === "undefined" ? undefined : window.localStorage,
);
