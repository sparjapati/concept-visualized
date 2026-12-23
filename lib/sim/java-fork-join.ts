/**
 * A deterministic, discrete-event model of summing an array of `n` elements on CORES illustrative
 * cores, five ways:
 *
 *   single         a plain loop on one thread;
 *   poolChunks     a fixed ThreadPoolExecutor of CORES threads: one submitter cuts the array into
 *                  chunks of `threshold` elements up front and submits each to the pool's single
 *                  shared FIFO queue, guarded by one lock;
 *   poolRecursive  the same pool, but each task splits itself: it submits its left half, computes
 *                  its right half, then blocks in Future.get() on the left half (no helping);
 *   forkJoin       a ForkJoinPool(CORES) running a RecursiveTask: fork() the left half onto the
 *                  worker's own deque, compute() the right half, then join() the left;
 *   stream         a parallel stream on ForkJoinPool.commonPool(): CORES − 1 pool workers plus the
 *                  calling thread, leaf size chosen by the stream (n ÷ (4 × parallelism), as in
 *                  OpenJDK's java.util.stream.AbstractTask), CountedCompleter-style completion
 *                  (the last child to finish completes its parent; nobody waits in join()).
 *
 * Work-stealing follows the ForkJoinPool source comments (jdk-25+36): each worker's deque supports
 * push and pop at the top by its owner (LIFO) and poll ("steal") at the base by other threads
 * (FIFO). A thief scans the other queues from a seeded pseudo-random start. A join() whose task is
 * still on top of the joiner's deque pops and runs it; if it was stolen, the joiner "helps" by
 * stealing a subtask of it from the base of another deque; only if neither works does it wait,
 * re-checking whenever a task is pushed anywhere (the source's helpJoin rescans before it blocks).
 * Simplifications (labelled on the page): no spare/compensation threads, one wake-up at a time,
 * a parked joiner doesn't rescan, and every cost is an illustrative constant below.
 */

export type Mode = "single" | "poolChunks" | "poolRecursive" | "forkJoin" | "stream";
export const MODES: Mode[] = ["single", "poolChunks", "poolRecursive", "forkJoin", "stream"];

export type FjConfig = {
  mode: Mode;
  /** Elements to sum. */
  n: number;
  /** Largest task computed sequentially (leaf size); chunk size for poolChunks. Ignored by single and stream. */
  threshold: number;
  /** Some regions of the array cost several times more per element. */
  uneven: boolean;
  /** Stream mode only: two of the common pool's workers are stuck in someone else's blocking I/O. */
  blocking: boolean;
  seed: number;
};

/** Illustrative cores (and threads per pool). */
export const CORES = 4;

// Illustrative costs, in simulated nanoseconds.
export const ELEMENT_NS = 1;
/** Creating one task object and queuing it. */
export const TASK_NS = 100;
/** One successful steal (a CAS on another thread's deque, plus cache misses). */
export const STEAL_NS = 300;
/** Holding the shared queue's lock for one offer or take. */
export const LOCK_NS = 200;
/** Combining two partial sums. */
export const COMBINE_NS = 20;
/** Unparking a sleeping thread until it runs. */
export const WAKE_NS = 5 * 1000;

/** Index of the shared queue in events: the pool's queue (pool modes) or its submission queue (forkJoin). */
export const SHARED = -1;
/** Number of cells in the array strip that shows which thread summed which part. */
export const STRIP = 96;
/** Depth of the split tree drawn (root = 0). */
export const TREE_DEPTH = 3;
/** Buckets per worker in the timeline. */
export const BUCKETS = 60;
const SEGMENTS = 64;
const HOT_SEGMENTS = 12;
const HOT_FACTOR = 6;

export const N_OPTIONS = [1000, 10 * 1000, 100 * 1000, 1000 * 1000] as const;
export const THRESHOLD_OPTIONS = [100, 1000, 10 * 1000, 100 * 1000, 250 * 1000] as const;

