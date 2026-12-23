/**
 * Pure logic for the "Coordinating Threads" page.
 *
 * 1. A bounded buffer shared by producers and consumers, run by a small deterministic scheduler.
 *    Each thread loops over three micro-steps:
 *      acquire → lock (or block if held); on success check the condition and wait if it is false
 *      act     → put or take, signal, unlock
 *      work    → produce the next item / use the item, outside the lock
 *    The five modes differ only in how waiting and signalling work, which is the whole point:
 *      if        `if (cond) wait()` + notifyAll(): a woken thread doesn't re-check
 *      notify    `while (cond) wait()` + notify(): one shared wait set, one waiter woken
 *      notifyAll `while (cond) wait()` + notifyAll(): correct, wakes everyone
 *      condition ReentrantLock + notFull/notEmpty Conditions, signal(): wakes the right side
 *      queue     ArrayBlockingQueue.put/take: the same lock + two Conditions, inside the JDK
 *    notify() and signal() wake the longest waiter. The JLS leaves notify()'s choice arbitrary;
 *    AQS's ConditionObject.signal() documents "the longest-waiting thread".
 *
 * 2. K threads sharing a resource behind a fair Semaphore(N), ticked in discrete time.
 */

export const MODES = ["if", "notify", "notifyAll", "condition", "queue"] as const;
export type Mode = (typeof MODES)[number];

export type Role = "producer" | "consumer";
export type Pc = "acquire" | "act" | "work";
export type Status = "ready" | "blocked" | "waiting";
/** The single wait set of a monitor, or one of the two Conditions. */
export type WaitSet = "monitor" | "notFull" | "notEmpty";
export type WakeReason = "notify" | "notifyAll" | "signal" | "spurious";

export type SimThread = {
  id: string;
  role: Role;
  pc: Pc;
  status: Status;
  waitOn: WaitSet | null;
  /** Order in which it started waiting; the smallest is the longest waiter. */
  waitSeq: number;
  /** Why it was woken, while it is blocked trying to get the lock back. */
  wokenBy: WakeReason | null;
  /** Whether it checks the condition once it holds the lock (false only after waking in `if` mode). */
  recheck: boolean;
  /** Work steps left outside the lock. */
  workLeft: number;
};

export type EventKind = "info" | "wait" | "wake" | "wasted" | "error" | "stall";
export type SimEvent = { thread: string | null; kind: EventKind; text: string };

export type BufferConfig = { producers: number; consumers: number; capacity: number };
export type Outcome = "running" | "broken" | "stalled";

export type SimState = {
  mode: Mode;
  config: BufferConfig;
  seed: number;
  rng: number;
  threads: SimThread[];
  /** Item numbers, oldest first. */
  buffer: number[];
  lockOwner: string | null;
  nextItem: number;
  produced: number;
  consumed: number;
  lastTaken: number | null;
  wakeups: number;
  wasted: number;
  steps: number;
  waitCounter: number;
  outcome: Outcome;
  event: SimEvent;
};

/**
 * Steps a thread spends outside the lock between operations. Using an item takes longer than
 * making one (illustrative), so producers pile up waiting for space, as with a slow consumer.
 */
export const WORK_STEPS: Record<Role, number> = { producer: 1, consumer: 3 };

export const DEFAULT_CONFIG: BufferConfig = { producers: 2, consumers: 2, capacity: 2 };
export const LIMITS = { producers: [1, 3], consumers: [1, 3], capacity: [1, 3] } as const;

const isMonitor = (mode: Mode) => mode === "if" || mode === "notify" || mode === "notifyAll";

/** mulberry32: a tiny seeded PRNG, so a seed always replays the same schedule. */
function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

