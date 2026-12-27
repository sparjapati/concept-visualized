import { describe, expect, it } from "vitest";
import {
  DEAD_AFTER_S,
  EC_POLICY,
  NODES,
  STALE_AFTER_S,
  initialConfig,
  layout,
  rackOf,
  readPlan,
  run,
  storage,
  type Config,
  TIME_SCALE,
  dfsReducer,
  initialState,
  settledAt,
} from "@/lib/sim/dfs";

const rep: Config = { ...initialConfig, mode: "replication", fileMB: 1024, blockMB: 128, writer: "datanode" };
const ec: Config = { ...rep, mode: "ec" };

describe("timeouts", () => {
  it("declares a DataNode dead after 2 × recheck + 10 × heartbeat = 630 s", () => {
    expect(DEAD_AFTER_S).toBe(2 * 300 + 10 * 3);
    expect(STALE_AFTER_S).toBe(30);
  });
});

describe("replicated layout", () => {
  it("splits a file into blocks, the last one only as big as what is left", () => {
    expect(layout(rep)).toHaveLength(8);
    const blocks = layout({ ...rep, fileMB: 500 });
    expect(blocks.map((b) => b.sizeMB)).toEqual([128, 128, 128, 116]);
  });

  it("places replica 1 on the writer, 2 on another rack, 3 on replica 2's rack", () => {
    for (const block of layout(rep)) {
      const [a, b, c] = block.units.map((u) => u.node);
      expect(a).toBe("r1n1");
      expect(rackOf(b)).not.toBe(rackOf(a));
      expect(rackOf(c)).toBe(rackOf(b));
      expect(c).not.toBe(b);
    }
  });

  it("puts replica 1 on any node when the writer is outside the cluster, still across two racks", () => {
    const blocks = layout({ ...rep, writer: "outside" });
    expect(new Set(blocks.map((b) => b.units[0].node)).size).toBeGreaterThan(1);
    for (const block of blocks) expect(new Set(block.units.map((u) => rackOf(u.node))).size).toBe(2);
  });

  it("stores three full copies", () => {
    expect(storage(rep)).toMatchObject({ rawMB: 3072, overhead: 3, nodeFailures: 2, rackFailures: 1, namespaceObjects: 9 });
  });
});

describe("erasure-coded layout (RS-6-3-1024k)", () => {
  it("stripes each block group over 9 different nodes, 3 per rack", () => {
    expect(EC_POLICY).toMatchObject({ data: 6, parity: 3, cellMB: 1 });
    for (const group of layout(ec)) {
      const nodes = group.units.map((u) => u.node);
      expect(new Set(nodes).size).toBe(9);
      for (const r of [0, 1, 2]) expect(nodes.filter((n) => rackOf(n) === r)).toHaveLength(3);
      expect(group.units.filter((u) => u.role === "parity")).toHaveLength(3);
    }
  });

  it("computes the parity size from the striped cells", () => {
    const groups = layout(ec);
    expect(groups.map((g) => g.sizeMB)).toEqual([768, 256]);
    // 256 one-MB cells round-robin over 6 data blocks: four get 43, two get 42; parity matches the largest.
    expect(groups[1].units.map((u) => u.sizeMB)).toEqual([43, 43, 43, 43, 42, 42, 43, 43, 43]);
    const s = storage(ec);
    expect(s.rawMB).toBe(768 + 384 + 256 + 129);
    expect(s.overhead).toBeCloseTo(1.5, 1);
    expect(s).toMatchObject({ nodeFailures: 3, rackFailures: 1, namespaceObjects: 3 });
  });

  it("costs more than replication for a tiny file", () => {
    expect(storage({ ...ec, fileMB: 1 }).rawMB).toBe(4);
    expect(storage({ ...rep, fileMB: 1 }).rawMB).toBe(3);
  });
});

