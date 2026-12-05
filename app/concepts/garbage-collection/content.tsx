/** Text and data for the garbage collection page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const HOTEL_ANALOGY: AnalogyItem[] = [
  { analogy: "a hotel where your checkout time is written into the booking", stands_for: "RAII: cleanup tied to the end of a scope" },
  { analogy: "the moment your stay ends, housekeeping is called immediately, every time", stands_for: "the destructor, run deterministically when the scope ends" },
  { analogy: "doing your own laundry and having to switch the machine off yourself", stands_for: "raw new / delete" },
  { analogy: "forgetting, so the machine runs forever wasting resources", stands_for: "a memory leak" },
  { analogy: "switching off someone else’s machine mid-cycle and breaking their load", stands_for: "a dangling pointer or double free" },
];

export const BUILDING_ANALOGY: AnalogyItem[] = [
  { analogy: "a large apartment building", stands_for: "the heap" },
  { analogy: "each room", stands_for: "an object" },
  { analogy: "a cleaning service that periodically walks every room", stands_for: "the garbage collector" },
  { analogy: "“does anyone still hold a key to this room?”", stands_for: "is the object reachable from a GC root" },
  { analogy: "a room nobody holds a key to is cleaned out and handed to a new tenant", stands_for: "the memory is freed for new allocations" },
  { analogy: "two roommates who only hold keys to each other’s rooms are evicted once no one outside the pair holds a key", stands_for: "a reference cycle, collected because reachability (not a reference count) decides" },
  { analogy: "you don’t get to choose when the crew shows up", stands_for: "GC timing is non-deterministic" },
];

export const LIBRARY_ANALOGY: AnalogyItem[] = [
  { analogy: "a library that periodically re-shelves its whole collection to close the gaps left by removed books", stands_for: "compaction after a GC cycle" },
  { analogy: "a book’s contents and title never change", stands_for: "the object’s identity and field values persist" },
  { analogy: "but its shelf position does", stands_for: "its address changes" },
  { analogy: "the catalogue is rewritten to point at the new slots", stands_for: "the GC updates every reference" },
  { analogy: "your handwritten note “shelf 4, slot 12” is now wrong", stands_for: "a cached raw address is stale" },
  { analogy: "so you always look a book up by title in the catalogue", stands_for: "using a reference through the JVM, never a raw address" },
  { analogy: "with readers browsing during the re-shelving, a redirect slip is left at the old slot", stands_for: "ZGC’s load barrier / Shenandoah’s forwarding pointer" },
  { analogy: "and the reader’s own note is quietly corrected for next time", stands_for: "self-healing of the reference" },
];

export const CPP_CODE = `void process() {
    auto conn = std::make_unique<Connection>(); // heap-allocated
    conn->send(data);
} // conn's destructor runs here, deterministically, closing the connection: no GC involved`;

export const KOTLIN_CODE = `fun process() {
    val conn = Connection() // heap-allocated
    conn.send(data)
} // conn becomes unreachable here, but its memory is reclaimed whenever the GC next runs, not necessarily immediately`;

export const CLOSE_CODE = `// Memory is the collector's job; a file or socket needs deterministic release, so use try-with-resources
fun readFirstLine(path: String): String? =
    File(path).bufferedReader().use { it.readLine() } // closed when the block ends, even on an exception`;

export const CACHE_CODE = `object ReportCache {
    // a field of a singleton is a permanent GC root; nothing ever calls remove(): grows without bound
    val cache = HashMap<String, Report>()
}`;

export const INNER_CODE = `// Java-only syntax: in Java a nested class is an inner class by default; Kotlin's default is the safe one
class ReportGenerator {
    byte[] hugeBuffer = new byte[100_000_000];
    class Callback { void onDone() { /* ... */ } } // implicitly holds \`ReportGenerator.this\`
}
// handing a Callback instance to a long-lived registry keeps the 100MB buffer alive too`;

