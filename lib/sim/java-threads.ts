/**
 * Three Java platform threads, one object monitor (`inbox`, an `Inbox`) and a clock, moved through
 * the six `Thread.State` values by the calls that cause each transition, following the
 * `Thread.State`, `Object.wait`/`notify`, `Thread.join`/`sleep`/`interrupt` and `LockSupport`
 * javadoc (JDK 26):
 *
 * - BLOCKED is only "waiting for a monitor lock": entering `synchronized`, or re-entering it after
 *   `wait()` (when notified, timed out or interrupted).
 * - WAITING comes from `Object.wait()`, `Thread.join()` and `LockSupport.park()` with no timeout;
 *   TIMED_WAITING from `sleep` and the timed variants.
 * - `wait()` releases the monitor; `sleep`, `join` and `park` keep any monitor the thread holds.
 * - `notify()` moves one waiter to the entry set; the notifier keeps the monitor until it leaves.
 *
 * Choices the JVM leaves open are made deterministically and labelled as such: `notify()` wakes the
 * longest waiter and a released monitor goes to the longest-blocked thread (the spec promises
 * neither). Time moves in whole illustrative seconds, only when the reader advances it.
 */
export type ThreadState = "NEW" | "RUNNABLE" | "BLOCKED" | "WAITING" | "TIMED_WAITING" | "TERMINATED";

export const THREAD_STATES: readonly ThreadState[] = ["NEW", "RUNNABLE", "BLOCKED", "WAITING", "TIMED_WAITING", "TERMINATED"];

export const THREAD_NAMES = ["worker-1", "worker-2", "worker-3"] as const;

/** Why a thread that isn't running is stopped: which call put it there. */
export type WaitKind =
  | "monitorEnter" // BLOCKED entering synchronized
  | "relock" // BLOCKED re-acquiring the monitor inside wait()
  | "objectWait" // WAITING in Object.wait()
  | "objectWaitTimed" // TIMED_WAITING in Object.wait(timeout)
  | "sleeping" // TIMED_WAITING in Thread.sleep
  | "join" // WAITING in Thread.join()
  | "parked"; // WAITING in LockSupport.park()

export type SimThread = {
  id: number;
  name: string;
  state: ThreadState;
  wait: WaitKind | null;
  /** Inside `synchronized (inbox)`: owning it, in its wait set, or re-acquiring it after wait(). */
  inMonitor: boolean;
  /** Clock second at which a timed wait or sleep ends. */
  deadline: number | null;
  joinTarget: number | null;
  /** LockSupport's single permit. */
  permit: boolean;
  /** The interrupt status flag. */
  interrupted: boolean;
  /** Interrupted while in wait(): throws InterruptedException once it has the monitor back. */
  throwOnRelock: boolean;
};

export type Monitor = { owner: number | null; entry: number[]; waitSet: number[] };

export type Transition = { thread: number; from: ThreadState; to: ThreadState };

export type SimEvent = {
  text: string;
  transitions: Transition[];
  tone: "info" | "ok" | "error";
  /** The exception the call threw, if any. */
  error?: "IllegalThreadStateException" | "IllegalMonitorStateException" | "InterruptedException";
};

export type Sim = { time: number; threads: SimThread[]; monitor: Monitor; event: SimEvent | null };

export type SimAction =
  | { type: "start"; t: number }
  | { type: "enter"; t: number }
  | { type: "exit"; t: number }
  | { type: "wait"; t: number; timeout?: number }
  | { type: "notify"; t: number; all?: boolean }
  | { type: "sleep"; t: number; seconds: number }
  | { type: "join"; t: number; target: number }
  | { type: "park"; t: number }
  | { type: "finish"; t: number }
  /** Called by main on thread t. */
  | { type: "unpark"; t: number }
  /** Called by main on thread t. */
  | { type: "interrupt"; t: number }
  | { type: "advance"; seconds: number };

