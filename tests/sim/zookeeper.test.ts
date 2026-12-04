import { describe, expect, it } from "vitest";
import { ENSEMBLE_SIZES, RUNS, split, zkFrames } from "@/lib/sim/zookeeper";

const end = (run: (typeof RUNS)[number]) => zkFrames(run).at(-1)!;

describe("zkFrames", () => {
  it("hands leadership to B after A crashes, waking only B", () => {
    const frames = zkFrames("crash");
    expect(frames.flatMap((f) => f.woken)).toEqual(["B"]);
    expect(end("crash").leaderZnode).toBe("B");
    expect(end("crash").election.map((z) => z.owner)).toEqual(["B", "C", "A"]);
  });

  it("deletes the ephemeral znode only once the session expires, not when the process dies", () => {
    const [, crashed, expired] = zkFrames("crash");
    expect(crashed.election.map((z) => z.owner)).toContain("A");
    expect(expired.election.map((z) => z.owner)).not.toContain("A");
  });

  it("lets two leaders write without fencing, and rejects the stale one with it", () => {
    const plain = end("gc-pause").storage!;
    expect(plain.writes.filter((w) => w.what === "batch 42" && w.accepted)).toHaveLength(2);
    const fenced = end("fenced").storage!;
    expect(fenced.writes.find((w) => w.by === "A" && w.what === "batch 42")!.accepted).toBe(false);
    expect(fenced.highest).toBe(2);
  });

  it("leaves a paused leader believing it still leads until it wakes", () => {
    const paused = zkFrames("gc-pause").find((f) => f.nodes[0].session === "expired")!;
    expect(paused.nodes[0]).toMatchObject({ process: "paused", thinksLeader: true });
  });

  it("ends every run with an outcome, and only the last frame has one", () => {
    for (const r of RUNS) {
      const frames = zkFrames(r);
      expect(frames.filter((f) => f.outcome)).toEqual([frames.at(-1)]);
    }
  });
});

describe("split", () => {
  it("lets at most one side keep quorum", () => {
    for (const n of ENSEMBLE_SIZES) for (let left = 0; left <= n; left++) expect(split(n, left).writable.filter(Boolean).length).toBeLessThanOrEqual(1);
  });

  it("keeps the 3-node majority writable in a 3/2 split of five", () => {
    expect(split(5, 3)).toMatchObject({ quorum: 3, writable: [true, false], tolerates: 2 });
  });

  it("leaves an even 2/2 split of four with no quorum at all, tolerating no more failures than three", () => {
    expect(split(4, 2).writable).toEqual([false, false]);
    expect(split(4, 4).tolerates).toBe(split(3, 3).tolerates);
  });
});
