/**
 * A deterministic model of java.util.concurrent.ThreadPoolExecutor, following the rules in its
 * class javadoc and execute():
 *
 *   1. fewer than corePoolSize threads → start a new thread for the task, even if others are idle;
 *   2. otherwise offer the task to the work queue (an idle thread takes it at once);
 *      if the pool has no threads at all, start one so the queued task runs;
 *   3. if the queue refuses it (full, or a SynchronousQueue with no idle thread) and fewer than
 *      maximumPoolSize threads exist → start a new thread with THIS task;
 *   4. otherwise hand it to the RejectedExecutionHandler.
 *
 * Idle threads above corePoolSize die after keepAliveTime. A single submitter thread produces the
 * tasks, so CallerRunsPolicy really blocks it. All times are simulated milliseconds; arrival
 * patterns and service times are illustrative.
 */

export type QueueKind = "synchronous" | "bounded" | "unbounded";
export type Policy = "abort" | "callerRuns" | "discard" | "discardOldest";
export type PatternKey = "steady" | "burst" | "slowIo";

export type PoolConfig = {
  core: number;
  /** `Infinity` stands for Integer.MAX_VALUE. */
  max: number;
  queue: QueueKind;
  /** Only used by the bounded (ArrayBlockingQueue) queue. */
  capacity: number;
  policy: Policy;
  pattern: PatternKey;
  keepAliveMs: number;
};

/** When task `i` is meant to be submitted, and how long each task runs. `plannedAt` must not decrease. */
export type Arrivals = { plannedAt: (i: number) => number; serviceMs: number; count?: number };

/** How a task left execute(). */
export type Route =
  | "new-core" // step 1: a new thread below core
  | "reused" // step 2: offered to the queue and taken at once by an idle thread
  | "queued" // step 2: waits in the queue
  | "new-extra" // step 3: queue refused, a new thread above core
  | "caller" // step 4: CallerRunsPolicy, the submitter runs it
  | "aborted" // step 4: AbortPolicy, RejectedExecutionException
  | "discarded" // step 4: DiscardPolicy (or DiscardOldest with nothing queued)
  | "evicted"; // an older queued task dropped by DiscardOldestPolicy

export type Step = 1 | 2 | 3 | 4;

export type Decision = {
  taskId: number;
  atMs: number;
  step: Step;
  route: Route;
  /** Pool size and queue length just before the decision. */
  poolBefore: number;
  queueBefore: number;
  /** Set when DiscardOldestPolicy dropped this task from the head of the queue to make room. */
  evictedId?: number;
  /** A queued task for which a thread was started because the pool was empty (core = 0). */
  startedThread?: boolean;
};

export type LiveTask = { id: number; plannedMs: number; serviceMs: number; startMs: number | null };

export type Worker = {
  id: number;
  task: LiveTask | null;
  busyUntil: number;
  idleSince: number;
  /** Whether its current wait for work times out (it was above core when it went idle). */
  timed: boolean;
};

/** A recent decision, for the animated dot from the submitter to where the task went. */
export type Flight = { taskId: number; route: Route; atMs: number; workerId: number | null };
/** A finished or rejected task. `latencyMs` (planned arrival → completion) is null for a dropped task. */
export type Outcome = { taskId: number; route: Route; latencyMs: number | null; atMs: number };
export type Sample = { t: number; queue: number; pool: number };

export type Totals = {
  submitted: number;
  completed: number;
  rejected: number;
  callerRan: number;
  largestPool: number;
  latencySum: number;
  latencyMax: number;
};

export type PoolSim = {
  config: PoolConfig;
  arrivals: Arrivals;
  now: number;
  workers: Worker[];
  queue: LiveTask[];
  /** The task CallerRunsPolicy made the submitter run, if any. */
  callerTask: LiveTask | null;
  nextIndex: number;
  nextWorkerId: number;
  nextSampleAt: number;
  flights: Flight[];
  recent: Outcome[];
  samples: Sample[];
  /** The latest decisions, oldest first (capped at LOG_MAX). */
  log: Decision[];
  totals: Totals;
};

export const SAMPLE_MS = 100;
/** How much history the chart shows. */
export const VIEW_MS = 15 * 1000;
/** How long a submitted task's dot takes to fly to where it went. */
export const FLIGHT_MS = 400;
export const RECENT_MAX = 40;
const LOG_MAX = 200;

