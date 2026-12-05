/**
 * A small executable model of the Java Memory Model for litmus tests.
 *
 * Each thread is a list of operations. The model allows a thread to run its operations in any
 * order that the JSR-133 reordering rules permit (a plain access may move past another plain access;
 * nothing moves up past an acquire or down past a release), then interleaves the threads one
 * operation at a time over a single memory. An outcome is allowed when some reordering plus some
 * interleaving produces it. A stale read is the same thing seen from the other side: a read moved
 * earlier, or a write moved later.
 *
 * Also computed from each execution: the happens-before edges (program order, volatile write to read,
 * monitor unlock to lock, start, join), whether the program has a data race, and the outcomes that
 * sequential consistency alone would permit, so a surprising outcome is just one outside that set.
 */

export type Access = "plain" | "volatile" | "final";
export type OpKind = "write" | "read" | "lock" | "unlock" | "start" | "join" | "begin" | "end";

export type Op = {
  kind: OpKind;
  var?: string;
  value?: number;
  /** Register a read stores into. */
  reg?: string;
  access?: Access;
  lock?: string;
  /** Thread index started or joined. */
  target?: number;
  /** Runs only if this register holds this value (`if (r1 == 1)`). */
  when?: { reg: string; equals: number };
  /** The read goes through the reference read just before it, and must not be hoisted above it (a final field). */
  dep?: boolean;
  /** Show the value as true/false. */
  bool?: boolean;
};

export type Program = {
  threadNames: string[];
  threads: Op[][];
  initial: Record<string, number>;
  /** Registers that make up the outcome, in display order. */
  watch: string[];
  /** The write and the read whose ordering the page asks about: [thread, index]. */
  focus?: { write: [number, number]; read: [number, number] };
};

// ---------------------------------------------------------------------------------------------
// Reordering rules
// ---------------------------------------------------------------------------------------------

/** Acquire-like: a volatile read, entering a monitor, join(), the first action of a started thread. */
export const isAcquire = (op: Op): boolean => (op.kind === "read" && op.access === "volatile") || op.kind === "lock" || op.kind === "join" || op.kind === "begin";
/** Release-like: a volatile write, leaving a monitor, start(), the last action of a thread. */
export const isRelease = (op: Op): boolean => (op.kind === "write" && op.access === "volatile") || op.kind === "unlock" || op.kind === "start" || op.kind === "end";
const isData = (op: Op): boolean => op.kind === "read" || op.kind === "write";

/** May op j (later in program order) be performed before op i? */
export function mayReorder(ops: readonly Op[], i: number, j: number): boolean {
  const a = ops[i];
  const b = ops[j];
  if (a.var !== undefined && a.var === b.var) return false; // as-if-serial for one variable
  if (isAcquire(a)) return false; // nothing moves up past an acquire
  if (isRelease(b)) return false; // nothing moves down past a release
  if (isRelease(a) && isAcquire(b)) return false; // a release then an acquire stay in order
  if (a.kind === "write" && a.access === "final" && b.kind === "write") return false; // the final-field freeze
  if (b.dep && j === i + 1) return false; // a final field is read through its reference
  return true;
}

export function permutations(n: number): number[][] {
  const out: number[][] = [];
  const walk = (prefix: number[], rest: number[]) => {
    if (rest.length === 0) out.push(prefix);
    for (let k = 0; k < rest.length; k++) walk([...prefix, rest[k]], [...rest.slice(0, k), ...rest.slice(k + 1)]);
  };
  walk([], Array.from({ length: n }, (_, i) => i));
  return out;
}

/** Every order a thread may run its operations in, the program order first. */
export function legalOrders(ops: readonly Op[]): number[][] {
  return permutations(ops.length).filter((order) => {
    const at = new Map(order.map((idx, pos) => [idx, pos]));
    for (let i = 0; i < ops.length; i++) {
      for (let j = i + 1; j < ops.length; j++) {
        if (!mayReorder(ops, i, j) && (at.get(i) as number) > (at.get(j) as number)) return false;
      }
    }
    return true;
  });
}

// ---------------------------------------------------------------------------------------------
// Executions
// ---------------------------------------------------------------------------------------------

export type ExecEvent = {
  thread: number;
  /** Index in the thread's program (source) order. */
  index: number;
  /** Position in this execution's global order, from 0. */
  seq: number;
  /** For a read: the value it returned. */
  value?: number;
  /** For a read: the seq of the write it saw, or null for the initial value. */
  rf?: number | null;
};

