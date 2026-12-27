import { describe, expect, it } from "vitest";
import {
  BBA,
  LADDER,
  MAX_BUFFER_S,
  SAFETY,
  bandwidthAt,
  bbaChoice,
  bbaRateMap,
  bufferAt,
  downloadTime,
  edgeHitRatio,
  estimate,
  harmonicMean,
  simulatePlayback,
  summarize,
  throughputChoice,
  transcodeTime,
  type PlaybackConfig,
} from "@/lib/sim/video-streaming";

const base: PlaybackConfig = { algo: "throughput", segmentS: 4, trace: "steady", peakKbps: 5_000 };
const kbps = LADDER.map((r) => r.kbps);

describe("bandwidth trace", () => {
  it("is constant for steady, drops to 8% for 30 s on drop", () => {
    expect(bandwidthAt("steady", 5_000, 10)).toBe(5_000);
    expect(bandwidthAt("drop", 5_000, 39.9)).toBe(5_000);
    expect(bandwidthAt("drop", 5_000, 40)).toBe(400);
    expect(bandwidthAt("drop", 5_000, 69.9)).toBe(400);
    expect(bandwidthAt("drop", 5_000, 70)).toBe(5_000);
  });
  it("fluctuating never exceeds the peak and does dip", () => {
    const values = Array.from({ length: 120 }, (_, t) => bandwidthAt("fluctuating", 5_000, t));
    expect(Math.max(...values)).toBe(5_000);
    expect(Math.min(...values)).toBeLessThan(2_000);
  });
});

describe("downloadTime", () => {
  it("integrates a piecewise-constant trace across a second boundary", () => {
    // 5,000 kbit/s for 40 s, then 400 kbit/s: 900 kbits starting at 39.9 s → 0.1 s at 5,000 (500 kbits) + 1 s at 400.
    expect(downloadTime("drop", 5_000, 39.9, 900)).toBeCloseTo(1.1, 6);
  });
  it("is size / bandwidth on a steady link", () => {
    expect(downloadTime("steady", 5_000, 3.3, 8_000)).toBeCloseTo(1.6, 6);
  });
});

describe("throughput rule", () => {
  it("uses the harmonic mean, which a single fast sample can't drag up", () => {
    expect(harmonicMean([1_000, 1_000, 10_000])).toBeCloseTo(3 / (2 / 1_000 + 1 / 10_000), 6);
    expect(harmonicMean([])).toBeNull();
  });
  it("picks the highest rendition under SAFETY × estimate, lowest with no estimate", () => {
    expect(throughputChoice(null)).toBe(0);
    expect(SAFETY).toBe(0.8);
    // 0.8 × 5,000 = 4,000 → 2,000 kbit/s rendition (4,500 is above it).
    expect(kbps[throughputChoice(5_000)]).toBe(2_000);
    expect(kbps[throughputChoice(100)]).toBe(kbps[0]);
    expect(kbps[throughputChoice(100_000)]).toBe(kbps[kbps.length - 1]);
  });
});

describe("buffer-based rule (BBA-0 style)", () => {
  it("maps the reservoir to the lowest rate and reservoir + cushion to the highest", () => {
    expect(bbaRateMap(0)).toBe(kbps[0]);
    expect(bbaRateMap(BBA.reservoirS)).toBe(kbps[0]);
    expect(bbaRateMap(BBA.reservoirS + BBA.cushionS)).toBe(kbps[kbps.length - 1]);
    const mid = bbaRateMap(BBA.reservoirS + BBA.cushionS / 2);
    expect(mid).toBeCloseTo((kbps[0] + kbps[kbps.length - 1]) / 2, 6);
  });
  it("stays at the current rate until the map crosses the next rendition up or down", () => {
    const i2000 = kbps.indexOf(2_000);
    // Find a buffer whose map value lies strictly between 2,000 and 4,500.
    const buffer = BBA.reservoirS + (BBA.cushionS * (3_000 - kbps[0])) / (kbps[kbps.length - 1] - kbps[0]);
    expect(bbaChoice(buffer, i2000)).toBe(i2000);
    // From the lowest rendition the same buffer jumps up to the highest rendition below f(B).
    expect(kbps[bbaChoice(buffer, 0)]).toBe(2_000);
    // In the reservoir it falls to the lowest; above the cushion it goes to the top.
    expect(bbaChoice(1, i2000)).toBe(0);
    expect(bbaChoice(BBA.reservoirS + BBA.cushionS + 1, i2000)).toBe(kbps.length - 1);
  });
});

