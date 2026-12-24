/**
 * Three threads and up to two objects' monitors, following the language rules (JLS §17.1, §17.2;
 * JVMS monitorenter/monitorexit) plus an illustrative model of what HotSpot does underneath in a
 * recent JDK (JDK 26 source: synchronizer.cpp, lockStack.inline.hpp, objectMonitor.hpp, markWord.hpp).
 *
 * Language rules (guaranteed):
 * - One owner per monitor. The owner may lock it again; each unlock reverses one lock (hold count).
 * - A thread that tries to lock a monitor another thread owns is BLOCKED until it can have it.
 * - `wait()` needs ownership (else IllegalMonitorStateException), releases all n holds on that
 *   monitor only, and on return re-locks it n times. `notify()` also needs ownership; the woken
 *   thread must re-acquire the monitor, so it is BLOCKED until the notifier leaves.
 * - `synchronized` blocks nest: a thread leaves its innermost block first.
 *
 * HotSpot model (implementation detail, JDK 23+ default "lightweight locking"):
 * - Uncontended: the mark word's tag goes 01 → 00 by CAS and the object is pushed on the owner's
 *   per-thread lock stack. Re-entering the object on top of that stack pushes it again.
 * - Contention, `wait()`, or re-entering an object that isn't on top of the lock stack inflates the
 *   lock to an ObjectMonitor (tag 10), which keeps the owner, the recursion count, the entry list
 *   and the wait set. `notify()` on a fast-locked object returns without inflating: no one can wait.
 * - An idle ObjectMonitor stays until the deflation thread turns the object back to unlocked.
 *
 * Choices the JVM leaves open are made deterministically and labelled: a released monitor goes to
 * the longest-blocked thread (no promise: a newcomer may barge in), `notify()` wakes the longest
 * waiter, and HotSpot's brief spin before inflating is not modelled.
 */
import type { ThreadState } from "./java-threads";

export type ObjId = "A" | "B";
export type LockState = "unlocked" | "fast" | "inflated";
export type WorldId = "free" | "string";

/** The mark word's low two tag bits for each lock state (markWord.hpp). */
export const MARK_TAG: Record<LockState, string> = { unlocked: "01", fast: "00", inflated: "10" };

export const LOCK_STATE_LABEL: Record<LockState, string> = {
  unlocked: "unlocked",
  fast: "fast-locked",
  inflated: "inflated monitor",
};

export type WorldObject = { id: ObjId; label: string; note: string };
/** A reference in the code (`synchronized(ref)`); several may name the same object. */
export type WorldRef = { id: string; obj: ObjId; code: string };
export type World = { id: WorldId; objects: WorldObject[]; refs: WorldRef[] };

export const WORLDS: Record<WorldId, World> = {
  free: {
    id: "free",
    objects: [
      { id: "A", label: "lockA", note: "private val lockA = Any()" },
      { id: "B", label: "lockB", note: "private val lockB = Any()" },
    ],
    refs: [
      { id: "A", obj: "A", code: "lockA" },
      { id: "B", obj: "B", code: "lockB" },
    ],
  },
  string: {
    id: "string",
    objects: [{ id: "A", label: "\"LOCK\"", note: "one interned String" }],
    refs: [
      { id: "P", obj: "A", code: "Printer: \"LOCK\"" },
      { id: "M", obj: "A", code: "Mailer: \"LOCK\"" },
    ],
  },
};

export const THREAD_NAMES = ["worker-1", "worker-2", "worker-3"] as const;

export type SyncState = Extract<ThreadState, "RUNNABLE" | "BLOCKED" | "WAITING">;

export type SimThread = {
  id: number;
  name: string;
  state: SyncState;
  /** The monitor it is BLOCKED on, and whether that's a first entry or re-locking after wait(). */
  blockedOn: ObjId | null;
  reason: "enter" | "relock" | null;
  /** The monitor in whose wait set it sits. */
  waitingOn: ObjId | null;
  /** The synchronized blocks it is inside, outermost first (a re-entry appears twice). */
  held: ObjId[];
  /** Hold counts given up by wait(), restored when it re-acquires the monitor. */
  saved: Partial<Record<ObjId, number>>;
  /** HotSpot's per-thread lock stack of fast-locked objects, top last (illustrative). */
  lockStack: ObjId[];
};

