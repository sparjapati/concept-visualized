/**
 * A deterministic model of one request handler that calls three services: fetchUser, then
 * fetchOrders(user) and fetchPrices(user) in parallel, then a short CPU combine step. It is written
 * four ways, and the model computes, per thread, what runs when:
 *
 *   - sequential: each call in turn on the request thread;
 *   - future: Callable tasks on a fixed ThreadPoolExecutor, with a blocking get() per result;
 *   - cfCommon / cfIo: a CompletableFuture pipeline on ForkJoinPool.commonPool() or on a
 *     dedicated fixed I/O pool.
 *
 * The rules it follows are the JDK's (JDK 25 javadoc and source):
 *   - a non-async dependent stage (thenCompose's function, thenCombine's combiner, exceptionally)
 *     runs on the thread that completes the stage it depends on, which can be a timer thread;
 *   - thenCombine fires only when BOTH inputs have completed, even if one already failed
 *     (CompletableFuture.BiApply.tryFire), and a failure reaches dependents as a
 *     CompletionException holding the cause;
 *   - orTimeout completes the future, not the task: the call keeps its thread; its clock starts
 *     when orTimeout is called, here as soon as the call is created, so queueing time counts;
 *   - a task still queued when its future was completed (timed out) skips its body when a thread
 *     finally takes it (AsyncSupply.run checks the result first);
 *   - Future.get(timeout) counts from when get() is called; on a timeout the handler calls
 *     cancel(true), which removes a queued task and interrupts a running one;
 *   - a ThreadPoolExecutor below its core size starts a new thread per task even if one is idle.
 *
 * Simplifications, all illustrative: latencies, pool sizes and the load are made up; a failing
 * call fails after 100 ms; a hung call never returns and ignores interrupts; pool queues are FIFO
 * and a free thread is the lowest-numbered one (the real common pool's queues are not FIFO).
 */

export type Style = "sequential" | "future" | "cfCommon" | "cfIo";
export type Fault = "none" | "fail" | "hang";
export type Service = "user" | "orders" | "prices";
export type Stage = Service | "combine" | "get" | "build" | "chunk" | "timeout";
/** ok / failed: a call that returned or threw; hung: never returned; blocked: a caller waiting in get(); ignored: finished, but nobody reads its result; timedOut: a call ended by the client's own timeout. */
export type SpanState = "ok" | "failed" | "hung" | "blocked" | "ignored" | "timedOut";
export type LaneGroup = "request" | "pool" | "common" | "timer";

export type CfConfig = { style: Style; fault: Fault; target: Service; timeout: boolean; load: boolean };

export type Span = { req: number; stage: Stage; start: number; end: number; state: SpanState; label: string };
export type Lane = { label: string; group: LaneGroup; spans: Span[] };

export type Status = "ok" | "degraded" | "failed" | "hung";
export type RequestResult = {
  id: number;
  arrivedAt: number;
  /** Infinity: never completes. */
  doneAt: number;
  status: Status;
  /** How long the request thread spent waiting (in a blocking call or get()). */
  callerBlockedMs: number;
  fallbacks: Service[];
  skipped: Stage[];
  /** What the code waiting on the result sees, if it failed. */
  error: string | null;
  /** The thread the combine step ran on. */
  combineOn: string | null;
};

export type Stats = {
  /** The slowest request's latency (Infinity if any never completes). */
  latencyMaxMs: number;
  /** Most threads busy (running or blocked) at the same moment. */
  threadsPeak: number;
  /** Threads still held by a call that never returns. */
  threadsStuck: number;
  /** Longest time a task waited in a pool's queue before a thread took it. */
  queueWaitMaxMs: number;
  /** Load only: how long the other common-pool job (a parallel stream's chunks) took; Infinity if it never finished. */
  psMs: number | null;
};

export type Scenario = { config: CfConfig; lanes: Lane[]; requests: RequestResult[]; stats: Stats; axisMs: number; story: string[] };

export const LATENCY_MS: Record<Service, number> = { user: 300, orders: 200, prices: 250 };
export const COMBINE_MS = 20;
export const FAIL_AFTER_MS = 100;
export const TIMEOUT_MS = 1000;
export const LOAD_REQUESTS = 8;
export const ARRIVAL_GAP_MS = 25;
/** Illustrative: a 4-core machine, whose common pool has cores − 1 = 3 workers. */
export const COMMON_THREADS = 3;
export const IO_THREADS = 16;
/** Load only: some other code submits a parallel stream's chunks to the common pool at this time. */
export const PS_AT_MS = 600;
export const PS_CHUNKS = 3;
export const PS_CHUNK_MS = 40;
/** The parallel stream's time on an idle common pool. */
export const ALONE_PS_MS = PS_CHUNK_MS;
const SERVICES: Service[] = ["user", "orders", "prices"];