export const DEFAULT_CONFIG: FjConfig = { mode: "forkJoin", n: 1000 * 1000, threshold: 10 * 1000, uneven: false, blocking: false, seed: 7 };

export type PresetKey = "overhead" | "uneven" | "static" | "small" | "blocking" | "deadlock";
export const PRESETS: Record<PresetKey, Partial<FjConfig> & Pick<FjConfig, "mode">> = {
  overhead: { mode: "forkJoin", n: 1000 * 1000, threshold: 100, uneven: false, blocking: false },
  uneven: { mode: "forkJoin", n: 1000 * 1000, threshold: 10 * 1000, uneven: true, blocking: false },
  static: { mode: "poolChunks", n: 1000 * 1000, threshold: 250 * 1000, uneven: true, blocking: false },
  small: { mode: "stream", n: 1000, uneven: false, blocking: false },
  blocking: { mode: "stream", n: 1000 * 1000, uneven: false, blocking: true },
  deadlock: { mode: "poolRecursive", n: 1000 * 1000, threshold: 10 * 1000, uneven: false, blocking: false },
};

export type Role = "worker" | "caller" | "submitter";
export type Act =
  | "leaf" // summing elements
  | "split" // creating and forking/submitting subtasks
  | "combine" // adding partial sums
  | "steal" // taking a task from another deque
  | "lock" // waiting for and holding the shared queue's lock
  | "submit" // the submitter creating and queuing chunks
  | "idle" // parked: no work found
  | "join-wait" // blocked in join(): the task was stolen and there was nothing to help with
  | "get-wait" // blocked in Future.get()
  | "blocked" // stuck in blocking I/O from another user of the pool
  | "finished";

export type Cat = "work" | "overhead" | "idle" | "wait" | "blocked";
export const CATS: Cat[] = ["work", "overhead", "idle", "wait", "blocked"];
const CAT_OF: Record<Act, Cat | null> = {
  leaf: "work",
  split: "overhead",
  combine: "overhead",
  steal: "overhead",
  lock: "overhead",
  submit: "overhead",
  idle: "idle",
  "join-wait": "wait",
  "get-wait": "wait",
  blocked: "blocked",
  finished: null,
};

export type TakeHow = "pop" | "steal" | "help" | "take";

export type FjEvent =
  | { t: number; type: "act"; w: number; act: Act; task: number }
  | { t: number; type: "push"; q: number; task: number }
  | { t: number; type: "take"; q: number; w: number; task: number; how: TakeHow; joining?: boolean }
  | { t: number; type: "done"; task: number; w: number }
  | { t: number; type: "deadlock" };

export type TaskInfo = { lo: number; hi: number; depth: number; parent: number; left: number; right: number; leaf: boolean };
export type WorkerInfo = { id: number; role: Role; label: string };
export type CatTotals = Record<Cat, number>;

export type Run = {
  config: FjConfig;
  workers: WorkerInfo[];
  tasks: TaskInfo[];
  events: FjEvent[];
  totalNs: number;
  /** The same work as one plain loop. */
  seqNs: number;
  deadlock: boolean;
  /** The leaf size actually used. */
  threshold: number;
  steals: number;
  helps: number;
  perWorker: CatTotals[];
  /** [worker][bucket] → time per category in that bucket, each bucket `bucketNs` long. */
  buckets: CatTotals[][];
  bucketNs: number;
  /** Task ids drawn in the split tree (depth ≤ TREE_DEPTH), breadth-first. */
  treeIds: number[];
};

// ---------------------------------------------------------------------------------------------
// Cost model

/** mulberry32: a tiny seeded PRNG, so every run is reproducible. */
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

/** Per-segment cost weights: all 1 when even; seeded noise plus a band of HOT_FACTOR× segments when uneven. */
function weights(config: FjConfig): number[] {
  if (!config.uneven) return Array(SEGMENTS).fill(1);
  const r = rng(config.seed * 7919 + 1);
  const hotStart = Math.floor(r() * (SEGMENTS - HOT_SEGMENTS));
  return Array.from({ length: SEGMENTS }, (_, i) => (0.75 + r() * 0.5) * (i >= hotStart && i < hotStart + HOT_SEGMENTS ? HOT_FACTOR : 1));
}

