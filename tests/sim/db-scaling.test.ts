import { describe, expect, it } from "vitest";
import {
  NODES,
  QUERY_MIX,
  REPLICATION_MODES,
  REPLICATION_SCENARIOS,
  quorum,
  rebalance,
  replicationFrames,
  saltedLoad,
  shardKeyReport,
  type ReplicationMode,
  type ReplicationScenario,
} from "@/lib/sim/db-scaling";

const end = (m: ReplicationMode, s: ReplicationScenario) => replicationFrames(m, s).at(-1)!;

describe("replication runs", () => {
  for (const m of REPLICATION_MODES) {
    for (const s of REPLICATION_SCENARIOS) {
      it(`${m} / ${s}: setup first, outcome last`, () => {
        const frames = replicationFrames(m, s);
        expect(frames.length).toBeGreaterThanOrEqual(2);
        expect(frames[0].outcome).toBeNull();
        expect(frames.at(-1)!.outcome).not.toBeNull();
        for (const f of frames.slice(0, -1)) expect(f.outcome).toBeNull();
      });
    }
  }

  it("lag causes read-your-writes violations except under sync; leader reads fix them", () => {
    expect(end("sync", "read-your-writes").outcome!.tone).toBe("success");
    expect(end("semi-sync", "read-your-writes").outcome!.tone).toBe("failure");
    expect(end("async", "read-your-writes").outcome!.tone).toBe("failure");
    for (const m of REPLICATION_MODES) expect(end(m, "read-your-writes-fixed").outcome!.tone).toBe("success");
  });

  it("reads hopping between followers go backwards; sticky routing never does", () => {
    expect(end("async", "monotonic").read!.tone).toBe("backwards");
    expect(end("semi-sync", "monotonic").read!.tone).toBe("backwards");
    expect(end("sync", "monotonic").outcome!.tone).toBe("success");
    for (const m of REPLICATION_MODES) expect(end(m, "monotonic-fixed").read!.tone).not.toBe("backwards");
  });

  it("an async failover loses acknowledged writes; semi-sync and sync don't", () => {
    expect(end("async", "leader-crash").outcome!.tone).toBe("failure");
    expect(end("semi-sync", "leader-crash").outcome!.tone).toBe("success");
    expect(end("sync", "leader-crash").outcome!.tone).toBe("success");
  });

  it("semi-sync with f1 down says it waits for f2, which is the follower that has the write", () => {
    const f = end("semi-sync", "follower-down");
    expect(f.caption).toContain("waits for f2");
    expect(f.caption).not.toContain("(f1)");
    expect(f.nodes.find((n) => n.name === "f2")!.log).toContain("w2");
  });

  it("one dead follower blocks fully synchronous writes only", () => {
    expect(end("sync", "follower-down").outcome!.tone).toBe("failure");
    expect(end("semi-sync", "follower-down").outcome!.tone).toBe("success");
    expect(end("async", "follower-down").outcome!.tone).toBe("success");
  });
});

describe("quorums", () => {
  it("W + R > N guarantees overlap; less doesn't", () => {
    const q = quorum(3, 2, 2);
    expect(q.guaranteed).toBe(true);
    expect(q.overlap.length).toBeGreaterThan(0);
    expect(q.writesSurvive).toBe(1);
    const weak = quorum(3, 1, 1);
    expect(weak.guaranteed).toBe(false);
    expect(weak.overlap).toEqual([]);
  });

  it("the worst-case overlap is exactly W + R − N whenever the quorum holds", () => {
    for (let n = 1; n <= 5; n++)
      for (let w = 1; w <= n; w++)
        for (let r = 1; r <= n; r++) expect(quorum(n, w, r).overlap.length).toBe(Math.max(0, w + r - n));
  });
});

describe("choosing a shard key", () => {
  it("customer_id with the partition in the order ID: 93% single-shard, writes even", () => {
    const r = shardKeyReport("customer-id", true);
    expect(r.singleShard).toBe(93);
    expect(Math.max(...r.writeShares)).toBeLessThan(0.2);
    expect(shardKeyReport("customer-id", false).singleShard).toBe(71);
  });

  it("order_id kills the 71% query", () => {
    expect(shardKeyReport("order-id", false).singleShard).toBe(22);
  });

  it("range-sharding on created_at sends every new write to the newest shard", () => {
    const r = shardKeyReport("created-at", false);
    expect(r.writeShares[NODES - 1]).toBe(1);
    expect(r.singleShard).toBe(2);
  });

  it("region is a permanent hot spot", () => {
    const r = shardKeyReport("region", false);
    expect(Math.max(...r.writeShares)).toBeGreaterThan(0.5);
    expect(r.writeShares.filter((s) => s === 0).length).toBeGreaterThan(0);
  });

  it("the query mix adds up to 100%", () => {
    expect(QUERY_MIX.reduce((n, q) => n + q.share, 0)).toBe(100);
  });
});

describe("rebalancing 4 → 5 nodes", () => {
  it("mod N moves about 80% of keys; fixed partitions and a ring about 20%", () => {
    const r = Object.fromEntries(rebalance().map((x) => [x.method, x.moved]));
    expect(r["mod-n"]).toBeGreaterThan(0.75);
    expect(r["mod-n"]).toBeLessThan(0.85);
    expect(r["fixed-partitions"]).toBeGreaterThan(0.15);
    expect(r["fixed-partitions"]).toBeLessThan(0.25);
    expect(r["consistent-hashing"]).toBeGreaterThan(0.12);
    expect(r["consistent-hashing"]).toBeLessThan(0.28);
  });
});

describe("key salting", () => {
  it("one key is one node; salting spreads it, but N buckets aren't N nodes", () => {
    expect(saltedLoad(1).nodesUsed).toBe(1);
    expect(saltedLoad(16).nodesUsed).toBeGreaterThanOrEqual(6);
    for (const n of [2, 4, 8, 16, 32]) {
      const { shares, nodesUsed } = saltedLoad(n);
      expect(nodesUsed).toBeLessThanOrEqual(Math.min(n, 8));
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    }
  });
});