export const DEFAULT_CONFIG: CfConfig = { style: "future", fault: "none", target: "orders", timeout: false, load: false };

export type PresetKey =
  | "sequential"
  | "future"
  | "cf"
  | "futureFail"
  | "cfFail"
  | "cfUserFail"
  | "fallback"
  | "hang"
  | "hangTimeout"
  | "futureTimeout"
  | "starve"
  | "dedicated"
  | "starveHang";

export const PRESETS: Record<PresetKey, CfConfig> = {
  sequential: { ...DEFAULT_CONFIG, style: "sequential" },
  future: { ...DEFAULT_CONFIG, style: "future" },
  cf: { ...DEFAULT_CONFIG, style: "cfIo" },
  futureFail: { ...DEFAULT_CONFIG, style: "future", fault: "fail", target: "orders" },
  cfFail: { ...DEFAULT_CONFIG, style: "cfIo", fault: "fail", target: "orders" },
  cfUserFail: { ...DEFAULT_CONFIG, style: "cfIo", fault: "fail", target: "user" },
  fallback: { ...DEFAULT_CONFIG, style: "cfIo", fault: "fail", target: "orders", timeout: true },
  hang: { ...DEFAULT_CONFIG, style: "cfIo", fault: "hang", target: "prices" },
  hangTimeout: { ...DEFAULT_CONFIG, style: "cfIo", fault: "hang", target: "prices", timeout: true },
  futureTimeout: { ...DEFAULT_CONFIG, style: "future", fault: "hang", target: "prices", timeout: true },
  starve: { ...DEFAULT_CONFIG, style: "cfCommon", load: true },
  dedicated: { ...DEFAULT_CONFIG, style: "cfIo", load: true },
  starveHang: { ...DEFAULT_CONFIG, style: "cfCommon", fault: "hang", target: "prices", load: true, timeout: true },
};

// ---------------------------------------------------------------------------------------------
// The engine: a discrete-event loop, thread lanes and pools.

type Thread = { lane: Lane; busy: boolean; index: number };
type PoolTask = {
  req: number;
  stage: Stage;
  label: string;
  /** Infinity: never returns. */
  dur: number;
  state: SpanState;
  submittedAt: number;
  /** Checked when a thread takes the task: true skips it (a FutureTask cancelled, an AsyncSupply already completed). */
  skip?: () => boolean;
  onEnd?: (th: Thread, span: Span) => void;
  started?: Thread;
  removed?: boolean;
};
type Pool = { kind: "tpe" | "fjp"; size: number; prefix: string; group: LaneGroup; threads: Thread[]; queue: PoolTask[] };

class Engine {
  now = 0;
  private events: { t: number; seq: number; run: () => void }[] = [];
  private seq = 0;
  lanes: Lane[] = [];
  queueWaitMax = 0;
  notes: string[] = [];

  at(t: number, run: () => void) {
    this.events.push({ t, seq: this.seq++, run });
  }

  run() {
    while (this.events.length) {
      let k = 0;
      for (let i = 1; i < this.events.length; i++) {
        const e = this.events[i];
        const b = this.events[k];
        if (e.t < b.t || (e.t === b.t && e.seq < b.seq)) k = i;
      }
      const [e] = this.events.splice(k, 1);
      this.now = e.t;
      e.run();
    }
  }

  note(text: string) {
    if (!this.notes.includes(text)) this.notes.push(text);
  }

  lane(label: string, group: LaneGroup): Lane {
    const l = { label, group, spans: [] };
    this.lanes.push(l);
    return l;
  }

  open(lane: Lane, req: number, stage: Stage, state: SpanState, label: string, end = Infinity): Span {
    const s: Span = { req, stage, start: this.now, end, state, label };
    lane.spans.push(s);
    return s;
  }

  pool(kind: Pool["kind"], size: number, prefix: string, group: LaneGroup): Pool {
    return { kind, size, prefix, group, threads: [], queue: [] };
  }

