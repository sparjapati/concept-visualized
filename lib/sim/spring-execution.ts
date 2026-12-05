/**
 * Where does one piece of work run when Spring hands it to a hook, and where does its exception
 * go? The same `placeOrder` transaction saves an order and then runs "the work" (say, send the
 * confirmation). The work either succeeds or throws; the context decides which thread runs it,
 * whether it joins the caller's transaction, whether the caller hears about the failure, and whether
 * the order row survives. Pure and deterministic.
 */

export const CONTEXTS = [
  "request",
  "async-void",
  "async-future",
  "async-event",
  "scheduled",
  "event-sync",
  "event-after-commit",
  "sync-after-commit",
  "sync-after-completion",
] as const;
export type ContextId = (typeof CONTEXTS)[number];

/** What the caller does with the `CompletableFuture` an `@Async` method returned. */
export const OBSERVES = ["ignore", "handle", "get"] as const;
export type Observe = (typeof OBSERVES)[number];

export type Inputs = {
  context: ContextId;
  /** Does the work throw? */
  fails: boolean;
  /** Is the annotated method called as `this.method()` from the same class (bypassing the proxy)? */
  selfInvocation: boolean;
  /** Only used by `async-future`. */
  observe: Observe;
};

export const DEFAULT_INPUTS: Inputs = { context: "request", fails: true, selfInvocation: false, observe: "ignore" };

export type ContextInfo = {
  label: string;
  /** What the code looks like. */
  snippet: string;
};

export const CONTEXT_INFO: Record<ContextId, ContextInfo> = {
  request: { label: "Inline call", snippet: "notifier.send(order)  // plain call in @Transactional placeOrder" },
  "async-void": { label: "@Async void", snippet: "@Async fun send(order: Order)" },
  "async-future": { label: "@Async CompletableFuture", snippet: "@Async fun send(order: Order): CompletableFuture<Unit>" },
  "async-event": { label: "@EventListener + @Async", snippet: "@Async @EventListener fun on(e: OrderPlaced)" },
  scheduled: { label: "@Scheduled", snippet: "@Scheduled(fixedDelay = 5_000) fun retryUnsent()" },
  "event-sync": { label: "@EventListener (sync)", snippet: "@EventListener fun on(e: OrderPlaced)" },
  "event-after-commit": {
    label: "@TransactionalEventListener",
    snippet: "@TransactionalEventListener(phase = AFTER_COMMIT) fun on(e: OrderPlaced)",
  },
  "sync-after-commit": { label: "afterCommit()", snippet: "object : TransactionSynchronization { override fun afterCommit() }" },
  "sync-after-completion": {
    label: "afterCompletion()",
    snippet: "object : TransactionSynchronization { override fun afterCompletion(status: Int) }",
  },
};

/** Contexts where `this.method()` skips a Spring proxy that would otherwise move the work. */
export function selfInvocationApplies(context: ContextId): boolean {
  return context === "async-void" || context === "async-future";
}

export const REQUEST_THREAD = "http-nio-8080-exec-3";
export const POOL_THREAD = "task-1";
export const SCHEDULER_THREAD = "scheduling-1";

export type Lane = "caller" | "worker";
export type TxState = "none" | "open" | "committed" | "rolled-back";
export type Tone = "neutral" | "ok" | "fail" | "side";
export type Step = { lane: Lane; tone: Tone; tx: TxState; text: string };

/** Where the exception finally lands. */
export type Sink =
  | "none"
  | "caller"
  | "caller-after-commit"
  | "async-handler"
  | "future"
  | "future-lost"
  | "scheduler-handler"
  | "tx-log";

export const SINK_LABEL: Record<Sink, string> = {
  none: "Nowhere: the work succeeded",
  caller: "Back to the caller, inside the transaction",
  "caller-after-commit": "Back to the caller, from commit(), after the data is saved",
  "async-handler": "AsyncUncaughtExceptionHandler (default: one log line)",
  future: "Stored in the CompletableFuture, which the caller handles",
  "future-lost": "Stored in the CompletableFuture that nobody reads: lost",
  "scheduler-handler": "The scheduler's ErrorHandler (default: log, keep the schedule)",
  "tx-log": "Logged by the transaction manager, then forgotten",
};

