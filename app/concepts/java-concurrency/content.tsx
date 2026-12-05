/** Text and data for the Java concurrency page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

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

export const MONITOR_ANALOGY: AnalogyItem[] = [
  { analogy: "One key hangs by the door", stands_for: "the object’s monitor: every object has exactly one" },
  { analogy: "To go in, you take the key", stands_for: "monitorenter, entering the synchronized block" },
  { analogy: "If someone else has it, you wait in the corridor", stands_for: "blocked: the JVM parks your thread, it does not spin" },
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

export const STATIC_SYNC_CODE = `class Counter {
    public static synchronized void resetAll() { /* locks Counter.class */ }
}`;

export const SYNC_PROS = [
  <>
    <strong>Simple:</strong> one keyword, no imports, no boilerplate.
  </>,
  <>
    <strong>Impossible to leak:</strong> the JVM always releases the lock, even on an exception.
  </>,
  <>Atomicity, visibility and ordering together; reentrant by default.</>,
  <>Deeply optimised by the JVM: adaptive spinning, lock coarsening, and lock elision when escape analysis proves an object is thread-local.</>,
];

export const SYNC_CONS = [
  <>Blocking only, uninterruptible, no fairness option; one condition queue per lock.</>,
  <>Coarse-grained, and it can’t be scoped flexibly: the lock must be released in the block that acquired it (no hand-over-hand locking).</>,
  <>
    Easy to misuse: <code>synchronized(this)</code> in a public class lets outside code lock you out; a <code>String</code> literal or boxed{" "}
    <code>Integer</code> is a hidden global lock; a mutable lock field can change identity.
  </>,
  <>Deadlock-prone, and contention doesn’t scale: every thread funnels through one queue.</>,
];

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

export const CONDITION_CODE = `private val notFull  = lock.newCondition()
private val notEmpty = lock.newCondition()
// put(): while (full) notFull.await() ...  notEmpty.signal()
// take(): while (empty) notEmpty.await() ... notFull.signal()`;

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
  { key: "chm", cells: [<code key="c">ConcurrentHashMap</code>, "Lock-free reads; CAS to insert; per-bin synchronized only on collision (Java 7 used 16 segment locks; Java 8+ locks a single bin)", <>The default concurrent map. Atomic compound ops: <code>putIfAbsent</code>, <code>computeIfAbsent</code>, <code>merge</code></>] },
  { key: "cow", cells: [<code key="c">CopyOnWriteArrayList</code>, "Every write copies the whole array; reads never lock or throw ConcurrentModificationException", "Listener/observer lists: many reads, near-zero writes"] },
  { key: "clq", cells: [<code key="c">ConcurrentLinkedQueue</code>, "Lock-free (CAS) unbounded queue", "High-throughput non-blocking handoff"] },
  { key: "bq", cells: [<><code>ArrayBlockingQueue</code> / <code>LinkedBlockingQueue</code></>, <><code>put</code>/<code>take</code> block when full/empty</>, <><strong>Producer–consumer</strong>: the wait/notify pattern, already written correctly</>] },
  { key: "sq", cells: [<code key="c">SynchronousQueue</code>, "Zero capacity: pairs one producer with one consumer", "Direct handoff in thread pools"] },
  { key: "skip", cells: [<code key="c">ConcurrentSkipListMap</code>, "Lock-free sorted map", "Concurrent ordered and range queries"] },
  { key: "delay", cells: [<><code>DelayQueue</code> / <code>PriorityBlockingQueue</code></>, "Time- or priority-ordered blocking", "Scheduling and retry queues"] },
];

export const POOL_CODE = `val pool = Executors.newFixedThreadPool(8)
val f: Future<Int> = pool.submit(Callable { compute() })
val result = f.get()                             // blocks until done
pool.shutdown()                                  // stop accepting; finish queued work`;

export const FUTURE_CODE = `CompletableFuture.supplyAsync({ fetchUser() }, pool)          // pass YOUR pool, not the default
    .thenApply { toDto(it) }                                   // transform
    .thenCompose { dto -> CompletableFuture.supplyAsync({ enrich(dto) }, pool) }  // chain another async call
    .exceptionally { fallback() }                              // recover
    .thenAccept { send(it) }

CompletableFuture.allOf(a, b, c).join()                        // fan-out / fan-in`;

