/**
 * Caching fundamentals: one key moving through a cache in front of a database under each read/write
 * pattern (a short scripted run of frames), the eviction policies on a fixed access sequence, and
 * how each invalidation strategy decides whether a read is fresh, stale or a miss.
 * Pure: the page steps through the frames these functions return.
 */

export const PATTERNS = ["cache-aside", "read-through", "write-through", "write-behind", "write-around"] as const;
export type Pattern = (typeof PATTERNS)[number];

export type Actor = "app" | "cache" | "db" | "background";
export type Hop = { from: Actor; to: Actor; label: string; tone?: "hit" | "miss" | "lost" };
export type Entry = { key: string; value: string };
export type Tone = "success" | "failure" | "side";

export type CacheFrame = {
  /** The operation the app is doing, e.g. "read user:5"; null for the setup frame. */
  op: string | null;
  caption: string;
  /** The hops this step makes, in order. */
  hops: Hop[];
  cache: Entry[];
  db: Entry[];
  /** Writes accepted by the cache but not yet in the database (write-behind only). */
  pending: Entry[];
  /** Round trips so far, to the cache and to the database. */
  trips: { cache: number; db: number };
  /** Keys this step changed, so the visual can flash them. */
  changed: { cache: string[]; db: string[] };
  outcome: { tone: Tone; text: string } | null;
};

const KEY = "user:5";

/** Records a run one step at a time, each step starting from the state the last one left. */
class Run {
  private cache = new Map<string, string>();
  private db = new Map<string, string>();
  private pending = new Map<string, string>();
  private trips = { cache: 0, db: 0 };
  readonly frames: CacheFrame[] = [];

  constructor(caption: string, init: { cache?: Entry[]; db?: Entry[] }) {
    init.cache?.forEach((e) => this.cache.set(e.key, e.value));
    init.db?.forEach((e) => this.db.set(e.key, e.value));
    this.push(null, caption, [], { cache: [], db: [] }, null);
  }

  cacheGet(key: string): string | undefined {
    this.trips.cache++;
    return this.cache.get(key);
  }
  cacheSet(key: string, value: string) {
    this.trips.cache++;
    this.cache.set(key, value);
  }
  cacheDelete(key: string) {
    this.trips.cache++;
    this.cache.delete(key);
  }
  dbGet(key: string): string | undefined {
    this.trips.db++;
    return this.db.get(key);
  }
  dbSet(key: string, value: string) {
    this.trips.db++;
    this.db.set(key, value);
  }
  queue(key: string, value: string) {
    this.pending.set(key, value);
  }
  flush() {
    for (const [k, v] of this.pending) this.dbSet(k, v);
    this.pending.clear();
  }
  /** A crash: the deferred writes and the in-memory cache are gone; the database keeps what it had. */
  crash(): Entry[] {
    const lost = [...this.pending].map(([key, value]) => ({ key, value }));
    this.pending.clear();
    this.cache.clear();
    return lost;
  }

  push(
    op: string | null,
    caption: string,
    hops: Hop[],
    changed: { cache: string[]; db: string[] },
    outcome: CacheFrame["outcome"],
  ) {
    const entries = (m: Map<string, string>) => [...m].map(([key, value]) => ({ key, value }));
    this.frames.push({
      op,
      caption,
      hops,
      cache: entries(this.cache),
      db: entries(this.db),
      pending: entries(this.pending),
      trips: { ...this.trips },
      changed,
      outcome,
    });
  }
}

const none = { cache: [] as string[], db: [] as string[] };

/** A lazy read where the app owns the fallback (cache-aside) or the cache does (read-through). */
function lazyRead(run: Run, owner: "app" | "cache", note: string) {
  const op = `read ${KEY}`;
  const cached = run.cacheGet(KEY);
  if (cached !== undefined) {
    run.push(op, `Hit: ${cached} comes straight from the cache. ${note}`, [{ from: "app", to: "cache", label: `get → ${cached}`, tone: "hit" }], none, null);
    return;
  }
  const value = run.dbGet(KEY)!;
  run.cacheSet(KEY, value);
  const hops: Hop[] =
    owner === "app"
      ? [
          { from: "app", to: "cache", label: "get → miss", tone: "miss" },
          { from: "app", to: "db", label: `select → ${value}` },
          { from: "app", to: "cache", label: `put ${value}` },
        ]
      : [
          { from: "app", to: "cache", label: "get", tone: "miss" },
          { from: "cache", to: "db", label: `load → ${value}` },
          { from: "cache", to: "app", label: value },
        ];
  run.push(op, note, hops, { cache: [KEY], db: [] }, null);
}

