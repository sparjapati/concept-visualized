/** Text and data for the synchronized and Monitors page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const MUTEX_TERMS: Term[] = [
  {
    term: "Critical section",
    detail: "The stretch of code that touches shared state and must not interleave with another thread doing the same, e.g. read count, add one, write it back.",
  },
  {
    term: "Mutual exclusion",
    detail: "At most one thread is inside the critical section at a time. Everyone else who wants in waits.",
  },
  {
    term: "One owner, and only the owner releases",
    detail:
      "A mutex is held by a specific thread. Only that thread may unlock it: a monitorexit or wait() by a thread that doesn’t own the monitor throws IllegalMonitorStateException.",
  },
  {
    term: "Reentrancy and the hold count",
    detail:
      "The owner may lock the same mutex again without deadlocking itself. The lock counts how many times it was taken (the JVMS calls it the entry count) and is free only when every lock has been matched by an unlock.",
  },
  {
    term: "Fairness vs barging",
    detail:
      "A fair lock hands over in arrival order. A barging lock lets whichever thread asks at the right moment take it, even ahead of threads that have waited longer: more throughput, no ordering promise. Java’s monitors promise no order.",
  },
];

export const MUTEX_VS_SEMAPHORE: DataTableRow[] = [
  { key: "owner", cells: ["Owner", "Exactly one thread owns it", "No owner: just a count of permits (0 or 1)"] },
  {
    key: "release",
    cells: [
      "Who may release",
      "Only the owner (anyone else: IllegalMonitorStateException)",
      "Any thread: “there is no requirement that a thread that releases a permit must have acquired that permit”",
    ],
  },
  {
    key: "reentry",
    cells: ["Same thread takes it twice", "Fine: the hold count goes to 2", "It blocks itself: the only permit is already gone"],
  },
  {
    key: "extra",
    cells: ["Release more than you took", "Impossible: the count can’t go below 0 for the owner", "release() can raise the permits above 1, and it’s no longer binary"],
  },
  {
    key: "java",
    cells: ["In Java", <>synchronized, ReentrantLock</>, <>new Semaphore(1)</>],
  },
];

export const ROOM_ANALOGY: AnalogyItem[] = [
  { analogy: "A single-occupancy room with one key on a hook", stands_for: "an object and its one monitor" },
  { analogy: "The room itself, where the paperwork is", stands_for: "the critical section and the shared state it touches" },
  { analogy: "Taking the key and going in", stands_for: "monitorenter: the thread becomes the owner" },
  {
    analogy: "Inside, you open an inner door with the same key and tick a tally on the key tag, one mark per door",
    stands_for: "reentrancy: the owner locks it again and the hold count goes up",
  },
  { analogy: "People queuing in the corridor for the key", stands_for: "the entry set: threads BLOCKED on monitor entry" },
  {
    analogy: "When you hand the key back, whoever is nearest the hook grabs it, not necessarily the first in the queue",
    stands_for: "no fairness: a released monitor may go to any contender, even a newcomer (barging)",
  },
  {
    analogy: "You step out to a bench to wait for a delivery, leaving the key on the hook, and keep any other room keys in your pocket",
    stands_for: "wait(): the thread joins the wait set and releases only that monitor; other monitors it holds stay held",
  },
  {
    analogy: "The courier tells one person on the bench; they must rejoin the corridor queue for the key before going back in",
    stands_for: "notify(): the woken thread is BLOCKED until it re-acquires the monitor",
  },
];

export const SYNC_FORMS_CODE = `class Account {
    private val lock = Any()          // private: no outside code can lock it
    private var balance = 0L

    // A synchronized block: locks the object you name.
    fun deposit(amount: Long) = synchronized(lock) { balance += amount }

    // A synchronized method: locks \`this\` for the whole call.
    @Synchronized fun withdraw(amount: Long) { balance -= amount }
}`;

export const STATIC_SYNC_CODE = `class Registry {
    static synchronized void register(String name) { ... }   // locks Registry.class

    static void unregister(String name) {
        synchronized (Registry.class) { ... }                  // the same monitor
    }
}`;

export const LOCKED_OBJECT_ROWS: DataTableRow[] = [
  { key: "block", cells: [<>synchronized(x) {"{ … }"}</>, <>the object x refers to (NullPointerException if null)</>] },
  { key: "method", cells: [<>an instance method marked synchronized / @Synchronized</>, <>this</>] },
  { key: "static", cells: [<>a static synchronized method (Java)</>, <>the Class object, e.g. Registry.class</>] },
];

export const STRING_LOCK_CODE = `// Two files, two teams, no shared code...
class Printer { fun print() = synchronized("LOCK") { /* slow print job */ } }
class Mailer  { fun send()  = synchronized("LOCK") { /* send mail */ } }
// ...one monitor: string literals are interned, so both blocks lock the same String.

