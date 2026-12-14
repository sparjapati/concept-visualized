import { describe, expect, it } from "vitest";
import {
  CALL_INTERVAL_MS,
  POOL_SIZE,
  RESILIENCE4J_DEFAULTS,
  SIM_CONFIGS,
  initialBreaker,
  initialSim,
  onResult,
  runSim,
  snapshot,
  tryAcquire,
  verdict,
  type Breaker,
  type BreakerConfig,
  type Recorded,
  type SimState,
} from "@/lib/sim/circuit-breaker";

const COUNT: BreakerConfig = {
  failureRateThreshold: 50,
  slowCallRateThreshold: 50,
  slowCallDurationThresholdMs: 1000,
  slidingWindowType: "COUNT_BASED",
  slidingWindowSize: 10,
  minimumNumberOfCalls: 5,
  waitDurationInOpenStateMs: 5000,
  permittedNumberOfCallsInHalfOpenState: 3,
};
const TIME: BreakerConfig = { ...COUNT, slidingWindowType: "TIME_BASED", slidingWindowSize: 5 };

const rec = (atMs: number, failed = false, slow = false): Recorded => ({ atMs, failed, slow });

/** Acquires a permission and records one result of the given duration at the given time. */
function call(b: Breaker, cfg: BreakerConfig, atMs: number, failed: boolean, durationMs = 100): Breaker {
  const { breaker, permit } = tryAcquire(b, cfg, atMs);
  if (permit === null) throw new Error(`not permitted at ${atMs}`);
  return onResult(breaker, cfg, atMs + durationMs, { durationMs, failed, permit });
}

describe("Resilience4j defaults", () => {
  it("match CircuitBreakerConfig's DEFAULT_ constants", () => {
    expect(RESILIENCE4J_DEFAULTS).toEqual({
      failureRateThreshold: 50,
      slowCallRateThreshold: 100,
      slowCallDurationThresholdMs: 60 * 1000,
      slidingWindowType: "COUNT_BASED",
      slidingWindowSize: 100,
      minimumNumberOfCalls: 100,
      waitDurationInOpenStateMs: 60 * 1000,
      permittedNumberOfCallsInHalfOpenState: 10,
    });
  });
});

describe("the sliding window", () => {
  it("count-based keeps only the last N outcomes", () => {
    const records = [rec(0, true), rec(1, true), ...Array.from({ length: 10 }, (_, i) => rec(10 + i))];
    expect(snapshot(records, COUNT, 100)).toMatchObject({ calls: 10, failed: 0, failureRate: 0 });
  });

  it("time-based aggregates by epoch second and drops seconds older than the window", () => {
    // seconds 0..6; with a 5 s window at t = 6.5 s only seconds 2..6 count
    const records = [rec(500, true), rec(1500, true), rec(2500), rec(3500), rec(4500), rec(5500), rec(6100, true)];
    expect(snapshot(records, TIME, 6500)).toMatchObject({ calls: 5, failed: 1, failureRate: 20 });
  });

  it("a call that is both slow and failed counts in both rates", () => {
    const s = snapshot([rec(0, true, true), rec(1), rec(2), rec(3)], COUNT, 10);
    expect(s).toMatchObject({ calls: 4, failed: 1, slow: 1, failureRate: 25, slowRate: 25 });
  });

  it("never trips below the minimum number of calls, even at 100% failure", () => {
    const s = snapshot([rec(0, true), rec(1, true), rec(2, true), rec(3, true)], COUNT, 10);
    expect(verdict(s, COUNT)).toBe("below-minimum");
  });

  it("trips at a rate equal to the threshold (>=, not >)", () => {
    const s = snapshot([rec(0, true), rec(1, true), rec(2), rec(3), rec(4, true), rec(5)], COUNT, 10);
    expect(s.failureRate).toBe(50);
    expect(verdict(s, COUNT)).toBe("failure-rate");
  });

  it("reports slow-call and both-threshold trips", () => {
    const slow = snapshot([rec(0, false, true), rec(1, false, true), rec(2, false, true), rec(3), rec(4)], COUNT, 10);
    expect(verdict(slow, COUNT)).toBe("slow-rate");
    const both = snapshot([rec(0, true, true), rec(1, true, true), rec(2, true, true), rec(3), rec(4)], COUNT, 10);
    expect(verdict(both, COUNT)).toBe("both");
  });

  it("count-based caps the minimum at the window size; time-based does not", () => {
    const cfg = { ...COUNT, slidingWindowSize: 4, minimumNumberOfCalls: 100 };
    const s = snapshot([rec(0, true), rec(1, true), rec(2, true), rec(3, true)], cfg, 10);
    expect(verdict(s, cfg)).toBe("failure-rate");
    const timeCfg = { ...TIME, minimumNumberOfCalls: 100 };
    expect(verdict(snapshot([rec(0, true), rec(1, true), rec(2, true), rec(3, true)], timeCfg, 10), timeCfg)).toBe("below-minimum");
  });
});