function cacheAside(): CacheFrame[] {
  const run = new Run("The app reads one user. The cache starts empty; the database has version v1.", { db: [{ key: KEY, value: "v1" }] });
  lazyRead(run, "app", "Miss: the app itself checks the cache, reads the database, and puts the row in the cache for next time.");
  lazyRead(run, "app", "The database isn’t touched.");
  run.dbSet(KEY, "v2");
  run.cacheDelete(KEY);
  run.push(
    `write ${KEY} = v2`,
    "A write updates the database and deletes the cached copy (explicit invalidation), so no one reads the old v1.",
    [
      { from: "app", to: "db", label: "update → v2" },
      { from: "app", to: "cache", label: "delete" },
    ],
    { cache: [KEY], db: [KEY] },
    null,
  );
  lazyRead(run, "app", "Miss again: the first read after a write is a slow one, then the cache holds v2.");
  const last = run.frames.at(-1)!;
  last.outcome = { tone: "success", text: "Simple, and the most common. The cost: the first read of any key, and the first after each write, goes to the database." };
  return run.frames;
}

function readThrough(): CacheFrame[] {
  const run = new Run("The same reads, but the app only ever talks to the cache. The cache knows how to load from the database.", {
    db: [{ key: KEY, value: "v1" }],
  });
  lazyRead(run, "cache", "Miss: the cache itself loads the row from the database, keeps it and returns it. The app never sees the database.");
  lazyRead(run, "cache", "The loading logic lives in one place, not in every caller.");
  run.dbSet(KEY, "v2");
  run.cacheDelete(KEY);
  run.push(
    `write ${KEY} = v2`,
    "A write updates the database and evicts the entry, as @CacheEvict does.",
    [
      { from: "app", to: "db", label: "update → v2" },
      { from: "app", to: "cache", label: "evict" },
    ],
    { cache: [KEY], db: [KEY] },
    null,
  );
  lazyRead(run, "cache", "The next read reloads v2 through the cache.");
  run.frames.at(-1)!.outcome = {
    tone: "success",
    text: "Same trips as cache-aside; the difference is who owns the fallback. Here it’s the cache (Guava LoadingCache, Spring @Cacheable).",
  };
  return run.frames;
}

function writeThrough(): CacheFrame[] {
  const warm = [{ key: KEY, value: "v1" }];
  const run = new Run("The cache already holds v1, the same as the database.", { cache: warm, db: warm });
  run.dbSet(KEY, "v2");
  run.cacheSet(KEY, "v2");
  run.push(
    `write ${KEY} = v2`,
    "The write goes to the database and the cache, synchronously, before the call returns. Every write pays for two systems.",
    [
      { from: "app", to: "db", label: "update → v2" },
      { from: "app", to: "cache", label: "put v2" },
    ],
    { cache: [KEY], db: [KEY] },
    null,
  );
  lazyRead(run, "app", "The very next read is a hit, and it’s already v2.");
  run.frames.at(-1)!.outcome = { tone: "success", text: "The cache and the database never diverge. The price is write latency: two writes on every update." };
  return run.frames;
}

function writeBehind(): CacheFrame[] {
  const warm = [{ key: KEY, value: "v1" }];
  const run = new Run("The cache holds v1, the same as the database.", { cache: warm, db: warm });
  run.cacheSet(KEY, "v2");
  run.queue(KEY, "v2");
  run.push(
    `write ${KEY} = v2`,
    "The write lands in the cache and the call returns at once. The database write is queued for later.",
    [{ from: "app", to: "cache", label: "put v2 (returns)" }],
    { cache: [KEY], db: [] },
    null,
  );
  lazyRead(run, "app", "Reads see v2 from the cache, though the database still says v1.");
  run.flush();
  run.push(null, "A background flush writes the queued v2 to the database, batched with any others.", [{ from: "background", to: "db", label: "flush v2" }], { cache: [], db: [KEY] }, null);
  run.cacheSet(KEY, "v3");
  run.queue(KEY, "v3");
  run.push(`write ${KEY} = v3`, "Another write: fast again, queued again.", [{ from: "app", to: "cache", label: "put v3 (returns)" }], { cache: [KEY], db: [] }, null);
  const lost = run.crash();
  run.push(
    "crash",
    "The process crashes before the next flush. The queued write and the in-memory cache are gone; the database still says v2.",
    [{ from: "background", to: "db", label: `flush ${lost.map((e) => e.value).join(", ")}: never runs`, tone: "lost" }],
    none, // the crash emptied the cache, so there's nothing left to outline
    { tone: "failure", text: `Write ${lost.map((e) => e.value).join(", ")} is lost, though the app was told it succeeded. Write-behind buys write latency with this risk.` },
  );
  return run.frames;
}

function writeAround(): CacheFrame[] {
  const run = new Run("A bulk import writes three users. The cache is empty.", {});
  const imported = ["user:1", "user:2", "user:3"];
  imported.forEach((k) => run.dbSet(k, "v1"));
  run.push(
    "bulk import",
    "Writes go straight to the database and skip the cache entirely.",
    imported.map((k) => ({ from: "app" as const, to: "db" as const, label: `insert ${k}` })),
    { cache: [], db: imported },
    null,
  );
  const op = "read user:2";
  run.cacheGet("user:2");
  const value = run.dbGet("user:2")!;
  run.cacheSet("user:2", value);
  run.push(
    op,
    "Later, someone reads user:2. It misses and is cached on the way back, as in cache-aside.",
    [
      { from: "app", to: "cache", label: "get → miss", tone: "miss" },
      { from: "app", to: "db", label: `select → ${value}` },
      { from: "app", to: "cache", label: `put ${value}` },
    ],
    { cache: ["user:2"], db: [] },
    { tone: "success", text: "Only what is actually read takes up cache space; user:1 and user:3 never do. The cost: the first read of fresh data is a miss." },
  );
  return run.frames;
}