// The fix: a private object nobody else can reach.
class Mailer { private val lock = Any(); fun send() = synchronized(lock) { /* ... */ } }`;

export const WAIT_NESTED_CODE = `synchronized (lockA) {
    synchronized (lockB) {
        while (!ready) lockB.wait();   // gives up lockB (all its holds), keeps lockA
    }
}`;

export const JAVAP_CODE = `void increment();                 // synchronized (lock) { count++; }
     0: aload_0
     1: getfield      #7     // Field lock:Ljava/lang/Object;
     4: dup
     5: astore_1             // keep the locked object for the exits
     6: monitorenter         // take the monitor
     7: aload_0
     8: dup
     9: getfield      #13    // Field count:I
    12: iconst_1
    13: iadd
    14: putfield      #13    // Field count:I
    17: aload_1
    18: monitorexit          // normal exit
    19: goto          27
    22: astore_2             // any exception lands here...
    23: aload_1
    24: monitorexit          // ...releases the monitor...
    25: aload_2
    26: athrow               // ...and is rethrown
    27: return
  Exception table:
     from    to  target type
         7    19    22   any
        22    25    22   any

synchronized void incrementMethod();
  flags: (0x0020) ACC_SYNCHRONIZED   // no monitorenter/monitorexit in the body`;

export const MARK_TAG_ROWS: DataTableRow[] = [
  { key: "01", cells: ["01", "unlocked", "The normal header: identity hash (once computed) and GC age."] },
  {
    key: "00",
    cells: [
      "00",
      "fast-locked (lightweight locking, default since JDK 23)",
      "Header stays in place; the object is pushed on the owning thread’s lock stack. With legacy stack-locking (default up to JDK 22) 00 instead meant “the header is a pointer to a copy on the owner’s stack”.",
    ],
  },
  {
    key: "10",
    cells: [
      "10",
      "inflated monitor",
      "Points to an ObjectMonitor: owner, recursion count, entry list, wait set. (With -XX:+UseObjectMonitorTable, which compact headers turn on, the monitor is found through a side table instead and the header keeps its fields.)",
    ],
  },
  { key: "11", cells: ["11", "marked", "Used by the garbage collector, not by locking."] },
];

export const LOCKING_TIMELINE: DataTableRow[] = [
  { key: "pre15", cells: ["up to JDK 14", "Biased locking on by default; legacy stack-locking; ObjectMonitor on contention."] },
  { key: "15", cells: ["JDK 15", <>JEP 374: biased locking disabled by default, <code>-XX:+UseBiasedLocking</code> and its options deprecated.</>] },
  { key: "18", cells: ["JDK 18", <>Biased locking removed: <code>UseBiasedLocking</code> is an obsolete flag (accepted with a warning, does nothing).</>] },
  { key: "21", cells: ["JDK 21", <>New lightweight locking added behind <code>-XX:LockingMode=2</code> (experimental; default 1, legacy).</>] },
  { key: "22", cells: ["JDK 22", <><code>LockingMode</code> becomes a product flag; default still legacy.</>] },
  { key: "23", cells: ["JDK 23", <>Default switches to lightweight locking (<code>LM_LIGHTWEIGHT</code>).</>] },
  { key: "24", cells: ["JDK 24", <><code>LockingMode</code> deprecated, along with the legacy and monitor-only modes. JEP 450: compact object headers (experimental). JEP 491: synchronized no longer pins virtual threads.</>] },
  { key: "25", cells: ["JDK 25", <>JEP 519: compact object headers become a product option (<code>-XX:+UseCompactObjectHeaders</code>, still off by default).</>] },
  { key: "26", cells: ["JDK 26", <><code>LockingMode</code> is obsolete: lightweight locking is the only mode.</>] },
];

export const INFLATE_TERMS: Term[] = [
  { term: "Contention", detail: "A second thread tries to lock an object that is fast-locked by another. (HotSpot first spins briefly, hoping the owner leaves soon.)" },
  { term: "wait()", detail: "The thread needs a wait set to sit in, and only an ObjectMonitor has one." },
  {
    term: "Re-entry out of order",
    detail: "Recursive fast-locking works only when the object is on top of the thread’s lock stack. Lock A, then B, then A again, and A inflates.",
  },
  { term: "JNI MonitorEnter, and some VM-internal operations", detail: "Native code locking an object, for example." },
];

export const BIASED_PROS = [
  <>An uncontended re-lock by the same thread needed no atomic instruction at all, just a check of the owner in the header.</>,
  <>
    Big wins for old code that synchronized on every call even when used by one thread, such as the early collections{" "}
    <code>Vector</code> and <code>Hashtable</code>.
  </>,
];

