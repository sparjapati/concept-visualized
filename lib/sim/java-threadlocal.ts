/**
 * ThreadLocal, InheritableThreadLocal and ScopedValue on a small server: a stream of requests from
 * different users runs on pooled worker threads (or one virtual thread per request), and each
 * thread's ThreadLocalMap is tracked entry by entry. Everything is computed from the config, so the
 * same config always gives the same frames.
 *
 * Modelled on OpenJDK's java.lang.ThreadLocal (tag jdk-25-ga): each Thread has a `threadLocals`
 * map (and an `inheritableThreadLocals` map) whose entries hold the ThreadLocal key through a
 * WeakReference and the value strongly. Simplification: a stale entry is cleaned by the next set()
 * on that thread. The real map only expunges stale entries it meets while probing plus a scan of
 * about log2(size) slots, and sweeps them all only before a resize.
 */

export type Mode = "threadlocal" | "inheritable" | "scoped" | "dropped";
export type ThreadsKind = "pool" | "virtual";
export type Handoff = "child" | "pool";

export type TlConfig = {
  mode: Mode;
  /** `currentUser.remove()` in a finally block (ThreadLocal and InheritableThreadLocal modes). */
  remove: boolean;
  /** A per-thread scratch buffer cached with ThreadLocal.withInitial (ThreadLocal mode). */
  buffer: boolean;
  /** Pooled workers, or a new virtual thread per request (ThreadLocal mode). */
  threads: ThreadsKind;
  /** Where the email task goes (InheritableThreadLocal mode): a new child thread, or a mail pool. */
  handoff: Handoff;
};

export const DEFAULT_TL_CONFIG: TlConfig = { mode: "threadlocal", remove: false, buffer: false, threads: "pool", handoff: "child" };

/** Illustrative sizes, in KB. */
export const USER_KB = 1;
export const BUFFER_KB = 256;
export const REPORT_KB = 512;

export type Entry = {
  /** The ThreadLocal object the entry is keyed by. */
  key: string;
  /** False once the ThreadLocal object was garbage collected: the weak key is cleared, a stale entry. */
  keyAlive: boolean;
  value: string;
  kb: number;
  map: "threadLocals" | "inheritableThreadLocals";
};

export type ThreadView = {
  name: string;
  kind: "worker" | "virtual" | "child" | "mail";
  entries: Entry[];
  /** The request (or task) running on it now. */
  running: string | null;
  /** A ScopedValue binding visible to the code running now (scoped mode). */
  binding: string | null;
};

export type Outcome = {
  id: number;
  /** The user the code should see; null means anonymous. */
  expected: string | null;
  /** What `currentUser.get()` returned; null means nothing (anonymous). */
  read: string | null;
  ok: boolean;
  /** The thread that did the read. */
  on: string;
};

export type Phase = "idle" | "start" | "run" | "end" | "handoff" | "gc";

export type TlFrame = {
  phase: Phase;
  threads: ThreadView[];
  /** The request in flight, if any. */
  active: number | null;
  caption: string;
  /** True on the frame where a request reads someone else's value. */
  leak: boolean;
  outcomes: Outcome[];
  /** Illustrative KB held by every live thread's ThreadLocalMaps. */
  retainedKb: number;
  /** Scratch buffers allocated so far (each get() that ran initialValue). */
  allocations: number;
  /** Threads that have ended, taking their maps with them. */
  endedThreads: number;
};

export type Request = { id: number; user: string | null; thread: string; path: string };

/** The pool hands each request to an idle worker; the order is fixed so runs are reproducible. */
export const REQUESTS: Request[] = [
  { id: 1, user: "alice", thread: "worker-1", path: "GET /orders" },
  { id: 2, user: "bob", thread: "worker-2", path: "GET /orders" },
  { id: 3, user: null, thread: "worker-1", path: "GET /home (no login)" },
  { id: 4, user: "carol", thread: "worker-2", path: "GET /orders" },
  { id: 5, user: null, thread: "worker-2", path: "GET /home (no login)" },
  { id: 6, user: "dave", thread: "worker-1", path: "GET /orders" },
];

/** InheritableThreadLocal mode: every request is logged in and hands off an email task. */
export const MAIL_REQUESTS: Request[] = [
  { id: 1, user: "alice", thread: "worker-1", path: "POST /checkout" },
  { id: 2, user: "bob", thread: "worker-2", path: "POST /checkout" },
  { id: 3, user: "carol", thread: "worker-1", path: "POST /checkout" },
  { id: 4, user: "dave", thread: "worker-2", path: "POST /checkout" },
];

export const requestsFor = (config: TlConfig): Request[] =>
  config.mode === "inheritable" ? MAIL_REQUESTS : config.mode === "dropped" ? REQUESTS.slice(0, 3) : REQUESTS;

