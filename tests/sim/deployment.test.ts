import { describe, expect, it } from "vitest";
import {
  DEMAND,
  FLEET,
  ROLLING_OPTIONS,
  mixedFailureRate,
  reconcileRolling,
  rollingLimits,
  simulate,
  type Pod,
  type Variant,
} from "@/lib/sim/deployment";

const run = (v: Partial<Variant>) => simulate({ strategy: "rolling", release: "good", rolling: "25-25", ...v });
const v1Fleet = (): Pod[] => Array.from({ length: FLEET }, () => ({ version: 1, readyAt: -1 }));
const count = (pods: Pod[], version: 1 | 2) => pods.filter((p) => p.version === version).length;

describe("rolling update limits", () => {
  it("rounds maxSurge up and maxUnavailable down, as Kubernetes does", () => {
    expect(rollingLimits(0.25, 0.25, 8)).toEqual({ surge: 2, unavailable: 2 });
    expect(rollingLimits(0.25, 0.25, 10)).toEqual({ surge: 3, unavailable: 2 });
    expect(rollingLimits(0.25, 0.25, 1)).toEqual({ surge: 1, unavailable: 0 });
  });

  it("offers no option with both limits at zero", () => {
    for (const o of Object.values(ROLLING_OPTIONS)) expect(o.surge + o.unavailable).toBeGreaterThan(0);
  });

  it("starts as many new pods as surge plus unavailable allow in the first reconcile", () => {
    const pods = reconcileRolling(v1Fleet(), 2, { surge: 2, unavailable: 2 }, 0);
    expect(count(pods, 1)).toBe(6);
    expect(count(pods, 2)).toBe(4);
  });

  it("keeps every pod while a surge-only update waits for readiness", () => {
    const pods = reconcileRolling(v1Fleet(), 2, { surge: 1, unavailable: 0 }, 0);
    expect(count(pods, 1)).toBe(8);
    expect(count(pods, 2)).toBe(1);
    // Not ready yet, so nothing more happens a tick later.
    expect(reconcileRolling(pods, 2, { surge: 1, unavailable: 0 }, 1)).toEqual(pods);
  });

  it("never exceeds the pod ceiling or drops below the ready floor", () => {
    for (const key of Object.keys(ROLLING_OPTIONS) as (keyof typeof ROLLING_OPTIONS)[]) {
      const { surge, unavailable } = ROLLING_OPTIONS[key];
      for (const f of run({ rolling: key }).frames) {
        expect(f.pods.length).toBeLessThanOrEqual(FLEET + surge);
        expect(f.v1Ready + f.v2Ready).toBeGreaterThanOrEqual(FLEET - unavailable);
      }
    }
  });
});

describe("a good release under each strategy", () => {
  it("recreate takes the service down until the new pods are ready", () => {
    const { summary } = run({ strategy: "recreate" });
    expect(summary.downtimeS).toBe(20);
    expect(summary.dropped).toBe(DEMAND * 20);
    expect(summary.peakExtra).toBe(0);
    expect(summary.completedAtS).toBe(20);
  });

  it("rolling 25%/25% shifts traffic pod by pod without dropping requests", () => {
    const { frames, summary } = run({});
    expect(summary.dropped).toBe(0);
    expect(summary.peakExtra).toBe(2);
    expect(summary.completedAtS).toBe(60);
    expect(frames[2].share).toBeCloseTo(2 / 6);
    expect(frames[3].share).toBeCloseTo(4 / 6);
  });

  it("rolling with maxUnavailable 50% needs no spare pods but drops requests", () => {
    const { summary } = run({ rolling: "0-50" });
    expect(summary.peakExtra).toBe(0);
    expect(summary.dropped).toBe(300 * 40 + 150 * 10);
    expect(summary.completedAtS).toBe(60);
  });

  it("rolling one surge pod at a time is safe but slow", () => {
    const { summary } = run({ rolling: "1-0" });
    expect(summary.peakExtra).toBe(1);
    expect(summary.dropped).toBe(0);
    expect(summary.completedAtS).toBe(160);
  });

  it("blue-green doubles the fleet and switches all traffic at once", () => {
    const { frames, summary } = run({ strategy: "blue-green" });
    expect(summary.peakExtra).toBe(FLEET);
    expect(summary.completedAtS).toBe(20);
    expect(summary.dropped).toBe(0);
    expect(frames.map((f) => f.share).filter((s) => s > 0 && s < 1)).toEqual([]);
    // Green starts for 20s, then blue is kept for 60s after the switch.
    expect(summary.extraInstanceSeconds).toBe(FLEET * 80);
  });

  it("canary walks the weights 1%, 10%, 50% and then promotes", () => {
    const { frames, summary } = run({ strategy: "canary" });
    const weights = [...new Set(frames.map((f) => f.weight))];
    expect(weights).toEqual([0, 1, 10, 50, 100]);
    expect(summary.completedAtS).toBe(150);
    expect(summary.peakExtra).toBe(FLEET);
    expect(summary.dropped).toBe(0);
    expect(summary.badRequests).toBe(0);
    expect(summary.detectedAtS).toBeNull();
  });
});

