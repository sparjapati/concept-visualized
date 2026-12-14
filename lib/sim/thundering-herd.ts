/**
 * Thundering herd / cache stampede: a fleet of app instances reading a few hot keys through a shared
 * cache in front of a database with a fixed connection pool. When the keys expire, every reader that
 * misses can rush the database at once. Each mitigation changes what a miss does. Also: a client
 * retry storm under fixed, exponential and jittered backoff.
 * Pure and deterministic: `runHerd(mitigation)` returns the whole run as time buckets.
 */
import { mulberry32 } from "./probabilistic-drop";

export const MITIGATIONS = ["none", "sync-per-jvm", "distributed-lock", "stale-while-revalidate", "jittered-ttl", "early-expiry", "background-refresh"] as const;
export type Mitigation = (typeof MITIGATIONS)[number];

export const KEYS = 8;
export const INSTANCES = 4;
export const RATE_PER_SEC = 64;
/** Shorter than the usual 60 s so a run shows two expiries in under a minute. */
export const TTL_SEC = 20;
export const JITTER_SEC = 4;
/** How long one regeneration query holds a database connection. */
export const QUERY_SEC = 1;
export const POOL = 20;
/** A request that has waited this long for its value gives up. */
export const CLIENT_TIMEOUT_SEC = 2;
/** Background refresh re-loads each hot key this long before it would expire. */
export const REFRESH_LEAD_SEC = 2;
export const DURATION_SEC = 46;
export const BUCKET_SEC = 0.5;
const TICK_SEC = 0.05;
const SEED = 11;

/** The database can finish at most this many queries a second. */
export const DB_CAPACITY_PER_SEC = POOL / QUERY_SEC;

export type Bucket = {
  /** Start of the bucket, in seconds. */
  t: number;
  /** Queries sent to the database in this bucket (started or queued). */
  queries: number;
  /** Requests that gave up waiting in this bucket. */
  failed: number;
  /** Requests answered in this bucket: from the cache, stale, or after waiting for a load. */
  hits: number;
  stale: number;
  waited: number;
  /** Most queries waiting for a connection during this bucket. */
  queue: number;
};

export type HerdTotals = {
  requests: number;
  hits: number;
  /** Served an expired value while one refresh ran. */
  stale: number;
  /** Waited for a load and got the value in time. */
  waited: number;
  failed: number;
  queries: number;
  /** Most queries waiting for a connection at one moment. */
  peakQueue: number;
};

export type HerdRun = { buckets: Bucket[]; totals: HerdTotals; expiries: number[] };

type Query = { key: number; waiters: { deadline: number }[]; background: boolean; doneAt?: number };