export type CallerSees = "returns-normally" | "throws" | "no-caller";

export type Outcome = {
  /** The context that actually ran, after a self-invocation collapses it to an inline call. */
  effective: ContextId;
  /** True when `this.method()` skipped the proxy and the annotation did nothing. */
  proxyBypassed: boolean;
  workThread: string;
  /** Is the work on a different thread from the caller's? */
  otherThread: boolean;
  /** Does a failure in the work roll the order's transaction back? */
  insideCallersTx: boolean;
  callerSees: CallerSees;
  /** null when no order transaction is involved (a scheduled job). */
  orderSaved: boolean | null;
  sink: Sink;
  steps: Step[];
  summary: string;
};

/** The order transaction states the steps walk through. */
const begin = (): Step => ({ lane: "caller", tone: "neutral", tx: "open", text: "@Transactional placeOrder() starts a transaction" });
const save = (): Step => ({ lane: "caller", tone: "neutral", tx: "open", text: "orderRepository.save(order): INSERT inside the transaction" });
const commit = (text = "placeOrder() returns: the transaction commits, the order is saved"): Step => ({
  lane: "caller",
  tone: "ok",
  tx: "committed",
  text,
});

function inline(i: Inputs, how: string): Pick<Outcome, "steps" | "sink" | "callerSees" | "orderSaved" | "summary"> {
  if (!i.fails) {
    return {
      steps: [begin(), save(), { lane: "caller", tone: "ok", tx: "open", text: `${how}: the work runs and succeeds` }, commit()],
      sink: "none",
      callerSees: "returns-normally",
      orderSaved: true,
      summary: "Everything ran on the caller's thread inside the transaction, and committed.",
    };
  }
  return {
    steps: [
      begin(),
      save(),
      { lane: "caller", tone: "fail", tx: "open", text: `${how}: the work throws a RuntimeException` },
      { lane: "caller", tone: "fail", tx: "rolled-back", text: "the exception unwinds through placeOrder(): the proxy rolls the transaction back, the INSERT is undone" },
      { lane: "caller", tone: "fail", tx: "rolled-back", text: "the exception reaches the controller: the caller sees a 500" },
    ],
    sink: "caller",
    callerSees: "throws",
    orderSaved: false,
    summary: "The work shares the caller's stack, thread and transaction, so its failure is the caller's failure and undoes the order.",
  };
}

function viaPool(i: Inputs): Pick<Outcome, "steps" | "sink" | "callerSees" | "orderSaved" | "summary"> {
  const isFuture = i.context === "async-future";
  const isEvent = i.context === "async-event";
  const submit: Step = {
    lane: "caller",
    tone: "neutral",
    tx: "open",
    text: isEvent
      ? "publishEvent(): the multicaster hands the listener to the pool and returns at once"
      : "the call goes through the @Async proxy: the task is queued for the pool and the call returns at once",
  };
  const start: Step = {
    lane: "worker",
    tone: "side",
    tx: "open",
    text: `${POOL_THREAD} starts the work: another thread, no transaction, and no way to see an uncommitted row`,
  };
  if (!i.fails) {
    return {
      steps: [begin(), save(), submit, { ...start, tone: "ok", text: `${start.text}, then it succeeds` }, commit()],
      sink: "none",
      callerSees: "returns-normally",
      orderSaved: true,
      summary: "The caller never waited for the work; it committed on its own, and the work finished on the pool.",
    };
  }
  const throws: Step = { lane: "worker", tone: "fail", tx: "open", text: `${POOL_THREAD}: the work throws` };
  if (!isFuture) {
    return {
      steps: [
        begin(),
        save(),
        submit,
        start,
        throws,
        { lane: "worker", tone: "fail", tx: "open", text: "no caller to throw to: the AsyncUncaughtExceptionHandler logs it, and nothing else hears" },
        commit(),
      ],
      sink: "async-handler",
      callerSees: "returns-normally",
      orderSaved: true,
      summary: "The caller returned long ago, so the exception is routed to a handler. The order commits whether or not the work worked.",
    };
  }
  const stored: Step = { lane: "worker", tone: "fail", tx: "open", text: "the exception is stored in the CompletableFuture instead of being thrown" };
  if (i.observe === "get") {
    return {
      steps: [
        begin(),
        save(),
        submit,
        start,
        throws,
        stored,
        { lane: "caller", tone: "fail", tx: "open", text: "the caller calls future.get(): it rethrows the failure as an ExecutionException inside the transaction" },
        { lane: "caller", tone: "fail", tx: "rolled-back", text: "the exception unwinds through placeOrder(): rollback, the INSERT is undone" },
        { lane: "caller", tone: "fail", tx: "rolled-back", text: "the exception reaches the controller: the caller sees a 500" },
      ],
      sink: "future",
      callerSees: "throws",
      orderSaved: false,
      summary: "Blocking on the future turns the async failure back into a caller failure, and the rollback it causes does not undo the work that already ran.",
    };
  }
  if (i.observe === "handle") {
    return {
      steps: [
        begin(),
        save(),
        submit,
        start,
        throws,
        stored,
        { lane: "caller", tone: "ok", tx: "open", text: "the caller chained .exceptionally(): the failure is handled (fallback, retry, a log with context)" },
        commit(),
      ],
      sink: "future",
      callerSees: "returns-normally",
      orderSaved: true,
      summary: "The failure reached the one place that can decide what to do about it, and the order is unaffected.",
    };
  }
  return {
    steps: [begin(), save(), submit, start, throws, stored, { lane: "caller", tone: "neutral", tx: "open", text: "the caller never looks at the future" }, commit()],
    sink: "future-lost",
    callerSees: "returns-normally",
    orderSaved: true,
    summary: "The failure sits in a future nobody reads: no log line, no error, no trace. This is the silent one.",
  };
}

