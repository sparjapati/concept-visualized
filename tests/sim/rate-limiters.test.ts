import { describe, expect, it } from "vitest";
import {
  fixedWindow,
  leakyBucket,
  slidingWindowCounter,
  slidingWindowLog,
  slidingWindowView,
  tokenBucket,
  type Limiter,
} from "@/lib/sim/rate-limiters";

/** Runs `n` acquires at `t`, returns the new state and how many were allowed. */
function burst<S>(l: Limiter<S>, s: S, t: number, n: number): { state: S; allowed: number } {
  let allowed = 0;
  for (let i = 0; i < n; i++) {
    const d = l.tryAcquire(s, t);
    s = d.state;
    if (d.allowed) allowed++;
  }
  return { state: s, allowed };
}

describe("tokenBucket", () => {
  const l = tokenBucket({ capacity: 5, refillPerSec: 2 });

  it("allows capacity immediate acquires then rejects", () => {
    const r = burst(l, l.initial(0), 0, 6);
    expect(r.allowed).toBe(5);
  });

  it("refills 2 tokens after 1000ms", () => {
    const empty = burst(l, l.initial(0), 0, 5).state;
    const r = burst(l, empty, 1000, 3);
    expect(r.allowed).toBe(2);
  });

  it("never exceeds capacity", () => {
    const empty = burst(l, l.initial(0), 0, 5).state;
    expect(l.level(empty, 10 * 60 * 1000)).toBe(5);
  });

  it("has 0.5 tokens after 250ms and rejects", () => {
    const empty = burst(l, l.initial(0), 0, 5).state;
    expect(l.level(empty, 250)).toBeCloseTo(0.5);
    expect(l.tryAcquire(empty, 250).allowed).toBe(false);
  });

  it("ignores time going backwards", () => {
    const s = burst(l, l.initial(5000), 5000, 3).state;
    expect(l.level(s, 4000)).toBeCloseTo(2);
    expect(l.tryAcquire(s, 4000).state.tokens).toBeCloseTo(1);
  });
});

describe("fixedWindow", () => {
  const l = fixedWindow({ limit: 10, windowMs: 1000 });

  it("rejects the 11th in a window", () => {
    expect(burst(l, l.initial(999), 999, 11).allowed).toBe(10);
  });

  it("allows a boundary burst of 20 within 2ms", () => {
    const a = burst(l, l.initial(999), 999, 10);
    const b = burst(l, a.state, 1000, 10);
    expect(a.allowed + b.allowed).toBe(20);
  });

  it("resets after a gap of 3 windows", () => {
    const a = burst(l, l.initial(0), 0, 10);
    const b = burst(l, a.state, 3500, 10);
    expect(b.allowed).toBe(10);
    expect(b.state.windowStart).toBe(3000);
  });
});

describe("slidingWindowCounter", () => {
  const l = slidingWindowCounter({ limit: 10, windowMs: 1000 });
  const full = () => burst(l, l.initial(0), 0, 10);

  it("allows 10 in the first window", () => {
    expect(full().allowed).toBe(10);
  });

  it("allows exactly 3 at t=1250", () => {
    expect(burst(l, full().state, 1250, 10).allowed).toBe(3);
  });

  it("allows none at t=1000", () => {
    expect(burst(l, full().state, 1000, 10).allowed).toBe(0);
  });

  it("zeroes prevCount after a gap of 2+ windows", () => {
    const r = burst(l, full().state, 2000, 10);
    expect(r.allowed).toBe(10);
    expect(r.state.prevCount).toBe(0);
  });

  it("ignores time going backwards", () => {
    const s = full().state;
    const d = l.tryAcquire(s, -500);
    expect(d.state.windowStart).toBe(0);
    expect(d.state.currCount).toBe(10);
    expect(d.state.prevCount).toBe(0);
  });
});

