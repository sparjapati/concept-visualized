import { describe, expect, it } from "vitest";
import {
  BASE_LOAD,
  CAPACITY,
  DEFAULTS,
  DURATION,
  EVENT_END,
  EVENT_START,
  SPIKE_LOAD,
  backoffDelay,
  simulate,
  summarize,
  timelineEvents,
  type HealthConfig,
} from "@/lib/sim/health-checks";

/** A sensible baseline: local liveness, deep readiness, startup probe, Kubernetes default numbers. */
const GOOD: HealthConfig = { ...DEFAULTS, scenario: "none", liveness: "local", readiness: "deep" };

const lastFailure = (cfg: HealthConfig) => summarize(simulate(cfg)).lastFailure;

describe("restart back-off", () => {
  it("restarts immediately once, then waits 10 s doubling to a 300 s cap", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(backoffDelay)).toEqual([0, 10, 20, 40, 80, 160, 300, 300]);
  });
});

describe("simulate", () => {
  it("produces one frame per second and conserves every request", () => {
    for (const scenario of ["none", "restart", "db", "deadlock", "spike"] as const) {
      const frames = simulate({ ...DEFAULTS, scenario });
      expect(frames).toHaveLength(DURATION + 1);
      for (const f of frames) {
        expect(f.served + f.failed).toBe(f.offered);
        expect(f.offered).toBe(scenario === "spike" && f.t >= EVENT_START && f.t < EVENT_END ? SPIKE_LOAD : BASE_LOAD);
      }
    }
  });

  it("stays quiet when nothing goes wrong", () => {
    const s = summarize(simulate(GOOD));
    expect(s).toMatchObject({ restarts: 0, failed: 0, zeroReadySeconds: 0, lastFailure: null });
  });

  it("restarts every pod when liveness calls a slow shared database", () => {
    const frames = simulate({ ...DEFAULTS, scenario: "db", liveness: "deep", readiness: "deep" });
    // Probes on whole periods from each pod's phase (0, 3, 6 s): three timeouts at 30, 40, 50 s for A.
    expect(frames[50].pods[0].killed).toBe("liveness");
    expect(frames[53].pods[1].killed).toBe("liveness");
    expect(frames[56].pods[2].killed).toBe("liveness");
    expect(frames.at(-1)!.pods.map((p) => p.restarts)).toEqual([1, 1, 1]);
    // The database recovered at 70 s, but every pod is still warming up a 60 s JVM.
    expect(frames[90].ready).toBe(0);
    expect(frames[90].failed).toBe(BASE_LOAD);
    expect(lastFailure({ ...DEFAULTS, scenario: "db", liveness: "deep", readiness: "deep" })).toBeGreaterThan(EVENT_END + 40);
  });

  it("only pulls pods out of traffic when the dependency check is in readiness", () => {
    const cfg: HealthConfig = { ...GOOD, scenario: "db" };
    const frames = simulate(cfg);
    expect(summarize(frames).restarts).toBe(0);
    expect(frames[60].ready).toBe(0);
    // Each pod returns at its first readiness probe after the database recovers.
    expect(lastFailure(cfg)).toBeLessThan(EVENT_END + 10);
  });

  it("kills a slow starter in a loop when liveness has no startup probe", () => {
    const frames = simulate({ ...GOOD, scenario: "restart", startup: false, startSeconds: 60 });
    const b = frames.map((f) => f.pods[1]);
    expect(b[50].killed).toBe("liveness");
    expect(b.at(-1)!.restarts).toBeGreaterThanOrEqual(3);
    expect(b.slice(EVENT_START).some((p) => p.ready)).toBe(false);
    expect(b.some((p) => p.phase === "backoff" && p.backoff === 40)).toBe(true);
  });

  it("lets the same slow starter start once a startup probe gates liveness", () => {
    const frames = simulate({ ...GOOD, scenario: "restart", startSeconds: 60 });
    expect(frames.at(-1)!.pods[1].restarts).toBe(0);
    expect(frames[EVENT_START + 59].pods[1].ready).toBe(false);
    expect(frames[EVENT_START + 61].pods[1].ready).toBe(true);
  });

  it("also survives with initialDelaySeconds covering the start, at the cost of a fixed guess", () => {
    const frames = simulate({ ...GOOD, scenario: "restart", startup: false, startSeconds: 60, initialDelay: 60 });
    expect(frames.at(-1)!.pods[1].restarts).toBe(0);
  });

  it("sends traffic to a warming pod when there is no readiness probe", () => {
    // No startup probe either: with one, the container is not Ready until it passes.
    const without = summarize(simulate({ ...GOOD, scenario: "restart", readiness: "off", startup: false, startSeconds: 15 }));
    const withProbe = summarize(simulate({ ...GOOD, scenario: "restart", startSeconds: 15 }));
    expect(without.failed).toBe((BASE_LOAD / 3) * 15);
    expect(withProbe.failed).toBe(0);
  });

  it("isolates a deadlocked pod with readiness but only restarts it with liveness", () => {
    const readinessOnly = simulate({ ...GOOD, scenario: "deadlock", liveness: "off", readiness: "local" });
    expect(readinessOnly[53].pods[1].ready).toBe(false);
    expect(readinessOnly.at(-1)!.pods[1]).toMatchObject({ ready: false, restarts: 0, phase: "deadlocked" });
    expect(summarize(readinessOnly).failed).toBe((BASE_LOAD / 3) * (53 - EVENT_START));

    const withLiveness = simulate({ ...GOOD, scenario: "deadlock", liveness: "local", readiness: "local", startSeconds: 15 });
    expect(withLiveness[53].pods[1].killed).toBe("liveness");
    expect(withLiveness.at(-1)!.pods[1]).toMatchObject({ ready: true, restarts: 1, phase: "running" });
  });

  it("turns a traffic spike into a fleet-wide restart when probes time out under load", () => {
    const tight = summarize(simulate({ ...GOOD, scenario: "spike", timeout: 1 }));
    expect(tight.restarts).toBe(3);
    const relaxed = simulate({ ...GOOD, scenario: "spike", timeout: 5 });
    expect(summarize(relaxed).restarts).toBe(0);
    expect(relaxed[40].served).toBe(3 * CAPACITY);
    expect(summarize(relaxed).failed).toBe((SPIKE_LOAD - 3 * CAPACITY) * (EVENT_END - EVENT_START));
  });

  it("tolerates a shorter overload with a higher failure threshold", () => {
    const s = summarize(simulate({ ...GOOD, scenario: "spike", failureThreshold: 6 }));
    expect(s.restarts).toBe(0);
  });

  it("reports the probe attempts made each second with their running failure count", () => {
    const frames = simulate({ ...DEFAULTS, scenario: "db", liveness: "deep", readiness: "deep" });
    const live = frames[40].pods[0].probes.find((p) => p.probe === "liveness");
    expect(live).toMatchObject({ ok: false, fails: 2 });
  });
});

describe("timelineEvents", () => {
  it("narrates the cascade in order: the slowdown, then each kill", () => {
    const events = timelineEvents(simulate(DEFAULTS), DEFAULTS);
    expect(events[0]).toMatchObject({ t: EVENT_START, tone: "side" });
    const kills = events.filter((e) => e.text.includes("Kubelet kills"));
    expect(kills.map((e) => [e.t, e.pod])).toEqual([[50, "A"], [53, "B"], [56, "C"]]);
    expect(kills[0].text).toContain("database slow");
  });

  it("names the crash-loop back-off", () => {
    const cfg: HealthConfig = { ...GOOD, scenario: "restart", startup: false, startSeconds: 60 };
    const texts = timelineEvents(simulate(cfg), cfg).map((e) => e.text);
    expect(texts.some((t) => t.includes("CrashLoopBackOff: next start in 40s"))).toBe(true);
  });
});
