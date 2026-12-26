/** Text and data for the Java concurrency page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

/** The multithreading series in roadmap order; this page is the hub for shared state. */
export const SERIES: { slug: string; title: string; blurb: string }[] = [
  { slug: "java-multithreading", title: "Java Multithreading (overview)", blurb: "Every way of running work, from extends Thread to structured concurrency." },
  { slug: "java-threads", title: "Threads and their lifecycle", blurb: "What a thread costs, its six states, join, sleep and interrupt." },
  { slug: "java-concurrency", title: "Java Concurrency (this page)", blurb: "The hub for shared state: the three problems and one tool for each." },
  { slug: "java-synchronized", title: "synchronized and monitors", blurb: "The mutex every object carries, and what the JVM does underneath." },
  { slug: "java-locks", title: "Explicit locks", blurb: "ReentrantLock, ReadWriteLock and StampedLock: what each adds over synchronized." },
  { slug: "java-atomics", title: "Atomics and CAS", blurb: "Lock-free updates, the retry loop, ABA, and LongAdder under contention." },
  { slug: "java-memory-model", title: "The Java Memory Model", blurb: "Stale and reordered writes, and the happens-before rules that rule them out." },
  { slug: "java-concurrent-collections", title: "Concurrent collections", blurb: "ConcurrentHashMap, copy-on-write lists and lock-free queues." },
  { slug: "java-deadlock", title: "Deadlock, livelock and starvation", blurb: "When threads stop making progress, and how to find and break it." },
  { slug: "java-thread-coordination", title: "Coordinating threads", blurb: "wait/notify, Condition, Semaphore, latches, barriers, BlockingQueue." },
  { slug: "java-thread-pools", title: "Thread pools in depth", blurb: "ThreadPoolExecutor’s queueing and rejection rules, and pool sizing." },
  { slug: "java-completable-future", title: "Futures and CompletableFuture", blurb: "Results without blocking: chain, combine, time out, recover." },
  { slug: "java-fork-join", title: "ForkJoin and parallel streams", blurb: "Work stealing for CPU-bound divide-and-conquer." },
  { slug: "java-threadlocal", title: "ThreadLocal", blurb: "A value per thread, why it leaks in pools, and what ScopedValue changes." },
  { slug: "java-virtual-threads", title: "Virtual threads and structured concurrency", blurb: "Millions of cheap threads, pinning, ScopedValue and StructuredTaskScope." },
];

export const THREE_PROBLEMS: DataTableRow[] = [
  {
    key: "atomicity",
    cells: [
      "Atomicity",
      "An operation that looks like one step is really several, so threads interleave halfway through.",
      <>
        <code>count++</code> is read, add, write: two threads can both read 5 and both write 6.
      </>,
    ],
  },
  {
    key: "visibility",
    cells: [
      "Visibility",
      "A thread can read a stale value, because a write may sit in a register, store buffer or cache and not be published.",
      <>
        A <code>while (!stopped)</code> loop that never sees <code>stopped = true</code> and spins forever.
      </>,
    ],
  },
  {
    key: "ordering",
    cells: [
      "Ordering",
      "The compiler, JIT and CPU may reorder instructions, and other threads can observe the effects out of order.",
      "A thread sees a non-null object reference before the object’s fields are initialised.",
    ],
  },
];

export const MUTEX_ROWS: DataTableRow[] = [
  { key: "inside", cells: ["How many inside", "Exactly one thread", <>Up to N, one per <strong>permit</strong></>] },
  { key: "owner", cells: ["Owner", "Yes: the thread that acquired it", "None: a permit is just a count"] },
  {
    key: "release",
    cells: [
      "Who may release",
      <>
        Only the owner; <code>unlock()</code> from any other thread throws <code>IllegalMonitorStateException</code>
      </>,
      <>
        Any thread may call <code>release()</code>, even one that never acquired
      </>,
    ],
  },
  { key: "reentrant", cells: ["Re-acquire by the same thread", "Allowed (reentrant): a hold count goes up and must come back down", "Takes a second permit; with 1 permit the thread blocks on itself"] },
  {
    key: "use",
    cells: [
      "Typical use",
      "Keep two threads from updating one balance at the same time",
      "Allow at most 10 concurrent calls to a fragile downstream API",
    ],
  },
];