  submit(pool: Pool, task: Omit<PoolTask, "submittedAt">): PoolTask {
    const t: PoolTask = { ...task, submittedAt: this.now };
    pool.queue.push(t);
    this.dispatch(pool);
    return t;
  }

  private freeThread(pool: Pool): Thread | undefined {
    // ThreadPoolExecutor: below core, a new thread for the task even if another is idle.
    if (pool.kind === "tpe" && pool.threads.length < pool.size) return this.newThread(pool);
    const idle = pool.threads.find((th) => !th.busy);
    if (idle) return idle;
    if (pool.threads.length < pool.size) return this.newThread(pool);
    return undefined;
  }

  private newThread(pool: Pool): Thread {
    const th: Thread = { lane: this.lane(`${pool.prefix}-${pool.threads.length + 1}`, pool.group), busy: false, index: pool.threads.length };
    pool.threads.push(th);
    return th;
  }

  dispatch(pool: Pool) {
    for (;;) {
      while (pool.queue.length && (pool.queue[0].removed || pool.queue[0].skip?.())) pool.queue.shift();
      if (!pool.queue.length) return;
      const th = this.freeThread(pool);
      if (!th) return;
      const task = pool.queue.shift()!;
      this.queueWaitMax = Math.max(this.queueWaitMax, this.now - task.submittedAt);
      task.started = th;
      th.busy = true;
      const span = this.open(th.lane, task.req, task.stage, task.state, task.label);
      if (Number.isFinite(task.dur)) {
        this.at(this.now + task.dur, () => {
          span.end = this.now;
          th.busy = false;
          task.onEnd?.(th, span);
          this.dispatch(pool);
        });
      }
    }
  }

  /** Runs CPU work on a thread that is already in hand (a non-async stage on the completing thread). */
  inline(th: Thread, pool: Pool | null, req: number, stage: Stage, dur: number, label: string, then: () => void) {
    th.busy = true;
    const span = this.open(th.lane, req, stage, "ok", label, this.now + dur);
    this.at(this.now + dur, () => {
      span.end = this.now;
      th.busy = false;
      then();
      if (pool) this.dispatch(pool);
    });
  }
}

// ---------------------------------------------------------------------------------------------

type Req = RequestResult & { done: boolean; lane: Lane };

const outcomeOf = (c: CfConfig, s: Service): Fault => (c.fault !== "none" && c.target === s ? c.fault : "none");
const durOf = (o: Fault, s: Service) => (o === "none" ? LATENCY_MS[s] : o === "fail" ? FAIL_AFTER_MS : Infinity);
const stateOf = (o: Fault): SpanState => (o === "none" ? "ok" : o === "fail" ? "failed" : "hung");

function finish(e: Engine, r: Req, failed: string | null, skipped: Stage[] = []) {
  if (r.done) return;
  r.done = true;
  r.doneAt = e.now;
  r.error = failed;
  r.skipped = skipped;
  r.status = failed ? "failed" : r.fallbacks.length ? "degraded" : "ok";
}

const after = (s: Service): Stage[] => [...SERVICES.slice(SERVICES.indexOf(s) + 1), "combine"];

function sequential(e: Engine, c: CfConfig, r: Req) {
  const call = (i: number) => {
    if (i === SERVICES.length) {
      e.inline({ lane: r.lane, busy: false, index: 0 }, null, r.id, "combine", COMBINE_MS, "combine", () => finish(e, r, null));
      return;
    }
    const s = SERVICES[i];
    const o = outcomeOf(c, s);
    const start = e.now;
    if (o === "hang" && c.timeout) {
      e.open(r.lane, r.id, s, "timedOut", `${s} (timed out)`, start + TIMEOUT_MS);
      e.at(start + TIMEOUT_MS, () => {
        r.callerBlockedMs += TIMEOUT_MS;
        r.fallbacks.push(s);
        e.note(`The client's own ${TIMEOUT_MS / 1000} s timeout ends the ${s} call at ${e.now} ms, so the thread is free again.`);
        call(i + 1);
      });
      return;
    }
    const d = durOf(o, s);
    e.open(r.lane, r.id, s, stateOf(o), s, start + d);
    if (!Number.isFinite(d)) {
      r.callerBlockedMs = Infinity;
      e.note(`The ${s} call never returns: the request thread waits for ever.`);
      return;
    }
    e.at(start + d, () => {
      r.callerBlockedMs += d;
      if (o === "fail") {
        if (c.timeout) {
          r.fallbacks.push(s);
          e.note(`A try/catch around the ${s} call returns a fallback.`);
        } else {
          e.note(`The IOException is thrown straight up the request thread's stack; ${after(s).join(", ")} never start.`);
          return finish(e, r, "IOException", after(s));
        }
      }
      call(i + 1);
    });
  };
  call(0);
}

