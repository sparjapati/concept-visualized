/** Text and data for the Explicit Locks page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const CHAIN: FlowStep[] = [
  { label: "synchronized", detail: "Java 1.0" },
  { label: "Lock / ReentrantLock", detail: "Java 5", tone: "primary" },
  { label: "ReentrantReadWriteLock", detail: "Java 5", tone: "primary" },
  { label: "StampedLock", detail: "Java 8", tone: "primary" },
];

export const SYNC_LIMITS: DataTableRow[] = [
  {
    key: "try",
    cells: ["Give up if the lock is busy", "No: entering a synchronized block waits as long as it takes.", <code key="c">tryLock()</code>],
  },
  {
    key: "timeout",
    cells: ["Wait at most N ms", "No.", <code key="c">tryLock(timeout, unit)</code>],
  },
  {
    key: "interrupt",
    cells: [
      "Stop waiting when interrupted",
      "No: a thread blocked entering a monitor ignores interrupts (only wait() inside it responds).",
      <code key="c">lockInterruptibly()</code>,
    ],
  },
  {
    key: "fair",
    cells: ["Choose first-come, first-served", "No: the JLS promises no order among threads waiting to enter.", <code key="c">ReentrantLock(true)</code>],
  },
  {
    key: "conditions",
    cells: ["Separate waiting rooms per condition", "One wait set per monitor.", <code key="c">newCondition()</code>],
  },
  {
    key: "scope",
    cells: [
      "Lock in one method, unlock in another (hand-over-hand)",
      "No: release happens at the end of the same block, in reverse order.",
      <span key="c">Any order, any scope</span>,
    ],
  },
  {
    key: "readers",
    cells: ["Let readers share", "No: two readers exclude each other like two writers.", <code key="c">ReentrantReadWriteLock</code>],
  },
];

export const LOCK_BASICS_CODE = `private val lock = ReentrantLock()          // non-fair by default
private var balance = 0L

fun deposit(amount: Long) {
    lock.lock()                  // the last statement before try
    try {
        balance += amount
    } finally {
        lock.unlock()            // the first statement in finally: runs even if the body throws
    }
}

// Kotlin's kotlin.concurrent.withLock writes exactly that try/finally for you:
fun withdraw(amount: Long) = lock.withLock { balance -= amount }`;

export const TRY_CODE = `// Give up at once if someone holds it:
if (lock.tryLock()) {
    try { flushBuffer() } finally { lock.unlock() }
} else {
    skipThisRound()              // someone else is already flushing
}

// Wait, but not forever:
if (!lock.tryLock(50, TimeUnit.MILLISECONDS)) throw BusyException()   // may throw InterruptedException
try { transfer() } finally { lock.unlock() }

// Wait as long as it takes, unless the thread is interrupted (e.g. its task was cancelled):
lock.lockInterruptibly()         // throws InterruptedException instead of waiting on
try { process() } finally { lock.unlock() }`;

export const FAIR_CODE = `val fair = ReentrantLock(true)     // longest waiter first, at a throughput cost

fair.tryLock()                     // barges anyway: ignores the fairness setting
fair.tryLock(0, TimeUnit.SECONDS)  // honours it: fails if anyone is queued (the javadoc's suggestion)`;

export const HOLD_COUNT_CODE = `private val lock = ReentrantLock()

fun outer() = lock.withLock {
    check(lock.holdCount == 1)
    inner()                                    // re-enters: no self-deadlock
}

private fun inner() {
    check(lock.isHeldByCurrentThread)          // an assertion, not a synchronisation tool
    lock.withLock { check(lock.holdCount == 2) }
}`;

export const RRWL_CODE = `class Catalogue {
    private val rw = ReentrantReadWriteLock()
    private val prices = HashMap<String, Long>()

    // kotlin.concurrent's read {} and write {} wrap readLock() / writeLock() in try/finally
    fun price(sku: String): Long? = rw.read { prices[sku] }       // many readers at once

    fun reprice(sku: String, p: Long) = rw.write { prices[sku] = p } // one writer, no readers
}`;

export const DOWNGRADE_CODE = `// Downgrade: write → read is allowed (the javadoc's CachedData pattern, shortened)
rw.writeLock().lock()
try {
    if (!cacheValid) { data = load(); cacheValid = true }
    rw.readLock().lock()          // take the read lock while still holding the write lock…
} finally {
    rw.writeLock().unlock()       // …then drop the write lock: other readers may now join
}
try { use(data) } finally { rw.readLock().unlock() }`;

export const UPGRADE_CODE = `// Upgrade: read → write is NOT possible. This blocks forever:
rw.readLock().lock()
try {
    if (!cacheValid) {
        rw.writeLock().lock()     // waits for every read lock to go, including its own: never
    }
} finally {
    rw.readLock().unlock()
}`;

export const STAMPED_CODE = `class Point {
    private var x = 0.0
    private var y = 0.0
    private val sl = StampedLock()

    fun move(dx: Double, dy: Double) {
        val stamp = sl.writeLock()
        try { x += dx; y += dy } finally { sl.unlockWrite(stamp) }
    }

    fun distanceFromOrigin(): Double {
        var stamp = sl.tryOptimisticRead()   // 0 if a writer holds the lock right now
        var cx = x                           // copy every field into a local first
        var cy = y
        if (stamp == 0L || !sl.validate(stamp)) {   // a writer got in: cx, cy may be torn
            stamp = sl.readLock()            // fall back to a real read lock
            try { cx = x; cy = y } finally { sl.unlockRead(stamp) }
        }
        return hypot(cx, cy)                 // use only the validated locals
    }
}`;

export const CONVERT_CODE = `// The javadoc's moveIfAtOrigin2, in Kotlin: try to upgrade read → write without letting go
fun moveIfAtOrigin(newX: Double, newY: Double) {
    var stamp = sl.readLock()
    try {
        while (x == 0.0 && y == 0.0) {
            val ws = sl.tryConvertToWriteLock(stamp)   // succeeds only if we are the sole reader
            if (ws != 0L) { stamp = ws; x = newX; y = newY; break }
            sl.unlockRead(stamp)                      // failed: release, then take the write lock
            stamp = sl.writeLock()                    // and loop to re-check the condition
        }
    } finally {
        sl.unlock(stamp)                              // releases whichever mode the stamp is in
    }
}`;

export const STAMPED_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A gallery room holds one painting; visitors come to look and a restorer comes to retouch it",
    stands_for: "shared data, reader threads and writer threads",
  },
  {
    analogy: "With a single door key, one person at a time is inside, even two visitors who would only look",
    stands_for: "synchronized or ReentrantLock: readers exclude each other",
  },
  {
    analogy: "A visitor who will wait at the door for ten minutes at most, then leaves",
    stands_for: "tryLock(timeout)",
  },
  {
    analogy: "People who find the room busy sit down on a bench in arrival order and doze off; the guard taps the first one on the shoulder when the room frees",
    stands_for: "the AQS wait queue: parked threads, and unpark() of the first in line",
  },
  {
    analogy: "While that sleeper stands up, someone just walking past slips in first; the sleeper sits back down, still first on the bench",
    stands_for: "barging in a non-fair lock; the dozing sleeper’s wake-up time is why barging gets more done",
  },
  {
    analogy: "A guard who turns away every passer-by whenever anyone is on the bench",
    stands_for: "a fair lock: newcomers queue behind any waiter",
  },
  {
    analogy: "Visitors may look together, but the restorer needs the room empty, and while the restorer is first on the bench the guard lets no new visitor in",
    stands_for: "ReentrantReadWriteLock: shared read lock, exclusive write lock, and non-fair mode blocking new readers when a writer heads the queue",
  },
  {
    analogy: "A visitor inside who decides to retouch the painting would be waiting for the room to empty of visitors, themself included",
    stands_for: "upgrading read → write: it never succeeds",
  },
  {
    analogy: "A visitor who glances through the window, notes the door’s “restorations so far” counter, then checks it again: if it moved, what they saw may be half-retouched, so they go in properly",
    stands_for: "StampedLock: tryOptimisticRead() stamp, validate(stamp), fallback readLock()",
  },
];

export const DECIDE_OPTIONS = ["synchronized", "ReentrantLock", "ReentrantReadWriteLock", "StampedLock", "Atomic / concurrent collection"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Must a waiting thread be able to give up (timeout, tryLock) or be interrupted?",
    answers: {
      synchronized: "No: it can only wait.",
      ReentrantLock: "Yes: tryLock(), tryLock(timeout), lockInterruptibly().",
      ReentrantReadWriteLock: "Yes, on both the read lock and the write lock.",
      StampedLock: "Yes: tryReadLock / tryWriteLock (timed) and the interruptible variants.",
      "Atomic / concurrent collection": "Nothing to wait for: a CAS retries, it never parks.",
    },
    examples: {
      synchronized: "A short in-memory counter update that can never take long.",
      ReentrantLock: "A payment service that returns 503 rather than queue 2 s behind a slow ledger update.",
      ReentrantReadWriteLock: "A config reload that gives up after 1 s instead of hanging a deploy.",
      StampedLock: "A game server tick that skips a position update if the lock isn’t free within 1 ms.",
      "Atomic / concurrent collection": "A rate-limit counter incremented by every request with AtomicLong.",
    },
  },
  {
    question: "Are reads far more common than writes, and is each read long enough to matter?",
    answers: {
      synchronized: "Doesn’t matter: readers queue like writers.",
      ReentrantLock: "Doesn’t matter: readers queue like writers.",
      ReentrantReadWriteLock: "This is its case: readers share. With tiny reads or many writes it’s no faster, or slower.",
      StampedLock: "Its best case: optimistic reads hold no lock and don’t block writers.",
      "Atomic / concurrent collection": "Reads of a ConcurrentHashMap don’t lock at all.",
    },
    examples: {
      synchronized: "A user session object touched by one request at a time.",
      ReentrantLock: "An order book where nearly every operation modifies it.",
      ReentrantReadWriteLock: "A product catalogue read by thousands of requests per second and repriced nightly.",
      StampedLock: "A 2D point or a bounding box read every frame and moved now and then.",
      "Atomic / concurrent collection": "A feature-flag map read on every request: ConcurrentHashMap.",
    },
  },
  {
    question: "Does the same thread re-enter the lock (callbacks, recursion)?",
    answers: {
      synchronized: "Fine: monitors are reentrant.",
      ReentrantLock: "Fine: the hold count goes up and down.",
      ReentrantReadWriteLock: "Fine for read→read, write→write and write→read; never read→write.",
      StampedLock: "No: it is not reentrant; a second writeLock() from the same thread deadlocks.",
      "Atomic / concurrent collection": "No lock to re-enter.",
    },
    examples: {
      synchronized: "A synchronized method calling another synchronized method on the same object.",
      ReentrantLock: "A listener invoked under the lock that calls back into the same service.",
      ReentrantReadWriteLock: "A cache writer that reads through its own read-locked getter while holding the write lock.",
      StampedLock: "A small private Point class whose locked methods call nothing unknown.",
      "Atomic / concurrent collection": "computeIfAbsent on a ConcurrentHashMap (but don’t touch the same map inside it).",
    },
  },
  {
    question: "Do threads wait for a condition on the data (not empty, job due)?",
    answers: {
      synchronized: "One wait set: wait() / notifyAll().",
      ReentrantLock: "Yes: one Condition per state via newCondition().",
      ReentrantReadWriteLock: "Only the write lock supports a Condition; readLock().newCondition() throws.",
      StampedLock: "No Condition support at all (its Lock views throw too).",
      "Atomic / concurrent collection": "Use a BlockingQueue instead of building the wait.",
    },
    examples: {
      synchronized: "Legacy code that already uses wait/notifyAll correctly.",
      ReentrantLock: "A bounded buffer with notFull and notEmpty, like ArrayBlockingQueue.",
      ReentrantReadWriteLock: "A writer waiting under the write lock for a snapshot to be marked complete (rare).",
      StampedLock: "None: pick another lock if you need to wait for a state.",
      "Atomic / concurrent collection": "Workers taking jobs from a LinkedBlockingQueue.",
    },
  },
  {
    question: "Is the hot path one variable, or one key of a map?",
    answers: {
      synchronized: "Works, but every update parks contending threads.",
      ReentrantLock: "Works, with the same cost.",
      ReentrantReadWriteLock: "Overkill.",
      StampedLock: "Overkill.",
      "Atomic / concurrent collection": "This is its case: lock-free CAS, or per-bin locking inside the map.",
    },
    examples: {
      synchronized: "A counter guarded by synchronized: correct, slower under contention.",
      ReentrantLock: "A sequence number generator behind a lock: correct, but AtomicLong is simpler.",
      ReentrantReadWriteLock: "A read-write lock around a single Boolean flag: use a volatile.",
      StampedLock: "A StampedLock around one long: use AtomicLong.",
      "Atomic / concurrent collection": "Page-view counts per URL: ConcurrentHashMap<String, LongAdder>.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "unlock() not in finally",
    consequence:
      "The first exception in the body leaves the lock held forever; every other thread waits. synchronized releases on exceptions, a Lock doesn’t. Use try/finally or Kotlin’s withLock.",
  },
  {
    mistake: "Calling lock() inside the try",
    consequence:
      "If lock() (or lockInterruptibly()) throws, finally still runs and calls unlock() on a lock you never took: IllegalMonitorStateException, which hides the real error. lock() goes right before try.",
  },
  {
    mistake: "Upgrading a read lock to a write lock",
    consequence:
      "ReentrantReadWriteLock never grants the write lock while any read lock is held, including your own: a silent deadlock. Release the read lock first and re-check, or use StampedLock.tryConvertToWriteLock. Kotlin’s write {} does release your read holds first, so its condition must be re-checked inside.",
  },
  {
    mistake: "Re-entering a StampedLock",
    consequence: "It isn’t reentrant: a thread that holds the write lock and calls writeLock() again (say, from a helper) waits for itself forever.",
  },
  {
    mistake: "Using optimistic reads wrongly",
    consequence:
      "Acting on fields before validate(), reading the fields again after validate() instead of using the copies, or following a reference read optimistically: the values may be torn or stale. Copy to locals, validate, then use only the locals.",
  },
  {
    mistake: "Making every lock fair “for safety”",
    consequence:
      "Fairness isn’t about correctness. The javadoc warns fair locks can be much slower under contention: every hand-off goes to a parked thread that has to wake up first. Use it only when a bounded worst-case wait really matters.",
  },
  {
    mistake: "A read-write lock around tiny read sections",
    consequence:
      "Its bookkeeping costs more than a plain lock, and with short reads or frequent writes readers rarely overlap. Set the sim to short reads and constant writes and compare.",
  },
  {
    mistake: "Using a Lock object as a synchronized monitor",
    consequence: "synchronized(lock) takes the Lock object’s monitor, which has no relationship to lock()/unlock(). The javadoc says never to do it.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "synchronized can’t give up, time out, be interrupted while waiting to enter, be fair, have several wait sets, cross scopes, or let readers share. Each explicit lock buys some of those.",
  "ReentrantLock = synchronized’s semantics (reentrant, same memory effects) + tryLock, timeouts, lockInterruptibly, Conditions and an optional fair mode. The price: unlock() in finally, every time.",
  "Fair locks trade throughput for a bounded wait; untimed tryLock() barges even on a fair lock.",
  "ReentrantReadWriteLock pays off only when reads dominate and last long enough to overlap. You can downgrade write → read; you can never upgrade read → write.",
  "StampedLock’s optimistic read holds nothing: copy fields to locals, validate(stamp), fall back to readLock(). It isn’t reentrant, has no Conditions and isn’t a drop-in replacement.",
  "Under them all (except StampedLock) sits AQS: one int of state plus a FIFO queue of parked threads, which is why thread dumps show WAITING (parking), not BLOCKED.",
  "Since JDK 24 synchronized no longer pins virtual threads, so “avoid pinning” is no longer a reason to switch. Choose by features.",
];
