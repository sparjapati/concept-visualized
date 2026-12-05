/**
 * A deterministic model of two threads running `count++` and of the tools that fix it, plus the
 * two-lock deadlock and the executor-sizing arithmetic. No React; the page replays schedules
 * the reader picks and enumerates every possible schedule to show what each tool guarantees.
 */

// ---------------------------------------------------------------------------------------------
// count++ from two threads
// ---------------------------------------------------------------------------------------------

export type Mode = "plain" | "volatile" | "synchronized" | "atomic" | "trylock";
export const MODES: readonly Mode[] = ["plain", "volatile", "synchronized", "atomic", "trylock"];

export type Op = "lock" | "trylock" | "read" | "add" | "write" | "cas" | "unlock";
export type ThreadId = 0 | 1;
export const THREAD_NAMES = ["A", "B"] as const;

/** The steps one `count++` compiles to under each tool (one pass; a failed CAS goes back to the start). */
export function program(mode: Mode): readonly Op[] {
  switch (mode) {
    case "plain":
    case "volatile":
      return ["read", "add", "write"];
    case "synchronized":
      return ["lock", "read", "add", "write", "unlock"];
    case "trylock":
      return ["trylock", "read", "add", "write", "unlock"];
    case "atomic":
      return ["read", "add", "cas"];
  }
}

export type ThreadState = {
  /** Index into the program of the increment in progress. */
  pc: number;
  /** The thread's private copy of the counter (a register / stack slot). */
  local: number | null;
  /** What the thread last read, for CAS to compare against. */
  expected: number | null;
  /** Increments still to do, counting the one in progress. */
  left: number;
  done: boolean;
};

export type SimEvent = { thread: ThreadId; op: Op; text: string; shared: number };

export type World = {
  mode: Mode;
  increments: number;
  shared: number;
  lockOwner: ThreadId | null;
  threads: [ThreadState, ThreadState];
  events: SimEvent[];
  casFailures: number;
  skipped: number;
};

export function initWorld(mode: Mode, increments: number): World {
  const fresh = (): ThreadState => ({ pc: 0, local: null, expected: null, left: increments, done: false });
  return { mode, increments, shared: 0, lockOwner: null, threads: [fresh(), fresh()], events: [], casFailures: 0, skipped: 0 };
}

export const expectedFinal = (increments: number) => 2 * increments;

export function nextOp(world: World, t: ThreadId): Op | null {
  const th = world.threads[t];
  return th.done ? null : program(world.mode)[th.pc];
}

/** A thread waiting for a lock the other one holds cannot run. */
export function isBlocked(world: World, t: ThreadId): boolean {
  return nextOp(world, t) === "lock" && world.lockOwner !== null && world.lockOwner !== t;
}

export const canStep = (world: World, t: ThreadId): boolean => nextOp(world, t) !== null && !isBlocked(world, t);
export const isFinished = (world: World): boolean => world.threads.every((th) => th.done);
export const runnable = (world: World): ThreadId[] => ([0, 1] as const).filter((t) => canStep(world, t));

/** Runs one step of thread `t` and returns the new world (the input is not changed). */
export function step(world: World, t: ThreadId): World {
  if (!canStep(world, t)) return world;
  const w: World = { ...world, threads: [{ ...world.threads[0] }, { ...world.threads[1] }], events: [...world.events] };
  const th = w.threads[t];
  const name = THREAD_NAMES[t];
  const op = program(w.mode)[th.pc] as Op;
  let text = "";
  let advance = true;
  let finish = false;

  switch (op) {
    case "lock":
      w.lockOwner = t;
      text = `${name} takes the lock`;
      break;
    case "trylock":
      if (w.lockOwner === null) {
        w.lockOwner = t;
        text = `${name}: tryLock succeeds`;
      } else {
        w.skipped += 1;
        advance = false;
        finish = true;
        text = `${name}: tryLock fails, so it gives up and skips this increment`;
      }
      break;
    case "read":
      th.local = w.shared;
      th.expected = w.shared;
      text = `${name} reads count = ${w.shared}`;
      break;
    case "add":
      th.local = (th.local ?? 0) + 1;
      text = `${name} adds 1 to its copy: ${th.local}`;
      break;
    case "write":
      w.shared = th.local ?? 0;
      text = `${name} writes count = ${w.shared}`;
      break;
    case "cas":
      if (w.shared === th.expected) {
        w.shared = th.local ?? 0;
        text = `${name}: CAS succeeds, count = ${w.shared}`;
        finish = true;
        advance = false;
      } else {
        w.casFailures += 1;
        text = `${name}: CAS fails (count is ${w.shared}, expected ${th.expected}), so it retries`;
        th.pc = 0;
        advance = false;
      }
      break;
    case "unlock":
      w.lockOwner = null;
      text = `${name} releases the lock`;
      break;
  }

  if (advance) {
    th.pc += 1;
    if (th.pc >= program(w.mode).length) finish = true;
  }
  if (finish) {
    th.left -= 1;
    th.pc = 0;
    th.local = null;
    th.expected = null;
    th.done = th.left === 0;
  }
  w.events.push({ thread: t, op, text, shared: w.shared });
  return w;
}

