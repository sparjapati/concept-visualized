import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLIP,
  DEFAULT_PARAMS,
  FREQ_BINS,
  MIN_RATIO,
  SONGS,
  TIME_FRAMES,
  buildIndex,
  estimate,
  fanOutSweep,
  fingerprint,
  hashSurvival,
  makeClip,
  matchClip,
  noiseSweep,
  packHash,
  recognize,
  unpackHash,
  type ClipConfig,
} from "@/lib/sim/music-recognition";

const clip = (over: Partial<ClipConfig> = {}): ClipConfig => ({ ...DEFAULT_CLIP, ...over });

describe("synthetic songs", () => {
  it("are deterministic, inside the grid and without duplicate peaks", () => {
    expect(SONGS.length).toBe(5);
    for (const song of SONGS) {
      expect(song.peaks.length).toBeGreaterThan(TIME_FRAMES * 0.8);
      const seen = new Set<string>();
      for (const p of song.peaks) {
        expect(p.t).toBeGreaterThanOrEqual(0);
        expect(p.t).toBeLessThan(TIME_FRAMES);
        expect(p.f).toBeGreaterThanOrEqual(0);
        expect(p.f).toBeLessThan(FREQ_BINS);
        const key = `${p.t}:${p.f}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  it("differ from one another", () => {
    const a = SONGS[0].peaks.slice(0, 20).map((p) => p.f).join();
    const b = SONGS[1].peaks.slice(0, 20).map((p) => p.f).join();
    expect(a).not.toBe(b);
  });
});

describe("hash packing", () => {
  it("round-trips (f1, f2, Δt) through one integer", () => {
    const h = packHash(31, 7, 16);
    expect(unpackHash(h)).toEqual({ f1: 31, f2: 7, dt: 16 });
    expect(packHash(0, 0, 1)).not.toBe(packHash(0, 1, 0));
  });
});

describe("fingerprinting", () => {
  it("pairs each anchor with at most F points in its target zone", () => {
    const peaks = [
      { t: 0, f: 10 },
      { t: 2, f: 12 },
      { t: 3, f: 9 },
      { t: 5, f: 11 },
      { t: 40, f: 10 },
    ];
    const hashes = fingerprint(peaks, { ...DEFAULT_PARAMS, fanOut: 2 });
    const fromFirst = hashes.filter((h) => h.t === 0);
    expect(fromFirst).toHaveLength(2);
    expect(fromFirst.map((h) => unpackHash(h.hash))).toEqual([
      { f1: 10, f2: 12, dt: 2 },
      { f1: 10, f2: 9, dt: 3 },
    ]);
    // the point at t = 40 is outside every target zone
    expect(hashes.some((h) => unpackHash(h.hash).dt > DEFAULT_PARAMS.maxDt)).toBe(false);
  });

  it("is translation invariant: shifting a clip in time keeps its hashes", () => {
    const peaks = SONGS[2].peaks.filter((p) => p.t < 50);
    const shifted = peaks.map((p) => ({ ...p, t: p.t + 33 }));
    const a = fingerprint(peaks, DEFAULT_PARAMS).map((h) => h.hash);
    const b = fingerprint(shifted, DEFAULT_PARAMS).map((h) => h.hash);
    expect(b).toEqual(a);
  });

  it("grows the index roughly F-fold with the fan-out", () => {
    const one = buildIndex(SONGS, { ...DEFAULT_PARAMS, fanOut: 1 });
    const ten = buildIndex(SONGS, { ...DEFAULT_PARAMS, fanOut: 10 });
    expect(ten.entries / one.entries).toBeGreaterThan(7);
    expect(ten.entries / one.entries).toBeLessThanOrEqual(10);
    expect(ten.bytes).toBe(ten.entries * 8);
    expect(ten.hottest).toBeGreaterThan(ten.entries / ten.distinct);
  });
});

describe("noise", () => {
  it("keeps every peak and adds none when the clip is clean", () => {
    const c = makeClip(clip({ dropPct: 0, extraPerSec: 0 }));
    const truth = SONGS[c.config.songId].peaks.filter((p) => p.t >= c.config.start && p.t < c.config.start + c.config.length);
    expect(c.peaks).toHaveLength(truth.length);
    expect(c.dropped).toHaveLength(0);
    expect(c.peaks.every((p) => p.kind === "kept")).toBe(true);
    expect(Math.min(...c.peaks.map((p) => p.t))).toBeGreaterThanOrEqual(0);
  });

  it("drops more peaks as the drop rate rises, monotonically", () => {
    const low = makeClip(clip({ dropPct: 20 }));
    const high = makeClip(clip({ dropPct: 60 }));
    expect(high.dropped.length).toBeGreaterThan(low.dropped.length);
    const lowDropped = new Set(low.dropped.map((p) => `${p.t}:${p.f}`));
    expect(high.dropped.filter((p) => lowDropped.has(`${p.t}:${p.f}`)).length).toBe(lowDropped.size);
  });

  it("adds spurious peaks at the requested rate", () => {
    const c = makeClip(clip({ extraPerSec: 20, length: 50 }));
    expect(c.peaks.filter((p) => p.kind === "spurious")).toHaveLength(100);
  });
});

describe("matching", () => {
  it("finds the right song at the right offset from a clean clip", () => {
    const r = recognize(clip({ songId: 1, start: 70, length: 50, dropPct: 0, extraPerSec: 0 }));
    expect(r.match.winner).toBe(1);
    expect(r.match.recognized).toBe(true);
    const best = r.match.scores[1];
    expect(best.bestOffset).toBe(70);
    expect(best.score).toBe(r.clipHashes);
    expect(r.match.margin).toBeGreaterThan(best.score / 2);
  });

  it("other songs share some hashes but their offsets scatter", () => {
    const r = recognize(clip({ songId: 0, start: 30, length: 60, dropPct: 0, extraPerSec: 0 }));
    const others = r.match.scores.filter((s) => s.songId !== 0);
    expect(others.some((s) => s.matches > 0)).toBe(true);
    for (const s of others) expect(s.score).toBeLessThanOrEqual(s.matches);
    const sum = (f: (s: (typeof others)[number]) => number) => others.reduce((a, s) => a + f(s), 0);
    expect(sum((s) => s.score)).toBeLessThan(sum((s) => s.matches));
    for (const s of others) expect(s.score).toBeLessThan(r.match.scores[0].score / 4);
  });

  it("still wins through heavy noise, with a smaller score", () => {
    const clean = recognize(clip({ dropPct: 0, extraPerSec: 0 }));
    const noisy = recognize(clip({ dropPct: 50, extraPerSec: 20 }));
    expect(noisy.match.winner).toBe(DEFAULT_CLIP.songId);
    expect(noisy.match.scores[DEFAULT_CLIP.songId].score).toBeLessThan(clean.match.scores[DEFAULT_CLIP.songId].score);
  });

  it("gives up when almost every peak is lost", () => {
    const r = recognize(clip({ dropPct: 95, extraPerSec: 30, length: 20 }));
    expect(r.match.recognized).toBe(false);
  });

  it("a narrow lead is not a match, even above the minimum score", () => {
    const r = recognize(clip({ length: 30, dropPct: 60, extraPerSec: 20 }));
    const [a, b] = [...r.match.scores].sort((x, y) => y.score - x.score);
    expect(a.score).toBeLessThan(MIN_RATIO * b.score);
    expect(r.match.recognized).toBe(false);
  });

  it("scores the histogram peak, not the raw hit count", () => {
    const index = buildIndex(SONGS, DEFAULT_PARAMS);
    const c = makeClip(clip({ dropPct: 0, extraPerSec: 0 }));
    const m = matchClip(c.peaks, index, DEFAULT_PARAMS);
    for (const s of m.scores) {
      const tallest = Math.max(0, ...s.histogram.values());
      expect(s.score).toBe(tallest);
      expect([...s.histogram.values()].reduce((a, b) => a + b, 0)).toBe(s.matches);
    }
  });

  it("a repeated chorus gives two tall offset bins for the same song", () => {
    const repeat = SONGS.findIndex((s) => s.repeat);
    const song = SONGS[repeat];
    const r = recognize(clip({ songId: repeat, start: song.repeat!.from, length: 30, dropPct: 0, extraPerSec: 0 }));
    expect(r.match.winner).toBe(repeat);
    const bins = [...r.match.scores[repeat].histogram.entries()].sort((a, b) => b[1] - a[1]);
    expect(bins[1][1]).toBeGreaterThan(bins[0][1] / 2);
    expect(Math.abs(bins[0][0] - bins[1][0])).toBe(song.repeat!.to - song.repeat!.from);
  });
});

describe("sweeps", () => {
  it("the true song's score falls as noise rises", () => {
    const rows = noiseSweep(clip({ extraPerSec: 10 }), [0, 30, 60, 90]);
    expect(rows.map((r) => r.drop)).toEqual([0, 30, 60, 90]);
    for (let i = 1; i < rows.length; i++) expect(rows[i].trueScore).toBeLessThanOrEqual(rows[i - 1].trueScore);
  });

  it("a bigger fan-out costs index size and buys score", () => {
    const rows = fanOutSweep(clip({ dropPct: 40, extraPerSec: 10 }), [1, 3, 10]);
    expect(rows[2].indexEntries).toBeGreaterThan(rows[0].indexEntries * 5);
    expect(rows[2].trueScore).toBeGreaterThan(rows[0].trueScore);
  });
});

describe("hash survival (Wang 2003, §2.2)", () => {
  it("a pair survives with p², an anchor with p·(1 − (1 − p)^F)", () => {
    const s = hashSurvival(0.5, 10);
    expect(s.pair).toBeCloseTo(0.25);
    expect(s.anchor).toBeCloseTo(0.5 * (1 - 0.5 ** 10));
  });
});

describe("estimate", () => {
  it("computes index size and lookup load from the inputs", () => {
    const e = estimate({
      tracks: 1_000_000,
      avgTrackSeconds: 200,
      peaksPerSecond: 10,
      fanOut: 10,
      bytesPerEntry: 8,
      replicas: 3,
      monthlyUsers: 1_000_000,
      recognitionsPerUserPerMonth: 30,
      peakFactor: 3,
      clipSeconds: 10,
      hashBits: 32,
      audioBytesPerSecond: 16_000,
    });
    expect(e.hashesPerTrack).toBe(20_000);
    expect(e.indexEntries).toBe(2e10);
    expect(e.indexBytes).toBe(1.6e11);
    expect(e.replicatedBytes).toBe(4.8e11);
    expect(e.avgQps).toBeCloseTo(3e7 / (30 * 24 * 60 * 60));
    expect(e.peakQps).toBeCloseTo(e.avgQps * 3);
    expect(e.hashesPerQuery).toBe(1000);
    expect(e.lookupsPerSecondPeak).toBeCloseTo(e.peakQps * 1000);
    expect(e.avgPostingsPerHash).toBeCloseTo(2e10 / 2 ** 32);
    expect(e.uploadBytesHashes).toBe(8000);
    expect(e.uploadBytesAudio).toBe(160_000);
  });
});
