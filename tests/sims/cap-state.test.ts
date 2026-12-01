import { describe, expect, it } from "vitest";
import {
  SPLIT_CUTS,
  capReducer,
  describeEvent,
  hasConcurrentVersions,
  initialCapSimState,
  replicaName,
  type CapSimAction,
  type CapSimState,
} from "@/components/sims/cap/state";

function run(state: CapSimState, ...actions: CapSimAction[]): CapSimState {
  return actions.reduce(capReducer, state);
}

describe("capReducer", () => {
  it("starts as a healthy, empty CP cluster of five", () => {
    const s = initialCapSimState();
    expect(s.cluster.mode).toBe("CP");
    expect(s.cluster.size).toBe(5);
    expect(s.cluster.cut).toEqual([]);
    expect(s.nextValue).toBe(1);
    expect(s.last).toBeNull();
    expect(replicaName(0)).toBe("R1");
  });

  it("writes auto-numbered values and only consumes a number on success", () => {
    let s = run(initialCapSimState(), { type: "write", at: 0 });
    expect(s.last).toEqual({ kind: "write", at: 0, value: "v1", outcome: "ok", appliedTo: [0, 1, 2, 3, 4] });
    s = run(s, { type: "split" }, { type: "write", at: 1 });
    expect(s.last).toEqual({ kind: "write", at: 1, value: "v2", outcome: "refused", reachableCount: 2 });
    expect(s.nextValue).toBe(2);
    s = run(s, { type: "write", at: 3 });
    expect(s.last).toMatchObject({ value: "v2", outcome: "ok", appliedTo: [2, 3, 4] });
    expect(s.nextValue).toBe(3);
  });

  it("split cuts exactly the six links between R1–R2 and R3–R5, and is idempotent", () => {
    const s = run(initialCapSimState(), { type: "toggleLink", a: 0, b: 1 }, { type: "split" });
    expect([...s.cluster.cut].sort()).toEqual([...SPLIT_CUTS].sort());
    expect(SPLIT_CUTS).toHaveLength(6);
    expect(run(s, { type: "split" }).cluster.cut).toEqual(s.cluster.cut);
  });

  it("reads report ok, stale or refused", () => {
    const cp = run(initialCapSimState(), { type: "write", at: 0 }, { type: "split" }, { type: "read", at: 0 });
    expect(cp.last).toEqual({ kind: "read", at: 0, outcome: "refused", reachableCount: 2 });
    const ap = run(
      initialCapSimState(),
      { type: "setMode", mode: "AP" },
      { type: "write", at: 0 },
      { type: "split" },
      { type: "write", at: 3 },
      { type: "read", at: 1 },
    );
    expect(ap.last).toEqual({ kind: "read", at: 1, outcome: "stale", value: { value: "v1", ts: 1, writtenAt: 0 } });
    expect(run(ap, { type: "read", at: 4 }).last).toMatchObject({ outcome: "ok", value: { value: "v2" } });
  });

  it("changing links or mode clears the last result, keeping data", () => {
    const s = run(initialCapSimState(), { type: "write", at: 0 });
    for (const action of [
      { type: "toggleLink", a: 0, b: 2 },
      { type: "split" },
      { type: "setMode", mode: "AP" },
    ] as CapSimAction[]) {
      const next = capReducer(s, action);
      expect(next.last).toBeNull();
      expect(next.cluster.data).toEqual(s.cluster.data);
    }
  });

  it("heal separates superseded values from writes lost to last-write-wins", () => {
    const s = run(initialCapSimState(), { type: "preset", preset: "ap-split" }, { type: "heal" });
    expect(s.cluster.cut).toEqual([]);
    expect(s.cluster.data.every((d) => d?.value === "v3")).toBe(true);
    expect(s.last).toEqual({
      kind: "heal",
      winner: { value: "v3", ts: 3, writtenAt: 3 },
      replaced: [],
      lost: [{ value: "v2", ts: 2, writtenAt: 0 }],
    });
    const cp = run(initialCapSimState(), { type: "write", at: 0 }, { type: "split" }, { type: "write", at: 2 }, { type: "heal" });
    expect(cp.last).toMatchObject({ kind: "heal", replaced: [{ value: "v1" }], lost: [] });
  });

  it("after re-linking a diverged split, a write is refused until heal, so nothing converges silently", () => {
    const relinked = run(initialCapSimState(), { type: "preset", preset: "ap-split" }, { type: "toggleLink", a: 1, b: 2 });
    for (const at of [0, 3]) {
      const s = capReducer(relinked, { type: "write", at });
      expect(s.last).toEqual({ kind: "write", at, value: "v4", outcome: "needs-heal" });
      expect(s.cluster).toBe(relinked.cluster);
      expect(s.nextValue).toBe(4);
    }
    // Heal still reports v2 lost, then writes work again.
    const healed = run(relinked, { type: "write", at: 0 }, { type: "heal" });
    expect(healed.last).toMatchObject({ kind: "heal", lost: [{ value: "v2" }] });
    expect(run(healed, { type: "write", at: 0 }).last).toMatchObject({ outcome: "ok", value: "v4" });
    // Restoring every link by hand behaves the same.
    const allBack = run(initialCapSimState(), { type: "preset", preset: "ap-split" }, ...SPLIT_CUTS.map((k) => {
      const [a, b] = k.split("-").map(Number);
      return { type: "toggleLink", a, b } as CapSimAction;
    }));
    expect(allBack.cluster.cut).toEqual([]);
    expect(capReducer(allBack, { type: "write", at: 2 }).last).toMatchObject({ outcome: "needs-heal" });
  });

  it("CP: after the partition is gone, the former minority writes normally and heal loses nothing", () => {
    let s = run(initialCapSimState(), { type: "write", at: 0 }, { type: "split" }, { type: "write", at: 2 });
    s = run(s, ...SPLIT_CUTS.map((k) => {
      const [a, b] = k.split("-").map(Number);
      return { type: "toggleLink", a, b } as CapSimAction;
    }));
    expect(s.cluster.cut).toEqual([]);
    expect(run(s, { type: "read", at: 0 }).last).toMatchObject({ outcome: "ok", value: { value: "v2" } });
    expect(hasConcurrentVersions(s)).toBe(false);
    const healed = run(s, { type: "heal" });
    expect(healed.last).toMatchObject({ kind: "heal", replaced: [{ value: "v1" }], lost: [] });
    const written = run(s, { type: "write", at: 0 });
    expect(written.last).toMatchObject({ outcome: "ok", value: "v3", appliedTo: [0, 1, 2, 3, 4] });
  });

  it("AP: a split where only one side wrote can be written to right after relinking", () => {
    const s = run(
      initialCapSimState(),
      { type: "setMode", mode: "AP" },
      { type: "write", at: 0 },
      { type: "split" },
      { type: "write", at: 3 },
      { type: "toggleLink", a: 1, b: 2 },
    );
    expect(hasConcurrentVersions(s)).toBe(false);
    expect(run(s, { type: "write", at: 0 }).last).toMatchObject({ outcome: "ok", value: "v3" });
  });

  it("hasConcurrentVersions is true once concurrent sides are relinked", () => {
    const split = run(initialCapSimState(), { type: "preset", preset: "ap-split" });
    expect(hasConcurrentVersions(split)).toBe(false);
    expect(hasConcurrentVersions(run(split, { type: "toggleLink", a: 1, b: 2 }))).toBe(true);
    expect(hasConcurrentVersions(run(split, { type: "heal" }))).toBe(false);
  });

  it("presets set up the scenarios the prose describes", () => {
    const cp = run(initialCapSimState(), { type: "preset", preset: "cp-split" });
    expect(cp.cluster.mode).toBe("CP");
    expect(cp.last).toMatchObject({ kind: "write", at: 0, outcome: "refused", reachableCount: 2 });
    const ap = run(initialCapSimState(), { type: "preset", preset: "ap-split" });
    expect(ap.cluster.mode).toBe("AP");
    expect(ap.last).toMatchObject({ kind: "read", at: 1, outcome: "stale" });
    expect(ap.cluster.data.map((d) => d?.value)).toEqual(["v2", "v2", "v3", "v3", "v3"]);
    const healed = run(initialCapSimState(), { type: "preset", preset: "ap-heal" });
    expect(healed.last).toMatchObject({ kind: "heal", lost: [{ value: "v2" }] });
  });

  it("reset empties the cluster but keeps the mode", () => {
    const s = run(initialCapSimState(), { type: "setMode", mode: "AP" }, { type: "write", at: 0 }, { type: "split" }, { type: "reset" });
    expect(s).toEqual({ ...initialCapSimState(), cluster: { ...initialCapSimState().cluster, mode: "AP" } });
  });
});

