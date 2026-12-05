/**
 * Three pure models of memory reclamation, none using React:
 *
 * 1. A small object graph reclaimed three ways: by hand (`free`), by reference counting, or by
 *    tracing reachability from the GC roots. It shows use-after-free, double free, leaks and
 *    the cycle that reference counting cannot see.
 * 2. A generational heap (Eden, two survivor spaces, old generation) with an age-based promotion
 *    threshold, driven by a deterministic mix of short, medium and long-lived objects.
 * 3. A rough pause-versus-throughput profile of Serial, Parallel, G1 and ZGC.
 */

/* ------------------------------------------------------------------ */
/* 1. Who frees it? An object graph reclaimed by hand, by counting, or by tracing */
/* ------------------------------------------------------------------ */

export const MODES = ["manual", "refcount", "tracing"] as const;
export type Mode = (typeof MODES)[number];

export type GraphObject = { id: string; label: string; kb: number };
/** A pointer into an object: from a GC root (a local variable or a static field) or from another object's field. */
export type Pointer = { id: string; from: string | null; to: string; label: string };

export const OBJECTS: GraphObject[] = [
  { id: "order", label: "Order", kb: 2 },
  { id: "items", label: "Item list", kb: 1 },
  { id: "item1", label: "Item 1", kb: 1 },
  { id: "item2", label: "Item 2", kb: 1 },
  { id: "cache", label: "Cache", kb: 1 },
  { id: "report", label: "Report", kb: 8 },
  { id: "parent", label: "Parent view", kb: 2 },
  { id: "child", label: "Child view", kb: 2 },
];

/** Roots have no `from`: a local variable on a thread's stack, or a static field. */
export const POINTERS: Pointer[] = [
  { id: "root:order", from: null, to: "order", label: "local `order`" },
  { id: "root:cache", from: null, to: "cache", label: "static `cache`" },
  { id: "root:view", from: null, to: "parent", label: "local `view`" },
  { id: "order>items", from: "order", to: "items", label: "order.items" },
  { id: "items>item1", from: "items", to: "item1", label: "items[0]" },
  { id: "items>item2", from: "items", to: "item2", label: "items[1]" },
  { id: "cache>report", from: "cache", to: "report", label: "cache.report" },
  { id: "report>item2", from: "report", to: "item2", label: "report.lastItem" },
  { id: "parent>child", from: "parent", to: "child", label: "parent.child" },
  { id: "child>parent", from: "child", to: "parent", label: "child.parent" },
];

export type GraphState = {
  mode: Mode;
  /** Pointers the program has dropped (set to null, or gone out of scope). */
  cut: string[];
  /** Objects whose memory has been returned. */
  freed: string[];
  doubleFrees: number;
  log: string[];
};

export type GraphAction =
  | { type: "cut"; pointer: string }
  | { type: "free"; object: string }
  | { type: "collect" }
  | { type: "reset"; mode?: Mode };

const objectById = (id: string) => OBJECTS.find((o) => o.id === id)!;
const pointerById = (id: string) => POINTERS.find((p) => p.id === id)!;

export function initialGraph(mode: Mode = "tracing"): GraphState {
  return { mode, cut: [], freed: [], doubleFrees: 0, log: [] };
}

/** Pointers that still exist: not dropped, and not stored in an object whose memory is gone. */
export function presentPointers(state: GraphState): Pointer[] {
  return POINTERS.filter((p) => !state.cut.includes(p.id) && (p.from === null || !state.freed.includes(p.from)));
}

/** Objects the program can still reach by following present pointers from the roots (never through freed memory). */
export function reachable(state: GraphState): Set<string> {
  const present = presentPointers(state);
  const seen = new Set<string>();
  const queue = present.filter((p) => p.from === null && !state.freed.includes(p.to)).map((p) => p.to);
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const p of present) if (p.from === id && !state.freed.includes(p.to)) queue.push(p.to);
  }
  return seen;
}

