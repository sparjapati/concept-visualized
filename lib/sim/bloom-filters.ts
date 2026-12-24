/**
 * Bloom filters: a real Bloom filter over m bits with k hash functions. The k bit positions come
 * from two real 32-bit hashes of the key's UTF-8 bytes (FNV-1a and Murmur3 x86_32) combined by
 * Kirsch–Mitzenmacher double hashing, g_i(x) = h1(x) + i·h2(x) mod m. The filter also keeps the
 * list of keys it was given, which a real one never does: the sim needs it as ground truth (to tell
 * a false positive from a true one) and to rebuild the bits when the reader changes m or k.
 * Deterministic: no randomness anywhere.
 */

/** Bit-array sizes the sim offers (illustrative: real filters have millions of bits). */
export const M_OPTIONS = [32, 48, 64, 96, 128, 160, 192, 256] as const;
/** Numbers of hash functions the sim offers. */
export const K_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
/** Keys queried to measure the false-positive rate: none of them is ever a sample key. */
export const PROBES = 1000;

const encoder = new TextEncoder();

/** FNV-1a, 32-bit, over the key's UTF-8 bytes. */
export function fnv1a32(key: string): number {
  let h = 0x811c9dc5;
  for (const b of encoder.encode(key)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h >>> 0;
}

/** MurmurHash3 x86_32 over the key's UTF-8 bytes. */
export function murmur3_32(key: string, seed = 0): number {
  const data = encoder.encode(key);
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h = seed >>> 0;
  const blocks = data.length >> 2;
  for (let i = 0; i < blocks; i++) {
    const j = i * 4;
    let k = data[j] | (data[j + 1] << 8) | (data[j + 2] << 16) | (data[j + 3] << 24);
    k = Math.imul(k, c1);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, c2);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  const tail = blocks * 4;
  let k = 0;
  switch (data.length & 3) {
    case 3:
      k ^= data[tail + 2] << 16;
    // falls through
    case 2:
      k ^= data[tail + 1] << 8;
    // falls through
    case 1:
      k ^= data[tail];
      k = Math.imul(k, c1);
      k = (k << 15) | (k >>> 17);
      k = Math.imul(k, c2);
      h ^= k;
  }
  h ^= data.length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * The k bit positions of a key: g_i = (h1 + i·h2) mod m for i = 0…k−1 (Kirsch & Mitzenmacher). The
 * sum is taken in 32-bit arithmetic before the mod, as Guava's BloomFilter does: reducing h2 mod m
 * first lets a step that shares a factor with m (say 48 when m = 96) cycle over a couple of bits.
 */
export function bitPositions(key: string, m: number, k: number): number[] {
  const h1 = fnv1a32(key);
  const h2 = murmur3_32(key);
  return Array.from({ length: k }, (_, i) => ((h1 + Math.imul(i, h2)) >>> 0) % m);
}

export type BloomFilter = {
  m: number;
  k: number;
  /** One entry per bit: 0 or 1. */
  bits: readonly number[];
  /** What was added, in order. Ground truth for the sim only; a real filter keeps no keys. */
  keys: readonly string[];
};

export const emptyFilter = (m: number, k: number): BloomFilter => ({ m, k, bits: new Array<number>(m).fill(0), keys: [] });

export type QueryResult = { positions: number[]; set: boolean[]; maybe: boolean };

/** Checks the key's k bits: any 0 means definitely not added; all 1 means maybe. */
export function query(f: BloomFilter, key: string): QueryResult {
  const positions = bitPositions(key, f.m, f.k);
  const set = positions.map((p) => f.bits[p] === 1);
  return { positions, set, maybe: set.every(Boolean) };
}

export type AddResult = {
  filter: BloomFilter;
  positions: number[];
  /** Bits that went from 0 to 1. */
  newlySet: number;
  /** All k bits were already 1, so the filter would have said "maybe" before the add. */
  alreadyMaybe: boolean;
};

export function addKey(f: BloomFilter, key: string): AddResult {
  const positions = bitPositions(key, f.m, f.k);
  const bits = [...f.bits];
  let newlySet = 0;
  for (const p of positions) {
    if (bits[p] === 0) {
      bits[p] = 1;
      newlySet++;
    }
  }
  const keys = f.keys.includes(key) ? f.keys : [...f.keys, key];
  return { filter: { ...f, bits, keys }, positions, newlySet, alreadyMaybe: newlySet === 0 };
}

/** A fresh filter of size m with k hashes holding `keys`: what a rebuild from the source data does. */
export function rebuild(keys: readonly string[], m: number, k: number): BloomFilter {
  const bits = new Array<number>(m).fill(0);
  const unique: string[] = [];
  for (const key of keys) {
    if (unique.includes(key)) continue;
    unique.push(key);
    for (const p of bitPositions(key, m, k)) bits[p] = 1;
  }
  return { m, k, bits, keys: unique };
}

export type Verdict = "definitely-not" | "true-positive" | "false-positive";

export function classify(f: BloomFilter, key: string): Verdict {
  if (!query(f, key).maybe) return "definitely-not";
  return f.keys.includes(key) ? "true-positive" : "false-positive";
}

export const fillRatio = (f: BloomFilter): number => f.bits.reduce((s, b) => s + b, 0) / f.m;

/** The standard approximation: (1 − e^(−kn/m))^k. */
export function predictedFpRate(m: number, n: number, k: number): number {
  if (n <= 0) return 0;
  return (1 - Math.exp((-k * n) / m)) ** k;
}

/** The k that minimises the formula for m bits and n keys: (m/n)·ln 2. */
export const optimalK = (m: number, n: number): number => (m / n) * Math.LN2;
/** Bits per key at the optimal k for a target false-positive rate p: −ln p / (ln 2)². */
export const bitsPerKeyFor = (p: number): number => -Math.log(p) / Math.LN2 ** 2;
/** Hash functions at that optimum, rounded up as Redis does: ⌈−ln p / ln 2⌉. */
export const hashesFor = (p: number): number => Math.ceil(-Math.log(p) / Math.LN2 - 1e-9);

/** Keys the sim adds ("user:1000"…): 9000 distinct ones, since 7919 is coprime with 9000. */
export const sampleKey = (i: number): string => `user:${1000 + ((i * 7919) % 9000)}`;
/** Keys the sim queries that were never added ("guest:0"…): a different prefix from every sample key. */
export const probeKey = (i: number): string => `guest:${i}`;

export type Measured = { fp: number; total: number; rate: number };

/** Queries `count` keys that were never added and counts how many come back "maybe". */
export function measuredFpRate(f: BloomFilter, count = PROBES): Measured {
  const added = new Set(f.keys);
  let fp = 0;
  let total = 0;
  for (let i = 0; total < count; i++) {
    const key = probeKey(i);
    if (added.has(key)) continue;
    total++;
    if (query(f, key).maybe) fp++;
  }
  return { fp, total, rate: total === 0 ? 0 : fp / total };
}

export type CurvePoint = { n: number; predicted: number; measured: number };

/**
 * Replays `keys` into an empty filter and, at about `points` evenly spaced values of n (always
 * including 0 and the last), records the formula's rate and the measured one.
 */
export function fpCurve(keys: readonly string[], m: number, k: number, points = 24, probes = PROBES): CurvePoint[] {
  const out: CurvePoint[] = [{ n: 0, predicted: 0, measured: 0 }];
  if (keys.length === 0) return out;
  const stride = Math.max(1, Math.ceil(keys.length / points));
  let f = emptyFilter(m, k);
  keys.forEach((key, i) => {
    f = addKey(f, key).filter;
    const n = i + 1;
    if (n % stride === 0 || n === keys.length) out.push({ n, predicted: predictedFpRate(m, n, k), measured: measuredFpRate(f, probes).rate });
  });
  return out;
}

export type NaiveDelete = {
  /** The filter with the deleted key's bits cleared (and the key dropped from ground truth). */
  filter: BloomFilter;
  /** Bit positions that went from 1 to 0. */
  cleared: number[];
  /** Keys still in the set that the filter now says were never added. */
  falseNegatives: string[];
};

/** What "deleting" from a plain Bloom filter by clearing the key's bits would do. */
export function naiveDelete(f: BloomFilter, key: string): NaiveDelete {
  const positions = [...new Set(bitPositions(key, f.m, f.k))];
  const bits = [...f.bits];
  const cleared = positions.filter((p) => bits[p] === 1);
  for (const p of cleared) bits[p] = 0;
  const filter: BloomFilter = { ...f, bits, keys: f.keys.filter((k) => k !== key) };
  const falseNegatives = filter.keys.filter((k) => !query(filter, k).maybe);
  return { filter, cleared, falseNegatives };
}