describe("the state machine", () => {
  it("opens once the minimum is reached and the failure rate crosses the threshold", () => {
    let b = initialBreaker();
    for (let i = 0; i < 4; i++) b = call(b, COUNT, i * 1000, true);
    expect(b.state).toBe("CLOSED");
    b = call(b, COUNT, 4000, true);
    expect(b.state).toBe("OPEN");
    expect(b.openedAtMs).toBe(4100);
  });

  it("opens on slow calls even when every call succeeds", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 1000, false, 2000);
    expect(b.state).toBe("OPEN");
    expect(b.lastTrip).toBe("slow-rate");
  });

  it("a call exactly at the slow threshold is not slow (strictly greater)", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 2000, false, 1000);
    expect(b.state).toBe("CLOSED");
  });

  it("rejects calls while open, then lets one through as HALF_OPEN after the wait", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 1000, true);
    const opened = b.openedAtMs!;
    const early = tryAcquire(b, COUNT, opened + COUNT.waitDurationInOpenStateMs - 1);
    expect(early.permit).toBeNull();
    expect(early.breaker.state).toBe("OPEN");
    const late = tryAcquire(b, COUNT, opened + COUNT.waitDurationInOpenStateMs);
    expect(late.permit).not.toBeNull();
    expect(late.breaker.state).toBe("HALF_OPEN");
  });

  it("permits only the configured number of trial calls in HALF_OPEN", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 1000, true);
    let t = b.openedAtMs! + COUNT.waitDurationInOpenStateMs;
    const permits = [];
    for (let i = 0; i < 5; i++) {
      const r = tryAcquire(b, COUNT, t++);
      b = r.breaker;
      permits.push(r.permit !== null);
    }
    expect(permits).toEqual([true, true, true, false, false]);
  });

  it("closes after the trial calls succeed, with a fresh window", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 1000, true);
    let t = b.openedAtMs! + COUNT.waitDurationInOpenStateMs;
    for (let i = 0; i < 3; i++) b = call(b, COUNT, (t += 200), false);
    expect(b.state).toBe("CLOSED");
    expect(b.records).toEqual([]);
  });

  it("reopens when the trial calls still fail, and restarts the wait", () => {
    let b = initialBreaker();
    for (let i = 0; i < 5; i++) b = call(b, COUNT, i * 1000, true);
    let t = b.openedAtMs! + COUNT.waitDurationInOpenStateMs;
    b = call(b, COUNT, t, false);
    b = call(b, COUNT, (t += 200), true);
    expect(b.state).toBe("HALF_OPEN"); // decides only once all 3 are recorded
    b = call(b, COUNT, (t += 200), true);
    expect(b.state).toBe("OPEN");
    expect(b.openedAtMs).toBe(t + 100);
  });

  it("ignores a result from a permission granted in an earlier state", () => {
    let b = initialBreaker();
    const stale = tryAcquire(b, COUNT, 0);
    b = stale.breaker;
    for (let i = 0; i < 5; i++) b = call(b, COUNT, 100 + i * 10, true);
    expect(b.state).toBe("OPEN");
    const after = onResult(b, COUNT, 5000, { durationMs: 5000, failed: true, permit: stale.permit! });
    expect(after).toEqual(b);
  });
});

