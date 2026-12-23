/** Text and data for the Threads and Their Lifecycle page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const OFFICE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "An office has one set of shared filing cabinets that every employee reads and writes",
    stands_for: "the process’s heap, shared by all its threads",
  },
  {
    analogy: "Each employee has a personal notepad with the step they’re on and their scribbled working",
    stands_for: "each thread’s own stack (frames, local variables) and program counter",
  },
  { analogy: "A new hire who has signed the contract but hasn’t turned up yet", stands_for: "NEW: the Thread object exists, start() hasn’t been called" },
  {
    analogy: "At the desk working, or ready to work and waiting for a free desk, or on hold on the phone to a supplier",
    stands_for: "RUNNABLE: running, waiting for a CPU, or stuck in native I/O; the JVM doesn’t tell them apart",
  },
  {
    analogy: "Queuing outside the one meeting room whose key someone else has",
    stands_for: "BLOCKED: waiting for a monitor to enter synchronized",
  },
  {
    analogy: "Handing the key back and sitting in the lounge until a colleague says “your parcel’s here”",
    stands_for: "WAITING in Object.wait(): the monitor is released until notify()",
  },
  {
    analogy: "Told “your parcel’s here”, you still queue for the key again before you can go back into the room",
    stands_for: "after notify(), the waiter is BLOCKED until it re-acquires the monitor",
  },
  { analogy: "Setting an alarm for a nap, key still in your pocket", stands_for: "TIMED_WAITING in sleep(): the timer runs, and any monitor held stays held" },
  { analogy: "Clocked out for good; the contract can’t be renewed", stands_for: "TERMINATED; start() can’t be called again" },
];

export const STACK_ROWS: DataTableRow[] = [
  ["Linux/x64", "1024 KB"],
  ["Linux/AArch64", "2048 KB"],
  ["macOS/x64", "1024 KB"],
  ["macOS/AArch64", "2048 KB"],
  ["Windows", "depends on virtual memory"],
].map(([p, d]) => ({ key: p, cells: [p, d] }));

export const STATE_TERMS: Term[] = [
  { term: "NEW", detail: "Created, not started yet. It isn’t alive and doesn’t appear in a thread dump." },
  {
    term: "RUNNABLE",
    detail:
      "Executing in the JVM, “but it may be waiting for other resources from the operating system such as processor” (the javadoc). Running, ready and blocked in native I/O all show as RUNNABLE.",
  },
  {
    term: "BLOCKED",
    detail: "Waiting for a monitor lock: to enter a synchronized block or method, or to re-enter one after Object.wait(). Nothing else is BLOCKED.",
  },
  {
    term: "WAITING",
    detail: "Waiting with no time limit for another thread: Object.wait(), Thread.join() or LockSupport.park(), all without a timeout.",
  },
  {
    term: "TIMED_WAITING",
    detail: "The same with a positive time limit: Thread.sleep, Object.wait(timeout), Thread.join(timeout), LockSupport.parkNanos, parkUntil.",
  },
  { term: "TERMINATED", detail: "run() returned or threw. It can’t be started again." },
];

/** The calls that move a thread out of RUNNABLE, and what brings it back. */
export const TRANSITION_ROWS: DataTableRow[] = [
  {
    key: "sync",
    cells: [<code key="c">synchronized (x)</code>, "BLOCKED, if another thread holds x’s monitor", "the monitor is released and this thread gets it", "No"],
  },
  {
    key: "wait",
    cells: [<code key="c">x.wait()</code>, "WAITING; releases x’s monitor", "notify/notifyAll on x, or an interrupt, then BLOCKED until it re-acquires the monitor", "Yes, after re-acquiring"],
  },
  {
    key: "waitT",
    cells: [<code key="c">x.wait(ms)</code>, "TIMED_WAITING; releases the monitor", "as above, or the time runs out", "Yes"],
  },
  { key: "sleep", cells: [<code key="c">Thread.sleep(ms)</code>, "TIMED_WAITING; keeps every monitor it holds", "the time runs out", "Yes"] },
  { key: "join", cells: [<code key="c">t.join()</code>, "WAITING (returns at once if t was never started)", "t terminates", "Yes"] },
  { key: "joinT", cells: [<code key="c">t.join(ms)</code>, "TIMED_WAITING", "t terminates, or the time runs out", "Yes"] },
  {
    key: "park",
    cells: [<code key="c">LockSupport.park()</code>, "WAITING (parking); this is how ReentrantLock and the concurrent queues wait", "unpark(t), or a spurious return", "Returns quietly, flag stays set"],
  },
  { key: "parkN", cells: [<code key="c">parkNanos</code>, "TIMED_WAITING (parking)", "unpark, or the time runs out", "Returns quietly"] },
];

