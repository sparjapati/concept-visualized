/**
 * Concurrent collections: a seeded, tick-based model of threads sharing one map.
 *
 * Counting scenario: T threads count words into a shared 16-bin hash table. Each tick, every
 * thread that can run does one step, in a seeded random order; a step is atomic. What a step is
 * depends on the map:
 *  - hashmap:    get(w), then put(w, c + 1) as HashMap.putVal does it: look at the bin, then write
 *                it. A put that saw an empty bin does `tab[i] = newNode(...)`, so a node another
 *                thread put there in between is overwritten (a lost key).
 *  - syncRacy:   synchronizedMap: get and put each take the map's one lock; nothing spans the pair.
 *  - syncLocked: synchronized (map) { get; put }: the lock is held across both steps.
 *  - chmRacy:    ConcurrentHashMap get (no lock) then put (atomic), but the pair is not atomic.
 *  - chmMerge:   ConcurrentHashMap.merge(w, 1, Int::plus): one atomic step. An empty bin is
 *                filled by CAS; a non-empty bin is updated under synchronized on its first node.
 * Locks: only one thread per tick can hold a given lock (the map's, or one bin's), which is what
 * makes serialisation visible. Ticks and ops per tick are illustrative units, not a benchmark.
 *
 * Iteration scenario: one reader iterates while writers add keys.
 */
import { indexFor, spread, stringHash } from "./hashmap";

export const CAPACITY = 16;
export const VOCAB = ["the", "cat", "sat", "on", "mat"] as const;
export const WORDS_PER_THREAD = 6;
export const THREAD_LIMITS = [1, 8] as const;
/** The map's keys before the reader starts iterating. */
export const INITIAL_KEYS = ["the", "mat", "cat", "sat", "lock", "on"] as const;
/** Keys writers add while the reader iterates, in order. */
export const ADD_WORDS = ["java", "dog", "red", "log", "tree", "fox", "a", "run"] as const;

export const COUNT_KINDS = ["hashmap", "syncRacy", "syncLocked", "chmRacy", "chmMerge"] as const;
export type CountKind = (typeof COUNT_KINDS)[number];
export const ITER_KINDS = ["hashmap", "syncNoLock", "syncLocked", "chm", "cow"] as const;
export type IterKind = (typeof ITER_KINDS)[number];

/** The bin a String key lands in: String.hashCode, spread (sign bit cleared, as CHM does), 16-bin mask. */
export function binOf(key: string): number {
  return indexFor(spread(stringHash(key)) & 0x7fffffff, CAPACITY);
}

/** mulberry32: a tiny seeded PRNG, so a seed always replays the same schedule. */
function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