export const PATTERNS: Record<PatternKey, Arrivals & { label: string; hint: string }> = {
  steady: { label: "Steady", hint: "a task every 250 ms, each runs 750 ms", plannedAt: (i) => i * 250, serviceMs: 750 },
  burst: {
    label: "Burst",
    hint: "25 tasks in 1 s every 8 s, each runs 600 ms",
    plannedAt: (i) => Math.floor(i / 25) * 8 * 1000 + (i % 25) * 40,
    serviceMs: 600,
  },
  slowIo: { label: "Slow I/O", hint: "a task every 100 ms, each waits 3 s on I/O", plannedAt: (i) => i * 100, serviceMs: 3 * 1000 },
};

export const DEFAULT_CONFIG: PoolConfig = {
  core: 2,
  max: 4,
  queue: "bounded",
  capacity: 4,
  policy: "abort",
  pattern: "steady",
  keepAliveMs: 2 * 1000,
};

export type PresetKey = "unbounded" | "cached" | "callerRuns" | "abortBurst";

export const PRESETS: Record<PresetKey, Partial<PoolConfig> & Pick<PoolConfig, "core" | "max">> = {
  /** newFixedThreadPool-style: max is set but never used. */
  unbounded: { core: 2, max: 8, queue: "unbounded", policy: "abort", pattern: "burst" },
  /** newCachedThreadPool: core 0, unbounded max, direct hand-off. */
  cached: { core: 0, max: Infinity, queue: "synchronous", policy: "abort", pattern: "slowIo" },
  callerRuns: { core: 2, max: 4, queue: "bounded", capacity: 4, policy: "callerRuns", pattern: "slowIo" },
  abortBurst: { core: 2, max: 4, queue: "bounded", capacity: 4, policy: "abort", pattern: "burst" },
};

/** ThreadPoolExecutor's constructor throws unless 0 ≤ core ≤ max and max > 0. */
export function clampConfig(config: PoolConfig): PoolConfig {
  const core = Math.max(0, config.core);
  return { ...config, core, max: Math.max(config.max, core, 1), capacity: Math.max(1, config.capacity) };
}

export function initialPool(config: PoolConfig, arrivals: Arrivals = PATTERNS[config.pattern]): PoolSim {
  return {
    config: clampConfig(config),
    arrivals,
    now: 0,
    workers: [],
    queue: [],
    callerTask: null,
    nextIndex: 0,
    nextWorkerId: 0,
    nextSampleAt: 0,
    flights: [],
    recent: [],
    samples: [],
    log: [],
    totals: { submitted: 0, completed: 0, rejected: 0, callerRan: 0, largestPool: 0, latencySum: 0, latencyMax: 0 },
  };
}

export function counts(sim: PoolSim) {
  const active = sim.workers.filter((w) => w.task).length;
  return { pool: sim.workers.length, active, idle: sim.workers.length - active, queued: sim.queue.length };
}

export function callerEndsAt(sim: PoolSim): number {
  const t = sim.callerTask;
  return t && t.startMs !== null ? t.startMs + t.serviceMs : Infinity;
}

export function nextSubmissionAt(sim: PoolSim): number {
  const { arrivals, nextIndex } = sim;
  if (arrivals.count !== undefined && nextIndex >= arrivals.count) return Infinity;
  // A submitter that fell behind (it was running a task itself) submits the backlog as soon as it's free.
  return Math.max(arrivals.plannedAt(nextIndex), sim.now, sim.callerTask ? callerEndsAt(sim) : -Infinity);
}

const timeoutAt = (w: Worker, keepAliveMs: number) => (!w.task && w.timed ? w.idleSince + keepAliveMs : Infinity);

