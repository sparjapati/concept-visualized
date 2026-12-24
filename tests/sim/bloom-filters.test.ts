import { describe, expect, it } from "vitest";
import {
  K_OPTIONS,
  M_OPTIONS,
  addKey,
  bitPositions,
  bitsPerKeyFor,
  classify,
  emptyFilter,
  fillRatio,
  fnv1a32,
  fpCurve,
  hashesFor,
  measuredFpRate,
  murmur3_32,
  naiveDelete,
  optimalK,
  predictedFpRate,
  probeKey,
  query,
  rebuild,
  sampleKey,
  type BloomFilter,
} from "@/lib/sim/bloom-filters";

const fill = (m: number, k: number, n: number, start = 0): BloomFilter => rebuild(Array.from({ length: n }, (_, i) => sampleKey(start + i)), m, k);

describe("hash functions", () => {
  it("FNV-1a 32 matches the reference test vectors", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });

  it("Murmur3 x86_32 matches the reference test vectors", () => {
    expect(murmur3_32("", 0)).toBe(0);
    expect(murmur3_32("", 1)).toBe(0x514e28b7);
    expect(murmur3_32("Hello, world!", 1234)).toBe(0xfaf6cdb3);
    expect(murmur3_32("The quick brown fox jumps over the lazy dog", 0x9747b28c)).toBe(0x2fa826cd);
  });

  it("hashes UTF-8 bytes, not UTF-16 code units", () => {
    // "é" is two UTF-8 bytes; FNV-1a over [0xc3, 0xa9].
    let h = 0x811c9dc5;
    for (const b of [0xc3, 0xa9]) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    expect(fnv1a32("é")).toBe(h);
  });
});

describe("bit positions (Kirsch–Mitzenmacher double hashing)", () => {
  it("gives k positions in range, deterministically", () => {
    const p = bitPositions("user:1042", 64, 5);
    expect(p).toHaveLength(5);
    p.forEach((i) => {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(64);
    });
    expect(bitPositions("user:1042", 64, 5)).toEqual(p);
  });

  it("follows g_i = (h1 + i·h2 in 32-bit arithmetic) mod m", () => {
    const m = 97;
    const h1 = fnv1a32("abc");
    const h2 = murmur3_32("abc");
    expect(bitPositions("abc", m, 4)).toEqual([0, 1, 2, 3].map((i) => ((h1 + i * h2) % 2 ** 32) % m));
  });
});

describe("insert and query", () => {
  it("an empty filter says definitely not to everything", () => {
    const f = emptyFilter(64, 3);
    expect(query(f, "anything").maybe).toBe(false);
    expect(classify(f, "anything")).toBe("definitely-not");
  });

  it("never gives a false negative", () => {
    const f = fill(256, 4, 200);
    for (const key of f.keys) expect(query(f, key).maybe).toBe(true);
  });

  it("sets exactly the key's bits, and reports bits newly set", () => {
    const r = addKey(emptyFilter(128, 4), "user:1");
    const set = r.filter.bits.flatMap((b, i) => (b ? [i] : []));
    expect(set).toEqual([...new Set(r.positions)].sort((a, b) => a - b));
    expect(r.newlySet).toBe(new Set(r.positions).size);
    expect(r.alreadyMaybe).toBe(false);
  });

  it("does not store a key twice", () => {
    const once = addKey(emptyFilter(64, 3), "a").filter;
    const twice = addKey(once, "a");
    expect(twice.filter.keys).toEqual(["a"]);
    expect(twice.alreadyMaybe).toBe(true);
    expect(twice.newlySet).toBe(0);
  });

  it("classifies a maybe for a key never added as a false positive", () => {
    const f = fill(32, 2, 40); // nearly saturated
    const probe = Array.from({ length: 50 }, (_, i) => probeKey(i)).find((key) => query(f, key).maybe)!;
    expect(classify(f, probe)).toBe("false-positive");
    expect(classify(f, f.keys[0])).toBe("true-positive");
  });

  it("rebuild equals adding the keys one by one", () => {
    let f = emptyFilter(96, 5);
    for (let i = 0; i < 20; i++) f = addKey(f, sampleKey(i)).filter;
    expect(rebuild(f.keys, 96, 5)).toEqual(f);
  });

  it("sample keys and probe keys never collide", () => {
    const samples = new Set(Array.from({ length: 2000 }, (_, i) => sampleKey(i)));
    expect(samples.size).toBe(2000);
    for (let i = 0; i < 2000; i++) expect(samples.has(probeKey(i))).toBe(false);
  });
});