describe("describeEvent", () => {
  it("words each result the way the badges show it", () => {
    expect(describeEvent({ kind: "write", at: 0, value: "v1", outcome: "ok", appliedTo: [0, 1] })).toEqual({
      tone: "success",
      badge: "ok",
      text: "R1 wrote v1 to R1, R2",
    });
    expect(describeEvent({ kind: "write", at: 1, value: "v2", outcome: "refused", reachableCount: 2 })).toEqual({
      tone: "failure",
      badge: "refused: only 2 of 5 reachable (needs 3)",
      text: "R2 would not write v2",
    });
    expect(describeEvent({ kind: "read", at: 1, outcome: "stale", value: { value: "v1", ts: 1, writtenAt: 0 } })).toEqual({
      tone: "side",
      badge: "stale read",
      text: "R2 answered v1 (ts 1); a newer value exists on another replica",
    });
    expect(describeEvent({ kind: "write", at: 0, value: "v4", outcome: "needs-heal" })).toEqual({
      tone: "failure",
      badge: "refused: concurrent values, heal first",
      text: "R1 reaches values written on both sides of the split; press Heal before writing v4",
    });
    expect(describeEvent({ kind: "read", at: 4, outcome: "ok", value: null })).toMatchObject({ badge: "ok", text: "R5 answered: no value yet" });
    expect(describeEvent({ kind: "read", at: 0, outcome: "refused", reachableCount: 1 }).badge).toBe(
      "refused: only 1 of 5 reachable (needs 3)",
    );
    expect(
      describeEvent({ kind: "heal", winner: { value: "v3", ts: 3, writtenAt: 3 }, replaced: [], lost: [{ value: "v2", ts: 2, writtenAt: 0 }] }),
    ).toEqual({ tone: "side", badge: "1 write lost", text: "Last write wins kept v3 (ts 3) everywhere; v2 (written at R1) was silently overwritten" });
    expect(describeEvent({ kind: "heal", winner: null, replaced: [], lost: [] })).toEqual({
      tone: "success",
      badge: "nothing lost",
      text: "Replicas already agreed; links restored",
    });
  });
});