export const HELPERS: DataTableRow[] = [
  { key: "latch", cells: [<code key="c">CountDownLatch</code>, <>Wait for N events: <strong>one-shot</strong></>, "“Start serving once all 3 caches are warm”"] },
  { key: "barrier", cells: [<code key="c">CyclicBarrier</code>, <>N threads wait for each other: <strong>reusable</strong></>, "Simulation rounds; wait for all workers each iteration"] },
  { key: "sem", cells: [<code key="c">Semaphore</code>, "N permits", "Cap concurrent calls to a fragile downstream API at 10"] },
  { key: "phaser", cells: [<code key="c">Phaser</code>, "Barrier with dynamic party count", "Phased pipelines where workers join and leave"] },
  { key: "exch", cells: [<code key="c">Exchanger</code>, "Two threads swap objects", "Buffer swapping between a producer and consumer"] },
];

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
    answers: { [REACH]: "No: make it immutable or thread-confined; nothing else is needed.", [INSTEAD]: "Yes: keep going down this table." },
    examples: { [REACH]: "A record OrderDto passed between threads; a stateless @Service.", [INSTEAD]: "A counter, cache or connection registry shared by request threads." },
  },
  {
    question: "Is it a single flag whose value must just be seen?",
    answers: { [REACH]: "volatile", [INSTEAD]: "A lock, the moment you also read-modify-write it." },
    examples: { [REACH]: "A shuttingDown flag polled by a worker loop.", [INSTEAD]: "if (!shuttingDown) { shuttingDown = true; cleanup() }" },
  },
  {
    question: "Is it a single value updated by many threads?",
    answers: { [REACH]: "AtomicInteger / AtomicReference (lock-free CAS).", [INSTEAD]: "LongAdder when write contention is extreme." },
    examples: { [REACH]: "A request-ID generator; a lock-free state machine.", [INSTEAD]: "A hit counter on a hot endpoint under thousands of writers." },
  },
  {
    question: "Do several fields have to change together?",
    answers: { [REACH]: "synchronized: simplest, can’t leak the lock.", [INSTEAD]: "ReentrantLock when you need a timeout, interruptibility or multiple conditions." },
    examples: { [REACH]: "Moving money between two balance fields in one object.", [INSTEAD]: "A bounded buffer with separate “not full” and “not empty” queues." },
  },
  {
    question: "Is it a collection?",
    answers: { [REACH]: "A java.util.concurrent collection.", [INSTEAD]: "Never Hashtable or synchronizedMap for new code." },
    examples: { [REACH]: "ConcurrentHashMap for a cache; CopyOnWriteArrayList for listeners.", [INSTEAD]: "Legacy code you are migrating away from." },
  },
  {
    question: "Is it a producer–consumer handoff?",
    answers: { [REACH]: "BlockingQueue: the pattern, pre-written.", [INSTEAD]: "Hand-rolled wait()/notifyAll() only if you must." },
    examples: { [REACH]: "A work queue feeding N worker threads.", [INSTEAD]: "Legacy code predating java.util.concurrent." },
  },
  {
    question: "Are reads overwhelmingly more common than writes?",
    answers: { [REACH]: "ReentrantReadWriteLock or StampedLock.", [INSTEAD]: "A plain lock when writes are frequent." },
    examples: { [REACH]: "An in-memory config or reference-data map read on every request.", [INSTEAD]: "A queue mutated as often as it is read." },
  },
  {
    question: "Do you need to run many tasks?",
    answers: { [REACH]: "ExecutorService with a bounded queue.", [INSTEAD]: "Never new Thread() per task." },
    examples: { [REACH]: "A fixed pool of 8 threads doing CPU-bound report generation.", [INSTEAD]: "Unbounded thread creation under a traffic spike." },
  },
  {
    question: "Is the work I/O-bound with high concurrency?",
    answers: { [REACH]: "Virtual threads, one per task, blocking code.", [INSTEAD]: "A small platform-thread pool for CPU-bound work." },
    examples: { [REACH]: "50,000 concurrent HTTP calls to downstream services.", [INSTEAD]: "Image resizing across as many threads as cores." },
  },
  {
    question: "Do you need to compose async steps?",
    answers: { [REACH]: "CompletableFuture with your own executor.", [INSTEAD]: "Sequential blocking code on a virtual thread: simpler and debuggable." },
    examples: { [REACH]: "Fetch user, enrich, notify, fanning in with allOf.", [INSTEAD]: "The same pipeline on Java 21+ where blocking is cheap." },
  },
  {
    question: "Do you need to cap concurrent access to a scarce resource?",
    answers: { [REACH]: "Semaphore.", [INSTEAD]: "A fixed pool, when the threads are the limit." },
    examples: { [REACH]: "Allow at most 10 in-flight calls to a fragile third-party API.", [INSTEAD]: "A pool of 10 platform threads for a legacy driver." },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Concurrency has three failure modes: atomicity, visibility, ordering.</strong> The Java Memory Model’s happens-before rules define what you are
    guaranteed to see.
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
    <strong>Concurrent collections replaced “wrap it in one big lock”:</strong> prefer <code>ConcurrentHashMap</code> with atomic <code>computeIfAbsent</code>/
    <code>merge</code> over <code>synchronizedMap</code> plus check-then-act.
  </>,
  <>
    <strong>Executors decouple tasks from threads:</strong> use a bounded queue and pass your own executor to <code>CompletableFuture</code>, so you never
    block the common pool.
  </>,
  <>
    <strong>Virtual threads (Java 21+) make blocking cheap,</strong> so simple sequential code scales to hundreds of thousands of tasks. Don’t pool them;
    <code>synchronized</code> pinning was fixed in JDK 24.
  </>,
  <>
    <strong>The tool that beats all of them is not sharing mutable state:</strong> immutability, confinement and message passing.
  </>,
];
