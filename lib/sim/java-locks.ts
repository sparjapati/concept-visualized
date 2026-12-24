/**
 * Pure logic for the "Explicit Locks" page: R reader threads and W writer threads sharing data
 * behind one lock, run by a deterministic, seeded, discrete-time scheduler.
 *
 * Each thread loops: think (outside the lock) → acquire (or queue and park) → hold for the length
 * of its read or write → release. Every tick:
 *   1. holders, optimistic readers and thinkers advance; finished holders release
 *   2. threads woken last tick retry; one that lost to a barger parks again, keeping its place
 *   3. waits past the timeout give up (tryLock(timeout) mode only)
 *   4. if the lock is free for the head of the queue and nobody is already waking, the head is
 *      unparked (and, for a shared read, the readers right behind it); they retry next tick, so a
 *      hand-off to a parked thread leaves the lock idle for one tick (the wake-up latency)
 *   5. threads that finished thinking this tick try to acquire as newcomers
 *
 * The acquisition rules (`canAcquire`) follow the JDK 25 sources:
 *   synchronized         exclusive; no fairness guarantee (JLS), modelled as barging
 *   ReentrantLock        exclusive; non-fair barges when free, fair queues behind any waiter
 *                        (`hasQueuedPredecessors`)
 *   ReentrantReadWriteLock  readers share, a writer is exclusive. Non-fair: writers barge, a new
 *                        reader blocks only if the first queued thread is a writer
 *                        (`apparentlyFirstQueuedIsExclusive`). Fair: newcomers queue behind any
 *                        waiter. A thread holding the read lock never gets the write lock.
 *   StampedLock          readers try an optimistic read first (a stamp, no lock held), then
 *                        `validate`: it fails if a writer acquired since the stamp, and the reader
 *                        falls back to a read lock. Simplified from the JDK 25 fast paths: a
 *                        pessimistic read lock is granted whenever no writer holds the lock, a
 *                        write lock whenever nobody holds it.
 *
 * All timings are illustrative: one tick stands for 1 ms, and the read-write lock's extra
 * bookkeeping is modelled as one extra tick per acquisition.
 */

export const LOCKS = ["synchronized", "reentrant", "rrwl", "stamped"] as const;
export type LockKind = (typeof LOCKS)[number];
export type Mix = "read-heavy" | "balanced" | "write-heavy";
export type ReadLength = "short" | "long";

export type LockConfig = {
  lock: LockKind;
  /** Only ReentrantLock and ReentrantReadWriteLock take a fairness flag. */
  fair: boolean;
  readers: number;
  writers: number;
  mix: Mix;
  reads: ReadLength;
  /** Every acquisition is a tryLock(timeout): give up after `TIMING.timeoutTicks`. */
  timeout: boolean;
  /** ReentrantReadWriteLock only: R1 tries to take the write lock while still holding its read lock. */
  upgrade: boolean;
};

export const LIMITS = { readers: [1, 6], writers: [0, 3] } as const;

export const TIMING = {
  readTicks: { short: 2, long: 8 } as Record<ReadLength, number>,
  writeTicks: 4,
  /** Extra ticks per ReentrantReadWriteLock acquisition: its read-count bookkeeping (illustrative). */
  rwOverhead: 1,
  timeoutTicks: 12,
  readerThink: [2, 8] as const,
  writerThink: { "read-heavy": [30, 50], balanced: [10, 20], "write-heavy": [2, 6] } as Record<Mix, readonly [number, number]>,
};

export const DEFAULT_CONFIG: LockConfig = {
  lock: "synchronized",
  fair: false,
  readers: 4,
  writers: 2,
  mix: "balanced",
  reads: "long",
  timeout: false,
  upgrade: false,
};

export type Role = "reader" | "writer";
export type Mode = "read" | "write";
/**
 * think: outside the lock · wait: queued and parked · woken: unparked, retrying next tick ·
 * hold: holds the lock · optimistic: reading under a StampedLock stamp, holding nothing
 */
export type Phase = "think" | "wait" | "woken" | "hold" | "optimistic";

export type SimThread = {
  id: string;
  role: Role;
  phase: Phase;
  /** Ticks left in think, hold or optimistic. */
  left: number;
  /** The access it is waiting for or holding. */
  want: Mode;
  waitedSince: number | null;
  /** StampedLock: the version the optimistic read started at. */
  stamp: number;
  /** ReentrantReadWriteLock: waiting for the write lock while holding a read lock. */
  upgrading: boolean;
  /** StampedLock: this read is the fallback after a failed validate. */
  fallback: boolean;
};

