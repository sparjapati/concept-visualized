/**
 * The site-wide simulation speed: one multiplier applied to every sim's clock, saved in
 * localStorage. Every storage access is guarded: blocked or missing storage reads as 1×, and a
 * change still holds for the rest of the session. Pure apart from the storage it is handed.
 */

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export const SPEEDS = [0.25, 0.5, 1, 2] as const;
export type Speed = (typeof SPEEDS)[number];
export const DEFAULT_SPEED: Speed = 1;

const KEY = "sdv:sim-speed";

export const speedLabel = (s: Speed) => `${s}×`;

function parse(raw: string | null | undefined): Speed {
  const n = Number(raw);
  return (SPEEDS as readonly number[]).includes(n) ? (n as Speed) : DEFAULT_SPEED;
}

export function createSpeedSetting(getStorage: () => StorageLike | undefined) {
  let cached: Speed | null = null;
  const listeners = new Set<() => void>();

  const load = (): Speed => {
    try {
      return parse(getStorage()?.getItem(KEY));
    } catch {
      return DEFAULT_SPEED;
    }
  };

  return {
    get(): Speed {
      if (cached === null) cached = load();
      return cached;
    },
    set(speed: Speed): void {
      cached = speed;
      try {
        getStorage()?.setItem(KEY, String(speed));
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
createSpeedSetting.KEY = KEY;

/** The site's one instance, backed by the browser's localStorage. */
export const speedSetting = createSpeedSetting(() => (typeof window === "undefined" ? undefined : window.localStorage));

/**
 * A sim's own clock: it starts at the first real frame time and then advances by real elapsed time
 * times the speed. `lastReal` is null while frames are paused, so a pause doesn't count as time.
 */
export type VirtualClock = { virtual: number | null; lastReal: number | null };

export function tickClock(clock: VirtualClock, realNow: number, speed: number): VirtualClock {
  if (clock.virtual === null) return { virtual: realNow, lastReal: realNow };
  if (clock.lastReal === null) return { virtual: clock.virtual, lastReal: realNow };
  return { virtual: clock.virtual + (realNow - clock.lastReal) * speed, lastReal: realNow };
}

/** Frames stopped (hidden tab, off screen, paused): the next frame resumes from the same virtual time. */
export const pauseClock = (clock: VirtualClock): VirtualClock => ({ virtual: clock.virtual, lastReal: null });