function scheduled(i: Inputs): Pick<Outcome, "steps" | "sink" | "callerSees" | "orderSaved" | "summary"> {
  const tick: Step = { lane: "worker", tone: "side", tx: "none", text: `${SCHEDULER_THREAD} wakes at the trigger time: no request, no caller, no transaction` };
  if (!i.fails) {
    return {
      steps: [tick, { lane: "worker", tone: "ok", tx: "none", text: "the job runs and succeeds; the next run is scheduled" }],
      sink: "none",
      callerSees: "no-caller",
      orderSaved: null,
      summary: "Nothing called this job, so there is no one to report to; it runs on its own thread and reschedules itself.",
    };
  }
  return {
    steps: [
      tick,
      { lane: "worker", tone: "fail", tx: "none", text: "the job throws" },
      { lane: "worker", tone: "fail", tx: "none", text: "the scheduler's ErrorHandler logs it and suppresses it" },
      { lane: "worker", tone: "ok", tx: "none", text: "the next run still fires on schedule: one failure does not cancel the job" },
    ],
    sink: "scheduler-handler",
    callerSees: "no-caller",
    orderSaved: null,
    summary: "No caller exists, so the only record is the ErrorHandler's log line. The job keeps firing, failing the same way each time.",
  };
}

function afterCompletion(i: Inputs, name: string, tailText: string): Pick<Outcome, "steps" | "sink" | "callerSees" | "orderSaved" | "summary"> {
  const base = [begin(), save(), commit("placeOrder() returns: the transaction commits, the order is saved")];
  const run: Step = { lane: "caller", tone: i.fails ? "fail" : "ok", tx: "committed", text: `${name} runs on the same thread; the transaction is already committed` };
  if (!i.fails) {
    return {
      steps: [...base, { ...run, text: `${run.text}, and the work succeeds` }],
      sink: "none",
      callerSees: "returns-normally",
      orderSaved: true,
      summary: "The work ran only after the order was safely saved, which is the point of these hooks.",
    };
  }
  return {
    steps: [...base, run, { lane: "caller", tone: "fail", tx: "committed", text: tailText }],
    sink: i.context === "sync-after-completion" ? "tx-log" : "caller-after-commit",
    callerSees: i.context === "sync-after-completion" ? "returns-normally" : "throws",
    orderSaved: true,
    summary:
      i.context === "sync-after-completion"
        ? "Completion callbacks run for cleanup: a failure is only logged, so the caller sees success and the order stays saved."
        : "The failure can't roll anything back, but it isn't swallowed: it surfaces from commit() into the caller's code, which sees an error while the order is already saved (a retry would create it twice).",
  };
}