/** A whole run of one mitigation, in BUCKET_SEC buckets. */
export function runHerd(mitigation: Mitigation): HerdRun {
  const rand = mulberry32(SEED);
  const ttl = () => (mitigation === "jittered-ttl" ? TTL_SEC + (rand() * 2 - 1) * JITTER_SEC : TTL_SEC);
  // Warmed together at t = 0, as a batch usually is; only jitter spreads the first expiry.
  const expires = Array.from({ length: KEYS }, () => ttl());
  const firstExpiries = [...expires];
  const keepsStale = mitigation === "stale-while-revalidate";

  const queue: Query[] = [];
  const running: Query[] = [];
  /** In-flight loads, keyed by key (fleet-wide lock) or instance + key (one lock per JVM). */
  const inflight = new Map<string, Query>();
  const lockKey = (key: number, instance: number) => (mitigation === "sync-per-jvm" ? `${instance}:${key}` : `${key}`);
  const refreshing = new Set<number>();

  const totals: HerdTotals = { requests: 0, hits: 0, stale: 0, waited: 0, failed: 0, queries: 0, peakQueue: 0 };
  const buckets: Bucket[] = Array.from({ length: Math.round(DURATION_SEC / BUCKET_SEC) }, (_, i) => ({ t: i * BUCKET_SEC, queries: 0, failed: 0, hits: 0, stale: 0, waited: 0, queue: 0 }));
  const bucketAt = (t: number) => buckets[Math.min(buckets.length - 1, Math.floor(t / BUCKET_SEC + 1e-9))];

  const send = (q: Query, t: number) => {
    totals.queries++;
    bucketAt(t).queries++;
    queue.push(q);
  };
  const forget = (q: Query) => {
    for (const [k, v] of inflight) if (v === q) inflight.delete(k);
    refreshing.delete(q.key);
  };

  let request = 0;
  const ticks = Math.round(DURATION_SEC / TICK_SEC);
  for (let tick = 0; tick < ticks; tick++) {
    const t = tick * TICK_SEC;

    // Finished queries fill the cache and answer whoever is still waiting.
    for (const q of running.filter((r) => r.doneAt! <= t + 1e-9)) {
      running.splice(running.indexOf(q), 1);
      expires[q.key] = t + ttl();
      const answered = q.waiters.filter((w) => w.deadline >= t).length;
      totals.waited += answered;
      bucketAt(t).waited += answered;
      forget(q);
    }
    // Waiters past their deadline give up; a queued query nobody waits for any more is dropped.
    for (const q of [...queue, ...running]) {
      const gaveUp = q.waiters.filter((w) => w.deadline < t);
      if (gaveUp.length === 0) continue;
      totals.failed += gaveUp.length;
      bucketAt(t).failed += gaveUp.length;
      q.waiters = q.waiters.filter((w) => w.deadline >= t);
      if (q.waiters.length === 0 && !q.background && queue.includes(q)) {
        queue.splice(queue.indexOf(q), 1);
        forget(q);
      }
    }

    // A scheduled job re-loads each hot key shortly before it would expire.
    if (mitigation === "background-refresh") {
      for (let k = 0; k < KEYS; k++) {
        if (!refreshing.has(k) && expires[k] - t <= REFRESH_LEAD_SEC) {
          refreshing.add(k);
          send({ key: k, waiters: [], background: true }, t);
        }
      }
    }

    // This tick's requests, spread evenly over keys and instances.
    const arrivals = Math.round((tick + 1) * RATE_PER_SEC * TICK_SEC) - Math.round(tick * RATE_PER_SEC * TICK_SEC);
    for (let a = 0; a < arrivals; a++, request++) {
      totals.requests++;
      const key = request % KEYS;
      const instance = Math.floor(request / KEYS) % INSTANCES;
      const remaining = expires[key] - t;

      if (remaining > 0) {
        totals.hits++;
        bucketAt(t).hits++;
        // XFetch: refresh early, with a probability that rises as expiry nears.
        if (mitigation === "early-expiry" && !refreshing.has(key) && -QUERY_SEC * Math.log(rand()) >= remaining) {
          refreshing.add(key);
          send({ key, waiters: [], background: true }, t);
        }
        continue;
      }
      if (keepsStale) {
        totals.stale++;
        bucketAt(t).stale++;
        if (!refreshing.has(key)) {
          refreshing.add(key);
          send({ key, waiters: [], background: true }, t);
        }
        continue;
      }
      const waiter = { deadline: t + CLIENT_TIMEOUT_SEC };
      const locks = mitigation === "sync-per-jvm" || mitigation === "distributed-lock";
      const held = locks ? inflight.get(lockKey(key, instance)) : undefined;
      if (held) {
        held.waiters.push(waiter);
        continue;
      }
      const q: Query = { key, waiters: [waiter], background: false };
      if (locks) inflight.set(lockKey(key, instance), q);
      send(q, t);
    }

    // Free connections take the oldest queued queries.
    while (running.length < POOL && queue.length > 0) {
      const q = queue.shift()!;
      q.doneAt = t + QUERY_SEC;
      running.push(q);
    }
    totals.peakQueue = Math.max(totals.peakQueue, queue.length);
    bucketAt(t).queue = Math.max(bucketAt(t).queue, queue.length);
  }

  return { buckets, totals, expiries: firstExpiries };
}

// ——— Retry storms ———

export const RETRY_POLICIES = ["fixed", "exponential", "exponential-jitter"] as const;
export type RetryPolicy = (typeof RETRY_POLICIES)[number];

export const RETRY_CLIENTS = 200;
export const RETRY_BASE_SEC = 1;
export const RETRY_ATTEMPTS = 4;
export const RETRY_WINDOW_SEC = 16;
export const RETRY_BUCKET_SEC = 0.25;

/**
 * Every client's request fails at t = 0 and each retries RETRY_ATTEMPTS times. Fixed backoff waits
 * RETRY_BASE_SEC each time; exponential doubles it; full jitter waits a random time up to that.
 * Returns retries per bucket.
 */