export const BIASED_CONS = [
  <>When another thread tried to lock a biased object, the bias had to be revoked, which JEP 374 calls “an expensive revocation operation”.</>,
  <>Thread-pool designs, where objects pass between workers, revoked constantly and ran better with it off.</>,
  <>Atomic compare-and-swap had become much cheaper, so the saving shrank.</>,
  <>A lot of complex code across HotSpot that blocked other changes to the locking subsystem.</>,
];

export const LIMIT_TERMS: Term[] = [
  {
    term: "No tryLock, no timeout",
    detail: "A thread that hits a held monitor waits as long as it takes. It can’t give up after 100 ms and do something else.",
  },
  {
    term: "Not interruptible while entering",
    detail:
      "interrupt() on a thread BLOCKED entering synchronized only sets its flag; it stays BLOCKED. (Inside the block, wait() is interruptible.)",
  },
  { term: "No fairness option", detail: "You can’t ask for arrival order; a busy monitor can starve an unlucky thread." },
  {
    term: "One wait set per monitor",
    detail: "Producers waiting for “not full” and consumers waiting for “not empty” share a wait set, so you end up using notifyAll() and waking the wrong kind.",
  },
  {
    term: "Block-structured only",
    detail:
      "The lock is released at the end of the block that took it. You can’t take a lock in one method and release it in another, or do hand-over-hand locking (take B, then let go of A).",
  },
  {
    term: "No visibility into it",
    detail: "No API to ask “is it locked, and how many are queued?” beyond Thread.holdsLock(obj) for the current thread.",
  },
];