/** The transitions the Thread.State rules allow; the state diagram draws exactly these. */
export const EDGES: readonly { from: ThreadState; to: ThreadState; label: string }[] = [
  { from: "NEW", to: "RUNNABLE", label: "start()" },
  { from: "RUNNABLE", to: "TERMINATED", label: "run() ends" },
  { from: "RUNNABLE", to: "BLOCKED", label: "synchronized, held" },
  { from: "BLOCKED", to: "RUNNABLE", label: "gets the monitor" },
  { from: "RUNNABLE", to: "WAITING", label: "wait() · join() · park()" },
  { from: "WAITING", to: "RUNNABLE", label: "joined · unpark · interrupt" },
  { from: "RUNNABLE", to: "TIMED_WAITING", label: "sleep(t) · wait(t)" },
  { from: "TIMED_WAITING", to: "RUNNABLE", label: "time up · interrupt" },
  { from: "WAITING", to: "BLOCKED", label: "notified: re-lock" },
  { from: "TIMED_WAITING", to: "BLOCKED", label: "notified / time up: re-lock" },
];

export const SECONDS = 2;

export function initialSim(intro = "All three threads are NEW: created, not started. Pick one and start it."): Sim {
  return {
    time: 0,
    threads: THREAD_NAMES.map((name, id) => ({
      id,
      name,
      state: "NEW",
      wait: null,
      inMonitor: false,
      deadline: null,
      joinTarget: null,
      permit: false,
      interrupted: false,
      throwOnRelock: false,
    })),
    monitor: { owner: null, entry: [], waitSet: [] },
    event: { text: intro, transitions: [], tone: "info" },
  };
}

// ---------------------------------------------------------------------------------------------
// A mutable working copy, so each action reads like the rules it follows.

type Work = { time: number; threads: SimThread[]; monitor: Monitor; transitions: Transition[]; notes: string[]; error?: SimEvent["error"] };

function work(sim: Sim): Work {
  return {
    time: sim.time,
    threads: sim.threads.map((t) => ({ ...t })),
    monitor: { owner: sim.monitor.owner, entry: [...sim.monitor.entry], waitSet: [...sim.monitor.waitSet] },
    transitions: [],
    notes: [],
  };
}

function move(w: Work, id: number, to: ThreadState, wait: WaitKind | null) {
  const t = w.threads[id];
  if (t.state !== to) w.transitions.push({ thread: id, from: t.state, to });
  t.state = to;
  t.wait = wait;
  if (to !== "TIMED_WAITING") t.deadline = null;
  if (wait !== "join") t.joinTarget = null;
}

/** A thread back inside its wait() with the monitor re-acquired: it returns, or throws if interrupted. */
function acquired(w: Work, id: number) {
  const t = w.threads[id];
  w.monitor.owner = id;
  const wasRelock = t.wait === "relock" || t.wait === "objectWait" || t.wait === "objectWaitTimed";
  move(w, id, "RUNNABLE", null);
  if (wasRelock && t.throwOnRelock) {
    t.throwOnRelock = false;
    t.interrupted = false;
    w.error = "InterruptedException";
    w.notes.push(`${t.name} has the monitor back, so wait() now throws InterruptedException (flag cleared).`);
  } else if (wasRelock) {
    w.notes.push(`${t.name} has the monitor back and returns from wait().`);
  } else {
    w.notes.push(`${t.name} gets the monitor and enters.`);
  }
}

/** Gives a free monitor to the longest-blocked thread (the JVM promises no order). */
function handOff(w: Work) {
  if (w.monitor.owner !== null) return;
  const next = w.monitor.entry.shift();
  if (next !== undefined) acquired(w, next);
}

function release(w: Work, id: number) {
  if (w.monitor.owner !== id) return;
  w.monitor.owner = null;
  handOff(w);
}

/** Leaves the wait set (notified, timed out or interrupted) and competes for the monitor again. */
function relock(w: Work, id: number) {
  w.monitor.waitSet = w.monitor.waitSet.filter((x) => x !== id);
  if (w.monitor.owner === null && w.monitor.entry.length === 0) acquired(w, id);
  else {
    move(w, id, "BLOCKED", "relock");
    w.monitor.entry.push(id);
  }
}

function finish(sim: Sim, w: Work, text: string, tone: SimEvent["tone"] = "ok"): Sim {
  const all = [text, ...w.notes].join(" ");
  return {
    time: w.time,
    threads: w.threads,
    monitor: w.monitor,
    event: { text: all, transitions: w.transitions, tone: w.error ? "error" : tone, ...(w.error ? { error: w.error } : {}) },
  };
}

function refuse(sim: Sim, text: string, error?: SimEvent["error"]): Sim {
  return { ...sim, event: { text, transitions: [], tone: "error", ...(error ? { error } : {}) } };
}