type FutureRec = { done: boolean; failed: boolean; task: PoolTask | null; waiter: ((kind: "ok" | "failed") => void) | null; cancelled: boolean };

function future(e: Engine, c: CfConfig, r: Req, pool: Pool) {
  const submit = (s: Service): FutureRec => {
    const o = outcomeOf(c, s);
    const f: FutureRec = { done: false, failed: false, task: null, waiter: null, cancelled: false };
    f.task = e.submit(pool, {
      req: r.id,
      stage: s,
      label: s,
      dur: durOf(o, s),
      state: stateOf(o),
      // FutureTask.run returns at once if the task was cancelled while queued.
      skip: () => f.cancelled,
      onEnd: (_th, span) => {
        f.done = true;
        f.failed = o === "fail";
        if (r.done || f.cancelled) span.state = "ignored";
        const w = f.waiter;
        f.waiter = null;
        w?.(f.failed ? "failed" : "ok");
      },
    });
    return f;
  };

  // get() or get(timeout) on the request thread: a grey "blocked" span until it returns.
  const get = (s: Service, f: FutureRec, then: () => void) => {
    const start = e.now;
    const span = e.open(r.lane, r.id, "get", "blocked", `get(${s})`);
    let settled = false;
    const resume = (kind: "ok" | "failed" | "timeout") => {
      if (settled) return;
      settled = true;
      span.end = e.now;
      r.callerBlockedMs += e.now - start;
      if (kind === "ok") return then();
      if (kind === "timeout") {
        f.cancelled = true;
        r.fallbacks.push(s);
        const th = f.task?.started;
        e.note(
          `get(${s}, ${TIMEOUT_MS / 1000} s) throws TimeoutException at ${e.now} ms: its clock started only when get() was called, at ${start} ms.`,
        );
        if (th && !f.done) e.note(`cancel(true) interrupts ${th.lane.label}, but the hung call ignores interrupts, so the thread stays held.`);
        return then();
      }
      if (c.timeout) {
        r.fallbacks.push(s);
        e.note(`get(${s}) throws ExecutionException; the catch block returns a fallback.`);
        return then();
      }
      const prices = submitted.prices;
      if (s === "orders" && prices && !prices.done && prices.task?.started) {
        e.note(`prices keeps running on ${prices.task.started.lane.label}; nobody will read its result, and get() never cancels it.`);
      }
      finish(e, r, `ExecutionException (getCause(): IOException)`, s === "user" ? after(s) : ["combine"]);
    };
    if (f.done) return resume(f.failed ? "failed" : "ok");
    f.waiter = resume;
    if (c.timeout) e.at(start + TIMEOUT_MS, () => resume("timeout"));
  };

  const submitted: Partial<Record<Service, FutureRec>> = {};
  submitted.user = submit("user");
  get("user", submitted.user, () => {
    submitted.orders = submit("orders");
    submitted.prices = submit("prices");
    get("orders", submitted.orders, () =>
      get("prices", submitted.prices!, () =>
        e.inline({ lane: r.lane, busy: false, index: 0 }, null, r.id, "combine", COMBINE_MS, "combine", () => {
          r.combineOn = r.lane.label;
          finish(e, r, null);
        }),
      ),
    );
  });
}

type Cf = { done: boolean; error: string | null; deps: ((th: Thread, pool: Pool | null) => void)[] };

