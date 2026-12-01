import { describe, expect, it } from "vitest";
import { QUORUM, createCluster, heal, read, reachable, setMode, toggleLink, write, type CapMode, type Cluster } from "@/lib/sim/cap-cluster";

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