export const TL_PRESETS = {
  leak: { ...DEFAULT_TL_CONFIG },
  fixed: { ...DEFAULT_TL_CONFIG, remove: true },
  buffer: { ...DEFAULT_TL_CONFIG, remove: true, buffer: true },
  virtual: { ...DEFAULT_TL_CONFIG, threads: "virtual", buffer: true },
  dropped: { ...DEFAULT_TL_CONFIG, mode: "dropped" },
  inheritChild: { ...DEFAULT_TL_CONFIG, mode: "inheritable", handoff: "child" },
  inheritPool: { ...DEFAULT_TL_CONFIG, mode: "inheritable", handoff: "pool" },
  scoped: { ...DEFAULT_TL_CONFIG, mode: "scoped" },
} satisfies Record<string, TlConfig>;
export type TlPresetKey = keyof typeof TL_PRESETS;

export const configKey = (c: TlConfig): string => `${c.mode}|${c.remove}|${c.buffer}|${c.threads}|${c.handoff}`;

export const retainedKb = (threads: ThreadView[]): number =>
  threads.reduce((sum, t) => sum + t.entries.reduce((s, e) => s + e.kb, 0), 0);

const who = (user: string | null) => user ?? "nothing (anonymous)";

/** Builds the frames step by step against a mutable model, snapshotting after each step. */
class Run {
  threads: ThreadView[] = [];
  outcomes: Outcome[] = [];
  allocations = 0;
  endedThreads = 0;
  frames: TlFrame[] = [];

  thread(name: string): ThreadView {
    const t = this.threads.find((x) => x.name === name);
    if (!t) throw new Error(`no thread ${name}`);
    return t;
  }

  addThread(name: string, kind: ThreadView["kind"], entries: Entry[] = []): ThreadView {
    const t: ThreadView = { name, kind, entries, running: null, binding: null };
    this.threads.push(t);
    return t;
  }

  endThread(name: string) {
    this.threads = this.threads.filter((t) => t.name !== name);
    this.endedThreads += 1;
  }

  set(t: ThreadView, key: string, value: string, kb: number, map: Entry["map"] = "threadLocals") {
    // Simplified expunge: the set() finds this thread's stale entries and drops them.
    t.entries = t.entries.filter((e) => e.keyAlive);
    const existing = t.entries.find((e) => e.key === key);
    if (existing) Object.assign(existing, { value, kb });
    else t.entries.push({ key, keyAlive: true, value, kb, map });
  }

  get(t: ThreadView, key: string): string | null {
    return t.entries.find((e) => e.key === key && e.keyAlive)?.value ?? null;
  }

  remove(t: ThreadView, key: string) {
    t.entries = t.entries.filter((e) => e.key !== key);
  }

  snap(phase: Phase, caption: string, active: number | null, leak = false) {
    const threads = this.threads.map((t) => ({ ...t, entries: t.entries.map((e) => ({ ...e })) }));
    this.frames.push({
      phase,
      threads,
      active,
      caption,
      leak,
      outcomes: this.outcomes.map((o) => ({ ...o })),
      retainedKb: retainedKb(threads),
      allocations: this.allocations,
      endedThreads: this.endedThreads,
    });
  }

  record(req: Request, read: string | null, on: string): boolean {
    const ok = read === req.user;
    this.outcomes.push({ id: req.id, expected: req.user, read, ok, on });
    return ok;
  }
}

const USER_KEY = "currentUser";
const BUFFER_KEY = "scratch";