describe("false-positive maths", () => {
  it("formula: (1 − e^(−kn/m))^k", () => {
    expect(predictedFpRate(64, 0, 3)).toBe(0);
    expect(predictedFpRate(1000, 100, 7)).toBeCloseTo((1 - Math.exp(-0.7)) ** 7, 12);
  });

  it("optimal k = (m/n)·ln 2 and bits per key for a target rate", () => {
    expect(optimalK(96, 10)).toBeCloseTo(9.6 * Math.LN2, 12);
    expect(bitsPerKeyFor(0.01)).toBeCloseTo(9.585, 3);
    expect(bitsPerKeyFor(0.001)).toBeCloseTo(14.378, 3);
    expect(hashesFor(0.01)).toBe(7);
    expect(hashesFor(0.001)).toBe(10);
  });

  it("the optimal k minimises the formula", () => {
    const m = 64;
    const n = 16;
    const rates = K_OPTIONS.map((k) => predictedFpRate(m, n, k));
    const best = K_OPTIONS[rates.indexOf(Math.min(...rates))];
    expect(Math.abs(best - optimalK(m, n))).toBeLessThan(1);
  });

  it("measured false-positive rate over many queries lands near the formula", () => {
    const m = 2048;
    const k = 4;
    const n = 256;
    const f = fill(m, k, n);
    const measured = measuredFpRate(f, 20_000);
    const predicted = predictedFpRate(m, n, k); // ≈ 2.4%
    expect(measured.total).toBe(20_000);
    expect(Math.abs(measured.rate - predicted) / predicted).toBeLessThan(0.2);
  });

  it("near the formula at a 1% design point too", () => {
    const m = 4800;
    const n = 500; // 9.6 bits per key
    const k = 7;
    const measured = measuredFpRate(fill(m, k, n), 40_000).rate;
    expect(predictedFpRate(m, n, k)).toBeCloseTo(0.01, 2);
    expect(measured).toBeGreaterThan(0.006);
    expect(measured).toBeLessThan(0.015);
  });

  it("fill ratio^k predicts the measured rate for a given filter", () => {
    const f = fill(1024, 3, 200);
    const measured = measuredFpRate(f, 20_000).rate;
    expect(Math.abs(measured - fillRatio(f) ** 3)).toBeLessThan(0.02);
  });

  it("a filter filled far past its design point says maybe to almost everything", () => {
    const f = fill(64, 4, 64);
    expect(fillRatio(f)).toBeGreaterThan(0.9);
    expect(measuredFpRate(f).rate).toBeGreaterThan(0.7);
  });

  it("fpCurve replays the keys: measured and predicted per n", () => {
    const f = fill(128, 3, 40);
    const curve = fpCurve(f.keys, 128, 3, 10);
    expect(curve[0]).toEqual({ n: 0, predicted: 0, measured: 0 });
    expect(curve.at(-1)!.n).toBe(40);
    expect(curve.at(-1)!.measured).toBe(measuredFpRate(f).rate);
    for (let i = 1; i < curve.length; i++) expect(curve[i].predicted).toBeGreaterThanOrEqual(curve[i - 1].predicted);
  });
});

describe("why there are no deletes", () => {
  it("clearing a key's bits breaks other keys that share them: false negatives", () => {
    const f = fill(32, 4, 10);
    const r = naiveDelete(f, f.keys[0]);
    expect(r.cleared.length).toBeGreaterThan(0);
    expect(r.falseNegatives.length).toBeGreaterThan(0);
    for (const key of r.falseNegatives) {
      expect(r.filter.keys).toContain(key);
      expect(query(r.filter, key).maybe).toBe(false);
    }
  });
});

describe("options", () => {
  it("slider options are sorted and sensible", () => {
    expect([...M_OPTIONS]).toEqual([...M_OPTIONS].sort((a, b) => a - b));
    expect(K_OPTIONS[0]).toBe(1);
  });
});

describe("sim reducer", () => {
  it("a fill demo adds one key per step until one key per bit, then stops", async () => {
    const { bloomReducer, initialBloomSimState, FILL_STEP_MS } = await import("@/components/sims/bloom-filters/state");
    let s = bloomReducer(initialBloomSimState(), { type: "demo", demo: { m: 64, k: 4, n: 0, then: "fill" } });
    expect(s.filling).toBe(true);
    s = bloomReducer(s, { type: "tick", dtMs: FILL_STEP_MS });
    expect(s.filter.keys).toHaveLength(1);
    for (let i = 0; i < 200 && s.filling; i++) s = bloomReducer(s, { type: "tick", dtMs: FILL_STEP_MS });
    expect(s.filling).toBe(false);
    expect(s.filter.keys).toHaveLength(64);
    expect(s.lastOp).toEqual({ kind: "fill-done", n: 64 });
  });

  it("querying a never-added key is tallied by its true verdict", async () => {
    const { bloomReducer, initialBloomSimState } = await import("@/components/sims/bloom-filters/state");
    const s = bloomReducer(initialBloomSimState(), { type: "demo", demo: { m: 32, k: 2, n: 40, then: "query-fresh" } });
    expect(s.lastOp?.kind).toBe("query");
    const total = s.tally.tn + s.tally.fp + s.tally.tp;
    expect(total).toBe(1);
    expect(s.tally.tp).toBe(0);
  });

  it("changing m rebuilds from the same keys", async () => {
    const { bloomReducer, initialBloomSimState } = await import("@/components/sims/bloom-filters/state");
    let s = bloomReducer(initialBloomSimState(), { type: "demo", demo: { m: 64, k: 3, n: 12 } });
    s = bloomReducer(s, { type: "setM", m: 128 });
    expect(s.filter).toEqual(rebuild(s.filter.keys, 128, 3));
    expect(s.filter.keys).toHaveLength(12);
  });
});