export const MUTEX_CODE = `val lock = ReentrantLock()
lock.withLock {
    lock.withLock { /* reentrant: holdCount is 2 here */ }
}
lock.unlock()       // called by a thread that doesn't hold it → IllegalMonitorStateException

val gate = Semaphore(1)   // a "binary semaphore": looks like a mutex, isn't one
gate.acquire()
gate.acquire()            // same thread again: no reentrancy, so it waits for itself forever
// ...and any other thread could call gate.release(): there is no owner to check`;

export const MONITOR_ANALOGY: AnalogyItem[] = [
  { analogy: "One key hangs by the door", stands_for: "the object’s monitor: every object has exactly one" },
  { analogy: "To go in, you take the key", stands_for: "monitorenter, entering the synchronized block" },
  { analogy: "If someone else has it, you wait in the corridor", stands_for: "blocked: after at most a brief spin, the JVM parks your thread instead of letting it burn CPU" },
  { analogy: "Whoever leaves hangs the key back, even if they storm out mid-shave", stands_for: "the JVM releases the lock even when the block throws" },
  { analogy: "Already inside and need the inner cubicle? The same key works", stands_for: "reentrancy: a thread can re-enter a monitor it holds" },
];

export const LIMITS_ANALOGY: AnalogyItem[] = [
  { analogy: "You can’t ask for the key “for 5 minutes only”", stands_for: "no tryLock(timeout): you wait indefinitely" },
  { analogy: "Once you’re in the corridor you can’t change your mind and leave", stands_for: "not interruptible: a blocked thread ignores interrupt()" },
  { analogy: "The corridor has no orderly line, so someone who just arrived can get in before you", stands_for: "no fairness policy" },
  { analogy: "One key for the whole room even if you only wanted the mirror", stands_for: "coarse granularity: readers block readers, where a ReadWriteLock would hand out mirror-only passes" },
  { analogy: "A single waiting crowd, so when the key is handed over everyone surges forward and most discover they still can’t proceed", stands_for: "one condition queue per monitor: notifyAll() wakes threads whose predicate is still false, which multiple Conditions fix" },
];

export const INTERRUPT_ANALOGY: AnalogyItem[] = [
  { analogy: "Waiting in the corridor for the key with your phone switched off; your boss calls to say “forget it”, and the message sits in voicemail until you get the key and finish", stands_for: "BLOCKED on monitor entry: interrupt() sets the flag but nobody checks it" },
  { analogy: "The same corridor with the phone on: the call reaches you and you walk away without ever going in", stands_for: "lockInterruptibly(): parked in WAITING, InterruptedException thrown at the wait point, lock never acquired" },
  { analogy: "Nobody can drag you out once you’re inside", stands_for: "an interrupt never aborts running code: it is a request, not a kill" },
];

export const SYNC_CODE = `class Counter {
    private var count = 0

    // 1. @Synchronized method → locks \`this\`
    @Synchronized fun increment() { count++ }

    // 2. synchronized block → locks whatever you name (preferred: a private lock object)
    private val lock = Any()
    fun incrementBlock() = synchronized(lock) { count++ }
}`;

export const VOLATILE_CODE = `@Volatile private var stopped = false       // writer's change is seen by readers immediately
while (!stopped) { /* work */ }`;

export const DCL_CODE = `class Holder {                                  // classic double-checked locking
    @Volatile private var config: Config? = null // @Volatile is MANDATORY here —
    fun get(): Config {                          // without it, another thread can see
        config?.let { return it }                // a non-null reference to a
        synchronized(this) {                     // half-constructed object
            return config ?: Config().also { config = it }
        }
    }
}`;

export const ATOMIC_CODE = `val count = AtomicInteger()
count.incrementAndGet()                         // atomic, no lock, no blocking
count.compareAndSet(5, 6)                       // succeeds only if it's still 5
count.updateAndGet { v -> v * 2 }               // retry loop, done for you

val state = AtomicReference(State.INITIAL)
val hits = LongAdder()                          // striped counters for HIGH contention
hits.increment()                                // faster than AtomicLong under many writers`;

export const LOCK_CODE = `private val lock = ReentrantLock()                            // ReentrantLock(true) = fair (FIFO)

if (lock.tryLock(200, TimeUnit.MILLISECONDS)) {              // timeout instead of waiting forever
    try { /* critical section */ } finally { lock.unlock() }  // finally is MANDATORY
} else {
    // couldn't get the lock — degrade, retry, or report instead of hanging
}

lock.lockInterruptibly()                                      // responds to Thread.interrupt()`;

