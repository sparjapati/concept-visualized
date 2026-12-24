/** Text and data for the Java multithreading page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

/** The deep pages, in roadmap order. */
export const DEEP_PAGES: { slug: string; title: string; blurb: string }[] = [
  { slug: "java-threads", title: "Threads and their lifecycle", blurb: "What a thread costs, its six states, join, interrupt, thread dumps." },
  { slug: "java-concurrency", title: "Java Concurrency (shared-state hub)", blurb: "The three problems of shared state, the mutex idea, and a map of the tools." },
  { slug: "java-synchronized", title: "synchronized and monitors", blurb: "The mutex every object carries, and what HotSpot does underneath." },
  { slug: "java-locks", title: "Explicit locks", blurb: "ReentrantLock, ReadWriteLock, StampedLock, and AQS underneath." },
  { slug: "java-atomics", title: "Atomics and CAS", blurb: "Compare-and-set loops, ABA, LongAdder and VarHandle." },
  { slug: "java-memory-model", title: "Java Memory Model", blurb: "Visibility, ordering and happens-before." },
  { slug: "java-concurrent-collections", title: "Concurrent collections", blurb: "ConcurrentHashMap, copy-on-write lists, concurrent queues and skip lists." },
  { slug: "java-deadlock", title: "Deadlock, livelock and starvation", blurb: "The four conditions, lock ordering, and finding deadlocks in thread dumps." },
  { slug: "java-thread-coordination", title: "Coordinating threads", blurb: "Waiting for each other: wait/notify, Condition, Semaphore, latches, barriers, BlockingQueue." },
  { slug: "java-thread-pools", title: "Thread pools in depth", blurb: "ThreadPoolExecutor\u2019s queueing rules, rejection policies and sizing." },
  { slug: "java-completable-future", title: "Futures and CompletableFuture", blurb: "Results, composition, exceptions, timeouts and the common-pool trap." },
  { slug: "java-fork-join", title: "ForkJoin and parallel streams", blurb: "Work stealing for CPU-bound divide-and-conquer." },
  { slug: "java-threadlocal", title: "ThreadLocal", blurb: "A value per thread, the pool leak, and ScopedValue." },
  { slug: "java-virtual-threads", title: "Virtual threads and structured concurrency", blurb: "Mounting, pinning, ScopedValue and StructuredTaskScope." },
];

export const CHAIN: FlowStep[] = [
  { label: "extends Thread", detail: "Java 1.0" },
  { label: "Runnable", detail: "1.0; lambdas in 8" },
  { label: "Thread pools", detail: "Java 5" },
  { label: "Callable + Future", detail: "Java 5" },
  { label: "CompletableFuture", detail: "Java 8" },
  { label: "Virtual threads", detail: "Java 21", tone: "primary" },
  { label: "Structured concurrency", detail: "preview 21–27, final 28", tone: "primary" },
];

export const BRANCH: FlowStep[] = [
  { label: "Thread pools", detail: "Java 5" },
  { label: "ForkJoinPool", detail: "Java 7, CPU work", tone: "side" },
  { label: "Parallel streams", detail: "Java 8, common pool", tone: "side" },
];

export const KITCHEN_ANALOGY: AnalogyItem[] = [
  { analogy: "You hire a “pasta cook” who can only ever make pasta, and must hire a new one per plate", stands_for: "extends Thread: the task is welded to the thread" },
  { analogy: "Recipes go on cards any cook can follow, but every order still gets a newly hired cook", stands_for: "Runnable: task and thread separated, still one new OS thread per task" },
  { analogy: "A fixed kitchen staff takes tickets from an order rail", stands_for: "a thread pool and its work queue" },
  { analogy: "A rail with no end lets tickets pile up all night; a full rail means turning customers away or making the waiter cook", stands_for: "an unbounded queue; a rejection policy (AbortPolicy, CallerRunsPolicy)" },
  { analogy: "The customer stands at the pass holding a claim ticket, unable to do anything else, until the dish comes out", stands_for: "Future.get(): the caller blocks" },
  { analogy: "The customer tells the waiter “when the soup’s done bring the bread, then the bill” and sits down", stands_for: "CompletableFuture: chained callbacks, nobody blocks" },
  { analogy: "Cooks standing by the oven watching the timer, while orders wait", stands_for: "platform threads blocked on I/O, holding a thread and doing nothing" },
  { analogy: "Cooks put the dish in, set a timer and go cook something else; when it rings, any free cook carries on with it; the burners are the limit", stands_for: "virtual threads unmount when they block and resume on any carrier; the cores are the limit" },
  { analogy: "A cook whose wrist is chained to the oven door can’t leave while it bakes", stands_for: "pinning: a native frame (or synchronized before JDK 24) keeps the carrier" },
  { analogy: "The head chef sends one table’s dishes out together, and if one burns, stops the rest for that table", stands_for: "structured concurrency: subtasks finish or are cancelled as one unit" },
  { analogy: "To chop a thousand onions, cooks split the pile in halves, and an idle cook grabs a half from a busy cook’s pile", stands_for: "ForkJoinPool: divide and conquer with work stealing, for CPU work" },
];