/** Applies one call. Pure: returns a new Sim with `event` describing what happened. */
export function apply(sim: Sim, action: SimAction): Sim {
  if (action.type === "advance") return advance(sim, action.seconds);
  const w = work(sim);
  const t = w.threads[action.t];
  const name = t.name;

  if (action.type === "start") {
    if (t.state !== "NEW") return refuse(sim, `${name}.start() throws IllegalThreadStateException: a thread can be started at most once.`, "IllegalThreadStateException");
    move(w, t.id, "RUNNABLE", null);
    return finish(sim, w, `${name}.start(): the JVM creates an OS thread and calls run() on it. RUNNABLE.`);
  }

  if (action.type === "interrupt") return interrupt(sim, w, t);

  if (action.type === "unpark") {
    if (t.state === "NEW" || t.state === "TERMINATED") return refuse(sim, `unpark(${name}) has no guaranteed effect on a thread that isn't alive.`);
    if (t.wait === "parked") {
      move(w, t.id, "RUNNABLE", null);
      return finish(sim, w, `main calls LockSupport.unpark(${name}): park() returns.`);
    }
    t.permit = true;
    return finish(sim, w, `main calls LockSupport.unpark(${name}) while it isn't parked: it gets the permit (at most one), so its next park() returns at once.`, "info");
  }

  // Everything below is code the thread itself runs, so it must be RUNNABLE.
  if (t.state !== "RUNNABLE") return refuse(sim, `${name} is ${t.state}, so it can't call anything: only a RUNNABLE thread runs code.`);

  switch (action.type) {
    case "enter": {
      if (w.monitor.owner === t.id) return finish(sim, w, `${name} already holds inbox: synchronized is reentrant, so it just goes in again.`, "info");
      if (w.monitor.owner === null) {
        w.monitor.owner = t.id;
        t.inMonitor = true;
        return finish(sim, w, `${name} enters synchronized(inbox): the monitor was free, so it owns it and stays RUNNABLE.`);
      }
      t.inMonitor = true;
      move(w, t.id, "BLOCKED", "monitorEnter");
      w.monitor.entry.push(t.id);
      return finish(sim, w, `${name} tries synchronized(inbox), but ${w.threads[w.monitor.owner].name} holds it: BLOCKED, waiting for the monitor.`);
    }
    case "exit": {
      if (w.monitor.owner !== t.id) return refuse(sim, `${name} isn't inside synchronized(inbox).`);
      t.inMonitor = false;
      release(w, t.id);
      return finish(sim, w, `${name} leaves the synchronized block and releases inbox.`);
    }
    case "wait": {
      if (w.monitor.owner !== t.id)
        return refuse(sim, `${name} calls inbox.wait() without owning inbox’s monitor: IllegalMonitorStateException.`, "IllegalMonitorStateException");
      const call = action.timeout ? `inbox.wait(${action.timeout} s)` : "inbox.wait()";
      if (t.interrupted) {
        t.interrupted = false;
        w.error = "InterruptedException";
        return finish(sim, w, `${name} calls ${call} with its interrupt flag already set: it throws InterruptedException at once (flag cleared) and keeps the monitor.`);
      }
      w.monitor.owner = null;
      w.monitor.waitSet.push(t.id);
      if (action.timeout) {
        move(w, t.id, "TIMED_WAITING", "objectWaitTimed");
        t.deadline = w.time + action.timeout;
      } else move(w, t.id, "WAITING", "objectWait");
      handOff(w);
      return finish(sim, w, `${name} calls ${call}: it releases inbox and joins its wait set.`);
    }
    case "notify": {
      const call = action.all ? "inbox.notifyAll()" : "inbox.notify()";
      if (w.monitor.owner !== t.id) return refuse(sim, `${name} calls ${call} without owning the monitor: IllegalMonitorStateException.`, "IllegalMonitorStateException");
      if (w.monitor.waitSet.length === 0) return finish(sim, w, `${name} calls ${call}, but nobody is waiting: the signal is lost, not saved for later.`, "info");
      const woken = action.all ? [...w.monitor.waitSet] : [w.monitor.waitSet[0]];
      for (const id of woken) {
        w.monitor.waitSet = w.monitor.waitSet.filter((x) => x !== id);
        move(w, id, "BLOCKED", "relock");
        w.threads[id].deadline = null;
        w.monitor.entry.push(id);
      }
      const names = woken.map((id) => w.threads[id].name).join(" and ");
      return finish(sim, w, `${name} calls ${call}: ${names} must re-acquire inbox before wait() can return, so BLOCKED. ${name} still holds it.`);
    }
    case "sleep": {
      if (t.interrupted) {
        t.interrupted = false;
        w.error = "InterruptedException";
        return finish(sim, w, `${name} calls sleep() with its interrupt flag set: InterruptedException at once, flag cleared.`);
      }
      move(w, t.id, "TIMED_WAITING", "sleeping");
      t.deadline = w.time + action.seconds;
      const keeps = w.monitor.owner === t.id ? " It keeps inbox while it sleeps." : "";
      return finish(sim, w, `${name} calls Thread.sleep(${action.seconds} s): TIMED_WAITING.${keeps}`);
    }
    case "join": {
      const target = w.threads[action.target];
      if (target.state === "NEW") return finish(sim, w, `${name} calls ${target.name}.join(), which returns at once: ${target.name} was never started.`, "info");
      if (target.state === "TERMINATED") return finish(sim, w, `${name} calls ${target.name}.join(), which returns at once: ${target.name} has already finished.`, "info");
      if (t.interrupted) {
        t.interrupted = false;
        w.error = "InterruptedException";
        return finish(sim, w, `${name} calls ${target.name}.join() with its interrupt flag set: InterruptedException at once.`);
      }
      move(w, t.id, "WAITING", "join");
      t.joinTarget = target.id;
      return finish(sim, w, `${name} calls ${target.name}.join(): WAITING until ${target.name} terminates.`);
    }
    case "park": {
      if (t.permit) {
        t.permit = false;
        return finish(sim, w, `${name} calls LockSupport.park(), but a permit is available: it is used up and park() returns at once.`, "info");
      }
      if (t.interrupted) return finish(sim, w, `${name} calls park() with its interrupt flag set: it returns at once (no exception, flag stays set).`, "info");
      move(w, t.id, "WAITING", "parked");
      return finish(sim, w, `${name} calls LockSupport.park(): WAITING (parking). This is how a ReentrantLock or a queue waits.`);
    }
    case "finish": {
      const held = w.monitor.owner === t.id;
      t.inMonitor = false;
      t.interrupted = false;
      move(w, t.id, "TERMINATED", null);
      if (held) release(w, t.id);
      for (const other of w.threads) {
        if (other.wait === "join" && other.joinTarget === t.id) {
          move(w, other.id, "RUNNABLE", null);
          w.notes.push(`${other.name}’s join() returns.`);
        }
      }
      return finish(sim, w, `${name}’s run() returns${held ? " (leaving the synchronized block releases inbox)" : ""}: TERMINATED.`);
    }
  }
}

