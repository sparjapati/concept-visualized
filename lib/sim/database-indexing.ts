/**
 * Database indexing: a pure model of a real B+tree (configurable order, leaf splits that copy the
 * separator up, internal splits that move it up, linked leaves for range scans) sitting beside a
 * heap table, plus the page counting a query planner does: pages read by an index lookup vs a full
 * scan, PostgreSQL's default page-cost weights to pick between them, and what an insert costs when
 * the table carries several indexes. A second, smaller model walks an LSM-tree (WAL + memtable,
 * immutable SSTables with real Bloom filters, size-tiered compaction) through a fixed script so the
 * page can step through it. Deterministic: no randomness except a seeded generator.
 */

// ---------------------------------------------------------------------------------------------
// The B+tree

export type BNode = {
  /** Stable id after layout: `L<level>-<index in level>`, assigned breadth-first. */
  id: string;
  leaf: boolean;
  keys: number[];
  /** Internal nodes only: keys.length + 1 children. */
  children: BNode[];
};

/** Orders (most children per node) the sim offers; max keys per node is order − 1. */
export const ORDERS = [3, 4, 6, 10] as const;
export type Order = (typeof ORDERS)[number];

/** The most keys the sim lets the reader insert, so the leaves still fit across the visual. */
export const MAX_KEYS = 40;
/** Keys are whole numbers in this range. */
export const KEY_MIN = 1;
export const KEY_MAX = 99;

type Split = { sep: number; right: BNode };
export type InsertStats = { splits: number; rootSplit: boolean };

const newNode = (leaf: boolean, keys: number[] = [], children: BNode[] = []): BNode => ({ id: "", leaf, keys, children });

/** Index of the child to follow for `key`: separators send keys >= sep to the right. */
export function childIndex(node: BNode, key: number): number {
  let i = 0;
  while (i < node.keys.length && key >= node.keys[i]) i++;
  return i;
}

function insertInto(node: BNode, key: number, order: number, stats: InsertStats): Split | null {
  const maxKeys = order - 1;
  if (node.leaf) {
    if (node.keys.includes(key)) return null;
    node.keys.push(key);
    node.keys.sort((a, b) => a - b);
    if (node.keys.length <= maxKeys) return null;
    // Leaf split: the right half keeps its first key, and a copy goes up as the separator.
    const mid = Math.ceil(node.keys.length / 2);
    const right = newNode(true, node.keys.slice(mid));
    node.keys = node.keys.slice(0, mid);
    stats.splits++;
    return { sep: right.keys[0], right };
  }
  const i = childIndex(node, key);
  const split = insertInto(node.children[i], key, order, stats);
  if (!split) return null;
  node.keys.splice(i, 0, split.sep);
  node.children.splice(i + 1, 0, split.right);
  if (node.keys.length <= maxKeys) return null;
  // Internal split: the middle separator moves up and is kept in neither half.
  const mid = Math.floor(node.keys.length / 2);
  const sep = node.keys[mid];
  const right = newNode(false, node.keys.slice(mid + 1), node.children.slice(mid + 1));
  node.keys = node.keys.slice(0, mid);
  node.children = node.children.slice(0, mid + 1);
  stats.splits++;
  return { sep, right };
}

/** Inserts one key in place (a fresh tree from `buildTree` is the caller's own); duplicates are ignored. */
export function insertKey(root: BNode, key: number, order: number): { root: BNode; stats: InsertStats } {
  const stats: InsertStats = { splits: 0, rootSplit: false };
  const split = insertInto(root, key, order, stats);
  if (!split) return { root, stats };
  stats.rootSplit = true;
  return { root: newNode(false, [split.sep], [root, split.right]), stats };
}

/** Assigns breadth-first ids, so the same tree always gets the same ids. */
function assignIds(root: BNode): BNode {
  let level: BNode[] = [root];
  let depth = 0;
  while (level.length > 0) {
    level.forEach((n, i) => (n.id = `L${depth}-${i}`));
    level = level.flatMap((n) => n.children);
    depth++;
  }
  return root;
}

/** Builds the tree you get by inserting `keys` in this order into an empty B+tree. */
export function buildTree(keys: readonly number[], order: number): BNode {
  let root = newNode(true);
  for (const k of keys) root = insertKey(root, k, order).root;
  return assignIds(root);
}

/** Nodes level by level, root first. */
export function levels(root: BNode): BNode[][] {
  const out: BNode[][] = [];
  let level: BNode[] = [root];
  while (level.length > 0) {
    out.push(level);
    level = level.flatMap((n) => n.children);
  }
  return out;
}

/** Levels from root to leaf: the pages a lookup reads. */
export const height = (root: BNode): number => levels(root).length;

/** Leaves left to right: the linked list a range scan walks. */
export const leaves = (root: BNode): BNode[] => levels(root).at(-1)!;