/** Cost in ns of summing elements [lo, hi). */
export function makeCost(config: FjConfig): (lo: number, hi: number) => number {
  const w = weights(config);
  const seg = config.n / SEGMENTS;
  const prefix = [0];
  for (const x of w) prefix.push(prefix.at(-1)! + x * seg);
  const integral = (x: number) => {
    if (x >= config.n) return prefix[SEGMENTS];
    const s = Math.floor(x / seg);
    return prefix[s] + (x - s * seg) * w[s];
  };
  return (lo, hi) => (integral(hi) - integral(lo)) * ELEMENT_NS;
}

/** The leaf size a parallel stream picks on the common pool: sizeEstimate ÷ (parallelism × 4), at least 1. */
export function streamThreshold(n: number): number {
  return Math.max(1, Math.floor(n / (4 * (CORES - 1))));
}

// ---------------------------------------------------------------------------------------------
// The scheduler

type Frame = { task: number; phase: "start" | "finish" | "join"; forkRight: boolean };
type Rt = {
  id: number;
  role: Role;
  time: number;
  parked: boolean;
  waking: boolean;
  waitingOn: number;
  blocked: boolean;
  stack: Frame[];
  deque: number[];
  act: Act;
  since: number;
  task: number;
  totals: CatTotals;
  intervals: { from: number; to: number; cat: Cat }[];
};

const zero = (): CatTotals => ({ work: 0, overhead: 0, idle: 0, wait: 0, blocked: 0 });

