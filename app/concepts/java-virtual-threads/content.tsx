/** Text and data for the virtual threads and structured concurrency page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const VT_ANALOGY: AnalogyItem[] = [
  { analogy: "A coworking space has 4 desks", stands_for: "the carrier threads: platform threads, one per core by default" },
  { analogy: "Hundreds of freelancers use it, far more than there are desks", stands_for: "virtual threads, one per task" },
  {
    analogy: "A freelancer waiting for a client to call back packs their papers into a locker and gives up the desk",
    stands_for: "a virtual thread blocking on I/O unmounts; its stack frames are copied to the heap as stack chunks",
  },
  {
    analogy: "When the call comes in, they take whichever desk frees up next, not necessarily their old one",
    stands_for: "the I/O completes, the virtual thread is runnable again and resumes on any free carrier",
  },
  {
    analogy: "Freelancers are served from one line, first come first served, and nobody is ever asked to leave a desk while working",
    stands_for: "the scheduler's FIFO queue, with no time sharing: a mounted virtual thread runs until it blocks or ends",
  },
  {
    analogy: "Someone on a desk phone with a cord can’t walk away while on hold: the desk is stuck with them",
    stands_for: "pinning: inside a native frame (or synchronized on JDK 21–23), blocking keeps the carrier",
  },
  {
    analogy: "The client has 3 meeting rooms, and a key box with 3 keys at reception",
    stands_for: "a scarce downstream resource (the database) guarded by a Semaphore with 3 permits",
  },
  {
    analogy: "More freelancers don’t make anyone type faster",
    stands_for: "CPU-bound work gains nothing: the cores are the limit",
  },
];

export const CREATE_CODE = `// Java 21+ (JEP 444). Three ways to start a virtual thread:
val t = Thread.ofVirtual().name("fetch-", 0).start { fetch() }   // a builder: fetch-0, fetch-1…
Thread.startVirtualThread { fetch() }                             // create and start in one call

Executors.newVirtualThreadPerTaskExecutor().use { executor ->     // one NEW virtual thread per task
    ids.forEach { id -> executor.submit { handle(id) } }
}                                                                 // close() waits for every task

check(t.isVirtual && t.isDaemon)                                  // always daemon, can't be changed`;

export const PROPERTY_TERMS: Term[] = [
  {
    term: "jdk.virtualThreadScheduler.parallelism",
    detail: "How many carriers the scheduler uses. Default: the number of available processors (JEP 444).",
  },
  {
    term: "jdk.virtualThreadScheduler.maxPoolSize",
    detail:
      "The most platform threads the scheduler may have when it temporarily adds carriers to make up for operations that capture one (many file-system calls, Object.wait() before JDK 24). In the OpenJDK source for JDK 21 and today, it defaults to the larger of the parallelism and 256.",
  },
  {
    term: "Daemon, priority, thread group",
    detail:
      "Virtual threads are always daemon threads (setDaemon(false) can’t change that), always have NORM_PRIORITY (setPriority has no effect), and aren’t active members of a thread group: getThreadGroup() returns a placeholder group named “VirtualThreads”.",
  },
];

export const PINNING_ROWS: DataTableRow[] = [
  { key: "sync", cells: ["Blocking inside a synchronized method or block", "Pins", "Unmounts (JEP 491); the virtual thread keeps the monitor, not the carrier"] },
  { key: "wait", cells: ["Object.wait() inside synchronized", "Pins (the scheduler adds a spare carrier meanwhile)", "Unmounts (JEP 491)"] },
  {
    key: "native",
    cells: ["A native method or foreign function (FFM API) on the stack, e.g. native code calling back into Java that blocks", "Pins", "Pins: needed for native code to work"],
  },
  { key: "clinit", cells: ["Blocking inside a class initializer (static init)", "Pins", "Pins (a native frame is on the stack)"] },
  { key: "clinit-wait", cells: ["Waiting for another thread to finish initializing a class", "Pins", "Pins"] },
  { key: "load", cells: ["Blocking while loading a class to resolve a symbolic reference", "Pins", "Pins"] },
];

export const PINNING_CODE = `class PriceCache(private val http: HttpClient) {
    private val lock = Any()

    fun refresh(request: HttpRequest) = synchronized(lock) {
        // JDK 21–23: blocking here pins the virtual thread to its carrier
        // JDK 24+ (JEP 491): the virtual thread unmounts and keeps holding the monitor
        load(http.send(request, BodyHandlers.ofString()).body())
    }
}

// The JDK 21–23 fix for a hot path: a ReentrantLock parks instead of pinning
private val lock = ReentrantLock()
fun refresh(request: HttpRequest) = lock.withLock { load(http.send(request, BodyHandlers.ofString()).body()) }`;

export const DIAGNOSE_CODE = `# JFR: jdk.VirtualThreadPinned is on by default, with a 20 ms threshold
java -XX:StartFlightRecording=filename=rec.jfr -jar app.jar
jfr print --events jdk.VirtualThreadPinned rec.jfr

# JDK 21–23 only: print a stack trace whenever a virtual thread blocks while pinned.
# JDK 24 removed this property (JEP 491); setting it has no effect.
java -Djdk.tracePinnedThreads=full -jar app.jar`;

export const SEMAPHORE_CODE = `private val dbPermits = Semaphore(20, true)   // at most 20 queries at once; fair: longest waiter first

fun query(sql: String): Rows {
    dbPermits.acquire()                       // a virtual thread parks here and unmounts
    try {
        return db.run(sql)
    } finally {
        dbPermits.release()                   // always, or the permits leak away one failure at a time
    }
}`;

export const THREADLOCAL_ROWS: DataTableRow[] = [
  { key: "mut", cells: ["Mutability", "Anyone with the ThreadLocal can set() it at any time", "Bound once per scope; a nested where(…) can rebind it for its callees only"] },
  { key: "life", cells: ["Lifetime", "Until remove() or the thread ends: forget remove() and it leaks", "Ends when run()/call() returns"] },
  {
    key: "inherit",
    cells: ["Child threads", "InheritableThreadLocal copies the values into every child thread", "Inherited by StructuredTaskScope subtasks without copying"],
  },
  { key: "since", cells: ["Since", "Java 1.2", "Final in JDK 25 (JEP 506); incubator in 20, preview 21–24"] },
];

export const SCOPED_CODE = `// JDK 25+ (JEP 506, final)
val REQUEST_USER: ScopedValue<User> = ScopedValue.newInstance()

fun serve(request: Request) {
    ScopedValue.where(REQUEST_USER, authenticate(request)).run {
        handle(request)          // anything called from here, and its scope's subtasks, can read REQUEST_USER.get()
    }                            // the binding ends here: nothing to remove()
}`;

export const STRUCTURED_CODE = `// JDK 28 (JEP 543, final), and the same shape in the JDK 27 preview (--enable-preview)
fun handle(id: Long): Response =
    StructuredTaskScope.open<Any>().use { scope ->          // default policy: all succeed, or fail fast
        val user = scope.fork(Callable { findUser(id) })    // each fork starts a new virtual thread
        val order = scope.fork(Callable { fetchOrder(id) })
        scope.join()      // throws ExecutionException if one fails; the other is interrupted
        Response(user.get(), order.get())
    }                     // close(): returns only when no subtask is still running`;

export const STRUCTURED_OLD_CODE = `// JDK 21–24 preview (--enable-preview): a scope subclass per policy, a public constructor
StructuredTaskScope.ShutdownOnFailure().use { scope ->
    val user = scope.fork(Callable { findUser(id) })
    val order = scope.fork(Callable { fetchOrder(id) })
    scope.join().throwIfFailed()     // throws ExecutionException with the first failure as the cause
    Response(user.get(), order.get())
}`;

export const JOINER_CODE = `// JDK 28: all results as a list, or an ExecutionException
val prices: List<Price> =
    StructuredTaskScope.open(Joiner.allSuccessfulOrThrow<Price>()).use { scope ->
        shops.forEach { shop -> scope.fork(Callable { shop.quote(item) }) }
        scope.join()
    }

// The first success wins; the slower subtasks are cancelled
val fastest: Price =
    StructuredTaskScope.open(Joiner.anySuccessfulOrThrow<Price>()).use { scope ->
        mirrors.forEach { mirror -> scope.fork(Callable { mirror.quote(item) }) }
        scope.join()
    }`;

export const CF_CODE = `val user = CompletableFuture.supplyAsync({ findUser(id) }, executor)
val order = CompletableFuture.supplyAsync({ fetchOrder(id) }, executor)
CompletableFuture.allOf(user, order).join()   // waits for BOTH, even after one has failed
// user.cancel(true) wouldn't stop findUser: CompletableFuture doesn't interrupt the running task`;

export const SC_VERSION_ROWS: DataTableRow[] = [
  { key: "19", cells: ["19–20", "Incubator (JEP 428, 437)", "fork() returned a Future"] },
  {
    key: "21",
    cells: ["21–24", "Preview (JEP 453, 462, 480, 499)", "new StructuredTaskScope.ShutdownOnFailure() / ShutdownOnSuccess(); fork() returns a Subtask; join().throwIfFailed()"],
  },
  {
    key: "25",
    cells: ["25", "Preview (JEP 505)", "Static open() factories and a Joiner replace the constructors and subclasses; a failed join() throws the unchecked FailedException"],
  },
  {
    key: "26",
    cells: ["26", "Preview (JEP 525)", "allSuccessfulOrThrow() returns a list of results (was a stream of subtasks); anySuccessfulResultOrThrow() renamed anySuccessfulOrThrow()"],
  },
  { key: "27", cells: ["27", "Preview (JEP 533)", "A third type parameter for join()’s exception; the default open() scope throws ExecutionException"] },
  { key: "28", cells: ["28", "Final (JEP 543), GA scheduled for 9 March 2027", "The JDK 27 API, unchanged"] },
];

export const DUMP_CODE = `# Every thread, platform and virtual; doesn't pause the application
jcmd <pid> Thread.dump_to_file -format=json /tmp/threads.json
jcmd <pid> Thread.dump_to_file -format=text /tmp/threads.txt`;

export const COROUTINE_CODE = `// kotlinx.coroutines: run blocking code inside a coroutine on virtual threads
val loom = Executors.newVirtualThreadPerTaskExecutor().asCoroutineDispatcher()

suspend fun report(id: Long) = withContext(loom) {
    jdbcTemplate.queryForList(REPORT_SQL, id)   // a blocking JDBC call parks a virtual thread, not a carrier
}`;

export const SPRING_CODE = `# application.properties: Spring Boot 3.2+ on Java 21+
spring.threads.virtual.enabled=true`;

export const PLATFORM_OPT = "Platform-thread pool";
export const VT_OPT = "Virtual threads";
export const CF_OPT = "CompletableFuture";
export const SC_OPT = "Structured concurrency";
export const REACTIVE_OPT = "Reactive";
export const DECIDE_OPTIONS = [PLATFORM_OPT, VT_OPT, CF_OPT, SC_OPT, REACTIVE_OPT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the work I/O-bound with high concurrency (thousands of calls waiting at once)?",
    answers: {
      [PLATFORM_OPT]: "Only with a huge pool, and its memory and switching costs",
      [VT_OPT]: "The best fit: plain blocking code, one thread per task",
      [CF_OPT]: "Works, in callback style; a blocking call inside still holds a pool thread",
      [SC_OPT]: "Yes, for the subtasks of each request, on virtual threads",
      [REACTIVE_OPT]: "Yes, with non-blocking drivers end to end",
    },
    examples: {
      [PLATFORM_OPT]: "A Tomcat app with server.tomcat.threads.max=800 to keep slow downstream calls from queueing requests",
      [VT_OPT]: "A Spring Boot 3.2+ service on Java 21 with spring.threads.virtual.enabled=true, thousands of requests waiting on a payment API",
      [CF_OPT]: "A Java 11 gateway chaining HttpClient.sendAsync calls with thenCompose",
      [SC_OPT]: "A product page that fetches stock, price and reviews at once for each request",
      [REACTIVE_OPT]: "A Spring WebFlux API on R2DBC and WebClient",
    },
  },
  {
    question: "Is the work CPU-bound?",
    answers: {
      [PLATFORM_OPT]: "Yes: a pool about the size of the core count",
      [VT_OPT]: "No gain: same cores, same time",
      [CF_OPT]: "Only to compose stages; the pool behind it sets the parallelism",
      [SC_OPT]: "No gain over a pool; meant for I/O fan-out",
      [REACTIVE_OPT]: "No gain; it adds overhead",
    },
    examples: {
      [PLATFORM_OPT]: "An image-resizing worker with Executors.newFixedThreadPool(availableProcessors())",
      [VT_OPT]: "Moving a PDF renderer to virtual threads: the same throughput as before",
      [CF_OPT]: "supplyAsync on a fixed CPU pool, then thenApply to merge the results",
      [SC_OPT]: "Forking 8 subtasks to hash files on a 4-core box: still 4 cores' worth of work",
      [REACTIVE_OPT]: "A Reactor pipeline doing heavy JSON transforms gets no faster than a plain loop",
    },
  },
  {
    question: "Is there legacy code that blocks under native calls (JNI, FFM callbacks)?",
    answers: {
      [PLATFORM_OPT]: "Safe: pinning doesn't apply",
      [VT_OPT]: "Measure first: those calls pin a carrier on every JDK",
      [CF_OPT]: "Safe on a platform pool sized for it",
      [SC_OPT]: "Same pinning caveat as virtual threads",
      [REACTIVE_OPT]: "Must move the blocking call to a separate bounded scheduler",
    },
    examples: {
      [PLATFORM_OPT]: "A bank's core system reached through a vendor's JNI driver, kept on a dedicated pool",
      [VT_OPT]: "A JDBC driver with a native client library: watch jdk.VirtualThreadPinned before switching",
      [CF_OPT]: "supplyAsync(nativeCall, nativePool) with nativePool sized to what the library tolerates",
      [SC_OPT]: "A scope whose subtasks call a native image library: each pinned subtask holds a carrier",
      [REACTIVE_OPT]: "Mono.fromCallable(nativeCall).subscribeOn(Schedulers.boundedElastic())",
    },
  },
  {
    question: "Do you need fan-out where one failure cancels the rest, with nothing left running?",
    answers: {
      [PLATFORM_OPT]: "By hand: cancel each Future, then wait",
      [VT_OPT]: "By hand, like any ExecutorService",
      [CF_OPT]: "No automatic sibling cancellation; cancel(true) doesn't interrupt",
      [SC_OPT]: "Exactly what it's for",
      [REACTIVE_OPT]: "Yes: Mono.zip cancels the other sources on an error",
    },
    examples: {
      [PLATFORM_OPT]: "invokeAll on a pool, then a loop over the futures to cancel the rest on the first error",
      [VT_OPT]: "A newVirtualThreadPerTaskExecutor in use { }, with try/catch and cancel() around every get()",
      [CF_OPT]: "allOf(user, order) keeps fetching the order for 450 ms after the user lookup failed",
      [SC_OPT]: "StructuredTaskScope.open() for a checkout: a failed fraud check interrupts the price and stock calls",
      [REACTIVE_OPT]: "Mono.zip(user, order) in WebFlux: an error cancels the other subscription",
    },
  },
  {
    question: "Which JDK can you run?",
    answers: {
      [PLATFORM_OPT]: "Any",
      [VT_OPT]: "21+; 24+ to stop worrying about synchronized",
      [CF_OPT]: "8+",
      [SC_OPT]: "Final from 28; earlier only with --enable-preview and a changing API",
      [REACTIVE_OPT]: "Any (a library: Reactor, RxJava)",
    },
    examples: {
      [PLATFORM_OPT]: "A Java 8 batch job on a fixed pool",
      [VT_OPT]: "A service upgraded from 17 to 21 that turns on virtual threads in one property",
      [CF_OPT]: "A Java 11 app that can't upgrade yet",
      [SC_OPT]: "A team on JDK 25 LTS waiting for 28, or running the preview in a non-critical service",
      [REACTIVE_OPT]: "A Java 8 WebFlux app on Spring Boot 2",
    },
  },
  {
    question: "Do you need streaming with back-pressure?",
    answers: {
      [PLATFORM_OPT]: "With a bounded queue and a rejection policy",
      [VT_OPT]: "Bounded queues and Semaphores; no stream operators",
      [CF_OPT]: "No: one value per future",
      [SC_OPT]: "No: one result per subtask (channels are a non-goal)",
      [REACTIVE_OPT]: "Its core strength",
    },
    examples: {
      [PLATFORM_OPT]: "A Kafka consumer handing records to a pool with an ArrayBlockingQueue and CallerRunsPolicy",
      [VT_OPT]: "One virtual thread per record, with a Semaphore(50) around the downstream write",
      [CF_OPT]: "Fine for one HTTP response, wrong for a feed of a million events",
      [SC_OPT]: "Fine for one page's three calls, wrong for a live price feed",
      [REACTIVE_OPT]: "A Flux of sensor readings with limitRate(100) towards a slow consumer",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Pooling virtual threads to cap concurrency",
    consequence: "A pool of 20 virtual threads is a 20-thread bottleneck again. JEP 444: never pool them; guard the scarce resource with a Semaphore.",
  },
  { mistake: "Moving CPU-bound work to virtual threads and expecting a speedup", consequence: "Same cores, same time. Virtual threads make waiting cheap, not computing faster." },
  {
    mistake: "Blocking under a native frame on a hot path",
    consequence: "Each call pins a carrier for the whole wait, on every JDK, and the scheduler doesn't add carriers to compensate. With 4 carriers, 4 such calls stall everything.",
  },
  {
    mistake: "Caching expensive objects in ThreadLocals",
    consequence: "Virtual threads aren't reused, so every task builds its own copy: a million threads, a million copies. Share immutable objects instead, and pass context with ScopedValue.",
  },
  { mistake: "Releasing a semaphore outside finally", consequence: "Every exception loses a permit for good, until all requests block in acquire()." },
  {
    mistake: "Using StructuredTaskScope on JDK 21–27 without --enable-preview",
    consequence: "The code doesn't compile or run. And the API changed between previews (constructors in 21–24, open() and Joiner from 25), so preview code needs edits on upgrade.",
  },
  {
    mistake: "Assuming virtual threads fix lock contention",
    consequence: "A virtual thread waiting for a lock still waits. Unmounting frees the carrier, not the lock; a hot lock is as much a bottleneck as before.",
  },
  {
    mistake: "Writing subtasks that ignore interrupts",
    consequence: "Scope cancellation is an interrupt. A subtask stuck in a non-interruptible call keeps running, and the scope's close() waits for it.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    A platform thread is an OS thread, so a blocked one is an expensive thread doing nothing. A <strong>virtual thread</strong> (final in JDK 21)
    unmounts from its carrier when it blocks, and its stack waits on the heap.
  </>,
  <>
    Carriers are a FIFO <code>ForkJoinPool</code> of one thread per core by default, with no time sharing. Plain blocking code scales to huge
    numbers of concurrent waits; <strong>CPU-bound work gains nothing</strong>.
  </>,
  <>
    <strong>Pinning</strong> keeps a carrier through a block: in native frames and class initialisation on every JDK, and in{" "}
    <code>synchronized</code> on JDK 21–23 only (JEP 491 fixed it in 24). Find it with the <code>jdk.VirtualThreadPinned</code> JFR event.
  </>,
  <>
    <strong>Never pool virtual threads.</strong> Create one per task and limit a scarce resource with a <code>Semaphore</code>, released in{" "}
    <code>finally</code>.
  </>,
  <>
    Prefer <strong>ScopedValue</strong> (final in JDK 25) to <code>ThreadLocal</code> for request context: immutable, bounded, inherited by subtasks
    without copying.
  </>,
  <>
    <strong>Structured concurrency</strong> confines subtasks to a block: a failure cancels the siblings, nothing leaks, and thread dumps show the
    tree. It is final in JDK 28 (JEP 543) and a preview with a changing API in 21–27.
  </>,
];