export function retryHistogram(policy: RetryPolicy): number[] {
  const rand = mulberry32(SEED);
  const buckets = Array<number>(Math.round(RETRY_WINDOW_SEC / RETRY_BUCKET_SEC)).fill(0);
  for (let c = 0; c < RETRY_CLIENTS; c++) {
    let t = 0;
    for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt++) {
      const cap = policy === "fixed" ? RETRY_BASE_SEC : RETRY_BASE_SEC * 2 ** attempt;
      t += policy === "exponential-jitter" ? rand() * cap : cap;
      const i = Math.floor(t / RETRY_BUCKET_SEC);
      if (i < buckets.length) buckets[i]++;
    }
  }
  return buckets;
}

// ——— Stampede vs avalanche ———
// A wider cache: many keys, one of them hot, in front of a smaller database. A stampede is the hot
// key expiring; an avalanche is every key expiring together (a batch warmed with one TTL) or the
// whole cache tier going away (a restart with nothing persisted). Each fix changes what a miss does,
// or whether the keys go cold at all. All numbers are illustrative.

export const COLD_SCENARIOS = ["stampede", "batch-ttl", "restart"] as const;
export type ColdScenario = (typeof COLD_SCENARIOS)[number];

export const COLD_FIXES = ["none", "single-flight", "serve-stale", "ttl-jitter", "warm-replica"] as const;
export type ColdFix = (typeof COLD_FIXES)[number];

export const COLD_KEYS = 60;
export const COLD_RATE_PER_SEC = 160;
/** Every HOT_EVERY-th request is for key 0, the hot key; the rest go round the other keys. */
export const COLD_HOT_EVERY = 4;
export const COLD_POOL = 10;
export const COLD_QUERY_SEC = 0.5;
export const COLD_DB_CAPACITY_PER_SEC = COLD_POOL / COLD_QUERY_SEC;
export const COLD_TIMEOUT_SEC = 2;
/** When the hot key expires, the batch expires, or the cache restarts. */
export const COLD_EVENT_SEC = 6;
/** With jitter, the batch's TTL is spread this far either side of COLD_EVENT_SEC. */
export const COLD_JITTER_SEC = 5;
export const COLD_DURATION_SEC = 14;
export const COLD_BUCKET_SEC = 0.25;
/** A reloaded key outlives the run, so each key goes cold at most once. */
const COLD_RELOAD_TTL_SEC = 60;
const COLD_NEVER = 1e9;

export type KeyState = "cached" | "stale" | "cold";

export type ColdBucket = {
  t: number;
  queries: number;
  /** The different keys (query shapes) the database was asked for in this bucket. */
  queried: number[];
  failed: number;
  hits: number;
  stale: number;
  waited: number;
  queue: number;
  /** Every key's state at the end of the bucket. */
  keys: KeyState[];
};

export type ColdTotals = {
  requests: number;
  hits: number;
  stale: number;
  waited: number;
  failed: number;
  queries: number;
  /** Different keys the database was asked for over the whole run. */
  distinctKeys: number;
  peakPerSec: number;
  peakQueue: number;
};

export type ColdRun = { buckets: ColdBucket[]; totals: ColdTotals };

