import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUORUM_CONFIG,
  MAX_N,
  WRITE_TIMEOUT_MS,
  batchStats,
  findSeed,
  overlaps,
  quorum,
  runQuorum,
  versionAt,
  type Fault,
  type QuorumConfig,
} from "@/lib/sim/consistency-and-quorums";

const cfg = (patch: Partial<QuorumConfig>): QuorumConfig => ({ ...DEFAULT_QUORUM_CONFIG, ...patch });
const faults = (...f: Fault[]): Fault[] => [...f, ...Array<Fault>(MAX_N - f.length).fill("ok")];

describe("quorum arithmetic", () => {
  it("a majority is floor(N/2) + 1", () => {
    expect(quorum(3)).toBe(2);
    expect(quorum(4)).toBe(3);
    expect(quorum(5)).toBe(3);
  });

  it("read and write sets must overlap exactly when R + W > N", () => {
    expect(overlaps(3, 2, 2)).toBe(true);
    expect(overlaps(3, 3, 1)).toBe(true);
    expect(overlaps(3, 1, 2)).toBe(false);
    expect(overlaps(5, 3, 3)).toBe(true);
    expect(overlaps(5, 2, 3)).toBe(false);
  });
});

describe("a single run", () => {
  it("is deterministic for a seed", () => {
    expect(runQuorum(cfg({}), 7)).toEqual(runQuorum(cfg({}), 7));
  });

  it("acknowledges the write when W replicas have acked, at the W-th ack", () => {
    const run = runQuorum(cfg({ n: 3, w: 2, r: 2 }), 3);
    expect(run.acked).toBe(true);
    expect(run.acks).toHaveLength(2);
    expect(run.ackAt).toBe(Math.max(...run.acks.map((a) => a.at)));
    for (const a of run.acks) expect(a.kind).toBe("replica");
    expect(run.readAt).toBeGreaterThan(run.ackAt!);
  });

  it("reads R distinct replicas and returns the newest version among their replies", () => {
    const run = runQuorum(cfg({ n: 5, w: 1, r: 3 }), 11);
    expect(new Set(run.replies.map((p) => p.replica)).size).toBe(3);
    expect(run.result).toBe(Math.max(...run.replies.map((p) => p.version)));
  });
});

describe("R + W > N with no failures never returns a stale value", () => {
  for (const n of [3, 4, 5]) {
    it(`N = ${n}, every W and R with R + W > N`, () => {
      for (let w = 1; w <= n; w++) {
        for (let r = 1; r <= n; r++) {
          if (r + w <= n) continue;
          const s = batchStats(cfg({ n, w, r }), 300);
          expect(s.failed).toBe(0);
          expect(s.stale).toBe(0);
        }
      }
    });
  }

  it("because the read set always contains a replica that acked the write", () => {
    for (let seed = 0; seed < 200; seed++) {
      const run = runQuorum(cfg({ n: 3, w: 2, r: 2 }), seed);
      const ackers = new Set(run.acks.map((a) => a.replica));
      expect(run.replies.some((p) => ackers.has(p.replica))).toBe(true);
    }
  });

  it("still holds with a replica slow or down, as long as the quorum is strict", () => {
    expect(batchStats(cfg({ n: 3, w: 2, r: 2, faults: faults("slow") }), 500).stale).toBe(0);
    expect(batchStats(cfg({ n: 3, w: 2, r: 2, faults: faults("down") }), 500).stale).toBe(0);
    expect(batchStats(cfg({ n: 5, w: 3, r: 3, faults: faults("down", "slow") }), 500).stale).toBe(0);
  });
});

describe("R + W <= N can return a stale value", () => {
  it("N = 3, W = 1, R = 1 with no failures", () => {
    const s = batchStats(cfg({ n: 3, w: 1, r: 1 }), 1000);
    expect(s.stale).toBeGreaterThan(0);
    expect(s.stale).toBeLessThan(1000);
  });

  it("a lagging replica makes it more likely", () => {
    const healthy = batchStats(cfg({ n: 3, w: 1, r: 1 }), 1000).stale;
    const slow = batchStats(cfg({ n: 3, w: 1, r: 1, faults: faults("ok", "ok", "slow") }), 1000).stale;
    expect(slow).toBeGreaterThan(healthy);
  });

  it("N = 5, W = 2, R = 3 once two replicas lag (on a fast, even network it is rare, not impossible)", () => {
    expect(batchStats(cfg({ n: 5, w: 2, r: 3, faults: faults("slow", "slow") }), 1000).stale).toBeGreaterThan(0);
  });
});

