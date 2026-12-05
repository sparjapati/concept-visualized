/**
 * A pure model of java.util.HashMap with String keys: the real String.hashCode, the spread
 * `h ^ (h >>> 16)`, the index `(n - 1) & hash`, chaining, resizing at load factor 0.75 with the
 * lo/hi split, and treeifying a bin of 8 once the table has 64 or more buckets. Nothing here
 * uses React; every function returns a new map instead of changing the one it was given.
 */

export const DEFAULT_CAPACITY = 16;
export const LOAD_FACTOR = 0.75;
/** A bin that already holds this many entries is treeified when another is added. */
export const TREEIFY_THRESHOLD = 8;
/** A tree bin that shrinks to this many entries on a resize turns back into a list. */
export const UNTREEIFY_THRESHOLD = 6;
/** Below this many buckets a long bin triggers a resize instead of a tree. */
export const MIN_TREEIFY_CAPACITY = 64;

/** Java's `String.hashCode()`: s[0]*31^(n-1) + ... + s[n-1] over UTF-16 code units, in 32-bit arithmetic. */
export function stringHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

/** HashMap.hash(): mixes the high 16 bits into the low 16, so the low-bit mask sees them. */
export function spread(h: number): number {
  return (h ^ (h >>> 16)) | 0;
}

/** The bucket a spread hash lands in for a table of `capacity` buckets (a power of two). */
export function indexFor(hash: number, capacity: number): number {
  return (capacity - 1) & hash;
}

/** The entry count above which the table doubles. */
export function thresholdFor(capacity: number): number {
  return Math.floor(capacity * LOAD_FACTOR);
}

/** HashMap's tableSizeFor: the smallest power of two that is at least `n` (and at least 1). */
export function tableSizeFor(n: number): number {
  let size = 1;
  while (size < n) size *= 2;
  return size;
}

/** The capacity `HashMap.newHashMap(expected)` asks for: enough buckets that `expected` entries never trigger a resize. */
export function capacityFor(expected: number): number {
  return tableSizeFor(Math.ceil(expected / LOAD_FACTOR));
}

export type Entry = { key: string; value: number; hash: number; spread: number };
export type Bin = { entries: Entry[]; tree: boolean };

export type MapState = {
  /** 0 until the first put: HashMap allocates its table lazily. */
  capacity: number;
  size: number;
  bins: Bin[];
  resizes: number;
};

export type Resize = {
  from: number;
  to: number;
  /** Every entry that moved or stayed, in old-bucket order. */
  moves: { key: string; spread: number; oldIndex: number; bit: 0 | 1; newIndex: number }[];
  /** Why the resize happened. */
  reason: "first put" | "load factor" | "short table, long bin";
  /** Bins that were trees and turned back into lists (6 entries or fewer on a side). */
  untreeified: number;
};

export type PutResult = {
  map: MapState;
  key: string;
  hash: number;
  spread: number;
  /** The bucket in the table as it was when the key was hashed. */
  index: number;
  /** The bucket the key's entry ended in (it differs from `index` if a resize followed). */
  finalIndex: number;
  outcome: "inserted" | "replaced";
  /** Entries already in the bin that the new key had to be compared with. */
  comparisons: number;
  treeified: boolean;
  resizes: Resize[];
};

export function emptyMap(): MapState {
  return { capacity: 0, size: 0, bins: [], resizes: 0 };
}

/** An empty map whose table is already allocated, as after `new HashMap(initialCapacity)` and a first put. */
export function mapWithCapacity(requested: number): MapState {
  const capacity = tableSizeFor(requested);
  return { capacity, size: 0, bins: Array.from({ length: capacity }, () => ({ entries: [], tree: false })), resizes: 0 };
}

const cloneBins = (bins: Bin[]): Bin[] => bins.map((b) => ({ entries: [...b.entries], tree: b.tree }));