export type Execution = { events: ExecEvent[]; orders: number[][] };

type Mode = "reorder" | "sequential";

/** Calls `onLeaf` for every finished execution (one per reordering choice and interleaving). */
function explore(program: Program, mode: Mode, onLeaf: (exec: Execution, regs: Record<string, number>) => void): void {
  const orderChoices = program.threads.map((ops) => (mode === "sequential" ? [Array.from({ length: ops.length }, (_, i) => i)] : legalOrders(ops)));
  const n = program.threads.length;

  const run = (orders: number[][]) => {
    const pos = Array<number>(n).fill(0);
    const mem = { ...program.initial };
    const lastWrite: Record<string, number | null> = {};
    const regs: Record<string, number> = {};
    const owner: Record<string, number | null> = {};
    const started = program.threads.map((ops) => ops[0]?.kind !== "begin");
    const ended = Array<boolean>(n).fill(false);
    const events: ExecEvent[] = [];

    const ready = (t: number): boolean => {
      if (pos[t] >= orders[t].length) return false;
      const op = program.threads[t][orders[t][pos[t]]];
      if (op.kind === "lock") return (owner[op.lock as string] ?? null) === null;
      if (op.kind === "begin") return started[t];
      if (op.kind === "join") return ended[op.target as number];
      return true;
    };

    const go = () => {
      const options = Array.from({ length: n }, (_, t) => t).filter(ready);
      if (options.length === 0) {
        if (pos.every((p, t) => p >= orders[t].length)) onLeaf({ events: events.map((e) => ({ ...e })), orders }, { ...regs });
        return;
      }
      for (const t of options) {
        // snapshot the state this step may change
        const saved = { pc: pos[t], mem: { ...mem }, lw: { ...lastWrite }, regs: { ...regs }, owner: { ...owner }, started: [...started], ended: [...ended], len: events.length };
        const index = orders[t][pos[t]];
        const op = program.threads[t][index];
        pos[t] += 1;
        const skipped = op.when !== undefined && regs[op.when.reg] !== undefined && regs[op.when.reg] !== op.when.equals;
        if (!skipped) {
          const seq = events.length;
          switch (op.kind) {
            case "write":
              mem[op.var as string] = op.value as number;
              lastWrite[op.var as string] = seq;
              events.push({ thread: t, index, seq });
              break;
            case "read": {
              const value = mem[op.var as string] ?? 0;
              regs[op.reg as string] = value;
              events.push({ thread: t, index, seq, value, rf: lastWrite[op.var as string] ?? null });
              break;
            }
            case "lock":
              owner[op.lock as string] = t;
              events.push({ thread: t, index, seq });
              break;
            case "unlock":
              owner[op.lock as string] = null;
              events.push({ thread: t, index, seq });
              break;
            case "start":
              started[op.target as number] = true;
              events.push({ thread: t, index, seq });
              break;
            case "end":
              ended[t] = true;
              events.push({ thread: t, index, seq });
              break;
            default:
              events.push({ thread: t, index, seq });
          }
        }
        go();
        pos[t] = saved.pc;
        Object.keys(mem).forEach((k) => delete mem[k]);
        Object.assign(mem, saved.mem);
        Object.keys(lastWrite).forEach((k) => delete lastWrite[k]);
        Object.assign(lastWrite, saved.lw);
        Object.keys(regs).forEach((k) => delete regs[k]);
        Object.assign(regs, saved.regs);
        Object.keys(owner).forEach((k) => delete owner[k]);
        Object.assign(owner, saved.owner);
        saved.started.forEach((v, k) => (started[k] = v));
        saved.ended.forEach((v, k) => (ended[k] = v));
        events.length = saved.len;
      }
    };
    go();
  };

  const combine = (t: number, chosen: number[][]) => {
    if (t === n) return run(chosen);
    for (const order of orderChoices[t]) combine(t + 1, [...chosen, order]);
  };
  combine(0, []);
}

/** The outcome as the registers a reader would see; a guarded read that did not run shows as null. */
export function outcomeOf(program: Program, regs: Record<string, number>): Record<string, number | null> {
  const guarded = new Map<string, { reg: string; equals: number }>();
  for (const ops of program.threads) for (const op of ops) if (op.reg && op.when) guarded.set(op.reg, op.when);
  return Object.fromEntries(
    program.watch.map((r) => {
      const g = guarded.get(r);
      if (g && regs[g.reg] !== g.equals) return [r, null];
      return [r, regs[r] ?? null];
    }),
  );
}