/** Run one scenario. */
export function run(inputs: Inputs): Outcome {
  const bypassed = inputs.selfInvocation && selfInvocationApplies(inputs.context);
  const effective: ContextId = bypassed ? "request" : inputs.context;
  const i: Inputs = { ...inputs, context: effective };

  let part: Pick<Outcome, "steps" | "sink" | "callerSees" | "orderSaved" | "summary">;
  let workThread = REQUEST_THREAD;
  let insideCallersTx = false;
  switch (effective) {
    case "request":
      part = inline(i, bypassed ? "this.send() skips the proxy, so @Async does nothing and the method runs inline" : "the plain call");
      insideCallersTx = true;
      break;
    case "event-sync":
      part = inline(i, "publishEvent() calls the listener directly, on the publisher's thread");
      insideCallersTx = true;
      break;
    case "async-void":
    case "async-future":
    case "async-event":
      part = viaPool(i);
      workThread = POOL_THREAD;
      break;
    case "scheduled":
      part = scheduled(i);
      workThread = SCHEDULER_THREAD;
      break;
    case "event-after-commit":
      part = afterCompletion(i, "the AFTER_COMMIT listener", "the exception leaves the listener and propagates out of commit() to the caller; the data stays committed");
      break;
    case "sync-after-commit":
      part = afterCompletion(i, "afterCommit()", "the exception leaves the callback and propagates out of commit() to the caller; the data stays committed");
      break;
    case "sync-after-completion":
      part = afterCompletion(i, "afterCompletion()", "the transaction manager catches the exception and logs it; commit() returns normally");
      break;
  }
  const otherThread = workThread !== REQUEST_THREAD;
  return { ...part, effective, proxyBypassed: bypassed, workThread, otherThread, insideCallersTx };
}

export const totalSteps = (inputs: Inputs): number => run(inputs).steps.length;

/** True when a failing run still leaves the order saved but tells the caller it failed, a retry hazard. */
export function failsButSaved(o: Outcome): boolean {
  return o.callerSees === "throws" && o.orderSaved === true;
}

/** True when a failure leaves no trace beyond (at most) the default log. */
export function isSilent(o: Outcome): boolean {
  return o.sink === "future-lost" || o.sink === "async-handler" || o.sink === "tx-log";
}

/* ---- ambient, thread-bound context ---- */

export const HOLDERS = ["request", "security", "mdc", "tx"] as const;
export type Holder = (typeof HOLDERS)[number];
export type Presence = "yes" | "no" | "stale";

export const HOLDER_LABEL: Record<Holder, string> = {
  request: "RequestContextHolder",
  security: "SecurityContextHolder",
  mdc: "MDC (log trace id)",
  tx: "Transaction",
};

/** What reading each holder gives when it is missing. */
export const HOLDER_WHEN_MISSING: Record<Holder, string> = {
  request: "currentRequestAttributes() throws IllegalStateException: No thread-bound request found",
  security: "getAuthentication() returns null: the work runs with no user",
  mdc: "empty: this thread's log lines lose the trace id",
  tx: "no transaction: a @Transactional callee starts its own",
};

/**
 * Which thread-bound holders the work can read. `decorated` means a `TaskDecorator` copies the
 * request attributes, security context and MDC onto the pool thread (a transaction can't be copied).
 */
export function ambient(context: ContextId, decorated: boolean): Record<Holder, Presence> {
  const here: Record<Holder, Presence> = { request: "yes", security: "yes", mdc: "yes", tx: "yes" };
  switch (context) {
    case "request":
    case "event-sync":
      return here;
    case "event-after-commit":
    case "sync-after-commit":
      return { ...here, tx: "stale" };
    case "sync-after-completion":
      return { ...here, tx: "stale" };
    case "async-void":
    case "async-future":
    case "async-event": {
      const copied: Presence = decorated ? "yes" : "no";
      return { request: copied, security: copied, mdc: copied, tx: "no" };
    }
    case "scheduled":
      return { request: "no", security: "no", mdc: "no", tx: "no" };
  }
}