export function initialSim(mode: Mode, config: BufferConfig, seed: number): SimState {
  const make = (role: Role, i: number): SimThread => ({
    id: `${role === "producer" ? "P" : "C"}${i + 1}`,
    role,
    pc: "acquire",
    status: "ready",
    waitOn: null,
    waitSeq: 0,
    wokenBy: null,
    recheck: true,
    workLeft: 0,
  });
  return {
    mode,
    config,
    seed,
    rng: seed >>> 0,
    threads: [
      ...Array.from({ length: config.producers }, (_, i) => make("producer", i)),
      ...Array.from({ length: config.consumers }, (_, i) => make("consumer", i)),
    ],
    buffer: [],
    lockOwner: null,
    nextItem: 1,
    produced: 0,
    consumed: 0,
    lastTaken: null,
    wakeups: 0,
    wasted: 0,
    steps: 0,
    waitCounter: 0,
    outcome: "running",
    event: { thread: null, kind: "info", text: "Every thread is about to lock the buffer. Step, play, or click a thread to run it." },
  };
}

/** Whether the scheduler may run this thread now. */
export function canRun(sim: SimState, t: SimThread): boolean {
  if (sim.outcome !== "running") return false;
  if (t.status === "waiting") return false;
  if (t.status === "blocked") return sim.lockOwner === null;
  return true;
}

/** What the thread will do if run next, for the thread's button label. */
export function nextAction(sim: SimState, t: SimThread): string {
  if (t.status === "waiting") return "waiting for a wakeup";
  if (t.status === "blocked") return sim.lockOwner === null ? "take the free lock" : `blocked: ${sim.lockOwner} holds the lock`;
  if (t.pc === "work") return t.role === "producer" ? "make the next item" : "use its item";
  if (t.pc === "act") return t.role === "producer" ? "put, signal, unlock" : "take, signal, unlock";
  return "lock the buffer";
}

/** The condition this role waits on while it can't proceed. */
function waitSetFor(mode: Mode, role: Role): WaitSet {
  if (isMonitor(mode)) return "monitor";
  return role === "producer" ? "notFull" : "notEmpty";
}

function canProceed(sim: SimState, role: Role): boolean {
  return role === "producer" ? sim.buffer.length < sim.config.capacity : sim.buffer.length > 0;
}

const blockedText = (role: Role) => (role === "producer" ? "buffer full" : "buffer empty");
const stillText = (role: Role) => (role === "producer" ? "the buffer is still full" : "the buffer is still empty");

function waitCall(mode: Mode, set: WaitSet): string {
  if (mode === "queue") return set === "notFull" ? "put() parks on notFull" : "take() parks on notEmpty";
  return isMonitor(mode) ? "wait()" : `${set}.await()`;
}

function replace(threads: SimThread[], next: SimThread): SimThread[] {
  return threads.map((t) => (t.id === next.id ? next : t));
}

/** The thread takes the free lock, then checks its condition unless it woke in `if` mode. */
function takeLock(sim: SimState, t: SimThread): SimState {
  const woken = t.wokenBy;
  const holding: SimState = { ...sim, lockOwner: t.id };
  if (!t.recheck) {
    const next: SimThread = { ...t, status: "ready", pc: "act", wokenBy: null, recheck: true };
    const ok = canProceed(sim, t.role);
    return {
      ...holding,
      threads: replace(sim.threads, next),
      event: {
        thread: t.id,
        kind: ok ? "info" : "wake",
        text: `${t.id} gets the lock back and, with \`if\`, does not re-check: it goes straight on to ${t.role === "producer" ? "put" : "take"}${ok ? "." : `, although ${t.role === "producer" ? "the buffer is full" : "the buffer is empty"}.`}`,
      },
    };
  }
  if (canProceed(sim, t.role)) {
    const next: SimThread = { ...t, status: "ready", pc: "act", wokenBy: null };
    return {
      ...holding,
      threads: replace(sim.threads, next),
      event: {
        thread: t.id,
        kind: "info",
        text: woken
          ? `${t.id} gets the lock back after ${woken === "spurious" ? "a spurious wakeup" : `${woken}()`}, re-checks: it can ${t.role === "producer" ? "put" : "take"} now.`
          : `${t.id} locks the buffer: ${t.role === "producer" ? `${sim.buffer.length}/${sim.config.capacity} full, room to put` : `${sim.buffer.length} item${sim.buffer.length === 1 ? "" : "s"}, can take`}.`,
      },
    };
  }
  // Condition false: wait, which releases the lock.
  const set = waitSetFor(sim.mode, t.role);
  const next: SimThread = {
    ...t,
    status: "waiting",
    pc: "acquire",
    waitOn: set,
    waitSeq: sim.waitCounter,
    wokenBy: null,
    recheck: sim.mode !== "if",
  };
  const wasted = woken !== null;
  return {
    ...sim,
    lockOwner: null,
    waitCounter: sim.waitCounter + 1,
    wasted: sim.wasted + (wasted ? 1 : 0),
    threads: replace(sim.threads, next),
    event: wasted
      ? {
          thread: t.id,
          kind: "wasted",
          text: `${t.id} woke (${woken === "spurious" ? "spuriously" : `${woken}()`}), got the lock back and re-checked: ${stillText(t.role)}. Back to waiting: a wasted wakeup.`,
        }
      : {
          thread: t.id,
          kind: "wait",
          text: `${t.id} locks, finds the ${blockedText(t.role)}, and calls ${waitCall(sim.mode, set)}: it releases the lock and waits.`,
        },
  };
}