export const DECIDE_THREAD_OPTIONS = ["Platform thread", "Virtual thread"];

export const DECIDE_THREAD_ROWS: DecisionRow[] = [
  {
    question: "Does the task mostly wait (network, database, files) or mostly compute?",
    answers: {
      "Platform thread": "Mostly computes: there are only as many cores as there are, so more threads don’t help",
      "Virtual thread": "Mostly waits: a blocked virtual thread lets go of its carrier, so thousands can wait cheaply",
    },
    examples: {
      "Platform thread": "Resizing uploaded images or computing a report, on a pool sized to the core count",
      "Virtual thread": "A REST endpoint that calls two other services and a database for every request",
    },
  },
  {
    question: "How many run at once?",
    answers: {
      "Platform thread": "Dozens to a few thousand: each one is an OS thread with its own reserved stack",
      "Virtual thread": "Thousands to millions: one per request or task is fine",
    },
    examples: {
      "Platform thread": "A fixed set of Kafka consumer threads, one per partition",
      "Virtual thread": "A chat server holding 50,000 open connections, one thread each",
    },
  },
  {
    question: "Does it need a thread setting a virtual thread can’t have?",
    answers: {
      "Platform thread": "Yes: a priority, non-daemon status, or a long-lived thread you name and watch",
      "Virtual thread": "No: virtual threads are always daemon and always NORM_PRIORITY",
    },
    examples: {
      "Platform thread": "A non-daemon background flusher that must finish writing before the JVM exits",
      "Virtual thread": "Per-request handlers that live for a few hundred milliseconds",
    },
  },
  {
    question: "Is it a long-lived worker, or one short task?",
    answers: {
      "Platform thread": "A long-lived worker, created once and reused (usually in a pool)",
      "Virtual thread": "One short task: create a new one each time, never pool them",
    },
    examples: {
      "Platform thread": "A scheduler thread that ticks every second for the life of the app",
      "Virtual thread": "Fetching 20 product prices in parallel for one page view",
    },
  },
];

export const DECIDE_DAEMON_OPTIONS = ["User (non-daemon) thread", "Daemon thread"];

export const DECIDE_DAEMON_ROWS: DecisionRow[] = [
  {
    question: "If the JVM is shutting down, must this work finish first?",
    answers: {
      "User (non-daemon) thread": "Yes: the JVM won’t begin shutting down while it runs",
      "Daemon thread": "No: it can be cut off mid-way, without its finally blocks running",
    },
    examples: {
      "User (non-daemon) thread": "A batch job writing its last records to a file",
      "Daemon thread": "A cache-cleanup thread that evicts expired entries every minute",
    },
  },
  {
    question: "Does it run forever in a loop with no natural end?",
    answers: {
      "User (non-daemon) thread": "No: as a user thread, a never-ending loop keeps the JVM alive after main returns",
      "Daemon thread": "Yes: make it a daemon so it doesn’t stop the JVM from exiting",
    },
    examples: {
      "User (non-daemon) thread": "A worker that processes one file and returns",
      "Daemon thread": "A metrics reporter that pushes counters every 10 seconds",
    },
  },
  {
    question: "Does it hold resources that need a clean close?",
    answers: {
      "User (non-daemon) thread": "Yes: give it a way to stop (an interrupt or a flag) and wait for it, or use a shutdown hook",
      "Daemon thread": "No, or a lost update is acceptable",
    },
    examples: {
      "User (non-daemon) thread": "A thread that commits a database transaction",
      "Daemon thread": "A thread that refreshes a read-only config snapshot",
    },
  },
];