export type Monitor = {
  obj: ObjId;
  owner: number | null;
  /** Hold count: the JVMS "entry count". */
  holds: number;
  /** BLOCKED threads, longest-blocked first. */
  entry: number[];
  /** WAITING threads, longest-waiting first. */
  waitSet: number[];
  lock: LockState;
};

export type SimEvent = {
  text: string;
  /** What HotSpot did for this step (illustrative). */
  hotspot?: string;
  tone: "info" | "ok" | "error";
  error?: "IllegalMonitorStateException";
  /** Threads in a deadlock cycle after this step. */
  deadlock?: number[];
};

export type Sim = { world: World; threads: SimThread[]; monitors: Monitor[]; event: SimEvent | null };

export type SimAction =
  | { type: "enter"; t: number; ref: string }
  | { type: "exit"; t: number }
  | { type: "wait"; t: number; obj: ObjId }
  | { type: "notify"; t: number; obj: ObjId }
  | { type: "deflate" };

export function initialSim(worldId: WorldId = "free", intro?: string): Sim {
  const world = WORLDS[worldId];
  return {
    world,
    threads: THREAD_NAMES.map((name, id) => ({
      id,
      name,
      state: "RUNNABLE",
      blockedOn: null,
      reason: null,
      waitingOn: null,
      held: [],
      saved: {},
      lockStack: [],
    })),
    monitors: world.objects.map((o) => ({ obj: o.id, owner: null, holds: 0, entry: [], waitSet: [], lock: "unlocked" })),
    event: { text: intro ?? "Three running threads, two lock objects, nobody holds anything. Pick a thread and send it into a synchronized block.", tone: "info" },
  };
}

export function monitorOf(sim: Sim, obj: ObjId): Monitor {
  const m = sim.monitors.find((x) => x.obj === obj);
  if (!m) throw new Error(`no object ${obj} in this world`);
  return m;
}

export function objectLabel(world: World, obj: ObjId): string {
  return world.objects.find((o) => o.id === obj)?.label ?? obj;
}

// ---------------------------------------------------------------------------------------------
// A mutable working copy, so each action reads like the rules it follows.

type Work = { world: World; threads: SimThread[]; monitors: Monitor[]; notes: string[]; hotspot: string[] };

function work(sim: Sim): Work {
  return {
    world: sim.world,
    threads: sim.threads.map((t) => ({ ...t, held: [...t.held], saved: { ...t.saved }, lockStack: [...t.lockStack] })),
    monitors: sim.monitors.map((m) => ({ ...m, entry: [...m.entry], waitSet: [...m.waitSet] })),
    notes: [],
    hotspot: [],
  };
}

const mon = (w: Work, obj: ObjId) => w.monitors.find((m) => m.obj === obj)!;
const label = (w: Work, obj: ObjId) => objectLabel(w.world, obj);

/** Moves a fast lock into an ObjectMonitor: the owner's lock-stack entries become its recursion count. */
function inflate(w: Work, obj: ObjId, cause: string) {
  const m = mon(w, obj);
  if (m.lock === "inflated") return;
  if (m.lock === "fast" && m.owner !== null) {
    const owner = w.threads[m.owner];
    owner.lockStack = owner.lockStack.filter((o) => o !== obj);
  }
  m.lock = "inflated";
  w.hotspot.push(`${cause}: ${label(w, obj)} inflates to an ObjectMonitor (tag 00 → 10); it now records the owner, hold count, entry list and wait set.`);
}

/** A thread takes a free monitor (fresh entry, or back from wait() with its saved holds). */
function acquire(w: Work, t: SimThread, obj: ObjId) {
  const m = mon(w, obj);
  const relock = t.reason === "relock";
  m.owner = t.id;
  m.holds = relock ? (t.saved[obj] ?? 1) : 1;
  delete t.saved[obj];
  t.state = "RUNNABLE";
  t.blockedOn = null;
  t.reason = null;
  if (!relock) t.held.push(obj);
  w.notes.push(
    relock
      ? `${t.name} has ${label(w, obj)} back (hold count ${m.holds} restored) and returns from wait().`
      : `${t.name} gets ${label(w, obj)} and enters.`,
  );
}