export type Stats = {
  reads: number;
  writes: number;
  worstRead: number;
  worstWrite: number;
  timeouts: number;
  barges: number;
  optimisticOk: number;
  optimisticFail: number;
  pessimisticReads: number;
};

export type EventKind = "info" | "acquire" | "barge" | "timeout" | "validate" | "invalid" | "deadlock";
export type SimEvent = { kind: EventKind; text: string };
export type Outcome = "running" | "deadlock";

export type LockSim = {
  config: LockConfig;
  seed: number;
  rng: number;
  tick: number;
  threads: SimThread[];
  /** Thread ids, longest waiter first. */
  queue: string[];
  readHolders: string[];
  /** The exclusive holder: a writer, or any thread under synchronized / ReentrantLock. */
  writeHolder: string | null;
  /** StampedLock version: bumped by every write acquisition, so a stamp from before fails validate. */
  version: number;
  stats: Stats;
  outcome: Outcome;
  event: SimEvent;
};

/** mulberry32: a tiny seeded PRNG, so a seed always replays the same schedule. */
function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

const EMPTY_STATS: Stats = {
  reads: 0,
  writes: 0,
  worstRead: 0,
  worstWrite: 0,
  timeouts: 0,
  barges: 0,
  optimisticOk: 0,
  optimisticFail: 0,
  pessimisticReads: 0,
};

const isExclusiveOnly = (lock: LockKind) => lock === "synchronized" || lock === "reentrant";
const hasFairness = (lock: LockKind) => lock === "reentrant" || lock === "rrwl";
export const supportsFairness = hasFairness;
/** synchronized has no tryLock, so the timeout mode doesn't apply to it. */
export const supportsTimeout = (lock: LockKind) => lock !== "synchronized";

export function initialSim(config: LockConfig, seed: number): LockSim {
  let rng = seed >>> 0;
  const think = (role: Role) => {
    const [lo, hi] = role === "reader" ? TIMING.readerThink : TIMING.writerThink[config.mix];
    const r = nextRandom(rng);
    rng = r.state;
    return lo + Math.floor(r.value * (hi - lo + 1));
  };
  const make = (role: Role, i: number): SimThread => ({
    id: `${role === "reader" ? "R" : "W"}${i + 1}`,
    role,
    phase: "think",
    left: think(role),
    want: role === "reader" ? "read" : "write",
    waitedSince: null,
    stamp: 0,
    upgrading: false,
    fallback: false,
  });
  const threads = [
    ...Array.from({ length: config.readers }, (_, i) => make("reader", i)),
    ...Array.from({ length: config.writers }, (_, i) => make("writer", i)),
  ];
  return {
    config,
    seed,
    rng,
    tick: 0,
    threads,
    queue: [],
    readHolders: [],
    writeHolder: null,
    version: 0,
    stats: { ...EMPTY_STATS },
    outcome: "running",
    event: { kind: "info", text: "Every thread is thinking outside the lock. Press Play or Step." },
  };
}

/**
 * Whether `id` may take the lock in `mode` right now: as the head of the queue (just unparked) or
 * as a newcomer that hasn't queued yet.
 */
export function canAcquire(sim: LockSim, id: string, mode: Mode, asHead: boolean): boolean {
  const { lock, fair } = sim.config;
  const others = sim.queue.filter((q) => q !== id);
  const free = sim.writeHolder === null && sim.readHolders.length === 0;
  if (isExclusiveOnly(lock)) {
    if (!free) return false;
    if (asHead) return true;
    return lock === "reentrant" && fair ? others.length === 0 : true;
  }
  if (mode === "write") {
    if (!free) return false;
    if (asHead) return true;
    return lock === "rrwl" && fair ? others.length === 0 : true;
  }
  // A shared read.
  if (sim.writeHolder !== null) return false;
  if (asHead || lock === "stamped") return true;
  if (fair) return others.length === 0;
  const first = others[0];
  return first === undefined || threadById(sim, first).want !== "write";
}

function threadById(sim: LockSim, id: string): SimThread {
  const t = sim.threads.find((x) => x.id === id);
  if (!t) throw new Error(`unknown thread ${id}`);
  return t;
}

/** The java.lang.Thread.State a thread dump would show for this thread. */
export function javaState(sim: LockSim, t: SimThread): "RUNNABLE" | "BLOCKED" | "WAITING" | "TIMED_WAITING" {
  if (t.phase !== "wait") return "RUNNABLE";
  if (sim.config.lock === "synchronized") return "BLOCKED";
  return sim.config.timeout ? "TIMED_WAITING" : "WAITING";
}