/** Applies a schedule (the thread to run at each step), skipping entries that cannot run. */
export function replay(mode: Mode, increments: number, schedule: readonly ThreadId[]): World {
  return schedule.reduce((w, t) => step(w, t), initWorld(mode, increments));
}

export type Verdict = "correct" | "lost-update" | "skipped";

/** How a finished run compares with `count == 2 × increments`; null while still running. */
export function verdictOf(world: World): Verdict | null {
  if (!isFinished(world)) return null;
  const want = expectedFinal(world.increments);
  if (world.shared === want) return "correct";
  if (world.mode === "trylock" && world.shared + world.skipped === want) return "skipped";
  return "lost-update";
}

const stateKey = (w: World) =>
  JSON.stringify([w.shared, w.lockOwner, w.threads.map((th) => [th.pc, th.local, th.expected, th.left, th.done])]);

export type Outcome = { final: number; schedules: number };
export type Enumeration = { schedules: number; outcomes: Outcome[]; casRetrySchedules: number };

/** Every possible schedule of the two threads, grouped by the final value of `count`. */
export function enumerate(mode: Mode, increments: number): Enumeration {
  const memo = new Map<string, Map<number, number>>();
  const walk = (w: World): Map<number, number> => {
    if (isFinished(w)) return new Map([[w.shared, 1]]);
    const key = stateKey(w);
    const hit = memo.get(key);
    if (hit) return hit;
    const dist = new Map<number, number>();
    for (const t of runnable(w)) {
      for (const [final, n] of walk(step(w, t))) dist.set(final, (dist.get(final) ?? 0) + n);
    }
    memo.set(key, dist);
    return dist;
  };
  const dist = walk(initWorld(mode, increments));
  const outcomes = [...dist].map(([final, schedules]) => ({ final, schedules })).sort((a, b) => b.final - a.final);
  return { schedules: outcomes.reduce((s, o) => s + o.schedules, 0), outcomes, casRetrySchedules: mode === "atomic" ? countCasRetries(increments) : 0 };
}