function interrupt(sim: Sim, w: Work, t: SimThread): Sim {
  const name = t.name;
  if (t.state === "NEW" || t.state === "TERMINATED")
    return refuse(sim, `${name} isn't alive: interrupting it “need not have any effect”.`);
  const head = `main calls ${name}.interrupt().`;
  switch (t.wait) {
    case "sleeping":
    case "join":
      t.interrupted = false;
      w.error = "InterruptedException";
      move(w, t.id, "RUNNABLE", null);
      return finish(sim, w, `${head} ${t.wait === "sleeping" ? "sleep()" : "join()"} throws InterruptedException and the flag is cleared.`);
    case "objectWait":
    case "objectWaitTimed":
      t.throwOnRelock = true;
      t.deadline = null;
      relock(w, t.id);
      return finish(sim, w, `${head} It leaves the wait set, but must re-acquire inbox before wait() can throw.`);
    case "parked":
      t.interrupted = true;
      move(w, t.id, "RUNNABLE", null);
      return finish(sim, w, `${head} park() returns quietly: no exception, the flag stays set for the code to check.`);
    case "monitorEnter":
      t.interrupted = true;
      return finish(sim, w, `${head} Nothing happens: entering synchronized ignores interrupts. Only the flag is set; it stays BLOCKED.`, "info");
    case "relock":
      t.interrupted = true;
      return finish(sim, w, `${head} It is already re-acquiring inbox after a notify; the flag is set and it stays BLOCKED.`, "info");
    default:
      t.interrupted = true;
      return finish(sim, w, `${head} It's running, so only the flag is set: nothing happens until its code checks isInterrupted or calls a blocking method.`, "info");
  }
}