describe("failures that break the overlap argument", () => {
  it("W = N with a replica down fails the write at the timeout, but the others keep the value", () => {
    const run = runQuorum(cfg({ n: 3, w: 3, r: 1, faults: faults("down") }), 1);
    expect(run.acked).toBe(false);
    expect(run.ackAt).toBeNull();
    expect(run.readAt).toBeGreaterThan(WRITE_TIMEOUT_MS);
    expect(run.applyAt[0]).toBe(Infinity);
    expect(Number.isFinite(run.applyAt[1])).toBe(true);
  });

  it("so a later read can return the value of a write the client was told failed", () => {
    const s = batchStats(cfg({ n: 3, w: 3, r: 1, faults: faults("down") }), 500);
    expect(s.failed).toBe(500);
    expect(s.failedSeen).toBeGreaterThan(0);
    expect(s.stale).toBe(0);
  });

  it("a sloppy quorum acks with a stand-in node, so R + W > N can still read stale", () => {
    const sloppy = batchStats(cfg({ n: 3, w: 2, r: 2, sloppy: true, faults: faults("down", "down") }), 500);
    expect(sloppy.failed).toBe(0);
    expect(sloppy.stale).toBeGreaterThan(0);
    const strict = batchStats(cfg({ n: 3, w: 2, r: 2, sloppy: false, faults: faults("down", "down") }), 500);
    expect(strict.failed).toBe(500);
  });

  it("sloppy makes no difference when no home replica is down", () => {
    expect(batchStats(cfg({ sloppy: true }), 200)).toEqual(batchStats(cfg({ sloppy: false }), 200));
  });
});

describe("read repair", () => {
  it("writes the newest value back to the stale replicas the read contacted", () => {
    const c = cfg({ n: 3, w: 1, r: 3, readRepair: true });
    // A replica that replied stale and is still behind when the read finishes (a slow one).
    const lagging = cfg({ ...c, faults: faults("slow") });
    const seed = findSeed(lagging, (run) => run.replies.some((p) => p.version === 1 && run.applyAt[p.replica] > run.readDoneAt));
    expect(seed).not.toBeNull();
    const run = runQuorum(lagging, seed!);
    const stale = run.replies.filter((p) => p.version < run.result).map((p) => p.replica);
    expect(run.repaired.sort()).toEqual(stale.sort());
    for (const i of run.repaired) {
      expect(versionAt(run, i, run.readDoneAt - 1)).toBe(1);
      expect(versionAt(run, i, run.readDoneAt)).toBe(2);
    }
  });

  it("does nothing when switched off", () => {
    const c = cfg({ n: 3, w: 1, r: 3, readRepair: false });
    for (let seed = 0; seed < 50; seed++) expect(runQuorum(c, seed).repaired).toEqual([]);
  });

  it("never touches replicas the read didn't contact", () => {
    for (let seed = 0; seed < 100; seed++) {
      const run = runQuorum(cfg({ n: 5, w: 1, r: 2 }), seed);
      const contacted = new Set(run.replies.map((p) => p.replica));
      for (const i of run.repaired) expect(contacted.has(i)).toBe(true);
    }
  });
});

describe("findSeed", () => {
  it("finds a run with the asked-for outcome", () => {
    const c = cfg({ n: 3, w: 1, r: 1 });
    const seed = findSeed(c, (run) => run.outcome === "stale");
    expect(seed).not.toBeNull();
    expect(runQuorum(c, seed!).outcome).toBe("stale");
  });

  it("returns null when no run qualifies", () => {
    expect(findSeed(cfg({ n: 3, w: 2, r: 2 }), (run) => run.outcome === "stale", 0, 200)).toBeNull();
  });
});

describe("the page's show-me presets each have a run that shows them", () => {
  const cases: [string, Partial<QuorumConfig>, (run: ReturnType<typeof runQuorum>) => boolean][] = [
    ["quorum, fresh", { n: 3, w: 2, r: 2 }, (run) => run.outcome === "fresh"],
    ["W = R = 1, stale", { n: 3, w: 1, r: 1 }, (run) => run.outcome === "stale"],
    ["slow replica, stale", { n: 3, w: 1, r: 1, faults: faults("ok", "ok", "slow") }, (run) => run.outcome === "stale"],
    ["failed write read", { n: 3, w: 3, r: 2, faults: faults("down") }, (run) => run.outcome === "failed-write-seen"],
    ["failed write, old value", { n: 3, w: 3, r: 1, faults: faults("down"), readRepair: false }, (run) => run.outcome === "fresh" && !run.acked],
    ["sloppy, stale", { n: 3, w: 2, r: 2, sloppy: true, faults: faults("down", "down") }, (run) => run.outcome === "stale" && run.acks.some((a) => a.kind === "hint")],
    ["read repair", { n: 5, w: 3, r: 3, faults: faults("slow") }, (run) => run.repaired.length > 0],
  ];
  for (const [name, patch, want] of cases) {
    it(name, () => expect(findSeed(cfg(patch), want, 1)).not.toBeNull());
  }
});
