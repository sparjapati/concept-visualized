/** Text and data for the thread pools page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const POOL_ANALOGY: AnalogyItem[] = [
  { analogy: "A bank branch has a few tellers on shift", stands_for: "corePoolSize: the threads the pool keeps" },
  {
    analogy: "The first customers of the day each get a teller who is called to the desk for them, even if another teller is already standing idle",
    stands_for: "below core, execute() starts a new thread per task rather than reuse an idle one",
  },
  { analogy: "Once the shift is fully staffed, newcomers join a roped-off waiting line", stands_for: "the work queue" },
  {
    analogy: "Extra tellers come out of the back office only when that line is full, and they serve the customer at the door, not the one at the front of the line",
    stands_for: "threads above core start only when the queue rejects, up to maximumPoolSize, and run the new task",
  },
  { analogy: "An extra teller with no customer for an hour goes back to the back office", stands_for: "keepAliveTime ending an idle thread above core" },
  {
    analogy: "With every teller busy and the line full, the guard turns the customer away",
    stands_for: "the RejectedExecutionHandler (AbortPolicy throws RejectedExecutionException)",
  },
  {
    analogy: "Or the doorman serves that customer himself, and lets nobody else in until he’s done",
    stands_for: "CallerRunsPolicy: the submitting thread runs the task, so it can’t submit more meanwhile",
  },
  {
    analogy: "A line with no rope at all never fills, so the extra tellers are never called, however long it gets",
    stands_for: "an unbounded LinkedBlockingQueue: the pool never grows past core and maximumPoolSize does nothing",
  },
];

export const CONSTRUCTOR_TERMS: Term[] = [
  { term: "corePoolSize", detail: "Threads the pool keeps, even when idle (unless allowCoreThreadTimeOut is on). They are started lazily, one per task, until there are this many." },
  { term: "maximumPoolSize", detail: "The hard cap on threads. Threads above core are only ever created when the queue refuses a task." },
  { term: "keepAliveTime + unit", detail: "How long a thread above core may sit idle before it exits." },
  { term: "workQueue", detail: "The BlockingQueue<Runnable> that holds tasks waiting for a thread. Its type and capacity decide most of the pool’s behaviour." },
  {
    term: "threadFactory",
    detail: "Creates the threads. The default, Executors.defaultThreadFactory(), makes non-daemon, normal-priority threads named pool-N-thread-M.",
  },
  { term: "handler", detail: "The RejectedExecutionHandler called when a task can’t be accepted. Default: AbortPolicy." },
];

export const QUEUE_ROWS: DataTableRow[] = [
  {
    key: "sync",
    cells: [
      <code key="c">SynchronousQueue</code>,
      "Holds nothing. offer() succeeds only if an idle thread is waiting for work, so every other task needs a new thread.",
      "Used by newCachedThreadPool (core 0, max Integer.MAX_VALUE). The javadoc says direct hand-offs generally need an unbounded max, which allows unbounded thread growth if tasks keep arriving faster than they finish.",
    ],
  },
  {
    key: "unbounded",
    cells: [
      <>
        <code>LinkedBlockingQueue</code> (no capacity)
      </>,
      "Never full, so step 3 never happens: no more than core threads are ever created, and maximumPoolSize has no effect.",
      "Used by newFixedThreadPool and newSingleThreadExecutor. Smooths bursts, but under sustained overload the backlog grows until memory runs out, and every task’s latency hides in the queue.",
    ],
  },
  {
    key: "bounded",
    cells: [
      <code key="c">ArrayBlockingQueue(n)</code>,
      "Fills, then the pool grows to max, then tasks are rejected. Overload becomes visible.",
      "The real trade-off: a big queue with few threads saves CPU and context switches but can cap throughput; a small queue needs more threads. You have to choose the numbers (or a bounded LinkedBlockingQueue(n)).",
    ],
  },
  {
    key: "priority",
    cells: [
      <code key="c">PriorityBlockingQueue</code>,
      "Unbounded too, so the same rule applies: max is never reached.",
      "Runs queued tasks in priority order. Tasks must be Comparable or you pass a comparator; Without a comparator, a non-Comparable element throws ClassCastException, and submit() wraps each task in a FutureTask, which isn’t Comparable: pair it with execute() or a comparator that understands the wrapper.",
    ],
  },
];

export const FACTORY_ROWS: DataTableRow[] = [
  { key: "fixed", cells: [<code key="c">newFixedThreadPool(n)</code>, "core = max = n", "Unbounded LinkedBlockingQueue", "Threads live until shutdown"] },
  { key: "single", cells: [<code key="c">newSingleThreadExecutor()</code>, "1, can’t be reconfigured", "Unbounded LinkedBlockingQueue", "Tasks run strictly one after another"] },
  { key: "cached", cells: [<code key="c">newCachedThreadPool()</code>, "core 0, max Integer.MAX_VALUE", "SynchronousQueue", "Idle threads die after 60 s"] },
  { key: "scheduled", cells: [<code key="c">newScheduledThreadPool(n)</code>, "n core threads", "An internal unbounded delay queue", "Delayed and periodic tasks"] },
  { key: "stealing", cells: [<code key="c">newWorkStealingPool()</code>, "parallelism = processors", "A ForkJoinPool (Java 8)", "See ForkJoin; not a ThreadPoolExecutor"] },
  { key: "virtual", cells: [<code key="c">newVirtualThreadPerTaskExecutor()</code>, "A new virtual thread per task, unbounded", "None", "Java 21; not a pool at all"] },
];

export const POLICY_TERMS: Term[] = [
  {
    term: "AbortPolicy (the default)",
    detail:
      "execute() throws RejectedExecutionException in the submitting thread. In a burst, every task past the pool’s capacity is lost unless the caller catches the exception and does something (retry later, return 503).",
  },
  {
    term: "CallerRunsPolicy",
    detail:
      "The thread that called execute() runs the task itself. The javadoc calls it “a simple feedback control mechanism that will slow down the rate that new tasks are submitted”: while the submitter is busy it submits nothing. No task is lost (unless the pool is shut down, when it is discarded), but the submitter, often a request thread, is now doing the slow work.",
  },
  {
    term: "DiscardPolicy",
    detail: "Drops the new task without a word. “Designed only for those rare cases in which task completion is never relied upon”: metrics samples, best-effort cache warming.",
  },
  {
    term: "DiscardOldestPolicy",
    detail:
      "Drops the task at the head of the queue (the one that has waited longest) and calls execute() again for the new one. The javadoc calls it “rarely acceptable”: the dropped task’s Future never completes unless you cancel it yourself.",
  },
];

export const LIFECYCLE_TERMS: Term[] = [
  { term: "shutdown()", detail: "Stops accepting tasks; queued and running tasks still run. It returns at once and doesn’t wait." },
  {
    term: "shutdownNow()",
    detail: "Removes the queued tasks and returns them as a List<Runnable>, then interrupts the running ones. A task that ignores interrupts may never stop.",
  },
  { term: "awaitTermination(t, unit)", detail: "Blocks until every task has finished after a shutdown, the timeout passes, or the caller is interrupted." },
  {
    term: "close() (Java 19)",
    detail:
      "ExecutorService became AutoCloseable: close() calls shutdown() and waits for every task. If the waiting thread is interrupted it falls back to shutdownNow(). Kotlin’s use { } and Java’s try-with-resources call it.",
  },
];

export const SHUTDOWN_CODE = `// Two-phase shutdown, after the ExecutorService javadoc's shutdownAndAwaitTermination
fun ExecutorService.shutdownGracefully(timeout: Long, unit: TimeUnit) {
    shutdown()                                     // no new tasks; queued ones still run
    try {
        if (!awaitTermination(timeout, unit)) {
            val neverStarted = shutdownNow()       // drains the queue, interrupts running tasks
            log.warn("pool did not finish in time dropped={}", neverStarted.size)
            awaitTermination(timeout, unit)
        }
    } catch (e: InterruptedException) {
        shutdownNow()
        Thread.currentThread().interrupt()         // keep the interrupt status
    }
}

// Java 19+: close() = shutdown() + wait for everything
Executors.newFixedThreadPool(4).use { pool ->
    files.forEach { file -> pool.execute { index(file) } }
}                                                  // returns once every file is indexed`;

export const EXCEPTION_CODE = `val pool = Executors.newFixedThreadPool(2)

pool.execute { error("boom") }
// The exception leaves run(): the worker thread dies, its UncaughtExceptionHandler prints
// the stack trace to stderr, and the pool starts a replacement thread.

val future = pool.submit(Runnable { error("boom") })
// submit() wraps the task in a FutureTask, which catches the exception and stores it.
// Nothing is printed. Nobody calls get()? The failure is gone.
future.get()   // throws ExecutionException, cause = IllegalStateException("boom")`;

export const POOL_CODE = `private val ioThreads = AtomicInteger()

val ioPool = ThreadPoolExecutor(
    16, 32,                                   // corePoolSize, maximumPoolSize
    30, TimeUnit.SECONDS,                     // idle threads above core exit after 30 s
    ArrayBlockingQueue<Runnable>(500),        // BOUNDED: overload becomes visible
    ThreadFactory { task -> Thread(task, "io-pool-\${ioThreads.incrementAndGet()}") },
    ThreadPoolExecutor.CallerRunsPolicy(),    // full: the submitter runs it (back-pressure)
).apply {
    prestartAllCoreThreads()                  // optional: no thread-start cost on the first 16 tasks
}`;

export const SPRING_CODE = `@Bean
fun reportExecutor(): ThreadPoolTaskExecutor = ThreadPoolTaskExecutor().apply {
    setCorePoolSize(8)                // default 1
    setMaxPoolSize(16)                // default Integer.MAX_VALUE
    setQueueCapacity(200)             // default Integer.MAX_VALUE: unbounded, so max would never be used
    setThreadNamePrefix("report-")
    setRejectedExecutionHandler(ThreadPoolExecutor.CallerRunsPolicy())  // default: AbortPolicy
    setWaitForTasksToCompleteOnShutdown(true)
    setAwaitTerminationSeconds(30)
}`;

export const SCHEDULED_CODE = `val scheduler = Executors.newScheduledThreadPool(1)

scheduler.scheduleWithFixedDelay({
    try {
        refreshRates()
    } catch (e: Exception) {
        // Without this catch, ONE failure cancels every future run, silently.
        log.warn("rate refresh failed", e)
    }
}, 0, 30, TimeUnit.SECONDS)`;

export const SCHEDULE_ROWS: DataTableRow[] = [
  {
    key: "rate",
    cells: [
      <code key="c">scheduleAtFixedRate</code>,
      "Runs at initialDelay, initialDelay + period, + 2 × period… measured from the planned start.",
      "Starts late, never concurrently: the missed runs follow back to back until it catches up with the grid.",
    ],
  },
  {
    key: "delay",
    cells: [
      <code key="c">scheduleWithFixedDelay</code>,
      "Waits the delay after each run ends, then runs again.",
      "Everything after it shifts; there is no grid to catch up with.",
    ],
  },
];

export const FIX_OPT = "Fixed pool";
export const CACHED_OPT = "Cached pool";
export const BOUNDED_OPT = "Bounded custom ThreadPoolExecutor";
export const SCHED_OPT = "Scheduled pool";
export const VT_OPT = "Virtual thread per task";
export const FJ_OPT = "ForkJoinPool";
export const DECIDE_OPTIONS = [FIX_OPT, CACHED_OPT, BOUNDED_OPT, SCHED_OPT, VT_OPT, FJ_OPT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the work CPU-bound or blocking I/O?",
    answers: {
      [FIX_OPT]: "CPU-bound, sized to the cores.",
      [CACHED_OPT]: "Short tasks of either kind, at a modest rate.",
      [BOUNDED_OPT]: "Either; sized for the workload, with Goetz’s formula for I/O.",
      [SCHED_OPT]: "Short periodic jobs of either kind.",
      [VT_OPT]: "Blocking I/O (Java 21+): a blocked virtual thread frees its carrier.",
      [FJ_OPT]: "CPU-bound work that splits into subtasks.",
    },
    examples: {
      [FIX_OPT]: "Thumbnailing uploads on 8 threads on an 8-core box.",
      [CACHED_OPT]: "A CLI tool firing a few dozen quick lookups.",
      [BOUNDED_OPT]: "A 50-thread pool calling a payments API that answers in 200 ms.",
      [SCHED_OPT]: "Refreshing exchange rates every 30 s.",
      [VT_OPT]: "A Java 21 service making three blocking REST calls per request.",
      [FJ_OPT]: "Summing or sorting a 50-million-element array.",
    },
  },
  {
    question: "Does traffic come in bursts?",
    answers: {
      [FIX_OPT]: "The unbounded queue absorbs any burst, invisibly, as latency and memory.",
      [CACHED_OPT]: "Each burst becomes new threads, without limit.",
      [BOUNDED_OPT]: "The queue absorbs small bursts; max threads take the rest; then the policy decides.",
      [SCHED_OPT]: "Not its job: it runs to a timetable.",
      [VT_OPT]: "Absorbs bursts in threads; limit the downstream resource with a Semaphore.",
      [FJ_OPT]: "Not its job: it splits one big job.",
    },
    examples: {
      [FIX_OPT]: "A nightly import queuing 2 million rows behind 4 threads; fine if nobody waits on it.",
      [CACHED_OPT]: "A webhook storm creating 5,000 threads and an OutOfMemoryError.",
      [BOUNDED_OPT]: "A flash sale: 200 queued, 32 threads, then CallerRuns slows the request threads.",
      [SCHED_OPT]: "Pushing a burst of report jobs onto the 1-thread scheduler delays the 30 s rate refresh behind them.",
      [VT_OPT]: "10,000 concurrent requests, with a Semaphore(50) around the database calls.",
      [FJ_OPT]: "A burst of requests that each call parallelStream() all queue on the one shared common pool.",
    },
  },
  {
    question: "Must no task ever be dropped?",
    answers: {
      [FIX_OPT]: "Nothing is rejected until memory runs out.",
      [CACHED_OPT]: "Nothing is rejected; threads run out instead.",
      [BOUNDED_OPT]: "Use CallerRunsPolicy, or AbortPolicy plus a retry or a durable queue.",
      [SCHED_OPT]: "One throw cancels the job: catch inside the task.",
      [VT_OPT]: "Nothing is rejected; protect what the tasks call.",
      [FJ_OPT]: "Results are joined, so a lost subtask is an exception, not a silent drop.",
    },
    examples: {
      [FIX_OPT]: "An audit-log writer that may lag but must keep every entry (and survives restarts only if persisted).",
      [CACHED_OPT]: "Twenty cache-warming calls at start-up: none is lost, and the 20 threads exit 60 s later.",
      [BOUNDED_OPT]: "Sending payment confirmations: CallerRuns, so overload slows the sender instead of losing mail.",
      [SCHED_OPT]: "A cleanup job that stopped running in March after one bad row.",
      [VT_OPT]: "Fan-out of order-status calls under a StructuredTaskScope.",
      [FJ_OPT]: "A parallel merge sort.",
    },
  },
  {
    question: "Is the work periodic or delayed?",
    answers: {
      [FIX_OPT]: "No.",
      [CACHED_OPT]: "No.",
      [BOUNDED_OPT]: "No.",
      [SCHED_OPT]: "Yes: fixed rate for a timetable, fixed delay for a gap between runs.",
      [VT_OPT]: "No (sleep in a virtual thread works, but there’s no schedule).",
      [FJ_OPT]: "No.",
    },
    examples: {
      [FIX_OPT]: "A loop with Thread.sleep(60_000) on a fixed-pool thread: it holds the thread and drifts. Use a scheduler.",
      [CACHED_OPT]: "A task that sleeps 10 minutes before retrying holds a cached thread the whole time.",
      [BOUNDED_OPT]: "A scheduler fires every minute and hands the heavy export to a bounded pool.",
      [SCHED_OPT]: "A heartbeat every 5 s (fixed rate); polling an inbox 10 s after each poll ends (fixed delay).",
      [VT_OPT]: "A retry that sleeps 5 s in a virtual thread costs almost nothing, but nothing re-runs it on a timetable.",
      [FJ_OPT]: "A nightly aggregation: a scheduler triggers it, then a ForkJoinPool splits the work.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Executors.newFixedThreadPool in a production service",
    consequence:
      "Its queue is unbounded: under sustained overload nothing is rejected, the backlog grows until the heap is full, and every request waits behind it. Build a ThreadPoolExecutor with a bounded queue and a chosen policy.",
  },
  {
    mistake: "Setting maximumPoolSize with an unbounded queue",
    consequence: "Threads above core start only when the queue refuses a task, which an unbounded queue never does. The pool stays at core for ever.",
  },
  {
    mistake: "One pool for everything",
    consequence:
      "Slow I/O tasks occupy every thread and quick CPU tasks wait behind them. Give each workload (or each slow dependency) its own pool, a bulkhead, so one can’t starve the others.",
  },
  {
    mistake: "Tasks that wait for other tasks in the same pool",
    consequence:
      "If every thread is blocked on a Future whose task is still in the queue, nothing can run: thread-starvation deadlock. Use a separate pool for the inner tasks, or don’t block.",
  },
  {
    mistake: "Unnamed threads",
    consequence: "A thread dump full of pool-7-thread-3 tells you nothing at 3 a.m. Name them with a ThreadFactory (or setThreadNamePrefix in Spring).",
  },
  {
    mistake: "Never shutting the pool down",
    consequence: "Pool threads are non-daemon, so the JVM won’t exit; in tests and redeployed apps, threads leak. Call shutdown()/close(), or let a container own the pool.",
  },
  {
    mistake: "submit() and never calling get()",
    consequence: "The exception is stored in the Future and nobody sees it. Use execute() for fire-and-forget, or catch and log inside the task.",
  },
  {
    mistake: "A CPU-bound pool much bigger than the core count",
    consequence: "More runnable threads than cores only adds context switches and cache misses. Throughput doesn’t rise; latency does.",
  },
  {
    mistake: "ThreadLocal values left behind by a pooled task",
    consequence:
      "The thread outlives the task, so the next task on it sees the old user, tenant or transaction, and big values never get freed. Clear them in a finally block.",
  },
  {
    mistake: "An uncaught exception in a periodic task",
    consequence: "ScheduledExecutorService suppresses every later run, and with nobody calling get() on the returned future, nothing is logged.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A pool reuses a set of threads fed from a BlockingQueue: no per-task thread start, and a cap on how many run at once.",
  "execute() order: below core, start a thread; else queue; if the queue refuses and you’re below max, start a thread for this task; else reject.",
  "So with an unbounded queue the pool never passes core and maximumPoolSize does nothing; with a SynchronousQueue every busy moment means a new thread.",
  "Bound the queue and pick a rejection policy on purpose: AbortPolicy (the default) loses work loudly, CallerRunsPolicy slows the producer instead.",
  "Size CPU pools to about the core count; size I/O pools with N_cpu × U_cpu × (1 + W/C), check concurrency with Little’s law, and load-test.",
  "Name the threads, shut the pool down, and know that submit() hides exceptions in the Future until someone calls get().",
  "A periodic task that throws stops for good: catch inside it.",
  "A pooled thread blocked on I/O is still held, which is what CompletableFuture and virtual threads address next.",
];