export const EXTENDS_THREAD_CODE = `// Java: the task IS the thread
class Downloader extends Thread {
    @Override public void run() { download(url); }
}
new Downloader().run();    // BUG: runs on the CALLING thread
new Downloader().start();  // correct: a new thread calls run()`;

export const RUNNABLE_KOTLIN_CODE = `val t = Thread { download(url) }   // the task is just a lambda (a Runnable)
t.start()
t.join()                           // waiting is by hand; run() returns nothing`;

export const POOL_CODE = `val pool = ThreadPoolExecutor(
    8, 8, 0L, TimeUnit.MILLISECONDS,        // 8 threads, reused
    ArrayBlockingQueue(1_000),              // a BOUNDED queue (newFixedThreadPool's is unbounded)
    ThreadPoolExecutor.CallerRunsPolicy(),  // when full, the submitter runs the task
)
pool.execute { download(url) }              // a Runnable: still no result
pool.shutdown()                             // or the pool's threads keep the JVM alive`;

export const FUTURE_CODE = `val future: Future<User> = pool.submit(Callable { fetchUser(id) })  // a typed result
val user = future.get(2, TimeUnit.SECONDS)   // BLOCKS the caller; a task failure arrives
                                             // as ExecutionException (cause = the real one)`;

export const CF_CODE = `val io = Executors.newFixedThreadPool(32)          // your own pool for blocking calls

CompletableFuture.supplyAsync({ fetchUser(id) }, io)
    .thenCompose { user -> CompletableFuture.supplyAsync({ fetchOrders(user) }, io) }  // needs user
    .thenCombine(CompletableFuture.supplyAsync({ fetchPrice(id) }, io)) { orders, price ->
        Page(orders, price)                         // runs when both sides are done
    }
    .exceptionally { e -> Page.fallback(e) }        // recovers a failure from any stage
    .thenAccept { render(it) }                      // a callback: nobody blocks`;

export const PARALLEL_CODE = `val total = Arrays.stream(numbers).parallel().sum()   // split across ForkJoinPool.commonPool()`;

export const VIRTUAL_CODE = `Executors.newVirtualThreadPerTaskExecutor().use { executor ->   // Java 21+; close() waits for all
    val pages = ids.map { id -> executor.submit(Callable { render(fetchUser(id)) }) }  // plain blocking code
    pages.forEach { save(it.get()) }                              // a blocking get() is cheap now
}`;

export const STRUCTURED_CODE = `// Preview in JDK 21–27 (--enable-preview); final in JDK 28 (JEP 543). JDK 25+ shape.
fun page(id: Long): Page =
    StructuredTaskScope.open<Any>().use { scope ->
        val user = scope.fork(Callable { fetchUser(id) })     // each fork: a new virtual thread
        val price = scope.fork(Callable { fetchPrice(id) })
        scope.join()       // waits for both; if one fails, the other is cancelled and join() throws
        Page(user.get(), price.get())
    }                      // close(): no subtask can outlive this block`;

export const CHAIN_ROWS: DataTableRow[] = [
  { key: "thread", cells: ["extends Thread", "1.0", "Nothing before it", "Task welded to the thread; single inheritance used up"] },
  { key: "runnable", cells: ["Runnable / lambda", "1.0 / 8", "Task separate from the thread", "One OS thread per task, no result, no checked exceptions, join by hand"] },
  { key: "pool", cells: ["ExecutorService", "5", "Thread reuse and a bound", "Blocked threads still held; Runnable has no result; must shut down"] },
  { key: "future", cells: ["Callable + Future", "5", "Results and exceptions", "get() blocks; no chaining, no callback"] },
  { key: "cf", cells: ["CompletableFuture", "8", "Non-blocking composition", "Callback style, scattered stack traces; blocking I/O still holds a thread"] },
  { key: "fj", cells: ["ForkJoinPool / parallel streams", "7 / 8", "Divide-and-conquer CPU work (a side branch)", "Wrong for blocking I/O; shares the common pool"] },
  { key: "vt", cells: ["Virtual threads", "21", "Blocking is cheap: plain code scales", "Pinning in native frames; no CPU speedup; ThreadLocal at scale; still unstructured"] },
  { key: "sc", cells: ["Structured concurrency + ScopedValue", "preview 21–27, final 28 / final 25", "Subtask lifetimes, cancellation, context", "Final only from JDK 28; subtasks must respond to interrupts"] },
];