describe("slidingWindowView", () => {
  const l = slidingWindowCounter({ limit: 10, windowMs: 1000 });

  it("matches the note's worked example: 20 + 0.3 × 80 = 44", () => {
    const s = { windowStart: 1000, prevCount: 80, currCount: 20 };
    const v = slidingWindowView(s, 1700, 1000);
    expect(v.prevWeight).toBeCloseTo(0.3);
    expect(v.estimate).toBeCloseTo(44);
  });

  it("rolls the window forward like the limiter does", () => {
    const full = burst(l, l.initial(0), 0, 10).state;
    const v = slidingWindowView(full, 1250, 1000);
    expect(v).toMatchObject({ windowStart: 1000, prevCount: 10, currCount: 0 });
    expect(v.prevWeight).toBeCloseTo(0.75);
    expect(v.estimate).toBeCloseTo(l.level(full, 1250));
  });
});

describe("slidingWindowLog", () => {
  const l = slidingWindowLog({ limit: 4, windowMs: 60_000 });

  it("rejects the request after the limit within one window", () => {
    expect(burst(l, l.initial(0), 0, 5).allowed).toBe(4);
  });

  it("discards timestamps older than now - window, then counts what is left", () => {
    let s = l.initial(0);
    for (const t of [1_000, 15_000, 40_000, 52_000]) s = l.tryAcquire(s, t).state;
    expect(l.tryAcquire(s, 55_000).allowed).toBe(false);
    const d = l.tryAcquire(s, 70_000);
    expect(d.allowed).toBe(true);
    expect(d.state.log).toEqual([15_000, 40_000, 52_000, 70_000]);
    expect(l.level(s, 70_000)).toBe(3);
  });

  it("has no boundary burst: a burst at 59.9s blocks the next one at 60.1s", () => {
    const a = burst(l, l.initial(0), 59_900, 4);
    const b = burst(l, a.state, 60_100, 4);
    expect(a.allowed + b.allowed).toBe(4);
  });

  it("logs every request's timestamp, rejected ones too", () => {
    const r = burst(l, l.initial(0), 0, 6);
    expect(r.allowed).toBe(4);
    expect(r.state.log).toHaveLength(6);
  });

  it("rejected requests keep counting, so a client that keeps retrying stays blocked", () => {
    const full = burst(l, l.initial(0), 0, 4).state;
    const retried = burst(l, full, 50_000, 4).state;
    // At 61s the first four have aged out, but the four retries at 50s are still in the window.
    expect(l.tryAcquire(retried, 61_000).allowed).toBe(false);
    expect(l.tryAcquire(full, 61_000).allowed).toBe(true);
  });

  it("ignores time going backwards", () => {
    const s = burst(l, l.initial(100_000), 100_000, 4).state;
    expect(l.tryAcquire(s, 0).allowed).toBe(false);
  });
});

describe("leakyBucket", () => {
  const l = leakyBucket({ capacity: 5, leakPerSec: 2 });

  it("passes the first request straight through and queues up to capacity behind it", () => {
    const r = burst(l, l.initial(0), 0, 8);
    expect(r.allowed).toBe(6);
    expect(r.state.departures).toEqual([500, 1000, 1500, 2000, 2500]);
    expect(l.level(r.state, 0)).toBe(5);
  });

  it("lets accepted requests out at a constant rate, however bursty the input", () => {
    let s = l.initial(0);
    const out: number[] = [];
    for (const t of [0, 0, 0, 100, 100]) {
      const d = l.tryAcquire(s, t);
      s = d.state;
      if (d.allowed) out.push(s.lastDepartureMs);
    }
    expect(out).toEqual([0, 500, 1000, 1500, 2000]);
  });

  it("drains: the queue empties as requests leak out", () => {
    const s = burst(l, l.initial(0), 0, 6).state;
    expect(l.level(s, 1200)).toBe(3);
    expect(l.level(s, 2500)).toBe(0);
  });

  it("accepts again once there is room", () => {
    const s = burst(l, l.initial(0), 0, 6).state;
    expect(l.tryAcquire(s, 100).allowed).toBe(false);
    expect(l.tryAcquire(s, 600).allowed).toBe(true);
  });

  it("an idle bucket passes the next request immediately", () => {
    const s = burst(l, l.initial(0), 0, 1).state;
    const d = l.tryAcquire(s, 10_000);
    expect(d.state.lastDepartureMs).toBe(10_000);
  });

  it("ignores time going backwards", () => {
    const s = burst(l, l.initial(5000), 5000, 6).state;
    expect(l.level(s, 0)).toBe(5);
  });
});
