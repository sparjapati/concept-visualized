/**
 * Pure models behind the Java multithreading page.
 *
 * 1. The run model: N identical tasks, each an I/O wait followed by some CPU work (or CPU only),
 *    submitted at t = 0 and run under one of the steps of the chain (a thread per task, a fixed pool,
 *    Future + get, CompletableFuture on the common pool or on your own pool, virtual threads). It is a
 *    discrete-time scheduler with 1 ms ticks over CORES cores: platform threads are time-sliced
 *    round-robin by the "OS" one tick at a time, a blocked platform thread keeps its thread for the
 *    whole I/O wait, and a virtual thread unmounts while it waits and, once mounted, runs until it
 *    blocks or finishes (the JDK scheduler does no time sharing, JEP 444).
 * 2. A timeline of Future.get versus CompletableFuture chaining for one three-call request.
 *
 * Every number here (cores, thread limit, stack sizes, task durations) is illustrative.
 */

export type Mode = "thread" | "pool" | "future" | "cf-common" | "cf-pool" | "virtual";
export type Workload = "io" | "cpu";

export const MODES: Mode[] = ["thread", "pool", "future", "cf-common", "cf-pool", "virtual"];

/** Illustrative machine: 4 cores. */
export const CORES = 4;
/** ForkJoinPool.commonPool() defaults to availableProcessors() - 1 (at least 1). */
export const COMMON_POOL_SIZE = Math.max(1, CORES - 1);
/** Illustrative: the real limit depends on the OS (ulimit -u, kernel.threads-max), memory and -Xss. */
export const OS_THREAD_LIMIT = 1000;
/** Illustrative: the default -Xss is platform-dependent (1 MB on Linux/x64, 2 MB on macOS/AArch64). */
export const PLATFORM_STACK_MB = 1;
/** Illustrative: a virtual thread's stack lives on the heap and grows and shrinks; shallow ones are small. */
export const VIRTUAL_STACK_KB = 2;

export const WORKLOADS: Record<Workload, { ioMs: number; cpuMs: number }> = {
  io: { ioMs: 100, cpuMs: 5 },
  cpu: { ioMs: 0, cpuMs: 40 },
};
export const TASK_COUNTS = [100, 400, 2000] as const;
export const POOL_SIZES = [4, 20, 100] as const;

export type RunConfig = { mode: Mode; workload: Workload; tasks: number; poolSize: number };

type Worker = { id: number; phase: "io" | "cpu" | "idle"; left: number; skipIo: boolean };

export type RunState = {
  config: RunConfig;
  now: number;
  workers: Worker[];
  /** Ids of workers in their CPU phase, in the order they will get a core. */
  ready: number[];
  /** Tasks submitted but not started (the executor's queue). */
  queued: number;
  done: number;
  failed: number;
  latencySum: number;
  finishedAtMs: number | null;
  /** Workers that ran on a core in the last tick. */
  lastRun: number[];
};

/** Does this step create one thread per task (and let it die afterwards)? */
const perTask = (m: Mode) => m === "thread" || m === "virtual";
/** Does the submitting thread sit blocked until the results are in? */
export const callerBlocks = (m: Mode) => m !== "cf-common" && m !== "cf-pool";

/** How many threads a step runs the tasks on (before limits). */
export function threadsFor(c: RunConfig): number {
  if (c.mode === "thread") return Math.min(c.tasks, OS_THREAD_LIMIT);
  if (c.mode === "virtual") return c.tasks;
  if (c.mode === "cf-common") return Math.min(c.tasks, COMMON_POOL_SIZE);
  return Math.min(c.tasks, c.poolSize);
}

function assign(w: Worker, c: RunConfig, ready: number[], skipIo: boolean) {
  const { ioMs, cpuMs } = WORKLOADS[c.workload];
  if (ioMs > 0) {
    w.phase = "io";
    w.left = ioMs;
    w.skipIo = skipIo;
  } else {
    w.phase = "cpu";
    w.left = cpuMs;
    ready.push(w.id);
  }
}

