/**
 * Pure logic for the "Deadlock, Livelock and Starvation" page.
 *
 * Two small models share one state:
 *
 * 1. Lock modes (opposite, ordered, tryFixed, tryRandom): two or three threads, each looping over
 *    one transfer that needs two of the locks A, B, C.
 *      opposite   synchronized(first) { synchronized(second) { move } }, pairs form a ring (A→B, B→A)
 *      ordered    the same, but every pair is sorted by lock id first: a global order
 *      tryFixed   lock(first); if (!second.tryLock()) { unlock(first); sleep(FIXED) }
 *      tryRandom  the same with a random sleep
 *    A tick runs every runnable thread one line, as if each had its own core; the order inside a
 *    tick rotates with the tick, so contention is resolved deterministically. The seed drives only
 *    the random think time between transfers (synchronized modes) and the random back-off.
 *    After every tick the wait-for graph (thread → lock it waits for → thread holding it) is
 *    searched for a cycle; a cycle is a deadlock and stops the sim.
 *    In tryFixed every thread thinks for exactly one tick, so threads that start together stay in
 *    lockstep. Because that mode is fully deterministic, a repeated state with no progress in
 *    between proves the loop never ends: that's reported as livelock.
 *
 * 2. Pool mode: a fixed pool of 1–3 workers runs two outer tasks; each submits an inner task to
 *    the same pool (or, with `separatePool`, to a second pool) and blocks on its Future. When every
 *    worker is blocked on a task that is still queued behind them, nothing can run again: a
 *    thread-starvation deadlock, which the JVM's deadlock detector can't see.
 */

export const MODES = ["opposite", "ordered", "tryFixed", "tryRandom", "pool"] as const;
export type Mode = (typeof MODES)[number];

export type LockId = "A" | "B" | "C";
const ALL_LOCKS: LockId[] = ["A", "B", "C"];

export type Pc = "think" | "first" | "second" | "giveUp" | "backoff" | "work" | "release";
export type JavaState = "RUNNABLE" | "BLOCKED" | "WAITING" | "TIMED_WAITING";

export type LockThread = {
  id: string;
  first: LockId;
  second: LockId;
  pc: Pc;
  /** The lock it is blocked on, if any. */
  waitingFor: LockId | null;
  thinkLeft: number;
  backoffLeft: number;
  /** Transfers completed. */
  progress: number;
  /** tryLock failures. */
  retries: number;
};

export type PoolId = "main" | "inner";
export type Task = {
  id: string;
  kind: "outer" | "inner";
  /** For an outer task, the inner task it submits. */
  child: string | null;
  pc: "submit" | "get" | "finish" | "work";
  state: "queued" | "running" | "waiting" | "done";
  pool: PoolId;
};
export type Worker = { id: string; pool: PoolId; task: string | null };

export type Setup = { threads: 2 | 3; poolSize: number; separatePool: boolean };
export const DEFAULT_SETUP: Setup = { threads: 2, poolSize: 2, separatePool: false };
export const POOL_LIMITS = [1, 3] as const;

/** Ticks a thread sleeps after a failed tryLock with fixed back-off (illustrative). */
export const FIXED_BACKOFF = 2;
/** Random back-off is 1…this many ticks (illustrative). */
export const MAX_RANDOM_BACKOFF = 4;
/** Think time between transfers in the synchronized modes: 1…this many ticks (illustrative). */
export const MAX_THINK = 3;
export const OUTER_TASKS = 2;
/** tryFixed: retries per thread before a repeated state is reported as livelock. */
export const LIVELOCK_MIN_RETRIES = 5;

export type Outcome = "running" | "deadlock" | "livelock" | "done";
export type EventKind = "info" | "progress" | "blocked" | "retry" | "deadlock" | "livelock" | "done";
export type SimEvent = { kind: EventKind; text: string };