function completable(e: Engine, c: CfConfig, r: Req, pool: Pool, timer: Thread) {
  const complete = (cf: Cf, error: string | null, th: Thread, p: Pool | null) => {
    if (cf.done) return;
    cf.done = true;
    cf.error = error;
    for (const d of cf.deps) d(th, p);
  };

  const supply = (s: Service): Cf => {
    const o = outcomeOf(c, s);
    const cf: Cf = { done: false, error: null, deps: [] };
    const created = e.now;
    e.submit(pool, {
      req: r.id,
      stage: s,
      label: s,
      dur: durOf(o, s),
      state: stateOf(o),
      skip: () => cf.done,
      onEnd: (th, span) => {
        if (cf.done) {
          span.state = "ignored";
          return;
        }
        if (o === "fail" && c.timeout) {
          r.fallbacks.push(s);
          e.note(`exceptionally() turns the ${s} failure into a fallback on ${th.lane.label}, and the pipeline carries on.`);
          return complete(cf, null, th, pool);
        }
        complete(cf, o === "fail" ? "IOException" : null, th, pool);
      },
    });
    if (c.timeout) {
      e.at(created + TIMEOUT_MS, () => {
        if (cf.done) return;
        r.fallbacks.push(s);
        e.open(timer.lane, r.id, "timeout", "timedOut", `${s} timed out`, e.now);
        e.note(
          `orTimeout fires at ${e.now} ms, ${TIMEOUT_MS / 1000} s after the ${s} future was created; exceptionally() and what follows run on the timer thread.`,
        );
        complete(cf, null, timer, null);
      });
    }
    return cf;
  };

  e.open(r.lane, r.id, "build", "ok", "build pipeline", e.now);
  const user = supply("user");
  user.deps.push(() => {
    if (user.error) {
      e.note("user failed, so thenCompose's function never runs: orders, prices and the combine step are skipped.");
      return finish(e, r, "CompletionException (cause: IOException)", after("user"));
    }
    // thenCompose's function runs on the thread that completed user and starts both calls.
    const orders = supply("orders");
    const prices = supply("prices");
    let pending = 2;
    const onBoth = (th: Thread, p: Pool | null) => {
      if (--pending > 0) return;
      if (orders.error || prices.error) {
        const failed = orders.error ? "orders" : "prices";
        const other = failed === "orders" ? "prices" : "orders";
        e.note(`thenCombine waits for both inputs, so the ${failed} failure surfaces only when ${other} completes, at ${e.now} ms.`);
        return finish(e, r, "CompletionException (cause: IOException)", ["combine"]);
      }
      e.inline(th, p, r.id, "combine", COMBINE_MS, "combine", () => {
        r.combineOn = th.lane.label;
        finish(e, r, null);
      });
    };
    orders.deps.push(onBoth);
    prices.deps.push(onBoth);
  });
}

// ---------------------------------------------------------------------------------------------

export function runScenario(config: CfConfig): Scenario {
  const c = config;
  const e = new Engine();
  const n = c.load ? LOAD_REQUESTS : 1;
  const reqs: Req[] = [];
  for (let i = 0; i < n; i++) {
    reqs.push({
      id: i,
      arrivedAt: i * ARRIVAL_GAP_MS,
      doneAt: Infinity,
      status: "hung",
      callerBlockedMs: 0,
      fallbacks: [],
      skipped: [],
      error: null,
      combineOn: null,
      done: false,
      lane: e.lane(`request-${i + 1}`, "request"),
    });
  }
  const common = e.pool("fjp", COMMON_THREADS, "common", "common");
  const io = c.style === "future" ? e.pool("tpe", IO_THREADS, "pool-thread", "pool") : e.pool("tpe", IO_THREADS, "io", "pool");
  const timer: Thread = { lane: e.lane("timer", "timer"), busy: false, index: 0 };

  for (const r of reqs) {
    e.at(r.arrivedAt, () => {
      if (c.style === "sequential") sequential(e, c, r);
      else if (c.style === "future") future(e, c, r, io);
      else completable(e, c, r, c.style === "cfCommon" ? common : io, timer);
    });
  }

  let psLeft = PS_CHUNKS;
  let psDone = Infinity;
  if (c.load) {
    e.at(PS_AT_MS, () => {
      for (let k = 0; k < PS_CHUNKS; k++) {
        e.submit(common, {
          req: -1,
          stage: "chunk",
          label: "stream",
          dur: PS_CHUNK_MS,
          state: "ok",
          onEnd: () => {
            if (--psLeft === 0) psDone = e.now;
          },
        });
      }
    });
  }

  e.run();

  const requests: RequestResult[] = reqs.map((r) => {
    const rest: RequestResult = {
      id: r.id,
      arrivedAt: r.arrivedAt,
      doneAt: r.doneAt,
      status: r.status,
      callerBlockedMs: r.callerBlockedMs,
      fallbacks: r.fallbacks,
      skipped: r.skipped,
      error: r.error,
      combineOn: r.combineOn,
    };
    if (rest.status === "hung") rest.callerBlockedMs = c.style === "sequential" || c.style === "future" ? Infinity : 0;
    return rest;
  });

  // Lanes worth drawing: those that did something; a CompletableFuture's request threads only when
  // there is one request (their zero-length "build" tick makes the point that they return at once).
  const lanes = e.lanes.filter((l) => l.spans.length > 0 && (l.group !== "request" || !c.load || l.spans.some((s) => s.end > s.start)));
  const order: LaneGroup[] = ["request", "pool", "common", "timer"];
  lanes.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));

  const stats: Stats = {
    latencyMaxMs: Math.max(...requests.map((r) => r.doneAt - r.arrivedAt)),
    threadsPeak: peakBusy(lanes),
    threadsStuck: lanes.filter((l) => l.spans.some((s) => s.end === Infinity)).length,
    queueWaitMaxMs: e.queueWaitMax,
    psMs: c.load ? (Number.isFinite(psDone) ? psDone - PS_AT_MS : Infinity) : null,
  };

  const stuckPool = lanes.filter((l) => l.group !== "request" && l.spans.some((s) => s.end === Infinity)).map((l) => l.label);

  const finite = lanes.flatMap((l) => l.spans.flatMap((s) => [s.start, s.end])).filter(Number.isFinite);
  const anyOpen = lanes.some((l) => l.spans.some((s) => s.end === Infinity));
  const maxFinite = Math.max(0, ...finite);
  const axisMs = Math.max(800, Math.ceil((maxFinite * (anyOpen ? 1.2 : 1.05)) / 100) * 100);

  return { config: c, lanes, requests, stats, axisMs, story: storyOf(c, requests, stats, e.notes, stuckPool) };
}

