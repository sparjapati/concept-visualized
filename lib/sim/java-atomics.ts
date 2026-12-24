/**
 * Pure logic for the "Atomics and CAS" page.
 *
 * 1. A counter race. T threads each add 1 to a shared counter PER_THREAD times, under one of five
 *    implementations. Time moves in rounds: in every round each unfinished thread takes one
 *    micro-step, as if each had its own core, in a seeded random order (so a seed replays the same
 *    schedule). Shared state changes immediately, so a later thread in the same round sees an
 *    earlier one's write.
 *      plain / volatile  read → compute → write             (volatile doesn't make the three one)
 *      synchronized      lock → read → compute → write → unlock; a thread finding the lock held
 *                        parks, and is woken by the unlocker: the wake-up costs WAKE_ROUNDS
 *      atomic            read → compute → CAS; a failed CAS goes back to read (the retry loop)
 *      adder             LongAdder: CAS on `base` until it fails once, then a cells table; each
 *                        thread CASes the cell its probe hashes to, the table doubles on a failed
 *                        cell CAS until NCPU cells, and a failure also rehashes the probe
 *    Illustrative timing: a write or CAS to a location another thread wrote last stalls the thread
 *    MISS_ROUNDS first (fetching the cache line). The numbers are illustrative; the outcomes
 *    (lost updates, exact totals, retries, parks) follow from the mechanism.
 *
 *    The LongAdder model simplifies java.util.concurrent.atomic.Striped64 (JDK 25): it keeps
 *    "base first, cells on contention", "the table starts at 2 and doubles up to the nearest power
 *    of two ≥ NCPU", "an empty slot gets a new Cell holding x" and "rehash the probe after a
 *    collision", and drops the cellsBusy spin lock and the collide flag.
 *
 * 2. ABA on a Treiber-style lock-free stack: one fixed interleaving run against a plain reference
 *    CAS and against a stamped one (AtomicStampedReference compares reference and stamp).
 */

export const COUNTER_MODES = ["plain", "volatile", "synchronized", "atomic", "adder"] as const;
export type CounterMode = (typeof COUNTER_MODES)[number];

export const PER_THREAD = 4;
export const MIN_THREADS = 1;
export const MAX_THREADS = 8;
/** CPUs of the illustrative machine: caps the LongAdder table (Striped64 uses availableProcessors). */
export const NCPU = 8;
/** Illustrative: rounds from unpark to running again (a context switch), versus 1 for a CAS. */
export const WAKE_ROUNDS = 4;
/** Illustrative: rounds to fetch a cache line another core wrote last. */
export const MISS_ROUNDS = 1;

export type Pc = "lock" | "read" | "compute" | "write" | "cas" | "unlock";
export type ThreadStatus = "ready" | "stalled" | "parked" | "waking" | "done";
export type NoteKind =
  | "read"
  | "compute"
  | "write"
  | "lost"
  | "cas-ok"
  | "cas-fail"
  | "lock"
  | "park"
  | "unlock"
  | "stall"
  | "wake"
  | "parked"
  | "done";
export type Note = { kind: NoteKind; text: string };

export type CounterThread = {
  id: number;
  pc: Pc;
  status: ThreadStatus;
  /** Increments completed. */
  done: number;
  /** The value read (the CAS's expected value). */
  local: number | null;
  /** The value computed (the CAS's new value). */
  next: number | null;
  /** Where the read went and the write/CAS will go: "value", "base" or "c<i>". */
  target: string | null;
  /** LongAdder's per-thread hash (Striped64 uses the ThreadLocalRandom probe). */
  probe: number;
  stallLeft: number;
  /** Set once a stall fetched the line, so the next step performs the access. */
  hasLine: string | null;
  /** What it did in the last round. */
  note: Note | null;
};

export type SumReader = { pos: number; partial: number; len: number; atStart: number };
export type SumResult = { value: number; atStart: number; atEnd: number };