export function simulate(config: FjConfig): Run {
  const { mode, n } = config;
  const cost = makeCost(config);
  const seqNs = cost(0, n);
  const threshold = mode === "stream" ? streamThreshold(n) : mode === "single" ? n : Math.max(1, config.threshold);
  const random = rng(config.seed);

  const tasks: TaskInfo[] = [];
  const done: boolean[] = [];
  const events: FjEvent[] = [];
  const shared: number[] = [];
  let lockFreeAt = 0;
  let steals = 0;
  let helps = 0;
  let finishedAt = -1;
  let deadlock = false;

  const newTask = (lo: number, hi: number, depth: number, parent: number, leaf = hi - lo <= threshold) => {
    tasks.push({ lo, hi, depth, parent, left: -1, right: -1, leaf });
    done.push(false);
    return tasks.length - 1;
  };

  const isWithin = (id: number, ancestor: number) => tasks[id].lo >= tasks[ancestor].lo && tasks[id].hi <= tasks[ancestor].hi && tasks[id].depth > tasks[ancestor].depth;

  const roles: Role[] =
    mode === "stream" ? [...Array<Role>(CORES - 1).fill("worker"), "caller"] : mode === "poolChunks" ? [...Array<Role>(CORES).fill("worker"), "submitter"] : Array<Role>(CORES).fill("worker");
  const ws: Rt[] = roles.map((role, id) => ({
    id,
    role,
    time: Infinity,
    parked: true,
    waking: false,
    waitingOn: -1,
    blocked: false,
    stack: [],
    deque: [],
    act: "idle",
    since: 0,
    task: -1,
    totals: zero(),
    intervals: [],
  }));
  const workers: WorkerInfo[] = ws.map((w) => ({
    id: w.id,
    role: w.role,
    label: w.role === "caller" ? "caller" : w.role === "submitter" ? "submitter" : mode === "stream" ? `cp-${w.id}` : `w${w.id}`,
  }));

  const setAct = (w: Rt, act: Act, now: number, task = -1) => {
    if (w.act === act && w.task === task) return;
    const cat = CAT_OF[w.act];
    if (cat && now > w.since) {
      w.totals[cat] += now - w.since;
      const last = w.intervals.at(-1);
      if (last && last.cat === cat && last.to === w.since) last.to = now;
      else w.intervals.push({ from: w.since, to: now, cat });
    }
    w.act = act;
    w.since = now;
    w.task = task;
    events.push({ t: now, type: "act", w: w.id, act, task });
  };
  for (const w of ws) events.push({ t: 0, type: "act", w: w.id, act: "idle", task: -1 });

  const run = (w: Rt, now: number) => {
    w.parked = false;
    w.time = now;
  };
  const park = (w: Rt, now: number) => {
    w.parked = true;
    w.time = Infinity;
    setAct(w, "idle", now);
  };
  /** Wakes one parked thread (the lowest id), unless one is already on its way. */
  const signal = (now: number) => {
    if (ws.some((w) => w.waking)) return;
    const w = ws.find((x) => x.parked && !x.blocked && x.role !== "submitter" && finishedAt < 0);
    if (!w) return;
    w.parked = false;
    w.waking = true;
    w.time = now + WAKE_NS;
  };
  const push = (q: number, task: number, now: number) => {
    (q === SHARED ? shared : ws[q].deque).push(task);
    events.push({ t: now, type: "push", q, task });
    // A ForkJoin joiner keeps scanning while it waits: a new task may be a subtask it can help with.
    if (mode === "forkJoin") {
      for (const x of ws) {
        if (x.act === "join-wait" && x.waitingOn >= 0 && x.id !== q && isWithin(task, x.waitingOn)) {
          x.waitingOn = -1;
          x.time = now;
        }
      }
    }
  };

  const complete = (task: number, now: number, w: Rt) => {
    done[task] = true;
    events.push({ t: now, type: "done", task, w: w.id });
    for (const x of ws) {
      if (x.waitingOn === task) {
        x.waitingOn = -1;
        // A ForkJoin joiner is still scanning and sees it at once; a thread parked in Future.get() must be unparked.
        x.time = now + (mode === "forkJoin" ? 0 : WAKE_NS);
      }
    }
  };
  const finish = (now: number) => {
    finishedAt = now;
  };

  /** Locks the shared queue at `now`; returns when the lock is released (the wait counts as lock time). */
  const withLock = (now: number) => {
    const start = Math.max(now, lockFreeAt);
    lockFreeAt = start + LOCK_NS;
    return lockFreeAt;
  };

  // --- set up each mode
  if (mode === "single") {
    const root = newTask(0, n, 0, -1, true);
    run(ws[0], 0);
    ws[0].stack.push({ task: root, phase: "start", forkRight: false });
  } else if (mode === "poolChunks") {
    const k = Math.max(1, Math.ceil(n / threshold));
    for (let i = 0; i < k; i++) newTask(Math.floor((i * n) / k), Math.floor(((i + 1) * n) / k), 1, -1, true);
    run(ws[CORES], 0);
  } else if (mode === "stream") {
    const root = newTask(0, n, 0, -1);
    const caller = ws[CORES - 1];
    run(caller, 0);
    caller.stack.push({ task: root, phase: "start", forkRight: false });
    if (config.blocking) {
      for (const w of ws.slice(0, 2)) {
        w.blocked = true;
        setAct(w, "blocked", 0);
      }
    }
  } else {
    // forkJoin and poolRecursive: an outside thread submits the root and waits for it.
    const root = newTask(0, n, 0, -1);
    push(SHARED, root, 0);
    signal(0);
  }
  let nextChunk = 0;
  let chunksDone = 0;

  const forkJoinLike = mode === "forkJoin" || mode === "stream";

  // --- one step of one thread at time `now`
  const step = (w: Rt, now: number) => {
    w.waking = false;

    if (w.role === "submitter") {
      if (nextChunk < tasks.length) {
        const id = nextChunk++;
        setAct(w, "submit", now);
        push(SHARED, id, now);
        signal(now);
        w.time = withLock(now + TASK_NS);
      } else {
        w.waitingOn = Infinity; // Future.get() on each chunk; released when the last one is done
        w.time = Infinity;
        setAct(w, "get-wait", now);
      }
      return;
    }

    if (w.stack.length === 0) {
      if (forkJoinLike) {
        const own = w.deque.at(-1);
        if (own !== undefined) {
          w.deque.pop();
          events.push({ t: now, type: "take", q: w.id, w: w.id, task: own, how: "pop" });
          w.stack.push({ task: own, phase: "start", forkRight: false });
          w.time = now;
          return;
        }
        // Scan the other queues from a random start; take the oldest task at the base.
        const queues = [...ws.filter((x) => x !== w).map((x) => x.id), ...(mode === "forkJoin" ? [SHARED] : [])];
        const start = Math.floor(random() * queues.length);
        for (let i = 0; i < queues.length; i++) {
          const q = queues[(start + i) % queues.length];
          const queue = q === SHARED ? shared : ws[q].deque;
          if (queue.length === 0) continue;
          const id = queue.shift()!;
          events.push({ t: now, type: "take", q, w: w.id, task: id, how: q === SHARED ? "take" : "steal" });
          if (q !== SHARED) steals++;
          setAct(w, "steal", now, id);
          w.stack.push({ task: id, phase: "start", forkRight: false });
          w.time = now + STEAL_NS;
          if (ws.some((x) => x.deque.length > 0)) signal(now);
          return;
        }
        park(w, now);
        return;
      }
      // Pool threads: take() from the shared FIFO queue under its lock.
      if (shared.length > 0) {
        const id = shared.shift()!;
        events.push({ t: now, type: "take", q: SHARED, w: w.id, task: id, how: "take" });
        setAct(w, "lock", now, id);
        w.stack.push({ task: id, phase: "start", forkRight: false });
        w.time = withLock(now);
        if (shared.length > 0) signal(now);
        return;
      }
      park(w, now);
      return;
    }

    const f = w.stack.at(-1)!;
    const t = tasks[f.task];
    switch (f.phase) {
      case "start": {
        if (t.leaf) {
          setAct(w, "leaf", now, f.task);
          f.phase = "finish";
          w.time = now + cost(t.lo, t.hi);
          return;
        }
        const mid = Math.floor((t.lo + t.hi) / 2);
        const left = newTask(t.lo, mid, t.depth + 1, f.task);
        const right = newTask(mid, t.hi, t.depth + 1, f.task);
        t.left = left;
        t.right = right;
        setAct(w, "split", now, f.task);
        if (mode === "stream") {
          // AbstractTask.compute(): fork one child (alternating sides) and keep splitting the other.
          const fork = f.forkRight ? right : left;
          push(w.id, fork, now);
          signal(now);
          w.stack[w.stack.length - 1] = { task: fork === left ? right : left, phase: "start", forkRight: !f.forkRight };
          w.time = now + 2 * TASK_NS;
          return;
        }
        f.phase = "join";
        w.stack.push({ task: right, phase: "start", forkRight: false });
        if (mode === "forkJoin") {
          push(w.id, left, now);
          signal(now);
          w.time = now + 2 * TASK_NS;
        } else {
          push(SHARED, left, now);
          signal(now);
          w.time = withLock(now + 2 * TASK_NS);
        }
        return;
      }
      case "finish": {
        complete(f.task, now, w);
        w.stack.pop();
        if (mode === "poolChunks") {
          chunksDone++;
          if (chunksDone === tasks.length) finish(now);
          w.time = now;
          return;
        }
        if (mode === "stream") {
          // CountedCompleter: whoever finishes the second child completes the parent, up the tree.
          let p = t.parent;
          let levels = 0;
          while (p >= 0 && done[tasks[p].left] && done[tasks[p].right]) {
            levels++;
            complete(p, now, w);
            p = tasks[p].parent;
          }
          if (done[0]) finish(now);
          if (levels > 0) setAct(w, "combine", now, t.parent);
          w.time = now + levels * COMBINE_NS;
          return;
        }
        if (f.task === 0 && w.stack.length === 0) finish(now);
        w.time = now;
        return;
      }
      case "join": {
        const left = t.left;
        if (done[left]) {
          setAct(w, "combine", now, f.task);
          f.phase = "finish";
          w.time = now + COMBINE_NS;
          return;
        }
        if (mode === "poolRecursive") {
          w.waitingOn = left;
          w.time = Infinity;
          setAct(w, "get-wait", now, left);
          return;
        }
        if (w.deque.at(-1) === left) {
          w.deque.pop();
          events.push({ t: now, type: "take", q: w.id, w: w.id, task: left, how: "pop", joining: true });
          w.stack.push({ task: left, phase: "start", forkRight: false });
          w.time = now;
          return;
        }
        // Stolen: help by running a subtask of it from the base of another deque.
        for (const x of ws) {
          if (x === w || x.deque.length === 0 || !isWithin(x.deque[0], left)) continue;
          const id = x.deque.shift()!;
          events.push({ t: now, type: "take", q: x.id, w: w.id, task: id, how: "help" });
          helps++;
          setAct(w, "steal", now, id);
          w.stack.push({ task: id, phase: "start", forkRight: false });
          w.time = now + STEAL_NS;
          return;
        }
        w.waitingOn = left;
        w.time = Infinity;
        setAct(w, "join-wait", now, left);
        return;
      }
    }
  };

  // --- the event loop: always step the thread with the earliest next time (lowest id on a tie)
  let guard = 0;
  while (finishedAt < 0) {
    let next: Rt | null = null;
    for (const w of ws) if (!w.blocked && w.waitingOn < 0 && w.time < Infinity && (!next || w.time < next.time)) next = w;
    if (!next) {
      // Nothing can run and the job isn't done: every thread is waiting on work that is queued.
      deadlock = true;
      finishedAt = Math.max(0, ...ws.map((w) => w.since));
      break;
    }
    step(next, next.time);
    if (++guard > 5 * 1000 * 1000) throw new Error("java-fork-join: scheduler did not terminate");
  }

  const totalNs = finishedAt;
  if (deadlock) events.push({ t: totalNs, type: "deadlock" });
  else for (const w of ws) setAct(w, "finished", totalNs);
  // Close the open intervals of a deadlocked run without announcing a change of state.
  if (deadlock) {
    const shown = events.length;
    for (const w of ws) setAct(w, "finished", totalNs);
    events.length = shown;
  }

  const bucketNs = Math.max(totalNs, 1) / BUCKETS;
  const buckets = ws.map((w) => {
    const b = Array.from({ length: BUCKETS }, zero);
    for (const iv of w.intervals) {
      for (let i = Math.floor(iv.from / bucketNs); i < BUCKETS && i * bucketNs < iv.to; i++) {
        const overlap = Math.min(iv.to, (i + 1) * bucketNs) - Math.max(iv.from, i * bucketNs);
        if (overlap > 0) b[i][iv.cat] += overlap;
      }
    }
    return b;
  });

  const treeIds =
    mode === "poolChunks"
      ? []
      : tasks
          .map((t, id) => ({ t, id }))
          .filter(({ t }) => t.depth <= TREE_DEPTH)
          .sort((a, b) => a.t.depth - b.t.depth || a.t.lo - b.t.lo);

  return {
    config,
    workers,
    tasks,
    events,
    totalNs,
    seqNs,
    deadlock,
    threshold,
    steals,
    helps,
    perWorker: ws.map((w) => w.totals),
    buckets,
    bucketNs,
    treeIds: treeIds.map((x) => x.id),
  };
}