/** Gives a released monitor to the longest-blocked thread (the JVM promises no order). */
function handOff(w: Work, obj: ObjId) {
  const m = mon(w, obj);
  if (m.owner !== null) return;
  const next = m.entry.shift();
  if (next !== undefined) {
    acquire(w, w.threads[next], obj);
    w.hotspot.push(`The exiting thread wakes a successor from ${label(w, obj)}'s entry list; the sim hands it straight over.`);
  } else if (m.lock === "inflated" && m.waitSet.length === 0) {
    w.hotspot.push(`${label(w, obj)}'s ObjectMonitor is idle but stays inflated until the deflation thread reclaims it.`);
  }
}

function finish(w: Work, text: string, tone: SimEvent["tone"] = "ok", error?: SimEvent["error"]): Sim {
  const sim: Sim = { world: w.world, threads: w.threads, monitors: w.monitors, event: null };
  const deadlock = findDeadlock(sim);
  const notes = [...w.notes];
  if (deadlock) notes.push(`Deadlock: ${deadlock.map((i) => w.threads[i].name).join(" and ")} each wait for a monitor the other holds, forever.`);
  sim.event = {
    text: [text, ...notes].join(" "),
    tone: error || deadlock ? "error" : tone,
    ...(w.hotspot.length ? { hotspot: w.hotspot.join(" ") } : {}),
    ...(error ? { error } : {}),
    ...(deadlock ? { deadlock } : {}),
  };
  return sim;
}

function refuse(sim: Sim, text: string, error?: SimEvent["error"]): Sim {
  return { ...sim, event: { text, tone: "error", ...(error ? { error } : {}) } };
}

