/** Text and data for the Coordinating Threads page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const CHAIN: FlowStep[] = [
  { label: "Busy-wait", detail: "poll a flag" },
  { label: "wait / notify", detail: "Java 1.0" },
  { label: "Lock + Condition", detail: "Java 5" },
  { label: "BlockingQueue", detail: "Java 5", tone: "primary" },
  { label: "Semaphore", detail: "Java 5", tone: "primary" },
  { label: "Latch · Barrier · Phaser", detail: "Java 5 / 7", tone: "primary" },
];

export const KITCHEN_ANALOGY: AnalogyItem[] = [
  { analogy: "The pass, a shelf between kitchen and floor with room for two plates", stands_for: "the bounded buffer, capacity 2" },
  { analogy: "Cooks put plates on it and waiters take them off", stands_for: "producer threads and consumer threads" },
  { analogy: "Only one person may reach into the pass at a time", stands_for: "the lock: mutual exclusion around the buffer" },
  { analogy: "A waiter who finds it empty sits on a bench instead of pacing up and down", stands_for: "wait(): the thread sleeps and gives up the lock, using no CPU, unlike busy-waiting" },
  { analogy: "A cook who puts a plate down rings a bell", stands_for: "notify() / notifyAll() / signal()" },
  { analogy: "With one bench and one bell, cooks waiting for space and waiters waiting for food all jump up at every ring", stands_for: "one monitor has one wait set, so notifyAll() wakes producers and consumers alike" },
  { analogy: "Ring once for just one person, and you might rouse another cook, who can do nothing with the news", stands_for: "notify() can wake a thread of the wrong kind; the signal is used up and the right thread sleeps on" },
  { analogy: "Two benches with a bell each, “space free” for cooks and “order up” for waiters", stands_for: "one Lock with two Conditions, notFull and notEmpty" },
  { analogy: "A waiter who hears the bell still looks before reaching in, because a faster colleague may have taken the plate", stands_for: "re-checking the condition in a while loop after every wakeup" },
];

export const SEMAPHORE_ANALOGY: AnalogyItem[] = [
  { analogy: "Three hob tokens hang by the stove; a cook takes one to use a hob", stands_for: "Semaphore(3): acquire() takes a permit" },
  { analogy: "No token left: you wait at the hook", stands_for: "acquire() blocks until a permit is released" },
  { analogy: "Tokens have no names: anyone may hang one back, even one they found on the floor", stands_for: "no owner: any thread may call release(), acquired or not" },
  { analogy: "Hang back two when you took one, and the kitchen now has four tokens for three hobs", stands_for: "an extra release() raises the permit count for good" },
];

export const BUSY_WAIT_CODE = `@Volatile var ready = false   // without @Volatile the loop may never see the write

// Waiting thread: burns a whole core until ready flips
while (!ready) {
    Thread.onSpinWait()       // a CPU hint (Java 9+); still spinning
}`;

export const WAIT_NOTIFY_CODE = `// Java: Kotlin's Any has no wait()/notify() (you'd cast to java.lang.Object)
class BoundedBuffer<E> {
    private final Object[] items = new Object[2];
    private int putIdx, takeIdx, count;

    public synchronized void put(E e) throws InterruptedException {
        while (count == items.length) wait();   // releases the monitor while waiting
        items[putIdx] = e; putIdx = (putIdx + 1) % items.length; count++;
        notifyAll();                            // producers and consumers share one wait set
    }

    @SuppressWarnings("unchecked")
    public synchronized E take() throws InterruptedException {
        while (count == 0) wait();
        E e = (E) items[takeIdx]; items[takeIdx] = null;
        takeIdx = (takeIdx + 1) % items.length; count--;
        notifyAll();
        return e;
    }
}`;

export const CONDITION_CODE = `class BoundedBuffer<E : Any>(capacity: Int) {
    private val items = ArrayDeque<E>(capacity)
    private val max = capacity
    private val lock = ReentrantLock()
    private val notFull = lock.newCondition()    // producers wait here
    private val notEmpty = lock.newCondition()   // consumers wait here

    fun put(e: E) = lock.withLock {
        while (items.size == max) notFull.await()
        items.addLast(e)
        notEmpty.signal()                         // wake one consumer, never a producer
    }

    fun take(): E = lock.withLock {
        while (items.isEmpty()) notEmpty.await()
        items.removeFirst().also { notFull.signal() }
    }
}`;

export const QUEUE_CODE = `val queue = ArrayBlockingQueue<Order>(100)   // bounded: back-pressure at 100

// Producer: blocks while full
thread { while (true) queue.put(nextOrder()) }

// Consumer: blocks while empty
thread { while (true) process(queue.take()) }

// Or give up instead of blocking forever:
val accepted = queue.offer(order, 50, TimeUnit.MILLISECONDS)   // false if still full
val next = queue.poll(1, TimeUnit.SECONDS)                     // null if still empty`;

export const SEMAPHORE_CODE = `private val partnerApi = Semaphore(10)   // at most 10 calls in flight (non-fair by default)

fun quote(req: Request): Quote {
    partnerApi.acquire()                  // blocks; throws InterruptedException if interrupted
    try {
        return client.call(req)
    } finally {
        partnerApi.release()              // only after a successful acquire
    }
}

// Shed load instead of queueing:
fun quoteOrBusy(req: Request): Quote? {
    if (!partnerApi.tryAcquire(100, TimeUnit.MILLISECONDS)) return null
    try { return client.call(req) } finally { partnerApi.release() }
}`;

export const VIRTUAL_SEMAPHORE_CODE = `private val db = Semaphore(20)   // the pool has 20 connections

Executors.newVirtualThreadPerTaskExecutor().use { exec ->
    requests.forEach { r ->
        exec.submit {                // one cheap virtual thread per request…
            db.acquire()             // …but at most 20 inside at once
            try { repository.save(r) } finally { db.release() }
        }
    }
}`;

export const LATCH_CODE = `val ready = CountDownLatch(3)

listOf(cache, search, payments).forEach { service ->
    thread {
        try {
            service.warmUp()
        } finally {
            ready.countDown()        // in finally: an exception must still count down
        }
    }
}

if (!ready.await(30, TimeUnit.SECONDS)) error("still \${ready.count} services not ready")
startAcceptingTraffic()`;

export const BARRIER_CODE = `val barrier = CyclicBarrier(4) { grid.swapBuffers() }   // run by the last to arrive

repeat(4) { shard ->
    thread {
        repeat(steps) {
            grid.computeRows(shard)
            barrier.await()      // nobody starts step n+1 until all finished step n
        }
    }
}`;

export const PHASER_CODE = `val phaser = Phaser(1)                 // register the coordinator

fun startWorker(job: Job) {
    phaser.register()                  // parties can join at any time…
    thread {
        while (job.hasNextStage()) {
            job.runStage()
            phaser.arriveAndAwaitAdvance()
        }
        phaser.arriveAndDeregister()   // …and leave
    }
}`;

export const QUEUE_METHODS: DataTableRow[] = [
  {
    key: "insert",
    cells: [
      "Insert",
      <code key="a">add(e)</code>,
      <code key="b">offer(e)</code>,
      <code key="c">put(e)</code>,
      <code key="d">offer(e, time, unit)</code>,
    ],
  },
  {
    key: "remove",
    cells: [
      "Remove",
      <code key="a">remove()</code>,
      <code key="b">poll()</code>,
      <code key="c">take()</code>,
      <code key="d">poll(time, unit)</code>,
    ],
  },
  { key: "examine", cells: ["Examine", <code key="a">element()</code>, <code key="b">peek()</code>, "–", "–"] },
];

export const QUEUE_IMPLS: DataTableRow[] = [
  {
    key: "abq",
    cells: [
      <code key="n">ArrayBlockingQueue</code>,
      "Bounded, backed by an array; the capacity is fixed when you create it.",
      "Optional fairness flag (default off). One ReentrantLock and two Conditions, notEmpty and notFull: the Condition mode in the sim.",
    ],
  },
  {
    key: "lbq",
    cells: [
      <code key="n">LinkedBlockingQueue</code>,
      "Optionally bounded: with no capacity given it is Integer.MAX_VALUE, effectively unbounded.",
      <>
        <code>new LinkedBlockingQueue()</code> never pushes back on a producer; pass a capacity when you want back-pressure.
      </>,
    ],
  },
  {
    key: "sq",
    cells: [
      <code key="n">SynchronousQueue</code>,
      "No capacity at all, not even one: each put waits for a take, and the other way round.",
      "A direct hand-off. Executors.newCachedThreadPool() uses one, so a task goes straight to an idle thread or a new one.",
    ],
  },
];

export const AWAIT_VARIANTS: DataTableRow[] = [
  { key: "await", cells: [<code key="c">await()</code>, "Until signalled or interrupted (throws InterruptedException)."] },
  { key: "unint", cells: [<code key="c">awaitUninterruptibly()</code>, "Until signalled; an interrupt doesn’t end the wait, and the interrupt status is set again on return."] },
  { key: "nanos", cells: [<code key="c">awaitNanos(n)</code>, "Up to n ns; returns the time left (≤ 0 means it timed out), so a loop can wait out the rest."] },
  { key: "timed", cells: [<code key="c">await(time, unit)</code>, "Up to the timeout; false if it elapsed."] },
  { key: "until", cells: [<code key="c">awaitUntil(deadline)</code>, "Until a Date deadline; false if it passed."] },
];

export const SEMAPHORE_VS_LOCK: DataTableRow[] = [
  {
    key: "owner",
    cells: ["Owner", "None. Any thread may call release(); the javadoc says nothing requires it to have acquired.", "The thread that locked it. unlock() from another thread throws IllegalMonitorStateException."],
  },
  {
    key: "reentrant",
    cells: ["Reentrant", "No. A thread that holds the only permit and calls acquire() again blocks itself forever.", "Yes. The owner can lock again; it must unlock as many times."],
  },
  {
    key: "count",
    cells: ["How many inside", "N, the permits. Each extra release() adds one more, for good.", "One."],
  },
  {
    key: "conditions",
    cells: ["Wait for a state", "No condition variables.", "lock.newCondition(), as above."],
  },
  {
    key: "use",
    cells: ["Use it for", "Capping how many use a resource at once; a signal from one thread to another.", "Protecting an invariant of shared state."],
  },
];

export const LATER_TOOLS: Term[] = [
  {
    term: "CountDownLatch (Java 5): a one-shot gate",
    detail:
      "Created with a count; countDown() lowers it, and await() blocks until it reaches zero, then lets everyone through. Threads that count down don’t wait. Limitation: the count can’t be reset; the javadoc itself says to use a CyclicBarrier if you need that.",
  },
  {
    term: "CyclicBarrier (Java 5): a reusable meeting point",
    detail:
      "A fixed number of parties call await(); the last to arrive runs the optional barrier action, then all are released and the barrier resets for the next round. If one leaves early (interrupt, timeout, or the action throws), the others get BrokenBarrierException: all or none. Limitation: the number of parties is fixed when you create it.",
  },
  {
    term: "Phaser (Java 7): parties that come and go",
    detail:
      "Like a barrier, but threads register() and arriveAndDeregister() at any time, and arrive() lets a thread signal without waiting. The phase number goes up each round (wrapping to zero after Integer.MAX_VALUE); onAdvance() can end it. Up to 65,535 parties per phaser, more with a tree of phasers. Cost: more API to get wrong.",
  },
  {
    term: "Exchanger (Java 5): two threads swap",
    detail:
      "Two threads meet in exchange(x) and each leaves with the other’s object; the javadoc calls it a bidirectional SynchronousQueue. Its example: a filling thread hands over a full buffer and gets an empty one back. Rarely needed.",
  },
];

export const DECIDE_OPTIONS = ["Lock", "Condition", "BlockingQueue", "Semaphore", "CountDownLatch", "CyclicBarrier / Phaser"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What does a thread wait for?",
    answers: {
      Lock: "Only its turn to touch shared state.",
      Condition: "A state you define (not empty, job due), checked under the lock.",
      BlockingQueue: "An item to take, or room to put one.",
      Semaphore: "A free permit out of N.",
      CountDownLatch: "N events to have happened.",
      "CyclicBarrier / Phaser": "Every party to reach the same point.",
    },
    examples: {
      Lock: "Two requests updating the same account balance.",
      Condition: "A hand-written job scheduler sleeping until the next job is due or a new one arrives.",
      BlockingQueue: "A log writer thread draining lines that request threads produce.",
      Semaphore: "No more than 10 calls in flight to a partner API.",
      CountDownLatch: "An integration test waits until three services report started.",
      "CyclicBarrier / Phaser": "Simulation workers all finish time step n before any starts n + 1.",
    },
  },
  {
    question: "Do threads pass data to each other?",
    answers: {
      Lock: "No: it guards data they share.",
      Condition: "Only through a structure you write around it.",
      BlockingQueue: "Yes: the item is the message, and put happens-before take.",
      Semaphore: "No: it counts, it carries nothing.",
      CountDownLatch: "No: results go elsewhere and are visible after await() returns.",
      "CyclicBarrier / Phaser": "Only through shared state, e.g. merged in the barrier action.",
    },
    examples: {
      Lock: "A shared cache map behind one lock.",
      Condition: "A home-made bounded buffer, which today you’d replace with a queue.",
      BlockingQueue: "A crawler: fetchers put pages, parsers take them.",
      Semaphore: "A download limiter that knows nothing about the files.",
      CountDownLatch: "Warm-up tasks fill caches, then count down.",
      "CyclicBarrier / Phaser": "Four threads sum their slices; the barrier action adds up the partial sums each round.",
    },
  },
  {
    question: "One-time gate or repeated?",
    answers: {
      Lock: "Repeated, on every access.",
      Condition: "Repeated.",
      BlockingQueue: "A continuous stream.",
      Semaphore: "Repeated: permits come back.",
      CountDownLatch: "One time: the count can’t be reset.",
      "CyclicBarrier / Phaser": "Repeated rounds; Phaser when parties change between rounds.",
    },
    examples: {
      Lock: "Every request touching a session map.",
      Condition: "A resource pool waiting, again and again, for a connection to come back.",
      BlockingQueue: "Order events flowing to a processor all day.",
      Semaphore: "The same 20 database slots reused by thousands of requests.",
      CountDownLatch: "The application’s start-up gate.",
      "CyclicBarrier / Phaser": "A game server’s tick loop where players join and leave: a Phaser.",
    },
  },
  {
    question: "Do you need at most N at once?",
    answers: {
      Lock: "Only N = 1, with an owner.",
      Condition: "Any rule you can code, at the cost of coding it.",
      BlockingQueue: "It caps items in flight (the capacity), not threads.",
      Semaphore: "Yes: exactly this.",
      CountDownLatch: "No: once open, everyone passes.",
      "CyclicBarrier / Phaser": "No: it waits for N; it doesn’t cap anything.",
    },
    examples: {
      Lock: "One writer appending to a file.",
      Condition: "A custom pool that admits a writer only when no readers are inside.",
      BlockingQueue: "1,000 pending emails, after which put() slows the producers down.",
      Semaphore: "At most 20 image resizes at once on virtual threads.",
      CountDownLatch: "Fifty request threads all pass the open start-up gate together.",
      "CyclicBarrier / Phaser": "Four shards meet each round, however busy the rest of the server is.",
    },
  },
  {
    question: "Who releases: the owner or anyone?",
    answers: {
      Lock: "Only the owner; anyone else gets IllegalMonitorStateException.",
      Condition: "Any thread holding the lock may signal.",
      BlockingQueue: "Any thread: a take frees room, a put adds an item.",
      Semaphore: "Anyone: no owner, release() is not checked.",
      CountDownLatch: "Anyone calls countDown(); nothing counts back up.",
      "CyclicBarrier / Phaser": "Nobody explicitly: the last arrival trips it.",
    },
    examples: {
      Lock: "The thread that locked the cart unlocks it in finally.",
      Condition: "Whichever worker returns a connection signals the pool’s condition.",
      BlockingQueue: "Any consumer’s take() unblocks a waiting producer.",
      Semaphore: "A callback thread releases the permit a request thread took before an async HTTP call.",
      CountDownLatch: "Each worker counts down in its own finally block.",
      "CyclicBarrier / Phaser": "The slowest shard’s arrival starts the next round.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "if (empty) wait() instead of while",
    consequence:
      "A spurious wakeup, or another thread taking the item between the notify and your return from wait(), lets you act on a condition that’s false: a take from an empty buffer. Try the sim’s if mode.",
  },
  {
    mistake: "notify() when different kinds of thread share one wait set",
    consequence:
      "It can wake a producer when only a consumer could proceed; the signal is spent and everyone may end up waiting, with nothing to wake them. Use notifyAll(), or separate Conditions.",
  },
  {
    mistake: "Calling wait() or notify() without holding that object’s monitor",
    consequence: "IllegalMonitorStateException. Condition.await()/signal() without the lock: the same with ReentrantLock.",
  },
  {
    mistake: "Notifying before anyone waits, and waiting on the signal rather than on a state",
    consequence:
      "A wait set has no memory: a notify with no waiter is lost, and a later wait() sleeps forever. Always wait for a condition on shared state, checked under the lock.",
  },
  {
    mistake: "release() not in finally",
    consequence: "One exception between acquire() and release() leaks a permit for good; after N such leaks the semaphore blocks everyone.",
  },
  {
    mistake: "Releasing a Semaphore you never acquired",
    consequence:
      "Nothing checks it, so the permit count grows: a Semaphore(10) quietly becomes 11. Typical cause: release() in a finally that also runs when acquire() threw or tryAcquire() returned false.",
  },
  {
    mistake: "countDown() skipped when a worker throws",
    consequence: "The count never reaches zero and await() without a timeout waits forever. Count down in finally, and prefer await(timeout).",
  },
  {
    mistake: "An unbounded queue (new LinkedBlockingQueue()) between a fast producer and a slow consumer",
    consequence: "put() never blocks, so there’s no back-pressure: the backlog grows until latency explodes or the heap runs out. Give it a capacity.",
  },
  {
    mistake: "Swallowing InterruptedException from wait(), await(), take() or acquire()",
    consequence: "The interrupt status is cleared when it’s thrown; catch it and do nothing, and whoever asked the thread to stop never finds out. Restore it with Thread.currentThread().interrupt() or rethrow.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A lock answers “one at a time”. Coordination answers “wait until…”: an item exists, a permit is free, everyone has arrived.",
  "Busy-waiting burns a core and needs volatile to see the change at all. wait() sleeps and gives the lock up while it waits.",
  "Wait for a state, never for a signal, and always re-check it in a while loop: spurious wakeups and other threads make if wrong.",
  "One monitor has one wait set, so notify() can wake the wrong kind of thread. notifyAll() is safe but wakes everyone; a Lock with one Condition per state wakes the right side.",
  "Before writing any of that, use a BlockingQueue: it’s the same lock and two Conditions, already written, with bounded back-pressure.",
  "A Semaphore caps how many are inside at once. It has no owner and isn’t reentrant, so a binary semaphore isn’t a lock; release in finally, and only after a successful acquire.",
  "CountDownLatch is a one-shot gate; CyclicBarrier a reusable meeting point that breaks all-or-none; Phaser lets parties come and go.",
  "With virtual threads, cap concurrency with a Semaphore around the scarce resource, not with a pool of threads.",
];