export function initialRun(config: RunConfig): RunState {
  const n = threadsFor(config);
  const ready: number[] = [];
  const workers: Worker[] = [];
  for (let i = 0; i < n; i++) {
    const w: Worker = { id: i, phase: "idle", left: 0, skipIo: false };
    assign(w, config, ready, false);
    workers.push(w);
  }
  const failed = config.mode === "thread" ? config.tasks - n : 0;
  return {
    config,
    now: 0,
    workers,
    ready,
    queued: perTask(config.mode) ? 0 : config.tasks - n,
    done: 0,
    failed,
    latencySum: 0,
    finishedAtMs: config.tasks - failed === 0 ? 0 : null,
    lastRun: [],
  };
}

/** One 1 ms tick, mutating `s` (callers pass a private copy). */
function tick(s: RunState) {
  const c = s.config;
  const byId = new Map(s.workers.map((w) => [w.id, w]));
  const virtual = c.mode === "virtual";
  // (a) CPU: the first CORES ready workers run for 1 ms.
  const running = s.ready.slice(0, CORES);
  const finishedTask: number[] = [];
  for (const id of running) {
    const w = byId.get(id)!;
    w.left -= 1;
    if (w.left <= 0) finishedTask.push(id);
  }
  const finished = new Set(finishedTask);
  const stillRunning = running.filter((id) => !finished.has(id));
  const rest = s.ready.slice(running.length);
  // Platform threads are time-sliced: the ones that ran go to the back. Virtual threads keep their carrier.
  s.ready = virtual ? [...stillRunning, ...rest] : [...rest, ...stillRunning];
  s.lastRun = running;
  const gone = new Set<number>();
  for (const id of finishedTask) {
    const w = byId.get(id)!;
    s.done += 1;
    s.latencySum += s.now + 1;
    if (s.queued > 0) {
      s.queued -= 1;
      assign(w, c, s.ready, true);
    } else if (perTask(c.mode)) {
      gone.add(id);
    } else {
      w.phase = "idle";
    }
  }
  if (gone.size) s.workers = s.workers.filter((w) => !gone.has(w.id));
  // (b) I/O waits count down; a finished wait makes the worker ready from the next tick.
  for (const w of s.workers) {
    if (w.phase !== "io") continue;
    if (w.skipIo) {
      w.skipIo = false;
      continue;
    }
    w.left -= 1;
    if (w.left <= 0) {
      w.phase = "cpu";
      w.left = WORKLOADS[c.workload].cpuMs;
      s.ready.push(w.id);
    }
  }
  s.now += 1;
  if (s.done + s.failed >= c.tasks) s.finishedAtMs = s.now;
}

function clone(s: RunState): RunState {
  return { ...s, workers: s.workers.map((w) => ({ ...w })), ready: [...s.ready], lastRun: [...s.lastRun] };
}

/** Advances up to `ms` milliseconds, stopping early once every task is done or failed. */
export function stepRun(state: RunState, ms: number): RunState {
  if (state.finishedAtMs !== null || ms <= 0) return state;
  const s = clone(state);
  const ticks = Math.floor(ms);
  for (let i = 0; i < ticks && s.finishedAtMs === null; i++) tick(s);
  return s;
}

export function runToEnd(state: RunState): RunState {
  return stepRun(state, 10_000_000);
}

export type RunSnapshot = {
  /** OS-level threads: platform threads, or the carriers under virtual threads. */
  platformThreads: number;
  virtualThreads: number;
  running: number;
  waitingIo: number;
  ready: number;
  queued: number;
  done: number;
  failed: number;
  memoryMb: number;
  meanLatencyMs: number | null;
  finishedAtMs: number | null;
  callerBlockedMs: number;
  coreBusy: boolean[];
};