describe("failure detection and re-replication", () => {
  it("does nothing until the dead-node timeout, then copies every lost replica elsewhere", () => {
    const kills = { r1n1: 0 };
    const before = run(rep, kills, DEAD_AFTER_S - 1);
    expect(before.nodes.r1n1).toBe("stale");
    expect(before.underReplicated).toBe(0);
    expect(before.atRisk).toBe(8);

    const at = run(rep, kills, DEAD_AFTER_S);
    expect(at.nodes.r1n1).toBe("dead");
    expect(at.underReplicated).toBe(8);

    const after = run(rep, kills, DEAD_AFTER_S + 10);
    expect(after.underReplicated).toBe(0);
    expect(after.lost).toBe(0);
    expect(after.repairMB).toBe(8 * 128);
    for (const block of after.blocks) {
      const ok = block.units.filter((u) => u.status === "ok");
      expect(ok).toHaveLength(3);
      expect(ok.some((u) => u.node === "r1n1")).toBe(false);
      expect(new Set(ok.map((u) => rackOf(u.node))).size).toBe(2);
    }
  });

  it("survives a whole rack failing", () => {
    const kills = Object.fromEntries(NODES.filter((n) => rackOf(n) === 1).map((n) => [n, 0]));
    const s = run(rep, kills, DEAD_AFTER_S + 30);
    expect(s.lost).toBe(0);
    expect(s.underReplicated).toBe(0);
  });

  it("loses a block when every replica dies before repair", () => {
    const block = layout(rep)[0];
    const kills = Object.fromEntries(block.units.map((u) => [u.node, 5]));
    expect(run(rep, kills, 6).lost).toBeGreaterThanOrEqual(1);
  });

  it("erasure coding survives three lost cells of a group but not four", () => {
    const group = layout(ec)[0];
    const three = Object.fromEntries(group.units.slice(0, 3).map((u) => [u.node, 0]));
    expect(run(ec, three, 1).lost).toBe(0);
    const four = Object.fromEntries(group.units.slice(0, 4).map((u) => [u.node, 0]));
    expect(run(ec, four, 1).lost).toBeGreaterThanOrEqual(1);
  });

  it("reads six cells to rebuild one erasure-coded block", () => {
    const group = layout(ec)[0];
    const node = group.units[0].node;
    const s = run(ec, { [node]: 0 }, DEAD_AFTER_S + 10);
    const rebuilt = layout(ec).filter((g) => g.units.some((u) => u.node === node));
    const expected = rebuilt.reduce((sum, g) => sum + 6 * g.units.find((u) => u.node === node)!.sizeMB, 0);
    expect(s.repairMB).toBe(expected);
    expect(s.underReplicated).toBe(0);
  });
});

describe("read path", () => {
  it("reads every block from the writer's own node when it holds a replica", () => {
    const s = run(rep, {}, 0);
    for (const block of s.blocks) expect(readPlan(rep, block).servedBy).toEqual(["r1n1"]);
  });

  it("falls back to the next replica when the nearest node has failed", () => {
    const s = run(rep, { r1n1: 0 }, 10);
    const plan = readPlan(rep, s.blocks[0]);
    expect(plan.failedTries).toEqual(["r1n1"]);
    expect(plan.servedBy).toHaveLength(1);
    expect(plan.servedBy[0]).not.toBe("r1n1");
  });

  it("decodes from parity when a data cell is missing", () => {
    const group = layout(ec)[0];
    const s = run(ec, { [group.units[0].node]: 0 }, 10);
    const plan = readPlan(ec, s.blocks[0]);
    expect(plan.degraded).toBe(true);
    expect(plan.servedBy).toHaveLength(6);
    expect(plan.servedBy).not.toContain(group.units[0].node);
    expect(readPlan(ec, run(ec, {}, 0).blocks[0]).degraded).toBe(false);
  });
});

describe("sim state", () => {
  it("starts the clock on a crash and stops it once repairs are settled", () => {
    let s = dfsReducer(initialState, { type: "kill", nodes: ["r2n1"] });
    expect(s.running).toBe(true);
    expect(s.kills).toEqual({ r2n1: 0 });
    s = dfsReducer(s, { type: "tick", dtMs: 1000 });
    expect(s.now).toBe(TIME_SCALE);
    s = dfsReducer(s, { type: "skip", seconds: 10_000 });
    expect(s.now).toBe(settledAt(s.kills));
    s = dfsReducer(s, { type: "tick", dtMs: 16 });
    expect(s.running).toBe(false);
  });

  it("starts over when the file or policy changes", () => {
    const killed = dfsReducer(initialState, { type: "kill", nodes: ["r1n1"] });
    const s = dfsReducer(killed, { type: "config", patch: { mode: "ec" } });
    expect(s).toMatchObject({ kills: {}, now: 0, running: false, config: { mode: "ec" } });
  });

  it("can crash every holder of a block, or one node past what parity covers", () => {
    const rep = dfsReducer(initialState, { type: "killBlock" });
    expect(Object.keys(rep.kills)).toHaveLength(3);
    expect(run(rep.config, rep.kills, 1).lost).toBeGreaterThanOrEqual(1);
    const ec = dfsReducer(initialState, { type: "preset", config: { mode: "ec" }, killBlock: true });
    expect(Object.keys(ec.kills)).toHaveLength(4);
    expect(run(ec.config, ec.kills, 1).lost).toBeGreaterThanOrEqual(1);
  });
});