/** Wakes waiters after a put or take, per mode. Returns the woken ids. */
function signal(sim: SimState, actor: SimThread): { threads: SimThread[]; woken: string[]; call: string } {
  const waiting = sim.threads.filter((t) => t.status === "waiting").sort((a, b) => a.waitSeq - b.waitSeq);
  let targets: SimThread[];
  let reason: WakeReason;
  let call: string;
  if (sim.mode === "if" || sim.mode === "notifyAll") {
    targets = waiting.filter((t) => t.waitOn === "monitor");
    reason = "notifyAll";
    call = "notifyAll()";
  } else if (sim.mode === "notify") {
    targets = waiting.filter((t) => t.waitOn === "monitor").slice(0, 1);
    reason = "notify";
    call = "notify()";
  } else {
    const set: WaitSet = actor.role === "producer" ? "notEmpty" : "notFull";
    targets = waiting.filter((t) => t.waitOn === set).slice(0, 1);
    reason = "signal";
    call = `${set}.signal()`;
  }
  const ids = new Set(targets.map((t) => t.id));
  return {
    threads: sim.threads.map((t) => (ids.has(t.id) ? { ...t, status: "blocked", waitOn: null, wokenBy: reason } : t)),
    woken: targets.map((t) => t.id),
    call,
  };
}

function act(sim: SimState, t: SimThread): SimState {
  if (t.role === "producer" && sim.buffer.length >= sim.config.capacity) {
    return {
      ...sim,
      outcome: "broken",
      event: { thread: t.id, kind: "error", text: `Broken: ${t.id} puts into a full buffer (${sim.buffer.length}/${sim.config.capacity}) and overwrites an item nobody took.` },
    };
  }
  if (t.role === "consumer" && sim.buffer.length === 0) {
    return {
      ...sim,
      outcome: "broken",
      event: { thread: t.id, kind: "error", text: `Broken: ${t.id} takes from an empty buffer and gets null (or an old slot). Another thread took the item between its wakeup and now.` },
    };
  }
  let base: SimState;
  let what: string;
  if (t.role === "producer") {
    base = { ...sim, buffer: [...sim.buffer, sim.nextItem], nextItem: sim.nextItem + 1, produced: sim.produced + 1 };
    what = `puts item ${sim.nextItem}`;
  } else {
    const [item, ...rest] = sim.buffer;
    base = { ...sim, buffer: rest, consumed: sim.consumed + 1, lastTaken: item };
    what = `takes item ${item}`;
  }
  const { threads, woken, call } = signal(base, t);
  const done = threads.map((x) => (x.id === t.id ? { ...x, pc: "work" as Pc, workLeft: WORK_STEPS[x.role] } : x));
  const wrongKind = sim.mode === "notify" && woken.length === 1 && woken[0][0] === t.id[0];
  const wakeText =
    woken.length === 0
      ? `${call} wakes nobody (no one waiting)`
      : `${call} wakes ${woken.join(", ")}${wrongKind ? `, another ${t.role}, who can't use the change` : ""}`;
  const call2 = sim.mode === "queue" ? (t.role === "producer" ? "put()" : "take()") + " inside the queue: " : "";
  return {
    ...base,
    threads: done,
    lockOwner: null,
    wakeups: base.wakeups + woken.length,
    event: { thread: t.id, kind: woken.length > 0 ? "wake" : "info", text: `${t.id} ${what}; ${call2}${wakeText}; unlocks.` },
  };
}