export const nodeCount = (root: BNode): number => levels(root).reduce((n, l) => n + l.length, 0);

/** The root-to-leaf path a lookup for `key` follows. */
export function pathTo(root: BNode, key: number): BNode[] {
  const path = [root];
  let node = root;
  while (!node.leaf) {
    node = node.children[childIndex(node, key)];
    path.push(node);
  }
  return path;
}

/**
 * The levels a B+tree needs for `n` keys at a given fan-out, if every page is full: the smallest d
 * with fanout^d >= n. Real pages are rarely full, so this is a lower bound.
 */
export function depthFor(n: number, fanout: number): number {
  if (n <= 1) return 1;
  let d = 0;
  let reach = 1;
  while (reach < n) {
    reach *= fanout;
    d++;
  }
  return d;
}

/** Page reads a binary search over `pages` sorted pages needs in the worst case. */
export const binarySearchReads = (pages: number): number => (pages <= 1 ? 1 : Math.ceil(Math.log2(pages + 1)));

// ---------------------------------------------------------------------------------------------
// Queries and the planner

/** Rows per table (heap) page. Illustrative: one, so the page counts stay small enough to read. */
export const ROWS_PER_PAGE = 1;

/** PostgreSQL's default planner weights (seq_page_cost, random_page_cost). */
export const SEQ_PAGE_COST = 1.0;
export const RANDOM_PAGE_COST = 4.0;

export type Plan = "Index Scan" | "Seq Scan";

export type QueryResult = {
  kind: "point" | "range";
  lo: number;
  hi: number;
  /** Index pages read, in the order they are read (root to leaf, then along the leaf chain). */
  indexPath: string[];
  matches: number[];
  /** Distinct table pages the matching rows live on. */
  heapPages: number;
  /** Pages an index lookup reads in total: index pages + table pages. */
  indexPages: number;
  /** Pages a full scan reads: every table page. */
  scanPages: number;
  /** Page costs with PostgreSQL's default weights (CPU costs left out). */
  indexCost: number;
  scanCost: number;
  plan: Plan;
};

/** Table page holding the row inserted `i`-th (rows sit in insertion order, as in a heap). */
export const heapPageOf = (i: number): number => Math.floor(i / ROWS_PER_PAGE);
export const tablePages = (rowCount: number): number => Math.ceil(rowCount / ROWS_PER_PAGE);

/** A range lookup lo..hi (inclusive); a point lookup is lo = hi. */
export function query(keys: readonly number[], root: BNode, lo: number, hi: number): QueryResult {
  const path = pathTo(root, lo);
  const chain = leaves(root);
  let leafIdx = chain.indexOf(path.at(-1)!);
  const indexPath = path.map((n) => n.id);
  const matches: number[] = [];
  for (;;) {
    const leaf = chain[leafIdx];
    for (const k of leaf.keys) if (k >= lo && k <= hi) matches.push(k);
    // Each leaf knows its upper bound (the separator to its right, which is the next leaf's first
    // key here since nothing is deleted; PostgreSQL stores it as the page's "high key"). The scan
    // moves on only if the next leaf can hold keys <= hi.
    const next = chain[leafIdx + 1];
    if (next === undefined || next.keys[0] > hi) break;
    leafIdx++;
    indexPath.push(chain[leafIdx].id);
  }
  const heapPages = new Set(matches.map((k) => heapPageOf(keys.indexOf(k)))).size;
  const indexPages = indexPath.length + heapPages;
  const scanPages = tablePages(keys.length);
  const indexCost = indexPages * RANDOM_PAGE_COST;
  const scanCost = scanPages * SEQ_PAGE_COST;
  return {
    kind: lo === hi ? "point" : "range",
    lo,
    hi,
    indexPath,
    matches,
    heapPages,
    indexPages,
    scanPages,
    indexCost,
    scanCost,
    plan: indexCost < scanCost ? "Index Scan" : "Seq Scan",
  };
}

export type InsertResult = {
  key: number;
  /** The path the new key took, in the tree after the insert. */
  indexPath: string[];
  splits: number;
  rootSplit: boolean;
  /** Pages written per index: the leaf, plus two more per split (the new sibling and the parent). */
  pagesPerIndex: number;
  indexCount: number;
  /** 1 table page + every index's pages. */
  totalPages: number;
};

/**
 * What inserting the last key of `keys` cost. Every index on the table holds one entry per row, so
 * each pays roughly the same; the sim assumes they all have this tree's depth and splits.
 */
