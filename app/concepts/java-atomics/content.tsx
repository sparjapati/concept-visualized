/** Text and data for the Atomics and CAS page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const CHAIN: FlowStep[] = [
  { label: "Lock per counter", detail: "blocks, parks" },
  { label: "CAS loop", detail: "Atomic*, Java 5", tone: "primary" },
  { label: "Stamped reference", detail: "fixes ABA, Java 5", tone: "primary" },
  { label: "LongAdder", detail: "striped cells, Java 8", tone: "primary" },
  { label: "VarHandle", detail: "CAS on any field, Java 9", tone: "primary" },
];

export const TALLY_ANALOGY: AnalogyItem[] = [
  { analogy: "A whiteboard by the door shows how many visitors have come in today", stands_for: "the shared counter" },
  {
    analogy: "Two ushers each glance at it (17), work out 18 in their heads, and both write 18",
    stands_for: "read → compute → write from two threads: a lost update, with or without volatile",
  },
  {
    analogy: "Locking the board in a cupboard with one key, so an usher with a visitor waits on a bench until the key comes back",
    stands_for: "synchronized: correct, but a waiting thread parks and has to be woken",
  },
  {
    analogy: "Instead, an usher writes 18 only if the board still says 17; if it doesn’t, they look again and redo the sum",
    stands_for: "compare-and-set and its retry loop: nobody waits, but a loser repeats its work",
  },
  {
    analogy: "On a busy day every usher keeps a tally on their own clipboard, and the manager adds the clipboards up at closing",
    stands_for: "LongAdder: one cell per contending thread, and sum() adds base and cells",
  },
  {
    analogy: "While the manager walks from clipboard to clipboard, ushers keep adding marks to the ones already counted",
    stands_for: "sum() is not an atomic snapshot",
  },
];

export const VOLATILE_PLUS_CODE = `@Volatile var count = 0

fun hit() {
    count++        // still three steps: read count, add 1, write count
}                  // volatile makes each step visible, not the three indivisible`;

export const CAS_LOOP_CODE = `val count = AtomicLong()

// What incrementAndGet() means, written as a CAS loop
fun increment(): Long {
    while (true) {
        val v = count.get()                     // 1. read
        val next = v + 1                        // 2. compute (on your own copy)
        if (count.compareAndSet(v, next)) {     // 3. CAS: only if it's still v
            return next
        }                                       // 4. someone else won: go round
    }
}

// In practice use the built-in: one call, no loop to get wrong
count.incrementAndGet()`;

export const CLASSES_CODE = `val requests = AtomicLong()
requests.incrementAndGet()                              // returns the new value
requests.getAndAdd(10)                                  // returns the old value

val maxSeen = AtomicLong(Long.MIN_VALUE)
maxSeen.accumulateAndGet(latencyMs) { cur, x -> maxOf(cur, x) }   // side-effect-free!

val started = AtomicBoolean(false)
if (started.compareAndSet(false, true)) startBackgroundJob()      // exactly once

val config = AtomicReference(Config.load())
config.updateAndGet { it.copy(timeoutMs = 500) }        // may run more than once

val hits = AtomicLongArray(24)                           // one counter per hour
hits.incrementAndGet(hourOfDay)`;

export const UPDATER_CODE = `// Java: a field updater names a volatile field by string, checked against the caller's
// access by reflection, so it's shown in Java (a private Kotlin property's backing field
// isn't accessible from a companion object, which is a separate class).
class Node {
    volatile int refCount = 1;   // a plain field: no extra AtomicInteger object per node
    private static final AtomicIntegerFieldUpdater<Node> REF_COUNT =
        AtomicIntegerFieldUpdater.newUpdater(Node.class, "refCount");

    boolean retain() {
        for (;;) {
            int c = refCount;
            if (c == 0) return false;                         // already released
            if (REF_COUNT.compareAndSet(this, c, c + 1)) return true;
        }
    }
}`;

export const SIDE_EFFECT_CODE = `// WRONG: the function can run several times under contention
val total = AtomicLong()
total.updateAndGet { cur ->
    metrics.increment("updates")    // counted once per attempt, not once per update
    cur + amount
}

// RIGHT: the function only computes; side effects go after it returns
val updated = total.addAndGet(amount)
metrics.increment("updates")`;

export const ABA_CODE = `class Stack<T> {
    private class Node<T>(val value: T, var next: Node<T>?)
    private val top = AtomicStampedReference<Node<T>?>(null, 0)

    fun push(value: T) {
        val node = Node(value, null)
        val stamp = IntArray(1)
        while (true) {
            val cur = top.get(stamp)                  // reads reference and stamp together
            node.next = cur
            if (top.compareAndSet(cur, node, stamp[0], stamp[0] + 1)) return
        }
    }

    fun pop(): T? {
        val stamp = IntArray(1)
        while (true) {
            val cur = top.get(stamp) ?: return null
            if (top.compareAndSet(cur, cur.next, stamp[0], stamp[0] + 1)) return cur.value
        }                                             // a changed stamp fails the CAS,
    }                                                 // even if the same node is back on top
}`;

export const ADDER_CODE = `val pageViews = LongAdder()
pageViews.increment()                  // called from every request thread
val shown = pageViews.sum()            // for a dashboard: fine if it's a moment stale

// A frequency map that scales (the LongAdder javadoc's own example)
val freqs = ConcurrentHashMap<String, LongAdder>()
freqs.computeIfAbsent(word) { LongAdder() }.increment()

// LongAccumulator: any associative, commutative, side-effect-free function
val maxLatency = LongAccumulator({ a, b -> maxOf(a, b) }, Long.MIN_VALUE)
maxLatency.accumulate(latencyMs)`;

export const VARHANDLE_CODE = `// Java: VarHandle's access methods are signature-polymorphic, a javac feature, so this is Java.
class Connection {
    private volatile int state = OPEN;
    private static final VarHandle STATE;
    static {
        try {
            STATE = MethodHandles.lookup().findVarHandle(Connection.class, "state", int.class);
        } catch (ReflectiveOperationException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    boolean close() {
        return STATE.compareAndSet(this, OPEN, CLOSED);   // CAS on the field itself
    }

    int peek() {
        return (int) STATE.getAcquire(this);              // weaker than a volatile read
    }
}`;

export const MULTI_VAR_CODE = `// BROKEN: each call is atomic, the pair is not
val low = AtomicInteger(0)
val high = AtomicInteger(10)
fun setLow(v: Int) {
    if (v <= high.get()) low.set(v)     // another thread can lower high in between
}

// FIX: one immutable object, swapped by one CAS
data class Range(val low: Int, val high: Int)
val range = AtomicReference(Range(0, 10))
fun setLow(v: Int) {
    range.updateAndGet { r ->
        require(v <= r.high) { "low > high" }   // throws: nothing is written
        r.copy(low = v)
    }
}`;

export const CLASS_ROWS: DataTableRow[] = [
  {
    key: "scalar",
    cells: [
      <code key="c">AtomicInteger, AtomicLong, AtomicBoolean, AtomicReference</code>,
      "1.5",
      "One variable each. Counters, flags, sequence numbers, a reference to an immutable object.",
    ],
  },
  {
    key: "arrays",
    cells: [
      <code key="c">AtomicIntegerArray, AtomicLongArray, AtomicReferenceArray</code>,
      "1.5",
      "Atomic operations on each element, with volatile semantics per element (a plain array’s elements can’t be volatile).",
    ],
  },
  {
    key: "updaters",
    cells: [
      <code key="c">AtomicIntegerFieldUpdater, AtomicLongFieldUpdater, AtomicReferenceFieldUpdater</code>,
      "1.5",
      "CAS on a named volatile field of many objects, without an Atomic object per instance. Reflection-based; the javadoc says they “predate the introduction of VarHandle, and are of more limited use”.",
    ],
  },
  {
    key: "refs",
    cells: [
      <code key="c">AtomicStampedReference, AtomicMarkableReference</code>,
      "1.5",
      "A reference plus an int stamp, or plus one boolean mark, compared and set together. The ABA fix below.",
    ],
  },
  {
    key: "adders",
    cells: [
      <code key="c">LongAdder, LongAccumulator, DoubleAdder, DoubleAccumulator</code>,
      "1.8",
      "A sum or running value spread over several cells to survive contention. Not for compareAndSet.",
    ],
  },
];

export const METHOD_ROWS: DataTableRow[] = [
  {
    key: "get-set",
    cells: [<code key="c">get() / set(v)</code>, "1.5", "A volatile read / volatile write (VarHandle.getVolatile / setVolatile)."],
  },
  {
    key: "inc",
    cells: [
      <code key="c">incrementAndGet(), getAndIncrement(), addAndGet(d), getAndAdd(d)</code>,
      "1.5",
      "Atomic add; the name says whether you get the new or the old value. Memory effects of VarHandle.getAndAdd.",
    ],
  },
  {
    key: "cas",
    cells: [
      <code key="c">compareAndSet(expected, new)</code>,
      "1.5",
      "Sets only if the current value == expected; returns whether it did. False means another thread changed it.",
    ],
  },
  {
    key: "cae",
    cells: [
      <code key="c">compareAndExchange(expected, new)</code>,
      "9",
      "Like compareAndSet, but returns the value it found (the “witness”), so a retry loop doesn’t need a separate get().",
    ],
  },
  {
    key: "update",
    cells: [
      <code key="c">updateAndGet(f), getAndUpdate(f), accumulateAndGet(x, f), getAndAccumulate(x, f)</code>,
      "1.8",
      "The CAS loop written for you. The javadoc: “The function should be side-effect-free, since it may be re-applied when attempted updates fail due to contention among threads.”",
    ],
  },
  {
    key: "lazy",
    cells: [
      <code key="c">lazySet(v) / setRelease(v)</code>,
      "1.6 / 9",
      "A release write: cheaper than set(); earlier reads and writes can’t move after it, but later ones may move ahead of it. Both now have the memory effects of VarHandle.setRelease.",
    ],
  },
  {
    key: "weak",
    cells: [
      <code key="c">weakCompareAndSetPlain / Volatile / Acquire / Release</code>,
      "9",
      "May fail spuriously even when the value matches, so only use them inside a retry loop. The suffix names the memory effects.",
    ],
  },
  {
    key: "weak-old",
    cells: [
      <code key="c">weakCompareAndSet(expected, new)</code>,
      "deprecated in 9",
      "Has plain memory effects although its name suggests volatile ones; the javadoc recommends weakCompareAndSetPlain instead.",
    ],
  },
  {
    key: "plain",
    cells: [
      <code key="c">getPlain / setPlain, getOpaque / setOpaque, getAcquire</code>,
      "9",
      "The weaker VarHandle access modes, below.",
    ],
  },
];

export const ACCESS_MODES: DataTableRow[] = [
  {
    key: "plain",
    cells: ["Plain", <code key="c">get, set</code>, "Like a normal field: no ordering for other threads; bitwise atomic only for references and values of 32 bits or less."],
  },
  {
    key: "opaque",
    cells: ["Opaque", <code key="c">getOpaque, setOpaque</code>, "Bitwise atomic, and coherently ordered for accesses to the same variable; says nothing about other variables."],
  },
  {
    key: "acq-rel",
    cells: [
      "Acquire / Release",
      <code key="c">getAcquire, setRelease</code>,
      "An acquire read and what follows it are ordered after a matching release write and what came before it: enough to publish an object.",
    ],
  },
  {
    key: "volatile",
    cells: ["Volatile", <code key="c">getVolatile, setVolatile, compareAndSet</code>, "Acquire and release, plus a total order over all volatile operations. What Atomic* get(), set() and compareAndSet() use."],
  },
];

export const DECIDE_OPTIONS = ["volatile", "AtomicX", "LongAdder", "synchronized / Lock", "AtomicReference to an immutable snapshot", "Concurrent collection"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "One variable or several?",
    answers: {
      volatile: "One, written by one thread (or set without reading it first).",
      AtomicX: "One, updated by many threads with read-modify-write.",
      LongAdder: "One sum, added to by many threads.",
      "synchronized / Lock": "Several, with an invariant between them.",
      "AtomicReference to an immutable snapshot": "Several, bundled into one immutable object.",
      "Concurrent collection": "A whole map, queue or set.",
    },
    examples: {
      volatile: "A shutdown flag set by an admin endpoint and polled by workers.",
      AtomicX: "An order-number generator shared by every checkout thread.",
      LongAdder: "Total bytes sent, added to by every connection thread.",
      "synchronized / Lock": "A bank transfer: debit one balance and credit another.",
      "AtomicReference to an immutable snapshot": "A rate-limit config (limit, window, burst) reloaded at runtime.",
      "Concurrent collection": "A session cache keyed by session id.",
    },
  },
  {
    question: "Read-heavy or write-heavy counter?",
    answers: {
      volatile: "Not a counter tool: count++ on it loses updates.",
      AtomicX: "Fine for both at low to moderate write contention; reads are a single volatile read.",
      LongAdder: "Write-heavy: increments scale; each read walks every cell.",
      "synchronized / Lock": "Works, but every increment takes the lock and contention parks threads.",
      "AtomicReference to an immutable snapshot": "Overkill for one number.",
      "Concurrent collection": "A counter per key: ConcurrentHashMap<K, LongAdder>.",
    },
    examples: {
      volatile: "A “last heartbeat at” timestamp written by one thread, read by a monitor.",
      AtomicX: "Active-connection count, checked on every request against a limit.",
      LongAdder: "Request counter for a metrics endpoint scraped every 15 s.",
      "synchronized / Lock": "A counter updated alongside a list in the same critical section anyway.",
      "AtomicReference to an immutable snapshot": "A stats object (count, sum, max) published once a second.",
      "Concurrent collection": "Hits per URL path.",
    },
  },
  {
    question: "Need an exact compare-and-set?",
    answers: {
      volatile: "No CAS at all.",
      AtomicX: "Yes: compareAndSet, compareAndExchange.",
      LongAdder: "No: it has no compareAndSet, and sum() isn’t exact under updates.",
      "synchronized / Lock": "Any check-then-act you like, inside the lock.",
      "AtomicReference to an immutable snapshot": "Yes, on the whole snapshot (by reference identity).",
      "Concurrent collection": "Per key: putIfAbsent, replace(k, old, new), compute.",
    },
    examples: {
      volatile: "A config flag where the last writer simply wins.",
      AtomicX: "A job claimed once: state.compareAndSet(PENDING, RUNNING).",
      LongAdder: "Not for “issue ticket #n exactly once”: use AtomicLong.",
      "synchronized / Lock": "Reserve a seat only if the seat and the customer’s quota both allow it.",
      "AtomicReference to an immutable snapshot": "Swap in a new routing table only if nobody else swapped one since you read it.",
      "Concurrent collection": "Register a user name only if it’s free: putIfAbsent.",
    },
  },
  {
    question: "Need a consistent snapshot?",
    answers: {
      volatile: "Of one value only.",
      AtomicX: "Of one value only.",
      LongAdder: "No: sum() is “NOT an atomic snapshot”.",
      "synchronized / Lock": "Yes, if readers take the same lock.",
      "AtomicReference to an immutable snapshot": "Yes: one read gives a whole immutable object.",
      "Concurrent collection": "Per operation; iterators are weakly consistent, not snapshots.",
    },
    examples: {
      volatile: "Read the current log level.",
      AtomicX: "Read the next sequence number.",
      LongAdder: "A dashboard total that may be a few increments behind.",
      "synchronized / Lock": "An account statement whose balance matches its transaction list.",
      "AtomicReference to an immutable snapshot": "A pricing table read once per request, never half-updated.",
      "Concurrent collection": "Listing active sessions for an admin page, where slight staleness is fine.",
    },
  },
  {
    question: "High write contention?",
    answers: {
      volatile: "Fine for writes that don’t read first.",
      AtomicX: "CAS failures and retries pile up; throughput stops growing.",
      LongAdder: "Built for it: contended threads move to separate cells.",
      "synchronized / Lock": "Threads park and wake, each a context switch.",
      "AtomicReference to an immutable snapshot": "Every update copies and CASes one reference: fine for rare writes, bad for hot ones.",
      "Concurrent collection": "Spreads contention across bins or nodes.",
    },
    examples: {
      volatile: "A “latest price” published by one feed thread.",
      AtomicX: "A modest service’s request id generator: fine; a 64-core ingest hot loop: not.",
      LongAdder: "Per-event counters in a high-throughput message broker.",
      "synchronized / Lock": "A shared object whose updates are rare and long.",
      "AtomicReference to an immutable snapshot": "Feature flags changed a few times a day, read millions of times.",
      "Concurrent collection": "Many threads updating different keys of a cache.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Assuming @Volatile (or volatile) makes count++ atomic",
    consequence: "It is still read, add, write. Updates get lost exactly as with a plain field: pick the sim’s volatile mode.",
  },
  {
    mistake: "get() then set() instead of a CAS method",
    consequence:
      "if (x.get() == 0) x.set(1) is a check-then-act: two threads can both see 0. Use compareAndSet(0, 1), or incrementAndGet / updateAndGet.",
  },
  {
    mistake: "Check-then-act across two atomics",
    consequence:
      "Each call is atomic, the pair isn’t: another thread acts between them. Put both values in one immutable object behind one AtomicReference, or use a lock.",
  },
  {
    mistake: "Side effects in updateAndGet / accumulateAndGet’s function",
    consequence: "The function may run once per failed attempt: a log line, a metric or a remote call happens several times. Compute only, act after.",
  },
  {
    mistake: "Treating LongAdder.sum() as an exact snapshot",
    consequence:
      "It adds base and cells one by one while updates continue. Fine for statistics; wrong for “give out ticket n” or a limit check. Use AtomicLong there.",
  },
  {
    mistake: "Hand-rolling a CAS loop where a built-in exists",
    consequence:
      "A loop that forgets to re-read, or does work outside the loop, is easy to get wrong. incrementAndGet, getAndAdd, updateAndGet and accumulateAndGet already are the loop (getAndAdd may compile to one atomic add instruction).",
  },
  {
    mistake: "Ignoring ABA in a structure that reuses nodes or values",
    consequence:
      "A CAS on a reference that went A → B → A succeeds as if nothing happened. With pooled nodes, or values that legitimately repeat (an int state, a small cached Integer), use AtomicStampedReference.",
  },
  {
    mistake: "Using an atomic as a map key or comparing two with equals",
    consequence: "The atomic classes don’t define equals or hashCode (the package docs call them poor choices for hash table keys): compare get() values.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A lock is a heavy tool for one number: a contended lock parks threads and every wake-up is a context switch. volatile is light but doesn’t make count++ atomic.",
  "Compare-and-set writes only if the value is still what you read, as one hardware instruction. Wrap it in read → compute → CAS → retry and nobody ever blocks: lock-free, but not wait-free.",
  "Use the built-in methods (incrementAndGet, compareAndSet, updateAndGet, accumulateAndGet). Their memory effects are those of volatile reads and writes. Keep update functions side-effect-free.",
  "ABA: a CAS can’t tell “unchanged” from “changed and changed back”. It matters when nodes are reused or values repeat; AtomicStampedReference adds a version stamp.",
  "Under heavy write contention CAS retries pile up on one cache line. LongAdder spreads updates over padded cells; its sum() is not an atomic snapshot and it uses more memory.",
  "VarHandle (Java 9) gives CAS and explicit memory modes on any field or array element, replacing sun.misc.Unsafe, whose memory-access methods are deprecated for removal since JDK 23.",
  "Atomics protect one variable. Several related variables need a lock or one immutable snapshot swapped by a single CAS; whole data structures need concurrent collections.",
];