/** Reference counts: how many present pointers, from roots or from allocated objects, point at each allocated object. */
export function refCounts(state: GraphState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const o of OBJECTS) if (!state.freed.includes(o.id)) counts[o.id] = 0;
  for (const p of presentPointers(state)) if (p.to in counts) counts[p.to]++;
  return counts;
}

export type Status = "live" | "garbage" | "leaked" | "freed" | "dangling";

/**
 * What each object is right now. Unreachable but still allocated is "garbage" under a tracing
 * collector (it will be collected) and "leaked" otherwise (nothing will ever free it).
 * "dangling" is freed memory that a live pointer still points at.
 */
export function statuses(state: GraphState): Record<string, Status> {
  const live = reachable(state);
  const dangling = new Set<string>();
  for (const p of presentPointers(state)) {
    if (!state.freed.includes(p.to)) continue;
    if (p.from === null || live.has(p.from)) dangling.add(p.to);
  }
  const result: Record<string, Status> = {};
  for (const o of OBJECTS) {
    if (state.freed.includes(o.id)) result[o.id] = dangling.has(o.id) ? "dangling" : "freed";
    else if (live.has(o.id)) result[o.id] = "live";
    else result[o.id] = state.mode === "tracing" ? "garbage" : "leaked";
  }
  return result;
}

export type Usage = { liveKb: number; leakedKb: number; garbageKb: number; freedKb: number; danglingCount: number };

export function usage(state: GraphState): Usage {
  const st = statuses(state);
  const sum = (s: Status) => OBJECTS.filter((o) => st[o.id] === s).reduce((n, o) => n + o.kb, 0);
  return {
    liveKb: sum("live"),
    leakedKb: sum("leaked"),
    garbageKb: sum("garbage"),
    freedKb: sum("freed") + sum("dangling"),
    danglingCount: OBJECTS.filter((o) => st[o.id] === "dangling").length,
  };
}

/** Frees, one after another, every allocated object whose count has fallen to zero: what a shared_ptr does. */
function cascade(state: GraphState): GraphState {
  let next = state;
  for (;;) {
    const counts = refCounts(next);
    const dead = OBJECTS.find((o) => counts[o.id] === 0);
    if (!dead) return next;
    next = { ...next, freed: [...next.freed, dead.id], log: [...next.log, `count of ${dead.label} hit 0, freed ${dead.kb} KB`] };
  }
}

