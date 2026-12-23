/**
 * A deterministic model of the JDK's virtual-thread scheduler next to a fixed platform-thread pool,
 * following JEP 444 (final in JDK 21) and JEP 491 (JDK 24):
 *
 * - Virtual mode: every task is its own virtual thread, runnable from t = 0
 *   (Executors.newVirtualThreadPerTaskExecutor()). CARRIERS carrier threads (the scheduler's
 *   parallelism, by default the number of processors) mount runnable virtual threads in FIFO order.
 *   A virtual thread that blocks on I/O, or parks waiting for a Semaphore permit, unmounts: its stack
 *   moves to the heap and the carrier mounts the next runnable one. When the I/O completes it is
 *   runnable again and resumes on whichever carrier is free. A pinned virtual thread (inside
 *   synchronized on JDK 21–23, or under a native frame on any JDK) keeps its carrier through the I/O,
 *   and the scheduler does not add a carrier to make up for it.
 * - Platform mode: a fixed pool of `poolSize` platform threads takes tasks from a FIFO queue; a
 *   thread stays with its task through every wait. Threads that want the CPU share the same CARRIERS
 *   cores equally (a fluid stand-in for the OS's time slicing).
 *
 * One FIFO queue stands in for the ForkJoinPool's per-carrier queues and work stealing. The scheduler
 * does no time sharing (JEP 444), so a mounted virtual thread keeps its carrier until it blocks or
 * ends. Time advances in fixed ticks; all durations are illustrative.
 */

export type Mode = "virtual" | "platform";
export type Workload = "io" | "cpu";
/**
 * Where the task's blocking I/O happens:
 * none: plain code; sync21: inside synchronized on JDK 21–23 (pins); sync24: the same code on
 * JDK 24+ (JEP 491: unmounts); native: under a native frame (a JNI call back into Java that blocks; pins).
 */
export type Pinning = "none" | "sync21" | "sync24" | "native";

export type VtConfig = {
  mode: Mode;
  workload: Workload;
  pinning: Pinning;
  tasks: number;
  /** Platform mode only: the fixed pool's size. */
  poolSize: number;
  /** Semaphore permits guarding the I/O (the "DB"); 0 = no semaphore. A fair semaphore: the longest waiter gets a released permit. */
  permits: number;
};

export type Phase = { kind: "cpu" | "io"; ms: number };

export type TaskStatus =
  | "runnable" // virtual: waiting for a carrier
  | "queued" // platform: waiting in the pool's queue for a thread
  | "running" // on a carrier / thread, using the CPU
  | "pinnedIo" // virtual: blocked in I/O while pinned, so the carrier is held
  | "parkedIo" // virtual: unmounted, blocked in I/O, stack on the heap
  | "blockedIo" // platform: the thread is blocked in I/O
  | "waitPermit" // waiting in Semaphore.acquire() (virtual: unmounted; platform: thread held)
  | "done";

export type Task = {
  id: number;
  status: TaskStatus;
  phase: number;
  /** Simulated ms left in the current phase. */
  remaining: number;
  /** The carrier (virtual) or pool thread (platform) it is on, or null. */
  slot: number | null;
  holdsPermit: boolean;
  doneAt: number | null;
};

export type VtEventKind = "mount" | "unmount" | "pinned" | "resume" | "waitPermit" | "permit" | "done";
export type VtEvent = { atMs: number; kind: VtEventKind; taskId: number; slot: number | null };

export type VtSim = {
  config: VtConfig;
  phases: Phase[];
  now: number;
  tasks: Task[];
  /** FIFO of task ids waiting for a carrier (virtual) or a pool thread (platform). */
  queue: number[];
  /** FIFO of task ids waiting for a permit. */
  permitWaiters: number[];
  freePermits: number;
  mounts: number;
  unmounts: number;
  finishedAt: number | null;
  /** The latest events, oldest first (capped). */
  log: VtEvent[];
};

export const TICK_MS = 10;
/** Illustrative: a 4-core machine, so the scheduler's default parallelism is 4 carriers. */
export const CARRIERS = 4;
const LOG_MAX = 40;
const EPS = 1e-9;

export const IO_PHASES: Phase[] = [
  { kind: "cpu", ms: 20 },
  { kind: "io", ms: 300 },
  { kind: "cpu", ms: 20 },
];
export const CPU_PHASES: Phase[] = [{ kind: "cpu", ms: 340 }];