export type SimState = {
  mode: Mode;
  setup: Setup;
  seed: number;
  rng: number;
  tick: number;
  lockIds: LockId[];
  threads: LockThread[];
  locks: Partial<Record<LockId, string | null>>;
  workers: Worker[];
  tasks: Task[];
  queues: Record<PoolId, string[]>;
  outerDone: number;
  outcome: Outcome;
  /** Node ids around the cycle, thread first (e.g. T1, B, T2, A), or [] if there is none. */
  cycle: string[];
  /** tryFixed only: state key → total retries when it was seen, since the last progress. */
  seen: Record<string, number>;
  event: SimEvent;
};

export const isLockMode = (mode: Mode) => mode !== "pool";
export const isTryMode = (mode: Mode) => mode === "tryFixed" || mode === "tryRandom";

/** mulberry32: a tiny seeded PRNG, so a seed always replays the same run. */
function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

/** A random integer in [1, max], advancing the state's rng. */
function roll(sim: SimState, max: number): number {
  const r = nextRandom(sim.rng);
  sim.rng = r.state;
  return 1 + Math.floor(r.value * max);
}

function pairsFor(mode: Mode, n: number): [LockId, LockId][] {
  const locks = ALL_LOCKS.slice(0, n);
  return locks.map((lock, i) => {
    const pair: [LockId, LockId] = [lock, locks[(i + 1) % n]];
    if (mode === "ordered") pair.sort();
    return pair;
  });
}

export function initialSim(mode: Mode, setup: Setup, seed: number): SimState {
  const sim: SimState = {
    mode,
    setup,
    seed,
    rng: seed >>> 0,
    tick: 0,
    lockIds: [],
    threads: [],
    locks: {},
    workers: [],
    tasks: [],
    queues: { main: [], inner: [] },
    outerDone: 0,
    outcome: "running",
    cycle: [],
    seen: {},
    event: { kind: "info", text: "" },
  };
  if (isLockMode(mode)) {
    const n = setup.threads;
    sim.lockIds = ALL_LOCKS.slice(0, n);
    sim.locks = Object.fromEntries(sim.lockIds.map((l) => [l, null]));
    sim.threads = pairsFor(mode, n).map(([first, second], i) => ({
      id: `T${i + 1}`,
      first,
      second,
      pc: "think",
      waitingFor: null,
      thinkLeft: 0,
      backoffLeft: 0,
      progress: 0,
      retries: 0,
    }));
    for (const t of sim.threads) t.thinkLeft = mode === "tryFixed" ? 1 : roll(sim, MAX_THINK);
    sim.event = {
      kind: "info",
      text: isTryMode(mode)
        ? "Each thread locks its first lock, then tries the second. Step, play, or click a thread to run one line."
        : "Each thread will lock its first lock, then its second. Step runs every thread one line; click a thread to run only that one.",
    };
  } else {
    const size = setup.poolSize;
    sim.workers = Array.from({ length: size }, (_, i) => ({ id: `W${i + 1}`, pool: "main" as const, task: null }));
    if (setup.separatePool) {
      sim.workers.push(...Array.from({ length: size }, (_, i) => ({ id: `P${i + 1}`, pool: "inner" as const, task: null })));
    }
    sim.tasks = Array.from({ length: OUTER_TASKS }, (_, i) => ({
      id: `O${i + 1}`,
      kind: "outer" as const,
      child: `I${i + 1}`,
      pc: "submit" as const,
      state: "queued" as const,
      pool: "main" as const,
    }));
    sim.queues = { main: sim.tasks.map((t) => t.id), inner: [] };
    sim.event = {
      kind: "info",
      text: `Two outer tasks are queued on a pool of ${size}. Each will submit an inner task${setup.separatePool ? " to a separate pool" : " to the same pool"} and block on future.get().`,
    };
  }
  return sim;
}

/** The thread's state as java.lang.Thread.State would report it. */
export function threadState(sim: SimState, t: LockThread): JavaState {
  if (t.waitingFor) return isTryMode(sim.mode) ? "WAITING" : "BLOCKED";
  if (t.pc === "backoff") return "TIMED_WAITING";
  return "RUNNABLE";
}