/** Runs the pool forward to `toMs`, processing every event up to and including that instant. */
export function advance(sim: PoolSim, toMs: number): PoolSim {
  if (toMs < sim.now) return sim;
  const s: PoolSim = {
    ...sim,
    workers: sim.workers.map((w) => ({ ...w })),
    queue: [...sim.queue],
    flights: [...sim.flights],
    recent: [...sim.recent],
    samples: [...sim.samples],
    log: [...sim.log],
    totals: { ...sim.totals },
  };
  const { keepAliveMs } = s.config;

  for (;;) {
    const workerDone = Math.min(...s.workers.map((w) => (w.task ? w.busyUntil : Infinity)));
    const timeout = Math.min(...s.workers.map((w) => timeoutAt(w, keepAliveMs)));
    const callerDone = callerEndsAt(s);
    const submit = nextSubmissionAt(s);
    const tEvent = Math.min(workerDone, callerDone, timeout, submit);

    const until = Math.min(tEvent, toMs);
    while (s.nextSampleAt <= until) {
      s.samples.push({ t: s.nextSampleAt, queue: s.queue.length, pool: s.workers.length });
      s.nextSampleAt += SAMPLE_MS;
    }
    if (tEvent > toMs) break;
    s.now = tEvent;

    // One kind of event per pass, in a fixed order, so equal times resolve the same way every run:
    // completions free threads before timeouts and new submissions are looked at.
    if (workerDone === tEvent) {
      for (const w of s.workers) if (w.task && w.busyUntil === tEvent) finishWorker(s, w);
    } else if (callerDone === tEvent) {
      complete(s, s.callerTask!, "caller");
      s.callerTask = null;
    } else if (timeout === tEvent) {
      for (const w of [...s.workers]) {
        if (timeoutAt(w, keepAliveMs) !== tEvent) continue;
        // getTask() re-checks after the timed poll: the thread exits only if the pool is still above core.
        if (s.workers.length > s.config.core) s.workers = s.workers.filter((x) => x.id !== w.id);
        else w.timed = false;
      }
    } else {
      const i = s.nextIndex++;
      s.totals.submitted++;
      execute(s, { id: i, plannedMs: s.arrivals.plannedAt(i), serviceMs: s.arrivals.serviceMs, startMs: null });
    }
  }

  s.now = toMs;
  s.flights = s.flights.filter((f) => f.atMs > toMs - FLIGHT_MS);
  s.samples = s.samples.filter((p) => p.t >= toMs - VIEW_MS);
  if (s.log.length > LOG_MAX) s.log = s.log.slice(-LOG_MAX);
  return s;
}

function complete(s: PoolSim, task: LiveTask, route: Route) {
  const latency = s.now - task.plannedMs;
  s.totals.completed++;
  s.totals.latencySum += latency;
  s.totals.latencyMax = Math.max(s.totals.latencyMax, latency);
  pushOutcome(s, { taskId: task.id, route, latencyMs: latency, atMs: s.now });
}

function pushOutcome(s: PoolSim, o: Outcome) {
  s.recent.push(o);
  if (s.recent.length > RECENT_MAX) s.recent.shift();
}

function startOn(s: PoolSim, w: Worker, task: LiveTask) {
  w.task = { ...task, startMs: s.now };
  w.busyUntil = s.now + task.serviceMs;
  w.timed = false;
}

function finishWorker(s: PoolSim, w: Worker) {
  const task = w.task!;
  complete(s, task, routeOf(s, task.id));
  w.task = null;
  const next = s.queue.shift();
  if (next) {
    startOn(s, w, next);
  } else {
    w.idleSince = s.now;
    w.timed = s.workers.length > s.config.core;
  }
}

/** The route a running task took, for colouring its outcome. */
function routeOf(s: PoolSim, taskId: number): Route {
  return s.log.findLast((d) => d.taskId === taskId)?.route ?? "queued";
}

function addWorker(s: PoolSim, task: LiveTask | null): Worker {
  const w: Worker = { id: s.nextWorkerId++, task: null, busyUntil: s.now, idleSince: s.now, timed: false };
  s.workers.push(w);
  s.totals.largestPool = Math.max(s.totals.largestPool, s.workers.length);
  const first = task ?? s.queue.shift();
  if (first) startOn(s, w, first);
  return w;
}

/**
 * The idle thread that takes an offered task. LinkedBlockingQueue/ArrayBlockingQueue wake waiting
 * threads in arrival order; the non-fair SynchronousQueue (what newCachedThreadPool uses) is
 * implemented as a stack, so the most recently idle thread gets it. Its javadoc doesn't promise
 * an order; this is the sim's deterministic choice.
 */
function pickIdle(s: PoolSim): Worker | undefined {
  const idle = s.workers.filter((w) => !w.task);
  if (idle.length === 0) return undefined;
  const lifo = s.config.queue === "synchronous";
  return idle.reduce((a, b) => {
    if (a.idleSince !== b.idleSince) return (lifo ? b.idleSince > a.idleSince : b.idleSince < a.idleSince) ? b : a;
    return (lifo ? b.id > a.id : b.id < a.id) ? b : a;
  });
}