export function speedup(run: Run): number {
  return run.deadlock ? 0 : run.seqNs / Math.max(run.totalNs, 1e-9);
}

export type Comparison = { mode: Mode; totalNs: number; speedup: number; deadlock: boolean };

/** The same input run every way, for the comparison bars. */
export function compareModes(config: FjConfig): Comparison[] {
  return MODES.map((mode) => {
    const r = simulate({ ...config, mode });
    return { mode, totalNs: r.totalNs, speedup: speedup(r), deadlock: r.deadlock };
  });
}

// ---------------------------------------------------------------------------------------------
// Replay: the state of every queue and thread at a moment, for the visual

export type ThreadView = { act: Act; task: number; since: number };
export type TakeView = { t: number; q: number; w: number; task: number; how: TakeHow; joining?: boolean };

export type View = {
  /** Events applied so far. */
  idx: number;
  t: number;
  deques: number[][];
  shared: number[];
  threads: ThreadView[];
  /** Per tree node (index into run.treeIds): -1 not started, else the worker that took it; `treeDone` marks finished ones. */
  treeWorker: number[];
  treeDone: boolean[];
  /** Per strip cell: the worker that summed that part of the array, or -1. */
  strip: number[];
  recentTakes: TakeView[];
  lastNote: FjEvent | null;
  done: boolean;
  deadlock: boolean;
};

