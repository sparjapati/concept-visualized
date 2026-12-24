/** Text and data for the Concurrent Collections page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const CHAIN: FlowStep[] = [
  { label: "HashMap / ArrayList", detail: "not thread-safe", tone: "failure" },
  { label: "Hashtable · synchronizedMap", detail: "Java 1.0 / 1.2: one lock" },
  { label: "ConcurrentHashMap", detail: "Java 5, redesigned in 8", tone: "primary" },
  { label: "CopyOnWriteArrayList", detail: "Java 5", tone: "primary" },
  { label: "Concurrent queues", detail: "Java 5 / 7", tone: "primary" },
  { label: "ConcurrentSkipListMap", detail: "Java 6", tone: "primary" },
  { label: "Immutable snapshot", detail: "List.of / Map.of, Java 9", tone: "success" },
];

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A tally sheet on a wall, where staff add a mark for each word they hear", stands_for: "a shared map of word counts" },
  { analogy: "Two clerks each read “cat: 4”, walk away, and both write “cat: 5”", stands_for: "get-then-put from two threads: a lost update" },
  { analogy: "Lock the whole room so only one clerk may be inside, even just to look", stands_for: "Hashtable / synchronizedMap: one lock for every read and write" },
  { analogy: "Clerks still read the sheet, leave the room, then come back to write", stands_for: "each call is locked, but the get and the put are separate calls" },
  { analogy: "Give each column of the sheet its own small padlock; reading needs no padlock", stands_for: "ConcurrentHashMap: a lock per bin (the bin's first node), lock-free reads" },
  { analogy: "A clerk who says “add one to cat” and the column's keeper does it in one go", stands_for: "merge / compute: the read and the write happen as one atomic call" },
  { analogy: "A printed notice board you replace with a fresh copy whenever it changes", stands_for: "CopyOnWriteArrayList: readers keep the old array, writers publish a new one" },
];

export const HASHMAP_RACE_CODE = `val counts = HashMap<String, Int>()          // shared by 4 threads: BROKEN

fun record(word: String) {
    counts[word] = (counts[word] ?: 0) + 1   // read, add, write: three steps
}`;

export const SYNC_ITERATE_CODE = `val m = Collections.synchronizedMap(HashMap<String, Int>())

m[w] = (m[w] ?: 0) + 1                  // still racy: two locked calls, not one

synchronized(m) { m[w] = (m[w] ?: 0) + 1 }   // correct: one lock around both

synchronized(m) {                       // the javadoc: iterate while holding the
    for ((k, v) in m) report(k, v)      // wrapper's lock, or behaviour is undefined
}`;

export const MERGE_CODE = `val counts = ConcurrentHashMap<String, Int>()

counts.merge(word, 1, Int::plus)                 // atomic: absent → 1, else old + 1

val users = ConcurrentHashMap<Long, User>()
users.computeIfAbsent(id) { loadUser(it) }       // loads once per key, others wait
users.putIfAbsent(id, guest)                     // returns the existing value, or null
users.compute(id) { _, u -> u?.copy(visits = u.visits + 1) }   // null result removes`;

export const ADDER_CODE = `// The javadoc's frequency map: one LongAdder per key, so hot keys don't contend
val freqs = ConcurrentHashMap<String, LongAdder>()
freqs.computeIfAbsent(word) { LongAdder() }.increment()`;

export const BULK_CODE = `val stock = ConcurrentHashMap<String, Long>()

// Bulk operations (Java 8): parallel on the common ForkJoinPool when the map's
// estimated size is at least the threshold; Long.MAX_VALUE means sequential.
val total = stock.reduceValuesToLong(1_000, { it }, 0L) { a, b -> a + b }
val empty = stock.search(1_000) { sku, qty -> if (qty == 0L) sku else null }
stock.forEach(Long.MAX_VALUE) { sku, qty -> println("$sku=$qty") }`;

export const LISTENER_CODE = `class PriceFeed {
    private val listeners = CopyOnWriteArrayList<(Price) -> Unit>()

    fun subscribe(l: (Price) -> Unit) = listeners.add(l)     // rare: copies the array
    fun unsubscribe(l: (Price) -> Unit) = listeners.remove(l)

    fun publish(p: Price) = listeners.forEach { it(p) }      // constant: no lock, no CME
}`;

export const QUEUE_CODE = `val events = ConcurrentLinkedQueue<Event>()     // unbounded, lock-free
events.offer(e)                                  // never blocks
val next: Event? = events.poll()                 // null when empty: no waiting

val jobs = LinkedTransferQueue<Job>()
jobs.transfer(job)       // waits until a consumer has received it
jobs.put(job)            // or just enqueue and go (unbounded: never blocks)`;

export const SKIPLIST_CODE = `val book = ConcurrentSkipListMap<Long, Order>()     // sorted by price, thread-safe

book[order.price] = order
val best = book.firstEntry()                         // lowest price
val near = book.subMap(990L, true, 1_010L, true)     // a live, weakly consistent view
val atOrBelow = book.floorKey(1_000L)`;

export const SNAPSHOT_CODE = `class FeatureFlags {
    private val current = AtomicReference(mapOf<String, Boolean>())   // immutable map

    fun isOn(flag: String) = current.get()[flag] == true     // no lock: never changes

    fun reload(fresh: Map<String, Boolean>) {
        current.set(java.util.Map.copyOf(fresh))             // Java 10: unmodifiable copy
    }

    fun toggle(flag: String) = current.updateAndGet { old ->  // copy, change, swap atomically
        java.util.Map.copyOf(old + (flag to !(old[flag] ?: false)))
    }
}`;

export const COMPOUND_OPS: DataTableRow[] = [
  { key: "pia", cells: [<code key="c">putIfAbsent(k, v)</code>, "Java 5 (ConcurrentMap)", "Put only if absent; returns the existing value or null. v is built even when unused."] },
  { key: "cia", cells: [<code key="c">computeIfAbsent(k, f)</code>, "Java 8", "Calls f at most once, only when absent. The javadoc: the whole call is atomic."] },
  { key: "cip", cells: [<code key="c">computeIfPresent(k, f)</code>, "Java 8", "Recompute only if present; null removes the entry."] },
  { key: "cmp", cells: [<code key="c">compute(k, f)</code>, "Java 8", "Recompute from the old value or null; null removes."] },
  { key: "mrg", cells: [<code key="c">merge(k, v, f)</code>, "Java 8", "v if absent, else f(old, v); null removes. The counter in one call."] },
  { key: "rpl", cells: [<><code>replace(k, old, new)</code>, <code>remove(k, v)</code></>, "Java 5 (ConcurrentMap)", "Conditional, compare-and-set style updates of one entry."] },
];

export const QUEUE_FAMILY: Term[] = [
  {
    term: "ConcurrentLinkedQueue (Java 5) and ConcurrentLinkedDeque (Java 7)",
    detail:
      "Unbounded, linked, no nulls. The queue's javadoc names its algorithm: a non-blocking one based on Michael and Scott's 1996 paper. offer() never blocks and poll() returns null when empty, so nothing ever waits. size() walks the whole queue and may be inaccurate under concurrent change.",
  },
  {
    term: "The BlockingQueue family (Java 5+)",
    detail:
      "ArrayBlockingQueue (bounded array), LinkedBlockingQueue (optionally bounded), PriorityBlockingQueue (unbounded, by priority), DelayQueue (released when a delay expires), SynchronousQueue (no capacity: a direct hand-off), LinkedBlockingDeque (Java 6). put() waits for room and take() for an item: that's coordination, covered on the coordinating threads page.",
  },
  {
    term: "LinkedTransferQueue (Java 7)",
    detail:
      "An unbounded TransferQueue: a BlockingQueue “in which producers may wait for consumers to receive elements”. transfer() waits until a consumer takes the item; put() just enqueues. Its source describes a dual queue built on a variation of the Michael & Scott lock-free algorithm.",
  },
];

const SYNC = "synchronizedMap";
const CHM = "ConcurrentHashMap";
const COW = "CopyOnWriteArrayList";
const CLQ = "ConcurrentLinkedQueue";
const BQ = "BlockingQueue";
const SKIP = "ConcurrentSkipListMap";
const IMM = "Immutable snapshot";
export const DECIDE_OPTIONS = [SYNC, CHM, COW, CLQ, BQ, SKIP, IMM];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What's the read/write ratio?",
    answers: {
      [SYNC]: "Low traffic either way: every call takes the same lock.",
      [CHM]: "Any mix: reads never lock, writes lock one bin.",
      [COW]: "Reads vastly outnumber writes; writes copy everything.",
      [CLQ]: "Many threads adding and removing at once.",
      [BQ]: "Producers and consumers at different speeds.",
      [SKIP]: "Any mix, at O(log n) per operation.",
      [IMM]: "Almost never written; rebuilt on change.",
    },
    examples: {
      [SYNC]: "A legacy admin tool's settings map touched a few times a minute.",
      [CHM]: "A session store hit by thousands of request threads.",
      [COW]: "The listeners on an event bus, subscribed at start-up.",
      [CLQ]: "Request threads dropping metrics events for a reporter to drain.",
      [BQ]: "Upload threads feeding a pool of thumbnail workers.",
      [SKIP]: "A live order book updated by many feed handlers.",
      [IMM]: "Feature flags reloaded every five minutes, read on every request.",
    },
  },
  {
    question: "Do you need ordering or sorting?",
    answers: {
      [SYNC]: "Whatever the wrapped map has (TreeMap: sorted, but one lock).",
      [CHM]: "No order at all.",
      [COW]: "List order, by index.",
      [CLQ]: "FIFO.",
      [BQ]: "FIFO, priority or delay order, by implementation.",
      [SKIP]: "Sorted by key, with range and nearest-key queries.",
      [IMM]: "List.of keeps order; Map.of's iteration order is unspecified.",
    },
    examples: {
      [SYNC]: "Collections.synchronizedSortedMap(TreeMap()) in an old report module.",
      [CHM]: "Lookup of connections by id.",
      [COW]: "Interceptors that must run in registration order.",
      [CLQ]: "Log lines handed to a writer in arrival order.",
      [BQ]: "A DelayQueue of retries, each released when its back-off expires.",
      [SKIP]: "A leaderboard: top 10, and who is just above me.",
      [IMM]: "A fixed list of supported currencies.",
    },
  },
  {
    question: "Producer-consumer, with consumers waiting for work?",
    answers: {
      [SYNC]: "No: you'd hand-write wait/notify.",
      [CHM]: "No: it's a map, not a hand-off.",
      [COW]: "No.",
      [CLQ]: "Hand-off without waiting: poll() returns null.",
      [BQ]: "Yes: take() waits, put() applies back-pressure when bounded.",
      [SKIP]: "No (use PriorityBlockingQueue for waiting by priority).",
      [IMM]: "No.",
    },
    examples: {
      [SYNC]: "Nothing modern: replace it with a queue.",
      [CHM]: "Not a fit: a map of pending jobs still needs a signal to workers.",
      [COW]: "Not a fit.",
      [CLQ]: "A game loop polling input events each frame, never blocking.",
      [BQ]: "An email sender: request threads put(), two workers take().",
      [SKIP]: "Not a fit: no blocking take().",
      [IMM]: "Not a fit.",
    },
  },
  {
    question: "Do you need atomic per-key updates?",
    answers: {
      [SYNC]: "Lock the wrapper around get+put (or its own merge, Java 8+).",
      [CHM]: "Yes: merge, compute, computeIfAbsent, putIfAbsent.",
      [COW]: "addIfAbsent() only; no keys.",
      [CLQ]: "No keys: each offer/poll is atomic on its own.",
      [BQ]: "No keys.",
      [SKIP]: "Yes: it's a ConcurrentMap too (putIfAbsent, compute, merge).",
      [IMM]: "Swap a whole new map with AtomicReference.updateAndGet.",
    },
    examples: {
      [SYNC]: "synchronized(m) { m[k] = (m[k] ?: 0) + 1 } in old code.",
      [CHM]: "Counting page views per URL with merge(url, 1, Int::plus).",
      [COW]: "Registering a listener only once with addIfAbsent.",
      [CLQ]: "Work items, each taken by exactly one poller.",
      [BQ]: "Jobs, each taken by exactly one worker.",
      [SKIP]: "Per-price volume in an order book via merge.",
      [IMM]: "Toggling one flag: copy, change, swap.",
    },
  },
  {
    question: "Do you need a consistent snapshot to iterate?",
    answers: {
      [SYNC]: "Only while holding its lock, which stops every writer.",
      [CHM]: "No: weakly consistent, may or may not show concurrent changes.",
      [COW]: "Yes: each iterator holds the array as it was.",
      [CLQ]: "No: weakly consistent.",
      [BQ]: "No: weakly consistent (drainTo to take a batch).",
      [SKIP]: "No: weakly consistent.",
      [IMM]: "Yes: it never changes.",
    },
    examples: {
      [SYNC]: "Exporting a small map to CSV inside synchronized(m).",
      [CHM]: "A dashboard showing roughly how many sessions exist.",
      [COW]: "Notifying every listener even while one unsubscribes.",
      [CLQ]: "Peeking at a queue for a debug page.",
      [BQ]: "drainTo() a batch of 100 events for one bulk insert.",
      [SKIP]: "A rough top-of-book view refreshed every second.",
      [IMM]: "Serialising the whole routing table for a health endpoint.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Check-then-act on a ConcurrentHashMap: if (!m.containsKey(k)) m[k] = v, or m[k] = (m[k] ?: 0) + 1",
    consequence:
      "Every call is thread-safe, the pair isn't: another thread acts between them and an update is lost. Use putIfAbsent, computeIfAbsent or merge. Try the sim's CHM get+put.",
  },
  {
    mistake: "A slow or recursive function in compute / computeIfAbsent / merge",
    consequence:
      "It runs while the bin is locked, so other updates to that bin wait (the javadoc: keep it “short and simple”). Updating the same map from inside it is forbidden; computeIfAbsent may throw IllegalStateException on a detected recursive update. Do slow work (a remote call) outside, or store a future.",
  },
  {
    mistake: "Using size() or isEmpty() of a concurrent collection for control flow",
    consequence:
      "Under concurrent updates they're transient: the CHM javadoc says useful “for monitoring or estimation purposes, but not for program control”. The linked queues' size() even walks the whole queue. Use mappingCount() for a large CHM, and an atomic method for decisions.",
  },
  {
    mistake: "Iterating a synchronizedMap (or its keySet) without synchronized(map)",
    consequence:
      "Each next() isn't covered by the lock, so a writer can change the map mid-iteration: a ConcurrentModificationException if you're lucky, “non-deterministic behavior” per the javadoc if not. Lock the wrapper itself, not the view.",
  },
  {
    mistake: "CopyOnWriteArrayList for write-heavy or large data",
    consequence: "Every add, set or remove copies the whole array: O(n) per write and a burst of garbage. Fine for listener lists, terrible for a log buffer.",
  },
  {
    mistake: "Putting null into a ConcurrentHashMap, ConcurrentSkipListMap or concurrent queue",
    consequence: "NullPointerException. These use null to mean “absent”, so get() == null is unambiguous. Use Optional or a sentinel value if you must record “nothing”.",
  },
  {
    mistake: "Treating a weakly consistent iterator as a snapshot",
    consequence:
      "It returns each element present at its creation exactly once but may or may not show later changes, so totals and exports can mix old and new state. Copy into an immutable snapshot (Map.copyOf) or use copy-on-write when you need one consistent view.",
  },
  {
    mistake: "Expecting per-key atomicity to cover several keys",
    consequence:
      "Moving stock from one key to another with two merge calls can be seen half-done, and nothing makes the pair atomic. Multi-key invariants need an external lock (or one immutable value swapped atomically).",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A plain HashMap or ArrayList shared between writing threads loses updates and can corrupt itself; ConcurrentModificationException is a best-effort bug detector, not protection.",
  "Hashtable, Vector and the synchronized wrappers put one lock around every call: readers queue too, iteration needs manual locking, and get-then-put is still racy.",
  "ConcurrentHashMap reads without locking and, since Java 8, writes by CAS into an empty bin or under a lock on the bin's first node, so threads on different bins run in parallel.",
  "Thread-safe calls don't make a thread-safe sequence: use merge, compute, computeIfAbsent or putIfAbsent, and keep their functions short.",
  "Concurrent iterators are weakly consistent and size() is an estimate; nulls are rejected because null means “absent”.",
  "CopyOnWriteArrayList gives snapshot iteration for read-mostly lists like listeners, paid for with a full copy on every write.",
  "Queues: ConcurrentLinkedQueue to hand off without waiting, a BlockingQueue when consumers should wait. Sorted and concurrent: ConcurrentSkipListMap.",
  "Data that rarely changes needs no concurrent collection at all: build an immutable copy and publish it through a volatile field or AtomicReference.",
];