/** Whether this thread can run a line now (a blocked thread only once its lock is free). */
export function canRun(sim: SimState, t: LockThread): boolean {
  if (sim.outcome !== "running") return false;
  if (t.waitingFor) return !sim.locks[t.waitingFor];
  return true;
}

/** The source line the thread is on, with its lock names filled in. */
export function codeLine(sim: SimState, t: LockThread): string {
  const f = t.first.toLowerCase();
  const s = t.second.toLowerCase();
  if (isTryMode(sim.mode)) {
    switch (t.pc) {
      case "think":
        return "// between transfers";
      case "first":
        return `${f}.lock()`;
      case "second":
        return `if (${s}.tryLock()) {`;
      case "giveUp":
        return `} else ${f}.unlock()  // give up`;
      case "backoff":
        return sim.mode === "tryFixed" ? `sleep(FIXED)  // ${t.backoffLeft} left` : `sleep(random)  // ${t.backoffLeft} left`;
      case "work":
        return "move(amount)";
      case "release":
        return `${s}.unlock(); ${f}.unlock()`;
    }
  }
  switch (t.pc) {
    case "think":
      return "// between transfers";
    case "first":
      return `synchronized(${f}) {`;
    case "second":
      return `  synchronized(${s}) {`;
    case "work":
      return "    move(amount)";
    default:
      return "  } }  // release both";
  }
}

/** Runs one line of a lock thread. Mutates `sim` (a working copy). */
const lc = (lock: LockId) => lock.toLowerCase();

function runThread(sim: SimState, index: number) {
  const t = { ...sim.threads[index] };
  const tryMode = isTryMode(sim.mode);
  const acquire = (lock: LockId, next: Pc, blockOnFail: boolean): boolean => {
    if (!sim.locks[lock]) {
      sim.locks = { ...sim.locks, [lock]: t.id };
      t.waitingFor = null;
      t.pc = next;
      return true;
    }
    if (blockOnFail) {
      t.waitingFor = lock;
      sim.event = { kind: "blocked", text: `${t.id} wants ${lc(lock)}, but ${sim.locks[lock]} holds it: ${t.id} is ${tryMode ? "WAITING (parked in lock())" : "BLOCKED"}.` };
    }
    return false;
  };

  switch (t.pc) {
    case "think":
      if (t.thinkLeft > 1) t.thinkLeft -= 1;
      else {
        t.thinkLeft = 0;
        t.pc = "first";
      }
      break;
    case "first":
      if (acquire(t.first, "second", true)) sim.event = { kind: "info", text: `${t.id} locks ${lc(t.first)}.` };
      break;
    case "second":
      if (tryMode) {
        if (acquire(t.second, "work", false)) sim.event = { kind: "info", text: `${t.id} holds ${lc(t.first)} and its tryLock on ${lc(t.second)} succeeds.` };
        else {
          t.retries += 1;
          t.pc = "giveUp";
          sim.event = { kind: "retry", text: `${t.id}'s tryLock on ${lc(t.second)} fails (${sim.locks[t.second]} holds it): it will release ${lc(t.first)} and back off.` };
        }
      } else if (acquire(t.second, "work", true)) {
        sim.event = { kind: "info", text: `${t.id} holds ${lc(t.first)} and locks ${lc(t.second)}.` };
      }
      break;
    case "giveUp":
      sim.locks = { ...sim.locks, [t.first]: null };
      t.pc = "backoff";
      t.backoffLeft = sim.mode === "tryFixed" ? FIXED_BACKOFF : roll(sim, MAX_RANDOM_BACKOFF);
      sim.event = { kind: "retry", text: `${t.id} releases ${lc(t.first)} and sleeps ${t.backoffLeft} tick${t.backoffLeft === 1 ? "" : "s"}${sim.mode === "tryFixed" ? " (fixed)" : " (random)"}.` };
      break;
    case "backoff":
      t.backoffLeft -= 1;
      if (t.backoffLeft <= 0) {
        t.backoffLeft = 0;
        t.pc = "first";
      }
      break;
    case "work":
      t.progress += 1;
      t.pc = "release";
      sim.event = { kind: "progress", text: `${t.id} holds ${lc(t.first)} and ${lc(t.second)}: transfer #${t.progress} done.` };
      break;
    case "release":
      sim.locks = { ...sim.locks, [t.first]: null, [t.second]: null };
      t.pc = "think";
      t.thinkLeft = sim.mode === "tryFixed" ? 1 : roll(sim, MAX_THINK);
      break;
  }
  sim.threads = sim.threads.map((x, i) => (i === index ? t : x));
}