export const outcomeKey = (program: Program, regs: Record<string, number | null>): string => program.watch.map((r) => `${r}=${regs[r] ?? "-"}`).join(" ");

// ---------------------------------------------------------------------------------------------
// Happens-before
// ---------------------------------------------------------------------------------------------

export type EdgeKind = "program" | "volatile" | "monitor" | "start" | "join";
export type HbEdge = { from: string; to: string; kind: EdgeKind };
export const nodeId = (thread: number, index: number) => `${thread}:${index}`;

/** The happens-before edges of one execution (program order, then the synchronizes-with edges). */
export function hbEdges(program: Program, exec: Execution): HbEdge[] {
  const edges: HbEdge[] = [];
  const opOf = (e: ExecEvent) => program.threads[e.thread][e.index];
  const byThread = program.threads.map((_, t) => exec.events.filter((e) => e.thread === t).sort((a, b) => a.index - b.index));
  for (const list of byThread) {
    for (let k = 0; k + 1 < list.length; k++) edges.push({ from: nodeId(list[k].thread, list[k].index), to: nodeId(list[k + 1].thread, list[k + 1].index), kind: "program" });
  }
  for (const w of exec.events) {
    const wo = opOf(w);
    for (const r of exec.events) {
      if (r.seq <= w.seq || r.thread === w.thread) continue;
      const ro = opOf(r);
      if (wo.kind === "write" && wo.access === "volatile" && ro.kind === "read" && ro.access === "volatile" && wo.var === ro.var) {
        edges.push({ from: nodeId(w.thread, w.index), to: nodeId(r.thread, r.index), kind: "volatile" });
      }
      if (wo.kind === "unlock" && ro.kind === "lock" && wo.lock === ro.lock) edges.push({ from: nodeId(w.thread, w.index), to: nodeId(r.thread, r.index), kind: "monitor" });
    }
    if (wo.kind === "start") {
      const child = exec.events.find((e) => e.thread === wo.target && opOf(e).kind === "begin");
      if (child) edges.push({ from: nodeId(w.thread, w.index), to: nodeId(child.thread, child.index), kind: "start" });
    }
    if (wo.kind === "end") {
      for (const j of exec.events) if (opOf(j).kind === "join" && opOf(j).target === w.thread) edges.push({ from: nodeId(w.thread, w.index), to: nodeId(j.thread, j.index), kind: "join" });
    }
  }
  return edges;
}

/** Does `a` happen-before `b` (a path of edges, which is transitivity)? */
export function happensBefore(edges: readonly HbEdge[], a: string, b: string): boolean {
  const seen = new Set<string>();
  const stack = [a];
  while (stack.length) {
    const cur = stack.pop() as string;
    for (const e of edges) {
      if (e.from !== cur || seen.has(e.to)) continue;
      if (e.to === b) return true;
      seen.add(e.to);
      stack.push(e.to);
    }
  }
  return false;
}

export type Race = { var: string; a: string; b: string };

/** Conflicting accesses by different threads with no happens-before path either way. Volatile pairs are synchronization, not races. */
export function dataRaces(program: Program, exec: Execution): Race[] {
  const edges = hbEdges(program, exec);
  const races: Race[] = [];
  const acc = exec.events.filter((e) => isData(program.threads[e.thread][e.index]));
  for (let i = 0; i < acc.length; i++) {
    for (let j = i + 1; j < acc.length; j++) {
      const x = acc[i];
      const y = acc[j];
      const xo = program.threads[x.thread][x.index];
      const yo = program.threads[y.thread][y.index];
      if (x.thread === y.thread || xo.var !== yo.var) continue;
      if (xo.kind !== "write" && yo.kind !== "write") continue;
      if (xo.access === "volatile" && yo.access === "volatile") continue;
      const a = nodeId(x.thread, x.index);
      const b = nodeId(y.thread, y.index);
      if (!happensBefore(edges, a, b) && !happensBefore(edges, b, a)) races.push({ var: xo.var as string, a, b });
    }
  }
  return races;
}

// ---------------------------------------------------------------------------------------------
// Analysis of a whole program
// ---------------------------------------------------------------------------------------------