function holdTicks(config: LockConfig, mode: Mode): number {
  const base = mode === "read" ? TIMING.readTicks[config.reads] : TIMING.writeTicks;
  return base + (config.lock === "rrwl" ? TIMING.rwOverhead : 0);
}

const upgraderId = (config: LockConfig) => (config.lock === "rrwl" && config.upgrade ? "R1" : null);

/** Advances the scheduler by one tick. */
export function step(prev: LockSim): LockSim {
  if (prev.outcome !== "running") return prev;
  const { config } = prev;
  const tick = prev.tick + 1;
  let rng = prev.rng;
  const random = () => {
    const r = nextRandom(rng);
    rng = r.state;
    return r.value;
  };
  const thinkTicks = (role: Role) => {
    const [lo, hi] = role === "reader" ? TIMING.readerThink : TIMING.writerThink[config.mix];
    return lo + Math.floor(random() * (hi - lo + 1));
  };

  const threads = new Map(prev.threads.map((t) => [t.id, { ...t }]));
  const sim: LockSim = {
    ...prev,
    tick,
    threads: prev.threads,
    queue: [...prev.queue],
    readHolders: [...prev.readHolders],
    stats: { ...prev.stats },
  };
  const stats = sim.stats;
  const events: SimEvent[] = [];
  const view = (): LockSim => ({ ...sim, threads: [...threads.values()] });
  const get = (id: string) => threads.get(id)!;

  const grant = (t: SimThread, mode: Mode) => {
    if (isExclusiveOnly(config.lock) || mode === "write") {
      sim.writeHolder = t.id;
      if (config.lock === "stamped") sim.version += 1;
    } else sim.readHolders.push(t.id);
    const waited = t.waitedSince === null ? 0 : tick - t.waitedSince;
    if (t.want === "read") stats.worstRead = Math.max(stats.worstRead, waited);
    else stats.worstWrite = Math.max(stats.worstWrite, waited);
    t.phase = "hold";
    t.left = holdTicks(config, mode);
    t.waitedSince = null;
    sim.queue = sim.queue.filter((q) => q !== t.id);
  };

  const enqueue = (t: SimThread, mode: Mode) => {
    t.phase = "wait";
    t.want = mode;
    t.waitedSince = tick;
    sim.queue.push(t.id);
  };

  const toThink = (t: SimThread) => {
    t.phase = "think";
    t.left = thinkTicks(t.role);
    t.want = t.role === "reader" ? "read" : "write";
    t.upgrading = false;
    t.fallback = false;
    t.waitedSince = null;
  };

  const arrivals: SimThread[] = [];

  // 1. Advance holders, optimistic readers and thinkers.
  for (const t of threads.values()) {
    if (t.phase === "hold") {
      t.left -= 1;
      if (t.left > 0) continue;
      if (sim.writeHolder === t.id) sim.writeHolder = null;
      if (t.want === "read" && t.role === "reader") {
        stats.reads += 1;
        if (config.lock === "stamped") stats.pessimisticReads += 1;
      } else stats.writes += 1;
      if (t.id === upgraderId(config) && t.want === "read") {
        // Still holding the read lock, R1 now asks for the write lock.
        t.upgrading = true;
        enqueue(t, "write");
        events.push({ kind: "info", text: "R1 finished reading and, still holding its read lock, calls writeLock(). It can never succeed." });
        continue;
      }
      sim.readHolders = sim.readHolders.filter((r) => r !== t.id);
      toThink(t);
    } else if (t.phase === "optimistic") {
      t.left -= 1;
      if (t.left > 0) continue;
      if (t.stamp === sim.version && sim.writeHolder === null) {
        stats.optimisticOk += 1;
        stats.reads += 1;
        events.push({ kind: "validate", text: `${t.id}: validate(stamp) is true; no writer got in, so its copied values are a consistent snapshot. No lock was ever held.` });
        toThink(t);
      } else {
        stats.optimisticFail += 1;
        t.fallback = true;
        events.push({ kind: "invalid", text: `${t.id}: validate(stamp) is false; a writer took the lock during the read, so the values may be torn. It retries under readLock().` });
        const v = view();
        if (canAcquire(v, t.id, "read", false)) grant(t, "read");
        else enqueue(t, "read");
      }
    } else if (t.phase === "think") {
      t.left -= 1;
      if (t.left <= 0) arrivals.push(t);
    }
  }

  // 2. Threads unparked last tick retry, in queue order.
  for (const id of [...sim.queue]) {
    const t = get(id);
    if (t.phase !== "woken") continue;
    if (canAcquire(view(), id, t.want, true)) {
      grant(t, t.want);
      events.push({ kind: "acquire", text: `${id} was unparked and takes ${isExclusiveOnly(config.lock) ? "the lock" : `the ${t.want} lock`}.` });
    } else {
      t.phase = "wait";
      events.push({ kind: "barge", text: `${id} was unparked, but a newcomer barged in first: it parks again, still first in the queue.` });
    }
  }

  // 3. Timeouts.
  if (config.timeout && supportsTimeout(config.lock)) {
    for (const id of [...sim.queue]) {
      const t = get(id);
      if (t.waitedSince === null || tick - t.waitedSince < TIMING.timeoutTicks) continue;
      if (t.want === "read") stats.worstRead = Math.max(stats.worstRead, tick - t.waitedSince);
      else stats.worstWrite = Math.max(stats.worstWrite, tick - t.waitedSince);
      stats.timeouts += 1;
      sim.queue = sim.queue.filter((q) => q !== id);
      if (t.upgrading) {
        sim.readHolders = sim.readHolders.filter((r) => r !== id);
        events.push({ kind: "timeout", text: `R1's tryLock(timeout) on the write lock returns false. It releases its read lock in finally, and everyone else can move again.` });
      } else {
        events.push({ kind: "timeout", text: `${id}'s tryLock(timeout) returns false after ${TIMING.timeoutTicks} ms: it gives up and does something else.` });
      }
      toThink(t);
    }
  }

  // 4. Unpark the head (and readers right behind it) if the lock is free for it.
  const anyWoken = sim.queue.some((id) => get(id).phase === "woken");
  if (!anyWoken && sim.queue.length > 0) {
    const head = get(sim.queue[0]);
    if (canAcquire(view(), head.id, head.want, true)) {
      head.phase = "woken";
      if (head.want === "read" && !isExclusiveOnly(config.lock)) {
        for (const id of sim.queue.slice(1)) {
          const t = get(id);
          if (t.want !== "read") break;
          t.phase = "woken";
        }
      }
    }
  }

  // 5. Newcomers, in a seeded random order.
  const order = arrivals.map((t) => ({ t, k: random() })).sort((a, b) => a.k - b.k);
  for (const { t } of order) {
    const v = view();
    if (t.role === "reader" && config.lock === "stamped") {
      if (sim.writeHolder === null) {
        t.phase = "optimistic";
        t.stamp = sim.version;
        t.left = TIMING.readTicks[config.reads];
        continue;
      }
      // tryOptimisticRead() returns 0 while a writer holds the lock: straight to the fallback.
      stats.optimisticFail += 1;
      t.fallback = true;
    }
    const mode: Mode = t.role === "reader" ? "read" : "write";
    if (canAcquire(v, t.id, mode, false)) {
      const barged = sim.queue.length > 0;
      grant(t, mode);
      if (barged) {
        stats.barges += 1;
        events.push({ kind: "barge", text: `${t.id} arrives, finds the lock available and takes it, ahead of ${sim.queue.length} thread${sim.queue.length === 1 ? "" : "s"} already waiting (barging).` });
      }
    } else enqueue(t, mode);
  }

  // Worst waits include waits still in progress, so starvation shows while it happens.
  for (const id of sim.queue) {
    const t = get(id);
    if (t.waitedSince === null) continue;
    const waited = tick - t.waitedSince;
    if (t.want === "read") stats.worstRead = Math.max(stats.worstRead, waited);
    else stats.worstWrite = Math.max(stats.worstWrite, waited);
  }

  const next: LockSim = { ...view(), rng };
  const allWaiting = next.threads.length > 0 && next.threads.every((t) => t.phase === "wait" || t.phase === "woken");
  // With tryLock(timeout) every wait ends, so only the untimed mode can get stuck for good.
  if (allWaiting && next.queue.length > 0 && !(config.timeout && supportsTimeout(config.lock))) {
    const head = threadById(next, next.queue[0]);
    if (!canAcquire(next, head.id, head.want, true)) {
      return {
        ...next,
        outcome: "deadlock",
        event: {
          kind: "deadlock",
          text: "Stuck for good: R1 holds a read lock and waits for the write lock, which needs every read lock gone, R1’s own included. Everyone else queues behind it.",
        },
      };
    }
  }
  const priority: EventKind[] = ["timeout", "invalid", "barge", "validate", "acquire", "info"];
  const event = priority.map((k) => events.find((e) => e.kind === k)).find(Boolean) ?? describeQuiet(next);
  return { ...next, event };
}