/**
 * Runs one micro-step. With `pick`, that thread runs (if it can); otherwise the seeded scheduler
 * picks uniformly among the runnable threads. With none runnable, the run has stalled.
 */
export function step(sim: SimState, pick?: string): SimState {
  if (sim.outcome !== "running") return sim;
  const runnable = sim.threads.filter((t) => canRun(sim, t));
  if (runnable.length === 0) {
    return {
      ...sim,
      outcome: "stalled",
      event: {
        thread: null,
        kind: "stall",
        text: "Stalled: every thread is waiting, and the only way out is a notify from a thread that isn't waiting. There is none: nothing runs ever again.",
      },
    };
  }
  let s = sim;
  let t = pick ? runnable.find((x) => x.id === pick) : undefined;
  if (!t) {
    const r = nextRandom(sim.rng);
    t = runnable[Math.floor(r.value * runnable.length)];
    s = { ...sim, rng: r.state };
  }
  s = { ...s, steps: s.steps + 1 };

  if (t.status === "blocked") return takeLock(s, t);
  if (t.pc === "work") {
    const left = t.workLeft - 1;
    const doing = t.role === "producer" ? "makes its next item" : "uses its item";
    return {
      ...s,
      threads: replace(s.threads, { ...t, workLeft: left, pc: left > 0 ? "work" : "acquire" }),
      event: { thread: t.id, kind: "info", text: `${t.id} ${doing}, outside the lock${left > 0 ? ` (${left} more step${left === 1 ? "" : "s"})` : ""}.` },
    };
  }
  if (t.pc === "act") return act(s, t);
  // pc === "acquire"
  if (s.lockOwner !== null) {
    return {
      ...s,
      threads: replace(s.threads, { ...t, status: "blocked", recheck: true }),
      event: { thread: t.id, kind: "info", text: `${t.id} tries to lock, but ${s.lockOwner} holds it: ${t.id} is blocked until it's free.` },
    };
  }
  return takeLock(s, t);
}

export function run(sim: SimState, steps: number): SimState {
  let s = sim;
  for (let i = 0; i < steps && s.outcome === "running"; i++) s = step(s);
  return s;
}

/** Wakes the longest waiter without any notify: allowed by JLS §17.2 and the Condition javadoc. */
export function spuriousWakeup(sim: SimState): SimState {
  if (sim.outcome !== "running") return sim;
  const t = sim.threads.filter((x) => x.status === "waiting").sort((a, b) => a.waitSeq - b.waitSeq)[0];
  if (!t) return sim;
  return {
    ...sim,
    wakeups: sim.wakeups + 1,
    threads: replace(sim.threads, { ...t, status: "blocked", waitOn: null, wokenBy: "spurious" }),
    event: {
      thread: t.id,
      kind: "wake",
      text: `${t.id} wakes up spuriously: nobody notified it. It now competes for the lock${sim.mode === "if" ? ", and with `if` it won't re-check the buffer." : " and will re-check."}`,
    },
  };
}

export type Demo = { seed: number; steps: number; config: BufferConfig };

const DEMO_CACHE = new Map<Mode, Demo>();
const SEARCH_SEEDS = 5000;
const SEARCH_STEPS = 120;
/** More threads than slots: many waiters, so the cost of waking everyone shows. */
export const BUSY_CONFIG: BufferConfig = { producers: 3, consumers: 2, capacity: 2 };

/**
 * A seed under which the mode shows its point quickly: the `if` buffer breaks and the notify()
 * buffer stalls (with one slot, where a wrong-kind wakeup is likeliest), in as few steps as the
 * searched seeds allow. Correct modes get seed 1 with three producers, two consumers, two slots.
 */