/** Fisher-Yates with the seeded PRNG; returns the shuffled copy and the new PRNG state. */
function shuffle<T>(items: T[], rng: number): { items: T[]; rng: number } {
  const out = [...items];
  let r = rng;
  for (let i = out.length - 1; i > 0; i--) {
    const n = nextRandom(r);
    r = n.state;
    const j = Math.floor(n.value * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { items: out, rng: r };
}

/** Each thread's words, drawn from the vocabulary by the seed. */
export function workload(threads: number, seed: number): string[][] {
  let r = (seed * 2654435761) >>> 0;
  return Array.from({ length: threads }, () =>
    Array.from({ length: WORDS_PER_THREAD }, () => {
      const n = nextRandom(r);
      r = n.state;
      return VOCAB[Math.floor(n.value * VOCAB.length)];
    }),
  );
}

// ---------------------------------------------------------------- counting

export type CountPhase = "get" | "putCheck" | "putWrite" | "put" | "merge";
export type ActTone = "work" | "blocked" | "cas" | "casFail" | "lock" | "lost" | "done" | "idle";
export type ThreadAct = { text: string; tone: ActTone };
export type BinAct = "cas" | "casFail" | "lock" | "write" | "lost";

export type CountThread = {
  id: string;
  words: string[];
  index: number;
  phase: CountPhase;
  /** The count get() returned (0 when absent), used by the later put. */
  local: number;
  /** HashMap put's look at the bin: was it empty, and was the key there? */
  sawBinEmpty: boolean;
  sawKey: boolean;
  last: ThreadAct;
};

export type CountNode = { key: string; count: number };

export type CountState = {
  kind: CountKind;
  seed: number;
  rng: number;
  tick: number;
  threads: CountThread[];
  bins: CountNode[][];
  /** syncLocked: who holds the map's lock across ticks. */
  heldBy: string | null;
  /** Who used the map's lock this tick (sync kinds). */
  mapLock: string | null;
  binActs: Record<number, BinAct>;
  completed: number;
  blockedTicks: number;
  casFailures: number;
  lostKeys: string[];
  event: string;
};

const firstPhase = (kind: CountKind): CountPhase => (kind === "chmMerge" ? "merge" : "get");
export const isDone = (t: CountThread) => t.index >= t.words.length;

export function initialCount(kind: CountKind, threads: number, seed: number): CountState {
  const words = workload(threads, seed);
  return {
    kind,
    seed,
    rng: seed >>> 0,
    tick: 0,
    threads: words.map((w, i) => ({
      id: `T${i + 1}`,
      words: w,
      index: 0,
      phase: firstPhase(kind),
      local: 0,
      sawBinEmpty: false,
      sawKey: false,
      last: { text: "ready", tone: "idle" },
    })),
    bins: Array.from({ length: CAPACITY }, () => []),
    heldBy: null,
    mapLock: null,
    binActs: {},
    completed: 0,
    blockedTicks: 0,
    casFailures: 0,
    lostKeys: [],
    event: "Press Play or Step. Each tick, every thread that can run does one step.",
  };
}

const TONE_RANK: Record<ActTone, number> = { lost: 6, casFail: 5, blocked: 4, lock: 3, cas: 2, work: 1, done: 0, idle: 0 };

/** Runs one tick: every unfinished thread tries one step, in a seeded order. */
export function countTick(input: CountState): CountState {
  if (input.threads.every(isDone)) return input;
  const bins = input.bins.map((b) => b.map((n) => ({ ...n })));
  const threads = input.threads.map((t) => ({ ...t }));
  const active = threads.filter((t) => !isDone(t));
  const sh = shuffle(active, input.rng);
  const emptyAtStart = bins.map((b) => b.length === 0);
  const binUsed = new Map<number, string>();
  const binActs: Record<number, BinAct> = {};
  let mapLock: string | null = input.heldBy;
  let heldBy = input.heldBy;
  let completed = input.completed;
  let blockedTicks = input.blockedTicks;
  let casFailures = input.casFailures;
  const lostKeys = [...input.lostKeys];
  const kind = input.kind;

  const find = (w: string) => bins[binOf(w)].find((n) => n.key === w);
  const finish = (t: CountThread) => {
    completed++;
    t.index++;
    t.phase = firstPhase(kind);
    t.local = 0;
    if (isDone(t)) t.last = { ...t.last, text: `${t.last.text} · done` };
  };
  /** Atomic write of c to w; flags a lost update when someone else incremented since our get. */
  const write = (t: CountThread, w: string, c: number) => {
    const node = find(w);
    const b = binOf(w);
    if (node) {
      const lost = node.count >= c;
      t.last = lost
        ? { text: `put(${w}, ${c}) over ${node.count}: lost update`, tone: "lost" }
        : { text: `put(${w}, ${c})`, tone: "work" };
      node.count = c;
      binActs[b] = lost ? "lost" : (binActs[b] ?? "write");
    } else {
      bins[b].push({ key: w, count: c });
      t.last = { text: `put(${w}, ${c}) new key`, tone: "work" };
      binActs[b] = binActs[b] ?? "write";
    }
  };
  const blocked = (t: CountThread, text: string) => {
    blockedTicks++;
    t.last = { text, tone: "blocked" };
  };

  for (const t of sh.items) {
    const w = t.words[t.index];
    const b = binOf(w);
    if (kind === "hashmap") {
      if (t.phase === "get") {
        t.local = find(w)?.count ?? 0;
        t.last = { text: `get(${w}) → ${t.local}`, tone: "work" };
        t.phase = "putCheck";
      } else if (t.phase === "putCheck") {
        t.sawBinEmpty = bins[b].length === 0;
        t.sawKey = find(w) !== undefined;
        t.last = { text: `put: bin ${b} ${t.sawBinEmpty ? "empty" : "has nodes"}`, tone: "work" };
        t.phase = "putWrite";
      } else {
        const c = t.local + 1;
        if (t.sawBinEmpty) {
          // tab[i] = newNode(...): replaces whatever is in the bin now.
          const gone = bins[b].filter((n) => n.key !== w).map((n) => n.key);
          const sameKey = bins[b].find((n) => n.key === w);
          bins[b] = [{ key: w, count: c }];
          if (gone.length > 0) {
            lostKeys.push(...gone);
            t.last = { text: `tab[${b}] = new node: wiped ${gone.join(", ")}`, tone: "lost" };
            binActs[b] = "lost";
          } else if (sameKey) {
            t.last = { text: `tab[${b}] = new node over ${w}=${sameKey.count}: lost update`, tone: "lost" };
            binActs[b] = "lost";
          } else {
            t.last = { text: `put(${w}, ${c}) new key`, tone: "work" };
            binActs[b] = binActs[b] ?? "write";
          }
        } else if (t.sawKey && !find(w)) {
          t.last = { text: `put(${w}) into a wiped node: lost`, tone: "lost" };
          binActs[b] = "lost";
        } else {
          write(t, w, c);
        }
        finish(t);
      }
    } else if (kind === "syncRacy" || kind === "syncLocked") {
      const locked = kind === "syncLocked";
      if (mapLock !== null && mapLock !== t.id) {
        blocked(t, `waits for map lock (${mapLock})`);
        continue;
      }
      mapLock = t.id;
      if (t.phase === "get") {
        t.local = find(w)?.count ?? 0;
        t.last = { text: `${locked ? "lock, " : ""}get(${w}) → ${t.local}`, tone: "lock" };
        t.phase = "put";
        if (locked) heldBy = t.id;
      } else {
        write(t, w, t.local + 1);
        if (t.last.tone !== "lost") t.last = { ...t.last, tone: "lock", text: `${t.last.text}${locked ? ", unlock" : ""}` };
        if (locked) heldBy = null;
        finish(t);
      }
    } else if (kind === "chmRacy" && t.phase === "get") {
      t.local = find(w)?.count ?? 0;
      t.last = { text: `get(${w}) → ${t.local}, no lock`, tone: "work" };
      t.phase = "put";
    } else {
      // chmRacy put, or chmMerge merge: one atomic step on bin b.
      const user = binUsed.get(b);
      if (emptyAtStart[b]) {
        if (bins[b].length > 0) {
          casFailures++;
          t.last = { text: `CAS bin ${b} ✗ (${user ?? "lost race"}), retry`, tone: "casFail" };
          binActs[b] = "casFail";
          continue;
        }
        const c = kind === "chmMerge" ? 1 : t.local + 1;
        bins[b].push({ key: w, count: c });
        binUsed.set(b, t.id);
        binActs[b] = "cas";
        t.last = { text: `CAS empty bin ${b}: ${w}=${c}`, tone: "cas" };
        finish(t);
        continue;
      }
      if (user !== undefined) {
        blocked(t, `waits: bin ${b} locked by ${user}`);
        continue;
      }
      binUsed.set(b, t.id);
      binActs[b] = "lock";
      if (kind === "chmMerge") {
        const node = find(w);
        if (node) node.count++;
        else bins[b].push({ key: w, count: 1 });
        t.last = { text: `lock bin ${b}: ${w} → ${node ? node.count : 1}`, tone: "lock" };
      } else {
        write(t, w, t.local + 1);
        if (t.last.tone !== "lost") t.last = { ...t.last, tone: "lock", text: `lock bin ${b}: ${t.last.text}` };
        else binActs[b] = "lost";
      }
      finish(t);
    }
  }

  const tick = input.tick + 1;
  const notable = [...sh.items].sort((a, c) => TONE_RANK[c.last.tone] - TONE_RANK[a.last.tone])[0];
  const allDone = threads.every(isDone);
  const next: CountState = {
    ...input,
    rng: sh.rng,
    tick,
    threads,
    bins,
    heldBy,
    mapLock,
    binActs,
    completed,
    blockedTicks,
    casFailures,
    lostKeys,
    event: "",
  };
  if (allDone) {
    const s = countSummary(next);
    next.event =
      s.lost === 0
        ? `Done in ${tick} ticks: all ${s.expected} increments counted.`
        : `Done in ${tick} ticks: ${s.actual} counted of ${s.expected}, ${s.lost} lost${lostKeys.length ? ` (wiped keys: ${lostKeys.join(", ")})` : ""}.`;
  } else {
    next.event = `Tick ${tick}: ${notable.id} ${notable.last.text}.`;
  }
  return next;
}

export function runCount(s: CountState, maxTicks = 2000): CountState {
  let cur = s;
  for (let i = 0; i < maxTicks && !cur.threads.every(isDone); i++) cur = countTick(cur);
  return cur;
}

export type CountSummary = {
  done: boolean;
  ticks: number;
  expected: number;
  actual: number;
  lost: number;
  lostKeys: string[];
  expectedByWord: Record<string, number>;
  actualByWord: Record<string, number>;
  blockedTicks: number;
  casFailures: number;
  /** Completed increments per tick: an illustrative throughput. */
  opsPerTick: number;
};

export function countSummary(s: CountState): CountSummary {
  const expectedByWord: Record<string, number> = Object.fromEntries(VOCAB.map((w) => [w, 0]));
  for (const t of s.threads) for (const w of t.words) expectedByWord[w]++;
  const actualByWord: Record<string, number> = Object.fromEntries(VOCAB.map((w) => [w, 0]));
  for (const bin of s.bins) for (const n of bin) actualByWord[n.key] = n.count;
  const actual = Object.values(actualByWord).reduce((a, b) => a + b, 0);
  const expected = s.threads.length * WORDS_PER_THREAD;
  return {
    done: s.threads.every(isDone),
    ticks: s.tick,
    expected,
    actual,
    lost: s.completed - actual,
    lostKeys: s.lostKeys,
    expectedByWord,
    actualByWord,
    blockedTicks: s.blockedTicks,
    casFailures: s.casFailures,
    opsPerTick: s.tick === 0 ? 0 : Math.round((s.completed / s.tick) * 100) / 100,
  };
}

// ---------------------------------------------------------------- iteration

export type IterOutcome = "running" | "cme" | "done";

export type IterState = {
  kind: IterKind;
  seed: number;
  rng: number;
  tick: number;
  writers: number;
  /** Map kinds: keys per bin, in insertion order (new nodes go at the tail). */
  bins: string[][];
  /** cow: the list's current array, and the array the reader's iterator holds. */
  list: string[];
  snapshot: string[];
  /** Maps: the next (bin, position) to read; cow: the next index in the snapshot. */
  cursor: { bin: number; pos: number };
  index: number;
  seen: string[];
  toAdd: string[];
  added: string[];
  modCount: number;
  expectedModCount: number;
  lockHeld: boolean;
  copies: number;
  copiedElements: number;
  writerBlockedTicks: number;
  outcome: IterOutcome;
  lastBin: number | null;
  event: string;
};

export function initialIter(kind: IterKind, threads: number, seed: number): IterState {
  const bins: string[][] = Array.from({ length: CAPACITY }, () => []);
  for (const k of INITIAL_KEYS) bins[binOf(k)].push(k);
  return {
    kind,
    seed,
    rng: seed >>> 0,
    tick: 0,
    writers: Math.max(1, threads - 1),
    bins,
    list: [...INITIAL_KEYS],
    snapshot: [...INITIAL_KEYS],
    cursor: { bin: 0, pos: 0 },
    index: 0,
    seen: [],
    toAdd: [...ADD_WORDS],
    added: [],
    modCount: 0,
    expectedModCount: 0,
    lockHeld: false,
    copies: 0,
    copiedElements: 0,
    writerBlockedTicks: 0,
    outcome: "running",
    lastBin: null,
    event: "One reader iterates while the other threads add keys. Press Play or Step.",
  };
}

/** The next entry a map iterator would return from `cursor`, in the current bins. */
function nextEntry(bins: string[][], cursor: { bin: number; pos: number }): { key: string; bin: number; pos: number } | null {
  for (let b = cursor.bin, p = cursor.pos; b < bins.length; b++, p = 0) {
    if (p < bins[b].length) return { key: bins[b][p], bin: b, pos: p };
  }
  return null;
}

export function iterTick(input: IterState): IterState {
  if (input.outcome !== "running") return input;
  const s: IterState = {
    ...input,
    bins: input.bins.map((b) => [...b]),
    list: input.list,
    seen: [...input.seen],
    toAdd: [...input.toAdd],
    added: [...input.added],
    tick: input.tick + 1,
    lastBin: null,
  };
  const actors = ["reader", ...Array.from({ length: s.writers }, (_, i) => `W${i + 1}`)];
  const sh = shuffle(actors, s.rng);
  let rng = sh.rng;
  const notes: string[] = [];
  const failFast = s.kind === "hashmap" || s.kind === "syncNoLock";

  for (const actor of sh.items) {
    if (s.outcome !== "running") break;
    if (actor === "reader") {
      if (s.kind === "cow") {
        if (s.index >= s.snapshot.length) {
          s.outcome = "done";
          notes.push("the reader reached the end of its snapshot");
        } else {
          const k = s.snapshot[s.index++];
          s.seen.push(k);
          notes.push(`reader: next() → ${k} (from its snapshot)`);
        }
        continue;
      }
      if (s.kind === "syncLocked" && !s.lockHeld) {
        s.lockHeld = true;
        notes.push("reader: synchronized (map) {");
      }
      const e = nextEntry(s.bins, s.cursor);
      if (!e) {
        s.outcome = "done";
        if (s.kind === "syncLocked") s.lockHeld = false;
        notes.push(s.kind === "syncLocked" ? "reader finished and released the lock" : "reader finished");
        continue;
      }
      if (failFast && s.modCount !== s.expectedModCount) {
        s.outcome = "cme";
        notes.push("reader: next() sees modCount changed → ConcurrentModificationException");
        continue;
      }
      s.seen.push(e.key);
      s.cursor = { bin: e.bin, pos: e.pos + 1 };
      s.lastBin = e.bin;
      notes.push(`reader: next() → ${e.key} (bin ${e.bin})`);
    } else {
      if (s.toAdd.length === 0) continue;
      if (s.kind === "syncLocked" && s.lockHeld) {
        s.writerBlockedTicks++;
        notes.push(`${actor} blocked: the reader holds the lock`);
        continue;
      }
      const n = nextRandom(rng);
      rng = n.state;
      if (n.value < 0.5) continue;
      const w = s.toAdd.shift()!;
      s.added.push(w);
      if (s.kind === "cow") {
        s.list = [...s.list, w];
        s.copies++;
        s.copiedElements += s.list.length;
        notes.push(`${actor}: add(${w}) copies ${s.list.length - 1} elements into a new array`);
      } else {
        s.bins[binOf(w)].push(w);
        s.modCount++;
        notes.push(`${actor}: put(${w}) into bin ${binOf(w)}`);
      }
    }
  }
  s.rng = rng;
  const sum = iterSummary(s);
  if (s.outcome === "cme") {
    s.event = `ConcurrentModificationException after ${s.seen.length} entries: a writer changed the map since the iterator was created.`;
  } else if (s.outcome === "done") {
    if (s.kind === "cow") s.event = `Saw exactly the ${s.seen.length} elements of its snapshot; the list now has ${s.list.length}, after ${s.copies} array copies.`;
    else if (s.kind === "syncLocked") s.event = `Saw all ${s.seen.length} keys safely, but writers waited ${s.writerBlockedTicks} thread-ticks for the lock.`;
    else s.event = `No exception. Saw ${INITIAL_KEYS.length} original keys${sum.seenAdded.length ? ` plus ${sum.seenAdded.join(", ")}` : ""}${sum.missedAdded.length ? `; missed ${sum.missedAdded.join(", ")} (added behind the cursor)` : ""}.`;
  } else {
    s.event = `Tick ${s.tick}: ${notes.join("; ") || "nothing to do"}.`;
  }
  return s;
}

export function runIter(s: IterState, maxTicks = 500): IterState {
  let cur = s;
  for (let i = 0; i < maxTicks && cur.outcome === "running"; i++) cur = iterTick(cur);
  return cur;
}

export type IterSummary = {
  outcome: IterOutcome;
  seen: string[];
  added: string[];
  seenAdded: string[];
  missedAdded: string[];
  size: number;
  copies: number;
  copiedElements: number;
  writerBlockedTicks: number;
};

export function iterSummary(s: IterState): IterSummary {
  const seenAdded = s.added.filter((k) => s.seen.includes(k));
  return {
    outcome: s.outcome,
    seen: s.seen,
    added: s.added,
    seenAdded,
    missedAdded: s.added.filter((k) => !s.seen.includes(k)),
    size: s.kind === "cow" ? s.list.length : s.bins.reduce((a, b) => a + b.length, 0),
    copies: s.copies,
    copiedElements: s.copiedElements,
    writerBlockedTicks: s.writerBlockedTicks,
  };
}

// ---------------------------------------------------------------- presets

export type Demo = { threads: number; seed: number };

/** Seeds for the prose "show me" buttons, each checked by the tests to reach its outcome. */
export const DEMOS: { count: Record<CountKind, Demo>; iterate: Record<IterKind, Demo> } = {
  count: {
    hashmap: { threads: 4, seed: 2 },
    syncRacy: { threads: 4, seed: 1 },
    syncLocked: { threads: 4, seed: 1 },
    chmRacy: { threads: 4, seed: 1 },
    chmMerge: { threads: 4, seed: 1 },
  },
  iterate: {
    hashmap: { threads: 3, seed: 3 },
    syncNoLock: { threads: 3, seed: 3 },
    syncLocked: { threads: 3, seed: 2 },
    chm: { threads: 3, seed: 2 },
    cow: { threads: 3, seed: 1 },
  },
};