function threadLocalRun(config: TlConfig): TlFrame[] {
  const run = new Run();
  const pooled = config.threads === "pool";
  if (pooled) {
    run.addThread("worker-1", "worker");
    run.addThread("worker-2", "worker");
  }
  run.snap(
    "idle",
    pooled
      ? "Two pooled worker threads, each with its own empty ThreadLocalMap. Six requests are coming; two are anonymous and never call set()."
      : "No pool: each request gets a new virtual thread, which starts with an empty ThreadLocalMap and ends with the request.",
    null,
  );

  for (const req of REQUESTS) {
    const name = pooled ? req.thread : `virtual-${req.id}`;
    const t = pooled ? run.thread(name) : run.addThread(name, "virtual");
    t.running = `#${req.id} ${req.user ?? "anonymous"}`;
    const left = run.get(t, USER_KEY);
    run.snap(
      "start",
      left
        ? `Request #${req.id} (${req.user ?? "anonymous"}) starts on ${name}. Its map still holds currentUser = ${left} from an earlier request.`
        : `Request #${req.id} (${req.user ?? "anonymous"}) starts on ${name}, whose map has no currentUser.`,
      req.id,
    );

    if (req.user) run.set(t, USER_KEY, req.user, USER_KB);
    let bufferNote = "";
    if (config.buffer) {
      if (run.get(t, BUFFER_KEY) === null) {
        run.allocations += 1;
        run.set(t, BUFFER_KEY, `${BUFFER_KB} KB buffer`, BUFFER_KB);
        bufferNote = ` scratch.get() finds no buffer, so withInitial allocates one (${run.allocations} so far).`;
      } else {
        bufferNote = " scratch.get() reuses this thread's buffer.";
      }
    }
    const read = run.get(t, USER_KEY);
    const ok = run.record(req, read, name);
    const setNote = req.user ? `It calls currentUser.set(${req.user}),` : "No login, so nothing calls set(),";
    run.snap(
      "run",
      ok
        ? `${setNote} and currentUser.get() returns ${who(read)}: correct.${bufferNote}`
        : `${setNote} but currentUser.get() returns ${read}: a leftover from an earlier request. This anonymous request now sees ${read}’s orders.${bufferNote}`,
      req.id,
      !ok,
    );

    t.running = null;
    if (!pooled) {
      run.endThread(name);
      run.snap(
        "end",
        `${name} ends with the request, and its map goes with it${config.buffer ? `, including the ${BUFFER_KB} KB buffer: nothing was reused` : ""}. remove() wasn’t needed to stop a leak.`,
        req.id,
      );
    } else if (config.remove) {
      if (req.user) run.remove(t, USER_KEY);
      run.snap(
        "end",
        `finally { currentUser.remove() }: ${name} goes back to the pool with no currentUser${config.buffer ? ". The buffer stays on purpose: it is a per-thread cache" : ""}.`,
        req.id,
      );
    } else {
      const still = run.get(t, USER_KEY);
      run.snap(
        "end",
        still
          ? `No remove(): ${name} goes back to the pool still holding currentUser = ${still}. The next request it runs inherits it.`
          : `${name} goes back to the pool. Nothing was set, so its map is unchanged.`,
        req.id,
      );
    }
  }

  const leaks = run.outcomes.filter((o) => !o.ok).length;
  run.snap(
    "idle",
    leaks > 0
      ? `Done: ${leaks} of 6 requests read another user’s value. The workers still hold the last users they served.`
      : pooled
        ? `Done: all 6 requests read the right user${config.buffer ? `, with only ${run.allocations} buffers allocated for 6 requests` : ""}.`
        : `Done: all 6 requests read the right user, on 6 threads that are all gone${config.buffer ? `, but ${run.allocations} buffers were allocated, one per request` : ""}.`,
    null,
  );
  return run.frames;
}

function inheritableRun(config: TlConfig): TlFrame[] {
  const run = new Run();
  const map = "inheritableThreadLocals" as const;
  run.addThread("worker-1", "worker");
  run.addThread("worker-2", "worker");
  run.snap(
    "idle",
    config.handoff === "child"
      ? "currentUser is an InheritableThreadLocal. Each checkout sets it, then starts a new thread to send the receipt email."
      : "currentUser is an InheritableThreadLocal. Each checkout sets it, then submits the receipt email to a one-thread mail pool, which creates its thread on the first submit.",
    null,
  );

  for (const req of MAIL_REQUESTS) {
    const user = req.user as string;
    const t = run.thread(req.thread);
    t.running = `#${req.id} ${user}`;
    run.set(t, USER_KEY, user, USER_KB, map);
    run.snap("start", `Request #${req.id} on ${req.thread} calls currentUser.set(${user}).`, req.id);

    let reader: ThreadView;
    let caption: string;
    if (config.handoff === "child") {
      const name = `mail-${req.id}`;
      // new Thread(...) runs in the parent: the child's map is a copy of the parent's inheritable map.
      // childValue() returns the parent's value by default: the same object, so it adds no value memory.
      reader = run.addThread(
        name,
        "child",
        t.entries.filter((e) => e.map === map).map((e) => ({ ...e, kb: 0 })),
      );
      caption = `new Thread(…) copies ${req.thread}’s inheritable map into ${name} as it is created (a new map pointing at the same ${user} object), so the email task reads ${user}.`;
    } else {
      const existing = run.threads.find((x) => x.kind === "mail");
      if (existing) {
        reader = existing;
        const held = run.get(existing, USER_KEY);
        caption = `The task goes to mail-pool-1, which already exists, so nothing is copied. It reads its own copy: ${held}${held === user ? "" : `, not ${user}. The receipt goes to the wrong customer`}.`;
      } else {
        reader = run.addThread(
          "mail-pool-1",
          "mail",
          t.entries.filter((e) => e.map === map).map((e) => ({ ...e })),
        );
        caption = `The first submit makes the pool create mail-pool-1, from ${req.thread}, so it inherits currentUser = ${user}. It keeps that copy for as long as it lives.`;
      }
    }
    reader.running = `email for #${req.id}`;
    const read = run.get(reader, USER_KEY);
    const ok = run.record(req, read, reader.name);
    run.snap("handoff", caption, req.id, !ok);

    reader.running = null;
    t.running = null;
    if (config.handoff === "child") run.endThread(reader.name);
    if (config.remove) run.remove(t, USER_KEY);
    run.snap(
      "end",
      [
        config.handoff === "child" ? `mail-${req.id} ends.` : "The mail task ends; mail-pool-1 waits for the next one.",
        config.remove
          ? `${req.thread} calls currentUser.remove()${config.handoff === "pool" ? ", which clears only its own map, not mail-pool-1’s copy" : ""}.`
          : `${req.thread} keeps currentUser = ${user} (no remove()).`,
      ].join(" "),
      req.id,
    );
  }

  const leaks = run.outcomes.filter((o) => !o.ok).length;
  run.snap(
    "idle",
    leaks > 0
      ? `Done: ${leaks} of 4 emails went to the wrong user. Values are copied when a thread is created, and a pool creates its thread once.`
      : "Done: every email reached the right user, at the cost of creating and copying into a new thread per task.",
    null,
  );
  return run.frames;
}

