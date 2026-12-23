/** Text and data for the ForkJoin and parallel streams page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const KITCHEN_ANALOGY: AnalogyItem[] = [
  { analogy: "A kitchen has to peel a sack of a million potatoes with four cooks", stands_for: "summing a big array on a ForkJoinPool of four worker threads" },
  { analogy: "Each cook keeps a personal stack of trays on their own bench", stands_for: "each worker thread’s own deque of tasks" },
  {
    analogy: "A cook handed a tray that is too big splits it, puts one half on top of their stack, and starts peeling the other half",
    stands_for: "compute(): fork() the left half onto the top of the deque, compute the right half in place",
  },
  { analogy: "A tray small enough to peel in one sitting is simply peeled", stands_for: "a task at or below the threshold, summed in a plain loop" },
  { analogy: "Done with a tray, a cook takes the next one from the top of their own stack, the one they put down last", stands_for: "the owner pops its deque at the top: LIFO" },
  {
    analogy: "A cook with nothing to do walks to a busy cook’s bench and takes the tray from the bottom of the stack, the oldest and biggest one",
    stands_for: "an idle worker steals from the base of another deque: FIFO, so one steal grabs a big piece of work",
  },
  {
    analogy: "A cook waiting for a half that a colleague took doesn’t stand there: they take a tray from that colleague’s stack and help",
    stands_for: "join() on a stolen task helps by running its subtasks instead of only blocking",
  },
  {
    analogy: "Cutting trays down to one potato each means the cooks spend their day carrying trays, not peeling",
    stands_for: "a threshold that is too small: task overhead swamps the work",
  },
  {
    analogy: "In a shared restaurant kitchen the same cooks also serve other orders, and two of them standing at the back door waiting for a delivery leave your order with fewer hands",
    stands_for: "the common pool is shared by every parallel stream and default CompletableFuture task in the JVM; blocking I/O there takes its threads away from everyone",
  },
];

export const API_TERMS: Term[] = [
  { term: "RecursiveTask<V>", detail: "A ForkJoinTask that returns a result: override compute(): V. Summing, counting, searching." },
  { term: "RecursiveAction", detail: "The same with no result (compute() returns nothing): sorting or transforming an array in place." },
  {
    term: "fork()",
    detail:
      "Arranges for the task to run asynchronously: on the deque of the current worker’s pool, or in ForkJoinPool.commonPool() when called from outside any ForkJoinPool. The javadoc calls forking a task twice before it completes a usage error.",
  },
  {
    term: "join()",
    detail:
      "Returns the result when the task is done. Unlike Future.get() it rethrows the task’s RuntimeException or Error directly (not wrapped in ExecutionException), and an interrupt doesn’t make it throw InterruptedException.",
  },
  { term: "invoke() / invokeAll(a, b)", detail: "invoke() starts performing the task in the current thread and waits for it; invokeAll forks a set of tasks and joins them all." },
  {
    term: "pool.invoke(task)",
    detail: "Submits a root task to a specific pool from outside it and waits for the result. ForkJoinPool implements ExecutorService, so submit() and execute() work too.",
  },
];

export const RECURSIVE_TASK_CODE = `class SumTask(
    private val numbers: LongArray,
    private val lo: Int,
    private val hi: Int,
) : RecursiveTask<Long>() {

    override fun compute(): Long {
        if (hi - lo <= THRESHOLD) {                  // small enough: a plain loop
            var sum = 0L
            for (i in lo until hi) sum += numbers[i]
            return sum
        }
        val mid = (lo + hi) ushr 1
        val left = SumTask(numbers, lo, mid)
        left.fork()                                   // push the left half on this worker's deque
        val right = SumTask(numbers, mid, hi).compute()  // do the right half in this thread
        return left.join() + right                    // pops it back if nobody stole it
    }

    companion object {
        const val THRESHOLD = 10_000                  // tune by measuring, not by guessing
    }
}

ForkJoinPool(Runtime.getRuntime().availableProcessors()).use { pool ->   // close(): Java 19+
    val total = pool.invoke(SumTask(numbers, 0, numbers.size))
}`;

export const STREAM_CODE = `val numbers = LongArray(10_000_000) { it.toLong() }

// A primitive LongStream: no boxing, and an array splits perfectly in half
val total = Arrays.stream(numbers).parallel().sum()

// Kotlin's List is java.util.List on the JVM, so Java's parallelStream() is there
val upper = names.parallelStream()
    .map { it.uppercase() }
    .toList()                                         // Stream.toList(): Java 16+

// Wrong: a shared ArrayList mutated from several threads (lost or corrupted elements)
val errors = ArrayList<String>()
lines.parallelStream().filter { "ERROR" in it }.forEach { errors.add(it) }

// Right: let the stream collect the result
val errors2 = lines.parallelStream().filter { "ERROR" in it }.toList()`;

export const CUSTOM_POOL_CODE = `// Known trick, implementation-dependent: no spec says a parallel stream uses the pool
// of the thread that runs its terminal operation. Works in OpenJDK today.
val pool = ForkJoinPool(4)
val score = pool.submit(Callable {
    documents.parallelStream().mapToLong { rank(it) }.sum()
}).get()
pool.close()`;

export const BLOCKER_CODE = `// After the ManagedBlocker javadoc's QueueTaker example
class QueueTaker<E : Any>(private val queue: BlockingQueue<E>) : ForkJoinPool.ManagedBlocker {
    @Volatile var item: E? = null

    override fun block(): Boolean {
        if (item == null) item = queue.take()       // the blocking call
        return true
    }

    override fun isReleasable(): Boolean {
        if (item == null) item = queue.poll()       // no need to block if one is there
        return item != null
    }
}

val taker = QueueTaker(queue)
ForkJoinPool.managedBlock(taker)   // the pool may activate a spare thread while this one blocks
val next = taker.item`;

export const COMMON_POOL_ROWS: DataTableRow[] = [
  {
    key: "streams",
    cells: [
      "Parallel streams",
      "In OpenJDK, a parallel pipeline runs as ForkJoin tasks in the common pool, with the calling thread helping. The java.util.stream docs don’t name the pool: it is an implementation choice.",
    ],
  },
  {
    key: "cf",
    cells: [
      <>
        <code>CompletableFuture.supplyAsync</code>, <code>thenApplyAsync</code>… with no executor
      </>,
      "The JDK 25 javadoc: “All async methods without an explicit Executor argument … are performed using the ForkJoinPool.commonPool()”. Up to JDK 24, a common pool with parallelism below 2 meant a new thread per task instead.",
    ],
  },
  {
    key: "sort",
    cells: [
      <>
        <code>Arrays.parallelSort</code>, <code>parallelPrefix</code>, <code>parallelSetAll</code>
      </>,
      "Java 8. The javadoc of the object-array parallelSort says the common pool runs its parallel tasks; small arrays (in jdk-25 source, 8,192 elements or fewer for objects) are sorted sequentially.",
    ],
  },
  {
    key: "fork",
    cells: [
      <>
        <code>task.fork()</code> or <code>task.invoke()</code> outside any pool
      </>,
      "Any ForkJoinTask not explicitly submitted to a pool runs in the common pool.",
    ],
  },
];

export const COMMON_PROPS: Term[] = [
  {
    term: "java.util.concurrent.ForkJoinPool.common.parallelism",
    detail:
      "The common pool’s target parallelism. Default (jdk-25 source): availableProcessors() − 1, at least 1. The javadoc now discourages the property in favour of commonPool().setParallelism(n) (Java 19), which throws UnsupportedOperationException if the property was set.",
  },
  { term: "…common.maximumSpares", detail: "How many extra threads the pool may add to keep its target parallelism while workers are blocked (default 256)." },
  { term: "…common.threadFactory / …common.exceptionHandler", detail: "Class names of a ForkJoinWorkerThreadFactory and an UncaughtExceptionHandler, loaded by the system class loader." },
];

export const PARALLEL_LOSES: Term[] = [
  {
    term: "Small inputs",
    detail:
      "Splitting, forking and waking threads cost microseconds; summing a thousand longs costs about one. Doug Lea’s guidance (with Brian Goetz and others, 2014) says the sequential version should take roughly 100 µs or more before parallel is worth trying, or N × Q ≥ 10,000 (elements × cost per element in “operations”).",
  },
  {
    term: "Sources that split badly",
    detail:
      "Arrays, ArrayList and IntStream.range split evenly in O(1). LinkedList has to be walked to split, Stream.iterate and Iterator-based sources have no known size, and the same guidance calls LinkedLists, BlockingQueues and most I/O-based sources the least efficient.",
  },
  {
    term: "Boxed numbers",
    detail:
      "Stream<Long> allocates an object per element and chases a pointer per read. LongStream / IntStream avoid it; the guidance notes that primitive specialisations often matter more in parallel than sequentially.",
  },
  {
    term: "Ordering",
    detail:
      "The stream docs: operations tied to encounter order, such as limit(), “may require buffering to ensure proper ordering, undermining the benefit of parallelism”. findFirst and forEachOrdered pay the same way; unordered(), findAny and forEach are cheaper when order doesn’t matter.",
  },
  {
    term: "Shared mutable state",
    detail:
      "A lambda that writes to a shared collection or counter gives wrong or nondeterministic results, and synchronising it brings back contention. Use reductions and collectors.",
  },
  {
    term: "Blocking I/O inside",
    detail:
      "A worker waiting on the network computes nothing, and the common pool has only cores − 1 of them, shared with the whole JVM. Lea: when tasks often block, “parallel streams are not usually a good choice”.",
  },
];

export const LOOP_OPT = "Plain loop";
export const STREAM_OPT = "Parallel stream";
export const FJ_OPT = "Custom ForkJoinPool + RecursiveTask";
export const TPE_OPT = "ThreadPoolExecutor";
export const VT_OPT = "Virtual threads";
export const DECIDE_OPTIONS = [LOOP_OPT, STREAM_OPT, FJ_OPT, TPE_OPT, VT_OPT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the work CPU-bound or I/O-bound?",
    answers: {
      [LOOP_OPT]: "Either, when one core is fast enough.",
      [STREAM_OPT]: "CPU-bound only.",
      [FJ_OPT]: "CPU-bound only; ManagedBlocker for the rare unavoidable wait.",
      [TPE_OPT]: "Either; size the pool for the workload.",
      [VT_OPT]: "I/O-bound: a blocked virtual thread frees its carrier (Java 21+).",
    },
    examples: {
      [LOOP_OPT]: "Totalling a 500-line shopping basket.",
      [STREAM_OPT]: "Computing a checksum over 50 million readings already in memory.",
      [FJ_OPT]: "Rendering a fractal image tile by tile.",
      [TPE_OPT]: "A 20-thread pool resizing uploaded images while also calling a storage API.",
      [VT_OPT]: "Calling three REST services for each of 5,000 orders.",
    },
  },
  {
    question: "How big is the job (N × cost per element)?",
    answers: {
      [LOOP_OPT]: "Small: under roughly 100 µs sequentially, parallel can only lose.",
      [STREAM_OPT]: "Large: N × Q well above 10,000, and measured.",
      [FJ_OPT]: "Large, with a threshold you tuned by measuring.",
      [TPE_OPT]: "Many independent jobs, rather than one big one.",
      [VT_OPT]: "Many tasks that mostly wait; size matters less than concurrency.",
    },
    examples: {
      [LOOP_OPT]: "Summing 1,000 prices: about a microsecond in a loop.",
      [STREAM_OPT]: "Scoring 10 million search candidates with a non-trivial formula.",
      [FJ_OPT]: "Parallel merge sort of a 100-million-element array.",
      [TPE_OPT]: "Generating 300 PDF invoices overnight, one task each.",
      [VT_OPT]: "10,000 concurrent HTTP requests, each mostly waiting on a database.",
    },
  },
  {
    question: "Does the data source split well?",
    answers: {
      [LOOP_OPT]: "Doesn’t matter: nothing is split.",
      [STREAM_OPT]: "Needs arrays, ArrayList, ranges or similar: even, sized splits.",
      [FJ_OPT]: "You write the split, so any indexable structure or recursive shape works.",
      [TPE_OPT]: "You split up front into chunks, by hand.",
      [VT_OPT]: "Not a splitting tool: one virtual thread per task.",
    },
    examples: {
      [LOOP_OPT]: "Reading a log file line by line.",
      [STREAM_OPT]: "IntStream.range(0, pixels.size) over an image buffer.",
      [FJ_OPT]: "Walking a quadtree of map tiles, forking each quadrant.",
      [TPE_OPT]: "Cutting a 2 GB CSV into 64 MB byte ranges and submitting each.",
      [VT_OPT]: "Lines of a socket stream handed to a virtual thread each as they arrive.",
    },
  },
  {
    question: "Shared mutable state, or results needed in order?",
    answers: {
      [LOOP_OPT]: "Fine: one thread, natural order.",
      [STREAM_OPT]: "Avoid side effects; ordering (limit, findFirst, forEachOrdered) costs parallelism.",
      [FJ_OPT]: "Each task returns its partial result; combine in join().",
      [TPE_OPT]: "Results come back as Futures; combine them in the submitter.",
      [VT_OPT]: "Same rules as any threads: synchronise or confine state.",
    },
    examples: {
      [LOOP_OPT]: "Appending audit lines to a list in the order they happened.",
      [STREAM_OPT]: "Counting words with Collectors.groupingByConcurrent instead of a shared HashMap.",
      [FJ_OPT]: "Each task returns its local min and max; the parent compares two pairs.",
      [TPE_OPT]: "Summing 64 Future<Long> partial totals after invokeAll.",
      [VT_OPT]: "A ConcurrentHashMap of per-customer results filled by 5,000 virtual threads.",
    },
  },
  {
    question: "Is the problem recursive (divide and conquer)?",
    answers: {
      [LOOP_OPT]: "Recursion on one thread is fine when it’s fast enough.",
      [STREAM_OPT]: "Only through the stream’s own split of the source.",
      [FJ_OPT]: "Yes: this is what fork/join and work-stealing were built for.",
      [TPE_OPT]: "No: tasks that wait for subtasks in the same bounded pool can deadlock it.",
      [VT_OPT]: "Not for CPU recursion; StructuredTaskScope (preview) for I/O fan-out trees.",
    },
    examples: {
      [LOOP_OPT]: "Recursive descent over a small config tree.",
      [STREAM_OPT]: "Not a fit for walking a directory tree: Files.walk is an I/O-based source.",
      [FJ_OPT]: "Quicksort, matrix multiplication by blocks, tree reductions.",
      [TPE_OPT]: "A fixed pool of 4 where each task submits two subtasks and calls get(): stuck after a few levels.",
      [VT_OPT]: "Fetching a product, then its reviews and stock in parallel, per request.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Blocking I/O in a parallel stream or a default supplyAsync",
    consequence:
      "It runs on the common pool, cores − 1 threads shared by the whole JVM. Each blocked worker is a core’s worth of capacity gone for every other parallel stream and async task, and the pool doesn’t add threads for unmanaged blocking.",
  },
  {
    mistake: "Side effects in forEach or map",
    consequence:
      "Adding to an ArrayList or HashMap, or incrementing a plain counter, from a parallel stream loses or corrupts data, nondeterministically. Return values and let collect/reduce/toList combine them.",
  },
  {
    mistake: "A tiny threshold",
    consequence:
      "Every task costs an object, a push and a pop. Leaves of a few dozen elements mean overhead many times the work: the sim’s 100-element threshold is slower than one thread. The ForkJoinTask javadoc’s rough guide is 100 to 10,000 basic steps per task.",
  },
  {
    mistake: "join() before computing the other half, or forking both and joining in the wrong order",
    consequence:
      "left.fork(); left.join(); right.compute() runs the halves one after the other. Fork one, compute the other in place, then join; with several forks, join innermost (most recent) first, as the javadoc advises.",
  },
  {
    mistake: "Assuming more parallel is always faster",
    consequence: "Small inputs, poorly splitting sources, boxing and ordering constraints can all make a parallel stream slower than the loop it replaced. Measure (with JMH), on production-like data.",
  },
  {
    mistake: "Nested parallel streams",
    consequence:
      "A parallel stream inside another’s lambda doesn’t add cores: both share the same common pool, so you get more tasks and more overhead competing for the same threads.",
  },
  {
    mistake: "Ignoring that the common pool is shared",
    consequence:
      "Your parallel stream competes with every library and request that uses parallel streams or default async CompletableFutures in the same JVM. In a server, a slow one hurts the rest. Give heavy or blocking work its own executor.",
  },
  {
    mistake: "synchronized or locks inside ForkJoin tasks",
    consequence:
      "The ForkJoinTask javadoc asks tasks to avoid synchronized blocks and most blocking synchronisation other than joins: a worker blocked on a lock can’t steal or help, and the pool doesn’t compensate for it.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A ThreadPoolExecutor has one shared queue and no idea how to split work; a task that waits for its own subtasks in a bounded pool can deadlock it.",
  "ForkJoinPool (Java 7) gives each worker its own deque: the owner pushes and pops at the top (LIFO), idle workers steal from the base (FIFO), so steals are rare, cheap and grab big pieces.",
  "The RecursiveTask pattern: below the threshold, a plain loop; above it, fork one half, compute the other in place, join.",
  "join() is not a plain wait: it pops its own task back or helps run the stolen task’s subtasks. Blocking I/O and locks get no such help, unless wrapped in a ManagedBlocker.",
  "Parallel streams (Java 8) split their source with a Spliterator into ForkJoin tasks on the common pool: cores − 1 workers plus the calling thread, shared with CompletableFuture’s default async tasks and Arrays.parallelSort.",
  "Parallel pays only for big, CPU-bound, independent work over a source that splits well (N × Q ≥ 10,000 as a first guess). Measure.",
  "For I/O-bound concurrency use virtual threads, whose default scheduler is itself a work-stealing ForkJoinPool in FIFO mode, separate from the common pool.",
];