export type OutcomeInfo = {
  key: string;
  regs: Record<string, number | null>;
  /** How many (reordering, interleaving) executions produce it. */
  executions: number;
  /** Possible with no reordering at all. */
  sequential: boolean;
  /** The execution that reorders the fewest threads. */
  witness: Execution;
  reorderedThreads: number[];
};

export type Analysis = {
  outcomes: OutcomeInfo[];
  totalExecutions: number;
  /** No sequentially consistent execution contains a data race, so only sequential outcomes can appear. */
  correctlySynchronized: boolean;
  /** Outcomes that need a reordering (or a stale read) to appear. */
  surprising: OutcomeInfo[];
};

const isIdentity = (order: number[]) => order.every((v, i) => v === i);
export const reorderedThreads = (exec: Execution): number[] => exec.orders.flatMap((o, t) => (isIdentity(o) ? [] : [t]));

export function analyse(program: Program): Analysis {
  const sequentialKeys = new Set<string>();
  let racy = false;
  explore(program, "sequential", (exec, regs) => {
    sequentialKeys.add(outcomeKey(program, outcomeOf(program, regs)));
    if (!racy && dataRaces(program, exec).length > 0) racy = true;
  });

  const found = new Map<string, OutcomeInfo>();
  let total = 0;
  explore(program, "reorder", (exec, regs) => {
    total += 1;
    const out = outcomeOf(program, regs);
    const key = outcomeKey(program, out);
    const reordered = reorderedThreads(exec);
    const known = found.get(key);
    if (!known) {
      found.set(key, { key, regs: out, executions: 1, sequential: sequentialKeys.has(key), witness: exec, reorderedThreads: reordered });
    } else {
      known.executions += 1;
      if (reordered.length < known.reorderedThreads.length) {
        known.witness = exec;
        known.reorderedThreads = reordered;
      }
    }
  });

  const outcomes = [...found.values()].sort((a, b) => Number(b.sequential) - Number(a.sequential) || a.key.localeCompare(b.key));
  return { outcomes, totalExecutions: total, correctlySynchronized: !racy, surprising: outcomes.filter((o) => !o.sequential) };
}

/** Whether the focus write happens-before the focus read in this execution; null if either did not run. */
export function focusOrdered(program: Program, exec: Execution): boolean | null {
  if (!program.focus) return null;
  const w = nodeId(...program.focus.write);
  const r = nodeId(...program.focus.read);
  const ran = (id: string) => exec.events.some((e) => nodeId(e.thread, e.index) === id);
  if (!ran(w) || !ran(r)) return null;
  return happensBefore(hbEdges(program, exec), w, r);
}

// ---------------------------------------------------------------------------------------------
// Litmus tests
// ---------------------------------------------------------------------------------------------

const w = (variable: string, value: number, access: Access = "plain", bool = false): Op => ({ kind: "write", var: variable, value, access, bool });
const r = (reg: string, variable: string, access: Access = "plain", extra: Partial<Op> = {}): Op => ({ kind: "read", reg, var: variable, access, ...extra });
const lock = (name = "m"): Op => ({ kind: "lock", lock: name });
const unlock = (name = "m"): Op => ({ kind: "unlock", lock: name });

export type Variant = { id: string; label: string; note: string; program: Program };
export type Scenario = { id: string; title: string; blurb: string; variants: Variant[] };

function publication(ready: Access, data: Access, synchronizedBoth = false): Program {
  const t1 = [w("data", 42, data), w("ready", 1, ready, true)];
  const t2 = [r("r1", "ready", ready, { bool: true }), r("r2", "data", data, { when: { reg: "r1", equals: 1 } })];
  return {
    threadNames: ["Writer", "Reader"],
    threads: synchronizedBoth ? [[lock(), ...t1, unlock()], [lock(), ...t2, unlock()]] : [t1, t2],
    initial: { data: 0, ready: 0 },
    watch: ["r1", "r2"],
    focus: synchronizedBoth ? { write: [0, 1], read: [1, 2] } : { write: [0, 0], read: [1, 1] },
  };
}

function storeBuffering(access: Access, locked: boolean): Program {
  const t1 = [w("x", 1, access), r("r1", "y", access)];
  const t2 = [w("y", 1, access), r("r2", "x", access)];
  return {
    threadNames: ["Thread 1", "Thread 2"],
    threads: locked ? [[lock(), ...t1, unlock()], [lock(), ...t2, unlock()]] : [t1, t2],
    initial: { x: 0, y: 0 },
    watch: ["r1", "r2"],
  };
}

