import { describe, expect, it } from "vitest";
import { fixedWindow, slidingWindowCounter, tokenBucket, type Limiter } from "@/lib/sim/rate-limiters";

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
