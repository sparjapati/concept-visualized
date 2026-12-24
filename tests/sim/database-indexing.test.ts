import { describe, expect, it } from "vitest";
import type { IndexDemo } from "@/components/sims/database-indexing/state";
import {
  INITIAL_KEYS,
  KEY_MAX,
  KEY_MIN,
  RANDOM_PAGE_COST,
  SEQ_PAGE_COST,
  binarySearchReads,
  bloomFor,
  bloomMightContain,
  buildTree,
  compact,
  depthFor,
  height,
  insertCost,
  leaves,
  levels,
  lsmFrames,
  pathTo,
  query,
  randomKeys,
  writeAmplification,
  type BNode,
} from "@/lib/sim/database-indexing";

const ascending = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Checks every B+tree invariant: sorted keys, sizes, separators bounding subtrees, equal leaf depth. */
function checkInvariants(root: BNode, order: number) {
  const maxKeys = order - 1;
  const leafDepths = new Set<number>();
  const walk = (n: BNode, lo: number, hi: number, depth: number, isRoot: boolean) => {
    expect([...n.keys].sort((a, b) => a - b)).toEqual(n.keys);
    expect(n.keys.length).toBeLessThanOrEqual(maxKeys);
    for (const k of n.keys) {
      expect(k).toBeGreaterThanOrEqual(lo);
      expect(k).toBeLessThan(hi);
    }
    if (n.leaf) {
      leafDepths.add(depth);
      if (!isRoot) expect(n.keys.length).toBeGreaterThanOrEqual(Math.ceil(maxKeys / 2));
      return;
    }
    expect(n.children.length).toBe(n.keys.length + 1);
    if (!isRoot) expect(n.children.length).toBeGreaterThanOrEqual(Math.ceil(order / 2));
    n.children.forEach((c, i) => walk(c, i === 0 ? lo : n.keys[i - 1], i === n.keys.length ? hi : n.keys[i], depth + 1, false));
  };
  walk(root, -Infinity, Infinity, 0, true);
  expect(leafDepths.size).toBe(1);
}

describe("the B+tree", () => {
  it("keeps every key, in order, across the leaves", () => {
    for (const order of [3, 4, 6, 10]) {
      const root = buildTree(INITIAL_KEYS, order);
      expect(leaves(root).flatMap((l) => l.keys)).toEqual([...INITIAL_KEYS].sort((a, b) => a - b));
      checkInvariants(root, order);
    }
  });

  it("holds its invariants for ascending, descending and random inserts", () => {
    for (const order of [3, 4, 6, 10]) {
      checkInvariants(buildTree(ascending(32), order), order);
      checkInvariants(buildTree(ascending(32).reverse(), order), order);
      checkInvariants(buildTree(randomKeys([], 32, 42), order), order);
    }
  });

  it("splits a full leaf into two and copies the separator up", () => {
    const root = buildTree([10, 20, 30, 40], 4); // a leaf holds 3 keys
    expect(root.leaf).toBe(false);
    expect(root.keys).toEqual([30]);
    expect(root.children.map((c) => c.keys)).toEqual([
      [10, 20],
      [30, 40],
    ]);
  });

  it("moves the middle separator up when an internal node splits", () => {
    const root = buildTree(ascending(7), 3); // order 3: 2 keys per node
    expect(root.keys).toEqual([5]);
    expect(root.children.map((c) => c.keys)).toEqual([[3], [7]]);
    expect(height(root)).toBe(3);
  });

  it("ignores duplicate keys", () => {
    expect(leaves(buildTree([5, 5, 5], 4)).flatMap((l) => l.keys)).toEqual([5]);
  });

  it("gets shallower as the order (fan-out) grows", () => {
    const keys = randomKeys([], 32, 3);
    const heights = [3, 4, 6, 10].map((o) => height(buildTree(keys, o)));
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(heights[0]).toBeGreaterThan(heights[3]);
  });

  it("assigns breadth-first ids", () => {
    const root = buildTree(INITIAL_KEYS, 4);
    expect(root.id).toBe("L0-0");
    levels(root).forEach((level, d) => level.forEach((n, i) => expect(n.id).toBe(`L${d}-${i}`)));
  });

  it("follows separators down to the leaf that holds a key", () => {
    const root = buildTree(INITIAL_KEYS, 4);
    for (const k of INITIAL_KEYS) {
      const path = pathTo(root, k);
      expect(path).toHaveLength(height(root));
      expect(path.at(-1)!.keys).toContain(k);
    }
  });
});

