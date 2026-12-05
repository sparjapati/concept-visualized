/** Text and data for the “Java Memory Management” page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "each employee’s own desk drawer, private to them", stands_for: "one thread’s stack" },
  { analogy: "one sheet in the drawer per task in progress, with that task’s notes on it", stands_for: "a stack frame, with its local variables" },
  { analogy: "finishing a task and clearing its sheet instantly, no cleanup crew involved", stands_for: "a method returning: its frame is popped" },
  { analogy: "a drawer that only holds so many sheets, overflowing when a task keeps spawning sub-tasks forever", stands_for: "the fixed stack size, and StackOverflowError" },
  { analogy: "the shared warehouse where the actual products sit", stands_for: "the heap, holding every object" },
  { analogy: "a requisition slip that lets you reach a product", stands_for: "a reference" },
  { analogy: "the warehouse not removing a product just because one drawer’s slip was cleared; only when nobody in the building holds a slip", stands_for: "garbage collection of unreachable objects" },
  { analogy: "a warehouse so full of products people still hold slips for that nothing more can be stored", stands_for: "OutOfMemoryError: Java heap space" },
  { analogy: "the company’s one shared policy binder: a single copy of “how does an Order work”", stands_for: "metaspace: class metadata, one copy per class" },
  { analogy: "a shared bulletin board of common stock phrases that everyone points to instead of handwriting their own", stands_for: "the string pool" },
  { analogy: "an employee insisting on a private handwritten copy anyway, at the cost of extra paper", stands_for: "new String(...), a separate heap object" },
];

export const PER_THREAD: DataTableRow[] = [
  { key: "pc", cells: ["PC (program counter) register", "The address of the JVM instruction this thread is currently executing."] },
  { key: "stack", cells: ["JVM stack", "A stack of frames, one per in-progress call on this thread. Each frame holds that method’s local-variable array and operand stack. Its size is fixed per thread (-Xss, 1 MB by default on 64-bit Linux), so runaway recursion hits a ceiling after roughly ten to twenty thousand simple frames."] },
  { key: "native", cells: ["Native method stack", "The equivalent of the JVM stack for native (non-Java, e.g. JNI) calls."] },
];

export const SHARED: DataTableRow[] = [
  { key: "heap", cells: ["Heap", "Every object and array created with new. Garbage collected, and divided into generations."] },
  { key: "meta", cells: ["Method area / metaspace", "Per-class data: the runtime constant pool, field and method metadata, method bytecode. (The spec also puts static variables here; the next section says where HotSpot really keeps their values.)"] },
  { key: "pool", cells: ["String pool", "A deduplicated cache of String objects. Lives inside the regular heap since Java 7."] },
];

export const LOCALS_CODE = `fun placeOrder() {
    val quantity = 3            // primitive: value lives directly in this stack frame
    val order = Order()         // reference "order" lives in this stack frame...
    order.quantity = quantity   // ...but the Order object itself lives on the heap
} // frame is popped here; \`quantity\` and the \`order\` reference vanish instantly.
  // The Order object on the heap survives until GC proves nothing reaches it.`;

export const OOPS_CODE = `encode:  narrow = (address - heapBase) >>> 3
decode:  address = heapBase + (narrow << 3)

reach:   2^32 slots × 8 bytes = 32 GB of heap addressable with 32-bit references

-Xmx31g   → compressed oops ON  → every reference 4 bytes
-Xmx33g   → compressed oops OFF → every reference 8 bytes`;

export const HEADER_TABLE: DataTableRow[] = [
  { key: "mark", cells: ["Mark word", "8 bytes", "8 bytes"] },
  { key: "klass", cells: ["Klass pointer", "4 bytes (with UseCompressedClassPointers)", "8 bytes"] },
  { key: "ref", cells: ["Each reference field / reference-array element", "4 bytes", "8 bytes"] },
  { key: "header", cells: ["Typical header", "12 bytes (padded to 16)", "16 bytes"] },
  { key: "compact", cells: ["With compact object headers (JDK 25, opt-in -XX:+UseCompactObjectHeaders, JEP 519)", "8 bytes", "8 bytes"] },
];

export const STRING_CODE = `val a = "hello"
val b = "hello"
val c = String("hello".toCharArray()) // Kotlin's stand-in for Java's new String("hello"): a fresh heap String

a === b          // true  - both point to the same pooled literal (=== is reference identity, Java's ==)
a === c          // false - c is a distinct object on the heap
a == c           // true  - Kotlin's == is equals(): same content, which is what actually matters almost always
a === c.intern() // true  - intern() returns the pooled instance`;

export const COOPS_CHECK = `java -Xlog:gc+heap+coops -version     # prints the heap range and the compressed-oops mode
# JOL (Java Object Layout) shows the per-object field layout and padding`;

export const PITFALLS: Pitfall[] = [
  { mistake: "Believing objects live on the stack", consequence: "Only references do. The object is always heap-allocated, barring invisible JIT escape-analysis optimisations (scalar replacement) you can’t rely on or control." },
  { mistake: "Treating every OutOfMemoryError as the same problem", consequence: "Unbounded recursion exhausts a thread’s stack (StackOverflowError). Too many reachable objects exhaust the heap (OutOfMemoryError: Java heap space). Too many generated classes exhaust metaspace (OutOfMemoryError: Metaspace). Three resources, three failures. Also worth recognising: GC overhead limit exceeded (the collector runs almost constantly yet recovers almost nothing) and unable to create native thread (the OS refuses another thread stack)." },
  { mistake: "Comparing strings with == (Kotlin: ===)", consequence: "Two literals match only because they share one pooled object. It breaks the moment either side is built with new String(...) or at run time (s1 + s2 allocates a fresh String). Use equals() (Kotlin’s ==) for content." },
  { mistake: "Assuming metaspace is fixed-size like PermGen was", consequence: "It grows automatically into native memory, bounded only if -XX:MaxMetaspaceSize is set. That ended the classic PermGen OOM from hot-redeploying app servers, but an unbounded classloader leak can still exhaust the machine’s memory." },
  { mistake: "Setting -Xmx just above 32 GB", consequence: "Compressed oops switch off and every reference doubles, so a 33 GB heap can hold less live data than a 31 GB one." },
];

export const TAKEAWAYS = [
  <>
    <strong>Stack for calls, heap for objects.</strong> A frame holds primitives by value and references as pointers; the object a reference
    points to is on the heap.
  </>,
  <>
    <strong>Returning pops the frame instantly,</strong> but the heap objects it referred to live on until nothing reachable points to them
    and the GC frees them.
  </>,
  <>
    <strong>Passing an object copies a reference,</strong> not the object, which is why a callee can change what the caller sees.
  </>,
  <>
    <strong>Two different errors:</strong> StackOverflowError is a thread’s stack running out (deep recursion); OutOfMemoryError is the heap
    (or metaspace) running out of reachable-object room.
  </>,
  <>
    <strong>Metaspace holds one copy of each class’s metadata,</strong> in native memory. Static field values are shared per class, are GC roots,
    and in HotSpot live in the class’s mirror object on the heap.
  </>,
  <>
    <strong>Stay under ~32 GB</strong> to keep references at 4 bytes, or go well past it (roughly 48 GB+) before the extra capacity pays off.
  </>,
  <>
    <strong>Literals are pooled; new String is not.</strong> Compare content with equals().
  </>,
];