describe("a bad release", () => {
  it("the canary gate aborts at 1% and limits the damage", () => {
    const { summary, frames } = run({ strategy: "canary", release: "errors" });
    expect(summary.badRequests).toBe(9);
    expect(summary.detectedAtS).toBe(20);
    expect(summary.clearedAtS).toBe(30);
    expect(summary.completedAtS).toBeNull();
    expect(frames.at(-1)!.v2Ready + frames.at(-1)!.v2Starting).toBe(0);
  });

  it("blue-green exposes everyone, but switching back is instant", () => {
    const { summary } = run({ strategy: "blue-green", release: "errors" });
    expect(summary.badRequests).toBe(3600);
    expect(summary.detectedAtS).toBe(30);
    expect(summary.rollbackAtS).toBe(60);
    expect(summary.clearedAtS).toBe(60);
  });

  it("rolling undo is another rolling update, so the bug keeps serving while it runs", () => {
    const { summary } = run({ release: "errors" });
    expect(summary.detectedAtS).toBe(30);
    expect(summary.rollbackAtS).toBe(60);
    expect(summary.clearedAtS).toBe(110);
    expect(summary.completedAtS).toBeNull();
  });

  it("recreate rollback costs a second outage", () => {
    const { summary } = run({ strategy: "recreate", release: "errors" });
    expect(summary.badRequests).toBe(3600);
    expect(summary.downtimeS).toBe(40);
  });

  it("a latency regression on 1% is invisible in the service p99 but not in the canary's", () => {
    const { summary, frames } = run({ strategy: "canary", release: "slow" });
    expect(frames[2].serviceP99).toBeLessThan(500);
    expect(summary.detectedAtS).toBe(20);
    expect(summary.badRequests).toBe(90);
  });

  it("an incompatible change only breaks while both versions serve", () => {
    expect(run({ strategy: "recreate", release: "incompatible" }).summary.badRequests).toBe(0);
    expect(run({ strategy: "blue-green", release: "incompatible" }).summary.badRequests).toBe(0);
    const rolling = run({ release: "incompatible" });
    // Three mixed ticks on the way out and three more on the way back.
    expect(rolling.summary.badRequests).toBe(21000);
    expect(rolling.frames.filter((f) => f.bad > 0).map((f) => f.tick)).toEqual([2, 3, 4, 8, 9, 10]);
    // One mixed tick is too short for a two-tick alert: the damage goes unnoticed.
    const quick = run({ release: "incompatible", rolling: "0-50" });
    expect(quick.summary.badRequests).toBe(3000);
    expect(quick.summary.detectedAtS).toBeNull();
    expect(run({ strategy: "canary", release: "incompatible" }).summary.badRequests).toBe(178);
  });
});

describe("accounting", () => {
  it("mixed-version failures peak at an even split", () => {
    expect(mixedFailureRate(0)).toBe(0);
    expect(mixedFailureRate(1)).toBe(0);
    expect(mixedFailureRate(0.5)).toBe(0.5);
  });

  it("serves or drops every request in every frame", () => {
    for (const strategy of ["recreate", "rolling", "blue-green", "canary"] as const) {
      for (const release of ["good", "errors", "slow", "incompatible"] as const) {
        const { frames, summary } = run({ strategy, release });
        for (const f of frames) expect(f.served + f.dropped).toBe(DEMAND);
        expect(summary.badRequests).toBe(Math.round(frames.reduce((s, f) => s + f.bad, 0)));
      }
    }
  });
});