const BUILDERS: Record<Pattern, () => CacheFrame[]> = {
  "cache-aside": cacheAside,
  "read-through": readThrough,
  "write-through": writeThrough,
  "write-behind": writeBehind,
  "write-around": writeAround,
};

/** Every frame of one pattern's run; frame 0 is the setup. */
export function patternFrames(pattern: Pattern): CacheFrame[] {
  return BUILDERS[pattern]();
}

// ——— Eviction ———

export const EVICTION_POLICIES = ["lru", "lfu", "fifo"] as const;
export type EvictionPolicy = (typeof EVICTION_POLICIES)[number];

export const EVICTION_CAPACITY = 3;
/** A hot key A, read again and again, with a one-off scan of E, F, G near the end. */
export const EVICTION_TRACE = ["A", "B", "C", "A", "D", "A", "E", "F", "G", "A"];

export type Slot = { key: string; lastUsed: number; uses: number; inserted: number };
export type EvictionStep = { key: string; hit: boolean; evicted: string | null; slots: Slot[]; hits: number };

/** Runs the trace through a cache of EVICTION_CAPACITY slots under one policy. */
export function simulateEviction(policy: EvictionPolicy, trace = EVICTION_TRACE, capacity = EVICTION_CAPACITY): EvictionStep[] {
  let slots: Slot[] = [];
  let hits = 0;
  return trace.map((key, t) => {
    const found = slots.find((s) => s.key === key);
    let evicted: string | null = null;
    if (found) {
      hits++;
      slots = slots.map((s) => (s.key === key ? { ...s, lastUsed: t, uses: s.uses + 1 } : s));
    } else {
      if (slots.length >= capacity) {
        const victim = [...slots].sort((a, b) => {
          if (policy === "lru") return a.lastUsed - b.lastUsed;
          if (policy === "fifo") return a.inserted - b.inserted;
          return a.uses - b.uses || a.lastUsed - b.lastUsed; // LFU, ties to the least recent
        })[0];
        evicted = victim.key;
      }
      // The new key takes the evicted key's slot, so slots keep their places.
      const added = { key, lastUsed: t, uses: 1, inserted: t };
      const at = evicted === null ? -1 : slots.findIndex((s) => s.key === evicted);
      slots = at < 0 ? [...slots, added] : slots.map((s, i) => (i === at ? added : s));
    }
    return { key, hit: Boolean(found), evicted, slots, hits };
  });
}

// ——— Invalidation ———

export const INVALIDATIONS = ["ttl", "explicit", "versioned", "write-through"] as const;
export type Invalidation = (typeof INVALIDATIONS)[number];

export const TTL_SEC = 30;
export const TIMELINE_SEC = 60;
export const READ_EVERY_SEC = 5;
/** When the source of truth changes: v1 → v2, then v2 → v3. */
export const WRITES_AT_SEC = [12, 42];

export type ReadResult = "miss" | "fresh" | "stale";
export type TimelineRead = { t: number; result: ReadResult; served: string; key: string };

/** Reads of one key every few seconds while the database changes twice, under one invalidation strategy. */
export function invalidationTimeline(strategy: Invalidation): { reads: TimelineRead[]; orphaned: string[] } {
  let version = 1;
  let cached: { key: string; value: string; expires: number } | null = null;
  const orphaned: string[] = [];
  const keyOf = () => (strategy === "versioned" ? `user:5:v${version}` : "user:5");
  const reads: TimelineRead[] = [];
  let w = 0;

  for (let t = 0; t <= TIMELINE_SEC; t += READ_EVERY_SEC) {
    for (; w < WRITES_AT_SEC.length && WRITES_AT_SEC[w] <= t; w++) {
      version++;
      if (strategy === "explicit") cached = null;
      if (strategy === "write-through") cached = { key: keyOf(), value: `v${version}`, expires: Infinity };
      if (strategy === "versioned" && cached) orphaned.push(cached.key);
    }
    const truth = `v${version}`;
    const key = keyOf();
    const usable = cached && cached.key === key && cached.expires > t;
    if (usable) {
      reads.push({ t, result: cached!.value === truth ? "fresh" : "stale", served: cached!.value, key });
    } else {
      cached = { key, value: truth, expires: strategy === "ttl" ? t + TTL_SEC : Infinity };
      reads.push({ t, result: "miss", served: truth, key });
    }
  }
  return { reads, orphaned };
}
