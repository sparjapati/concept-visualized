import { describe, expect, it } from "vitest";
import {
  KEYS,
  SLOTS,
  addSlotsNode,
  assignSlots,
  cacheReducer,
  crc16,
  estimate,
  expectedRemap,
  hashSlot,
  imbalance,
  initialCache,
  keyShares,
  loadShares,
  lruGet,
  lruSet,
  makeTopology,
  primaryOf,
  remapFraction,
  removeSlotsNode,
  zipfWeights,
  type CacheState,
  type Config,
} from "@/lib/sim/distributed-cache";

const BASE: Config = {
  placement: "ring", vnodes: 100, skew: 1, capacity: 300, replicas: 1, hotShare: 0, hotFix: "none", splits: 4,
};

const run = (s: CacheState, seconds: number) => cacheReducer(s, { type: "tick", dtMs: seconds * 1000 });
const fresh = (patch: Partial<Config> = {}) => cacheReducer(initialCache(), { type: "config", patch: { ...BASE, ...patch } });

describe("CRC16 and hash slots (Redis Cluster spec)", () => {
  it("uses the XMODEM variant: check value 0x31C3 for '123456789'", () => {
    expect(crc16("123456789")).toBe(0x31c3);
  });
  it("maps a key to CRC16(key) mod 16384", () => {
    expect(SLOTS).toBe(16384);
    expect(hashSlot("123456789")).toBe(0x31c3 % 16384);
  });
  it("hashes only the hash tag between the first { and the next }", () => {
    expect(hashSlot("{user1000}.following")).toBe(hashSlot("{user1000}.followers"));
    expect(hashSlot("{user1000}.following")).toBe(hashSlot("user1000"));
    expect(hashSlot("foo{}{bar}")).toBe(crc16("foo{}{bar}") % SLOTS);
    expect(hashSlot("foo{{bar}}zap")).toBe(hashSlot("{bar"));
  });
});

describe("LRU", () => {
  it("evicts the least recently used key, and a get refreshes recency", () => {
    const m = new Map<string, true>();
    lruSet(m, "a", 2);
    lruSet(m, "b", 2);
    expect(lruGet(m, "a")).toBe(true); // a is now most recent
    expect(lruSet(m, "c", 2)).toBe("b");
    expect([...m.keys()]).toEqual(["a", "c"]);
    expect(lruGet(m, "b")).toBe(false);
  });
});

describe("Zipf popularity", () => {
  it("is uniform at skew 0 and concentrated at higher skew", () => {
    const flat = zipfWeights(100, 0);
    expect(flat[0]).toBeCloseTo(0.01);
    const skewed = zipfWeights(100, 1.2);
    expect(skewed.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(skewed[0]).toBeGreaterThan(skewed[1]);
    expect(skewed.slice(0, 10).reduce((a, b) => a + b, 0)).toBeGreaterThan(0.5);
  });
});

describe("placement and remapping", () => {
  const four = ["n1", "n2", "n3", "n4"];
  const five = [...four, "n5"];

  it("modulo hashing moves about N/(N+1) of keys when a node is added", () => {
    const r = remapFraction(makeTopology("modulo", four, 100), makeTopology("modulo", five, 100));
    expect(expectedRemap("modulo", "add", 4)).toBeCloseTo(0.8);
    expect(r).toBeGreaterThan(0.72);
    expect(r).toBeLessThan(0.88);
  });

  it("consistent hashing with vnodes moves about 1/(N+1) of keys, all onto the new node", () => {
    const before = makeTopology("ring", four, 100);
    const after = makeTopology("ring", five, 100);
    const r = remapFraction(before, after);
    expect(expectedRemap("ring", "add", 4)).toBeCloseTo(0.2);
    expect(r).toBeGreaterThan(0.14);
    expect(r).toBeLessThan(0.26);
    const share = keyShares(after);
    expect(share.n5).toBeCloseTo(r, 5);
  });

  it("hash slots: adding a node moves only the slots handed to it", () => {
    const owner = assignSlots(four);
    expect(owner.length).toBe(SLOTS);
    const grown = addSlotsNode(owner, "n5");
    const moved = grown.filter((o, i) => o !== owner[i]);
    expect(moved.every((o) => o === "n5")).toBe(true);
    expect(moved.length).toBe(Math.floor(SLOTS / 5));
    const r = remapFraction(makeTopology("slots", four, 100, owner), makeTopology("slots", five, 100, grown));
    expect(r).toBeGreaterThan(0.15);
    expect(r).toBeLessThan(0.25);
  });

  it("hash slots: a removed node's slots are spread evenly over the survivors", () => {
    const owner = assignSlots(four);
    const spread = removeSlotsNode(owner, four, "n2");
    expect(spread.includes("n2")).toBe(false);
    const c = ["n1", "n3", "n4"].map((n) => spread.filter((x) => x === n).length);
    expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1);
    expect(spread.filter((o, i) => o !== owner[i]).length).toBe(owner.filter((o) => o === "n2").length);
  });

  it("more vnodes make the key share more even", () => {
    const one = imbalance(Object.values(keyShares(makeTopology("ring", ["n1", "n2", "n3", "n4"], 1))));
    const many = imbalance(Object.values(keyShares(makeTopology("ring", ["n1", "n2", "n3", "n4"], 200))));
    expect(many).toBeLessThan(one);
    expect(many).toBeLessThan(1.2);
  });

  it("every placement routes each key to a member", () => {
    for (const p of ["modulo", "ring", "slots"] as const) {
      const t = makeTopology(p, ["n1", "n2", "n3"], 50);
      for (let k = 0; k < 50; k++) expect(["n1", "n2", "n3"]).toContain(primaryOf(t, k));
    }
  });
});

