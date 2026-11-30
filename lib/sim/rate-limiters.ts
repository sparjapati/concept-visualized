export type Decision<S> = { state: S; allowed: boolean };
export type Limiter<S> = {
  name: string;
  initial(nowMs: number): S;
  tryAcquire(s: S, nowMs: number): Decision<S>;
  /** Tokens available (token bucket) or current estimated count (windows), for drawing. */
  level(s: S, nowMs: number): number;
};

export type TokenBucketState = { tokens: number; lastMs: number };

function refill(
  s: TokenBucketState,
  nowMs: number,
  capacity: number,
  refillPerSec: number,
): TokenBucketState {
  const elapsedMs = Math.max(0, nowMs - s.lastMs);
  return {
    tokens: Math.min(capacity, s.tokens + (elapsedMs / 1000) * refillPerSec),
    lastMs: Math.max(s.lastMs, nowMs),
  };
}

/** Starts full; refills continuously, capped at capacity. */
export function tokenBucket(cfg: {
  capacity: number;
  refillPerSec: number;
}): Limiter<TokenBucketState> {
  const { capacity, refillPerSec } = cfg;
  return {
    name: "Token bucket",
    initial: (nowMs) => ({ tokens: capacity, lastMs: nowMs }),
    tryAcquire(s, nowMs) {
      const r = refill(s, nowMs, capacity, refillPerSec);
      if (r.tokens >= 1) return { state: { ...r, tokens: r.tokens - 1 }, allowed: true };
      return { state: r, allowed: false };
    },
    level: (s, nowMs) => refill(s, nowMs, capacity, refillPerSec).tokens,
  };
}

export type FixedWindowState = { windowStart: number; count: number };

/** Windows are aligned to multiples of windowMs. */
export function fixedWindow(cfg: { limit: number; windowMs: number }): Limiter<FixedWindowState> {
  const { limit, windowMs } = cfg;
  const roll = (s: FixedWindowState, nowMs: number): FixedWindowState => {
    const start = Math.floor(Math.max(nowMs, s.windowStart) / windowMs) * windowMs;
    return start > s.windowStart ? { windowStart: start, count: 0 } : s;
  };
  return {
    name: "Fixed window",
    initial: (nowMs) => ({ windowStart: Math.floor(nowMs / windowMs) * windowMs, count: 0 }),
    tryAcquire(s, nowMs) {
      const r = roll(s, nowMs);
      if (r.count < limit) return { state: { ...r, count: r.count + 1 }, allowed: true };
      return { state: r, allowed: false };
    },
    level: (s, nowMs) => roll(s, nowMs).count,
  };
}

export type SlidingCounterState = { windowStart: number; prevCount: number; currCount: number };

/** Allow iff prevCount * (1 - elapsedInWindow / windowMs) + currCount < limit; then currCount++. */
export function slidingWindowCounter(cfg: {
  limit: number;
  windowMs: number;
}): Limiter<SlidingCounterState> {
  const { limit, windowMs } = cfg;
  const roll = (s: SlidingCounterState, nowMs: number): SlidingCounterState => {
    const start = Math.floor(Math.max(nowMs, s.windowStart) / windowMs) * windowMs;
    const gap = start - s.windowStart;
    if (gap <= 0) return s;
    if (gap >= 2 * windowMs) return { windowStart: start, prevCount: 0, currCount: 0 };
    return { windowStart: start, prevCount: s.currCount, currCount: 0 };
  };
  const estimate = (s: SlidingCounterState, nowMs: number) => {
    const elapsed = Math.max(0, nowMs - s.windowStart);
    return s.prevCount * (1 - elapsed / windowMs) + s.currCount;
  };
  return {
    name: "Sliding-window counter",
    initial: (nowMs) => ({
      windowStart: Math.floor(nowMs / windowMs) * windowMs,
      prevCount: 0,
      currCount: 0,
    }),
    tryAcquire(s, nowMs) {
      const r = roll(s, nowMs);
      if (estimate(r, nowMs) < limit) {
        return { state: { ...r, currCount: r.currCount + 1 }, allowed: true };
      }
      return { state: r, allowed: false };
    },
    level: (s, nowMs) => estimate(roll(s, nowMs), nowMs),
  };
}