export const INTERRUPT_CODE = `// synchronized — the wait to ENTER cannot be interrupted
synchronized(lock) { /* ... */ }   // if another thread holds it, this thread sits in
                                   // state BLOCKED. interrupt() sets the flag and
                                   // NOTHING happens until the lock is finally acquired.

// ReentrantLock — the wait can be abandoned
try {
    lock.lockInterruptibly()       // parks in state WAITING, watching the flag
    try { /* ... */ } finally { lock.unlock() }
} catch (e: InterruptedException) {
    // interrupt arrived while queueing → we never got the lock, and we can give up
    Thread.currentThread().interrupt()   // restore the flag for callers above us
}`;

export const SWALLOW_CODE = `try { queue.take() }
catch (e: InterruptedException) { /* ignored */ }      // BUG: cancellation silently lost

// Do one of these instead:
catch (e: InterruptedException) { Thread.currentThread().interrupt(); return }  // restore + bail out
// or don't catch it (Kotlin has no checked exceptions) and let the caller decide.`;

export const WORKER_CODE = `while (!Thread.currentThread().isInterrupted) {       // (2) polling, for CPU-bound stretches
    try {
        val t = queue.take()                          // (1) blocking point that throws
        process(t)
    } catch (e: InterruptedException) {
        Thread.currentThread().interrupt()             // restore the flag → loop condition ends
    }
}`;

export const INTERRUPT_TABLE: DataTableRow[] = [
  { key: "sleep", cells: [<><code>Thread.sleep</code>, <code>Thread.join</code>, <code>Object.wait</code></>, <>Entering a <code>synchronized</code> block (state <code>BLOCKED</code>)</>] },
  { key: "queue", cells: [<><code>BlockingQueue.put</code>/<code>take</code>, <code>Condition.await</code></>, <><code>ReentrantLock.lock()</code> (use <code>lockInterruptibly()</code>)</>] },
  { key: "lock", cells: [<><code>Lock.lockInterruptibly</code>, <code>Lock.tryLock(timeout)</code></>, <><code>Semaphore.acquireUninterruptibly()</code></>] },
  { key: "future", cells: [<><code>Future.get</code>, <code>CountDownLatch.await</code>, <code>Semaphore.acquire</code></>, <>Classic <code>InputStream</code>/<code>Socket</code> reads: you must <strong>close the socket</strong> to break them</>] },
  { key: "channel", cells: [<><code>InterruptibleChannel</code> operations, <code>Selector.select</code></>, "A long CPU-bound loop that never polls the flag"] },
];

export const SYNC_MAP_CODE = `val m = Collections.synchronizedMap(HashMap<String, Int>())
if (!m.containsKey(k)) m[k] = 1            // BROKEN: check-then-act, not atomic as a pair`;

export const COLLECTIONS: DataTableRow[] = [
  { key: "chm", cells: [<code key="c">ConcurrentHashMap</code>, "Lock-free reads; CAS into an empty bin; any update to a non-empty bin locks just that bin (Java 8+)", <>The default concurrent map, with atomic compound ops: <code>putIfAbsent</code>, <code>computeIfAbsent</code>, <code>merge</code></>] },
  { key: "cow", cells: [<code key="c">CopyOnWriteArrayList</code>, "Every write copies the whole array; reads never lock", "Listener lists: many reads, almost no writes"] },
  { key: "bq", cells: [<><code>ArrayBlockingQueue</code> / <code>LinkedBlockingQueue</code></>, <><code>put</code>/<code>take</code> block when full/empty</>, "Producer–consumer handoff, already written correctly"] },
  { key: "clq", cells: [<><code>ConcurrentLinkedQueue</code> / <code>ConcurrentSkipListMap</code></>, "Lock-free (CAS) queue; concurrent sorted map", "Non-blocking handoff; concurrent ordered and range queries"] },
];

export const POOL_CODE = `val pool = Executors.newFixedThreadPool(8)
val f: Future<Int> = pool.submit(Callable { compute() })
val result = f.get()                             // blocks until done
pool.shutdown()                                  // stop accepting; finish queued work`;

export const VIRTUAL_CODE = `// One virtual thread per task — creating a million of these is fine
Executors.newVirtualThreadPerTaskExecutor().use { executor ->
    for (r in requests) {
        executor.submit { handle(r) }         // blocking calls inside are OK now
    }
}`;