describe("hot key load", () => {
  const t = makeTopology("ring", ["n1", "n2", "n3", "n4"], 100);
  it("one key with 40% of traffic puts at least 40% of load on one node", () => {
    const loads = loadShares(t, { ...BASE, hotShare: 0.4 });
    expect(Math.max(...Object.values(loads.perNode))).toBeGreaterThanOrEqual(0.4);
    expect(imbalance(Object.values(loads.perNode))).toBeGreaterThan(1.5);
  });
  it("a near-cache absorbs the hot key before it reaches any node", () => {
    const loads = loadShares(t, { ...BASE, hotShare: 0.4, hotFix: "near" });
    expect(loads.absorbed).toBeGreaterThanOrEqual(0.4);
    expect(Object.values(loads.perNode).reduce((a, b) => a + b, 0)).toBeCloseTo(1 - loads.absorbed);
  });
  it("splitting the hot key into suffixed copies spreads it", () => {
    const hot = loadShares(t, { ...BASE, hotShare: 0.4 });
    const split = loadShares(t, { ...BASE, hotShare: 0.4, hotFix: "split", splits: 8 });
    expect(Math.max(...Object.values(split.perNode))).toBeLessThan(Math.max(...Object.values(hot.perNode)));
  });
});

describe("the running cluster", () => {
  it("warms up to a high hit ratio with skewed traffic", () => {
    const s = run(fresh(), 5);
    expect(s.last!.hitRatio).toBeGreaterThan(0.7);
  });

  it("is deterministic", () => {
    const a = run(fresh(), 3);
    const b = run(fresh(), 3);
    expect(a.history).toEqual(b.history);
  });

  it("killing a node under modulo hashing drops the hit ratio far more than under consistent hashing", () => {
    const dip = (placement: Config["placement"]) => {
      let s = fresh({ placement });
      const before = run(s, 2).last!.hitRatio;
      s = cacheReducer(run(s, 2), { type: "kill", id: "n2" });
      s = run(s, 3); // past the detection delay
      expect(s.change?.remapped).toBeGreaterThan(0);
      const after = run(s, 0.5).last!.hitRatio;
      return { before, after, remapped: s.change!.remapped };
    };
    const mod = dip("modulo");
    const ring = dip("ring");
    expect(mod.remapped).toBeGreaterThan(0.6);
    expect(ring.remapped).toBeLessThan(0.4);
    expect(mod.before - mod.after).toBeGreaterThan(ring.before - ring.after);
  });

  it("a replica serves a dead primary's keys, then is promoted without remapping", () => {
    const after = (replicas: 1 | 2) => {
      let s = run(fresh({ replicas }), 4);
      s = cacheReducer(s, { type: "kill", id: "n1" });
      const inside = run(s, 1).last!; // inside the detection window
      const promoted = run(s, 3);
      return { inside, promoted, afterHit: run(promoted, 1).last!.hitRatio, before: run(fresh({ replicas }), 4).last!.hitRatio };
    };
    const none = after(1);
    const two = after(2);
    expect(none.inside.timeouts).toBeGreaterThan(0);
    expect(two.inside.timeouts).toBeGreaterThan(0);
    expect(two.inside.hitRatio).toBeGreaterThan(none.inside.hitRatio);
    expect(two.promoted.change).toMatchObject({ remapped: 0 });
    expect(two.promoted.nodes[0]).toMatchObject({ alive: true, promoted: true, hasReplica: false });
    expect(none.promoted.members).not.toContain("n1");
    expect(two.before - two.afterHit).toBeLessThan(0.05);
  });

  it("recovers the hit ratio as the cache refills", () => {
    let s = run(fresh({ placement: "modulo" }), 2);
    s = cacheReducer(s, { type: "kill", id: "n3" });
    s = run(s, 2.5);
    const low = run(s, 0.5).last!.hitRatio;
    const later = run(s, 20).last!.hitRatio;
    expect(later).toBeGreaterThan(low);
  });

  it("adding a node joins it empty and reports the moved keys", () => {
    const s = cacheReducer(run(fresh(), 1), { type: "add" });
    expect(s.nodes.length).toBe(5);
    expect(s.caches.n5.size).toBe(0);
    expect(s.change?.remapped).toBeGreaterThan(0.1);
    expect(s.change?.remapped).toBeLessThan(0.3);
  });

  it("db qps rises when the hit ratio falls", () => {
    const s = run(fresh({ capacity: 50 }), 3);
    const t = run(fresh({ capacity: 400 }), 3);
    expect(s.last!.dbQps).toBeGreaterThan(t.last!.dbQps);
  });

  it("a dead node's keys come back only as fast as traffic refills them", () => {
    let s = run(fresh({ placement: "ring" }), 2);
    s = cacheReducer(s, { type: "kill", id: "n2" });
    s = run(s, 3);
    const total = Object.values(s.caches).reduce((a, c) => a + c.size, 0);
    expect(total).toBeLessThanOrEqual(3 * 300);
    expect(KEYS).toBeGreaterThan(3 * 300);
  });
});

describe("estimate", () => {
  it("computes memory, nodes and per-node load", () => {
    const e = estimate({
      keys: 500e6, keyBytes: 50, valueBytes: 1000, overheadBytes: 70, nodeRamGB: 64, usableShare: 0.75,
      replicas: 2, peakReadQps: 1e6, peakWriteQps: 100e3,
    });
    expect(e.bytesPerKey).toBe(1120);
    expect(e.datasetGB).toBeCloseTo(560);
    expect(e.shards).toBe(Math.ceil(560 / 48));
    expect(e.totalNodes).toBe(e.shards * 2);
    expect(e.qpsPerShard).toBeCloseTo(1.1e6 / e.shards);
    expect(e.networkGbps).toBeCloseTo((1.1e6 * 1050 * 8) / 1e9);
  });
});
