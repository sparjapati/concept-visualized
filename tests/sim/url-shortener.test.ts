import { describe, expect, it } from "vitest";
import {
  BLOCK_SIZE,
  birthdayCollision,
  codeLengthFor,
  decodeBase62,
  encodeBase62,
  estimate,
  expectedAttempts,
  generate,
  hashCode,
  initialCodes,
  keySpace,
  reduceCodes,
  redirectTraffic,
  sha256Hex,
  storedCount,
  zipfHitRatio,
  type CodesState,
} from "@/lib/sim/url-shortener";

describe("base62", () => {
  it("encodes and decodes with the 0-9a-zA-Z alphabet", () => {
    expect(encodeBase62(BigInt(0))).toBe("0");
    expect(encodeBase62(BigInt(61))).toBe("Z");
    expect(encodeBase62(BigInt(62))).toBe("10");
    expect(encodeBase62(BigInt(125))).toBe("21");
    expect(encodeBase62(BigInt(62) ** BigInt(7) - BigInt(1))).toBe("ZZZZZZZ");
    for (const n of [BigInt(0), BigInt(1), BigInt(999), BigInt(123456789), BigInt(2) ** BigInt(63) - BigInt(1)]) expect(decodeBase62(encodeBase62(n))).toBe(n);
  });
  it("rejects characters outside the alphabet", () => {
    expect(() => decodeBase62("ab-c")).toThrow();
  });
});

describe("key space", () => {
  it("is 62^k and picks the shortest length that fits", () => {
    expect(keySpace(1)).toBe(62);
    expect(keySpace(6)).toBe(56_800_235_584);
    expect(codeLengthFor(62)).toBe(1);
    expect(codeLengthFor(63)).toBe(2);
    expect(codeLengthFor(6e9)).toBe(6);
    expect(codeLengthFor(6e10)).toBe(7);
  });
  it("gives the birthday bound and geometric retries", () => {
    // n = sqrt(2N ln 2) gives about a 50% chance of at least one collision.
    const N = keySpace(4);
    const n = Math.sqrt(2 * N * Math.LN2);
    expect(birthdayCollision(n, N)).toBeCloseTo(0.5, 6);
    expect(birthdayCollision(0, N)).toBe(0);
    expect(expectedAttempts(0, N)).toBe(1);
    expect(expectedAttempts(N / 2, N)).toBeCloseTo(2, 9);
    expect(expectedAttempts(N, N)).toBe(Infinity);
  });
});

describe("sha256", () => {
  it("matches the FIPS 180-2 test vectors", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });
  it("hashes a URL to a stable k-character code", () => {
    const a = hashCode("https://example.com/a", 7, 0);
    expect(a).toHaveLength(7);
    expect(hashCode("https://example.com/a", 7, 0)).toBe(a);
    expect(hashCode("https://example.com/a", 7, 1)).not.toBe(a);
    expect(hashCode("https://example.com/b", 7, 0)).not.toBe(a);
  });
});

describe("code generation", () => {
  it("counter codes are consecutive base62 numbers after the stored ones", () => {
    let s: CodesState = { ...initialCodes, strategy: "counter", k: 4, logN: 3 };
    s = generate(generate(s));
    expect(storedCount(s)).toBe(1000);
    expect(s.issued.map((i) => i.code)).toEqual([encodeBase62(BigInt(1001)).padStart(4, "0"), encodeBase62(BigInt(1000)).padStart(4, "0")]);
    expect(s.issued.every((i) => i.attempts === 1)).toBe(true);
  });

  it("range servers lease blocks from the coordinator and a restart wastes the rest", () => {
    let s: CodesState = { ...initialCodes, strategy: "range", k: 6, logN: 3 };
    s = generate(generate(generate(generate(s))));
    expect(s.leases).toBe(3);
    expect(s.servers[0]).toEqual({ next: 1002, end: 1000 + BLOCK_SIZE });
    expect(s.servers[1]?.next).toBe(1000 + BLOCK_SIZE + 1);
    s = reduceCodes(s, { type: "restart", server: 0 });
    expect(s.wasted).toBe(BLOCK_SIZE - 2);
    expect(s.servers[0]).toBeNull();
    s = generate(generate(generate(s)));
    // Server 0's next turn leases a fresh block after the three already handed out.
    expect(s.servers[0]?.next).toBe(1000 + 3 * BLOCK_SIZE + 1);
    expect(s.leases).toBe(4);
  });

  it("random and hash codes retry when a code is taken, more often as the space fills", () => {
    for (const strategy of ["random", "hash"] as const) {
      let empty: CodesState = { ...initialCodes, strategy, k: 4, logN: 0 };
      let full: CodesState = { ...initialCodes, strategy, k: 3, logN: 5.3 }; // about 84% of 62^3
      for (let i = 0; i < 40; i++) {
        empty = generate(empty);
        full = generate(full);
      }
      expect(empty.totalAttempts).toBeLessThanOrEqual(41);
      expect(full.totalAttempts).toBeGreaterThan(40 * 3);
      expect(full.issued[0].code).toHaveLength(3);
    }
  });

  it("gives up when the key space is full", () => {
    const s = generate({ ...initialCodes, strategy: "random", k: 2, logN: 4 });
    expect(s.issued[0].failed).toBe(true);
  });

  it("changing the inputs clears the issued list", () => {
    const s = reduceCodes(generate(initialCodes), { type: "set", k: 5 });
    expect(s.issued).toEqual([]);
    expect(s.k).toBe(5);
  });
});

describe("read path", () => {
  it("caching the most popular links answers most requests under Zipf", () => {
    expect(zipfHitRatio(100, 100, 1)).toBeCloseTo(1, 9);
    expect(zipfHitRatio(1, 3, 1)).toBeCloseTo(1 / (1 + 1 / 2 + 1 / 3), 9);
    expect(zipfHitRatio(1000, 100_000, 1)).toBeGreaterThan(0.55);
    expect(zipfHitRatio(1000, 100_000, 1.2)).toBeGreaterThan(zipfHitRatio(1000, 100_000, 1));
  });

  it("a browser-cached 301 hides repeat clicks from the server", () => {
    const base = { visitors: 10_000, clicksPerVisitor: 4, cachedPct: 5, skew: 1 };
    const r302 = redirectTraffic({ ...base, status: "302" });
    const r301 = redirectTraffic({ ...base, status: "301" });
    const nostore = redirectTraffic({ ...base, status: "301-no-store" });
    expect(r302.clicks).toBe(40_000);
    expect(r302.reachServer).toBe(40_000);
    expect(nostore.reachServer).toBe(40_000);
    expect(r301.reachServer).toBe(10_000);
    expect(r301.uncounted).toBe(30_000);
    expect(r302.cacheHits + r302.dbReads).toBe(r302.reachServer);
  });
});

describe("estimates", () => {
  it("derives rates, storage and code length", () => {
    const e = estimate({ newPerMonth: 100e6, readWrite: 100, recordBytes: 500, years: 5 });
    expect(e.writesPerSec).toBeCloseTo(100e6 / (30 * 24 * 60 * 60), 6);
    expect(e.readsPerSec).toBeCloseTo(e.writesPerSec * 100, 6);
    expect(e.totalUrls).toBe(6e9);
    expect(e.storageBytes).toBe(3e12);
    expect(e.minK).toBe(6);
    expect(e.loadAtMinK).toBeCloseTo(6e9 / 56_800_235_584, 9);
  });
});