export function demoSeed(mode: Mode): Demo {
  const cached = DEMO_CACHE.get(mode);
  if (cached) return cached;
  let demo: Demo = { seed: 1, steps: SEARCH_STEPS, config: DEFAULT_CONFIG };
  if (mode === "if" || mode === "notify") {
    const config = mode === "notify" ? { ...DEFAULT_CONFIG, capacity: 1 } : DEFAULT_CONFIG;
    const target: Outcome = mode === "if" ? "broken" : "stalled";
    // The shortest run that reaches the outcome, so the demo gets to the point quickly.
    let best = Infinity;
    for (let seed = 1; seed <= SEARCH_SEEDS; seed++) {
      const s = run(initialSim(mode, config, seed), Math.min(SEARCH_STEPS, best));
      if (s.outcome === target && s.steps < best) {
        best = s.steps;
        demo = { seed, steps: s.steps + 1, config };
      }
    }
  } else {
    demo = { seed: 1, steps: SEARCH_STEPS, config: BUSY_CONFIG };
  }
  DEMO_CACHE.set(mode, demo);
  return demo;
}

// ---------------------------------------------------------------------------------------------
// Semaphore

export const SEM_THREADS = 6;
/** Ticks a thread holds a permit (uses the resource). Illustrative. */
export const SEM_HOLD_TICKS = 3;
/** Ticks thread i spends doing other work between uses. Illustrative. */
export const semOutsideTicks = (i: number) => 1 + (i % 3);

export type SemPhase = "outside" | "waiting" | "holding";
export type SemThread = { id: number; phase: SemPhase; left: number; uses: number };
export type SemState = {
  permits: number;
  available: number;
  threads: SemThread[];
  /** Thread ids, longest waiter first (a fair semaphore). */
  queue: number[];
  holders: number[];
  tick: number;
  completed: number;
  grants: number[];
  history: { tick: number; holders: number; waiting: number }[];
  /** Releases with no matching acquire. */
  extra: number;
};

function grant(s: SemState): SemState {
  let { available } = s;
  const queue = [...s.queue];
  const grants = [...s.grants];
  const granted = new Set<number>();
  while (available > 0 && queue.length > 0) {
    const id = queue.shift()!;
    granted.add(id);
    grants.push(id);
    available--;
  }
  const threads = s.threads.map((t) => (granted.has(t.id) ? { ...t, phase: "holding" as SemPhase, left: SEM_HOLD_TICKS } : t));
  return { ...s, available, queue, grants, threads, holders: threads.filter((t) => t.phase === "holding").map((t) => t.id) };
}

export function initialSemaphore(permits: number): SemState {
  return grant({
    permits,
    available: permits,
    threads: Array.from({ length: SEM_THREADS }, (_, id) => ({ id, phase: "waiting", left: 0, uses: 0 })),
    queue: Array.from({ length: SEM_THREADS }, (_, id) => id),
    holders: [],
    tick: 0,
    completed: 0,
    grants: [],
    history: [],
    extra: 0,
  });
}

/** One tick: holders finish and release, idle threads come back to acquire, waiters get permits. */
export function semaphoreTick(sem: SemState): SemState {
  let available = sem.available;
  let completed = sem.completed;
  const queue = [...sem.queue];
  const threads = sem.threads.map((t) => {
    if (t.phase === "holding") {
      if (t.left > 1) return { ...t, left: t.left - 1 };
      available++;
      completed++;
      return { ...t, phase: "outside" as SemPhase, left: semOutsideTicks(t.id), uses: t.uses + 1 };
    }
    if (t.phase === "outside") {
      if (t.left > 1) return { ...t, left: t.left - 1 };
      queue.push(t.id);
      return { ...t, phase: "waiting" as SemPhase, left: 0 };
    }
    return t;
  });
  const next = grant({ ...sem, available, completed, queue, threads, tick: sem.tick + 1 });
  return {
    ...next,
    history: [...sem.history, { tick: next.tick, holders: next.holders.length, waiting: next.queue.length }].slice(-200),
  };
}

export function runSemaphore(sem: SemState, ticks: number): SemState {
  let s = sem;
  for (let i = 0; i < ticks; i++) s = semaphoreTick(s);
  return s;
}

/** A release() by code that never acquired: the javadoc places no check on it, so the cap grows. */
export function extraRelease(sem: SemState): SemState {
  return grant({ ...sem, permits: sem.permits + 1, available: sem.available + 1, extra: sem.extra + 1 });
}

/** Completed uses per tick so far. */
export function throughput(sem: SemState): number {
  return sem.tick === 0 ? 0 : sem.completed / sem.tick;
}