/** Follows thread → lock it waits for → owner until a thread repeats. Returns the cycle's nodes. */
export function findLockCycle(sim: SimState): string[] {
  const byId = new Map(sim.threads.map((t) => [t.id, t]));
  for (const start of sim.threads) {
    const path: string[] = [];
    const visited = new Set<string>();
    let t: LockThread | undefined = start;
    while (t && t.waitingFor && !visited.has(t.id)) {
      visited.add(t.id);
      path.push(t.id, t.waitingFor);
      const owner: string | null | undefined = sim.locks[t.waitingFor];
      t = owner ? byId.get(owner) : undefined;
    }
    if (t && visited.has(t.id)) {
      const from = path.indexOf(t.id);
      const ring = path.slice(from);
      // Start the ring at its lowest thread id, so the same cycle always reads the same.
      const threadsInRing = ring.filter((_, i) => i % 2 === 0);
      const lowest = threadsInRing.reduce((a, b) => (a < b ? a : b));
      const at = ring.indexOf(lowest);
      return [...ring.slice(at), ...ring.slice(0, at)];
    }
  }
  return [];
}

function lockKey(sim: SimState): string {
  const threads = sim.threads.map((t) => `${t.pc}${t.thinkLeft}${t.backoffLeft}${t.waitingFor ?? "-"}`).join("|");
  const locks = sim.lockIds.map((l) => sim.locks[l] ?? "-").join("");
  return `${sim.tick % sim.threads.length}/${threads}/${locks}`;
}

function afterLockTick(sim: SimState, progressBefore: number) {
  const cycle = findLockCycle(sim);
  if (cycle.length > 0) {
    sim.cycle = cycle;
    sim.outcome = "deadlock";
    const threads = cycle.filter((_, i) => i % 2 === 0);
    sim.event = {
      kind: "deadlock",
      text: `Deadlock: ${cycle.map((n, i) => (i % 2 === 0 ? `${n} waits for ${cycle[i + 1].toLowerCase()}` : `held by ${cycle[(i + 1) % cycle.length]}`)).join(", ")}. ${threads.join(" and ")} are BLOCKED for good.`,
    };
    return;
  }
  const progress = sim.threads.reduce((sum, t) => sum + t.progress, 0);
  const retries = sim.threads.reduce((sum, t) => sum + t.retries, 0);
  if (progress !== progressBefore) sim.seen = {};
  if (sim.mode === "tryFixed") {
    const key = lockKey(sim);
    const before = sim.seen[key];
    // Report it only after a few rounds, so the reader sees the retries pile up first.
    if (before !== undefined && retries > before && retries >= LIVELOCK_MIN_RETRIES * sim.threads.length) {
      sim.outcome = "livelock";
      sim.event = {
        kind: "livelock",
        text: `Livelock: ${retries} failed tryLocks and no transfer. Tick ${sim.tick} repeats an earlier state exactly, so in lockstep with the same back-off this loops for ever.`,
      };
      return;
    }
    if (before === undefined) sim.seen = { ...sim.seen, [key]: retries };
  }
}