describe("the caller sim", () => {
  const run = (s: SimState, ms: number) => runSim(s, s.now + ms);
  const totals = (s: SimState) => s.totals;

  it("is deterministic", () => {
    const a = run({ ...initialSim(), mode: "flaky" }, 20 * 1000);
    const b = run({ ...initialSim(), mode: "flaky" }, 20 * 1000);
    expect(a).toEqual(b);
  });

  it("healthy: every call reaches the dependency and succeeds", () => {
    const s = run(initialSim(), 10 * 1000);
    expect(s.breaker.state).toBe("CLOSED");
    expect(totals(s).rejected).toBe(0);
    expect(totals(s).ok + s.inFlight.length).toBe(s.totals.reached);
    expect(s.totals.reached).toBeGreaterThanOrEqual((10 * 1000) / CALL_INTERVAL_MS - 1);
  });

  it("flaky (1 in 3 fails) stays closed: 33% is under the 50% threshold", () => {
    const s = run({ ...initialSim(), mode: "flaky" }, 30 * 1000);
    expect(s.breaker.state).toBe("CLOSED");
    expect(totals(s).error).toBeGreaterThan(0);
    expect(totals(s).rejected).toBe(0);
  });

  it("down without a breaker: every call still reaches the dependency and fails", () => {
    const s = run({ ...initialSim(), mode: "down", breakerOn: false }, 20 * 1000);
    expect(totals(s).rejected).toBe(0);
    expect(totals(s).error + s.inFlight.length).toBe(s.totals.reached);
    expect(s.totals.reached).toBeGreaterThan(70);
  });

  it("down with a breaker: it opens fast and most calls fail fast instead", () => {
    const s = run({ ...initialSim(), mode: "down" }, 20 * 1000);
    expect(totals(s).rejected).toBeGreaterThan(s.totals.reached * 3);
    expect(s.transitions.some((t) => t.to === "OPEN")).toBe(true);
    expect(s.transitions.some((t) => t.to === "HALF_OPEN")).toBe(true);
  });

  it("slow without a breaker: the caller runs out of threads", () => {
    const s = run({ ...initialSim(), mode: "slow", breakerOn: false }, 20 * 1000);
    expect(totals(s)["no-thread"]).toBeGreaterThan(20);
    expect(s.inFlight.length).toBe(POOL_SIZE);
  });

  it("slow with a breaker: the slow-call rate trips it and frees the threads", () => {
    const off = run({ ...initialSim(), mode: "slow", breakerOn: false }, 20 * 1000);
    const on = run({ ...initialSim(), mode: "slow" }, 20 * 1000);
    expect(on.breaker.lastTrip).toBe("slow-rate");
    expect(totals(on)["no-thread"]).toBeLessThan(totals(off)["no-thread"] / 3);
  });

  it("recovers through HALF_OPEN back to CLOSED once the dependency is healthy", () => {
    let s = run({ ...initialSim(), mode: "down" }, 3 * 1000);
    expect(s.breaker.state).toBe("OPEN");
    s = run({ ...s, mode: "healthy" }, 10 * 1000);
    expect(s.breaker.state).toBe("CLOSED");
    const tos = s.transitions.map((t) => t.to);
    expect(tos.indexOf("HALF_OPEN")).toBeLessThan(tos.lastIndexOf("CLOSED"));
  });

  it("works with the time-based window too", () => {
    const s = run({ ...initialSim("TIME_BASED"), mode: "down" }, 4 * 1000);
    expect(s.config).toBe(SIM_CONFIGS.TIME_BASED);
    expect(s.breaker.state).toBe("OPEN");
  });

  it("keeps its log bounded", () => {
    const s = run({ ...initialSim(), mode: "flaky" }, 120 * 1000);
    expect(s.log.length).toBeLessThan(60);
  });
});
