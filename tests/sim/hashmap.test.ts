import { describe, expect, it } from "vitest";
import {
  STARTER_KEYS,
  binStats,
  capacityFor,
  emptyMap,
  entriesCopied,
  finalCapacity,
  get,
  indexFor,
  keysForBucket,
  mapOf,
  mapWithCapacity,
  put,
  resizesToHold,
  sameHashKeys,
  splitBit,
  spread,
  stringHash,
  tableSizeFor,
  thresholdFor,
} from "@/lib/sim/hashmap";

describe("stringHash", () => {
  it("matches Java's String.hashCode", () => {
    expect(stringHash("")).toBe(0);
    expect(stringHash("a")).toBe(97);
    expect(stringHash("apple")).toBe(93029210);
    expect(stringHash("Hello")).toBe(69609650);
  });

  it("wraps to a negative 32-bit int like Java", () => {
    expect(stringHash("banana")).toBe(-1396355227);
  });

  it("gives \"Aa\" and \"BB\" the same hash, and so every concatenation of them", () => {
    expect(stringHash("Aa")).toBe(2112);
    expect(stringHash("BB")).toBe(2112);
    expect(stringHash("AaBB")).toBe(stringHash("BBAa"));
  });
});

describe("spread and index", () => {
  it("xors the high 16 bits into the low 16", () => {
    expect(spread(0x12345678)).toBe(0x12345678 ^ 0x1234);
    expect(spread(5)).toBe(5);
  });

  it("masks with n - 1, and a negative hash still gives a valid bucket", () => {
    expect(indexFor(spread(stringHash("apple")), 16)).toBe(1);
    expect(indexFor(spread(stringHash("banana")), 16)).toBe(0);
    for (const k of ["banana", "cherry", "zzzzzz"]) {
      const i = indexFor(spread(stringHash(k)), 16);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(16);
    }
  });

  it("is where the spread changes the answer: a hash that differs only in its high bits", () => {
    const a = 0x00010000;
    const b = 0x00020000;
    expect(indexFor(a, 16)).toBe(indexFor(b, 16));
    expect(indexFor(spread(a), 16)).not.toBe(indexFor(spread(b), 16));
  });
});

describe("put", () => {
  it("allocates the 16-bucket table lazily on the first put", () => {
    expect(emptyMap().capacity).toBe(0);
    const r = put(emptyMap(), "apple", 1);
    expect(r.map.capacity).toBe(16);
    expect(r.resizes).toEqual([expect.objectContaining({ from: 0, to: 16, reason: "first put" })]);
  });

  it("chains colliding keys in the same bucket, appending at the tail", () => {
    const m = mapOf(STARTER_KEYS);
    expect(m.bins[1].entries.map((e) => e.key)).toEqual(["apple", "cherry"]);
    expect(m.bins[0].entries.map((e) => e.key)).toEqual(["plum", "banana"]);
    expect(binStats(m)).toEqual({ longest: 2, nonEmpty: 3, trees: 0 });
  });

  it("replaces the value for an equal key instead of adding an entry", () => {
    const m = mapOf(["apple"]);
    const r = put(m, "apple", 99);
    expect(r.outcome).toBe("replaced");
    expect(r.map.size).toBe(1);
    expect(get(r.map, "apple").value).toBe(99);
  });

  it("does not change the map it was given", () => {
    const m = mapOf(["apple"]);
    put(m, "cherry", 2);
    expect(m.size).toBe(1);
    expect(m.bins[1].entries).toHaveLength(1);
  });

  it("resizes when size passes 12 at capacity 16, on the 13th entry", () => {
    const keys = Array.from({ length: 13 }, (_, i) => `key${i}`);
    let m = emptyMap();
    for (const k of keys.slice(0, 12)) m = put(m, k, 1).map;
    expect(m.capacity).toBe(16);
    const r = put(m, keys[12], 1);
    expect(r.map.capacity).toBe(32);
    expect(r.resizes[0]).toMatchObject({ from: 16, to: 32, reason: "load factor" });
    expect(r.map.size).toBe(13);
  });

  it("keeps every entry across a resize and splits each bin by hash & oldCapacity", () => {
    let m = emptyMap();
    for (let i = 0; i < 13; i++) m = put(m, `key${i}`, i).map;
    expect(m.bins.reduce((n, b) => n + b.entries.length, 0)).toBe(13);
    m.bins.forEach((b, i) => {
      for (const e of b.entries) expect(indexFor(e.spread, 32)).toBe(i);
    });
  });

  it("reports moves with lo (bit 0, same index) and hi (bit 1, index + oldCapacity)", () => {
    let m = emptyMap();
    for (let i = 0; i < 12; i++) m = put(m, `key${i}`, i).map;
    const r = put(m, "key12", 1).resizes[0];
    expect(r.moves).toHaveLength(13); // the 13th entry is already in its bin when the table doubles
    for (const mv of r.moves) {
      expect(mv.newIndex).toBe(mv.bit === 0 ? mv.oldIndex : mv.oldIndex + 16);
      expect(mv.bit).toBe(splitBit(mv.spread, 16));
    }
    expect(r.moves.some((mv) => mv.bit === 1)).toBe(true);
    expect(r.moves.some((mv) => mv.bit === 0)).toBe(true);
  });

  it("keeps entries in their original relative order within lo and hi", () => {
    const keys = keysForBucket(3, 16, 4); // all in bucket 3 of 16, so they split between 3 and 19
    let m = emptyMap();
    for (const k of keys) m = put(m, k, 1).map;
    for (let i = 0; i < 9; i++) m = put(m, `filler${i}`, 1).map; // push past the threshold
    expect(m.capacity).toBe(32);
    const ordered = (index: number) => m.bins[index].entries.map((e) => e.key).filter((k) => keys.includes(k));
    expect([...ordered(3), ...ordered(19)].sort()).toEqual([...keys].sort());
    for (const idx of [3, 19]) {
      const found = ordered(idx);
      expect(found).toEqual(keys.filter((k) => found.includes(k)));
    }
  });
});