export const phasesFor = (w: Workload): Phase[] => (w === "io" ? IO_PHASES : CPU_PHASES);

/** Whether blocking I/O in this code path keeps the carrier (JEP 444 pinning, minus what JEP 491 removed). */
export const pinsDuringIo = (p: Pinning): boolean => p === "sync21" || p === "native";

export const DEFAULT_VT_CONFIG: VtConfig = { mode: "virtual", workload: "io", pinning: "none", tasks: 32, poolSize: 4, permits: 0 };

export type VtPresetKey = "virtual" | "platform4" | "platform32" | "cpuVirtual" | "cpuPlatform" | "pinSync21" | "pinSync24" | "pinNative" | "semaphore";

export const VT_PRESETS: Record<VtPresetKey, Partial<VtConfig>> = {
  virtual: { mode: "virtual", workload: "io", pinning: "none", permits: 0, tasks: 32 },
  platform4: { mode: "platform", workload: "io", poolSize: 4, permits: 0, tasks: 32 },
  platform32: { mode: "platform", workload: "io", poolSize: 32, permits: 0, tasks: 32 },
  cpuVirtual: { mode: "virtual", workload: "cpu", pinning: "none", permits: 0, tasks: 32 },
  cpuPlatform: { mode: "platform", workload: "cpu", poolSize: 32, permits: 0, tasks: 32 },
  pinSync21: { mode: "virtual", workload: "io", pinning: "sync21", permits: 0, tasks: 32 },
  pinSync24: { mode: "virtual", workload: "io", pinning: "sync24", permits: 0, tasks: 32 },
  pinNative: { mode: "virtual", workload: "io", pinning: "native", permits: 0, tasks: 32 },
  semaphore: { mode: "virtual", workload: "io", pinning: "none", permits: 4, tasks: 32 },
};

export function initialVt(config: VtConfig): VtSim {
  const phases = phasesFor(config.workload);
  const status: TaskStatus = config.mode === "virtual" ? "runnable" : "queued";
  const tasks: Task[] = Array.from({ length: config.tasks }, (_, id) => ({
    id,
    status,
    phase: 0,
    remaining: phases[0].ms,
    slot: null,
    holdsPermit: false,
    doneAt: null,
  }));
  return {
    config,
    phases,
    now: 0,
    tasks,
    queue: tasks.map((t) => t.id),
    permitWaiters: [],
    freePermits: config.permits,
    mounts: 0,
    unmounts: 0,
    finishedAt: config.tasks === 0 ? 0 : null,
    log: [],
  };
}

const slotCount = (c: VtConfig) => (c.mode === "virtual" ? CARRIERS : c.poolSize);

function clone(sim: VtSim): VtSim {
  return {
    ...sim,
    tasks: sim.tasks.map((t) => ({ ...t })),
    queue: [...sim.queue],
    permitWaiters: [...sim.permitWaiters],
    log: [...sim.log],
  };
}

function emit(s: VtSim, atMs: number, kind: VtEventKind, t: Task, slot: number | null = t.slot) {
  s.log.push({ atMs, kind, taskId: t.id, slot });
}

/** Leaves the carrier (virtual threads only). */
function unmount(s: VtSim, t: Task, atMs: number) {
  const slot = t.slot;
  t.slot = null;
  s.unmounts++;
  emit(s, atMs, "unmount", t, slot);
}

/** The task has reached an I/O phase: get a permit if needed, then block (unmounted unless pinned). */
function startIo(s: VtSim, t: Task, atMs: number) {
  const { config } = s;
  if (config.permits > 0 && !t.holdsPermit) {
    if (s.freePermits > 0) {
      s.freePermits--;
      t.holdsPermit = true;
    } else {
      t.status = "waitPermit";
      s.permitWaiters.push(t.id);
      // Semaphore.acquire() parks through LockSupport: a virtual thread unmounts, a platform thread is held.
      // The sim acquires outside any synchronized/native section, so even "pinned" code unmounts here.
      if (config.mode === "virtual") unmount(s, t, atMs);
      emit(s, atMs, "waitPermit", t, null);
      return;
    }
  }
  if (config.mode === "platform") {
    t.status = "blockedIo";
  } else if (pinsDuringIo(config.pinning)) {
    t.status = "pinnedIo";
    emit(s, atMs, "pinned", t);
  } else {
    t.status = "parkedIo";
    unmount(s, t, atMs);
  }
}