/** Most lanes with a span of positive length running at the same instant. */
function peakBusy(lanes: Lane[]): number {
  const edges: { t: number; d: number }[] = [];
  for (const l of lanes) {
    for (const s of l.spans) {
      if (s.end <= s.start || l.group === "timer") continue;
      edges.push({ t: s.start, d: 1 }, { t: s.end, d: -1 });
    }
  }
  // Ends before starts at the same instant: a thread handing over to the next task isn't two threads.
  edges.sort((a, b) => a.t - b.t || a.d - b.d);
  let cur = 0;
  let peak = 0;
  for (const x of edges) {
    cur += x.d;
    peak = Math.max(peak, cur);
  }
  return Math.min(peak, lanes.filter((l) => l.group !== "timer").length);
}

export const fmtMs = (ms: number) => (Number.isFinite(ms) ? `${Math.round(ms)} ms` : "never");

function storyOf(c: CfConfig, reqs: RequestResult[], st: Stats, notes: string[], stuckPool: string[]): string[] {
  if (c.load) {
    const lines: string[] = [];
    const done = reqs.filter((r) => Number.isFinite(r.doneAt));
    const hung = reqs.length - done.length;
    const degraded = reqs.filter((r) => r.status === "degraded").length;
    const failed = reqs.filter((r) => r.status === "failed").length;
    lines.push(
      hung === reqs.length
        ? `None of the ${reqs.length} requests completes.`
        : `${reqs.length} requests: the slowest takes ${fmtMs(st.latencyMaxMs)}${hung ? `, ${hung} never complete` : ""}${degraded ? `, ${degraded} answer with a fallback` : ""}${failed ? `, ${failed} fail` : ""}.`,
    );
    lines.push(
      `Up to ${st.threadsPeak} threads busy at once${st.queueWaitMaxMs > 0 ? `; a task waited up to ${fmtMs(st.queueWaitMaxMs)} in a pool queue` : ", and no task waited in a queue"}${st.threadsStuck ? `; ${st.threadsStuck} threads stuck for good` : ""}.`,
    );
    if (st.psMs !== null) {
      lines.push(
        st.psMs === Infinity
          ? "The parallel stream someone else ran on the common pool never finishes: every worker is stuck."
          : st.psMs > ALONE_PS_MS
            ? `The parallel stream someone else ran on the common pool took ${fmtMs(st.psMs)} instead of ${ALONE_PS_MS} ms.`
            : `The parallel stream on the common pool took its usual ${ALONE_PS_MS} ms.`,
      );
    }
    return lines;
  }

  const r = reqs[0];
  const lines: string[] = [];
  const fb = r.fallbacks.length ? ` with a fallback for ${r.fallbacks.join(" and ")}` : "";
  if (r.status === "hung") lines.push(`Never completes: ${c.target} hangs and nothing times out.`);
  else if (r.status === "failed") lines.push(`Fails at ${r.doneAt} ms; the caller sees ${r.error}.`);
  else lines.push(`Done in ${r.doneAt} ms${fb}.`);

  if (c.style === "sequential") lines.push(`The request thread is blocked for ${fmtMs(r.callerBlockedMs)}.`);
  else if (c.style === "future") lines.push(`The request thread is blocked in get() for ${fmtMs(r.callerBlockedMs)}.`);
  else
    lines.push(
      `The request thread builds the pipeline and returns at once${r.combineOn ? `; the combine step ran on ${r.combineOn}, the thread that completed its last input` : ""}.`,
    );
  const cf = c.style === "cfCommon" || c.style === "cfIo";
  if (cf && stuckPool.length) {
    lines.push(
      r.status === "hung"
        ? `${stuckPool.join(", ")} is held for ever by the hung call, and the pipeline's later stages wait for ever too.`
        : `${stuckPool.join(", ")} is still held by the hung call: the timeout completed the future, not the call.`,
    );
  }
  return [...lines, ...notes].slice(0, 4);
}

