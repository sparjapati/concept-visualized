/** Text and data for the Futures and CompletableFuture page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const RESULT_BY_HAND_CODE = `// Before Callable: a Runnable can't return, so the result goes through shared state
val result = AtomicReference<User?>()
val done = CountDownLatch(1)
pool.execute {
    result.set(fetchUser(id))   // and if it throws? the caller never hears about it
    done.countDown()
}
done.await()                    // the caller blocks anyway
val user = result.get()`;

export const FUTURE_CODE = `val pool = Executors.newFixedThreadPool(16)

val userF: Future<User> = pool.submit(Callable { fetchUser(id) })
val user = try {
    userF.get(1, TimeUnit.SECONDS)          // blocks this thread for up to 1 s
} catch (e: ExecutionException) {
    throw e.cause!!                         // the task's own exception is the cause
} catch (e: TimeoutException) {
    userF.cancel(true)                      // interrupts the worker, if it's still running
    User.GUEST
}

val ordersF = pool.submit(Callable { fetchOrders(user) })
val pricesF = pool.submit(Callable { fetchPrices(user) })
val page = Page(user, ordersF.get(), pricesF.get())   // one blocking get() per future`;

export const FUTURE_TERMS: Term[] = [
  { term: "get()", detail: "Waits until the task is done, then returns its value, or throws ExecutionException (task failed, the original exception as its cause), CancellationException or InterruptedException." },
  { term: "get(timeout, unit)", detail: "The same, but throws TimeoutException if the wait is longer. The clock starts when you call get(), not when the task was submitted." },
  { term: "isDone() / isCancelled()", detail: "isDone() is true after a normal result, a failure or a cancellation alike." },
  {
    term: "cancel(mayInterruptIfRunning)",
    detail: "A task that hasn’t started should never run. A running one is interrupted only if you pass true, and stops only if its code responds to the interrupt.",
  },
  {
    term: "state(), resultNow(), exceptionNow() (Java 19)",
    detail: "Read a finished future without blocking or try/catch: state() is RUNNING, SUCCESS, FAILED or CANCELLED; resultNow() and exceptionNow() throw IllegalStateException if the future isn’t in the matching state.",
  },
  {
    term: "FutureTask",
    detail: "The JDK’s Future that is also a Runnable. submit() wraps your Callable in one and execute()s it; you can do the same by hand: executor.execute(FutureTask(callable)).",
  },
];

export const INVOKE_CODE = `val tasks = listOf(Callable { fetchOrders(user) }, Callable { fetchPrices(user) })

// Blocks until every task is done or failed, or 1 s passes (the rest are then cancelled):
// a failure is just one more finished future, so there's no early exit
val futures: List<Future<Any>> = pool.invokeAll(tasks, 1, TimeUnit.SECONDS)

// Blocks until the first SUCCESSFUL result, then cancels the rest
val fastest = pool.invokeAny(listOf(Callable { mirrorA() }, Callable { mirrorB() }))`;

export const CF_ANALOGY: AnalogyItem[] = [
  { analogy: "You order at a café counter and get a buzzer instead of standing at the pass", stands_for: "supplyAsync returns a CompletableFuture at once; the caller isn’t blocked" },
  {
    analogy: "On the order slip you write “when the coffee is ready, add oat milk, then bring it to table 4”",
    stands_for: "thenApply / thenAccept: steps attached in advance, run when the value arrives",
  },
  {
    analogy: "Whichever barista finishes the coffee also adds the milk",
    stands_for: "a non-async stage runs on the thread that completed the previous one",
  },
  {
    analogy: "“When the sandwich and the coffee are both ready, put them on one tray”",
    stands_for: "thenCombine: a step that waits for two independent futures",
  },
  {
    analogy: "“If the kitchen is out of croissants, give me a muffin”",
    stands_for: "exceptionally: a fallback value when the stage failed",
  },
  {
    analogy: "“If it isn’t ready in ten minutes, bring a muffin”, but the kitchen keeps baking the croissant anyway",
    stands_for: "orTimeout / completeOnTimeout: complete the future, not stop the task",
  },
  {
    analogy: "Every café in the street shares the same three baristas unless you hire your own",
    stands_for: "the default executor: the JVM-wide ForkJoinPool.commonPool(), unless you pass an Executor",
  },
];

export const CF_CODE = `val io = Executors.newFixedThreadPool(16)   // a pool for blocking calls (see "the default executor")

fun page(id: Long): CompletableFuture<Page> =
    CompletableFuture.supplyAsync({ fetchUser(id) }, io)
        .thenCompose { user ->                                    // flatMap: next async step
            val orders = CompletableFuture.supplyAsync({ fetchOrders(user) }, io)
            val prices = CompletableFuture.supplyAsync({ fetchPrices(user) }, io)
            orders.thenCombine(prices) { o, p -> Page(user, o, p) }  // zip: both results
        }
// The caller gets the future back at once; a framework (e.g. a Spring MVC controller
// returning CompletableFuture) completes the HTTP response when it completes.`;

export const ALLOF_CODE = `val futures = ids.map { id -> CompletableFuture.supplyAsync({ fetchPrice(id) }, io) }

val prices: CompletableFuture<List<Price>> =
    CompletableFuture.allOf(*futures.toTypedArray())     // CompletableFuture<Void>: no values
        .thenApply { futures.map { it.join() } }         // all done here, so join() doesn't block`;

export const COMPOSE_ROWS: DataTableRow[] = [
  { key: "apply", cells: [<code key="c">thenApply(fn)</code>, "map", "T → U", "Transform the value: parse, pick a field, convert."] },
  { key: "accept", cells: [<code key="c">thenAccept / thenRun</code>, "consume", "T → Unit / () → Unit", "A side effect at the end: log, publish, notify."] },
  { key: "compose", cells: [<code key="c">thenCompose(fn)</code>, "flatMap", "T → CompletionStage<U>", "The next step is itself async and needs this result: fetch the user’s orders."] },
  { key: "combine", cells: [<code key="c">thenCombine(other, fn)</code>, "zip", "(T, U) → V", "Two independent futures, one result: orders plus prices."] },
  { key: "allOf", cells: [<code key="c">allOf(…)</code>, "fan-in", "→ CompletableFuture<Void>", "Wait for N futures, then join() each for its value."] },
  { key: "anyOf", cells: [<code key="c">anyOf(…)</code>, "first", "→ CompletableFuture<Object>", "The first to complete, normally or exceptionally, wins; the others keep running."] },
];

export const THREAD_ROWS: DataTableRow[] = [
  {
    key: "plain",
    cells: [
      <code key="c">thenApply(fn)</code>,
      "The thread that completes the previous stage (a pool thread, a timer thread, or whoever called complete()). If the previous stage is already complete when you attach it, the thread attaching it runs fn at once.",
    ],
  },
  { key: "async", cells: [<code key="c">thenApplyAsync(fn)</code>, "A task submitted to the default async executor: ForkJoinPool.commonPool()."] },
  { key: "exec", cells: [<code key="c">thenApplyAsync(fn, executor)</code>, "A task submitted to the executor you pass."] },
];

export const EXCEPTION_TERMS: Term[] = [
  {
    term: "exceptionally { ex -> value }",
    detail: "Runs only on failure and returns a replacement value, like a catch block. On success it passes the value through.",
  },
  {
    term: "handle { value, ex -> result }",
    detail: "Runs on success and failure and returns a new result either way: the try/catch that can also transform a success.",
  },
  {
    term: "whenComplete { value, ex -> }",
    detail: "Runs either way for a side effect (log, metrics) and keeps the original outcome: a failure stays a failure.",
  },
  { term: "exceptionallyCompose (Java 12)", detail: "Recovers with another async step, e.g. retry against a second endpoint." },
];

export const HANDLE_CODE = `val total: CompletableFuture<Int> = CompletableFuture.supplyAsync({ fetchOrders() }, io)
    .thenApply { it.sumOf(Order::amount) }               // skipped if fetchOrders threw
    .whenComplete { _, ex -> if (ex != null) log.warn("orders failed", ex) }
    .exceptionally { ex ->
        val cause = if (ex is CompletionException) ex.cause else ex   // unwrap
        if (cause is IOException) 0 else throw ex                     // recover only what you expect
    }`;

export const BRIDGE_CODE = `// A callback-style client turned into a CompletableFuture
fun fetchAsync(url: String): CompletableFuture<Response> {
    val cf = CompletableFuture<Response>()
    legacyClient.get(url, object : Callback {
        override fun onSuccess(r: Response) { cf.complete(r) }
        override fun onFailure(e: Exception) { cf.completeExceptionally(e) }
    })
    return cf
}`;

export const TIMEOUT_CODE = `CompletableFuture.supplyAsync({ fetchPrices(user) }, io)
    .orTimeout(1, TimeUnit.SECONDS)                 // Java 9: fail with TimeoutException…
    .exceptionally { Prices.LAST_KNOWN }            // …and turn that into a fallback

CompletableFuture.supplyAsync({ fetchPrices(user) }, io)
    .completeOnTimeout(Prices.LAST_KNOWN, 1, TimeUnit.SECONDS)   // Java 9: the same in one call

// Neither stops fetchPrices(): give the HTTP client its own timeout too.`;

export const EXECUTOR_CODE = `// A bounded pool for blocking calls: named threads, a queue limit, back-pressure
val io = ThreadPoolExecutor(
    32, 32, 60, TimeUnit.SECONDS,
    ArrayBlockingQueue(500),
    Thread.ofPlatform().name("io-", 0).factory(),     // Java 21; older: a custom ThreadFactory
    ThreadPoolExecutor.CallerRunsPolicy(),
)
CompletableFuture.supplyAsync({ fetchPrices(user) }, io)   // never the one-argument form for I/O`;

export const COROUTINE_CODE = `import kotlinx.coroutines.future.await   // in kotlinx-coroutines-core since 1.7

suspend fun page(id: Long): Page {
    val user = fetchUserAsync(id).await()   // suspends; no thread blocked
    return Page(user, fetchOrdersAsync(user).await(), fetchPricesAsync(user).await())
}`;

export const VIRTUAL_CODE = `// The same flow as plain blocking code on virtual threads (Java 21+)
Executors.newVirtualThreadPerTaskExecutor().use { exec ->
    val user = fetchUser(id)                              // blocking, but cheap to block
    val orders = exec.submit(Callable { fetchOrders(user) })
    val prices = exec.submit(Callable { fetchPrices(user) })
    Page(user, orders.get(), prices.get())               // ordinary stack traces, try/catch, ThreadLocals
}`;

const FUT = "Future + get()";
const CF = "CompletableFuture";
const VT = "Virtual threads, blocking code";
const SC = "Structured concurrency";
const RX = "Reactive (Reactor, RxJava)";
export const DECIDE_OPTIONS = [FUT, CF, VT, SC, RX];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Do you fan out to several calls and combine the results?",
    answers: {
      [FUT]: "Works, with one blocking get() per future, in a fixed order.",
      [CF]: "Yes: thenCombine, allOf, anyOf, without blocking the caller.",
      [VT]: "Yes: submit to a virtual-thread executor and get() each; blocking is cheap.",
      [SC]: "Yes, and it’s the point: fork subtasks, join the scope, read each result.",
      [RX]: "Yes: zip, merge, flatMap over streams of values.",
    },
    examples: {
      [FUT]: "A Java 7 batch job submits 20 report queries and get()s them in a loop.",
      [CF]: "A product page calls user, then orders and prices in parallel, on Java 17.",
      [VT]: "The same product page on Java 21, written as straight-line code.",
      [SC]: "A travel search queries three airlines and returns when all have answered.",
      [RX]: "A live dashboard merges price ticks from several feeds.",
    },
  },
  {
    question: "Is the work blocking I/O?",
    answers: {
      [FUT]: "Each blocked call holds a pool thread, and the caller blocks too.",
      [CF]: "A blocking stage still holds a platform thread; give it its own pool. Truly async clients hold none.",
      [VT]: "The best fit: a blocked virtual thread unmounts and frees its carrier.",
      [SC]: "Built for it: each subtask gets its own (usually virtual) thread.",
      [RX]: "Only pays off with non-blocking drivers end to end.",
    },
    examples: {
      [FUT]: "16 pool threads all stuck in JDBC calls: request 17 queues.",
      [CF]: "java.net.http.HttpClient.sendAsync returns a CompletableFuture with no thread waiting per call.",
      [VT]: "A Spring Boot 3 service with spring.threads.virtual.enabled=true calling REST APIs.",
      [SC]: "A request handler forking one subtask per downstream service on JDK 28.",
      [RX]: "A Spring WebFlux service on R2DBC and WebClient.",
    },
  },
  {
    question: "Must one failure cancel the sibling calls?",
    answers: {
      [FUT]: "Only by hand: catch, then cancel(true) each other future.",
      [CF]: "No: cancel() doesn’t interrupt, and thenCombine/allOf still wait for the rest.",
      [VT]: "By hand, as with Future.",
      [SC]: "Yes: a failed subtask cancels the others and the scope waits for them to finish.",
      [RX]: "Yes: an error cancels the upstream subscriptions.",
    },
    examples: {
      [FUT]: "A finally block that calls cancel(true) on every outstanding future.",
      [CF]: "An orders failure still waits for a 250 ms prices call nobody needs.",
      [VT]: "The same finally block, on virtual threads.",
      [SC]: "Inventory check fails, so the payment pre-authorisation subtask is interrupted at once.",
      [RX]: "Flux.zip errors and disposes the other sources.",
    },
  },
  {
    question: "Are you wrapping an existing callback or async API?",
    answers: {
      [FUT]: "No way to complete a Future yourself.",
      [CF]: "Yes: new CompletableFuture() plus complete() / completeExceptionally().",
      [VT]: "Wrap it once in a CompletableFuture and call join() on the virtual thread.",
      [SC]: "Same: a subtask can join() a CompletableFuture.",
      [RX]: "Mono.fromFuture / Flux.create adapt it.",
    },
    examples: {
      [FUT]: "Not possible with a gRPC async stub’s StreamObserver.",
      [CF]: "Turning an AWS SDK v2 async call (it already returns CompletableFuture) or a listener API into a pipeline.",
      [VT]: "Calling sendAsync(...).join() inside a virtual thread.",
      [SC]: "A subtask that joins a legacy client’s future.",
      [RX]: "Mono.fromFuture(client.getAsync(key)) in a WebFlux handler.",
    },
  },
  {
    question: "How much does the team value plain, debuggable code?",
    answers: {
      [FUT]: "Simple to read, but blocking.",
      [CF]: "Callback chains: stack traces show pool threads, and ThreadLocal context doesn’t follow.",
      [VT]: "Plain code with normal stack traces, loops and try/catch.",
      [SC]: "Plain code, plus thread dumps that show the parent-child tree.",
      [RX]: "The steepest learning curve and the hardest stack traces.",
    },
    examples: {
      [FUT]: "A small internal tool where a blocked thread doesn’t matter.",
      [CF]: "A team that writes helper methods to copy the MDC into every stage.",
      [VT]: "A team migrating a blocking Spring MVC app off a reactive rewrite.",
      [SC]: "jcmd Thread.dump_to_file -format=json shows each scope’s subtasks.",
      [RX]: "A team that already knows Reactor and needs back-pressure on streams.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Blocking I/O in supplyAsync without an executor",
    consequence:
      "It runs on ForkJoinPool.commonPool(), shared by every default async stage and parallel stream in the JVM, with cores − 1 threads. A few slow calls hold all of them; everything else queues. Pass a dedicated executor.",
  },
  {
    mistake: "Calling get() or join() inside a stage",
    consequence: "The pool thread blocks waiting for another future, maybe one queued behind it on the same pool: slow at best, thread-starvation deadlock at worst. Compose with thenCompose or thenCombine instead.",
  },
  {
    mistake: "An exceptionally that swallows everything",
    consequence: "exceptionally { null } turns a bug (a NullPointerException, a bad mapping) into a silent empty result. Unwrap the CompletionException and recover only from the exceptions you expect; rethrow the rest.",
  },
  {
    mistake: "A failed future nobody observes",
    consequence: "A CompletableFuture stores its exception; if nothing joins it or attaches a handler, nothing is logged, unlike a thread’s uncaught exception. Fire-and-forget chains need a whenComplete that logs.",
  },
  {
    mistake: "thenApply where thenCompose was needed",
    consequence: "A function that returns a future gives CompletableFuture<CompletableFuture<T>>. The outer one completes as soon as the inner one is created, so callers move on before the data exists.",
  },
  {
    mistake: "Expecting cancel(true) to interrupt the task",
    consequence: "In CompletableFuture mayInterruptIfRunning “has no effect”: cancel just completes the future with CancellationException. The supplier keeps running, and a still-queued one is skipped.",
  },
  {
    mistake: "No timeout",
    consequence: "A hung call means a future that never completes, a caller (or HTTP response) that waits for ever, and a thread held for good. Add orTimeout or completeOnTimeout, and a timeout on the client itself.",
  },
  {
    mistake: "Heavy work in a non-async stage after a timeout",
    consequence: "When orTimeout fires, the stages attached without Async run on the scheduler thread that fired it, and every other timeout waits behind them. Use thenApplyAsync(fn, executor) for anything slow.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Callable + Future (Java 5) gave tasks a result and a failure channel, but get() blocks, there are no callbacks, futures don’t compose, and you can’t complete one yourself.",
  "CompletableFuture (Java 8) implements Future and CompletionStage: attach the next step (thenApply = map, thenCompose = flatMap, thenCombine = zip) and the caller never blocks.",
  "A non-async stage runs on whichever thread completes the previous stage (or on the caller if it’s already complete); *Async stages go to the common pool or to the executor you pass.",
  "A thrown exception skips every dependent stage and travels as a CompletionException holding the cause; exceptionally recovers, handle transforms either outcome, whenComplete only observes. thenCombine and allOf wait for every input, even after one fails.",
  "orTimeout / completeOnTimeout (Java 9) complete the future, not the task, and cancel(true) doesn’t interrupt: give blocking clients their own timeouts.",
  "Never put blocking I/O on the default common pool; pass a bounded executor. On JDK 25+ the default async executor is always the common pool, even at parallelism 1.",
  "The leftover costs, callback style, lost ThreadLocal context and a platform thread per blocking stage, are what virtual threads and structured concurrency address.",
];