function advance(sim: Sim, seconds: number): Sim {
  const w = work(sim);
  w.time += seconds;
  for (const t of w.threads) {
    if (t.deadline === null || t.deadline > w.time) continue;
    if (t.wait === "sleeping") {
      move(w, t.id, "RUNNABLE", null);
      w.notes.push(`${t.name}’s sleep is over: RUNNABLE.`);
    } else if (t.wait === "objectWaitTimed") {
      t.deadline = null;
      w.notes.push(`${t.name}’s wait times out; it must re-acquire inbox.`);
      relock(w, t.id);
    }
  }
  return finish(sim, w, `${seconds} s pass (t = ${w.time} s).`, w.transitions.length ? "ok" : "info");
}

// ---------------------------------------------------------------------------------------------
// What the reader can do next.

export type Move = { id: string; label: string; action: SimAction; by: "thread" | "main" };

/** The calls that make sense for thread `t` now: its own calls while RUNNABLE, plus main's. */
export function availableMoves(sim: Sim, t: number): Move[] {
  const th = sim.threads[t];
  const moves: Move[] = [];
  const own = (id: string, label: string, action: SimAction) => moves.push({ id, label, action, by: "thread" });
  const main = (id: string, label: string, action: SimAction) => moves.push({ id, label, action, by: "main" });
  if (th.state === "NEW") own("start", "start()", { type: "start", t });
  if (th.state === "TERMINATED") own("start", "start() again", { type: "start", t });
  if (th.state === "RUNNABLE") {
    const owns = sim.monitor.owner === t;
    if (!owns) own("enter", "synchronized(inbox)", { type: "enter", t });
    else {
      own("exit", "leave block", { type: "exit", t });
      own("wait", "wait()", { type: "wait", t });
      own("waitT", `wait(${SECONDS} s)`, { type: "wait", t, timeout: SECONDS });
      own("notify", "notify()", { type: "notify", t });
      own("notifyAll", "notifyAll()", { type: "notify", t, all: true });
    }
    own("sleep", `sleep(${SECONDS} s)`, { type: "sleep", t, seconds: SECONDS });
    for (const other of sim.threads) if (other.id !== t) own(`join${other.id}`, `join(${other.name})`, { type: "join", t, target: other.id });
    own("park", "park()", { type: "park", t });
    own("finish", "finish run()", { type: "finish", t });
  }
  if (th.state !== "NEW" && th.state !== "TERMINATED") {
    main("interrupt", "interrupt()", { type: "interrupt", t });
    main("unpark", "unpark()", { type: "unpark", t });
  }
  return moves;
}

// ---------------------------------------------------------------------------------------------
// What `jstack <pid>` (or `jcmd <pid> Thread.print`) would print, abridged.

export const INBOX_ADDR = "0x000000071a2b3c40";
const THREAD_ADDR = ["0x000000071a2b5e10", "0x000000071a2b6f28", "0x000000071a2b8040"];
const STATE_LINE: Record<WaitKind | "running", string> = {
  running: "RUNNABLE",
  monitorEnter: "BLOCKED (on object monitor)",
  relock: "BLOCKED (on object monitor)",
  objectWait: "WAITING (on object monitor)",
  objectWaitTimed: "TIMED_WAITING (on object monitor)",
  sleeping: "TIMED_WAITING (sleeping)",
  join: "WAITING (on object monitor)",
  parked: "WAITING (parking)",
};

export type DumpEntry = { thread: number; live: boolean; lines: string[] };

/** One entry per thread; only live (started, not terminated) threads appear in a real dump. */
export function dump(sim: Sim): DumpEntry[] {
  return sim.threads.map((t) => {
    if (t.state === "NEW" || t.state === "TERMINATED") return { thread: t.id, live: false, lines: [] };
    const lines = [`"${t.name}" #${31 + t.id} prio=5 …`, `   java.lang.Thread.State: ${STATE_LINE[t.wait ?? "running"]}`];
    const inbox = `<${INBOX_ADDR}> (a Inbox)`;
    switch (t.wait) {
      case "monitorEnter":
        lines.push("\tat Worker.run(Worker.kt)", `\t- waiting to lock ${inbox}`);
        break;
      case "relock":
        lines.push("\tat java.lang.Object.wait(Object.java)", `\t- waiting to re-lock in wait() ${inbox}`);
        break;
      case "objectWait":
      case "objectWaitTimed":
        lines.push("\tat java.lang.Object.wait(Object.java)", `\t- waiting on ${inbox}`);
        break;
      case "sleeping":
        lines.push("\tat java.lang.Thread.sleep(Thread.java)");
        break;
      case "join":
        lines.push(`\t- waiting on <${THREAD_ADDR[t.joinTarget ?? 0]}> (a java.lang.Thread)`, "\tat java.lang.Thread.join(Thread.java)");
        break;
      case "parked":
        lines.push("\tat java.util.concurrent.locks.LockSupport.park(LockSupport.java)");
        break;
      default:
        lines.push("\tat Worker.run(Worker.kt)");
    }
    if (sim.monitor.owner === t.id) {
      if (t.wait !== null) lines.push("\tat Worker.run(Worker.kt)");
      lines.push(`\t- locked ${inbox}`);
    }
    return { thread: t.id, live: true, lines };
  });
}