export type CounterState = {
  mode: CounterMode;
  seed: number;
  /** Increments each thread makes. */
  perThread: number;
  rng: number;
  round: number;
  threads: CounterThread[];
  /** The shared counter, for every mode but adder. */
  value: number;
  /** LongAdder's base field and cells table (null until the first contention). */
  base: number;
  cells: (number | null)[] | null;
  lockOwner: number | null;
  parked: number[];
  lastWriter: Record<string, number>;
  /** Increments the threads believe they made (completed writes or successful CASes). */
  ops: number;
  casAttempts: number;
  casFailures: number;
  parks: number;
  wakes: number;
  stalls: number;
  /** Every thread has done its increments (and no sum() is still walking). */
  finished: boolean;
  sumReader: SumReader | null;
  lastSum: SumResult | null;
  /** What happened in the last round, oldest first. */
  log: string[];
};

/** mulberry32: a tiny seeded PRNG, so a seed always replays the same schedule. */
function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

/** Marsaglia xorshift, as Striped64.advanceProbe uses to rehash a colliding thread. */
function advanceProbe(probe: number): number {
  let p = probe | 0;
  p ^= p << 13;
  p ^= p >>> 17;
  p ^= p << 5;
  return p === 0 ? 1 : p;
}

const clampThreads = (n: number) => Math.min(MAX_THREADS, Math.max(MIN_THREADS, Math.round(n) || MIN_THREADS));

export const threadName = (id: number) => `T${id + 1}`;

export function initialCounter(mode: CounterMode, threads: number, seed: number, perThread = PER_THREAD): CounterState {
  const n = clampThreads(threads);
  let rng = seed >>> 0;
  const list: CounterThread[] = [];
  for (let i = 0; i < n; i++) {
    const r = nextRandom(rng);
    rng = r.state;
    list.push({
      id: i,
      pc: mode === "synchronized" ? "lock" : "read",
      status: "ready",
      done: 0,
      local: null,
      next: null,
      target: null,
      probe: Math.floor(r.value * 0x7fffffff) | 1,
      stallLeft: 0,
      hasLine: null,
      note: null,
    });
  }
  return {
    mode,
    seed,
    perThread,
    rng,
    round: 0,
    threads: list,
    value: 0,
    base: 0,
    cells: null,
    lockOwner: null,
    parked: [],
    lastWriter: {},
    ops: 0,
    casAttempts: 0,
    casFailures: 0,
    parks: 0,
    wakes: 0,
    stalls: 0,
    finished: false,
    sumReader: null,
    lastSum: null,
    log: [],
  };
}

/** The counter's value: LongAdder.sum() (base plus every cell) or the single shared variable. */
export function total(s: CounterState): number {
  if (s.mode !== "adder") return s.value;
  return s.base + (s.cells ?? []).reduce<number>((a, c) => a + (c ?? 0), 0);
}

export const expectedTotal = (s: CounterState) => s.threads.length * s.perThread;

/** Increments the threads made that the counter doesn't show: overwritten by another thread. */
export const lostUpdates = (s: CounterState) => s.ops - total(s);

function readLoc(s: CounterState, loc: string): number {
  if (loc === "value") return s.value;
  if (loc === "base") return s.base;
  return s.cells?.[Number(loc.slice(1))] ?? 0;
}

function writeLoc(s: CounterState, loc: string, v: number): void {
  if (loc === "value") s.value = v;
  else if (loc === "base") s.base = v;
  else if (s.cells) s.cells[Number(loc.slice(1))] = v;
}

const locName = (loc: string) => (loc === "value" ? "count" : loc === "base" ? "base" : `cell[${loc.slice(1)}]`);

/** Starts a LongAdder.sum() on a reader thread that walks base, then each cell, one per round. */
export function callSum(s: CounterState): CounterState {
  if (s.mode !== "adder" || s.sumReader || s.finished) return s;
  return { ...s, sumReader: { pos: 0, partial: 0, len: s.cells?.length ?? 0, atStart: total(s) }, lastSum: null };
}