describe("depth at real fan-outs", () => {
  it("is the smallest d with fanout^d >= n", () => {
    expect(depthFor(1, 500)).toBe(1);
    expect(depthFor(500, 500)).toBe(1);
    expect(depthFor(501, 500)).toBe(2);
    expect(depthFor(1_000_000, 500)).toBe(3);
    expect(depthFor(1_000_000_000, 500)).toBe(4);
    expect(depthFor(1_000_000_000, 2)).toBe(30);
  });

  it("binary search reads about log2(pages)", () => {
    expect(binarySearchReads(1)).toBe(1);
    expect(binarySearchReads(7)).toBe(3);
    expect(binarySearchReads(10_000_000)).toBe(24);
  });
});

describe("queries and the planner", () => {
  const keys = ascending(30).map((k) => k * 3); // 3, 6, … 90, inserted in order
  const root = buildTree(keys, 4);

  it("a point lookup reads one page per level plus the row's table page", () => {
    const r = query(keys, root, 42, 42);
    expect(r.kind).toBe("point");
    expect(r.matches).toEqual([42]);
    expect(r.indexPath).toHaveLength(height(root));
    expect(r.indexPages).toBe(height(root) + 1);
    expect(r.scanPages).toBe(30);
    expect(r.plan).toBe("Index Scan");
  });

  it("a miss reads the index path and no table page", () => {
    const r = query(keys, root, 43, 43);
    expect(r.matches).toEqual([]);
    expect(r.heapPages).toBe(0);
    expect(r.indexPages).toBe(height(root));
  });

  it("a range walks the leaf chain and finds every key in it", () => {
    const r = query(keys, root, 10, 40);
    expect(r.matches).toEqual([12, 15, 18, 21, 24, 27, 30, 33, 36, 39]);
    const leavesRead = r.indexPath.length - height(root) + 1;
    expect(leavesRead).toBeGreaterThan(1);
    // Every leaf read holds at least one key in range, except possibly the first and last.
    expect(new Set(r.indexPath).size).toBe(r.indexPath.length);
  });

  it("a range below or above every key reads one leaf", () => {
    expect(query(keys, root, 0, 1).indexPath).toHaveLength(height(root));
    expect(query(keys, root, 95, 99).indexPath).toHaveLength(height(root));
  });

  it("weights pages like PostgreSQL's defaults and switches to a seq scan for wide ranges", () => {
    expect(SEQ_PAGE_COST).toBe(1);
    expect(RANDOM_PAGE_COST).toBe(4);
    const wide = query(keys, root, 1, 99);
    expect(wide.matches).toHaveLength(30);
    expect(wide.indexCost).toBe(wide.indexPages * 4);
    expect(wide.scanCost).toBe(30);
    expect(wide.plan).toBe("Seq Scan");
  });

  it("the starting table's presets come out as the page describes", () => {
    const k = [...INITIAL_KEYS];
    const r = buildTree(k, 4);
    expect(query(k, r, k[0], k[0]).plan).toBe("Index Scan");
    expect(query(k, r, KEY_MIN, KEY_MAX).plan).toBe("Seq Scan");
  });
});

describe("insert cost", () => {
  it("writes one table page plus the leaf in every index when nothing splits", () => {
    const r = insertCost([10, 20, 30, 40, 25], 4, 3); // 25 joins [10, 20]: no split
    expect(r.splits).toBe(0);
    expect(r.pagesPerIndex).toBe(1);
    expect(r.totalPages).toBe(1 + 3);
  });

  it("pays two more pages per split, in every index", () => {
    const r = insertCost([10, 20, 30, 40], 4, 5); // the fourth key splits the root leaf
    expect(r.splits).toBe(1);
    expect(r.rootSplit).toBe(true);
    expect(r.pagesPerIndex).toBe(3);
    expect(r.totalPages).toBe(1 + 5 * 3);
    expect(r.indexPath).toHaveLength(2);
  });
});

describe("random keys", () => {
  it("are distinct, in range, avoid existing keys, and repeat for a seed", () => {
    const a = randomKeys([1, 2, 3], 20, 9);
    expect(new Set(a).size).toBe(20);
    expect(a.every((k) => k >= KEY_MIN && k <= KEY_MAX && k > 3)).toBe(true);
    expect(randomKeys([1, 2, 3], 20, 9)).toEqual(a);
    expect(INITIAL_KEYS).toHaveLength(30);
  });
});

