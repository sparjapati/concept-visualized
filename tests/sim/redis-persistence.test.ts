import { describe, expect, it } from "vitest";
import {
  BOX_GB,
  DATASET_GB,
  MODES,
  OPS,
  REWRITE_AT_S,
  atRiskS,
  collapse,
  cowPeakGb,
  crashAt,
  replay,
  rewrite,
} from "@/lib/sim/redis-persistence";

describe("crashAt", () => {
  it("acknowledges every write before the crash, whatever the mode", () => {
    for (const m of MODES) expect(crashAt(m, 45).acknowledged).toHaveLength(OPS.filter((o) => o.at < 45).length);
  });

  it("RDB restores the state at the last completed snapshot’s fork", () => {
    const r = crashAt("rdb", 45);
    expect(r.survived.every((o) => o.at < 40)).toBe(true);
    expect(r.lost.map((o) => o.at)).toEqual([41.5, 43.5]);
    expect(r.source).toContain("40 s");
    expect(atRiskS(r, 45)).toBe(5);
  });

  it("RDB discards a snapshot still being written at the crash", () => {
    const r = crashAt("rdb", 22);
    expect(r.survived).toEqual([]);
    expect(r.restored).toEqual({ views: 0, carts: [] });
    expect(r.source).toContain("temp file is discarded");
  });

  it("AOF always loses nothing acknowledged", () => {
    for (const t of [5, 22, 45, 59.8]) expect(crashAt("aof-always", t).lost).toEqual([]);
  });

  it("AOF everysec loses only writes since the last fsync, under a second", () => {
    const r = crashAt("aof-everysec", 59.8);
    expect(r.lost.map((o) => o.at)).toEqual([59.5]);
    expect(atRiskS(r, 59.8)).toBeCloseTo(0.8);
    expect(crashAt("aof-everysec", 59.2).lost).toEqual([]);
    for (let t = 1; t < 60; t += 0.7) expect(atRiskS(crashAt("aof-everysec", t), t)).toBeLessThan(1);
  });

  it("hybrid keeps everysec’s durability but restarts from a preamble plus a short tail", () => {
    for (const t of [25, 45, 59.8]) expect(crashAt("hybrid", t).survived).toEqual(crashAt("aof-everysec", t).survived);
    const h = crashAt("hybrid", 59.8);
    const a = crashAt("aof-everysec", 59.8);
    expect(h.restart.snapshotKeys).toBeGreaterThan(0);
    expect(h.restart.replayed).toBe(OPS.filter((o) => o.at >= REWRITE_AT_S && o.at < 59).length);
    expect(h.restart.replayed).toBeLessThan(a.restart.replayed);
  });

  it("hybrid falls back to the whole old AOF if the rewrite hadn’t finished", () => {
    const r = crashAt("hybrid", REWRITE_AT_S + 1);
    expect(r.restart.snapshotKeys).toBe(0);
    expect(r.source).toContain("hadn’t finished");
  });

  it("rebuilds the dataset the survived writes describe", () => {
    const r = crashAt("aof-always", 60);
    expect(r.restored.views).toBe(24);
    expect(r.restored.carts).toHaveLength(6);
  });
});

describe("AOF rewrite", () => {
  const log = [...Array(1000).fill("INCR counter"), "SET cart:1 a", "DEL cart:1", "SET cart:2 b"];

  it("collapses runs of the same command into one line with a count", () => {
    expect(collapse(log)[0]).toEqual({ text: "INCR counter", count: 1000 });
  });

  it("rewrites to the minimal commands that rebuild the same data", () => {
    const r = rewrite(log, false);
    expect(r.commands).toEqual(["SET counter 1000", "SET cart:2 b"]);
    expect(replay(r.commands)).toEqual(replay(log));
  });

  it("hybrid writes the same state as one RDB preamble", () => {
    const r = rewrite(log, true);
    expect(r.lines).toEqual([{ text: "RDB preamble: 2 keys", count: 1, preamble: true }]);
    expect(rewrite([], true).lines).toEqual([]);
  });
});

describe("cowPeakGb", () => {
  it("costs nothing extra when no page is written, and up to double when all are", () => {
    expect(cowPeakGb(0)).toEqual({ peakGb: DATASET_GB, copiedGb: 0, oom: false });
    expect(cowPeakGb(1).peakGb).toBe(2 * DATASET_GB);
    expect(cowPeakGb(1).oom).toBe(2 * DATASET_GB > BOX_GB);
    expect(cowPeakGb(0.25).oom).toBe(false);
  });
});
