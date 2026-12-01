import { describe, expect, it } from "vitest";
import {
  QUORUM,
  createCluster,
  concurrentVersions,
  diverged,
  hasQuorum,
  heal,
  lostWrites,
  read,
  reachable,
  recordWrite,
  setMode,
  toggleLink,
  write,
  type CapMode,
  type Cluster,
  type Lineage,
} from "@/lib/sim/cap-cluster";

/** Cuts every link between {0,1} and {2,3,4}. */
function partition(c: Cluster): Cluster {
  let out = c;
  for (const a of [0, 1]) for (const b of [2, 3, 4]) out = toggleLink(out, a, b);
  return out;
}

describe("cap-cluster", () => {
  it("computes quorum", () => {
    expect(QUORUM(5)).toBe(3);
    expect(QUORUM(4)).toBe(3);
  });

  it("creates a healthy cluster of 5 by default", () => {
    const c = createCluster("CP");
    expect(c).toEqual({ size: 5, mode: "CP", data: [null, null, null, null, null], cut: [], clock: 0 });
    expect(createCluster("AP", 3).size).toBe(3);
  });

  it("switches mode without touching data", () => {
    const c = setMode(createCluster("CP"), "AP");
    expect(c.mode).toBe("AP");
    expect(c.data).toEqual(createCluster("CP").data);
  });

  it("toggles links symmetrically and idempotently", () => {
    const c = createCluster("CP");
    expect(toggleLink(c, 2, 2)).toBe(c);
    const cut = toggleLink(c, 3, 1);
    expect(cut.cut).toEqual(["1-3"]);
    expect(toggleLink(cut, 1, 3)).toEqual(c);
    expect(c.cut).toEqual([]);
  });

  it("cutting a single link does not partition the mesh", () => {
    const c = toggleLink(createCluster("CP"), 0, 1);
    expect(reachable(c, 0)).toEqual([0, 1, 2, 3, 4]);
    const { result } = write(c, 0, "a");
    expect(result).toEqual({ ok: true, appliedTo: [0, 1, 2, 3, 4] });
  });

  it("reachable returns the sorted component including self", () => {
    const c = partition(createCluster("CP"));
    expect(reachable(c, 1)).toEqual([0, 1]);
    expect(reachable(c, 4)).toEqual([2, 3, 4]);
  });

  it("throws RangeError for out-of-range replicas", () => {
    const c = createCluster("CP");
    expect(() => reachable(c, 5)).toThrow(RangeError);
    expect(() => write(c, -1, "x")).toThrow(RangeError);
    expect(() => read(c, 1.5)).toThrow(RangeError);
    expect(() => toggleLink(c, 0, 9)).toThrow(RangeError);
  });

  it("CP: minority side rejects writes and reads, majority accepts", () => {
    const c = partition(createCluster("CP"));
    const minority = write(c, 0, "x");
    expect(minority.result).toEqual({ ok: false, reason: "no-quorum", reachableCount: 2 });
    expect(minority.cluster).toEqual(c);
    const majority = write(c, 2, "y");
    expect(majority.result).toEqual({ ok: true, appliedTo: [2, 3, 4] });
    expect(majority.cluster.data[0]).toBeNull();
    expect(majority.cluster.data[3]).toEqual({ value: "y", ts: 1, writtenAt: 2 });
    expect(read(c, 1)).toEqual({ ok: false, reason: "no-quorum", reachableCount: 2 });
    expect(read(majority.cluster, 4)).toEqual({ ok: true, value: { value: "y", ts: 1, writtenAt: 2 }, stale: false });
  });

  it("CP read returns the newest value in the component", () => {
    let c = createCluster("CP");
    c = write(c, 0, "a").cluster;
    c = write(c, 1, "b").cluster;
    expect(read(c, 3)).toMatchObject({ ok: true, value: { value: "b", ts: 2 }, stale: false });
  });

  it("AP: both sides accept writes, reads are local and flagged stale", () => {
    const c = partition(createCluster("AP"));
    const x = write(c, 0, "x");
    expect(x.result).toEqual({ ok: true, appliedTo: [0, 1] });
    const y = write(x.cluster, 3, "y");
    expect(y.result).toEqual({ ok: true, appliedTo: [2, 3, 4] });
    expect(read(y.cluster, 1)).toEqual({ ok: true, value: { value: "x", ts: 1, writtenAt: 0 }, stale: true });
    expect(read(y.cluster, 4)).toMatchObject({ ok: true, value: { value: "y" }, stale: false });
  });

  it("AP: an empty replica is stale when others hold data", () => {
    const c = partition(createCluster("AP"));
    const { cluster } = write(c, 3, "y");
    expect(read(cluster, 0)).toEqual({ ok: true, value: null, stale: true });
    expect(read(createCluster("AP"), 0)).toEqual({ ok: true, value: null, stale: false });
  });

  it("heal converges on the newest write and reports overwritten versions", () => {
    let c = partition(createCluster("AP"));
    c = write(c, 0, "x").cluster;
    c = write(c, 3, "y").cluster;
    const healed = heal(c);
    expect(healed.cluster.cut).toEqual([]);
    expect(healed.cluster.data.every((d) => d?.value === "y")).toBe(true);
    expect(healed.overwritten).toEqual([{ value: "x", ts: 1, writtenAt: 0 }]);
  });

  it("heal without divergence overwrites nothing", () => {
    let c = write(createCluster("CP"), 0, "a").cluster;
    expect(heal(c).overwritten).toEqual([]);
    c = partition(c);
    expect(heal(c).overwritten).toEqual([]);
    expect(heal(createCluster("AP")).overwritten).toEqual([]);
  });

  it("does not mutate its input", () => {
    const modes: CapMode[] = ["CP", "AP"];
    for (const m of modes) {
      const c = createCluster(m);
      const snap = JSON.stringify(c);
      write(c, 0, "a");
      toggleLink(c, 0, 1);
      heal(c);
      expect(JSON.stringify(c)).toBe(snap);
    }
  });
});