/** One scenario under one fix, in COLD_BUCKET_SEC buckets. */
export function runColdCache(scenario: ColdScenario, fix: ColdFix): ColdRun {
  const rand = mulberry32(SEED);
  const eventTtl = () => (fix === "ttl-jitter" ? COLD_EVENT_SEC + (rand() * 2 - 1) * COLD_JITTER_SEC : COLD_EVENT_SEC);
  // Which keys expire at the event: the hot key alone, or the whole batch. A restart empties the
  // cache instead, unless a warm replica takes over with the same keys.
  const expires = Array.from({ length: COLD_KEYS }, (_, k) => (scenario === "batch-ttl" || (scenario === "stampede" && k === 0) ? eventTtl() : COLD_NEVER));
  const hasValue = Array<boolean>(COLD_KEYS).fill(true);
  const flushes = scenario === "restart" && fix !== "warm-replica";
  let flushed = false;

  const queue: Query[] = [];
  const running: Query[] = [];
  const inflight = new Map<number, Query>();
  const refreshing = new Set<number>();
  const queried = new Set<number>();

  const totals: ColdTotals = { requests: 0, hits: 0, stale: 0, waited: 0, failed: 0, queries: 0, distinctKeys: 0, peakPerSec: 0, peakQueue: 0 };
  const bucketKeys = new Map<ColdBucket, Set<number>>();
  const buckets: ColdBucket[] = Array.from({ length: Math.round(COLD_DURATION_SEC / COLD_BUCKET_SEC) }, (_, i) => ({
    t: i * COLD_BUCKET_SEC,
    queries: 0,
    queried: [],
    failed: 0,
    hits: 0,
    stale: 0,
    waited: 0,
    queue: 0,
    keys: [],
  }));
  const bucketAt = (t: number) => buckets[Math.min(buckets.length - 1, Math.floor(t / COLD_BUCKET_SEC + 1e-9))];

  const send = (q: Query, t: number) => {
    const b = bucketAt(t);
    totals.queries++;
    b.queries++;
    queried.add(q.key);
    if (!bucketKeys.has(b)) bucketKeys.set(b, new Set());
    bucketKeys.get(b)!.add(q.key);
    queue.push(q);
  };
  const forget = (q: Query) => {
    if (inflight.get(q.key) === q) inflight.delete(q.key);
    if (q.background) refreshing.delete(q.key);
  };

  let request = 0;
  let other = 0;
  const ticks = Math.round(COLD_DURATION_SEC / TICK_SEC);
  for (let tick = 0; tick < ticks; tick++) {
    const t = tick * TICK_SEC;

    if (flushes && !flushed && t >= COLD_EVENT_SEC - 1e-9) {
      flushed = true;
      hasValue.fill(false);
    }

    for (const q of running.filter((r) => r.doneAt! <= t + 1e-9)) {
      running.splice(running.indexOf(q), 1);
      hasValue[q.key] = true;
      expires[q.key] = t + COLD_RELOAD_TTL_SEC;
      const answered = q.waiters.filter((w) => w.deadline >= t).length;
      totals.waited += answered;
      bucketAt(t).waited += answered;
      forget(q);
    }
    for (const q of [...queue, ...running]) {
      const gaveUp = q.waiters.filter((w) => w.deadline < t);
      if (gaveUp.length === 0) continue;
      totals.failed += gaveUp.length;
      bucketAt(t).failed += gaveUp.length;
      q.waiters = q.waiters.filter((w) => w.deadline >= t);
      if (q.waiters.length === 0 && !q.background && queue.includes(q)) {
        queue.splice(queue.indexOf(q), 1);
        forget(q);
      }
    }

    const arrivals = Math.round((tick + 1) * COLD_RATE_PER_SEC * TICK_SEC) - Math.round(tick * COLD_RATE_PER_SEC * TICK_SEC);
    for (let a = 0; a < arrivals; a++, request++) {
      totals.requests++;
      const key = request % COLD_HOT_EVERY === 0 ? 0 : 1 + (other++ % (COLD_KEYS - 1));
      const b = bucketAt(t);

      if (hasValue[key] && expires[key] > t) {
        totals.hits++;
        b.hits++;
        continue;
      }
      // An expired value is still there to serve; a flushed cache has nothing to serve.
      if (hasValue[key] && fix === "serve-stale") {
        totals.stale++;
        b.stale++;
        if (!refreshing.has(key)) {
          refreshing.add(key);
          send({ key, waiters: [], background: true }, t);
        }
        continue;
      }
      const waiter = { deadline: t + COLD_TIMEOUT_SEC };
      const held = fix === "single-flight" ? inflight.get(key) : undefined;
      if (held) {
        held.waiters.push(waiter);
        continue;
      }
      const q: Query = { key, waiters: [waiter], background: false };
      if (fix === "single-flight") inflight.set(key, q);
      send(q, t);
    }

    while (running.length < COLD_POOL && queue.length > 0) {
      const q = queue.shift()!;
      q.doneAt = t + COLD_QUERY_SEC;
      running.push(q);
    }
    const b = bucketAt(t);
    totals.peakQueue = Math.max(totals.peakQueue, queue.length);
    b.queue = Math.max(b.queue, queue.length);
    b.keys = hasValue.map((v, k): KeyState => (!v ? "cold" : expires[k] > t ? "cached" : fix === "serve-stale" ? "stale" : "cold"));
  }

  for (const b of buckets) b.queried = [...(bucketKeys.get(b) ?? [])].sort((a, z) => a - z);
  totals.distinctKeys = queried.size;
  totals.peakPerSec = Math.max(...buckets.map((b) => b.queries)) / COLD_BUCKET_SEC;
  return { buckets, totals };
}