// ---------------------------------------------------------------------------------------------
// Exception propagation through a chain, step by step (CompletionStage's exceptional-completion
// rules; wrapping per CompletableFuture.encodeThrowable / encodeRelay in JDK 25).

export type FailVariant = "throws" | "manual";
export type ChainStageState = "pending" | "ran" | "skipped" | "recovered";
export type ChainStage = { code: string; kind: "source" | "apply" | "whenComplete" | "exceptionally" | "join" };
export type ChainStep = {
  /** The state of every stage after this step. */
  states: ChainStageState[];
  /** What the stage just reached holds or receives. */
  holds: string;
  text: string;
};

export const CHAIN: ChainStage[] = [
  { code: "source", kind: "source" },
  { code: ".thenApply { parse(it) }", kind: "apply" },
  { code: ".thenApply { total(it) }", kind: "apply" },
  { code: ".whenComplete { _, ex -> log(ex) }", kind: "whenComplete" },
  { code: ".exceptionally { ex -> 0 }", kind: "exceptionally" },
  { code: ".thenApply { format(it) }", kind: "apply" },
  { code: ".join()", kind: "join" },
];

export function chainSource(v: FailVariant): string {
  return v === "throws" ? "supplyAsync { fetchOrders() }  // throws IOException" : "cf.completeExceptionally(IOException())";
}

export function exceptionSteps(v: FailVariant): ChainStep[] {
  const wrapped = "CompletionException(cause = IOException)";
  const s = (ran: ChainStageState[]): ChainStageState[] => CHAIN.map((_, i) => ran[i] ?? "pending");
  return [
    {
      states: s(["ran"]),
      holds: v === "throws" ? wrapped : "IOException",
      text:
        v === "throws"
          ? "The supplier throws. CompletableFuture stores what a stage throws wrapped in a CompletionException, so the source already holds the wrapper."
          : "completeExceptionally stores exactly the exception you pass: the source holds the bare IOException.",
    },
    {
      states: s(["ran", "skipped"]),
      holds: wrapped,
      text:
        v === "throws"
          ? "thenApply's function never runs. Its stage completes exceptionally with the same CompletionException."
          : "thenApply's function never runs. Its stage completes exceptionally, and from here on the cause travels wrapped in a CompletionException.",
    },
    { states: s(["ran", "skipped", "skipped"]), holds: wrapped, text: "Skipped again: the same CompletionException is passed on, not wrapped a second time." },
    {
      states: s(["ran", "skipped", "skipped", "ran"]),
      holds: wrapped,
      text: "whenComplete runs on success and failure alike and sees ex. It can’t recover: its stage completes with the same exception.",
    },
    {
      states: s(["ran", "skipped", "skipped", "ran", "recovered"]),
      holds: "0",
      text: "exceptionally runs only on failure. ex is the CompletionException, so ex.cause is the IOException. It returns 0, and the chain is normal again.",
    },
    { states: s(["ran", "skipped", "skipped", "ran", "recovered", "ran"]), holds: "\"0 items\"", text: "thenApply runs with the fallback value." },
    {
      states: s(["ran", "skipped", "skipped", "ran", "recovered", "ran", "ran"]),
      holds: "\"0 items\"",
      text: "join() returns normally. Without the exceptionally, join() would throw the CompletionException and get() an ExecutionException, both with the IOException as cause.",
    },
  ];
}