/** Doubles (or first allocates) the table, splitting each bin into its lo list (stays) and hi list (moves by the old capacity). */
function resize(map: MapState, reason: Resize["reason"]): { map: MapState; resize: Resize } {
  if (map.capacity === 0) {
    const fresh = mapWithCapacity(DEFAULT_CAPACITY);
    return { map: { ...fresh, size: map.size, resizes: map.resizes }, resize: { from: 0, to: DEFAULT_CAPACITY, moves: [], reason, untreeified: 0 } };
  }
  const oldCap = map.capacity;
  const newCap = oldCap * 2;
  const bins: Bin[] = Array.from({ length: newCap }, () => ({ entries: [], tree: false }));
  const moves: Resize["moves"] = [];
  let untreeified = 0;
  map.bins.forEach((bin, oldIndex) => {
    const lo: Entry[] = [];
    const hi: Entry[] = [];
    for (const e of bin.entries) {
      const bit: 0 | 1 = (e.spread & oldCap) === 0 ? 0 : 1;
      (bit === 0 ? lo : hi).push(e);
      moves.push({ key: e.key, spread: e.spread, oldIndex, bit, newIndex: bit === 0 ? oldIndex : oldIndex + oldCap });
    }
    const place = (index: number, side: Entry[]) => {
      if (side.length === 0) return;
      const stillTree = bin.tree && side.length > UNTREEIFY_THRESHOLD;
      if (bin.tree && !stillTree) untreeified++;
      bins[index] = { entries: side, tree: stillTree };
    };
    place(oldIndex, lo);
    place(oldIndex + oldCap, hi);
  });
  return { map: { ...map, capacity: newCap, bins, resizes: map.resizes + 1 }, resize: { from: oldCap, to: newCap, moves, reason, untreeified } };
}

/** `HashMap.put(key, value)`, following putVal: replace on an equal key, else append, treeify or resize as needed. */
export function put(input: MapState, key: string, value: number): PutResult {
  let map: MapState = input.capacity === 0 ? emptyMap() : { ...input, bins: cloneBins(input.bins) };
  const resizes: Resize[] = [];
  if (map.capacity === 0) {
    const r = resize(map, "first put");
    map = r.map;
    resizes.push(r.resize);
  }
  const h = stringHash(key);
  const s = spread(h);
  const index = indexFor(s, map.capacity);
  const bin = map.bins[index];

  const existing = bin.entries.findIndex((e) => e.spread === s && e.key === key);
  if (existing >= 0) {
    bin.entries[existing] = { ...bin.entries[existing], value };
    return { map, key, hash: h, spread: s, index, finalIndex: index, outcome: "replaced", comparisons: existing + 1, treeified: false, resizes };
  }

  const comparisons = bin.entries.length;
  const wasLong = bin.entries.length >= TREEIFY_THRESHOLD;
  bin.entries.push({ key, value, hash: h, spread: s });
  let treeified = false;
  if (wasLong && !bin.tree) {
    if (map.capacity < MIN_TREEIFY_CAPACITY) {
      const r = resize({ ...map, size: map.size }, "short table, long bin");
      map = r.map;
      resizes.push(r.resize);
    } else {
      bin.tree = true;
      treeified = true;
    }
  }
  map.size += 1;
  if (map.size > thresholdFor(map.capacity)) {
    const r = resize(map, "load factor");
    map = r.map;
    resizes.push(r.resize);
  }
  const finalIndex = indexFor(s, map.capacity);
  // a tree bin may have just been split by a later resize; report treeified only if it still is one
  return { map, key, hash: h, spread: s, index, finalIndex, outcome: "inserted", comparisons, treeified: treeified && map.bins[finalIndex].tree, resizes };
}

export type GetResult = {
  found: boolean;
  value: number | null;
  hash: number;
  spread: number;
  index: number;
  /** Entries compared before the lookup ended; a tree bin takes about log2 of its size instead of a walk. */
  comparisons: number;
  tree: boolean;
};

/** `HashMap.get(key)`: jump to the bucket, then compare entries (a walk for a list, about log2(n) for a tree). */
export function get(map: MapState, key: string): GetResult {
  const h = stringHash(key);
  const s = spread(h);
  if (map.capacity === 0) return { found: false, value: null, hash: h, spread: s, index: -1, comparisons: 0, tree: false };
  const index = indexFor(s, map.capacity);
  const bin = map.bins[index];
  const at = bin.entries.findIndex((e) => e.spread === s && e.key === key);
  const walk = at >= 0 ? at + 1 : bin.entries.length;
  const comparisons = bin.tree && bin.entries.length > 0 ? Math.min(walk, Math.ceil(Math.log2(bin.entries.length + 1))) : walk;
  return { found: at >= 0, value: at >= 0 ? bin.entries[at].value : null, hash: h, spread: s, index, comparisons, tree: bin.tree };
}