/**
 * Whether the access must first fetch the cache line (another thread wrote it last). Returns true
 * after stalling the thread; the next step performs the access.
 */
function missStall(s: CounterState, t: CounterThread, loc: string): boolean {
  const owner = s.lastWriter[loc];
  if (owner === undefined || owner === t.id || t.hasLine === loc) {
    t.hasLine = null;
    return false;
  }
  t.status = "stalled";
  t.stallLeft = MISS_ROUNDS;
  t.hasLine = loc;
  s.stalls++;
  t.note = { kind: "stall", text: `fetching ${locName(loc)}’s cache line from another core` };
  return true;
}

function finishIncrement(s: CounterState, t: CounterThread): void {
  t.done++;
  s.ops++;
  t.local = null;
  t.next = null;
  t.target = null;
  if (s.mode === "synchronized") {
    t.pc = "unlock";
    return;
  }
  t.pc = "read";
  if (t.done >= s.perThread) t.status = "done";
}

function stepThread(s: CounterState, t: CounterThread): void {
  const name = threadName(t.id);
  if (t.status === "parked") {
    const holder = s.lockOwner === null ? "an unlock" : `${threadName(s.lockOwner)} to unlock`;
    t.note = { kind: "parked", text: `parked: waiting for ${holder}` };
    return;
  }
  if (t.status === "waking") {
    t.stallLeft--;
    if (t.stallLeft <= 0) {
      t.status = "ready";
      t.note = { kind: "wake", text: "scheduled again: will retry the lock" };
    } else t.note = { kind: "wake", text: `waking up (context switch), ${t.stallLeft} more` };
    return;
  }
  if (t.status === "stalled") {
    t.stallLeft--;
    if (t.stallLeft <= 0) t.status = "ready";
    return;
  }

  switch (t.pc) {
    case "lock": {
      if (s.lockOwner === null) {
        if (missStall(s, t, "lock")) return;
        s.lockOwner = t.id;
        s.lastWriter.lock = t.id;
        t.pc = "read";
        t.note = { kind: "lock", text: "monitor free: took it" };
      } else {
        t.status = "parked";
        t.hasLine = null;
        s.parked.push(t.id);
        s.parks++;
        t.note = { kind: "park", text: `monitor held by ${threadName(s.lockOwner)}: parks` };
      }
      return;
    }
    case "read": {
      let loc = "value";
      if (s.mode === "adder") loc = s.cells ? `c${t.probe & (s.cells.length - 1)}` : "base";
      t.target = loc;
      t.local = readLoc(s, loc);
      const empty = loc.startsWith("c") && s.cells?.[Number(loc.slice(1))] === null;
      t.pc = "compute";
      t.note = { kind: "read", text: empty ? `${locName(loc)} is empty` : `read ${locName(loc)} = ${t.local}` };
      return;
    }
    case "compute": {
      t.next = (t.local ?? 0) + 1;
      t.pc = s.mode === "atomic" || s.mode === "adder" ? "cas" : "write";
      t.note = { kind: "compute", text: `computed ${t.local} + 1 = ${t.next}` };
      return;
    }
    case "write": {
      const loc = t.target ?? "value";
      if (missStall(s, t, loc)) return;
      const before = readLoc(s, loc);
      writeLoc(s, loc, t.next ?? 0);
      s.lastWriter[loc] = t.id;
      t.note =
        before !== t.local
          ? { kind: "lost", text: `wrote ${t.next} over ${before}: an update is lost` }
          : { kind: "write", text: `wrote count = ${t.next}` };
      finishIncrement(s, t);
      return;
    }
    case "cas": {
      const loc = t.target ?? "value";
      if (missStall(s, t, loc)) return;
      const isCell = loc.startsWith("c");
      const idx = isCell ? Number(loc.slice(1)) : -1;
      // A slot that was empty when read gets a new Cell holding the increment (no CAS on a value).
      if (isCell && s.cells && s.cells[idx] === null) {
        s.cells[idx] = 1;
        s.lastWriter[loc] = t.id;
        t.note = { kind: "cas-ok", text: `created ${locName(loc)} = 1` };
        finishIncrement(s, t);
        return;
      }
      s.casAttempts++;
      const current = readLoc(s, loc);
      if (current === t.local) {
        writeLoc(s, loc, t.next ?? 0);
        s.lastWriter[loc] = t.id;
        t.note = { kind: "cas-ok", text: `CAS(${locName(loc)}: ${t.local} → ${t.next}) succeeded` };
        finishIncrement(s, t);
        return;
      }
      s.casFailures++;
      let extra = ": retry";
      if (s.mode === "adder") {
        if (!s.cells) {
          s.cells = [null, null];
          extra = ": contention, so a 2-cell table is created";
        } else if (isCell && s.cells.length < NCPU) {
          s.cells = [...s.cells, ...s.cells.map(() => null)];
          extra = `: table doubles to ${s.cells.length} cells`;
        } else extra = ": rehash to another cell";
        if (isCell) t.probe = advanceProbe(t.probe);
      }
      t.note = { kind: "cas-fail", text: `CAS(${locName(loc)}: ${t.local} → ${t.next}) failed, found ${current}${extra}` };
      t.pc = "read";
      t.local = null;
      t.next = null;
      return;
    }
    case "unlock": {
      s.lockOwner = null;
      s.lastWriter.lock = t.id;
      let text = "unlocked";
      const woken = s.parked.shift();
      if (woken !== undefined) {
        const w = s.threads[woken];
        w.status = "waking";
        w.stallLeft = WAKE_ROUNDS;
        w.note = { kind: "wake", text: `unparked by ${name}: context switch` };
        s.wakes++;
        text = `unlocked, unparked ${threadName(woken)}`;
      }
      t.note = { kind: "unlock", text };
      t.pc = t.done >= s.perThread ? "read" : "lock";
      if (t.done >= s.perThread) t.status = "done";
      return;
    }
  }
}

