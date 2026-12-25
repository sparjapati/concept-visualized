import { describe, expect, it } from "vitest";
import {
  NTPD_MAX_SLEW_PPM,
  NTPD_STEP_THRESHOLD_MS,
  SERVER_HOLD_MS,
  berkeleyRound,
  commitWait,
  driftSeries,
  ntpCorrection,
  ntpEstimate,
  ntpTimestamps,
  peakOffsetMs,
  type NtpParams,
} from "@/lib/sim/clock-sync";

const base: NtpParams = { trueOffsetMs: 40, outMs: 30, backMs: 30, startMs: 1000 };

describe("ntpTimestamps", () => {
  it("stamps t1 and t4 on the client's clock and t2, t3 on the server's", () => {
    const t = ntpTimestamps(base);
    expect(t.t1).toBe(1040); // client is 40 ms ahead of true time 1000
    expect(t.t2).toBe(1030); // server (the reference) receives after 30 ms
    expect(t.t3).toBe(1030 + SERVER_HOLD_MS);
    expect(t.t4).toBe(1000 + 30 + SERVER_HOLD_MS + 30 + 40);
  });

  it("records the true (reference) time of every event for drawing", () => {
    const t = ntpTimestamps({ ...base, outMs: 80, backMs: 10 });
    expect(t.trueAt).toEqual({ t1: 1000, t2: 1080, t3: 1080 + SERVER_HOLD_MS, t4: 1080 + SERVER_HOLD_MS + 10 });
  });
});

describe("ntpEstimate", () => {
  it("recovers the offset exactly when both directions take the same time", () => {
    const e = ntpEstimate(base);
    expect(e.theta).toBeCloseTo(-40); // add −40 ms to the client: it is 40 ms ahead
    expect(e.delta).toBeCloseTo(60);
    expect(e.error).toBeCloseTo(0);
  });

  it("is off by half the difference between the two directions", () => {
    const e = ntpEstimate({ ...base, outMs: 120, backMs: 20 });
    expect(e.delta).toBeCloseTo(140);
    expect(e.error).toBeCloseTo((120 - 20) / 2);
    expect(e.theta).toBeCloseTo(-40 + 50);
  });

  it("errs the other way when the return path is slower", () => {
    const e = ntpEstimate({ ...base, outMs: 10, backMs: 90 });
    expect(e.error).toBeCloseTo(-40);
  });

  it("excludes the server's hold time from the delay", () => {
    expect(ntpEstimate({ ...base, outMs: 5, backMs: 7 }).delta).toBeCloseTo(12);
  });

  it("never errs by more than half the round-trip delay", () => {
    for (const outMs of [1, 10, 50, 200]) {
      for (const backMs of [1, 10, 50, 200]) {
        const e = ntpEstimate({ ...base, trueOffsetMs: -75, outMs, backMs });
        expect(Math.abs(e.error)).toBeLessThanOrEqual(e.bound + 1e-9);
        expect(e.bound).toBeCloseTo(e.delta / 2);
      }
    }
  });

  it("matches the raw formulas on the timestamps", () => {
    const p = { ...base, trueOffsetMs: -17, outMs: 33, backMs: 4 };
    const { t1, t2, t3, t4 } = ntpTimestamps(p);
    const e = ntpEstimate(p);
    expect(e.theta).toBeCloseTo((t2 - t1 + (t3 - t4)) / 2);
    expect(e.delta).toBeCloseTo(t4 - t1 - (t3 - t2));
  });
});

describe("ntpCorrection (ntpd defaults)", () => {
  it("slews offsets up to the 128 ms step threshold at 500 ppm", () => {
    expect(NTPD_STEP_THRESHOLD_MS).toBe(128);
    expect(NTPD_MAX_SLEW_PPM).toBe(500);
    const c = ntpCorrection(-40);
    expect(c.kind).toBe("slew");
    // 40 ms at 0.5 ms per second
    expect(c.slewSeconds).toBeCloseTo(80);
  });

  it("treats exactly 128 ms as a slew and anything larger as a step", () => {
    expect(ntpCorrection(128).kind).toBe("slew");
    expect(ntpCorrection(-128.5).kind).toBe("step");
    expect(ntpCorrection(-128.5).slewSeconds).toBeNull();
  });

  it("needs no correction at zero", () => {
    expect(ntpCorrection(0)).toEqual({ kind: "none", slewSeconds: 0 });
  });
});

describe("drift between syncs", () => {
  it("starts at the true offset, drops to the residual error at each sync, then ramps by the drift", () => {
    const p = { ...base, outMs: 50, backMs: 10 };
    const pts = driftSeries(p, { driftPpm: 100, pollSeconds: 64, polls: 2 });
    expect(pts[0]).toEqual({ s: 0, ms: 40 });
    // residual after a sync = (out − back)/2 = 20 ms, ramping 100 ppm × 64 s = 6.4 ms
    expect(pts[1]).toEqual({ s: 0, ms: 20 });
    expect(pts[2].s).toBe(64);
    expect(pts[2].ms).toBeCloseTo(26.4);
    expect(pts[3]).toEqual({ s: 64, ms: 20 });
    expect(pts.at(-1)!.s).toBe(128);
  });

  it("drifts negative for a slow clock", () => {
    const pts = driftSeries(base, { driftPpm: -50, pollSeconds: 1024, polls: 1 });
    expect(pts.at(-1)!.ms).toBeCloseTo(-51.2);
  });

  it("reports the worst offset just before a sync", () => {
    expect(peakOffsetMs(base, { driftPpm: 200, pollSeconds: 1024 })).toBeCloseTo(204.8);
    expect(peakOffsetMs({ ...base, outMs: 10, backMs: 50 }, { driftPpm: -10, pollSeconds: 64 })).toBeCloseTo(-20.64);
    // a fast clock with a negative residual: the residual itself is the worst point
    expect(peakOffsetMs({ ...base, outMs: 10, backMs: 90 }, { driftPpm: 10, pollSeconds: 64 })).toBeCloseTo(-40);
  });
});

describe("berkeleyRound", () => {
  it("averages the clocks within the threshold and sends each machine its correction", () => {
    const r = berkeleyRound([0, 25, -10, 300], 100);
    expect(r.included).toEqual([true, true, true, false]);
    expect(r.average).toBeCloseTo(5);
    expect(r.adjustments).toEqual([5, -20, 15, -295]);
  });

  it("agrees with itself, not with real time: all-fast clocks stay fast", () => {
    const r = berkeleyRound([30, 40, 50], 100);
    expect(r.average).toBeCloseTo(40);
    expect(r.adjustments.map((a, i) => [30, 40, 50][i] + a)).toEqual([40, 40, 40]);
  });
});

describe("commitWait", () => {
  it("waits until the earliest possible time passes the commit timestamp: about 2ε", () => {
    const w = commitWait(4);
    expect(w.timestamp).toBe(4); // s = TT.now().latest, measured from the true time 0
    expect(w.waitMs).toBe(8);
  });
});