function scopedRun(): TlFrame[] {
  const run = new Run();
  run.addThread("worker-1", "worker");
  run.addThread("worker-2", "worker");
  run.snap("idle", "The same six requests, with USER a ScopedValue: nothing is ever stored in a ThreadLocalMap.", null);

  for (const req of REQUESTS) {
    const t = run.thread(req.thread);
    t.running = `#${req.id} ${req.user ?? "anonymous"}`;
    run.snap("start", `Request #${req.id} (${req.user ?? "anonymous"}) starts on ${req.thread}: no binding, nothing left over.`, req.id);

    t.binding = req.user;
    const read = t.binding;
    run.record(req, read, req.thread);
    run.snap(
      "run",
      req.user
        ? `ScopedValue.where(USER, ${req.user}).run { … }: the handler reads USER.get() = ${req.user}.`
        : "No login, so the handler runs without a binding: USER.isBound() is false and the code treats the request as anonymous.",
      req.id,
    );

    t.binding = null;
    t.running = null;
    run.snap(
      "end",
      req.user ? `run returns and the binding ends: ${req.thread} carries nothing to its next request, with no remove() to forget.` : "The request ends. There was nothing to clean up.",
      req.id,
    );
  }
  run.snap("idle", "Done: all 6 requests saw the right user, and no thread holds anything.", null);
  return run.frames;
}

function droppedRun(): TlFrame[] {
  const run = new Run();
  run.addThread("worker-1", "worker");
  run.addThread("worker-2", "worker");
  run.snap(
    "idle",
    "Each request creates a ReportBuilder whose buffers field is an instance ThreadLocal (not static), sets a 512 KB buffer, and never calls remove().",
    null,
  );

  const steps = REQUESTS.slice(0, 3);
  for (const [i, req] of steps.entries()) {
    const n = i + 1;
    const t = run.thread(req.thread);
    const key = `ReportBuilder#${n}.buffers`;
    t.running = `#${req.id} report`;
    const hadStale = t.entries.some((e) => !e.keyAlive);
    run.set(t, key, `${REPORT_KB} KB buffer`, REPORT_KB);
    run.snap(
      "run",
      hadStale
        ? `Request #${req.id} on ${req.thread} calls set() on a new ThreadLocal. The set() comes across the stale entry and expunges it, freeing that 512 KB.`
        : `Request #${req.id} on ${req.thread} calls set(): a new entry keyed by ReportBuilder#${n}’s ThreadLocal (weakly), holding the buffer (strongly).`,
      req.id,
    );
    t.running = null;
    run.snap(
      "end",
      `The request ends and ReportBuilder#${n} is dropped. Its ThreadLocal is now reachable only through the entry’s weak key, but no GC has run, so the entry looks normal.`,
      req.id,
    );

    if (n === 2) {
      for (const th of run.threads) for (const e of th.entries) e.keyAlive = false;
      run.snap(
        "gc",
        "A GC runs. Both ThreadLocal objects were only weakly reachable, so the keys are cleared: stale entries. The buffers stay, reachable from each Thread → threadLocals → entry → value.",
        null,
      );
    }
  }

  run.snap(
    "idle",
    "worker-1 cleaned its stale entry during a set(). worker-2 hasn’t touched its map since, so its 512 KB stays until it does, or until the thread ends, which in a pool may be never.",
    null,
  );
  return run.frames;
}

export function threadLocalFrames(config: TlConfig): TlFrame[] {
  switch (config.mode) {
    case "threadlocal":
      return threadLocalRun(config);
    case "inheritable":
      return inheritableRun(config);
    case "scoped":
      return scopedRun();
    case "dropped":
      return droppedRun();
  }
}