export function insertCost(keys: readonly number[], order: number, indexCount: number): InsertResult {
  const key = keys.at(-1)!;
  const before = buildTree(keys.slice(0, -1), order);
  const { root, stats } = insertKey(before, key, order);
  assignIds(root);
  const pagesPerIndex = 1 + 2 * stats.splits;
  return {
    key,
    indexPath: pathTo(root, key).map((n) => n.id),
    splits: stats.splits,
    rootSplit: stats.rootSplit,
    pagesPerIndex,
    indexCount,
    totalPages: 1 + indexCount * pagesPerIndex,
  };
}

// ---------------------------------------------------------------------------------------------
// Keys

/** A small seeded generator (mulberry32), so "random" keys are the same on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `count` new distinct keys not already in `existing`, drawn from the seeded generator. */
export function randomKeys(existing: readonly number[], count: number, seed: number): number[] {
  const next = rng(seed);
  const taken = new Set(existing);
  const out: number[] = [];
  const free = KEY_MAX - KEY_MIN + 1 - taken.size;
  while (out.length < Math.min(count, free)) {
    const k = KEY_MIN + Math.floor(next() * (KEY_MAX - KEY_MIN + 1));
    if (!taken.has(k)) {
      taken.add(k);
      out.push(k);
    }
  }
  return out;
}

/** The sim’s starting table: 30 keys in a fixed random order. */
export const INITIAL_KEYS: readonly number[] = randomKeys([], 30, 7);

// ---------------------------------------------------------------------------------------------
// The LSM-tree walk-through

/** Bits in each SSTable's Bloom filter, and the hash functions it uses. Illustratively small. */
export const BLOOM_BITS = 16;
export const BLOOM_HASHES = 2;
/** Entries the memtable holds before it is flushed. */
export const MEMTABLE_LIMIT = 3;
/** Size-tiered: this many SSTables trigger a merge into one. */
export const COMPACT_AT = 3;

/** Two cheap, different hashes of a key into [0, BLOOM_BITS). Illustrative, deterministic. */
export function bloomPositions(key: number): number[] {
  return [(key * 7 + 3) % BLOOM_BITS, (key * 11 + 5) % BLOOM_BITS];
}

export function bloomFor(keys: readonly number[]): boolean[] {
  const bits = Array<boolean>(BLOOM_BITS).fill(false);
  for (const k of keys) for (const p of bloomPositions(k)) bits[p] = true;
  return bits;
}

/** "maybe" only if every position is set; any clear bit means definitely absent. */
export const bloomMightContain = (bits: readonly boolean[], key: number): boolean => bloomPositions(key).every((p) => bits[p]);

/** A value, or null for a tombstone (a delete marker). */
export type LsmEntry = { key: number; value: string | null };
export type SSTable = { id: number; entries: LsmEntry[]; bloom: boolean[] };

export type ReadStep = { where: string; bloom?: "no" | "maybe"; read: boolean; found?: LsmEntry };
export type LsmRead = { key: number; steps: ReadStep[]; result: string; sstablesRead: number };

export type LsmFrame = {
  title: string;
  detail: string;
  wal: LsmEntry[];
  memtable: LsmEntry[];
  sstables: SSTable[];
  /** Ids of SSTables created or merged in this step, to highlight. */
  fresh: number[];
  read?: LsmRead;
  /** Entries the user wrote so far, and entries written to disk (WAL + flushes + compaction output). */
  userWrites: number;
  diskWrites: number;
};

export type LsmOp =
  | { type: "put"; key: number; value: string }
  | { type: "delete"; key: number }
  | { type: "get"; key: number };

/**
 * The page's script: two flushes, reads across two SSTables (a newer value shadowing an older one, a
 * tombstone, a Bloom filter skip, a Bloom false positive), a third flush that triggers compaction,
 * and a read after it.
 */
export const LSM_SCRIPT: LsmOp[] = [
  { type: "put", key: 12, value: "a" },
  { type: "put", key: 7, value: "b" },
  { type: "put", key: 30, value: "c" },
  { type: "put", key: 7, value: "b2" },
  { type: "delete", key: 12 },
  { type: "put", key: 18, value: "d" },
  { type: "get", key: 7 },
  { type: "get", key: 12 },
  { type: "get", key: 30 },
  { type: "get", key: 2 },
  { type: "put", key: 25, value: "e" },
  { type: "put", key: 3, value: "f" },
  { type: "put", key: 40, value: "g" },
  { type: "get", key: 12 },
];

const sortEntries = (entries: LsmEntry[]) => [...entries].sort((a, b) => a.key - b.key);
const show = (e: LsmEntry) => (e.value === null ? `${e.key}=✝` : `${e.key}=${e.value}`);