export const FAILURES: DataTableRow[] = [
  { key: "deadlock", cells: ["Deadlock", "Two threads each hold a lock the other needs.", "Acquire locks in a global order; tryLock with a timeout; shrink critical sections. Detect with jstack and thread dumps."] },
  { key: "livelock", cells: ["Livelock", "Threads keep reacting to each other and make no progress.", "Randomised backoff."] },
  { key: "starvation", cells: ["Starvation", "One thread never gets the lock.", "Fair locks; avoid holding locks during long work."] },
  { key: "check", cells: ["Check-then-act", <><code key="c">if (!map.containsKey(k)) map.put(k, v)</code></>, <>Atomic compound ops (<code>putIfAbsent</code>, <code>computeIfAbsent</code>).</>] },
  { key: "lost", cells: ["Lost update", <><code key="c">count++</code> from two threads yields one increment.</>, <><code>AtomicInteger</code>, or lock the read-modify-write together.</>] },
  { key: "half", cells: ["Publishing a half-built object", "Another thread sees a non-null reference with uninitialised fields.", <><code>volatile</code>/<code>final</code> fields; don’t leak <code>this</code> from a constructor.</>] },
  { key: "false", cells: ["False sharing", "Two unrelated fields on one cache line: invisible contention.", <>Padding, <code>@Contended</code>, or per-thread stripes (<code>LongAdder</code>).</>] },
  { key: "tl", cells: [<><code key="c">ThreadLocal</code> leak in a pool</>, "A pooled thread keeps the value forever.", <><code>remove()</code> in a <code>finally</code>, or <code>ScopedValue</code>.</>] },
  { key: "common", cells: ["Blocking the common pool", "Parallel streams and CompletableFuture starve the whole JVM.", "Always pass your own executor."] },
];

export const NO_SHARE: React.ReactNode[] = [
  <>
    <strong>Immutability:</strong> <code>final</code> fields, <code>record</code>s, <code>List.of()</code>/<code>Map.of()</code>, defensive copies. An
    immutable object needs no synchronisation at all, ever.
  </>,
  <>
    <strong>Confinement:</strong> keep state inside one thread (<code>ThreadLocal</code>, or just a local variable). Locals live on the thread’s own
    stack and are unreachable by other threads by construction.
  </>,
  <>
    <strong>Message passing:</strong> hand work between threads through a <code>BlockingQueue</code> instead of sharing a field.
  </>,
  <>
    <strong>Stateless components:</strong> a Spring <code>@Service</code> singleton with no mutable fields is automatically thread-safe, which is why the
    pattern is so common.
  </>,
];