const RECENT_TAKES = 8;

export function initialView(run: Run): View {
  return {
    idx: 0,
    t: 0,
    deques: run.workers.map(() => []),
    shared: [],
    threads: run.workers.map(() => ({ act: "idle", task: -1, since: 0 })),
    treeWorker: run.treeIds.map(() => -1),
    treeDone: run.treeIds.map(() => false),
    strip: Array(STRIP).fill(-1),
    recentTakes: [],
    lastNote: null,
    done: false,
    deadlock: false,
  };
}

/** Applies every event up to and including time `toT`; returns a new view (the old one is untouched). */
export function advanceView(run: Run, view: View, toT: number): View {
  if (view.idx >= run.events.length || run.events[view.idx].t > toT) return { ...view, t: Math.max(view.t, toT) };
  const v: View = {
    ...view,
    t: toT,
    deques: view.deques.map((d) => [...d]),
    shared: [...view.shared],
    threads: [...view.threads],
    treeWorker: [...view.treeWorker],
    treeDone: [...view.treeDone],
    strip: [...view.strip],
    recentTakes: [...view.recentTakes],
  };
  const treeIndex = new Map(run.treeIds.map((id, i) => [id, i]));
  const q = (i: number) => (i === SHARED ? v.shared : v.deques[i]);
  const { n } = run.config;
  while (v.idx < run.events.length && run.events[v.idx].t <= toT) {
    const e = run.events[v.idx++];
    switch (e.type) {
      case "act": {
        v.threads[e.w] = { act: e.act, task: e.task, since: e.t };
        const ti = treeIndex.get(e.task);
        if (ti !== undefined && (e.act === "leaf" || e.act === "split") && v.treeWorker[ti] < 0) v.treeWorker[ti] = e.w;
        if (e.act === "blocked") v.lastNote = e;
        break;
      }
      case "push":
        q(e.q).push(e.task);
        break;
      case "take": {
        const queue = q(e.q);
        if (e.how === "pop") queue.pop();
        else queue.shift();
        v.recentTakes.push(e);
        if (v.recentTakes.length > RECENT_TAKES) v.recentTakes.shift();
        if (e.how !== "take" || e.joining) v.lastNote = e;
        break;
      }
      case "done": {
        const t = run.tasks[e.task];
        const ti = treeIndex.get(e.task);
        if (ti !== undefined) v.treeDone[ti] = true;
        if (t.leaf) {
          const a = (t.lo / n) * STRIP;
          const b = (t.hi / n) * STRIP;
          const from = Math.ceil(a - 0.5);
          const to = Math.ceil(b - 0.5);
          if (to > from) for (let i = from; i < to; i++) v.strip[i] = e.w;
          else v.strip[Math.min(STRIP - 1, Math.floor((a + b) / 2))] = e.w;
        }
        break;
      }
      case "deadlock":
        v.deadlock = true;
        v.lastNote = e;
        break;
    }
  }
  v.done = v.idx >= run.events.length;
  return v;
}