/** Applies one call. Pure: returns a new Sim with `event` describing what happened. */
export function apply(sim: Sim, action: SimAction): Sim {
  if (action.type === "deflate") return deflate(sim);
  const w = work(sim);
  const t = w.threads[action.t];
  if (t.state !== "RUNNABLE") return refuse(sim, `${t.name} is ${t.state}, so it can't run any code until it is woken.`);

  switch (action.type) {
    case "enter": {
      const ref = w.world.refs.find((r) => r.id === action.ref);
      if (!ref) return refuse(sim, `No reference ${action.ref} here.`);
      const obj = ref.obj;
      const m = mon(w, obj);
      const code = `synchronized(${ref.code})`;
      if (m.owner === t.id) {
        m.holds += 1;
        t.held.push(obj);
        if (m.lock === "fast" && t.lockStack[t.lockStack.length - 1] === obj) {
          t.lockStack.push(obj);
          w.hotspot.push(`Recursive fast lock: ${label(w, obj)} is on top of ${t.name}'s lock stack, so it is pushed again. No CAS, no monitor.`);
        } else if (m.lock === "fast") {
          inflate(w, obj, `${label(w, obj)} isn't on top of ${t.name}'s lock stack`);
        } else {
          w.hotspot.push(`The ObjectMonitor's recursion count goes up.`);
        }
        return finish(w, `${t.name} already owns ${label(w, obj)}: ${code} is reentrant, so it goes in again. Hold count ${m.holds}.`);
      }
      if (m.owner === null) {
        acquire(w, t, obj);
        if (m.lock === "unlocked") {
          m.lock = "fast";
          t.lockStack.push(obj);
          w.hotspot.push(`CAS on ${label(w, obj)}'s mark word, tag 01 → 00, and ${label(w, obj)} is pushed on ${t.name}'s lock stack.`);
        } else {
          w.hotspot.push(`${label(w, obj)} is still an (idle) inflated monitor, so ${t.name} takes ownership through the ObjectMonitor.`);
        }
        w.notes.length = 0;
        return finish(w, `${t.name} runs ${code}: the monitor was free, so it owns it (hold count 1) and stays RUNNABLE.`);
      }
      const owner = w.threads[m.owner].name;
      inflate(w, obj, "Contention");
      t.state = "BLOCKED";
      t.blockedOn = obj;
      t.reason = "enter";
      m.entry.push(t.id);
      return finish(w, `${t.name} runs ${code}, but ${owner} owns it: BLOCKED in the entry set.`);
    }
    case "exit": {
      const obj = t.held[t.held.length - 1];
      if (obj === undefined) return refuse(sim, `${t.name} isn't inside any synchronized block.`);
      const m = mon(w, obj);
      t.held.pop();
      m.holds -= 1;
      if (m.lock === "fast") t.lockStack.pop();
      if (m.holds > 0) {
        if (m.lock === "fast") w.hotspot.push(`One entry popped off ${t.name}'s lock stack; the object stays fast-locked.`);
        return finish(w, `${t.name} leaves one synchronized(${label(w, obj)}) block: hold count ${m.holds}, so it still owns the monitor.`, "info");
      }
      m.owner = null;
      if (m.lock === "fast") {
        m.lock = "unlocked";
        w.hotspot.push(`CAS ${label(w, obj)}'s mark word back, tag 00 → 01.`);
      }
      handOff(w, obj);
      return finish(w, `${t.name} leaves synchronized(${label(w, obj)}): hold count 0, the monitor is released.`);
    }
    case "wait": {
      const m = mon(w, action.obj);
      const call = `${label(w, action.obj)}.wait()`;
      if (m.owner !== t.id)
        return refuse(sim, `${t.name} calls ${call} without owning ${label(w, action.obj)}'s monitor.`, "IllegalMonitorStateException");
      inflate(w, action.obj, "wait()");
      t.saved[action.obj] = m.holds;
      const n = m.holds;
      m.owner = null;
      m.holds = 0;
      m.waitSet.push(t.id);
      t.state = "WAITING";
      t.waitingOn = action.obj;
      const kept = [...new Set(t.held.filter((o) => o !== action.obj))].map((o) => label(w, o));
      const keeps = kept.length ? ` It still holds ${kept.join(" and ")}.` : "";
      handOff(w, action.obj);
      return finish(w, `${t.name} calls ${call}: it gives up all ${n} hold${n === 1 ? "" : "s"} on ${label(w, action.obj)} and joins its wait set.${keeps}`);
    }
    case "notify": {
      const m = mon(w, action.obj);
      const call = `${label(w, action.obj)}.notify()`;
      if (m.owner !== t.id) return refuse(sim, `${t.name} calls ${call} without owning the monitor.`, "IllegalMonitorStateException");
      if (m.lock === "fast") {
        w.hotspot.push(`${label(w, action.obj)} is still fast-locked, so nobody can be in its wait set: notify() returns without inflating.`);
        return finish(w, `${t.name} calls ${call}, but nobody is waiting: the signal is lost, not saved.`, "info");
      }
      if (m.waitSet.length === 0) return finish(w, `${t.name} calls ${call}, but nobody is waiting: the signal is lost, not saved.`, "info");
      const id = m.waitSet.shift()!;
      const woken = w.threads[id];
      woken.state = "BLOCKED";
      woken.blockedOn = action.obj;
      woken.reason = "relock";
      woken.waitingOn = null;
      m.entry.push(id);
      return finish(
        w,
        `${t.name} calls ${call}: ${woken.name} leaves the wait set but must re-acquire ${label(w, action.obj)} first, so BLOCKED. ${t.name} keeps the monitor until it leaves.`,
      );
    }
  }
}

function deflate(sim: Sim): Sim {
  const w = work(sim);
  const done: string[] = [];
  for (const m of w.monitors) {
    if (m.lock === "inflated" && m.owner === null && m.entry.length === 0 && m.waitSet.length === 0) {
      m.lock = "unlocked";
      done.push(label(w, m.obj));
    }
  }
  if (done.length === 0) return refuse(sim, "No idle inflated monitor to deflate.");
  w.hotspot.push(`The deflation thread detaches the ObjectMonitor; the mark word goes back to tag 01.`);
  return finish(w, `Monitor deflation: ${done.join(" and ")} ${done.length === 1 ? "is" : "are"} unlocked again.`, "info");
}