function canQueue(s: PoolSim): boolean {
  if (s.config.queue === "unbounded") return true;
  if (s.config.queue === "bounded") return s.queue.length < s.config.capacity;
  return false; // SynchronousQueue holds nothing: offer() succeeds only when a thread is waiting
}

function execute(s: PoolSim, task: LiveTask, evictedId?: number) {
  const { core, max, policy } = s.config;
  const before = { poolBefore: s.workers.length, queueBefore: s.queue.length };
  const decide = (step: Step, route: Route, workerId: number | null, extra: Partial<Decision> = {}) => {
    s.log.push({ taskId: task.id, atMs: s.now, step, route, ...before, ...(evictedId !== undefined && { evictedId }), ...extra });
    s.flights.push({ taskId: task.id, route, atMs: s.now, workerId });
  };

  if (s.workers.length < core) {
    const w = addWorker(s, task);
    return decide(1, "new-core", w.id);
  }

  const idle = pickIdle(s);
  if (idle) {
    startOn(s, idle, task);
    return decide(2, "reused", idle.id);
  }
  if (canQueue(s)) {
    s.queue.push(task);
    if (s.workers.length === 0) {
      const w = addWorker(s, null);
      return decide(2, "queued", w.id, { startedThread: true });
    }
    return decide(2, "queued", null);
  }

  if (s.workers.length < max) {
    const w = addWorker(s, task);
    return decide(3, "new-extra", w.id);
  }

  // Step 4: the RejectedExecutionHandler.
  switch (policy) {
    case "callerRuns":
      s.callerTask = { ...task, startMs: s.now };
      s.totals.callerRan++;
      return decide(4, "caller", null);
    case "discardOldest": {
      const oldest = s.queue.shift();
      if (oldest) {
        s.totals.rejected++;
        pushOutcome(s, { taskId: oldest.id, route: "evicted", latencyMs: null, atMs: s.now });
        // DiscardOldestPolicy polls the head, then calls execute() again with the new task.
        return execute(s, task, oldest.id);
      }
      // Nothing queued to drop (SynchronousQueue). The real policy retries execute() straight away;
      // the sim drops the new task instead.
      s.totals.rejected++;
      pushOutcome(s, { taskId: task.id, route: "discarded", latencyMs: null, atMs: s.now });
      return decide(4, "discarded", null);
    }
    case "discard":
    case "abort": {
      const route: Route = policy === "abort" ? "aborted" : "discarded";
      s.totals.rejected++;
      pushOutcome(s, { taskId: task.id, route, latencyMs: null, atMs: s.now });
      return decide(4, route, null);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Sizing

/**
 * Goetz et al., Java Concurrency in Practice (2006), §8.2:
 * N_threads = N_cpu × U_cpu × (1 + W/C), for target CPU utilisation U_cpu (0–1) and a task that
 * waits W for every C it computes.
 */
export function goetzThreads(cpus: number, utilisation: number, waitMs: number, computeMs: number): number {
  return cpus * utilisation * (1 + waitMs / computeMs);
}

/** Little's law, L = λ × W: tasks in the system = arrival rate × time each spends in it. */
export function littlesLaw(perSecond: number, secondsEach: number): number {
  return perSecond * secondsEach;
}

// ---------------------------------------------------------------------------------------------
// ScheduledThreadPoolExecutor: fixed rate vs fixed delay

export type ScheduleMode = "fixedRate" | "fixedDelay";
export type ScheduledRun = { start: number; end: number; failed: boolean };

/**
 * The runs of one periodic task (initial delay 0) whose i-th run takes `durations[i]`, up to
 * `untilMs`. Fixed rate aims at 0, P, 2P…; a run that overruns makes the next start late, never
 * concurrently. Fixed delay waits P after each run ends. A run listed in `failAt` throws, and per
 * ScheduledExecutorService's javadoc every later run is suppressed.
 */
export function scheduleRuns(
  mode: ScheduleMode,
  periodMs: number,
  durations: readonly number[],
  untilMs: number,
  failAt?: number,
): ScheduledRun[] {
  const runs: ScheduledRun[] = [];
  let prevEnd = -Infinity;
  for (let i = 0; ; i++) {
    const d = durations[i % durations.length];
    const start = i === 0 ? 0 : mode === "fixedRate" ? Math.max(i * periodMs, prevEnd) : prevEnd + periodMs;
    if (start >= untilMs) break;
    const failed = failAt === i;
    runs.push({ start, end: start + d, failed });
    if (failed) break;
    prevEnd = start + d;
  }
  return runs;
}
