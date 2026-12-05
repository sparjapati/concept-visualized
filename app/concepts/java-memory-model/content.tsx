/** Text and data for the Java Memory Model page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

export const REORDER_CODE = `a = 1
b = 2`;

export const SB_CODE = `// shared: var x = 0, var y = 0

// Thread 1          // Thread 2
x = 1                y = 1
r1 = y               r2 = x`;

export const STOP_CODE = `private var stopped = false               // NOT @Volatile

// Thread 1
while (!stopped) { work() }                // may spin forever

// Thread 2
stopped = true                             // "finished" — but thread 1 may never see it`;

export const ORDER_CODE = `// Thread 1                    // Thread 2
config = Config()              if (config != null) {
                               //  may see a NON-NULL reference whose
                               //  fields are still uninitialized
                               }`;

export const PIGGYBACK_CODE = `class Config {
    private var retries = 0               // plain fields — no @Volatile
    private var url = ""
    @Volatile private var ready = false   // the ONE synchronization point

    fun init() {
        retries = 3                       // (1)
        url = "https://api"               // (2)
        ready = true                      // (3) volatile write — publishes (1) and (2)
    }

    fun use() {
        if (ready) {                      // (4) volatile read
            println(url)                  // guaranteed to see (2), by transitivity:
        }                                 // (1),(2) hb (3) hb (4) hb this read
    }
}`;

export const HOIST_CODE = `private var stopped = false               // NOT @Volatile
fun run() {
    while (!stopped) { work() }            // JIT may legally hoist to: if (!stopped) while (true) work()
}`;

export const PUBLISH_CODE = `// 1. Static initializer — the class-init lock does the work. Simplest correct lazy init.
//    A Kotlin \`object\` is initialized exactly like this: on first use, thread-safe, no locking in your code.
object Holder {
    val instance: Config = Config()         // initialized on first access of Holder
}

// 2. volatile field (or AtomicReference)
@Volatile private var config: Config? = null

// 3. final field (Kotlin \`val\`), set in a constructor whose \`this\` never escapes
class Registry(private val data: Map<String, String>)   // immutable object → publish anywhere freely

// 4. Guarded by a lock — write and read both inside the same monitor
@Synchronized fun set(c: Config) { config = c }
@Synchronized fun get(): Config? = config`;

export const BROKEN_DCL_CODE = `// BROKEN without @Volatile
private var config: Config? = null
fun get(): Config {
    if (config == null) {
        synchronized(this) {
            if (config == null) config = Config()   // (a) allocate  (b) run ctor  (c) assign ref
        }
    }
    return config!!   // another thread can see the ref from (c) before (b) finished →
}                     // a non-null reference to a half-initialized object`;

export const LAYERS = [
  <>
    <strong>The compiler</strong> (<code>javac</code>): minor reordering.
  </>,
  <>
    <strong>The JIT:</strong> aggressive. It hoists loads out of loops, caches fields in registers, eliminates “redundant” reads and reorders independent
    statements.
  </>,
  <>
    <strong>The CPU:</strong> out-of-order and speculative execution.
  </>,
  <>
    <strong>The memory hierarchy:</strong> store buffers and per-core caches, so a write can be visible to the writing core long before any other core can
    see it.
  </>,
];

export const VISIBILITY_CAUSES = [
  <>
    <strong>Register/JIT caching:</strong> the compiler may keep a field in a CPU register for the duration of a loop and never re-read memory. This is
    the dominant cause in practice, and it is why the bug appears only after the JIT compiles the method, often thousands of iterations in.
  </>,
  <>
    <strong>Store buffers:</strong> a core’s write goes into its own store buffer first. It is visible to that core immediately, and to other cores only
    when it drains.
  </>,
  <>
    <strong>Per-core caches:</strong> the line holding your field may be exclusive to one core’s cache. (On cache-coherent hardware the caches themselves
    rarely hide a write for long; registers and store buffers are the bigger culprits. The JMM is written so it doesn’t depend on which layer is
    responsible.)
  </>,
];

export const ORDERING_CAUSES = [
  <>Compiler/JIT reordering of independent statements.</>,
  <>Out-of-order and speculative execution in the CPU.</>,
  <>Store buffers draining out of order, and loads being satisfied early.</>,
];

export const NOTEPAD_ANALOGY: AnalogyItem[] = [
  { analogy: "Your private notepad", stands_for: "a register, store buffer or per-core cache" },
  { analogy: "The shared filing cabinet", stands_for: "memory as other threads see it" },
  { analogy: "You’ve genuinely written the note", stands_for: "the assignment completed, and your own thread reads the new value" },
  { analogy: "Nobody else can read it until it’s filed and they go and fetch it", stands_for: "until a volatile or lock write publishes it and the other thread performs the matching read" },
];

export const LETTER_ANALOGY: AnalogyItem[] = [
  { analogy: "You post two letters, A then B", stands_for: "two field writes in program order, say the constructor’s writes then the reference assignment" },
  { analogy: "The recipient may open B first", stands_for: "the other thread sees the reference before the fields" },
  { analogy: "The postal system reroutes freely", stands_for: "the JIT and CPU may reorder independent writes, and store buffers drain out of order" },
  { analogy: "One registered package the recipient must sign for", stands_for: "a happens-before edge, whose barrier forbids the reordering across it" },
];

export const OFFICE_ANALOGY: AnalogyItem[] = [
  { analogy: "Two people work in separate offices, each with a private notepad", stands_for: "a core’s store buffer and cache, plus fields the JIT is holding in registers" },
  { analogy: "One shared filing cabinet in the corridor", stands_for: "main memory, as other threads can observe it" },
  { analogy: "Writing on your own notepad: fast, but nobody else sees it", stands_for: "a plain, non-volatile field write, with no rule about when or whether it reaches memory" },
  { analogy: "I file my pages in the cabinet, and then you fetch them", stands_for: "a volatile write or monitor release, then a volatile read or acquire of the same field or monitor: a happens-before edge" },
  { analogy: "If I file and you never fetch, or you fetch before I filed, you learn nothing", stands_for: "both writer and reader must synchronise: a synchronised setter with a plain getter is still a data race" },
  { analogy: "The edge covers everything on my notepad, not just the one page I filed", stands_for: "all writes made before the release, which is what makes the piggybacking pattern work" },
];

export const VISIBILITY_VS_ORDERING: DataTableRow[] = [
  { key: "question", cells: ["The question", "Does the other thread see it?", "In what order does it see it?"] },
  { key: "symptom", cells: ["Typical symptom", "A loop that never exits; a stale counter", "A half-built object; two threads both reading 0"] },
  { key: "cause", cells: ["Caused by", "Register caching, store buffers, per-core caches", "Compiler/JIT reordering, out-of-order execution"] },
  { key: "fix", cells: ["Fixed by", "volatile, a lock, final, atomics", "The same mechanisms: they also insert memory barriers"] },
];

export const HB_CONSEQUENCES = [
  <>
    It is a <strong>partial order</strong>: many pairs of actions are simply unordered, and for those the JMM promises nothing.
  </>,
  <>
    It is <strong>transitive</strong>: A hb B and B hb C ⟹ A hb C. Almost all real reasoning is chains of transitivity.
  </>,
  <>
    <strong>Reordering is still allowed:</strong> the JMM constrains what you can observe, not what the machine does. If a reordering is undetectable
    within the happens-before order, it is legal.
  </>,
  <>Two actions can be “later in wall-clock time” and still have no happens-before edge, which is how a thread reads a stale value written an hour ago.</>,
];

export const RULES: DataTableRow[] = [
  { key: "program", cells: ["Program order", "Within a single thread, each action happens-before every action later in program order"] },
  { key: "monitor", cells: ["Monitor lock", <>Releasing a monitor (exiting <code>synchronized</code>) happens-before any subsequent acquisition of that <strong>same</strong> monitor</>] },
  { key: "volatile", cells: ["Volatile", <>A write to a <code>volatile</code> field happens-before every subsequent read of that same field</>] },
  { key: "start", cells: ["Thread start", <><code>t.start()</code> happens-before every action in thread <code>t</code></>] },
  { key: "term", cells: ["Thread termination", <>Every action in <code>t</code> happens-before another thread returning from <code>t.join()</code> (or seeing <code>t.isAlive() == false</code>)</>] },
  { key: "interrupt", cells: ["Interruption", <><code>t.interrupt()</code> happens-before <code>t</code> detecting the interrupt (<code>InterruptedException</code> or <code>isInterrupted()</code>)</>] },
  { key: "init", cells: ["Class initialisation", "A class’s static initialiser completes before any thread can use the class: the JVM holds an internal init lock"] },
  { key: "finalizer", cells: ["Finalizer", "The end of an object’s constructor happens-before the start of its finalizer (finalizers are deprecated, so this is trivia)"] },
  { key: "trans", cells: ["Transitivity", "A hb B and B hb C ⟹ A hb C"] },
];

export const LIBRARY_EDGES = [
  <>
    <code>Lock.unlock()</code> → a later <code>lock()</code>
  </>,
  <>
    <code>queue.put()</code> → a later <code>take()</code> on the same <code>BlockingQueue</code>
  </>,
  <>
    <code>latch.countDown()</code> → a returning <code>latch.await()</code>
  </>,
  <>
    <code>semaphore.release()</code> → a later <code>acquire()</code>
  </>,
  <>
    <code>executor.submit(task)</code> → the task starting; the task finishing → <code>future.get()</code> returning
  </>,
  <>
    Any <code>Atomic*</code>/<code>VarHandle</code> volatile-mode write → a later read
  </>,
  <>
    <code>CompletableFuture</code> completion → its dependent stages
  </>,
];

export const MISCONCEPTIONS: DataTableRow[] = [
  { key: "time", cells: [<>“Happens-before means it happened earlier in time”</>, "It’s a visibility/ordering guarantee. Unordered actions can be far apart in time and still invisible to each other."] },
  { key: "count", cells: [<>“<code>volatile</code> makes <code>count++</code> thread-safe”</>, "It’s a read-modify-write; volatile gives visibility, not atomicity."] },
  { key: "mutex", cells: [<>“<code>synchronized</code> is just mutual exclusion”</>, "It’s also a memory barrier, and that is half its value."] },
  { key: "writer", cells: ["“Only the writer needs to synchronise”", <><strong>Both</strong> sides need the edge. A synchronised setter with an unsynchronised getter is still a data race.</>] },
  { key: "laptop", cells: ["“It works on my machine, so it’s correct”", "x86 is strongly ordered and hides most of these bugs; the same code breaks on ARM (Apple Silicon, Graviton)."] },
  { key: "sleep", cells: [<>“<code>Thread.sleep()</code>/<code>yield()</code> flush memory”</>, "Neither creates any happens-before edge."] },
  { key: "once", cells: ["“A single write and many reads is safe”", <>Only with <code>volatile</code>, <code>final</code> or a lock; otherwise readers may never see it.</>] },
  { key: "final", cells: ["“All fields final means immutable”", <>Also requires no escaping <code>this</code> and deep immutability (a <code>final List</code> field can still be mutated).</>] },
  { key: "tested", cells: ["“Testing proved there’s no race”", "A data race can stay hidden for years and appear after a JIT or hardware change. Absence of failures proves nothing."] },
];

export const SAFE = "Strongest simple choice";
export const ALT = "Or, when";
export const DECIDE_OPTIONS = [SAFE, ALT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Publishing a single flag one thread sets and others poll",
    answers: { [SAFE]: "volatile: the cheapest correct edge.", [ALT]: "A lock, once you also read-modify-write it." },
    examples: { [SAFE]: "A shuttingDown flag read by worker loops.", [ALT]: "if (!draining) { draining = true; flush() }" },
  },
  {
    question: "Publishing a fully built object once",
    answers: { [SAFE]: "A final field or the static holder idiom: no synchronisation needed at all.", [ALT]: "volatile or AtomicReference when it is replaced later." },
    examples: { [SAFE]: "An immutable record of loaded reference data.", [ALT]: "A config object hot-reloaded at runtime." },
  },
  {
    question: "Protecting several mutable fields",
    answers: { [SAFE]: "synchronized: one edge covers all of them.", [ALT]: "ReentrantLock if you need a timeout or conditions." },
    examples: { [SAFE]: "Debiting one balance and crediting another.", [ALT]: "A bounded buffer with not-full and not-empty conditions." },
  },
  {
    question: "Handing work to another thread",
    answers: { [SAFE]: "A BlockingQueue or executor submit: the edge is built in.", [ALT]: "Manual wait/notify plus a shared field." },
    examples: { [SAFE]: "A producer thread feeding N consumers.", [ALT]: "Legacy code predating java.util.concurrent." },
  },
  {
    question: "Waiting for completion",
    answers: { [SAFE]: "Future.get(), join() or CountDownLatch.await(): all carry edges.", [ALT]: "Polling a volatile “done” flag." },
    examples: { [SAFE]: "Warm 3 caches, then start serving.", [ALT]: "A progress flag on a long-running import." },
  },
  {
    question: "Publishing many plain fields cheaply",
    answers: { [SAFE]: "Piggyback: write the fields, then one volatile write; the reader reads the volatile first.", [ALT]: "Make every field volatile (needless cost, easy to get wrong)." },
    examples: { [SAFE]: "An immutable-after-init parser table.", [ALT]: "Rarely the right answer." },
  },
  {
    question: "Reading a 64-bit counter written by another thread",
    answers: { [SAFE]: "volatile long or AtomicLong: atomic and visible.", [ALT]: "A plain long, which may tear into two halves." },
    examples: { [SAFE]: "A byte-count metric read by a monitoring thread.", [ALT]: "Never, in concurrent code." },
  },
];

export const VERIFYING = [
  <>
    <strong><code>jcstress</code></strong> (OpenJDK’s concurrency stress harness) exists specifically to expose JMM violations by running billions of
    interleavings and recording the observed outcomes. It is the real-hardware version of what the simulator above enumerates.
  </>,
  <>
    <strong>Run on weakly-ordered hardware</strong> (ARM: Apple Silicon, AWS Graviton). Bugs invisible on x86 surface there.
  </>,
  <>
    <strong>Read the JIT’s assumptions, not just the source:</strong> a field read in a loop is the classic hoisting candidate.
  </>,
  <>
    <strong><code>VarHandle</code></strong> (Java 9+) exposes the intermediate access modes (plain, opaque, acquire/release, volatile) for when full{" "}
    <code>volatile</code> is more ordering than you need. Powerful and very easy to get wrong; the JDK itself is the main audience.
  </>,
];

export const TAKEAWAYS = [
  <>
    <strong>The compiler, JIT, CPU and caches all reorder freely;</strong> they only promise to preserve single-threaded results. The JMM exists to define
    what threads see of each other, portably across x86 and ARM.
  </>,
  <>
    <strong>Happens-before is a visibility and ordering guarantee, not a statement about time;</strong> it is a partial order, and nearly all reasoning
    with it is transitivity.
  </>,
  <>
    <strong>The edges come from a short, closed list:</strong> program order, monitor release → acquire, volatile write → read, <code>start()</code>,{" "}
    <code>join()</code>, interruption, class init, plus the <code>final</code>-field freeze for safe publication.
  </>,
  <>
    <strong>A synchronisation action publishes everything written before it,</strong> which is why piggybacking plain fields behind one volatile write
    works, and why every <code>java.util.concurrent</code> handoff gives visibility for free.
  </>,
  <>
    <strong>Both sides need the edge:</strong> a synchronised writer with an unsynchronised reader is still a data race.
  </>,
  <>
    <strong>Data-race-free programs behave as if sequentially consistent;</strong> racy programs have no guarantees, and the classic symptom is a hoisted
    flag check that loops forever.
  </>,
  <>
    <strong>Non-volatile <code>long</code>/<code>double</code> may be read as two halves:</strong> the one place Java allows tearing.
  </>,
  <>
    <strong>Safe publication has four core correct forms:</strong> static-holder/class-init, <code>volatile</code>/<code>AtomicReference</code>,{" "}
    <code>final</code> with no escaping <code>this</code>, or a lock on both sides.
  </>,
];