export const REACH = "Reach for";
export const INSTEAD = "Or instead";
export const DECIDE_OPTIONS = [REACH, INSTEAD];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the state shared and mutable at all?",
    answers: { [REACH]: "No: make it immutable or thread-confined; nothing else is needed. (Deep page: ThreadLocal.)", [INSTEAD]: "Yes: keep going down this table." },
    examples: { [REACH]: "A record OrderDto passed between threads; a stateless @Service.", [INSTEAD]: "A counter, cache or connection registry shared by request threads." },
  },
  {
    question: "Is it a single flag whose value must just be seen?",
    answers: { [REACH]: "volatile. (Deep page: the Java Memory Model.)", [INSTEAD]: "A lock, the moment you also read-modify-write it. (Deep page: synchronized.)" },
    examples: { [REACH]: "A shuttingDown flag polled by a worker loop.", [INSTEAD]: "if (!shuttingDown) { shuttingDown = true; cleanup() }" },
  },
  {
    question: "Is it a single value updated by many threads?",
    answers: { [REACH]: "AtomicInteger / AtomicReference: lock-free CAS. (Deep page: Atomics and CAS.)", [INSTEAD]: "LongAdder when write contention is extreme. (Same page.)" },
    examples: { [REACH]: "A request-ID generator; a lock-free state machine.", [INSTEAD]: "A hit counter on a hot endpoint under thousands of writers." },
  },
  {
    question: "Do several fields have to change together?",
    answers: { [REACH]: "synchronized: simplest, can’t leak the lock. (Deep page: synchronized and monitors.)", [INSTEAD]: "ReentrantLock when you need a timeout, interruptibility or multiple conditions. (Deep page: Explicit locks.)" },
    examples: { [REACH]: "Moving money between two balance fields in one object.", [INSTEAD]: "A payment call that must give up after 200 ms instead of queueing behind a stuck holder." },
  },
  {
    question: "Are reads overwhelmingly more common than writes?",
    answers: { [REACH]: "ReentrantReadWriteLock or StampedLock. (Deep page: Explicit locks.)", [INSTEAD]: "A plain lock when writes are frequent." },
    examples: { [REACH]: "An in-memory config or reference-data map read on every request.", [INSTEAD]: "A queue mutated as often as it is read." },
  },
  {
    question: "Is it a collection?",
    answers: { [REACH]: "A java.util.concurrent collection. (Deep page: Concurrent collections.)", [INSTEAD]: "Never Hashtable or synchronizedMap for new code." },
    examples: { [REACH]: "ConcurrentHashMap for a cache; CopyOnWriteArrayList for listeners.", [INSTEAD]: "Legacy code you are migrating away from." },
  },
  {
    question: "Does a thread need to hold two locks at once?",
    answers: { [REACH]: "One global lock order everywhere. (Deep page: Deadlock.)", [INSTEAD]: "tryLock with a timeout, releasing both and retrying. (Deep page: Explicit locks.)" },
    examples: { [REACH]: "transfer(a, b) always locks the account with the lower id first.", [INSTEAD]: "A job that needs two resource locks and may back off and retry later." },
  },
  {
    question: "Must one thread wait for another’s signal or hand it work?",
    answers: { [REACH]: "BlockingQueue, CountDownLatch and friends: the pattern, pre-written. (Deep page: Coordinating threads.)", [INSTEAD]: "Hand-rolled wait()/notifyAll() only if you must." },
    examples: { [REACH]: "A work queue feeding N worker threads.", [INSTEAD]: "Legacy code predating java.util.concurrent." },
  },
  {
    question: "Do you need to cap concurrent access to a scarce resource?",
    answers: { [REACH]: "Semaphore: N permits, no owner. (Deep page: Coordinating threads.)", [INSTEAD]: "A fixed pool, when the threads themselves are the limit. (Deep page: Thread pools.)" },
    examples: { [REACH]: "Allow at most 10 in-flight calls to a fragile third-party API.", [INSTEAD]: "A pool of 10 platform threads for a legacy driver." },
  },
  {
    question: "Do you need to run many tasks?",
    answers: { [REACH]: "ExecutorService with a bounded queue. (Deep page: Thread pools.)", [INSTEAD]: "Never new Thread() per task." },
    examples: { [REACH]: "A fixed pool of 8 threads doing CPU-bound report generation.", [INSTEAD]: "Unbounded thread creation under a traffic spike." },
  },
  {
    question: "Is the work I/O-bound with high concurrency?",
    answers: { [REACH]: "Virtual threads, one per task, blocking code. (Deep page: Virtual threads.)", [INSTEAD]: "A small platform-thread pool, or ForkJoin, for CPU-bound work. (Deep page: ForkJoin.)" },
    examples: { [REACH]: "50,000 concurrent HTTP calls to downstream services.", [INSTEAD]: "Image resizing across as many threads as cores." },
  },
  {
    question: "Do you need to compose async steps?",
    answers: { [REACH]: "CompletableFuture with your own executor. (Deep page: Futures and CompletableFuture.)", [INSTEAD]: "Sequential blocking code on a virtual thread: simpler and debuggable." },
    examples: { [REACH]: "Fetch user, enrich, notify, fanning in with allOf.", [INSTEAD]: "The same pipeline on Java 21+ where blocking is cheap." },
  },
];

/** Deep pages the decision table points to, in the order the table first names them. */
export const DECIDE_PAGES: { slug: string; title: string }[] = [
  { slug: "java-threadlocal", title: "ThreadLocal" },
  { slug: "java-memory-model", title: "The Java Memory Model" },
  { slug: "java-atomics", title: "Atomics and CAS" },
  { slug: "java-synchronized", title: "synchronized and monitors" },
  { slug: "java-locks", title: "Explicit locks" },
  { slug: "java-concurrent-collections", title: "Concurrent collections" },
  { slug: "java-deadlock", title: "Deadlock" },
  { slug: "java-thread-coordination", title: "Coordinating threads" },
  { slug: "java-thread-pools", title: "Thread pools" },
  { slug: "java-virtual-threads", title: "Virtual threads" },
  { slug: "java-fork-join", title: "ForkJoin" },
  { slug: "java-completable-future", title: "Futures and CompletableFuture" },
];