/** Moves the task past a finished phase. */
function nextPhase(s: VtSim, t: Task, atMs: number) {
  t.phase++;
  if (t.phase >= s.phases.length) {
    t.status = "done";
    t.doneAt = atMs;
    emit(s, atMs, "done", t);
    t.slot = null;
    return;
  }
  const p = s.phases[t.phase];
  t.remaining = p.ms;
  if (p.kind === "io") startIo(s, t, atMs);
  else t.status = "running";
}

function releasePermit(s: VtSim, t: Task, atMs: number) {
  if (!t.holdsPermit) return;
  t.holdsPermit = false;
  const nextId = s.permitWaiters.shift();
  if (nextId === undefined) {
    s.freePermits++;
    return;
  }
  // Fair hand-off: the longest waiter gets the permit.
  const w = s.tasks[nextId];
  w.holdsPermit = true;
  emit(s, atMs, "permit", w);
  if (s.config.mode === "platform") {
    w.status = "blockedIo"; // its thread was waiting in acquire(); it goes straight on to the I/O
  } else {
    w.status = "runnable"; // unparked: it needs a carrier to carry on
    s.queue.push(w.id);
  }
}

/** One tick: [now, now + TICK_MS). */
export function stepVt(sim: VtSim): VtSim {
  if (sim.finishedAt !== null) return sim;
  const s = clone(sim);
  const { config } = s;
  const t0 = s.now;
  const t1 = t0 + TICK_MS;

  // 1. Free carriers / pool threads take the next queued task, at the start of the tick.
  const taken = new Set(s.tasks.filter((t) => t.slot !== null).map((t) => t.slot));
  for (let slot = 0; slot < slotCount(config); slot++) {
    while (!taken.has(slot) && s.queue.length > 0) {
      const t = s.tasks[s.queue.shift()!];
      t.slot = slot;
      if (config.mode === "virtual") {
        s.mounts++;
        emit(s, t0, "mount", t);
      }
      if (s.phases[t.phase].kind === "io") {
        // A woken semaphore waiter that now holds its permit: it starts the I/O at once.
        startIo(s, t, t0);
        if (t.slot !== null) taken.add(slot);
      } else {
        t.status = "running";
        taken.add(slot);
      }
    }
  }

  // Who was doing what at the start of the tick (transitions below must not double-count).
  const inIo = s.tasks.filter((t) => t.status === "parkedIo" || t.status === "pinnedIo" || t.status === "blockedIo");
  const onCpu = s.tasks.filter((t) => t.status === "running");

  // 2. I/O progresses; completions release their permit and resume.
  for (const t of inIo) {
    t.remaining -= TICK_MS;
    if (t.remaining > EPS) continue;
    releasePermit(s, t, t1);
    const wasParked = t.status === "parkedIo";
    nextPhase(s, t, t1);
    if (t.status === "running" && wasParked) {
      // Ready again: back to the scheduler, to resume on whichever carrier is free.
      t.status = "runnable";
      s.queue.push(t.id);
      emit(s, t1, "resume", t, null);
    }
  }

  // 3. CPU progresses. Each carrier is a core; platform threads share the cores equally.
  const share = config.mode === "virtual" ? 1 : Math.min(1, CARRIERS / Math.max(1, onCpu.length));
  for (const t of onCpu) {
    t.remaining -= TICK_MS * share;
    if (t.remaining <= EPS) nextPhase(s, t, t1);
  }

  s.now = t1;
  if (s.tasks.every((t) => t.status === "done")) s.finishedAt = t1;
  if (s.log.length > LOG_MAX) s.log = s.log.slice(-LOG_MAX);
  return s;
}

/** Runs whole ticks up to `toMs`. */
export function advanceVt(sim: VtSim, toMs: number): VtSim {
  let s = sim;
  while (s.finishedAt === null && s.now + TICK_MS <= toMs) s = stepVt(s);
  return s;
}

/** Runs the configuration to completion (capped at a minute of simulated time). */
export function runToEnd(config: VtConfig): VtSim {
  return advanceVt(initialVt(config), 60 * 1000);
}

export function vtCounts(sim: VtSim) {
  const by = (s: TaskStatus) => sim.tasks.filter((t) => t.status === s).length;
  const done = by("done");
  const elapsed = sim.finishedAt ?? sim.now;
  return {
    mounted: sim.tasks.filter((t) => t.slot !== null).length,
    running: by("running"),
    pinned: by("pinnedIo"),
    parked: by("parkedIo"),
    blocked: by("blockedIo"),
    waitingPermit: by("waitPermit"),
    runnable: by("runnable") + by("queued"),
    done,
    /** Tasks finished per simulated second. */
    throughput: elapsed > 0 ? (done * 1000) / elapsed : 0,
  };
}