/** Pool mode: one tick. Mutates `sim` (a working copy). */
function poolTick(sim: SimState) {
  const tasks = new Map(sim.tasks.map((t) => [t.id, { ...t }]));
  const queues = { main: [...sim.queues.main], inner: [...sim.queues.inner] };
  const workers = sim.workers.map((w) => ({ ...w }));
  const events: string[] = [];

  for (const w of workers) {
    if (w.task === null && queues[w.pool].length > 0) {
      const id = queues[w.pool].shift()!;
      w.task = id;
      tasks.get(id)!.state = "running";
      events.push(`${w.id} takes ${id}`);
    }
  }
  for (const w of workers) {
    if (w.task === null) continue;
    const task = tasks.get(w.task)!;
    switch (task.pc) {
      case "submit": {
        const child: Task = { id: task.child!, kind: "inner", child: null, pc: "work", state: "queued", pool: sim.setup.separatePool ? "inner" : "main" };
        tasks.set(child.id, child);
        queues[child.pool].push(child.id);
        task.pc = "get";
        events.push(`${task.id} submits ${child.id}`);
        break;
      }
      case "get": {
        const child = tasks.get(task.child!)!;
        if (child.state === "done") {
          task.state = "running";
          task.pc = "finish";
          events.push(`${task.id}'s get() returns`);
        } else {
          if (task.state !== "waiting") events.push(`${w.id} blocks in ${task.id}'s ${child.id}.get()`);
          task.state = "waiting";
        }
        break;
      }
      case "finish":
        task.state = "done";
        w.task = null;
        sim.outerDone += 1;
        events.push(`${task.id} completes`);
        break;
      case "work":
        task.state = "done";
        w.task = null;
        events.push(`${task.id} runs and completes`);
        break;
    }
  }
  sim.tasks = [...tasks.values()];
  sim.queues = queues;
  sim.workers = workers;
  sim.event = { kind: events.some((e) => e.includes("completes")) ? "progress" : "info", text: events.length ? `${events.join("; ")}.` : "Nothing can run." };

  const main = workers.filter((w) => w.pool === "main");
  const stuck =
    queues.main.length > 0 &&
    main.every((w) => {
      const task = w.task ? tasks.get(w.task) : undefined;
      if (!task || task.state !== "waiting" || !task.child) return false;
      return queues.main.includes(task.child);
    });
  if (stuck) {
    sim.outcome = "deadlock";
    sim.cycle = ["pool", ...main.flatMap((w) => [w.id, tasks.get(w.task!)!.child!])];
    sim.event = {
      kind: "deadlock",
      text: `Thread-starvation deadlock: every worker (${main.map((w) => w.id).join(", ")}) is blocked in get() on a task still queued behind it, and only those workers could run it.`,
    };
  } else if (sim.outerDone === OUTER_TASKS) {
    sim.outcome = "done";
    sim.event = { kind: "done", text: `Both outer tasks finished in ${sim.tick} ticks.` };
  }
}

/**
 * Advances the sim. With no `pick`, one tick: every runnable thread (or pool worker) runs one line.
 * With `pick`, only that thread runs one line (lock modes only), which lets the reader choose the
 * interleaving.
 */
export function step(prev: SimState, pick?: string): SimState {
  if (prev.outcome !== "running") return prev;
  const sim: SimState = { ...prev, tick: prev.tick + 1 };
  if (!isLockMode(sim.mode)) {
    poolTick(sim);
    return sim;
  }
  const progressBefore = sim.threads.reduce((sum, t) => sum + t.progress, 0);
  if (pick !== undefined) {
    const index = sim.threads.findIndex((t) => t.id === pick);
    if (index < 0 || !canRun(sim, sim.threads[index])) return prev;
    runThread(sim, index);
  } else {
    const n = sim.threads.length;
    let ran = false;
    for (let k = 0; k < n; k++) {
      const index = (k + sim.tick) % n;
      if (!canRun(sim, sim.threads[index])) continue;
      runThread(sim, index);
      ran = true;
    }
    if (!ran) return prev;
  }
  afterLockTick(sim, progressBefore);
  return sim;
}

/** Steps up to `ticks` times, stopping early once the outcome is decided. */
export function runTicks(sim: SimState, ticks: number): SimState {
  let s = sim;
  for (let i = 0; i < ticks && s.outcome === "running"; i++) {
    const next = step(s);
    if (next === s) break;
    s = next;
  }
  return s;
}

// ---------------------------------------------------------------------------------------------
// The wait-for graph, for drawing.