function describeQuiet(sim: LockSim): SimEvent {
  if (sim.writeHolder) {
    const t = threadById(sim, sim.writeHolder);
    const what = t.role === "reader" ? "reads, alone" : "writes";
    return { kind: "info", text: `${t.id} ${what} under the exclusive lock; ${sim.queue.length} waiting.` };
  }
  if (sim.readHolders.length > 0) {
    return { kind: "info", text: `${sim.readHolders.join(", ")} read${sim.readHolders.length === 1 ? "s" : " together"} under the shared read lock; ${sim.queue.length} waiting.` };
  }
  const optimistic = sim.threads.filter((t) => t.phase === "optimistic").map((t) => t.id);
  if (optimistic.length > 0) return { kind: "info", text: `${optimistic.join(", ")} reading optimistically, holding no lock at all.` };
  return { kind: "info", text: "The lock is free." };
}

export function run(sim: LockSim, ticks: number): LockSim {
  let s = sim;
  for (let i = 0; i < ticks && s.outcome === "running"; i++) s = step(s);
  return s;
}

/** Operations per second of illustrative time (one tick = 1 ms). */
export function throughput(sim: LockSim): { readsPerSec: number; writesPerSec: number } {
  if (sim.tick === 0) return { readsPerSec: 0, writesPerSec: 0 };
  return { readsPerSec: (sim.stats.reads * 1000) / sim.tick, writesPerSec: (sim.stats.writes * 1000) / sim.tick };
}