const SYNC = "synchronized";
const RL = "ReentrantLock";
const ATOMIC = "An atomic";
const CONC = "A concurrent collection";
const NONE = "No sharing";
export const DECIDE_OPTIONS = [SYNC, RL, ATOMIC, CONC, NONE];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What has to change together?",
    answers: {
      [SYNC]: "Several fields that must stay consistent with each other.",
      [RL]: "The same as synchronized, plus one of the extras below.",
      [ATOMIC]: "One variable, updated on its own.",
      [CONC]: "Entries in a map, set or queue, one key or item at a time.",
      [NONE]: "Nothing: each thread has its own copy, or the value never changes.",
    },
    examples: {
      [SYNC]: "A bank account’s balance and its transaction list.",
      [RL]: "A connection pool’s free list and its waiting count.",
      [ATOMIC]: "A request counter: AtomicLong or LongAdder.",
      [CONC]: "A cache of user profiles: ConcurrentHashMap.computeIfAbsent.",
      [NONE]: "A per-request DateTimeFormatter, or an immutable config object.",
    },
  },
  {
    question: "Do you need a timeout, tryLock or interruptible waiting?",
    answers: {
      [SYNC]: "No: waiting for the monitor is unbounded and ignores interrupts.",
      [RL]: "Yes: tryLock(timeout), lockInterruptibly().",
      [ATOMIC]: "Never blocks, so the question doesn’t arise.",
      [CONC]: "Built in where it matters: BlockingQueue.offer/poll with a timeout.",
      [NONE]: "No locks, nothing to wait for.",
    },
    examples: {
      [SYNC]: "Updating an in-memory leaderboard: always quick.",
      [RL]: "A payment job that must give up on a stuck account lock after 2 s and retry later.",
      [ATOMIC]: "Incrementing a hit counter from 200 threads.",
      [CONC]: "A worker that polls a job queue for up to 5 s, then checks for shutdown.",
      [NONE]: "Each thread building its own report section, merged at the end.",
    },
  },
  {
    question: "Do threads wait for different conditions on the same state?",
    answers: {
      [SYNC]: "One wait set per monitor: workable only for a single condition.",
      [RL]: "Yes: one Condition per state (notFull, notEmpty).",
      [ATOMIC]: "No waiting at all.",
      [CONC]: "A BlockingQueue already has both conditions inside.",
      [NONE]: "Hand results over instead of sharing.",
    },
    examples: {
      [SYNC]: "A one-shot “initialised” flag that threads wait for.",
      [RL]: "A bounded buffer you must write yourself with custom rules.",
      [ATOMIC]: "A “last seen” timestamp, overwritten by whoever is latest.",
      [CONC]: "A producer-consumer pipeline: ArrayBlockingQueue.",
      [NONE]: "A CompletableFuture per task instead of a shared result list.",
    },
  },
  {
    question: "Is it read far more than written?",
    answers: {
      [SYNC]: "Readers queue behind each other for no reason.",
      [RL]: "Use its sibling ReentrantReadWriteLock, or StampedLock’s optimistic reads.",
      [ATOMIC]: "Plain reads of an atomic are cheap and never block.",
      [CONC]: "ConcurrentHashMap reads don’t lock; CopyOnWriteArrayList for rare writes.",
      [NONE]: "Publish an immutable snapshot and swap the reference.",
    },
    examples: {
      [SYNC]: "Fine for a settings object read once per request at low traffic.",
      [RL]: "A routing table read on every request, rebuilt every few minutes.",
      [ATOMIC]: "A feature flag held in an AtomicReference.",
      [CONC]: "A listener list: CopyOnWriteArrayList.",
      [NONE]: "A price list replaced as a whole every hour via a volatile reference.",
    },
  },
  {
    question: "Which JDK, and are there virtual threads?",
    answers: {
      [SYNC]: "JDK 24+: fine with virtual threads (JEP 491). JDK 21–23: blocking inside it pins the carrier.",
      [RL]: "Never pinned on any JDK with virtual threads; the usual workaround on 21–23.",
      [ATOMIC]: "No blocking, so no pinning.",
      [CONC]: "The java.util.concurrent queues park, so they don’t pin.",
      [NONE]: "Nothing to pin.",
    },
    examples: {
      [SYNC]: "A Spring Boot 3 app on JDK 25 with virtual threads on: synchronized around a JDBC call is OK.",
      [RL]: "The same app on JDK 21: swap that synchronized for a ReentrantLock.",
      [ATOMIC]: "Metrics counters in a virtual-thread web server.",
      [CONC]: "A virtual thread per message, all feeding one LinkedBlockingQueue.",
      [NONE]: "Each virtual thread carrying its request data in a ScopedValue.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Locking on this, or on any object outside code can reach",
    consequence:
      "Anyone holding a reference to your object can synchronize on it too, and hold your lock for as long as they like. Lock a private final object instead.",
  },
  {
    mistake: "Locking on a String literal or a boxed value",
    consequence:
      "Literals are interned and Integer.valueOf caches -128 to 127, so “your” lock is shared with unrelated code across the JVM. Since JDK 16 (JEP 390) javac warns for value-based types such as Integer (-Xlint:synchronization, on by default) and HotSpot can detect it at run time with -XX:+UnlockDiagnosticVMOptions -XX:DiagnoseSyncOnValueBasedClasses=1 or 2 (fatal error or log).",
  },
  {
    mistake: "Synchronizing the writes but not the reads",
    consequence:
      "The happens-before edge only exists between an unlock and a later lock of the same monitor. A reader that doesn’t lock can see stale or half-updated values.",
  },
  {
    mistake: "A lock field that isn’t final (var lock = Any())",
    consequence:
      "If it is reassigned, threads that read the old and new values lock different objects, and mutual exclusion silently disappears.",
  },
  {
    mistake: "Calling alien code while holding the lock",
    consequence:
      "A listener, callback or overridable method may block, take other locks (lock-order deadlock) or call back into you. Copy what you need, release, then call out.",
  },
  {
    mistake: "Slow work inside the block: I/O, sleep, a remote call",
    consequence:
      "Everyone else queues for the whole duration; sleep() keeps the monitor. On JDK 21–23 a virtual thread blocking here also pinned its carrier.",
  },
  {
    mistake: "Different locks for the same data",
    consequence:
      "A synchronized method (locks this) and a synchronized(lock) block guarding the same field don’t exclude each other. One piece of state, one lock.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A mutex means one owner at a time, released only by that owner</strong>; Java’s monitors add reentrancy (a hold count) and make no
    fairness promise.
  </>,
  <>
    <strong>Every object has a monitor.</strong> A synchronized block locks the object you name, an instance method locks <code>this</code>, a
    static method locks the <code>Class</code>. Prefer a private final lock object.
  </>,
  <>
    <strong>The compiler pairs every monitorenter with a monitorexit on both the normal and the exception path</strong>, which is why a
    synchronized block can never leak its lock.
  </>,
  <>
    <strong>Unlock happens-before the next lock of the same monitor</strong>, so a lock gives visibility as well as exclusion, but only to
    threads that lock the same object.
  </>,
  <>
    <strong>wait() releases only the monitor it is called on</strong>, all its holds at once, and gets them back before returning.
  </>,
  <>
    <strong>Underneath (HotSpot):</strong> fast-locked by a CAS on the header when uncontended, inflated to an ObjectMonitor on contention or
    wait(). Biased locking was disabled in JDK 15 and removed in JDK 18; lightweight locking has been the default since JDK 23.
  </>,
  <>
    <strong>Its limits</strong> (no timeout, uninterruptible entry, no fairness, one wait set, block-structured) are exactly what explicit
    locks add.
  </>,
];