export const TAKEAWAYS = [
  <>
    <strong>Concurrency has three failure modes: atomicity, visibility, ordering.</strong> The Java Memory Model’s happens-before rules define what you are
    guaranteed to see.
  </>,
  <>
    <strong>A mutex lets one owner in at a time, and only the owner may release it;</strong> a semaphore counts N permits and has no owner, so a
    one-permit semaphore is not a reentrant mutex.
  </>,
  <>
    <strong><code>synchronized</code> gives all three guarantees at once, is reentrant and can never leak a lock,</strong> which is why it is still the
    default. Its weaknesses are rigidity: no timeout, no interruption, no fairness, one condition queue, coarse granularity.
  </>,
  <>
    <strong><code>volatile</code> fixes visibility only,</strong> never atomicity.
  </>,
  <>
    <strong>Atomics replace blocking with CAS retries for a single variable;</strong> <code>LongAdder</code> handles extreme contention.
  </>,
  <>
    <strong><code>ReentrantLock</code> is <code>synchronized</code> plus timeouts, interruptibility, fairness and multiple conditions,</strong> at the price of
    a mandatory <code>finally {"{ unlock() }"}</code>.
  </>,
  <>
    <strong>Interruption is a request, not a kill.</strong> Restore the flag when you catch <code>InterruptedException</code>; <code>Thread.stop()</code> is
    gone entirely as of JDK 26.
  </>,
  <>
    <strong>Concurrent collections replaced “wrap it in one big lock”:</strong> prefer <code>ConcurrentHashMap</code> with atomic <code>computeIfAbsent</code>/
    <code>merge</code> over <code>synchronizedMap</code> plus check-then-act.
  </>,
  <>
    <strong>Virtual threads (Java 21+) make blocking cheap,</strong> so simple sequential code scales to hundreds of thousands of tasks. Don’t pool them;
    <code>synchronized</code> stopped pinning them in JDK 24.
  </>,
  <>
    <strong>The tool that beats all of them is not sharing mutable state:</strong> immutability, confinement and message passing.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Locking on a string literal, a boxed number or a field you reassign",
    consequence:
      "Literals are interned and small Integers are cached, so unrelated code across the JVM can end up sharing your lock; a reassigned lock field means two threads lock two different objects. Lock on a private final Any(). Since JDK 16 (JEP 390), javac warns about synchronizing on value-based classes such as Integer.",
  },
  {
    mistake: "Using Executors.newFixedThreadPool for work that can arrive faster than it runs",
    consequence:
      "Its queue is unbounded, so under overload tasks pile up in memory until the heap runs out, with latency growing all the way; newCachedThreadPool does the same with threads. Build a ThreadPoolExecutor with a bounded queue and a rejection policy you chose.",
  },
  {
    mistake: "submit()-ing a task and never looking at its Future",
    consequence:
      "submit() stores a thrown exception inside the Future, so if nobody calls get() the failure disappears without a log line. Call get() (or join a CompletableFuture), or use execute() so the uncaught-exception handler sees it.",
  },
  {
    mistake: "Waiting on a task from inside the same bounded pool",
    consequence:
      "If every pool thread runs a task that blocks on a subtask queued behind it, nothing can run the subtasks: a thread-starvation deadlock, with no lock involved. Run dependent stages on a separate executor, or compose them without blocking (thenCompose).",
  },
  {
    mistake: "Iterating a synchronizedList without holding its lock",
    consequence:
      "Each call is synchronized, the loop isn’t: a concurrent add throws ConcurrentModificationException or skips elements. The Javadoc requires synchronized(list) { … } around iteration, or use CopyOnWriteArrayList.",
  },
  {
    mistake: "Creating an executor per request and never shutting it down",
    consequence:
      "Each one keeps its threads alive, so threads leak until the process runs out, and non-daemon threads stop the JVM exiting. Share one long-lived executor, and shut it down when the application stops.",
  },
  {
    mistake: "Swapping a fixed pool for virtual threads and losing its limit",
    consequence:
      "A pool of 20 also capped calls to the database at 20; a virtual thread per task sends them all at once and exhausts the connection pool or the service downstream. JEP 444 says not to pool virtual threads to limit concurrency, and to use a Semaphore instead.",
  },
];