export const START_RUN_CODE = `val t = Thread { println("on " + Thread.currentThread().name) }

t.run()    // prints "on main": an ordinary call, on the current thread
t.start()  // prints "on Thread-<n>": a new thread calls run()
t.start()  // throws IllegalThreadStateException: a thread starts at most once`;

export const BUILDER_CODE = `// Java 21+: Thread.Builder
val factory = Thread.ofPlatform()
    .name("worker-", 1)                 // worker-1, worker-2, …
    .daemon(true)
    .uncaughtExceptionHandler { t, e -> log.error("worker died threadName={}", t.name, e) }
    .factory()

factory.newThread { pollQueue() }.start()

val v = Thread.ofVirtual().name("request-", 0).start { handle(request) }`;

export const KOTLIN_THREAD_CODE = `import kotlin.concurrent.thread

// Kotlin's helper: creates, configures and (by default) starts a platform thread
val flusher = thread(name = "flusher", isDaemon = false) { flushUntilStopped() }`;

export const WAIT_NOTIFY_CODE = `// Java: Kotlin's Any has no wait()/notify()
synchronized (inbox) {
    while (inbox.isEmpty()) {   // a loop, not an if: wakeups can be spurious
        inbox.wait();           // WAITING; releases inbox's monitor
    }
    message = inbox.take();
}

// another thread
synchronized (inbox) {
    inbox.put(message);
    inbox.notifyAll();          // waiters become BLOCKED until this block exits
}`;

export const JOIN_CODE = `val workers = (1..3).map { i -> thread(name = "worker-$i") { crunch(i) } }

workers.forEach { it.join() }                           // main is WAITING until each one terminates

val finished = workers[0].join(Duration.ofSeconds(2))   // Java 19+: true if it terminated in time`;

export const SPIN_CODE = `// Spinning briefly on a volatile flag, e.g. in a low-latency handoff
while (!ready) {
    Thread.onSpinWait()   // Java 9+: a hint that this is a busy-wait loop
}`;

export const DUMP_COMMANDS = `jcmd                                  # list JVMs and their pids
jcmd <pid> Thread.print               # platform threads (+ mounted virtual threads)
jcmd <pid> Thread.print -l            # also java.util.concurrent locks held
jstack -l <pid>                       # the older tool; "experimental and unsupported"
jcmd <pid> Thread.dump_to_file -format=json threads.json   # every thread, virtual ones too (JDK 21+)`;

export const DUMP_EXCERPT = `"worker-1" #31 [24835] prio=5 os_prio=31 cpu=4.21ms elapsed=12.04s tid=0x… …
   java.lang.Thread.State: TIMED_WAITING (sleeping)
\tat java.lang.Thread.sleep(Thread.java:…)
\tat Worker.run(Worker.kt:18)
\t- locked <0x000000071a2b3c40> (a Inbox)

"worker-2" #32 [25091] prio=5 os_prio=31 cpu=0.38ms elapsed=12.04s tid=0x… …
   java.lang.Thread.State: BLOCKED (on object monitor)
\tat Worker.run(Worker.kt:14)
\t- waiting to lock <0x000000071a2b3c40> (a Inbox)

"worker-3" #33 [25347] prio=5 os_prio=31 cpu=0.51ms elapsed=12.04s tid=0x… …
   java.lang.Thread.State: WAITING (parking)
\tat jdk.internal.misc.Unsafe.park(Native Method)
\t- parking to wait for  <0x000000071a2c0018> (a java.util.concurrent.locks.ReentrantLock$NonfairSync)
\tat java.util.concurrent.locks.LockSupport.park(LockSupport.java:…)`;