export type GraphNode = { id: string; kind: "thread" | "lock" | "task" | "pool"; label: string; inCycle: boolean };
export type GraphEdge = { from: string; to: string; kind: "holds" | "waits"; inCycle: boolean };

/**
 * Nodes in ring order (thread, the lock it reaches for next, next thread, …) so a cycle draws as
 * a ring. "holds" edges go lock → owner; "waits" edges go thread → what it waits for.
 */
export function waitForGraph(sim: SimState): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const ring = new Set(sim.cycle);
  const cycleEdge = (from: string, to: string) => {
    const i = sim.cycle.indexOf(from);
    if (i < 0) return false;
    if (sim.mode === "pool") return ring.has(to);
    return sim.cycle[(i + 1) % sim.cycle.length] === to;
  };

  if (isLockMode(sim.mode)) {
    const nodes: GraphNode[] = [];
    sim.threads.forEach((t, i) => {
      nodes.push({ id: t.id, kind: "thread", label: t.id, inCycle: ring.has(t.id) });
      const lock = sim.lockIds[(i + 1) % sim.lockIds.length];
      nodes.push({ id: lock, kind: "lock", label: lock, inCycle: ring.has(lock) });
    });
    const edges: GraphEdge[] = [];
    for (const l of sim.lockIds) {
      const owner = sim.locks[l];
      if (owner) edges.push({ from: l, to: owner, kind: "holds", inCycle: cycleEdge(l, owner) });
    }
    for (const t of sim.threads) {
      if (t.waitingFor) edges.push({ from: t.id, to: t.waitingFor, kind: "waits", inCycle: cycleEdge(t.id, t.waitingFor) });
    }
    return { nodes, edges };
  }

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const tasks = new Map(sim.tasks.map((t) => [t.id, t]));
  const main = sim.workers.filter((w) => w.pool === "main");
  const poolLabel = `pool (${main.length})`;
  nodes.push({ id: "pool", kind: "pool", label: poolLabel, inCycle: ring.has("pool") });
  for (const w of main) {
    nodes.push({ id: w.id, kind: "thread", label: w.id, inCycle: ring.has(w.id) });
    const task = w.task ? tasks.get(w.task) : undefined;
    if (task) edges.push({ from: "pool", to: w.id, kind: "holds", inCycle: ring.has(w.id) && ring.has("pool") });
    if (task && task.state === "waiting" && task.child) {
      const child = tasks.get(task.child);
      if (child && child.state === "queued") {
        nodes.push({ id: child.id, kind: "task", label: `${child.id} queued`, inCycle: ring.has(child.id) });
        edges.push({ from: w.id, to: child.id, kind: "waits", inCycle: ring.has(w.id) && ring.has(child.id) });
        if (child.pool === "main") edges.push({ from: child.id, to: "pool", kind: "waits", inCycle: ring.has(child.id) && ring.has("pool") });
      }
    }
  }
  return { nodes, edges };
}

// ---------------------------------------------------------------------------------------------
// Coffman's four conditions.

export type ConditionKey = "mutualExclusion" | "holdAndWait" | "noPreemption" | "circularWait";
export const CONDITIONS: { key: ConditionKey; name: string; paperName: string }[] = [
  { key: "mutualExclusion", name: "Mutual exclusion", paperName: "“mutual exclusion”" },
  { key: "holdAndWait", name: "Hold and wait", paperName: "“wait for”" },
  { key: "noPreemption", name: "No preemption", paperName: "“no preemption”" },
  { key: "circularWait", name: "Circular wait", paperName: "“circular wait”" },
];

/** Which conditions can hold in a mode; a deadlock needs all four. */
export function conditionsFor(mode: Mode, separatePool = false): Record<ConditionKey, boolean> {
  const all = { mutualExclusion: true, holdAndWait: true, noPreemption: true, circularWait: true };
  switch (mode) {
    case "ordered":
      return { ...all, circularWait: false };
    case "tryFixed":
    case "tryRandom":
      return { ...all, holdAndWait: false };
    case "pool":
      return separatePool ? { ...all, circularWait: false } : all;
    default:
      return all;
  }
}

