/** Text and data for the Deadlock, Livelock and Starvation page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const INTERSECTION_ANALOGY: AnalogyItem[] = [
  { analogy: "Four cars pull into a four-way stop at once, each into its own quarter of the junction", stands_for: "four threads, each taking its first lock" },
  { analogy: "A quarter of the junction fits one car", stands_for: "mutual exclusion: a lock has one owner" },
  { analogy: "No driver reverses out of the quarter they’re in while waiting for the next one", stands_for: "hold and wait: a thread keeps its first lock while it waits for the second" },
  { analogy: "Nobody can lift a car out of the way", stands_for: "no preemption: the JVM never takes a monitor away from the thread that holds it" },
  { analogy: "Each car waits for the quarter the next car is sitting in, all the way round", stands_for: "circular wait: the cycle in the wait-for graph" },
  { analogy: "A rule that everyone crosses north first, then east", stands_for: "a global lock order: breaks the circle" },
  { analogy: "A driver who backs out and waits a moment before trying again", stands_for: "tryLock, release, back off: breaks hold and wait" },
  { analogy: "Two polite drivers who both back out, wait exactly as long, and pull in together again, over and over", stands_for: "livelock: a fixed back-off keeps them in lockstep" },
  { analogy: "A car on a side road that never finds a gap in the main-road traffic", stands_for: "starvation: others keep getting the lock first" },
];

export const SAFETY_LIVENESS: Term[] = [
  {
    term: "Safety: nothing bad ever happens",
    detail: "No lost update, no torn read, no invariant broken. Races are safety failures, and locks are how you fix them.",
  },
  {
    term: "Liveness: something good eventually happens",
    detail: "Every request is eventually answered, every task eventually runs. Deadlock, livelock and starvation are liveness failures, and locks are how you cause them.",
  },
];

export const TRANSFER_CODE = `class Account(val id: Long) { var balance = 0L }

fun transfer(from: Account, to: Account, amount: Long) {
    synchronized(from) {          // T1 locks a        T2 locks b
        synchronized(to) {        // T1 waits for b    T2 waits for a
            from.balance -= amount
            to.balance += amount
        }
    }
}

// Thread 1: transfer(a, b, 10)
// Thread 2: transfer(b, a, 5)    ← same method, the arguments flip the lock order`;

export const ALIEN_CODE = `class Inventory(private val listener: StockListener) {
    private val lock = Any()
    private var stock = 0

    // Deadlock-prone: an alien call while holding the lock
    fun restock(n: Int) = synchronized(lock) {
        stock += n
        listener.onStockChanged(stock)   // which locks does this take? You can't know.
    }

    // Open call: change state under the lock, call out after releasing it
    fun restockOpen(n: Int) {
        val now = synchronized(lock) { stock += n; stock }
        listener.onStockChanged(now)
    }
}`;

export const POOL_CODE = `val pool = Executors.newFixedThreadPool(2)

fun handle(order: Order): Future<Receipt> = pool.submit<Receipt> {
    val price = pool.submit<Price> { pricing.quote(order) }   // queued behind other outer tasks
    Receipt(order, price.get())                                // a worker blocks on the queue it serves
}

// Fix: the dependent tasks get their own workers
val requestPool = Executors.newFixedThreadPool(2)
val pricingPool = Executors.newFixedThreadPool(4)`;

export const ORDERING_CODE = `// With a stable unique key: always lock the lower id first
fun transfer(from: Account, to: Account, amount: Long) {
    val (first, second) = if (from.id < to.id) Pair(from, to) else Pair(to, from)
    synchronized(first) {
        synchronized(second) { move(from, to, amount) }
    }
}

// Without one: order by identity hash, and break ties with one extra lock
private val tieLock = Any()

fun transferByHash(from: Account, to: Account, amount: Long) {
    val h1 = System.identityHashCode(from)
    val h2 = System.identityHashCode(to)
    when {
        h1 < h2 -> synchronized(from) { synchronized(to) { move(from, to, amount) } }
        h1 > h2 -> synchronized(to) { synchronized(from) { move(from, to, amount) } }
        else -> synchronized(tieLock) {           // two objects can share a hash
            synchronized(from) { synchronized(to) { move(from, to, amount) } }
        }
    }
}`;

export const TRYLOCK_CODE = `fun tryTransfer(from: Account, to: Account, amount: Long, budget: Duration): Boolean {
    val giveUpAt = System.nanoTime() + budget.inWholeNanoseconds
    while (System.nanoTime() < giveUpAt) {
        if (from.lock.tryLock(50, TimeUnit.MILLISECONDS)) {
            try {
                if (to.lock.tryLock(50, TimeUnit.MILLISECONDS)) {
                    try {
                        move(from, to, amount)
                        return true
                    } finally { to.lock.unlock() }
                }
            } finally { from.lock.unlock() }      // never wait while holding
        }
        Thread.sleep(Random.nextLong(1, 20))       // randomised back-off: breaks the lockstep
    }
    return false   // let the caller decide: retry later, fail the request, alert
}`;

export const DUMP_COMMANDS = `jcmd <pid> Thread.print        # every thread's stack, then any deadlock report
jcmd <pid> Thread.print -l     # also lists the java.util.concurrent locks each thread holds
jstack -l <pid>                # the same output; jstack is marked experimental and unsupported`;

export const OWNABLE_EXCERPT = `Found one Java-level deadlock:
=============================
"T1":
  waiting for ownable synchronizer 0x…, (a java.util.concurrent.locks.ReentrantLock$NonfairSync),
  which is held by "T2"
"T2":
  waiting for ownable synchronizer 0x…, (a java.util.concurrent.locks.ReentrantLock$NonfairSync),
  which is held by "T1"`;

export const MXBEAN_CODE = `private val threads = ManagementFactory.getThreadMXBean()

// Run every few seconds from a scheduler; alert, don't try to "fix" it here
fun reportDeadlocks() {
    val ids = threads.findDeadlockedThreads() ?: return    // null when there is none
    for (info in threads.getThreadInfo(ids, true, true)) {
        log.error("deadlocked thread name={} waitingFor={} heldBy={}", info.threadName, info.lockName, info.lockOwnerName)
    }
}`;

export const FIXES: DataTableRow[] = [
  { key: "order", cells: ["A global lock order (by a stable id)", "Circular wait", "Every wait points from a lower lock to a higher one, so the waits can’t close into a ring."] },
  { key: "try", cells: ["tryLock with a timeout, release, back off", "Hold and wait", "A thread that can’t get the next lock gives up what it holds before waiting (you can also read it as the thread preempting itself)."] },
  { key: "open", cells: ["Open calls (no alien calls under a lock)", "Hold and wait", "A thread holding your lock never waits for a lock someone else’s code takes."] },
  { key: "coarse", cells: ["One coarser lock", "Hold and wait, circular wait", "A thread holds at most one lock, so it never waits while holding one."] },
  { key: "free", cells: ["Lock-free (CAS, immutable snapshots)", "Mutual exclusion", "Nobody owns anything, so nobody can wait for an owner."] },
  { key: "pool", cells: ["Separate pools for dependent tasks", "Circular wait", "The inner task waits for an inner worker, which no outer task is blocking."] },
  { key: "bounded", cells: ["Bounded waits (timeouts everywhere)", "None, strictly", "A deadlock can still form, but it ends in an exception you can see and retry instead of a hang."] },
];

export const DETECTION_TOOLS: Term[] = [
  {
    term: "findDeadlockedThreads()",
    detail: "Cycles of platform threads waiting for object monitors or ownable synchronizers (a ReentrantLock, or a ReentrantReadWriteLock’s write lock). Since Java 6. Returns thread ids, or null.",
  },
  {
    term: "findMonitorDeadlockedThreads()",
    detail: "The original method, from Java 5: monitors only, so it misses a deadlock on ReentrantLocks. Prefer findDeadlockedThreads.",
  },
  {
    term: "What neither sees",
    detail:
      "Cycles through a Semaphore, a CountDownLatch, a read lock, a Future (the pool deadlock in the sim) or a connection pool, and, per the JDK 25 javadoc, any cycle that includes a virtual thread.",
  },
];

export const STARVATION_CAUSES: Term[] = [
  {
    term: "Barging on a non-fair lock",
    detail:
      "ReentrantLock and synchronized don’t queue strictly: a thread that arrives just as the lock is released can take it ahead of the ones already waiting. That raises throughput, but an unlucky waiter can lose again and again.",
  },
  {
    term: "Readers starving a writer",
    detail:
      "Under a read-write lock, readers share. If readers keep overlapping, the read lock is never free and a writer waits indefinitely. ReentrantReadWriteLock’s non-fair mode “may indefinitely postpone one or more reader or writer threads”; its source adds a heuristic (a new reader blocks if a writer appears to be first in the queue), but the comment itself calls that only probabilistic.",
  },
  {
    term: "Priorities",
    detail: "Raising a thread’s priority to rescue it doesn’t work: priorities are hints the OS may ignore, and a virtual thread’s priority is always NORM_PRIORITY.",
  },
  {
    term: "CPU hogs and long critical sections",
    detail: "A thread that does slow work (I/O, a big loop) while holding a hot lock starves everyone queued behind it, fair lock or not.",
  },
];

export const COMPARE: DataTableRow[] = [
  { key: "what", cells: ["What happens", "Threads wait for each other in a cycle, forever.", "Threads keep reacting to each other and redo the same work.", "Some threads progress; one never gets its turn."] },
  { key: "cpu", cells: ["CPU", "Idle", "Busy", "Busy (for the others)"] },
  { key: "dump", cells: ["In a thread dump", "BLOCKED or WAITING (parking) on locks, plus “Found one Java-level deadlock” for monitors and ownable synchronizers", "RUNNABLE or TIMED_WAITING; stacks change between dumps but the work counters don’t", "One thread BLOCKED in every dump while the holder of the lock keeps changing"] },
  { key: "recover", cells: ["Ends by itself?", "Never: the JVM doesn’t break deadlocks", "Maybe, by luck of timing", "Maybe, when the load drops"] },
  { key: "fix", cells: ["Fix", "Break a Coffman condition: lock order, tryLock, open calls", "Randomised back-off (jitter)", "Fair locks, shorter critical sections, bounded work"] },
];

export const DECIDE_OPTIONS = ["Lock ordering", "tryLock + timeout", "Open calls", "Lock-free", "One coarser lock", "Separate pools"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Are all the locks known before you take the first one?",
    answers: {
      "Lock ordering": "Yes: sort them by a stable key and take them in order.",
      "tryLock + timeout": "Not necessarily: you discover them as you go and back out on failure.",
      "Open calls": "Not needed: the point is to hold no lock while calling out.",
      "Lock-free": "There are no locks, just one atomic reference per piece of state.",
      "One coarser lock": "Yes, trivially: there is only one.",
      "Separate pools": "The “lock” is a pool worker, known by which pool a task goes to.",
    },
    examples: {
      "Lock ordering": "A bank transfer locks both accounts, lower account id first.",
      "tryLock + timeout": "A game server moves an item between two players’ inventories, found by walking a party list.",
      "Open calls": "A cache notifies its listeners after updating the map, not inside the update.",
      "Lock-free": "A rate limiter’s counters held in an AtomicLong per client.",
      "One coarser lock": "A small in-memory order book guarded by one lock instead of one per price level.",
      "Separate pools": "Request handlers on one pool, the pricing calls they wait for on another.",
    },
  },
  {
    question: "Can the operation be abandoned and retried?",
    answers: {
      "Lock ordering": "Not required: it always completes.",
      "tryLock + timeout": "Yes, it must be: a failed attempt releases everything and tries again or fails.",
      "Open calls": "Not required.",
      "Lock-free": "Yes, automatically: a failed CAS just retries the loop.",
      "One coarser lock": "Not required.",
      "Separate pools": "Not required.",
    },
    examples: {
      "Lock ordering": "A ledger posting that must not fail just because another posting is running.",
      "tryLock + timeout": "Booking two seats: if both can’t be held within 200 ms, tell the user and let them retry.",
      "Open calls": "An event bus that must deliver every event.",
      "Lock-free": "Incrementing a page-view counter: retrying a CAS costs nanoseconds.",
      "One coarser lock": "A config reload that must finish.",
      "Separate pools": "An order that must get its price.",
    },
  },
  {
    question: "Does code under your lock call code you don’t control?",
    answers: {
      "Lock ordering": "Then ordering can’t help: you can’t order locks you can’t see.",
      "tryLock + timeout": "Only helps if the alien code also uses tryLock, which you can’t enforce.",
      "Open calls": "Yes: this is the case it’s for. Move the call outside the lock.",
      "Lock-free": "No lock to hold, so the alien call can’t wait on you.",
      "One coarser lock": "Makes it worse: more code runs under the one lock.",
      "Separate pools": "Not the problem it solves.",
    },
    examples: {
      "Lock ordering": "Two in-house classes whose locks you can rank.",
      "tryLock + timeout": "Two of your own services’ locks, both written with tryLock.",
      "Open calls": "A listener, callback, logging appender or Spring event handler called from a synchronized method.",
      "Lock-free": "A copy-on-write list of listeners, iterated without a lock.",
      "One coarser lock": "A plugin host that calls plugins under its registry lock: deadlocks when a plugin calls back in.",
      "Separate pools": "Callbacks moved to another executor can still take your lock: a second pool doesn’t remove the alien call.",
    },
  },
  {
    question: "Is the wait on a task or a connection from a pool, not a lock?",
    answers: {
      "Lock ordering": "Doesn’t apply: there is no lock to order.",
      "tryLock + timeout": "The pool equivalent is a timeout on get() or on borrowing a connection: it turns the hang into an error.",
      "Open calls": "Partly: don’t hold a connection while waiting for another.",
      "Lock-free": "Doesn’t apply.",
      "One coarser lock": "Doesn’t apply.",
      "Separate pools": "Yes: give dependent tasks (or nested transactions) their own pool, or size the pool so it can’t run out.",
    },
    examples: {
      "Lock ordering": "A batch job holding one JDBC connection while borrowing a second: there is no lock to rank.",
      "tryLock + timeout": "future.get(2, SECONDS); a connection pool’s borrow timeout.",
      "Open calls": "Finish and release the read transaction before opening the audit-log transaction.",
      "Lock-free": "An AtomicReference can’t hand out database connections or run queued tasks.",
      "One coarser lock": "A synchronized block around getConnection() serialises borrowers, but a thread holding one connection still waits for a second.",
      "Separate pools": "A fan-out task waits on subtasks submitted to a second executor.",
    },
  },
  {
    question: "Is throughput under contention critical?",
    answers: {
      "Lock ordering": "Fine: no extra cost beyond the locks themselves.",
      "tryLock + timeout": "Wasted work and sleeps under heavy contention; fine when conflicts are rare.",
      "Open calls": "Usually better: shorter critical sections.",
      "Lock-free": "Best for a single variable; complex invariants get hard to keep right.",
      "One coarser lock": "Worst: everything serialises on one lock.",
      "Separate pools": "More threads to size and monitor, but no starvation between stages.",
    },
    examples: {
      "Lock ordering": "A payments service doing thousands of transfers per second.",
      "tryLock + timeout": "An admin tool that rarely touches the same two records at once.",
      "Open calls": "A metrics registry that snapshots under the lock and exports outside it.",
      "Lock-free": "LongAdder for request counts on every request.",
      "One coarser lock": "A start-up registry touched a few times per minute.",
      "Separate pools": "Bulkheads: one pool per downstream so a slow one can’t starve the rest.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Ordering locks by System.identityHashCode without a tie-breaker",
    consequence: "Two distinct objects can share an identity hash. Then both threads pick “first” by the same rule but arguments in opposite order, and the deadlock is back, rarely and unreproducibly. Add a tie lock, or order by a unique id.",
  },
  {
    mistake: "Nested locks hidden behind method calls",
    consequence: "Each method takes one lock and looks safe; the deadlock only exists across them (a.update() calls b.refresh() while b.save() calls a.notify()). Code review of one class can’t see it. Keep calls out of critical sections.",
  },
  {
    mistake: "tryLock without releasing what you hold, or without backing off",
    consequence: "Spinning on tryLock while keeping the first lock is still hold and wait: the deadlock becomes a CPU-burning one. Release, then retry.",
  },
  {
    mistake: "A fixed back-off",
    consequence: "Threads that collided once wait the same time and collide again: livelock. Randomise the delay. Try the sim’s fixed and random tryLock modes.",
  },
  {
    mistake: "Waiting on a Future from a task in the same bounded pool",
    consequence: "When every worker waits for a task queued behind it, the pool is stuck for good, and no deadlock report says so. Use a separate pool or compose without blocking (thenCompose).",
  },
  {
    mistake: "Swallowing InterruptedException",
    consequence: "Interrupting is how you get a thread out of lockInterruptibly(), a timed tryLock, get() or sleep() (not out of a synchronized entry or plain lock()). Catch and ignore it and shutdownNow() or cancel(true) can no longer unstick a waiting thread. Restore the flag or rethrow.",
  },
  {
    mistake: "Making every lock fair",
    consequence: "Fair locks hand the lock over in queue order, which the ReentrantLock javadoc warns can be “often much slower”. Use fairness where starvation actually shows up, and know that untimed tryLock() ignores it anyway.",
  },
  {
    mistake: "Untimed waits on things that may never happen",
    consequence: "latch.await(), queue.take(), future.get() and a pool borrow without timeouts hang forever when the other side died. A timeout turns a silent hang into an error you can alert on.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Locks buy safety (no races) at the risk of liveness (threads that stop making progress). Deadlock, livelock and starvation are the three ways to lose it.",
  "A deadlock needs all four Coffman conditions: mutual exclusion, hold and wait, no preemption, circular wait. Break any one and it can’t happen.",
  "The classic cause is two locks taken in opposite orders, often hidden: by argument order (transfer(a, b) vs transfer(b, a)) or behind a method call to code you don’t own.",
  "Pools deadlock too: tasks waiting on tasks queued in the same bounded pool, or threads holding one connection while asking for another. The JVM’s detector can’t see these.",
  "Prevent with a global lock order (stable id, tie-breaker), tryLock with a timeout that releases and backs off, open calls, lock-free state, or separate pools.",
  "Detect with a thread dump (“Found one Java-level deadlock”) or ThreadMXBean.findDeadlockedThreads(), which covers ReentrantLock too. The JVM never recovers by itself: restart, then fix the order.",
  "Livelock is a deadlock that burns CPU: threads that back off in lockstep. Randomise the back-off, the same jitter that spreads out retries across a network.",
  "Starvation is unfairness: barging, readers hogging a read-write lock, slow work under a hot lock. Fair locks fix it at a throughput cost; shorter critical sections fix it for free.",
];