describe("cap-cluster: quorum, divergence and lineage", () => {
  it("hasQuorum is true only inside a majority component", () => {
    const c = partition(createCluster("CP"));
    expect(hasQuorum(c, 0)).toBe(false);
    expect(hasQuorum(c, 3)).toBe(true);
    expect(hasQuorum(createCluster("AP"), 1)).toBe(true);
  });

  it("diverged reports whether replicas hold different versions", () => {
    let c = createCluster("AP");
    expect(diverged(c)).toBe(false);
    c = write(c, 0, "a").cluster;
    expect(diverged(c)).toBe(false);
    c = partition(c);
    c = write(c, 3, "b").cluster;
    expect(diverged(c)).toBe(true);
    // Re-linking alone does not converge data; only heal does.
    let relinked = c;
    for (const a of [0, 1]) for (const b of [2, 3, 4]) relinked = toggleLink(relinked, a, b);
    expect(relinked.cut).toEqual([]);
    expect(diverged(relinked)).toBe(true);
    expect(diverged(heal(c).cluster)).toBe(false);
  });

  it("recordWrite remembers every version the writer's side already held, transitively", () => {
    let c = createCluster("AP");
    let lineage: Lineage = {};
    lineage = recordWrite(lineage, c, 0);
    c = write(c, 0, "a").cluster; // ts 1 everywhere
    c = partition(c);
    lineage = recordWrite(lineage, c, 0);
    c = write(c, 0, "b").cluster; // ts 2 on {0,1}
    lineage = recordWrite(lineage, c, 1);
    c = write(c, 1, "c").cluster; // ts 3 on {0,1}
    expect(lineage).toEqual({ 1: [], 2: [1], 3: [1, 2] });
  });

  it("lostWrites keeps only overwritten versions the winner never saw", () => {
    let c = write(createCluster("AP"), 0, "a").cluster;
    let lineage: Lineage = { 1: [] };
    c = partition(c);
    lineage = recordWrite(lineage, c, 0);
    c = write(c, 0, "x").cluster; // ts 2 on {0,1}: saw ts 1
    lineage = recordWrite(lineage, c, 3);
    c = write(c, 3, "y").cluster; // ts 3 on {2,3,4}: saw ts 1, never ts 2
    const { cluster, overwritten } = heal(c);
    expect(overwritten.map((v) => v.value)).toEqual(["x"]);
    expect(lostWrites(lineage, cluster.data[0], overwritten)).toEqual([{ value: "x", ts: 2, writtenAt: 0 }]);
  });

  it("a CP majority write supersedes the minority's older value, so nothing is lost on heal", () => {
    let c = write(createCluster("CP"), 0, "a").cluster;
    let lineage: Lineage = { 1: [] };
    c = partition(c);
    lineage = recordWrite(lineage, c, 2);
    c = write(c, 2, "b").cluster;
    const { cluster, overwritten } = heal(c);
    expect(overwritten.map((v) => v.value)).toEqual(["a"]);
    expect(lostWrites(lineage, cluster.data[0], overwritten)).toEqual([]);
  });

  it("concurrentVersions finds reachable versions the newest one never saw", () => {
    let c = write(createCluster("AP"), 0, "a").cluster;
    let lineage: Lineage = { 1: [] };
    c = partition(c);
    lineage = recordWrite(lineage, c, 0);
    c = write(c, 0, "x").cluster; // ts 2
    lineage = recordWrite(lineage, c, 3);
    c = write(c, 3, "y").cluster; // ts 3, never saw x
    // Still split: each side agrees internally.
    expect(concurrentVersions(c, lineage, 0)).toEqual([]);
    expect(concurrentVersions(c, lineage, 4)).toEqual([]);
    // One cross link restored: x and y are concurrent.
    const relinked = toggleLink(c, 1, 2);
    expect(concurrentVersions(relinked, lineage, 0)).toEqual([{ value: "x", ts: 2, writtenAt: 0 }]);
    expect(concurrentVersions(relinked, lineage, 4)).toEqual([{ value: "x", ts: 2, writtenAt: 0 }]);
    expect(concurrentVersions(heal(c).cluster, lineage, 0)).toEqual([]);
    expect(concurrentVersions(createCluster("CP"), {}, 2)).toEqual([]);
  });

  it("an older value the newest write superseded is not concurrent, just behind", () => {
    let c = write(createCluster("CP"), 0, "a").cluster;
    let lineage: Lineage = { 1: [] };
    c = partition(c);
    lineage = recordWrite(lineage, c, 2);
    c = write(c, 2, "b").cluster; // majority only
    let relinked = c;
    for (const a of [0, 1]) for (const b of [2, 3, 4]) relinked = toggleLink(relinked, a, b);
    expect(diverged(relinked)).toBe(true);
    expect(concurrentVersions(relinked, lineage, 0)).toEqual([]);
  });

  it("a CP read from the former minority, once it has quorum again, returns the newest value and is not stale", () => {
    let c = write(createCluster("CP"), 0, "a").cluster;
    c = partition(c);
    c = write(c, 2, "b").cluster;
    const relinked = toggleLink(c, 1, 2);
    expect(c.data[0]?.value).toBe("a");
    expect(read(relinked, 0)).toEqual({ ok: true, value: { value: "b", ts: 2, writtenAt: 2 }, stale: false });
  });
});