export const LOCK_VARIANTS: { key: string; label: string; lock: LockKind; fair: boolean }[] = [
  { key: "synchronized", label: "synchronized", lock: "synchronized", fair: false },
  { key: "reentrant", label: "ReentrantLock", lock: "reentrant", fair: false },
  { key: "reentrant-fair", label: "ReentrantLock (fair)", lock: "reentrant", fair: true },
  { key: "rrwl", label: "ReentrantReadWriteLock", lock: "rrwl", fair: false },
  { key: "rrwl-fair", label: "ReentrantReadWriteLock (fair)", lock: "rrwl", fair: true },
  { key: "stamped", label: "StampedLock (optimistic)", lock: "stamped", fair: false },
];

export type CompareRow = {
  variant: string;
  label: string;
  readsPerSec: number;
  writesPerSec: number;
  worstRead: number;
  worstWrite: number;
  timeouts: number;
};

/** Runs the same workload and seed under every lock, for a side-by-side table. */
export function compareLocks(config: LockConfig, seed: number, ticks: number): CompareRow[] {
  return LOCK_VARIANTS.map((v) => {
    const s = run(initialSim({ ...config, lock: v.lock, fair: v.fair, upgrade: false }, seed), ticks);
    return {
      variant: v.key,
      label: v.label,
      ...throughput(s),
      worstRead: s.stats.worstRead,
      worstWrite: s.stats.worstWrite,
      timeouts: s.stats.timeouts,
    };
  });
}

export type PresetKey = "readHeavy" | "writeHeavy" | "barging" | "fair" | "optimistic" | "upgrade";

export const PRESETS: Record<PresetKey, { config: LockConfig; prerun: number }> = {
  readHeavy: {
    config: { ...DEFAULT_CONFIG, lock: "rrwl", readers: 5, writers: 1, mix: "read-heavy", reads: "long" },
    prerun: 300,
  },
  writeHeavy: {
    config: { ...DEFAULT_CONFIG, lock: "rrwl", readers: 3, writers: 3, mix: "write-heavy", reads: "short" },
    prerun: 300,
  },
  barging: {
    config: { ...DEFAULT_CONFIG, lock: "reentrant", fair: false, readers: 5, writers: 2, mix: "balanced", reads: "short" },
    prerun: 300,
  },
  fair: {
    config: { ...DEFAULT_CONFIG, lock: "reentrant", fair: true, readers: 5, writers: 2, mix: "balanced", reads: "short" },
    prerun: 300,
  },
  optimistic: {
    config: { ...DEFAULT_CONFIG, lock: "stamped", readers: 5, writers: 1, mix: "read-heavy", reads: "short" },
    prerun: 300,
  },
  upgrade: {
    config: { ...DEFAULT_CONFIG, lock: "rrwl", readers: 4, writers: 1, mix: "balanced", reads: "long", upgrade: true },
    prerun: 0,
  },
};

export function demoSim(key: PresetKey, seed = 1): LockSim {
  const p = PRESETS[key];
  return run(initialSim(p.config, seed), p.prerun);
}