export const SOCKET_EXCERPT = `"http-nio-8080-exec-7" #57 …
   java.lang.Thread.State: RUNNABLE
\tat sun.nio.ch.SocketDispatcher.read0(Native Method)
\tat sun.nio.ch.SocketDispatcher.read(SocketDispatcher.java:…)
\tat sun.nio.ch.NioSocketImpl.read(NioSocketImpl.java:…)
\t…
\tat com.example.PaymentClient.charge(PaymentClient.kt:42)`;

export const DEADLOCK_EXCERPT = `Found one Java-level deadlock:
=============================
"worker-1":
  waiting to lock monitor 0x… (object 0x000000071a2b3c40, a Account),
  which is held by "worker-2"

"worker-2":
  waiting to lock monitor 0x… (object 0x000000071a2b3d10, a Account),
  which is held by "worker-1"`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Calling run() instead of start()",
    consequence: "It compiles and works, on the calling thread: no new thread, no concurrency, and the bug only shows up as slowness.",
  },
  {
    mistake: "Catching InterruptedException and carrying on",
    consequence:
      "The exception clears the interrupt flag, so swallowing it erases the request to stop: shutdownNow() and future.cancel(true) stop working. Restore the flag or rethrow.",
  },
  {
    mistake: "Relying on thread priorities for correctness or ordering",
    consequence: "The javadoc doesn’t say what a priority does to scheduling, the OS may ignore it, and on virtual threads it’s ignored outright.",
  },
  {
    mistake: "Forgetting daemon status",
    consequence:
      "A non-daemon background loop keeps the JVM running after main returns; a daemon thread doing real work is cut off at exit without running its finally blocks.",
  },
  {
    mistake: "Reading RUNNABLE in a dump as “busy on a CPU”",
    consequence: "A thread blocked in a socket read is RUNNABLE too. Look at the top frame: a native read() means it’s waiting for the network, not computing.",
  },
  {
    mistake: "Calling wait() or notify() outside synchronized on that object",
    consequence: "IllegalMonitorStateException. And wait() in an if instead of a while misses spurious wakeups and stolen conditions.",
  },
  {
    mistake: "Using sleep() to wait for another thread or to make its writes visible",
    consequence: "sleep has no synchronization semantics (JLS §17.3): a loop on a non-volatile flag may never see the change. Use join(), a latch, or volatile.",
  },
  {
    mistake: "Letting threads die silently",
    consequence: "An uncaught exception ends that thread only, prints to System.err and the JVM carries on. Name your threads and set an uncaught exception handler that logs.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>Threads share one heap but each has its own stack and program counter, which makes them cheaper than processes and is also why they need locks.</>,
  <>A platform thread is an OS thread with a reserved stack (default 1 MB on Linux/x64, 2 MB on AArch64). There’s a real limit on how many you can create.</>,
  <>
    <code>start()</code> creates the thread; <code>run()</code> is just a method. A thread starts at most once.
  </>,
  <>BLOCKED only means waiting for a monitor. wait/join/park are WAITING, sleep and timed calls TIMED_WAITING, and a ReentrantLock waiter shows WAITING (parking).</>,
  <>RUNNABLE includes waiting for a CPU and blocking in native I/O, so a dump full of RUNNABLE threads can still be an app that does nothing.</>,
  <>
    <code>wait()</code> releases the monitor; <code>sleep()</code>, <code>join()</code> and <code>park()</code> keep any monitor the thread holds.
  </>,
  <>The JVM starts shutting down once every started non-daemon thread has ended. Daemon threads still running when it terminates stop mid-method, with no finally blocks.</>,
  <>
    Use <code>jcmd &lt;pid&gt; Thread.print</code> for platform threads and <code>Thread.dump_to_file</code> to include virtual threads.
  </>,
];