export const POOL_OPT = "Thread pool";
export const CF_OPT = "CompletableFuture";
export const FJ_OPT = "ForkJoin / parallel stream";
export const VT_OPT = "Virtual threads";
export const SC_OPT = "Structured concurrency";
export const DECIDE_OPTIONS = [POOL_OPT, CF_OPT, FJ_OPT, VT_OPT, SC_OPT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the work I/O-bound with high concurrency (thousands of waits at once)?",
    answers: {
      [POOL_OPT]: "Only if you can size it for the waits, and accept the cap.",
      [CF_OPT]: "Yes, if the I/O client is non-blocking (async HTTP, R2DBC); otherwise it still holds pool threads.",
      [FJ_OPT]: "No: blocking calls starve its few threads.",
      [VT_OPT]: "Yes: the default choice on Java 21+.",
      [SC_OPT]: "Yes, for the subtasks of one request, on top of virtual threads.",
    },
    examples: {
      [POOL_OPT]: "A Java 17 service with a 200-thread pool calling a downstream API.",
      [CF_OPT]: "A gateway fanning out with HttpClient.sendAsync to five services.",
      [FJ_OPT]: "A parallel stream that calls a REST API per element: slow, and blocks every other user of the common pool.",
      [VT_OPT]: "A Spring Boot 3.2+ app with spring.threads.virtual.enabled=true handling 10,000 concurrent requests.",
      [SC_OPT]: "One checkout request fetching cart, stock and price in parallel.",
    },
  },
  {
    question: "Is it CPU-bound parallel work on a big data set?",
    answers: {
      [POOL_OPT]: "Yes: a fixed pool of about as many threads as cores.",
      [CF_OPT]: "Only as a wrapper around a CPU pool; it adds nothing to the computing.",
      [FJ_OPT]: "Yes: divide and conquer with work stealing.",
      [VT_OPT]: "No: same cores, no speedup, and no time sharing.",
      [SC_OPT]: "Not its purpose; it coordinates, it doesn’t parallelise data.",
    },
    examples: {
      [POOL_OPT]: "Resizing uploaded images on 8 threads on an 8-core box.",
      [CF_OPT]: "supplyAsync(render, cpuPool) so a request thread can do other work meanwhile.",
      [FJ_OPT]: "Summing or sorting 50 million rows with a parallel stream or RecursiveTask.",
      [VT_OPT]: "Moving a video encoder to virtual threads: same throughput, nothing gained.",
      [SC_OPT]: "Two independent CPU steps of one job: fine, but a pool would do the same.",
    },
  },
  {
    question: "Is it a pipeline of dependent async calls (A, then B with A’s result, combined with C)?",
    answers: {
      [POOL_OPT]: "Awkward: Futures need blocking get() between steps.",
      [CF_OPT]: "Yes: thenCompose, thenCombine, allOf, exceptionally.",
      [FJ_OPT]: "No.",
      [VT_OPT]: "Yes: write the steps as plain sequential code.",
      [SC_OPT]: "Yes, for the parallel parts, with fail-fast built in.",
    },
    examples: {
      [POOL_OPT]: "Pre-Java 8 code calling future.get() between each step.",
      [CF_OPT]: "Fetch user, then their orders, combined with a price, on Java 11 or 17.",
      [FJ_OPT]: "Not applicable: these are waits, not computations to split.",
      [VT_OPT]: "val user = fetchUser(); val orders = fetchOrders(user) on Java 21.",
      [SC_OPT]: "Fork orders and price after fetching the user, join both.",
    },
  },
  {
    question: "Is it legacy code full of synchronized blocks and native (JNI) calls?",
    answers: {
      [POOL_OPT]: "Yes: it runs as it always has.",
      [CF_OPT]: "Fine with your own pool; nothing to unpin.",
      [FJ_OPT]: "Only for its CPU parts.",
      [VT_OPT]: "On JDK 24+ synchronized is fine; long blocking inside native code still pins carriers.",
      [SC_OPT]: "Same pinning caveats as virtual threads.",
    },
    examples: {
      [POOL_OPT]: "A JDBC driver that blocks inside native code, kept on a bounded platform pool.",
      [CF_OPT]: "Wrapping that driver’s calls in supplyAsync(…, driverPool).",
      [FJ_OPT]: "Parallel checksum of files already in memory.",
      [VT_OPT]: "A Java 21 app pinned by synchronized around I/O: upgrade to JDK 24+, or use ReentrantLock.",
      [SC_OPT]: "Forking two calls that each enter a native library: carriers stay blocked.",
    },
  },
  {
    question: "Do you need the results of N subtasks, failing fast if one fails, with no leaked threads?",
    answers: {
      [POOL_OPT]: "invokeAll waits for all, but doesn’t cancel the rest on the first failure.",
      [CF_OPT]: "allOf, plus your own code to cancel the others (and cancel() doesn’t interrupt).",
      [FJ_OPT]: "invokeAll for CPU subtasks only.",
      [VT_OPT]: "One thread per subtask is easy; failure handling is still yours.",
      [SC_OPT]: "Yes: exactly what it is for.",
    },
    examples: {
      [POOL_OPT]: "A report that waits for all 5 queries even though the first one already failed.",
      [CF_OPT]: "A search page that must remember to cancel the other two backends when one errors.",
      [FJ_OPT]: "A recursive file-tree size computation over data in memory.",
      [VT_OPT]: "A loop of executor.submit(...) whose orphans keep running after the request timed out.",
      [SC_OPT]: "A travel quote: flights, hotel and car in parallel; if flights fail, the others stop.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  { mistake: "Calling run() instead of start()", consequence: "The task runs on the calling thread: no concurrency, and no error to tell you." },
  { mistake: "Never shutting down an executor", consequence: "Its non-daemon threads keep the JVM alive after main() ends; in a web app, redeploys leak threads." },
  { mistake: "Executors.newFixedThreadPool under overload", consequence: "Its LinkedBlockingQueue is unbounded: tasks pile up in memory and latency grows without any error." },
  { mistake: "Blocking I/O in supplyAsync without an executor, or in a parallel stream", consequence: "It runs on ForkJoinPool.commonPool() (cores − 1 threads), starving every other user of the pool in the JVM." },
  { mistake: "A CompletableFuture chain with no handle/exceptionally and no join", consequence: "The exception is stored in the future and never seen: the work silently didn’t happen." },
  { mistake: "Expecting CompletableFuture.cancel(true) to interrupt the task", consequence: "It doesn’t: the docs say mayInterruptIfRunning has no effect, because interrupts aren’t used to control processing." },
  { mistake: "Pooling virtual threads to limit concurrency", consequence: "It reinstates the cap you were escaping. JEP 444: never pool them; use a Semaphore to protect the resource." },
  { mistake: "Moving CPU-bound work to virtual threads", consequence: "Same cores, same time. Virtual threads make waiting cheap, not computing faster." },
  { mistake: "Caching expensive objects in ThreadLocals on virtual threads", consequence: "Each of a million threads builds its own copy; share them another way, and pass context with ScopedValue." },
  { mistake: "Ignoring interrupts in subtasks", consequence: "Future.cancel(true) and structured concurrency’s cancellation both rely on interrupts; a task that ignores them keeps running, and a scope’s close() waits for it." },
];

export const TAKEAWAYS = [
  <>
    <strong>Every step fixed a concrete limit of the one before it.</strong> Runnable separated the task from the thread; pools bounded and reused threads;
    Future added results; CompletableFuture removed the blocking get(); virtual threads made blocking itself cheap; structured concurrency gives those
    threads a lifetime.
  </>,
  <>
    <strong>Platform threads are OS threads:</strong> each costs a reserved stack (platform-dependent, e.g. 1 MB on Linux/x64) and the OS caps how many
    you get, which is why one thread per task fails under load.
  </>,
  <>
    <strong>Build pools with ThreadPoolExecutor, a bounded queue and a rejection policy,</strong> and always shut them down. newFixedThreadPool’s queue
    is unbounded.
  </>,
  <>
    <strong>Pass your own executor to CompletableFuture for anything that blocks;</strong> the default is the shared common pool, cores − 1 threads.
  </>,
  <>
    <strong>ForkJoin and parallel streams are for CPU-bound divide-and-conquer,</strong> a side branch of the chain, not a tool for I/O.
  </>,
  <>
    <strong>Virtual threads (Java 21) scale I/O-bound blocking code;</strong> don’t pool them, limit resources with a Semaphore, expect no gain on CPU
    work, and since JDK 24 synchronized no longer pins (native frames still do).
  </>,
  <>
    <strong>Structured concurrency</strong> ties subtasks to a block: fail-fast cancellation and no leaks. It is a preview API in JDK 21–27 and final in
    JDK 28; <strong>ScopedValue</strong> is final since JDK 25.
  </>,
];