/** The bit `resize` tests for a spread hash when going from `oldCapacity` to twice that: 0 stays, 1 moves up by `oldCapacity`. */
export function splitBit(spreadHash: number, oldCapacity: number): 0 | 1 {
  return (spreadHash & oldCapacity) === 0 ? 0 : 1;
}

/** Unsigned 32-bit binary string of a hash, grouped in bytes: "00000000 00110100 …". */
export function binary32(n: number): string {
  const bits = (n >>> 0).toString(2).padStart(32, "0");
  return [0, 8, 16, 24].map((i) => bits.slice(i, i + 8)).join(" ");
}

/** How many "Aa" / "BB" blocks each same-hash key has: 2^6 = 64 distinct keys, all of the same length. */
export const SAME_HASH_BLOCKS = 6;

/**
 * `count` (at most 64) distinct strings with the same `hashCode()`, built from the blocks "Aa" and
 * "BB" (both hash to 2112). Concatenations of equal length collide on every table size, so no
 * resize ever splits them. Every call returns the same keys in the same order.
 */
export function sameHashKeys(count: number): string[] {
  return Array.from({ length: Math.min(count, 2 ** SAME_HASH_BLOCKS) }, (_, n) =>
    Array.from({ length: SAME_HASH_BLOCKS }, (_, b) => ((n >> (SAME_HASH_BLOCKS - 1 - b)) & 1 ? "BB" : "Aa")).join(""),
  );
}

/** The `count` shortest-numbered keys "k0", "k1", … whose bucket in a table of `capacity` buckets is `index`. */
export function keysForBucket(index: number, capacity: number, count: number, prefix = "k"): string[] {
  const keys: string[] = [];
  for (let i = 0; keys.length < count && i < 100_000; i++) {
    const key = `${prefix}${i}`;
    if (indexFor(spread(stringHash(key)), capacity) === index) keys.push(key);
  }
  return keys;
}

/** How many resizes it takes to grow from `initialCapacity` buckets to hold `entries` entries. */
export function resizesToHold(entries: number, initialCapacity: number): number {
  let cap = tableSizeFor(initialCapacity);
  let resizes = 0;
  while (entries > thresholdFor(cap)) {
    cap *= 2;
    resizes++;
  }
  return resizes;
}

/** The capacity a map starting at `initialCapacity` ends up with once it holds `entries` entries. */
export function finalCapacity(entries: number, initialCapacity: number): number {
  let cap = tableSizeFor(initialCapacity);
  while (entries > thresholdFor(cap)) cap *= 2;
  return cap;
}

/** Entries moved into a new table across every resize while growing to `entries` entries. */
export function entriesCopied(entries: number, initialCapacity: number): number {
  let cap = tableSizeFor(initialCapacity);
  let copied = 0;
  while (entries > thresholdFor(cap)) {
    copied += thresholdFor(cap) + 1;
    cap *= 2;
  }
  return copied;
}

export type BinStats = { longest: number; nonEmpty: number; trees: number };

export function binStats(map: MapState): BinStats {
  let longest = 0;
  let nonEmpty = 0;
  let trees = 0;
  for (const b of map.bins) {
    if (b.entries.length > 0) nonEmpty++;
    if (b.entries.length > longest) longest = b.entries.length;
    if (b.tree) trees++;
  }
  return { longest, nonEmpty, trees };
}

/** Words the sim starts with: apple and cherry share bucket 1, plum and banana bucket 0, pear and kiwi bucket 2 at capacity 16. */
export const STARTER_KEYS = ["apple", "plum", "pear", "cherry", "banana", "kiwi"];

/** More distinct words to fill the table with, so the reader can reach a resize without typing. */
export const MORE_KEYS = ["grape", "fig", "lemon", "mango", "melon", "peach", "lime", "date", "pomelo", "guava", "papaya", "quince", "apricot", "damson", "olive", "tangerine"];

export function mapOf(keys: string[]): MapState {
  return keys.reduce((m, k, i) => put(m, k, i + 1).map, emptyMap());
}