export const THREADLOCAL_CODE = `private val currentUser = ThreadLocal<User>()

fun handle(request: Request) {
    currentUser.set(request.user)
    try {
        process(request)
    } finally {
        currentUser.remove() // a pooled thread lives forever; without this the value does too
    }
}`;

export const MOVE_ROWS = [
  { key: "Serial / Parallel", cells: [<strong key="a">Serial / Parallel</strong>, "Copying young generation; mark-sweep-compact old generation"] },
  { key: "G1", cells: [<strong key="a">G1</strong>, "Region-based; every collection is an evacuation (copy survivors into fresh regions)"] },
  { key: "ZGC / Shenandoah", cells: [<strong key="a">ZGC / Shenandoah</strong>, "Relocate objects concurrently, while application threads keep running (ZGC is generational by default since Java 23)"] },
  { key: "CMS", cells: [<strong key="a">CMS</strong>, "Removed in Java 14. Non-compacting old generation: its fragmentation problem is precisely why it was replaced"] },
  { key: "Epsilon", cells: [<strong key="a">Epsilon</strong>, "Never collects, so never moves: a no-op collector for testing"] },
];

export const COLLECTOR_ROWS = [
  { key: "Serial", cells: [<strong key="a">Serial</strong>, "One thread, stop-the-world, generational", "Grow with the live set (single thread)", "High on tiny heaps", "Chosen on single-CPU or very small machines"] },
  { key: "Parallel", cells: [<strong key="a">Parallel</strong>, "Serial’s algorithm, many GC threads", "Shorter than Serial, still grow with the live set", "Highest", "Default before Java 9"] },
  { key: "G1", cells: [<strong key="a">G1</strong>, "Heap of regions; concurrent marking; evacuates the most-garbage regions within a pause goal", "Bounded by a goal (200 ms by default)", "Slightly below Parallel", "Default since Java 9 on server-class machines"] },
  { key: "ZGC", cells: [<strong key="a">ZGC</strong>, "Concurrent marking and relocation with load barriers", "About 1 ms or less, independent of heap size", "Lower, and needs spare heap headroom", "Production since Java 15; generational since Java 21"] },
  { key: "Shenandoah", cells: [<strong key="a">Shenandoah</strong>, "Concurrent evacuation with load-reference barriers", "About 1 ms or less", "Lower", "OpenJDK builds (not Oracle JDK), production since Java 15"] },
];

export const TLAB_NOTE = "Allocation is a bump of a pointer inside a thread-local allocation buffer (TLAB), a few instructions, rather than a free-list search like malloc.";

/* How to decide: GC or manual / RAII */
export const TRACING = "Tracing GC (Java)";
export const MANUAL = "Manual / RAII (C++)";
export const GC_OPTIONS = [TRACING, MANUAL];