// ---------------------------------------------------------------------------------------------
// Preset scenarios.

export type ScenarioId = "lifecycle" | "contention" | "waitNotify" | "join" | "park" | "interrupt" | "errors";

export type Scenario = { id: ScenarioId; label: string; intro: string; preStart: number[]; steps: SimAction[] };

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "lifecycle",
    label: "A whole life",
    intro: "worker-1 goes from NEW to TERMINATED: start, a sleep, then run() returns.",
    preStart: [],
    steps: [
      { type: "start", t: 0 },
      { type: "sleep", t: 0, seconds: 2 },
      { type: "advance", seconds: 1 },
      { type: "advance", seconds: 1 },
      { type: "finish", t: 0 },
    ],
  },
  {
    id: "contention",
    label: "Lock contention",
    intro: "Three running threads want the same monitor. Only one can hold it.",
    preStart: [0, 1, 2],
    steps: [
      { type: "enter", t: 0 },
      { type: "enter", t: 1 },
      { type: "enter", t: 2 },
      { type: "sleep", t: 0, seconds: 2 },
      { type: "advance", seconds: 2 },
      { type: "exit", t: 0 },
      { type: "exit", t: 1 },
      { type: "exit", t: 2 },
    ],
  },
  {
    id: "waitNotify",
    label: "wait / notify",
    intro: "worker-1 waits for a message in the inbox; worker-2 puts one there and notifies.",
    preStart: [0, 1],
    steps: [
      { type: "enter", t: 0 },
      { type: "wait", t: 0 },
      { type: "enter", t: 1 },
      { type: "notify", t: 1 },
      { type: "exit", t: 1 },
      { type: "exit", t: 0 },
    ],
  },
  {
    id: "join",
    label: "join()",
    intro: "worker-2 and worker-3 wait for worker-1 to finish its work.",
    preStart: [0, 1, 2],
    steps: [
      { type: "join", t: 1, target: 0 },
      { type: "join", t: 2, target: 0 },
      { type: "sleep", t: 0, seconds: 1 },
      { type: "advance", seconds: 1 },
      { type: "finish", t: 0 },
    ],
  },
  {
    id: "park",
    label: "park / unpark",
    intro: "The primitive under ReentrantLock and the java.util.concurrent queues: park, unpark and its permit.",
    preStart: [0, 1],
    steps: [
      { type: "park", t: 0 },
      { type: "unpark", t: 0 },
      { type: "unpark", t: 1 },
      { type: "park", t: 1 },
    ],
  },
  {
    id: "interrupt",
    label: "interrupt()",
    intro: "main interrupts a thread stuck entering synchronized, then a sleeping one.",
    preStart: [0, 1, 2],
    steps: [
      { type: "enter", t: 0 },
      { type: "enter", t: 1 },
      { type: "interrupt", t: 1 },
      { type: "sleep", t: 2, seconds: 2 },
      { type: "interrupt", t: 2 },
      { type: "exit", t: 0 },
    ],
  },
  {
    id: "errors",
    label: "Two exceptions",
    intro: "Two calls that throw: start() twice, and wait() without holding the monitor.",
    preStart: [],
    steps: [
      { type: "start", t: 0 },
      { type: "start", t: 0 },
      { type: "wait", t: 0 },
    ],
  },
];

export function scenarioFrames(id: ScenarioId): Sim[] {
  const s = SCENARIOS.find((x) => x.id === id) ?? SCENARIOS[0];
  let first = initialSim();
  for (const t of s.preStart) first = apply(first, { type: "start", t });
  first = { ...first, event: { text: s.intro, transitions: [], tone: "info" } };
  const frames = [first];
  for (const step of s.steps) frames.push(apply(frames[frames.length - 1], step));
  return frames;
}