/** Newest-first lookup: memtable, then SSTables newest to oldest, skipping any whose filter says no. */
export function lsmGet(memtable: readonly LsmEntry[], sstables: readonly SSTable[], key: number): LsmRead {
  const steps: ReadStep[] = [];
  const done = (found: LsmEntry | undefined, sstablesRead: number): LsmRead => ({
    key,
    steps,
    sstablesRead,
    result: found === undefined || found.value === null ? (found ? "deleted (tombstone)" : "not found") : `found ${found.value}`,
  });
  const inMem = memtable.find((e) => e.key === key);
  steps.push({ where: "memtable", read: true, found: inMem });
  if (inMem) return done(inMem, 0);
  let sstablesRead = 0;
  for (const t of [...sstables].sort((a, b) => b.id - a.id)) {
    if (!bloomMightContain(t.bloom, key)) {
      steps.push({ where: `SSTable ${t.id}`, bloom: "no", read: false });
      continue;
    }
    sstablesRead++;
    const hit = t.entries.find((e) => e.key === key);
    steps.push({ where: `SSTable ${t.id}`, bloom: "maybe", read: true, found: hit });
    if (hit) return done(hit, sstablesRead);
  }
  return done(undefined, sstablesRead);
}

/** Merges SSTables: newest value per key wins, and tombstones are dropped (this merge is the bottom). */
export function compact(sstables: readonly SSTable[], id: number): SSTable {
  const latest = new Map<number, LsmEntry>();
  for (const t of [...sstables].sort((a, b) => a.id - b.id)) for (const e of t.entries) latest.set(e.key, e);
  const entries = sortEntries([...latest.values()].filter((e) => e.value !== null));
  return { id, entries, bloom: bloomFor(entries.map((e) => e.key)) };
}

/** Plays `ops` and returns one frame per visible step. Frame 0 is the empty store. */
export function lsmFrames(ops: readonly LsmOp[] = LSM_SCRIPT): LsmFrame[] {
  let wal: LsmEntry[] = [];
  let memtable: LsmEntry[] = [];
  let sstables: SSTable[] = [];
  let nextId = 1;
  let userWrites = 0;
  let diskWrites = 0;
  const frames: LsmFrame[] = [];
  const push = (title: string, detail: string, extra: Partial<LsmFrame> = {}) =>
    frames.push({ title, detail, wal: [...wal], memtable: [...memtable], sstables: [...sstables], fresh: [], userWrites, diskWrites, ...extra });

  push("Empty store", "Nothing written yet: an empty memtable in memory, an empty WAL on disk, no SSTables.");
  for (const op of ops) {
    if (op.type === "get") {
      const read = lsmGet(memtable, sstables, op.key);
      push(`get(${op.key})`, `Checked newest first: ${read.result}, after reading ${read.sstablesRead} SSTable${read.sstablesRead === 1 ? "" : "s"}.`, { read });
      continue;
    }
    const entry: LsmEntry = { key: op.key, value: op.type === "put" ? op.value : null };
    userWrites++;
    diskWrites++;
    const replacing = memtable.some((e) => e.key === entry.key);
    wal = [...wal, entry];
    memtable = sortEntries([...memtable.filter((e) => e.key !== entry.key), entry]);
    const verb = op.type === "put" ? `put(${op.key}, ${op.value})` : `delete(${op.key})`;
    push(
      verb,
      op.type === "put"
        ? `Appended to the WAL (sequential), then placed in the sorted memtable${replacing ? ", replacing the older value there" : ""}.`
        : "A delete is a write too: a tombstone goes to the WAL and the memtable; nothing on disk is touched.",
    );
    if (memtable.length >= MEMTABLE_LIMIT) {
      const table: SSTable = { id: nextId++, entries: memtable, bloom: bloomFor(memtable.map((e) => e.key)) };
      diskWrites += table.entries.length;
      sstables = [...sstables, table];
      memtable = [];
      wal = [];
      push(
        `Flush → SSTable ${table.id}`,
        `The memtable reached ${MEMTABLE_LIMIT} entries, so it was written out once, already sorted, as an immutable SSTable with its own Bloom filter. Its WAL is no longer needed.`,
        { fresh: [table.id] },
      );
      if (sstables.length >= COMPACT_AT) {
        const merged = compact(sstables, nextId++);
        diskWrites += merged.entries.length;
        const before = sstables.reduce((n, t) => n + t.entries.length, 0);
        sstables = [merged];
        push(
          `Compaction → SSTable ${merged.id}`,
          `${COMPACT_AT} SSTables were merged into one: ${before} entries in, ${merged.entries.length} out. Older versions and the tombstone were dropped, and the inputs deleted.`,
          { fresh: [merged.id] },
        );
      }
    }
  }
  return frames;
}

export const entryLabel = show;

/** Disk writes per user write so far: the LSM-tree's write amplification in this script. */
export const writeAmplification = (f: Pick<LsmFrame, "userWrites" | "diskWrites">): number =>
  f.userWrites === 0 ? 0 : f.diskWrites / f.userWrites;