/** Illustrative: a reserved platform-thread stack (the Linux/x64 -Xss default is 1 MB). */
export const PLATFORM_STACK_KB = 1024;
/** Illustrative: a shallow virtual-thread stack chunk on the heap; deeper stacks take more. */
export const VIRTUAL_STACK_KB = 1;

/**
 * Illustrative memory for the threads alone: a reserved stack per platform thread (the pool, or the
 * carriers), plus a small heap stack chunk per live virtual thread.
 */
export function memoryEstimate(config: VtConfig, liveVirtual: number) {
  if (config.mode === "platform") return { kb: config.poolSize * PLATFORM_STACK_KB };
  return { kb: CARRIERS * PLATFORM_STACK_KB + liveVirtual * VIRTUAL_STACK_KB };
}

// ---------------------------------------------------------------------------------------------
// Structured concurrency vs CompletableFuture.allOf

export type ScopeMode = "structured" | "allOf";
export type SubtaskSpec = { name: string; durationMs: number; failsAtMs?: number };
export type SubtaskRun = SubtaskSpec & { start: number; end: number; outcome: "success" | "failed" | "cancelled" };

/** Illustrative: three subtasks of one request; one fails early. */
export const SUBTASKS: SubtaskSpec[] = [
  { name: "findUser", durationMs: 400 },
  { name: "fetchOrder", durationMs: 600, failsAtMs: 150 },
  { name: "fetchPrice", durationMs: 600 },
];
/** Illustrative: how long an interrupted subtask takes to notice and stop. */
export const CANCEL_LATENCY_MS = 20;

/**
 * StructuredTaskScope with the default policy (open() in JDK 25+, ShutdownOnFailure in JDK 21–24):
 * the first failure cancels the scope, which interrupts the unfinished siblings; join() throws, and
 * close() waits until they have stopped. CompletableFuture.allOf completes (exceptionally) only once
 * every future is complete, and nothing interrupts the siblings.
 */
export function scopeTimeline(mode: ScopeMode, specs: SubtaskSpec[], cancelLatencyMs = CANCEL_LATENCY_MS) {
  const failAt = Math.min(...specs.map((s) => s.failsAtMs ?? Infinity));
  const subtasks: SubtaskRun[] = specs.map((s) => {
    if (s.failsAtMs !== undefined) return { ...s, start: 0, end: s.failsAtMs, outcome: "failed" };
    if (mode === "structured" && failAt < s.durationMs) {
      return { ...s, start: 0, end: Math.min(s.durationMs, failAt + cancelLatencyMs), outcome: "cancelled" };
    }
    return { ...s, start: 0, end: s.durationMs, outcome: "success" };
  });
  const ownerThrowsAt = Math.max(...subtasks.map((s) => s.end));
  // Work done by the siblings after the failure was already known.
  const wastedMs = Number.isFinite(failAt)
    ? subtasks.filter((s) => s.outcome !== "failed").reduce((sum, s) => sum + Math.max(0, s.end - failAt), 0)
    : 0;
  return { subtasks, failAt, ownerThrowsAt, wastedMs };
}

export type ScopeEventKind = "fork" | "fail" | "cancel" | "stopped" | "success" | "throws";
export type ScopeEvent = { atMs: number; kind: ScopeEventKind; subtask?: string };

/** The step-through: what happens, in time order. */
export function scopeEvents(mode: ScopeMode, specs: SubtaskSpec[]): ScopeEvent[] {
  const t = scopeTimeline(mode, specs);
  const ev: ScopeEvent[] = [{ atMs: 0, kind: "fork" }];
  const failed = t.subtasks.find((s) => s.outcome === "failed");
  if (failed) ev.push({ atMs: failed.end, kind: "fail", subtask: failed.name });
  if (mode === "structured" && failed) ev.push({ atMs: failed.end, kind: "cancel" });
  const rest = t.subtasks.filter((s) => s.outcome !== "failed").sort((a, b) => a.end - b.end);
  for (const s of rest) ev.push({ atMs: s.end, kind: s.outcome === "cancelled" ? "stopped" : "success", subtask: s.name });
  if (failed) ev.push({ atMs: t.ownerThrowsAt, kind: "throws" });
  return ev;
}