describe("treeifying", () => {
  it("resizes instead of treeifying while the table has fewer than 64 buckets", () => {
    const keys = sameHashKeys(9);
    let m = emptyMap();
    for (const k of keys.slice(0, 8)) m = put(m, k, 1).map;
    expect(m.capacity).toBe(16);
    expect(binStats(m).longest).toBe(8);
    const r = put(m, keys[8], 1);
    expect(r.treeified).toBe(false);
    expect(r.resizes.map((x) => x.reason)).toEqual(["short table, long bin"]);
    expect(r.map.capacity).toBe(32);
    expect(binStats(r.map).longest).toBe(9); // identical hashes: the resize cannot separate them
  });

  it("treeifies once the long bin sits in a table of 64 buckets", () => {
    const keys = sameHashKeys(11);
    let m = emptyMap();
    const results = keys.map((k) => {
      const r = put(m, k, 1);
      m = r.map;
      return r;
    });
    expect(results[8].map.capacity).toBe(32);
    expect(results[9].map.capacity).toBe(64);
    expect(results[9].treeified).toBe(false);
    expect(results[10].treeified).toBe(true);
    expect(binStats(m)).toEqual({ longest: 11, nonEmpty: 1, trees: 1 });
  });

  it("does not treeify below 8 entries in a bin", () => {
    const m = mapOf(sameHashKeys(8));
    expect(binStats(m).trees).toBe(0);
    expect(m.capacity).toBe(16);
  });

  it("turns a tree back into a list when a resize leaves 6 or fewer on a side", () => {
    // 20 keys in bucket 5 of 64: they split by bit 64 into two sides on the resize to 128
    let m = mapWithCapacity(64);
    for (const k of keysForBucket(5, 64, 9)) m = put(m, k, 1).map;
    expect(binStats(m).trees).toBe(1);
    let after = m;
    const filler = keysForBucket(6, 64, 40, "f"); // push past 48 to resize
    for (const k of filler) after = put(after, k, 1).map;
    expect(after.capacity).toBe(128);
    const sides = [5, 69].map((i) => after.bins[i]);
    for (const side of sides) if (side.entries.length > 0) expect(side.tree).toBe(side.entries.length > 6);
  });
});

describe("get", () => {
  it("finds a key with one comparison when it is alone, and walks a chain otherwise", () => {
    const m = mapOf(STARTER_KEYS);
    expect(get(m, "pear")).toMatchObject({ found: true, index: 2 });
    expect(get(m, "apple").comparisons).toBe(1);
    expect(get(m, "cherry").comparisons).toBe(2);
  });

  it("misses cleanly, comparing every entry in the bucket", () => {
    const m = mapOf(STARTER_KEYS);
    const r = get(m, "zzz");
    expect(r.found).toBe(false);
    expect(r.value).toBeNull();
  });

  it("looks at far fewer entries in a tree bin than in a list of the same size", () => {
    const keys = sameHashKeys(11);
    const m = mapOf(keys);
    expect(get(m, keys[10]).tree).toBe(true);
    expect(get(m, keys[10]).comparisons).toBeLessThan(11);
  });

  it("answers an empty map without a table", () => {
    expect(get(emptyMap(), "a")).toMatchObject({ found: false, index: -1 });
  });
});

describe("helpers", () => {
  it("rounds capacities up to powers of two", () => {
    expect([tableSizeFor(1), tableSizeFor(16), tableSizeFor(17), tableSizeFor(100)]).toEqual([1, 16, 32, 128]);
  });

  it("computes the threshold as 0.75 of the capacity", () => {
    expect([16, 32, 64, 128].map(thresholdFor)).toEqual([12, 24, 48, 96]);
  });

  it("sizes a map so that its expected entries never resize it", () => {
    expect(capacityFor(12)).toBe(16);
    expect(capacityFor(13)).toBe(32);
    expect(capacityFor(1000)).toBe(2048);
    for (const n of [1, 12, 13, 100, 1000]) expect(resizesToHold(n, capacityFor(n))).toBe(0);
  });

  it("counts the resizes from the default capacity", () => {
    expect([12, 13, 25, 49, 1000].map((n) => resizesToHold(n, 16))).toEqual([0, 1, 2, 3, 7]);
    expect(entriesCopied(1000, 16)).toBeGreaterThan(entriesCopied(1000, capacityFor(1000)));
    expect(entriesCopied(1000, capacityFor(1000))).toBe(0);
  });

  it("reports the capacity a map ends up with", () => {
    expect([12, 13, 1000].map((n) => finalCapacity(n, 16))).toEqual([16, 32, 2048]);
    expect(finalCapacity(1000, capacityFor(1000))).toBe(2048);
  });

  it("builds distinct same-hash keys", () => {
    const keys = sameHashKeys(9);
    expect(new Set(keys).size).toBe(9);
    expect(new Set(keys.map(stringHash)).size).toBe(1);
    expect(sameHashKeys(64)).toHaveLength(64);
    expect(sameHashKeys(64).slice(0, 9)).toEqual(keys);
  });

  it("finds keys for a chosen bucket", () => {
    const keys = keysForBucket(7, 32, 5);
    expect(keys).toHaveLength(5);
    for (const k of keys) expect(indexFor(spread(stringHash(k)), 32)).toBe(7);
  });
});