export function graphReducer(state: GraphState, action: GraphAction): GraphState {
  switch (action.type) {
    case "reset":
      return initialGraph(action.mode ?? state.mode);
    case "cut": {
      if (state.cut.includes(action.pointer)) return state;
      const p = pointerById(action.pointer);
      if (p.from !== null && state.freed.includes(p.from)) return state;
      const next = { ...state, cut: [...state.cut, action.pointer], log: [...state.log, `dropped ${p.label}`] };
      return state.mode === "refcount" ? cascade(next) : next;
    }
    case "free": {
      if (state.mode !== "manual") return state;
      const o = objectById(action.object);
      if (state.freed.includes(o.id)) {
        return { ...state, doubleFrees: state.doubleFrees + 1, log: [...state.log, `double free of ${o.label}: undefined behaviour`] };
      }
      return { ...state, freed: [...state.freed, o.id], log: [...state.log, `free(${o.label}), ${o.kb} KB`] };
    }
    case "collect": {
      if (state.mode !== "tracing") return state;
      const live = reachable(state);
      const garbage = OBJECTS.filter((o) => !live.has(o.id) && !state.freed.includes(o.id));
      if (garbage.length === 0) return { ...state, log: [...state.log, "GC ran: nothing to collect"] };
      const kb = garbage.reduce((n, o) => n + o.kb, 0);
      return {
        ...state,
        freed: [...state.freed, ...garbage.map((o) => o.id)],
        log: [...state.log, `GC marked ${live.size} reachable, swept ${garbage.length} (${kb} KB): ${garbage.map((o) => o.label).join(", ")}`],
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* 2. A generational heap: Eden, survivor spaces, old generation */
/* ------------------------------------------------------------------ */

export type YoungSize = "small" | "medium" | "large";
export type Region = "eden" | "survivor" | "old";

export type HeapConfig = { edenSlots: number; survivorSlots: number; oldSlots: number; tenuring: number };

export const YOUNG_SIZES: Record<YoungSize, { edenSlots: number; survivorSlots: number }> = {
  small: { edenSlots: 12, survivorSlots: 3 },
  medium: { edenSlots: 24, survivorSlots: 5 },
  large: { edenSlots: 48, survivorSlots: 10 },
};
export const OLD_SLOTS = 48;
export const DEFAULT_TENURING = 3;
export const MAX_TENURING = 6;

export type HeapObject = {
  id: number;
  bornAt: number;
  /** Allocations after birth until the program stops using it. */
  lifetime: number;
  region: Region;
  /** Minor collections survived. */
  age: number;
};

export type HeapStats = {
  minor: number;
  full: number;
  /** Objects copied into Old because they reached the tenuring age. */
  promoted: number;
  /** Objects copied into Old early because the survivor space was full. */
  prematurelyPromoted: number;
  /** Live objects visited by collections, a stand-in for total pause time. */
  pauseWork: number;
  /** The most work any single collection did, a stand-in for the worst pause. */
  worstPause: number;
};

export type HeapState = {
  config: HeapConfig;
  objects: HeapObject[];
  /** Allocations so far: the program's clock. */
  clock: number;
  stats: HeapStats;
  oom: boolean;
  log: string[];
};

/** Deterministic pseudo-random number in [0, 100) for the n-th allocation. */
function roll(id: number): number {
  let x = Math.imul(id + 1, 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return (x >>> 0) % 100;
}

/**
 * How long the n-th object stays in use, in allocations: 80% are short (a request's temporaries),
 * 15% medium (a session), 5% long (a cache entry). Most objects die young.
 */
export function lifetimeOf(id: number): number {
  const r = roll(id);
  if (r < 80) return 1 + (r % 4);
  if (r < 95) return 20 + (r % 21);
  return 150 + (r % 51);
}

export const isLive = (o: HeapObject, clock: number) => clock < o.bornAt + o.lifetime;

export function newHeap(young: YoungSize = "medium", tenuring = DEFAULT_TENURING): HeapState {
  return {
    config: { ...YOUNG_SIZES[young], oldSlots: OLD_SLOTS, tenuring },
    objects: [],
    clock: 0,
    stats: { minor: 0, full: 0, promoted: 0, prematurelyPromoted: 0, pauseWork: 0, worstPause: 0 },
    oom: false,
    log: [],
  };
}

export const countIn = (s: HeapState, region: Region) => s.objects.filter((o) => o.region === region).length;

function withPause(stats: HeapStats, work: number): HeapStats {
  return { ...stats, pauseWork: stats.pauseWork + work, worstPause: Math.max(stats.worstPause, work) };
}

/** A full collection: marks everything reachable and drops the rest, in every region. */
export function fullGc(state: HeapState): HeapState {
  const live = state.objects.filter((o) => isLive(o, state.clock));
  const work = live.length + live.filter((o) => o.region === "old").length; // mark everything, compact the old generation
  return {
    ...state,
    objects: live,
    stats: { ...withPause(state.stats, work), full: state.stats.full + 1 },
    log: [...state.log, `full GC: kept ${live.length}, freed ${state.objects.length - live.length}, pause work ${work}`],
  };
}

/**
 * A minor collection: copies the live objects of Eden and the survivor space into a fresh
 * survivor space, aging them by one. An object that reaches the tenuring age, or does not fit in
 * the survivor space, is promoted to the old generation. Dead young objects cost nothing.
 */
export function minorGc(input: HeapState): HeapState {
  const { config, clock } = input;
  const young = input.objects.filter((o) => o.region !== "old");
  const liveYoung = young.filter((o) => isLive(o, clock)).sort((a, b) => b.age - a.age || a.id - b.id); // oldest first
  let survivors = 0;
  let promoted = 0;
  let premature = 0;
  const moved: HeapObject[] = [];
  for (const o of liveYoung) {
    const age = o.age + 1;
    if (age >= config.tenuring) {
      moved.push({ ...o, age, region: "old" });
      promoted++;
    } else if (survivors < config.survivorSlots) {
      moved.push({ ...o, age, region: "survivor" });
      survivors++;
    } else {
      moved.push({ ...o, age, region: "old" });
      premature++;
    }
  }
  const old = input.objects.filter((o) => o.region === "old");
  const work = liveYoung.length;
  let state: HeapState = {
    ...input,
    objects: [...old, ...moved],
    stats: {
      ...withPause(input.stats, work),
      minor: input.stats.minor + 1,
      promoted: input.stats.promoted + promoted,
      prematurelyPromoted: input.stats.prematurelyPromoted + premature,
    },
    log: [...input.log, `minor GC: copied ${liveYoung.length} live (${promoted} promoted, ${premature} early), freed ${young.length - liveYoung.length}`],
  };
  if (countIn(state, "old") > config.oldSlots) {
    // the old generation overflowed: a full collection frees dead old objects; if it's still too full, give up
    state = fullGc(state);
    if (countIn(state, "old") > config.oldSlots) state = { ...state, oom: true, log: [...state.log, "OutOfMemoryError: Java heap space"] };
  }
  return state;
}

/** Allocates `n` objects into Eden, running a minor collection whenever Eden is full. */
export function allocate(input: HeapState, n: number): HeapState {
  let state = input;
  for (let i = 0; i < n && !state.oom; i++) {
    if (countIn(state, "eden") >= state.config.edenSlots) state = minorGc(state);
    if (state.oom) break;
    const id = state.clock;
    state = {
      ...state,
      clock: state.clock + 1,
      objects: [...state.objects, { id, bornAt: state.clock, lifetime: lifetimeOf(id), region: "eden", age: 0 }],
    };
  }
  return state;
}

export function setTenuring(state: HeapState, tenuring: number): HeapState {
  return { ...state, config: { ...state.config, tenuring } };
}

/** Allocates `count` objects in a fresh heap, for comparing configurations. */
export function simulate(young: YoungSize, tenuring: number, count: number): HeapState {
  return allocate(newHeap(young, tenuring), count);
}

/* ------------------------------------------------------------------ */
/* 3. Choosing a collector: pause versus throughput (illustrative) */
/* ------------------------------------------------------------------ */

export const COLLECTORS = ["serial", "parallel", "g1", "zgc"] as const;
export type Collector = (typeof COLLECTORS)[number];

export const G1_PAUSE_GOAL_MS = 200;
/** ZGC's pauses don't grow with the heap: it marks and relocates concurrently. */
export const ZGC_PAUSE_MS = 1;
/** Roughly how well extra cores speed up a stop-the-world collection. */
const PARALLEL_EFFICIENCY = 0.7;
/** Single-threaded copying and compaction: about a second per GB of live data. */
const MS_PER_LIVE_GB = 1000;

/** Rough throughput relative to Parallel (= 100): the share of CPU left for the application. */
export const RELATIVE_THROUGHPUT: Record<Collector, number> = { serial: 96, parallel: 100, g1: 94, zgc: 88 };

/** The longest stop-the-world pause in normal operation, in ms, for `liveGb` GB of live data (a G1 fallback full collection is not modelled). */
export function worstPauseMs(collector: Collector, liveGb: number, cores: number): number {
  const single = liveGb * MS_PER_LIVE_GB;
  const parallel = single / Math.max(1, cores * PARALLEL_EFFICIENCY);
  switch (collector) {
    case "serial":
      return single;
    case "parallel":
      return parallel;
    case "g1":
      return Math.min(G1_PAUSE_GOAL_MS, parallel);
    case "zgc":
      return ZGC_PAUSE_MS;
  }
}