export const GC_ROWS: DecisionRow[] = [
  {
    question: "Do you need deterministic, sub-millisecond-predictable resource release?",
    answers: { [TRACING]: "No: an occasional few-millisecond pause is fine", [MANUAL]: "Yes: release the instant a scope ends" },
    examples: {
      [TRACING]: "A typical e-commerce backend in Java, where an occasional few-millisecond GC pause is invisible against a 200 ms average request",
      [MANUAL]: "Pacemaker or flight-control firmware in C++, where a GC pause mid-loop could miss a hard real-time deadline",
    },
  },
  {
    question: "Is avoiding whole bug classes (use-after-free, double-free) worth more than fine-grained control?",
    answers: { [TRACING]: "Yes: remove the bug class by construction", [MANUAL]: "No: you want exact control over allocation" },
    examples: {
      [TRACING]: "A large enterprise Java codebase with hundreds of contributors, where use-after-free across that many hands would be a security nightmare",
      [MANUAL]: "A small, tightly reviewed C++ game engine core, where a few senior engineers want exact control over allocation patterns",
    },
  },
  {
    question: "Can the target environment afford a managed runtime’s memory and CPU overhead?",
    answers: { [TRACING]: "Yes: gigabytes of RAM", [MANUAL]: "No: kilobytes of RAM" },
    examples: {
      [TRACING]: "A cloud service on commodity servers with gigabytes of RAM, where the JVM’s overhead is a rounding error",
      [MANUAL]: "Firmware on a microcontroller with kilobytes of RAM (an IoT sensor), with no room for a JVM or GC metadata",
    },
  },
  {
    question: "Do your data structures form reference cycles that must be reclaimed automatically?",
    answers: { [TRACING]: "Yes: cycles are collected for free", [MANUAL]: "Only with care: break cycles with weak pointers" },
    examples: {
      [TRACING]: "A Java UI framework where widgets hold parent/child back-references: the collector reclaims them once nothing external points in",
      [MANUAL]: "A C++ graph using shared_ptr for a parent/child structure, which must use weak_ptr for the back-reference or the cycle leaks silently",
    },
  },
  {
    question: "Do you need precise, compiler-enforced cleanup of non-memory resources (files, sockets, locks)?",
    answers: { [TRACING]: "Not from the GC: add try-with-resources (use in Kotlin)", [MANUAL]: "Yes: the destructor does it at scope end" },
    examples: {
      [TRACING]: "Java can’t rely on GC timing for this, so it needs try-with-resources / AutoCloseable, an opt-in mini-RAII bolted on for exactly this reason",
      [MANUAL]: "A C++ std::lock_guard or std::ifstream: the destructor releases the lock or closes the file the instant the variable’s scope ends",
    },
  },
];

/* How to decide: which collector */
export const SERIAL_PARALLEL = "Serial / Parallel";
export const G1 = "G1";
export const ZGC = "ZGC / Shenandoah";
export const COLLECTOR_OPTIONS = [SERIAL_PARALLEL, G1, ZGC];

export const COLLECTOR_DECISION: DecisionRow[] = [
  {
    question: "Is raw throughput the goal, with pauses tolerated?",
    answers: { [SERIAL_PARALLEL]: "Yes: Parallel gives the most throughput", [G1]: "Throughput matters, but not above everything", [ZGC]: "No: trade some throughput for latency" },
    examples: {
      [SERIAL_PARALLEL]: "A nightly batch job that crunches a file and exits: total run time is all that counts",
      [G1]: "A web service where throughput matters but a 100 ms hiccup is acceptable",
      [ZGC]: "A trading or ad-bidding service where a throughput cut is a fair price for tail latency",
    },
  },
  {
    question: "What pause is acceptable at the 99.9th percentile?",
    answers: { [SERIAL_PARALLEL]: "Seconds are fine", [G1]: "Tens to a couple of hundred milliseconds", [ZGC]: "About a millisecond" },
    examples: {
      [SERIAL_PARALLEL]: "A CLI tool or build step that nobody times to the millisecond",
      [G1]: "A typical REST API with a 200 ms-plus latency budget",
      [ZGC]: "A live-video or game server that must not stutter",
    },
  },
  {
    question: "How big is the heap?",
    answers: { [SERIAL_PARALLEL]: "Small to modest", [G1]: "About 4 to 32 GB", [ZGC]: "Multi-gigabyte to terabyte" },
    examples: {
      [SERIAL_PARALLEL]: "A 256 MB container or a single-core VM, where Serial’s low overhead wins",
      [G1]: "A 16 GB service heap, G1’s sweet spot",
      [ZGC]: "A multi-hundred-GB in-memory index, where pauses must not grow with its size",
    },
  },
  {
    question: "Can you spend extra CPU and heap headroom?",
    answers: { [SERIAL_PARALLEL]: "No: packed and memory-limited", [G1]: "Moderately", [ZGC]: "Yes: spare cores and memory" },
    examples: {
      [SERIAL_PARALLEL]: "A tightly packed, memory-limited deployment",
      [G1]: "A moderately provisioned fleet",
      [ZGC]: "A latency-critical tier that is allowed spare cores and memory",
    },
  },
  {
    question: "Do you want to tune at all?",
    answers: { [SERIAL_PARALLEL]: "Little to tune: pick it and forget it", [G1]: "The default: start here and measure", [ZGC]: "Only after measuring that G1 pauses hurt" },
    examples: {
      [SERIAL_PARALLEL]: "A scheduled report generator that has run unchanged for years",
      [G1]: "A new microservice before anyone has load-test data",
      [ZGC]: "A service whose p99.9 latency graph shows GC-shaped spikes",
    },
  },
];