function objectPublication(field: Access, ref: Access, escapes = false, locked = false): Program {
  const ctor = w("x", 42, field);
  const publish = w("ref", 1, ref, true);
  const t1 = escapes ? [publish, ctor] : [ctor, publish];
  const t2 = [r("r1", "ref", ref, { bool: true }), r("r2", "x", field, { when: { reg: "r1", equals: 1 }, dep: field === "final" })];
  return {
    threadNames: ["Publisher", "Reader"],
    threads: locked ? [[lock(), ...t1, unlock()], [lock(), ...t2, unlock()]] : [t1, t2],
    initial: { x: 0, ref: 0 },
    watch: ["r1", "r2"],
    focus: locked ? { write: [0, escapes ? 2 : 1], read: [1, 2] } : { write: [0, escapes ? 1 : 0], read: [1, 1] },
  };
}

function startJoin(kind: "safe" | "late-write" | "no-join"): Program {
  const child: Op[] = [{ kind: "begin" }, r("r1", "data"), w("result", 2), { kind: "end" }];
  const start: Op = { kind: "start", target: 1 };
  const join: Op = { kind: "join", target: 1 };
  const read = r("r2", "result");
  const main = kind === "safe" ? [w("data", 1), start, join, read] : kind === "late-write" ? [start, w("data", 1), join, read] : [w("data", 1), start, read];
  return {
    threadNames: ["main", "worker"],
    threads: [main, child],
    initial: { data: 0, result: 0 },
    watch: ["r1", "r2"],
    focus: kind === "late-write" ? { write: [0, 1], read: [1, 1] } : kind === "no-join" ? { write: [1, 2], read: [0, 2] } : { write: [0, 0], read: [1, 1] },
  };
}

export const SCENARIOS: Scenario[] = [
  {
    id: "publication",
    title: "Flag and data",
    blurb: "One thread writes data then raises a flag; another reads the flag and, if it is up, the data. Can the reader see the flag but stale data?",
    variants: [
      { id: "plain", label: "Plain fields", note: "Nothing orders the two writes or the two reads.", program: publication("plain", "plain") },
      { id: "volatile-ready", label: "volatile ready", note: "The flag write is a release and the flag read an acquire, so the data rides along.", program: publication("volatile", "plain") },
      { id: "volatile-data", label: "volatile data only", note: "The wrong field: a plain flag may still be written before, or read after, the data.", program: publication("plain", "volatile") },
      { id: "volatile-both", label: "Both volatile", note: "Correct, though more than needed: the flag alone does the job.", program: publication("volatile", "volatile") },
      { id: "synchronized", label: "synchronized (same lock)", note: "Unlock then lock is a happens-before edge, and the sections cannot overlap.", program: publication("plain", "plain", true) },
    ],
  },
  {
    id: "store-buffering",
    title: "Two threads, two variables",
    blurb: "Each thread writes its own variable then reads the other's. Can both read 0?",
    variants: [
      { id: "plain", label: "Plain fields", note: "A write may sit in a store buffer while the next read goes ahead.", program: storeBuffering("plain", false) },
      { id: "volatile", label: "volatile x and y", note: "A volatile write then a volatile read never swap, so one thread sees the other's write.", program: storeBuffering("volatile", false) },
      { id: "synchronized", label: "synchronized (same lock)", note: "Whole sections run one after the other.", program: storeBuffering("plain", true) },
    ],
  },
  {
    id: "object",
    title: "Publishing an object",
    blurb: "A thread builds an object with a field and shares a reference to it. Can the reader see the reference but an unset field?",
    variants: [
      { id: "plain", label: "Plain field, plain reference", note: "The reference can become visible before the constructor's write.", program: objectPublication("plain", "plain") },
      { id: "final", label: "final field", note: "The freeze at the end of the constructor guarantees the field, even with no synchronization.", program: objectPublication("final", "plain") },
      { id: "escape", label: "final, but this escapes", note: "The reference is shared inside the constructor, before the freeze: the guarantee is gone.", program: objectPublication("final", "plain", true) },
      { id: "volatile-ref", label: "volatile reference", note: "Publishing through a volatile write makes everything before it visible.", program: objectPublication("plain", "volatile") },
      { id: "synchronized", label: "synchronized (same lock)", note: "Both sides take the same monitor.", program: objectPublication("plain", "plain", false, true) },
    ],
  },
  {
    id: "start-join",
    title: "Thread start and join",
    blurb: "main writes, starts a worker, and reads the worker's result. Which edges does Thread give you for free?",
    variants: [
      { id: "safe", label: "write, start(), join(), read", note: "start() and join() each add an edge, so every value is guaranteed.", program: startJoin("safe") },
      { id: "late-write", label: "write after start()", note: "The write comes after the start edge, so the worker may see 0.", program: startJoin("late-write") },
      { id: "no-join", label: "read without join()", note: "Nothing orders the worker's write before main's read.", program: startJoin("no-join") },
    ],
  },
];