// ---------------------------------------------------------------------------------------------
// A jstack-style excerpt. The format follows HotSpot's threadService.cpp (DeadlockCycle::print_on_with)
// and vframe.cpp; addresses and stack frames are invented and trimmed.

const LOCK_ADDR: Record<LockId, string> = { A: "0x000000071a2b3c40", B: "0x000000071a2b3d10", C: "0x000000071a2b3de0" };

export function dumpExcerpt(sim: SimState): string {
  if (sim.mode === "pool") {
    const main = sim.workers.filter((w) => w.pool === "main");
    if (sim.outcome !== "deadlock") {
      return main
        .map((w, i) => `"pool-1-thread-${i + 1}"\n   java.lang.Thread.State: ${w.task ? (sim.tasks.find((t) => t.id === w.task)?.state === "waiting" ? "WAITING (parking)" : "RUNNABLE") : "WAITING (parking)  // idle, in queue.take()"}`)
        .join("\n");
    }
    const lines = main.map(
      (_, i) =>
        `"pool-1-thread-${i + 1}"\n   java.lang.Thread.State: WAITING (parking)\n\tat jdk.internal.misc.Unsafe.park(Native Method)\n\t- parking to wait for  <0x000000071a2b4${i}a8> (a java.util.concurrent.FutureTask)\n\tat java.util.concurrent.locks.LockSupport.park(LockSupport.java:…)\n\tat java.util.concurrent.FutureTask.awaitDone(FutureTask.java:…)\n\tat java.util.concurrent.FutureTask.get(FutureTask.java:…)\n\tat com.example.Orders.handle(Orders.kt:…)`,
    );
    return `${lines.join("\n\n")}\n\n// …end of dump, with no deadlock report: a FutureTask isn't an\n// ownable synchronizer, so the JVM's detector can't follow this cycle.`;
  }
  if (sim.outcome !== "deadlock") {
    return sim.threads
      .map((t) => {
        const state = threadState(sim, t);
        const detail =
          state === "BLOCKED"
            ? " (on object monitor)"
            : state === "WAITING"
              ? " (parking)"
              : state === "TIMED_WAITING"
                ? " (sleeping)"
                : "";
        return `"${t.id}"\n   java.lang.Thread.State: ${state}${detail}`;
      })
      .join("\n")
      .concat(sim.outcome === "livelock" ? '\n\n// No deadlock report: nobody is blocked for good, they just never\n// finish. Only dumps taken a few seconds apart show it.' : "");
  }
  const threads = sim.cycle.filter((_, i) => i % 2 === 0);
  const entries = threads.map((id) => {
    const i = sim.cycle.indexOf(id);
    const lock = sim.cycle[i + 1] as LockId;
    const owner = sim.cycle[(i + 2) % sim.cycle.length];
    return `"${id}":\n  waiting to lock monitor 0x… (object ${LOCK_ADDR[lock]}, a com.example.Account),\n  which is held by "${owner}"`;
  });
  return `Found one Java-level deadlock:\n=============================\n${entries.join("\n")}\n\nJava stack information for the threads listed above:\n===================================================\n…\n\nFound 1 deadlock.`;
}

// ---------------------------------------------------------------------------------------------
// "Show me" presets.

/** A setup and seed that show the mode's point quickly: for opposite order, a few transfers before the deadlock. */
export function demoSetup(mode: Mode): { setup: Setup; seed: number } {
  if (mode === "pool") return { setup: { ...DEFAULT_SETUP, poolSize: 2 }, seed: 1 };
  if (mode !== "opposite") return { setup: DEFAULT_SETUP, seed: 1 };
  for (let seed = 1; seed < 200; seed++) {
    const sim = runTicks(initialSim(mode, DEFAULT_SETUP, seed), 60);
    const done = sim.threads.reduce((sum, t) => sum + t.progress, 0);
    if (sim.outcome === "deadlock" && done >= 2 && sim.tick <= 40) return { setup: DEFAULT_SETUP, seed };
  }
  return { setup: DEFAULT_SETUP, seed: 1 };
}