describe("simulatePlayback", () => {
  it("on a steady 5 Mbps link the throughput rule settles at 2 Mbps after one switch, with no stalls", () => {
    const run = simulatePlayback(base);
    const s = summarize(run);
    expect(run.segments[0].rendition).toBe(0);
    expect(run.segments.slice(1).every((seg) => kbps[seg.rendition] === 2_000)).toBe(true);
    expect(s.switches).toBe(1);
    expect(s.rebufferS).toBe(0);
    // Startup = first (lowest) segment's download: 145 × 4 kbits at 5,000 kbit/s.
    expect(s.startupS).toBeCloseTo((kbps[0] * 4) / 5_000, 6);
  });

  it("never lets the buffer exceed the cap and never goes negative", () => {
    for (const trace of ["steady", "drop", "fluctuating"] as const) {
      for (const algo of ["throughput", "buffer"] as const) {
        const run = simulatePlayback({ ...base, trace, algo, segmentS: 6 });
        for (const p of run.buffer) {
          expect(p.b).toBeGreaterThanOrEqual(-1e-9);
          expect(p.b).toBeLessThanOrEqual(MAX_BUFFER_S + 1e-9);
        }
      }
    }
  });

  it("conserves time: buffered video = downloaded − played", () => {
    const run = simulatePlayback({ ...base, trace: "drop", segmentS: 6 });
    const last = run.segments[run.segments.length - 1];
    const downloaded = run.segments.length * 6;
    const s = summarize(run);
    // Played = wall time since startup minus stalls, up to the last arrival.
    const played = last.end - (s.startupS ?? 0) - s.rebufferS;
    expect(last.bufferAfter).toBeCloseTo(downloaded - played, 6);
  });

  it("on the drop, one in-flight 6 s segment outlasts the buffer; 2 s segments don't stall", () => {
    const long = summarize(simulatePlayback({ ...base, trace: "drop", segmentS: 6 }));
    expect(long.rebufferS).toBeGreaterThan(0);
    const short = summarize(simulatePlayback({ ...base, trace: "drop", segmentS: 2 }));
    expect(short.rebufferS).toBe(0);
  });

  it("records no zero-length stalls", () => {
    for (const trace of ["steady", "drop", "fluctuating"] as const)
      for (const algo of ["throughput", "buffer"] as const)
        for (const segmentS of [2, 4, 6] as const)
          for (const st of simulatePlayback({ ...base, trace, algo, segmentS }).stalls) expect(st.end - st.start).toBeGreaterThan(1e-6);
  });

  it("the buffer-based rule starts at the lowest rendition and climbs only as the buffer fills", () => {
    const run = simulatePlayback({ ...base, algo: "buffer" });
    expect(run.segments[0].rendition).toBe(0);
    expect(run.segments[1].rendition).toBe(0);
    expect(summarize(run).rebufferS).toBe(0);
    expect(Math.max(...run.segments.map((x) => x.rendition))).toBeGreaterThan(0);
  });

  it("longer segments mean a longer startup", () => {
    const short = summarize(simulatePlayback({ ...base, segmentS: 2 })).startupS!;
    const long = summarize(simulatePlayback({ ...base, segmentS: 6 })).startupS!;
    expect(long).toBeCloseTo(short * 3, 6);
  });

  it("bufferAt follows the polyline: empty before startup, one segment just after it", () => {
    const run = simulatePlayback(base);
    expect(bufferAt(run, 0.05)).toBe(0);
    const first = run.segments[0];
    expect(bufferAt(run, first.end)).toBeCloseTo(4, 6);
    const second = run.segments[1];
    expect(bufferAt(run, (second.start + second.end) / 2)).toBeCloseTo(4 - (second.end - second.start) / 2, 6);
  });

  it("summarize up to a cursor only counts what has happened by then", () => {
    const run = simulatePlayback({ ...base, trace: "drop", segmentS: 6 });
    const early = summarize(run, 0.01);
    expect(early.segments).toBe(0);
    expect(early.startupS).toBeNull();
    const full = summarize(run);
    const mid = summarize(run, 60);
    expect(mid.segments).toBeLessThan(full.segments);
    expect(mid.rebufferS).toBeLessThanOrEqual(full.rebufferS);
  });
});

describe("estimate", () => {
  it("computes upload volume, ladder storage and egress from the assumptions", () => {
    const e = estimate({
      dailyViewers: 200e6,
      watchMinPerViewer: 30,
      avgPlaybackMbps: 2,
      uploadsPerDay: 1e6,
      avgVideoMin: 8,
      sourceMbps: 10,
      replicas: 3,
      peakFactor: 2,
    });
    expect(e.hoursUploadedPerDay).toBeCloseTo((1e6 * 8) / 60, 6);
    const ladderMbps = kbps.reduce((a, b) => a + b, 0) / 1_000;
    expect(e.ladderGbPerHour).toBeCloseTo((ladderMbps * 3_600) / 8 / 1_000, 6);
    // Egress: 200M × 1,800 s × 2 Mbit/s / 8 = 90 PB/day.
    expect(e.egressPbPerDay).toBeCloseTo(90, 6);
    expect(e.peakEgressTbps).toBeCloseTo(((90e15 * 8) / 86_400 / 1e12) * 2, 6);
    expect(e.uploadsPerSec).toBeCloseTo(1e6 / 86_400, 6);
  });
});

describe("edgeHitRatio (Zipf popularity, cache keeps the most popular)", () => {
  it("is 0 with no cache, 1 with the whole catalogue, and K/N when popularity is uniform", () => {
    expect(edgeHitRatio(0, 1_000, 0.9)).toBe(0);
    expect(edgeHitRatio(1_000, 1_000, 0.9)).toBeCloseTo(1, 9);
    expect(edgeHitRatio(250, 1_000, 0)).toBeCloseTo(0.25, 9);
  });
  it("caching the top 1% catches far more than 1% of views when popularity is skewed", () => {
    expect(edgeHitRatio(1_000, 100_000, 0.9)).toBeGreaterThan(0.3);
  });
});

describe("transcodeTime", () => {
  it("splits into chunks × renditions tasks and schedules them over workers", () => {
    const one = transcodeTime({ videoMin: 10, chunkS: 60, workers: 1 });
    const many = transcodeTime({ videoMin: 10, chunkS: 60, workers: 1_000 });
    expect(one.tasks).toBe(10 * LADDER.length);
    expect(one.parallelS).toBeCloseTo(one.sequentialS, 6);
    // With a worker per task, the makespan is the slowest single task.
    expect(many.parallelS).toBeCloseTo(Math.max(...many.taskS), 6);
    expect(many.speedup).toBeGreaterThan(10);
  });
  it("tiny chunks add per-task overhead to the total work", () => {
    const big = transcodeTime({ videoMin: 10, chunkS: 60, workers: 8 });
    const tiny = transcodeTime({ videoMin: 10, chunkS: 2, workers: 8 });
    expect(tiny.sequentialS).toBeGreaterThan(big.sequentialS);
  });
});
