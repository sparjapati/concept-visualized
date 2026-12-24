/** Text and data for the ThreadLocal page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const PARAM_CODE = `// Without ThreadLocal: every layer carries context it doesn't use itself
fun handle(request: Request, user: User, requestId: String) = orders.list(user, requestId)
fun list(user: User, requestId: String) = repo.find(user.id, requestId)
fun find(userId: Long, requestId: String): List<Order> {
    log.info("finding orders requestId={} userId={}", requestId, userId)   // the only real reader of requestId
    return query(userId)
}`;

export const BASIC_CODE = `object RequestContext {
    // One ThreadLocal object, usually a static (top-level or companion) field, shared by all threads.
    // Each thread that calls set() gets its own entry in its own map.
    private val currentUser = ThreadLocal<User>()

    fun set(user: User) = currentUser.set(user)
    fun get(): User? = currentUser.get()      // this thread's value, or null if never set
    fun clear() = currentUser.remove()        // Java 1.5+: drops this thread's entry
}

// Java 8+: a per-thread value created on first get(), and again on the first get() after remove()
private val scratch: ThreadLocal<ByteArray> = ThreadLocal.withInitial { ByteArray(256 * 1024) }`;

export const API_TERMS: Term[] = [
  { term: "get()", detail: "Returns the current thread’s value. With no value yet, it calls initialValue() (null unless overridden or set by withInitial) and stores the result." },
  { term: "set(value)", detail: "Stores the value in the current thread’s map, replacing any earlier one. Other threads never see it." },
  {
    term: "remove() · Java 1.5",
    detail: "Deletes the current thread’s entry. A later get() on the same thread runs initialValue() again, so a withInitial cache that is removed after every task is rebuilt every task.",
  },
  { term: "withInitial(supplier) · Java 8", detail: "A factory for a ThreadLocal whose initial value comes from the supplier, instead of subclassing and overriding initialValue()." },
];

export const FIX_CODE = `class UserContextFilter : Filter {
    override fun doFilter(request: ServletRequest, response: ServletResponse, chain: FilterChain) {
        try {
            authenticatedUser(request)?.let(RequestContext::set)   // anonymous requests set nothing
            chain.doFilter(request, response)
        } finally {
            RequestContext.clear()   // on success, on exception, on early return: the thread goes back clean
        }
    }
}`;

export const INHERIT_CODE = `private val currentUser = InheritableThreadLocal<User>()
private val mailPool = Executors.newSingleThreadExecutor()

fun checkout(user: User) {
    currentUser.set(user)
    Thread { sendReceipt(currentUser.get()) }.start()   // a new thread: copied at creation, reads user ✓
    mailPool.submit { sendReceipt(currentUser.get()) }  // a pool thread: whatever it inherited when it was created ✗
    mailPool.submit { sendReceipt(user) }               // the fix: capture the value in the task itself
}`;

export const DECORATOR_CODE = `// What propagation libraries and decorators do: capture at submit, restore on the pool thread, clean up after
fun <T> withUser(task: () -> T): () -> T {
    val captured = RequestContext.get()         // runs on the submitting thread
    return {
        val previous = RequestContext.get()     // runs on the pool thread
        captured?.let(RequestContext::set)
        try { task() } finally { previous?.let(RequestContext::set) ?: RequestContext.clear() }
    }
}

executor.submit(withUser { sendReceipt(RequestContext.get()) })`;

export const SCOPED_CODE = `// JDK 25+ (JEP 506, final)
val USER: ScopedValue<User> = ScopedValue.newInstance()

fun serve(request: Request) {
    val user = authenticatedUser(request)
    if (user == null) handle(request)                          // nothing bound: USER.isBound() is false
    else ScopedValue.where(USER, user).run { handle(request) } // bound for this call only
}                                                              // nothing to remove(), nothing left behind

fun audit(): String = if (USER.isBound) USER.get().name else "anonymous"   // get() when unbound throws NoSuchElementException

// No set(): to change the value for a callee, rebind it in a nested scope
fun asSupport(task: () -> Unit) = ScopedValue.where(USER, SUPPORT_USER).run(task)`;

export const FORMATTER_CODE = `// Old idiom: SimpleDateFormat isn't thread-safe, so one per thread
private val legacyFormat = ThreadLocal.withInitial { SimpleDateFormat("yyyy-MM-dd") }
fun formatLegacy(date: Date): String = legacyFormat.get().format(date)

// Java 8+: DateTimeFormatter is immutable and thread-safe, so one shared instance is enough
private val ISO_DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd")
fun format(date: LocalDate): String = ISO_DAY.format(date)`;

export const LOCKER_ANALOGY: AnalogyItem[] = [
  { analogy: "Every employee gets their own locker in the staff room", stands_for: "each thread has its own ThreadLocalMap" },
  {
    analogy: "The locker’s compartments are labelled by what goes in them, “badge”, “laptop”, and the label sheet is the same for everyone",
    stands_for: "the ThreadLocal objects are the keys, shared by all threads, and each thread’s map has its own entry per key",
  },
  {
    analogy: "Nobody opens a colleague’s locker, so nobody has to queue for a key",
    stands_for: "no sharing, so no lock: each thread reads and writes only its own values",
  },
  {
    analogy: "A temp worker who leaves without emptying the locker, and the next temp gets that same locker and finds a stranger’s badge",
    stands_for: "a pooled thread reused by the next task with a value nobody removed: one request reads another user’s data",
  },
  {
    analogy: "The agency closes a department and stops labelling that compartment, but the old contents stay until someone clears them while using the locker",
    stands_for: "a dropped ThreadLocal: its weak key is collected, and the value stays as a stale entry until a later set/get/remove on that thread cleans it",
  },
  {
    analogy: "A visitor’s pass that is valid only inside one meeting room and stops working the moment they walk out",
    stands_for: "a ScopedValue binding, valid for the dynamic scope of run { } and gone when it returns",
  },
];

export const COMPARE_ROWS: DataTableRow[] = [
  { key: "who", cells: ["Who can change it", "Any code holding the ThreadLocal, at any time, with set()", "Same as ThreadLocal; a child’s copy is independent after creation", "Nobody: rebind in a nested scope instead"] },
  { key: "life", cells: ["How long the value lives", "Until remove() or the thread ends", "Same, in each thread that has a copy", "Exactly while run()/call() executes"] },
  { key: "cross", cells: ["Reaches other threads", "No", "Threads created while it is set (copied at creation)", "StructuredTaskScope subtasks (shared, not copied)"] },
  { key: "since", cells: ["Since", "Java 1.2", "Java 1.2", "JDK 25 (JEP 506); preview 21–24, incubator 20"] },
];

export const PARAM_OPT = "Method parameter";
export const TL_OPT = "ThreadLocal";
export const ITL_OPT = "InheritableThreadLocal";
export const SV_OPT = "ScopedValue";
export const LIB_OPT = "Propagation library";
export const IMM_OPT = "Immutable shared object";
export const DECIDE_OPTIONS = [PARAM_OPT, TL_OPT, ITL_OPT, SV_OPT, LIB_OPT, IMM_OPT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the data mutable per thread, or read-only context?",
    answers: {
      [PARAM_OPT]: "Either: the caller owns it and passes it down",
      [TL_OPT]: "Mutable per-thread state, or context set once per task",
      [ITL_OPT]: "Context a new child thread should start with",
      [SV_OPT]: "Read-only: one-way from caller to callees",
      [LIB_OPT]: "Read-only snapshot copied to another thread",
      [IMM_OPT]: "Read-only and the same for every thread",
    },
    examples: {
      [PARAM_OPT]: "fun price(order: Order, currency: Currency): the currency is explicit at every call",
      [TL_OPT]: "Spring’s TransactionSynchronizationManager binding the current transaction’s resources to the thread",
      [ITL_OPT]: "A batch job that starts worker threads with new Thread, each needing the job id",
      [SV_OPT]: "A web framework binding the authenticated user for each request’s handler",
      [LIB_OPT]: "A trace id and MDC captured when a task is submitted and restored on the pool thread",
      [IMM_OPT]: "A DateTimeFormatter in a static final field, used by every request thread",
    },
  },
  {
    question: "Must it cross thread pools or async boundaries?",
    answers: {
      [PARAM_OPT]: "Yes: it travels with the call or the lambda’s captured variables",
      [TL_OPT]: "No: it stays on the thread that set it",
      [ITL_OPT]: "Only into threads created while it is set, never into pool tasks",
      [SV_OPT]: "Only into StructuredTaskScope subtasks",
      [LIB_OPT]: "Yes: that is its whole purpose",
      [IMM_OPT]: "Yes: any thread can read it",
    },
    examples: {
      [PARAM_OPT]: "executor.submit { sendReceipt(user) } captures user in the task",
      [TL_OPT]: "The request id missing from log lines written by an @Async method",
      [ITL_OPT]: "A mail pool whose only worker inherited the first customer and emails everyone as them",
      [SV_OPT]: "A scope forking price and stock lookups that both read the bound user",
      [LIB_OPT]: "Spring’s ContextPropagatingTaskDecorator (6.1+) using Micrometer context-propagation for @Async tasks",
      [IMM_OPT]: "A static config record read by every pool thread",
    },
  },
  {
    question: "Will it run on virtual threads at scale?",
    answers: {
      [PARAM_OPT]: "Fine: no per-thread storage",
      [TL_OPT]: "Works, but one copy per thread, and caches are never reused",
      [ITL_OPT]: "Costly: every child thread copies the parent’s inheritable map",
      [SV_OPT]: "Designed for it: inheriting a binding is about a pointer copy",
      [LIB_OPT]: "Works; one snapshot per task",
      [IMM_OPT]: "Ideal: one copy for every thread",
    },
    examples: {
      [PARAM_OPT]: "A handler on a virtual thread per request passing the user down explicitly",
      [TL_OPT]: "A 256 KB per-thread buffer that becomes one buffer per request after moving to virtual threads",
      [ITL_OPT]: "Each of thousands of short-lived virtual threads getting its own copy of the parent’s context map",
      [SV_OPT]: "A request bound to USER that forks three subtasks, each reading it without a copy",
      [LIB_OPT]: "Restoring three context values in each task submitted to a newVirtualThreadPerTaskExecutor",
      [IMM_OPT]: "One shared formatter instead of a million per-thread SimpleDateFormats",
    },
  },
  {
    question: "Which JDK can you run?",
    answers: {
      [PARAM_OPT]: "Any",
      [TL_OPT]: "Any (withInitial needs 8+)",
      [ITL_OPT]: "Any",
      [SV_OPT]: "25+; 21–24 only as a preview",
      [LIB_OPT]: "Whatever the library supports",
      [IMM_OPT]: "Any (java.time needs 8+)",
    },
    examples: {
      [PARAM_OPT]: "A Java 8 codebase refactoring a helper to take the tenant id explicitly",
      [TL_OPT]: "A Java 11 service keeping the request id in a ThreadLocal for logging",
      [ITL_OPT]: "A Java 8 desktop app whose background threads inherit the user’s locale",
      [SV_OPT]: "A service on JDK 25 LTS replacing its current-user ThreadLocal",
      [LIB_OPT]: "TransmittableThreadLocal’s executor wrappers on an older JDK",
      [IMM_OPT]: "Replacing a ThreadLocal<SimpleDateFormat> with DateTimeFormatter on Java 8",
    },
  },
  {
    question: "Does a framework already manage it?",
    answers: {
      [PARAM_OPT]: "The framework injects it into your method",
      [TL_OPT]: "Often: framework holders bind and clear it per request",
      [ITL_OPT]: "Usually opt-in",
      [SV_OPT]: "You bind it at your own entry point",
      [LIB_OPT]: "Often wired in by the framework",
      [IMM_OPT]: "Nothing to manage",
    },
    examples: {
      [PARAM_OPT]: "A Spring MVC controller method taking @AuthenticationPrincipal user",
      [TL_OPT]: "SecurityContextHolder, whose default strategy is MODE_THREADLOCAL",
      [ITL_OPT]: "SecurityContextHolder.MODE_INHERITABLETHREADLOCAL, or RequestContextHolder.setRequestAttributes(attributes, true)",
      [SV_OPT]: "A servlet filter that wraps chain.doFilter in ScopedValue.where(USER, user).run { }",
      [LIB_OPT]: "A Spring Boot app setting a ContextPropagatingTaskDecorator on its task executor",
      [IMM_OPT]: "A Spring singleton bean holding a shared, immutable lookup table",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "No remove() on pooled threads",
    consequence:
      "The value outlives the task. The next task on that thread reads it: an anonymous request sees the previous user, or a tenant id leaks into another tenant’s query. Always remove() in finally.",
  },
  {
    mistake: "remove() outside finally",
    consequence: "An exception skips it, and the leak shows up only on error paths, which are the hardest to reproduce.",
  },
  {
    mistake: "A static ThreadLocal holding big objects",
    consequence: "Each thread keeps its own copy for its whole life: 200 pool threads × a 10 MB cache is 2 GB that never shrinks, and on virtual threads there is one copy per task.",
  },
  {
    mistake: "InheritableThreadLocal with an executor",
    consequence: "Values are copied when a thread is created, and a pool creates its threads once, inheriting whatever the submitting thread held then. Later tasks see stale or someone else’s values.",
  },
  {
    mistake: "Using a ThreadLocal to hand data to another thread",
    consequence: "Another thread reads its own map, never yours: it sees null or its own leftover. Pass the value in the task, or use a propagation decorator.",
  },
  {
    mistake: "Caching a SimpleDateFormat per thread in new code",
    consequence: "It works but adds a per-thread copy for a solved problem: java.time’s DateTimeFormatter is immutable and thread-safe, so a single static final instance is enough.",
  },
  {
    mistake: "Creating ThreadLocals per instance instead of per class",
    consequence: "Each object adds a new key to every thread that touches it. When the objects are dropped, the entries go stale and their values wait for a cleanup that may not come soon.",
  },
  {
    mistake: "Relying on weak keys to prevent leaks",
    consequence: "Only the key is weak. While the thread lives, the value is strongly reachable from Thread → threadLocals → entry, and a static ThreadLocal’s key never becomes unreachable at all.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>Confinement</strong> is the other way to make state thread-safe: don’t share it. A <code>ThreadLocal</code> (Java 1.2) gives each thread its
    own value behind one shared key, with no locking.
  </>,
  <>
    The values live in the <strong>thread’s</strong> <code>ThreadLocalMap</code>: weak keys, strong values, cleaned up opportunistically. A value lives as
    long as the thread unless you call <code>remove()</code>.
  </>,
  <>
    On a <strong>thread pool</strong> threads live for ever, so a forgotten <code>remove()</code> is a memory leak and, worse, a{" "}
    <strong>data leak into the next request</strong>. Clear it in <code>finally</code>, at the same level that set it.
  </>,
  <>
    <code>InheritableThreadLocal</code> copies values when a thread is <strong>created</strong>, so it doesn’t follow tasks into executors or{" "}
    <code>CompletableFuture</code> stages; capture the value in the task, or use a propagation decorator.
  </>,
  <>
    Virtual threads support thread locals, but with one copy per thread, per-thread caches stop paying off. Share immutable objects instead.
  </>,
  <>
    <strong>ScopedValue</strong> (final in JDK 25) is immutable, bound for a scope and gone when it ends: nothing to remove, nothing to leak. Keep{" "}
    <code>ThreadLocal</code> for genuinely mutable per-thread state.
  </>,
];