export const LEAKS: Pitfall[] = [
  {
    mistake: "A static collection that only grows",
    consequence:
      "A static List or Map used as an ad-hoc cache, with entries added but never removed. The static field is a permanent GC root, so every entry stays reachable forever. Use a bounded, evicting cache (an LRU LinkedHashMap, Caffeine) or a WeakHashMap if entries should vanish once nothing else references the key.",
  },
  {
    mistake: "Listeners or callbacks registered but never unregistered",
    consequence:
      "A long-lived publisher (an event bus, a Swing or Android component, an ApplicationListener list) holds its subscribers. A short-lived object registers itself and is never removed, so the reachable publisher keeps it, and everything it references, alive far past its intended life.",
  },
  {
    mistake: "ThreadLocal values never removed, especially in a thread pool",
    consequence:
      "Pooled threads are reused indefinitely. A ThreadLocal set during one task and never removed stays attached to that thread for its entire lifetime. Call remove() in a finally block when the task completes, the same fix as for ambient context in Spring.",
  },
  {
    mistake: "A non-static inner class handed to something long-lived",
    consequence:
      "A non-static inner class instance implicitly holds its enclosing instance, so a callback registered somewhere long-lived keeps the whole outer object, and a 100 MB buffer inside it, alive. Make the inner class static unless it needs the outer instance (in Kotlin a nested class is already static; the leak only appears with inner class).",
  },
  {
    mistake: "ClassLoader leaks on hot redeploy",
    consequence:
      "If anything outside a webapp’s classloader references an object it created (a JDBC driver left registered in DriverManager, a ThreadLocal on a shared pool thread, a static field in a JDK class), the entire classloader and every class and object it loaded becomes unreclaimable even after undeploy. Repeated redeploys end in OutOfMemoryError: Metaspace.",
  },
  {
    mistake: "(Historical) String.substring before Java 7u6",
    consequence:
      "Before that update a substring shared the original character array, so holding a tiny substring of a huge string kept the whole array alive. It copies now; worth knowing only if you meet code written for old JVMs.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>C++ frees by scope and ownership, decided at compile time; Java frees by reachability, decided at runtime.</strong> Neither
    is a technical impossibility in the other language: it is a design choice.
  </>,
  <>
    <strong>The collector marks everything reachable from the GC roots</strong> (stack variables, static fields, JNI references) and
    reclaims the rest, so reference cycles need no special handling, unlike <code>shared_ptr</code> counting.
  </>,
  <>
    <strong>Most objects die young,</strong> so the heap is split into Eden, survivor spaces and an old generation; minor collections
    cost what survives, not what was allocated.
  </>,
  <>
    <strong>Collectors move objects,</strong> which is why Java has no pointer arithmetic, stable addresses or raw references to store,
    and why a concurrent collector needs read barriers.
  </>,
  <>
    <strong>Collector choice trades pause against throughput and headroom.</strong> Keep G1 until measurement says otherwise; use
    ZGC or Shenandoah when pauses must stay near a millisecond on a big heap.
  </>,
  <>
    <strong>A Java “leak” is a reference you forgot to drop,</strong> not memory you forgot to free; files, sockets and locks still need
    explicit, scope-based cleanup.
  </>,
];