export function snapshotRun(s: RunState): RunSnapshot {
  const virtual = s.config.mode === "virtual";
  const alive = s.workers.length;
  const running = s.finishedAtMs !== null ? 0 : Math.min(CORES, s.ready.length);
  const waitingIo = s.workers.filter((w) => w.phase === "io").length;
  const platformThreads = virtual ? CORES : alive;
  const memoryMb = virtual ? CORES * PLATFORM_STACK_MB + (alive * VIRTUAL_STACK_KB) / 1024 : alive * PLATFORM_STACK_MB;
  return {
    platformThreads,
    virtualThreads: virtual ? alive : 0,
    running,
    waitingIo,
    ready: Math.max(0, s.ready.length - running),
    queued: s.queued,
    done: s.done,
    failed: s.failed,
    memoryMb: Math.round(memoryMb * 10) / 10,
    meanLatencyMs: s.done > 0 ? Math.round(s.latencySum / s.done) : null,
    finishedAtMs: s.finishedAtMs,
    callerBlockedMs: callerBlocks(s.config.mode) ? (s.finishedAtMs ?? s.now) : 0,
    coreBusy: Array.from({ length: CORES }, (_, i) => i < running),
  };
}

// ---------------------------------------------------------------------------------------------
// Future.get versus CompletableFuture for one request: user (then orders of that user) and price.

export type AsyncKind = "future" | "completable";
export type Segment = { startMs: number; endMs: number; kind: "run" | "blocked"; label: string };
export type Lane = { name: string; segments: Segment[] };
export type AsyncEvent = { atMs: number; text: string };

/** Illustrative call durations. */
export const CALLS = { user: 300, orders: 200, price: 250 } as const;

export function asyncTimeline(kind: AsyncKind): {
  lanes: Lane[];
  events: AsyncEvent[];
  finishMs: number;
  callerBlockedMs: number;
} {
  const userEnd = CALLS.user;
  const ordersEnd = userEnd + CALLS.orders;
  const priceEnd = CALLS.price;
  const finishMs = Math.max(ordersEnd, priceEnd);
  const workers: Lane[] = [
    { name: "pool-1", segments: [{ startMs: 0, endMs: userEnd, kind: "run", label: "fetchUser" }, { startMs: userEnd, endMs: ordersEnd, kind: "run", label: "fetchOrders" }] },
    { name: "pool-2", segments: [{ startMs: 0, endMs: priceEnd, kind: "run", label: "fetchPrice" }] },
  ];
  if (kind === "future") {
    return {
      lanes: [
        {
          name: "caller",
          segments: [
            { startMs: 0, endMs: userEnd, kind: "blocked", label: "user.get()" },
            { startMs: userEnd, endMs: ordersEnd, kind: "blocked", label: "orders.get()" },
          ],
        },
        ...workers,
      ],
      events: [
        { atMs: 0, text: "The caller submits fetchUser and fetchPrice, then calls user.get(): it blocks, doing nothing." },
        { atMs: priceEnd, text: "fetchPrice is done, but nobody is told: its result sits in the Future until someone calls get()." },
        { atMs: userEnd, text: "user.get() returns. Only now can the caller submit fetchOrders(user), and it blocks again on orders.get()." },
        { atMs: ordersEnd, text: `orders.get() and price.get() return; the caller combines. It was blocked for all ${finishMs} ms.` },
      ],
      finishMs,
      callerBlockedMs: finishMs,
    };
  }
  return {
    lanes: [{ name: "caller", segments: [{ startMs: 0, endMs: 1, kind: "run", label: "build chain" }] }, ...workers],
    events: [
      { atMs: 0, text: "The caller builds the chain (supplyAsync, thenCompose, thenCombine, thenAccept) and returns at once: it is free." },
      { atMs: priceEnd, text: "fetchPrice completes its stage; thenCombine waits for the other side without blocking any thread." },
      { atMs: userEnd, text: "fetchUser completes, which triggers thenCompose: fetchOrders(user) starts right away, with no get()." },
      { atMs: ordersEnd, text: `Both sides are done, so the combine and thenAccept callbacks run. Same ${finishMs} ms, zero ms of caller blocking.` },
    ],
    finishMs,
    callerBlockedMs: 0,
  };
}