function countCasRetries(increments: number): number {
  const memo = new Map<string, [number, number]>();
  const walk = (w: World): [number, number] => {
    // [schedules with at least one CAS failure, all schedules]; a failure is visible in the event log of the path,
    // so track it through a flag baked into the key.
    if (isFinished(w)) return [w.casFailures > 0 ? 1 : 0, 1];
    const key = `${stateKey(w)}|${w.casFailures > 0}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let a = 0;
    let b = 0;
    for (const t of runnable(w)) {
      const [x, y] = walk(step(w, t));
      a += x;
      b += y;
    }
    memo.set(key, [a, b]);
    return [a, b];
  };
  return walk(initWorld("atomic", increments))[0];
}

/**
 * The first schedule (alternating threads when it can) whose finished world satisfies `want`,
 * or null if no schedule does. With "plain" and `want = lost update` this is A.read, B.read, ...
 */
export function findSchedule(mode: Mode, increments: number, want: (finished: World) => boolean): ThreadId[] | null {
  const dead = new Set<string>();
  const walk = (w: World, last: ThreadId, path: ThreadId[]): ThreadId[] | null => {
    if (isFinished(w)) return want(w) ? path : null;
    const key = `${stateKey(w)}|${last}`;
    if (dead.has(key)) return null;
    const order: ThreadId[] = last === 0 ? [1, 0] : [0, 1];
    for (const t of order) {
      if (!canStep(w, t)) continue;
      const found = walk(step(w, t), t, [...path, t]);
      if (found) return found;
    }
    dead.add(key);
    return null;
  };
  return walk(initWorld(mode, increments), 1, []);
}

export const lostUpdateSchedule = (mode: Mode, increments: number) =>
  findSchedule(mode, increments, (w) => verdictOf(w) === "lost-update" || (w.mode === "trylock" && w.skipped > 0));

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A full schedule chosen uniformly at each step from the threads that can run, reproducible from `seed`. */
export function randomSchedule(mode: Mode, increments: number, seed: number): ThreadId[] {
  const rand = mulberry32(seed);
  let w = initWorld(mode, increments);
  const path: ThreadId[] = [];
  while (!isFinished(w)) {
    const options = runnable(w);
    const t = options[Math.floor(rand() * options.length)];
    path.push(t);
    w = step(w, t);
  }
  return path;
}

// ---------------------------------------------------------------------------------------------
// Two locks, two threads: deadlock
// ---------------------------------------------------------------------------------------------

export type LockOrder = "opposite" | "same" | "trylock";
export const LOCK_ORDERS: readonly LockOrder[] = ["opposite", "same", "trylock"];
export type LockName = "X" | "Y";
export type DeadlockOp = { kind: "lock" | "trylock" | "unlock" | "work"; lock?: LockName };

const lockOp = (lock: LockName): DeadlockOp => ({ kind: "lock", lock });
const unlockOp = (lock: LockName): DeadlockOp => ({ kind: "unlock", lock });
const WORK: DeadlockOp = { kind: "work" };

export function deadlockProgram(order: LockOrder, t: ThreadId): DeadlockOp[] {
  if (t === 0 || order === "same") return [lockOp("X"), lockOp("Y"), WORK, unlockOp("Y"), unlockOp("X")];
  if (order === "opposite") return [lockOp("Y"), lockOp("X"), WORK, unlockOp("X"), unlockOp("Y")];
  return [lockOp("Y"), { kind: "trylock", lock: "X" }, WORK, unlockOp("X"), unlockOp("Y")];
}

export type DeadlockWorld = {
  order: LockOrder;
  pcs: [number, number];
  owner: Record<LockName, ThreadId | null>;
  /** A thread that backed off after a failed tryLock. */
  backedOff: [boolean, boolean];
  events: { thread: ThreadId; text: string }[];
};

export const initDeadlock = (order: LockOrder): DeadlockWorld => ({
  order,
  pcs: [0, 0],
  owner: { X: null, Y: null },
  backedOff: [false, false],
  events: [],
});

const threadDone = (w: DeadlockWorld, t: ThreadId) => w.backedOff[t] || w.pcs[t] >= deadlockProgram(w.order, t).length;

export function nextDeadlockOp(w: DeadlockWorld, t: ThreadId): DeadlockOp | null {
  return threadDone(w, t) ? null : deadlockProgram(w.order, t)[w.pcs[t]];
}

export function isDeadlockBlocked(w: DeadlockWorld, t: ThreadId): boolean {
  const op = nextDeadlockOp(w, t);
  return op?.kind === "lock" && w.owner[op.lock as LockName] !== null && w.owner[op.lock as LockName] !== t;
}

export const canStepDeadlock = (w: DeadlockWorld, t: ThreadId) => nextDeadlockOp(w, t) !== null && !isDeadlockBlocked(w, t);

export function stepDeadlock(w: DeadlockWorld, t: ThreadId): DeadlockWorld {
  if (!canStepDeadlock(w, t)) return w;
  const n: DeadlockWorld = { ...w, pcs: [...w.pcs], owner: { ...w.owner }, backedOff: [...w.backedOff], events: [...w.events] };
  const op = nextDeadlockOp(w, t) as DeadlockOp;
  const name = THREAD_NAMES[t];
  let text = "";
  switch (op.kind) {
    case "lock":
      n.owner[op.lock as LockName] = t;
      text = `${name} takes lock ${op.lock}`;
      break;
    case "trylock":
      if (n.owner[op.lock as LockName] === null) {
        n.owner[op.lock as LockName] = t;
        text = `${name}: tryLock(${op.lock}) succeeds`;
      } else {
        for (const l of ["X", "Y"] as const) if (n.owner[l] === t) n.owner[l] = null;
        n.backedOff[t] = true;
        text = `${name}: tryLock(${op.lock}) times out, so it releases what it holds and backs off`;
      }
      break;
    case "work":
      text = `${name} does its work holding both locks`;
      break;
    case "unlock":
      n.owner[op.lock as LockName] = null;
      text = `${name} releases lock ${op.lock}`;
      break;
  }
  n.pcs[t] += 1;
  n.events.push({ thread: t, text });
  return n;
}

export type DeadlockStatus = "running" | "finished" | "deadlock";

export function deadlockStatus(w: DeadlockWorld): DeadlockStatus {
  if (threadDone(w, 0) && threadDone(w, 1)) return "finished";
  return canStepDeadlock(w, 0) || canStepDeadlock(w, 1) ? "running" : "deadlock";
}

/** Who is waiting for which lock, and who holds it (each edge of the wait-for graph). */
export function waitFor(w: DeadlockWorld): { waiter: ThreadId; lock: LockName; holder: ThreadId }[] {
  const edges: { waiter: ThreadId; lock: LockName; holder: ThreadId }[] = [];
  for (const t of [0, 1] as const) {
    const op = nextDeadlockOp(w, t);
    if (op && isDeadlockBlocked(w, t)) edges.push({ waiter: t, lock: op.lock as LockName, holder: w.owner[op.lock as LockName] as ThreadId });
  }
  return edges;
}

/** Two threads each waiting for a lock the other holds. */
export const hasCycle = (w: DeadlockWorld): boolean => {
  const e = waitFor(w);
  return e.length === 2 && e[0].holder === e[1].waiter && e[1].holder === e[0].waiter;
};

export const replayDeadlock = (order: LockOrder, schedule: readonly ThreadId[]) =>
  schedule.reduce((w, t) => stepDeadlock(w, t), initDeadlock(order));

const deadlockKey = (w: DeadlockWorld) => JSON.stringify([w.pcs, w.owner, w.backedOff]);

export type DeadlockEnumeration = { schedules: number; finished: number; deadlocked: number; backedOff: number };

/** Every schedule until both threads end (or get stuck), counted by how they end. */
export function enumerateDeadlock(order: LockOrder): DeadlockEnumeration {
  type Tally = { finished: number; deadlocked: number; backedOff: number };
  const memo = new Map<string, Tally>();
  const walk = (w: DeadlockWorld): Tally => {
    const status = deadlockStatus(w);
    if (status === "deadlock") return { finished: 0, deadlocked: 1, backedOff: 0 };
    if (status === "finished") return w.backedOff[0] || w.backedOff[1] ? { finished: 0, deadlocked: 0, backedOff: 1 } : { finished: 1, deadlocked: 0, backedOff: 0 };
    const key = deadlockKey(w);
    const hit = memo.get(key);
    if (hit) return hit;
    const sum: Tally = { finished: 0, deadlocked: 0, backedOff: 0 };
    for (const t of [0, 1] as const) {
      if (!canStepDeadlock(w, t)) continue;
      const r = walk(stepDeadlock(w, t));
      sum.finished += r.finished;
      sum.deadlocked += r.deadlocked;
      sum.backedOff += r.backedOff;
    }
    memo.set(key, sum);
    return sum;
  };
  const r = walk(initDeadlock(order));
  return { ...r, schedules: r.finished + r.deadlocked + r.backedOff };
}

/** A schedule that ends in deadlock (A takes X, B takes Y, ...), or null if none exists. */
export function findDeadlockSchedule(order: LockOrder): ThreadId[] | null {
  const dead = new Set<string>();
  const walk = (w: DeadlockWorld, last: ThreadId, path: ThreadId[]): ThreadId[] | null => {
    const status = deadlockStatus(w);
    if (status === "deadlock") return path;
    if (status === "finished") return null;
    const key = `${deadlockKey(w)}|${last}`;
    if (dead.has(key)) return null;
    for (const t of last === 0 ? ([1, 0] as const) : ([0, 1] as const)) {
      if (!canStepDeadlock(w, t)) continue;
      const found = walk(stepDeadlock(w, t), t, [...path, t]);
      if (found) return found;
    }
    dead.add(key);
    return null;
  };
  return walk(initDeadlock(order), 1, []);
}

// ---------------------------------------------------------------------------------------------
// Executors: pool sizing, throughput and backlog
// ---------------------------------------------------------------------------------------------

export type Workload = { cores: number; waitMs: number; computeMs: number };

/** The classic sizing rule: threads = cores × target utilisation × (1 + wait ÷ compute). */
export const optimalPoolSize = (w: Workload, utilisation = 1): number => Math.max(1, Math.round(w.cores * utilisation * (1 + w.waitMs / w.computeMs)));

/**
 * Tasks per second a fixed pool completes when work never runs out: each thread finishes one
 * task per (wait + compute) ms, but only `cores` threads can compute at once.
 */
export const poolThroughput = (poolSize: number, w: Workload): number =>
  Math.min(poolSize / (w.waitMs + w.computeMs), w.cores / w.computeMs) * 1000;

/** One thread per task: the CPU is the only limit. */
export const virtualThroughput = (w: Workload): number => (w.cores / w.computeMs) * 1000;

/** Threads in flight needed to keep `perSecond` tasks/s going (Little's law: rate × time in system). */
export const threadsInFlight = (perSecond: number, w: Workload): number => (perSecond * (w.waitMs + w.computeMs)) / 1000;

export const cpuUtilisation = (throughputPerSec: number, w: Workload): number => Math.min(1, (throughputPerSec * w.computeMs) / 1000 / w.cores);

/** After `seconds` of arrivals above capacity: tasks waiting in the queue and tasks turned away. */
export function backlogAfter(arrivalPerSec: number, capacityPerSec: number, seconds: number, queueCapacity: number | null) {
  const excess = Math.max(0, (arrivalPerSec - capacityPerSec) * seconds);
  if (queueCapacity === null) return { queued: excess, rejected: 0 };
  return { queued: Math.min(excess, queueCapacity), rejected: Math.max(0, excess - queueCapacity) };
}