export const scenarioById = (id: string): Scenario => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
export const variantById = (scenario: Scenario, id: string): Variant => scenario.variants.find((v) => v.id === id) ?? scenario.variants[0];

/** Is this register holding a boolean (it was read from a flag shown as true/false)? */
export const isBoolReg = (program: Program, reg: string): boolean =>
  program.threads.some((ops) => ops.some((op) => op.reg === reg && op.bool));

/** A register's value as the reader would print it: true/false for flags, "-" when the read did not run. */
export function formatReg(program: Program, reg: string, value: number | null | undefined): string {
  if (value === null || value === undefined) return "-";
  return isBoolReg(program, reg) ? (value ? "true" : "false") : String(value);
}

/** The source-like text of an operation. */
export function opText(op: Op, program: Program): string {
  const val = (v: number | undefined) => (op.bool ? (v ? "true" : "false") : String(v));
  const guard = op.when ? `if (${op.when.reg}${isBoolReg(program, op.when.reg) ? "" : ` == ${op.when.equals}`}) ` : "";
  switch (op.kind) {
    case "write":
      return `${op.var} = ${val(op.value)}`;
    case "read":
      return `${guard}${op.reg} = ${op.var}`;
    case "lock":
      return `synchronized (${op.lock}) {`;
    case "unlock":
      return "}";
    case "start":
      return "worker.start()";
    case "join":
      return "worker.join()";
    case "begin":
      return "// thread begins";
    case "end":
      return "// thread ends";
  }
}

// ---------------------------------------------------------------------------------------------
// Tearing of a 64-bit value
// ---------------------------------------------------------------------------------------------

export type TearingOutcome = { hex: string; torn: boolean; executions: number };

/**
 * A writer stores all-ones over zero while a reader loads it. A plain long may be written and read
 * as two 32-bit halves (in either order); a volatile long is one indivisible access.
 */
export function tearingOutcomes(isVolatile: boolean): TearingOutcome[] {
  const found = new Map<string, number>();
  const HALF = 0xffffffff;
  const writerOps = isVolatile ? [["all"]] : [["hi", "lo"], ["lo", "hi"]];
  const readerOps = isVolatile ? [["all"]] : [["hi", "lo"], ["lo", "hi"]];
  for (const wOrder of writerOps) {
    for (const rOrder of readerOps) {
      const total = wOrder.length + rOrder.length;
      for (let mask = 0; mask < 1 << total; mask++) {
        if (popcount(mask) !== wOrder.length) continue;
        const mem = { hi: 0, lo: 0 };
        const seen = { hi: 0, lo: 0 };
        let wi = 0;
        let ri = 0;
        for (let k = 0; k < total; k++) {
          if (mask & (1 << k)) {
            const part = wOrder[wi++];
            if (part === "all") {
              mem.hi = HALF;
              mem.lo = HALF;
            } else mem[part as "hi" | "lo"] = HALF;
          } else {
            const part = rOrder[ri++];
            if (part === "all") {
              seen.hi = mem.hi;
              seen.lo = mem.lo;
            } else seen[part as "hi" | "lo"] = mem[part as "hi" | "lo"];
          }
        }
        const hex = `0x${seen.hi.toString(16).padStart(8, "0")}${seen.lo.toString(16).padStart(8, "0")}`;
        found.set(hex, (found.get(hex) ?? 0) + 1);
      }
    }
  }
  return [...found]
    .map(([hex, executions]) => ({ hex, torn: hex !== "0x0000000000000000" && hex !== "0xffffffffffffffff", executions }))
    .sort((a, b) => Number(a.torn) - Number(b.torn) || a.hex.localeCompare(b.hex));
}

const popcount = (n: number): number => {
  let c = 0;
  for (let x = n; x; x &= x - 1) c++;
  return c;
};
