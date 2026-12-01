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

/** The sliding-window counter as seen at `nowMs`: the rolled counters and the weighted estimate. */
export type SlidingWindowView = SlidingCounterState & {
  /** Share of the previous window still inside the sliding view, from 1 (at a boundary) to 0. */
  prevWeight: number;
  /** prevCount * prevWeight + currCount. */
  estimate: number;
};

/** Rolls `s` forward to `nowMs` (never backwards) and weights the previous window by its overlap. */
export function slidingWindowView(s: SlidingCounterState, nowMs: number, windowMs: number): SlidingWindowView {
  const start = Math.floor(Math.max(nowMs, s.windowStart) / windowMs) * windowMs;
  const gap = start - s.windowStart;
  const rolled: SlidingCounterState =
    gap <= 0
      ? s
      : gap >= 2 * windowMs
        ? { windowStart: start, prevCount: 0, currCount: 0 }
        : { windowStart: start, prevCount: s.currCount, currCount: 0 };
  const elapsed = Math.max(0, nowMs - rolled.windowStart);
  const prevWeight = 1 - elapsed / windowMs;
  return { ...rolled, prevWeight, estimate: rolled.prevCount * prevWeight + rolled.currCount };
}

/** Allow iff prevCount * (1 - elapsedInWindow / windowMs) + currCount < limit; then currCount++. */
export function slidingWindowCounter(cfg: {
  limit: number;
  windowMs: number;
}): Limiter<SlidingCounterState> {
  const { limit, windowMs } = cfg;
  return {
    name: "Sliding-window counter",
    initial: (nowMs) => ({
      windowStart: Math.floor(nowMs / windowMs) * windowMs,
      prevCount: 0,
      currCount: 0,
    }),
    tryAcquire(s, nowMs) {
      const { windowStart, prevCount, currCount, estimate } = slidingWindowView(s, nowMs, windowMs);
      const rolled = { windowStart, prevCount, currCount };
      if (estimate < limit) return { state: { ...rolled, currCount: currCount + 1 }, allowed: true };
      return { state: rolled, allowed: false };
    },
    level: (s, nowMs) => slidingWindowView(s, nowMs, windowMs).estimate,
  };
}

export type SlidingLogState = { log: number[]; lastMs: number };

/**
 * Logs every request's timestamp, rejected ones included, so a client that keeps retrying
 * stays blocked. On each request, timestamps older than now - windowMs are discarded and the
 * rest are counted against the limit; then the new request is logged.
 */
export function slidingWindowLog(cfg: { limit: number; windowMs: number }): Limiter<SlidingLogState> {
  const { limit, windowMs } = cfg;
  const prune = (s: SlidingLogState, nowMs: number): SlidingLogState => {
    const t = Math.max(nowMs, s.lastMs);
    return { log: s.log.filter((x) => x >= t - windowMs), lastMs: t };
  };
  return {
    name: "Sliding-window log",
    initial: (nowMs) => ({ log: [], lastMs: nowMs }),
    tryAcquire(s, nowMs) {
      const r = prune(s, nowMs);
      return { state: { ...r, log: [...r.log, r.lastMs] }, allowed: r.log.length < limit };
    },
    level: (s, nowMs) => prune(s, nowMs).log.length,
  };
}

export type LeakyBucketState = {
  /** When each accepted request still in the bucket leaves it, oldest first. */
  departures: number[];
  /** When the most recently accepted request leaves (or left) the bucket. */
  lastDepartureMs: number;
  lastMs: number;
};

/**
 * A queue that leaks (passes requests on) at a constant `leakPerSec`. A request arriving to an
 * idle bucket leaves at once; otherwise it leaves one leak interval after the request ahead of
 * it. While `capacity` requests are waiting, new ones are dropped. `level` is the number waiting.
 */
export function leakyBucket(cfg: { capacity: number; leakPerSec: number }): Limiter<LeakyBucketState> {
  const { capacity, leakPerSec } = cfg;
  const intervalMs = 1000 / leakPerSec;
  const drain = (s: LeakyBucketState, nowMs: number): LeakyBucketState => {
    const t = Math.max(nowMs, s.lastMs);
    return { ...s, departures: s.departures.filter((d) => d > t), lastMs: t };
  };
  return {
    name: "Leaky bucket",
    initial: (nowMs) => ({ departures: [], lastDepartureMs: -Infinity, lastMs: nowMs }),
    tryAcquire(s, nowMs) {
      const r = drain(s, nowMs);
      if (r.departures.length >= capacity) return { state: r, allowed: false };
      const departure = Math.max(r.lastMs, r.lastDepartureMs + intervalMs);
      const departures = departure > r.lastMs ? [...r.departures, departure] : r.departures;
      return { state: { ...r, departures, lastDepartureMs: departure }, allowed: true };
    },
    level: (s, nowMs) => drain(s, nowMs).departures.length,
  };
}