/** Threads in a cycle of BLOCKED-on-a-monitor-the-next-one-owns, or null. */
export function findDeadlock(sim: Pick<Sim, "threads" | "monitors">): number[] | null {
  const waitsFor = (t: number): number | null => {
    const th = sim.threads[t];
    if (th.state !== "BLOCKED" || th.blockedOn === null) return null;
    return sim.monitors.find((m) => m.obj === th.blockedOn)?.owner ?? null;
  };
  for (const start of sim.threads) {
    const path: number[] = [];
    let cur: number | null = start.id;
    while (cur !== null && !path.includes(cur)) {
      path.push(cur);
      cur = waitsFor(cur);
    }
    if (cur !== null) return path.slice(path.indexOf(cur));
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What the reader can do next.

export type Move = { id: string; label: string; action: SimAction };

export function availableMoves(sim: Sim, t: number): Move[] {
  const th = sim.threads[t];
  if (th.state !== "RUNNABLE") return [];
  const moves: Move[] = [];
  for (const ref of sim.world.refs) {
    const owns = monitorOf(sim, ref.obj).owner === t;
    moves.push({ id: `enter-${ref.id}`, label: owns ? `re-enter (${ref.code})` : `synchronized(${ref.code})`, action: { type: "enter", t, ref: ref.id } });
  }
  const inner = th.held[th.held.length - 1];
  if (inner) moves.push({ id: "exit", label: `leave ${objectLabel(sim.world, inner)}`, action: { type: "exit", t } });
  for (const m of sim.monitors) {
    if (m.owner !== t) continue;
    const l = objectLabel(sim.world, m.obj);
    moves.push({ id: `wait-${m.obj}`, label: `${l}.wait()`, action: { type: "wait", t, obj: m.obj } });
    moves.push({ id: `notify-${m.obj}`, label: `${l}.notify()`, action: { type: "notify", t, obj: m.obj } });
  }
  return moves;
}

export function canDeflate(sim: Sim): boolean {
  return sim.monitors.some((m) => m.lock === "inflated" && m.owner === null && m.entry.length === 0 && m.waitSet.length === 0);
}

// ---------------------------------------------------------------------------------------------
// Preset scenarios.

export type ScenarioId = "different" | "contend" | "reentrant" | "stringLiteral" | "waitReleases";

export type Scenario = { id: ScenarioId; label: string; world: WorldId; intro: string; steps: SimAction[] };

const e = (t: number, ref: string): SimAction => ({ type: "enter", t, ref });
const x = (t: number): SimAction => ({ type: "exit", t });

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "different",
    label: "Different objects",
    world: "free",
    intro: "worker-1 locks lockA and worker-2 locks lockB: two monitors, so they never wait for each other.",
    steps: [e(0, "A"), e(1, "B"), x(0), x(1)],
  },
  {
    id: "contend",
    label: "Same object",
    world: "free",
    intro: "All three threads want lockA. One owns it; the others queue in its entry set.",
    steps: [e(0, "A"), e(1, "A"), e(2, "A"), x(0), x(1), x(2), { type: "deflate" }],
  },
  {
    id: "reentrant",
    label: "Reentrancy",
    world: "free",
    intro: "worker-1 enters lockA, then calls another synchronized(lockA) method: the owner may lock it again.",
    steps: [e(0, "A"), e(0, "A"), e(1, "A"), x(0), x(0)],
  },
  {
    id: "stringLiteral",
    label: "String literal",
    world: "string",
    intro: "Printer and Mailer are unrelated classes that each lock \"LOCK\". String literals are interned: it is one object.",
    steps: [e(0, "P"), e(1, "M"), x(0), x(1)],
  },
  {
    id: "waitReleases",
    label: "wait() releases one",
    world: "free",
    intro: "worker-1 is inside synchronized(lockA) { synchronized(lockB) { lockB.wait() } }. Which locks does it give up?",
    steps: [e(0, "A"), e(0, "B"), { type: "wait", t: 0, obj: "B" }, e(1, "B"), e(2, "A"), { type: "notify", t: 1, obj: "B" }, x(1), x(0), x(0)],
  },
];

export function scenarioFrames(id: ScenarioId): Sim[] {
  const s = SCENARIOS.find((v) => v.id === id) ?? SCENARIOS[0];
  const frames = [initialSim(s.world, s.intro)];
  for (const step of s.steps) frames.push(apply(frames[frames.length - 1], step));
  return frames;
}