function stepReader(s: CounterState): void {
  const r = s.sumReader;
  if (!r) return;
  if (r.pos === 0) r.partial += s.base;
  else r.partial += s.cells?.[r.pos - 1] ?? 0;
  r.pos++;
  if (r.pos > r.len) {
    s.lastSum = { value: r.partial, atStart: r.atStart, atEnd: total(s) };
    s.sumReader = null;
  }
}

/** One round: every unfinished thread (and a running sum() reader) takes one step, in a seeded order. */
export function stepCounter(prev: CounterState): CounterState {
  if (prev.finished) return prev;
  const s: CounterState = {
    ...prev,
    threads: prev.threads.map((t) => ({ ...t, note: t.status === "done" ? null : t.note })),
    cells: prev.cells ? [...prev.cells] : null,
    parked: [...prev.parked],
    lastWriter: { ...prev.lastWriter },
    sumReader: prev.sumReader ? { ...prev.sumReader } : null,
    round: prev.round + 1,
  };
  const order: number[] = s.threads.filter((t) => t.status !== "done").map((t) => t.id);
  if (s.sumReader) order.push(-1);
  for (let i = order.length - 1; i > 0; i--) {
    const r = nextRandom(s.rng);
    s.rng = r.state;
    const j = Math.floor(r.value * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const summing = s.sumReader !== null;
  for (const id of order) {
    if (id === -1) stepReader(s);
    else stepThread(s, s.threads[id]);
  }
  // sum() "returns" at the end of the round in which it read its last cell.
  if (summing && !s.sumReader && s.lastSum) s.lastSum = { ...s.lastSum, atEnd: total(s) };
  for (const t of s.threads) if (t.status === "done" && !t.note) t.note = { kind: "done", text: "done" };
  s.finished = s.threads.every((t) => t.status === "done") && !s.sumReader;
  return s;
}

/** Runs to the end (bounded, in case of a bug). */
export function runCounter(s: CounterState, maxRounds = 10_000): CounterState {
  let cur = s;
  for (let i = 0; i < maxRounds && !cur.finished; i++) cur = stepCounter(cur);
  return cur;
}

export type CurvePoint = { mode: CounterMode; threads: number; perRound: number; failuresPerOp: number };

const CURVE_SEEDS = [11, 12, 13];
/** More increments than the visual uses, so LongAdder's warm-up (base, then growing the table) doesn't dominate. */
const CURVE_PER_THREAD = 24;
let curveCache: CurvePoint[] | null = null;

/**
 * The illustrative cost model: for the three correct modes and 1…MAX_THREADS threads, increments
 * completed per round and failed CASes per increment, averaged over a few seeds.
 */
export function throughputCurve(): CurvePoint[] {
  if (curveCache) return curveCache;
  const points: CurvePoint[] = [];
  for (const mode of ["synchronized", "atomic", "adder"] as const) {
    for (let t = 1; t <= MAX_THREADS; t++) {
      let rounds = 0;
      let ops = 0;
      let fails = 0;
      for (const seed of CURVE_SEEDS) {
        const s = runCounter(initialCounter(mode, t, seed, CURVE_PER_THREAD));
        rounds += s.round;
        ops += s.ops;
        fails += s.casFailures;
      }
      points.push({ mode, threads: t, perRound: ops / rounds, failuresPerOp: fails / ops });
    }
  }
  curveCache = points;
  return points;
}

/* ------------------------------------------------------------------ ABA */

export type AbaVariant = "reference" | "stamped";
export type NodeId = "A" | "B" | "C";

export type AbaFrame = {
  text: string;
  actor: "T1" | "T2" | null;
  top: NodeId | null;
  stamp: number;
  next: Record<NodeId, NodeId | null>;
  /** The stack from top, following next pointers. */
  chain: NodeId[];
  /** What T1 read before it was paused: the CAS it is about to try. */
  t1: { top: NodeId; stamp: number; next: NodeId | null } | null;
  /** Nodes each thread popped and holds. */
  held: { T1: NodeId[]; T2: NodeId[] };
  /** Nodes that were on the stack, aren't now, and nobody popped: lost. */
  lost: NodeId[];
  cas: "ok" | "fail" | null;
  outcome: "ok" | "corrupt" | null;
};

type AbaMem = { top: NodeId | null; stamp: number; next: Record<NodeId, NodeId | null> };

function chainOf(mem: AbaMem): NodeId[] {
  const out: NodeId[] = [];
  let cur = mem.top;
  while (cur && !out.includes(cur)) {
    out.push(cur);
    cur = mem.next[cur];
  }
  return out;
}

/**
 * The CAS on `top`: AtomicReference compares the reference (==); AtomicStampedReference compares
 * the reference and the stamp, and the stack bumps the stamp on every successful change.
 */
function casTop(mem: AbaMem, variant: AbaVariant, expect: NodeId | null, expectStamp: number, update: NodeId | null): boolean {
  if (mem.top !== expect) return false;
  if (variant === "stamped" && mem.stamp !== expectStamp) return false;
  mem.top = update;
  mem.stamp++;
  return true;
}

/**
 * The interleaving: T1 starts pop() and is paused after reading top = A and A.next = B. T2 pops A,
 * pops B and puts B in its free list (clearing B.next), then pushes A back. T1 resumes.
 */
export function abaFrames(variant: AbaVariant): AbaFrame[] {
  const mem: AbaMem = { top: "A", stamp: 0, next: { A: "B", B: "C", C: null } };
  const held: { T1: NodeId[]; T2: NodeId[] } = { T1: [], T2: [] };
  const everOn: NodeId[] = ["A", "B", "C"];
  let t1: AbaFrame["t1"] = null;
  const frames: AbaFrame[] = [];
  const stampText = variant === "stamped";
  const ref = (n: NodeId | null, st: number) => (stampText ? `[${n ?? "null"}, ${st}]` : (n ?? "null"));

  const push = (text: string, actor: AbaFrame["actor"], cas: AbaFrame["cas"], outcome: AbaFrame["outcome"] = null) => {
    const chain = chainOf(mem);
    const lost = everOn.filter((n) => !chain.includes(n) && !held.T1.includes(n) && !held.T2.includes(n));
    frames.push({
      text,
      actor,
      top: mem.top,
      stamp: mem.stamp,
      next: { ...mem.next },
      chain,
      t1: t1 ? { ...t1 } : null,
      held: { T1: [...held.T1], T2: [...held.T2] },
      lost,
      cas,
      outcome,
    });
  };

  push("The stack holds A → B → C. Both threads are about to pop().", null, null);

  t1 = { top: "A", stamp: mem.stamp, next: mem.next.A };
  push(
    `T1 starts pop(): reads top = ${ref("A", mem.stamp)} and A.next = B, so it will try CAS(top: ${ref("A", mem.stamp)} → ${ref("B", mem.stamp + 1)}). Then it is paused.`,
    "T1",
    null,
  );

  let s = mem.stamp;
  casTop(mem, variant, "A", s, "B");
  held.T2.push("A");
  push(`T2 pops: CAS(top: ${ref("A", s)} → ${ref("B", s + 1)}) succeeds. T2 holds A.`, "T2", "ok");

  s = mem.stamp;
  casTop(mem, variant, "B", s, "C");
  held.T2.push("B");
  mem.next.B = null;
  push(`T2 pops again: CAS(top: ${ref("B", s)} → ${ref("C", s + 1)}) succeeds. Done with B, it puts B in its free list (B.next = null).`, "T2", "ok");

  s = mem.stamp;
  mem.next.A = "C";
  casTop(mem, variant, "C", s, "A");
  held.T2.splice(held.T2.indexOf("A"), 1);
  push(`T2 pushes A back, the same node object: A.next = C, CAS(top: ${ref("C", s)} → ${ref("A", s + 1)}). The stack is A → C.`, "T2", "ok");

  // T1 resumes with what it read before the pause.
  const plan = t1;
  if (casTop(mem, variant, plan.top, plan.stamp, plan.next)) {
    held.T1.push("A");
    t1 = null;
    push(
      "T1 resumes: CAS(top: A → B). top is A again, so the CAS succeeds. It can’t tell “unchanged” from “changed and changed back”.",
      "T1",
      "ok",
    );
    push(
      "Corrupted: top is now B, a node T2 already took and freed, and B.next is null, so C is unreachable: lost. T1 returns A.",
      null,
      null,
      "corrupt",
    );
  } else {
    push(
      `T1 resumes: CAS(top: ${ref(plan.top, plan.stamp)} → ${ref(plan.next, plan.stamp + 1)}) fails. The reference is A again, but the stamp is ${mem.stamp}, not ${plan.stamp}.`,
      "T1",
      "fail",
    );
    s = mem.stamp;
    const nx = mem.next.A;
    t1 = { top: "A", stamp: s, next: nx };
    casTop(mem, variant, "A", s, nx);
    held.T1.push("A");
    t1 = null;
    push(
      `T1 retries with fresh values: top = ${ref("A", s)}, A.next = ${nx}. CAS(top: ${ref("A", s)} → ${ref(nx, s + 1)}) succeeds. T1 returns A; the stack is C. Correct.`,
      "T1",
      "ok",
      "ok",
    );
  }
  return frames;
}