describe("the LSM walk-through", () => {
  const frames = lsmFrames();
  const byTitle = (t: string) => frames.find((f) => f.title === t)!;

  it("a Bloom filter never says no for a key it holds", () => {
    const keys = [3, 7, 18, 25, 30, 40];
    const bits = bloomFor(keys);
    for (const k of keys) expect(bloomMightContain(bits, k)).toBe(true);
  });

  it("flushes the memtable to an immutable SSTable and clears the WAL", () => {
    const f = byTitle("Flush → SSTable 1");
    expect(f.memtable).toEqual([]);
    expect(f.wal).toEqual([]);
    expect(f.sstables[0].entries.map((e) => e.key)).toEqual([7, 12, 30]);
  });

  it("reads newest first: a newer value shadows an older one", () => {
    const f = byTitle("get(7)");
    expect(f.read!.result).toBe("found b2");
    expect(f.read!.sstablesRead).toBe(1);
  });

  it("a tombstone answers deleted without looking further", () => {
    expect(byTitle("get(12)").read!.result).toBe("deleted (tombstone)");
  });

  it("skips an SSTable whose Bloom filter says no", () => {
    const r = byTitle("get(30)").read!;
    expect(r.steps.find((s) => s.where === "SSTable 2")).toMatchObject({ bloom: "no", read: false });
    expect(r.result).toBe("found c");
  });

  it("shows a Bloom false positive: a wasted read", () => {
    const r = byTitle("get(2)").read!;
    expect(r.steps.find((s) => s.where === "SSTable 2")).toMatchObject({ bloom: "maybe", read: true, found: undefined });
    expect(r.result).toBe("not found");
  });

  it("compaction keeps the newest value per key and drops the tombstone", () => {
    const f = byTitle("Compaction → SSTable 4");
    expect(f.sstables).toHaveLength(1);
    expect(f.sstables[0].entries.map((e) => `${e.key}=${e.value}`)).toEqual(["3=f", "7=b2", "18=d", "25=e", "30=c", "40=g"]);
    const last = frames.at(-1)!;
    expect(last.read!.result).toBe("not found");
  });

  it("compact merges any set of tables newest-wins", () => {
    const t1 = { id: 1, entries: [{ key: 1, value: "old" }], bloom: bloomFor([1]) };
    const t2 = { id: 2, entries: [{ key: 1, value: "new" }], bloom: bloomFor([1]) };
    expect(compact([t2, t1], 3).entries).toEqual([{ key: 1, value: "new" }]);
  });

  it("counts write amplification: every entry is written more than once", () => {
    const last = frames.at(-1)!;
    expect(last.userWrites).toBe(9);
    // 9 WAL appends + 3 flushes of 3 entries + 6 compacted entries.
    expect(last.diskWrites).toBe(9 + 9 + 6);
    expect(writeAmplification(last)).toBeCloseTo(24 / 9);
  });
});

describe("the page's presets", () => {
  it("come out as the prose says", async () => {
    const { indexReducer, initialIndexState } = await import("@/components/sims/database-indexing/state");
    const run = (demo: IndexDemo) => indexReducer(initialIndexState(), { type: "demo", demo });
    const q = (s: ReturnType<typeof run>) => (s.last?.type === "query" ? s.last.result : undefined)!;
    const ins = (s: ReturnType<typeof run>) => (s.last?.type === "insert" ? s.last.result : undefined)!;

    expect(q(run({ op: { type: "query", lo: 41, hi: 41 } })).plan).toBe("Index Scan");
    expect(height(buildTree(INITIAL_KEYS, 3))).toBe(5);
    expect(height(buildTree(INITIAL_KEYS, 10))).toBe(2);
    const narrow = q(run({ op: { type: "query", lo: 40, hi: 48 } }));
    expect(narrow.matches).toHaveLength(2);
    expect(narrow.plan).toBe("Index Scan");
    const wide = q(run({ op: { type: "query", lo: 30, hi: 55 } }));
    expect(wide.matches).toHaveLength(7);
    expect(wide.plan).toBe("Seq Scan");
    expect(ins(run({ indexCount: 1, op: { type: "insert", key: 51 } })).splits).toBe(0);
    expect(ins(run({ indexCount: 5, op: { type: "insert", key: 51 } })).totalPages).toBe(6);
    expect(ins(run({ indexCount: 5, op: { type: "insert", key: 60 } }))).toMatchObject({ splits: 1, totalPages: 16 });
  });
});
