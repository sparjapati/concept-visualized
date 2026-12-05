import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CheckMatrix } from "@/components/concept/check-matrix";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CounterSim } from "@/components/sims/java-concurrency/counter-sim";
import { DeadlockSim } from "@/components/sims/java-concurrency/deadlock-sim";
import { PoolSim } from "@/components/sims/java-concurrency/pool-sim";
import { CounterProvider, LocksProvider, PoolProvider, ShowMeCounter, ShowMeLocks, ShowMePool } from "@/components/sims/java-concurrency/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { LockOrder, Mode, ThreadId } from "@/lib/sim/java-concurrency";
import {
  ATOMIC_CODE,
  COLLECTIONS,
  CONDITION_CODE,
  DCL_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  FAILURES,
  FUTURE_CODE,
  HELPERS,
  INTERRUPT_ANALOGY,
  INTERRUPT_CODE,
  INTERRUPT_TABLE,
  LIMITS_ANALOGY,
  LOCK_CODE,
  MONITOR_ANALOGY,
  NO_SHARE,
  POOL_CODE,
  STATIC_SYNC_CODE,
  SWALLOW_CODE,
  SYNC_CODE,
  SYNC_CONS,
  SYNC_MAP_CODE,
  SYNC_PROS,
  TAKEAWAYS,
  THREE_PROBLEMS,
  VIRTUAL_CODE,
  VOLATILE_CODE,
  WORKER_CODE,
} from "./content";

const SLUG = "java-concurrency";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const BAD: ThreadId[] = [0, 1, 0, 1, 0, 1];

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function ShowMode({ mode, schedule, children }: { mode: Mode; schedule?: ThreadId[]; children: React.ReactNode }) {
  return <ShowMeCounter action={{ type: "set", mode, increments: 1, schedule }}>{children}</ShowMeCounter>;
}

function ShowLocks({ order, schedule, children }: { order: LockOrder; schedule?: ThreadId[]; children: React.ReactNode }) {
  return <ShowMeLocks action={{ type: "set", order, schedule }}>{children}</ShowMeLocks>;
}

export default function JavaConcurrencyPage() {
  return (
    <ConceptPage slug={SLUG}>
      <CounterProvider>
        <LocksProvider>
          <PoolProvider>
            <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
              <p className="text-pretty">
                “If multiple threads access the same mutable state variable without appropriate synchronization, your program is broken.”
              </p>
              <p className="mt-1 text-sm">Brian Goetz, Java Concurrency in Practice</p>
            </blockquote>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
              <div className="lg:order-2">
                <StickySim>
                  <CounterSim />
                </StickySim>
              </div>

              <div className="space-y-14 lg:order-1">
                <Section id="short-answer" title="One story: every tool fixes a weakness of synchronized">
                  <p>
                    Concurrency in Java is one long story: <strong><code>synchronized</code> was the original answer, and almost everything added since
                    exists to fix one of its specific weaknesses.</strong> This page follows that thread: what <code>synchronized</code> guarantees, what it
                    costs, and what replaced each shortcoming, ending at virtual threads. Start with the simulator: two threads each run{" "}
                    <code>count++</code>, and you decide the order their steps run in.
                  </p>
                </Section>

                <Section id="three-problems" title="The three problems concurrency creates">
                  <p>Before any keyword, be clear about what can go wrong. Every tool below answers one or more of these.</p>
                  <DataTable caption="The three problems concurrency creates" columns={["Problem", "What it means", "Example"]} rows={THREE_PROBLEMS} />
                  <p>
                    <code>count++</code> is the atomicity case, and the simulator makes it concrete. Run A’s read, then B’s read, then everything else: both
                    threads add 1 to the same 0 and both write 1. Of the 20 possible schedules, 18 lose an update; only the two where one thread finishes
                    before the other starts get it right. A bug that appears under 90% of schedules still hides, because real schedulers rarely interleave at
                    the worst instant.
                  </p>
                  <Row>
                    <ShowMode mode="plain" schedule={BAD}>
                      Show me: a lost update
                    </ShowMode>
                    <ShowMode mode="volatile" schedule={BAD}>
                      Show me: volatile doesn’t help
                    </ShowMode>
                  </Row>
                  <p>
                    The rules for what one thread is guaranteed to see of another are the <strong>Java Memory Model</strong>, expressed as{" "}
                    <strong>happens-before</strong> relationships, covered in full in{" "}
                    <Link href="/concepts/java-memory-model/" className={link}>
                      the Java Memory Model
                    </Link>
                    :
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>Everything earlier in the same thread happens-before what follows it (program order).</>,
                      <>
                        Releasing a monitor (exiting <code>synchronized</code>) happens-before any later acquisition of that same monitor.
                      </>,
                      <>
                        A write to a <code>volatile</code> field happens-before every later read of it.
                      </>,
                      <>
                        <code>Thread.start()</code> happens-before anything the new thread does; everything a thread does happens-before another thread’s{" "}
                        <code>join()</code> returns.
                      </>,
                      <>
                        A <code>final</code> field’s value set in a constructor is visible to any thread that safely receives the reference.
                      </>,
                    ]}
                  />
                  <p>
                    A <strong>race condition</strong> is correctness that depends on timing. A <strong>data race</strong> is unsynchronised concurrent access
                    to a shared mutable field: the memory model gives you no guarantees at all, which is why “it worked on my laptop” means nothing.
                  </p>
                </Section>

                <Section id="synchronized" title="synchronized: the original tool">
                  <p>
                    Every Java object has an invisible <strong>monitor</strong> (intrinsic lock). <code>synchronized</code> acquires it, and only one thread
                    can hold it at a time.
                  </p>
                  <CodeBlock language="kotlin" code={SYNC_CODE} />
                  <p>
                    The third form has no direct Kotlin spelling, so here Java is the clearest: a <code>static synchronized</code> method locks the{" "}
                    <code>Class</code> object, not an instance (Java-only syntax).
                  </p>
                  <CodeBlock language="java" code={STATIC_SYNC_CODE} />
                  <p>
                    <strong>It gives you both guarantees at once, which is the part people forget:</strong>
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>Mutual exclusion:</strong> one thread inside the block at a time, so <code>count++</code> becomes atomic.
                      </>,
                      <>
                        <strong>Visibility and ordering:</strong> on exit everything the thread wrote is published; on entry the thread sees everything the
                        previous holder published. A lock is not just mutual exclusion; it is a memory barrier.
                      </>,
                    ]}
                  />
                  <Row>
                    <ShowMode mode="synchronized">Show me: the same counter, synchronized</ShowMode>
                  </Row>
                  <p>
                    In the simulator, once one thread takes the lock the other’s button reads “Waiting for lock”, and every one of the 2 possible schedules
                    ends at the full count. Other properties:
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>Reentrant:</strong> the thread already holding a monitor can re-enter it, so a <code>synchronized</code> method calling
                        another on the same object doesn’t self-deadlock.
                      </>,
                      <>
                        It compiles to <code>monitorenter</code>/<code>monitorexit</code> bytecode (or an <code>ACC_SYNCHRONIZED</code> method flag), and
                        the JVM <strong>releases the lock automatically, even if the block throws</strong>. That is its single biggest safety advantage.
                      </>,
                      <>
                        Threads coordinate with <code>wait()</code>/<code>notify()</code>/<code>notifyAll()</code>, which may only be called while holding
                        that object’s monitor.
                      </>,
                    ]}
                  />
                  <SubHeading>Real-life analogy: the single bathroom key</SubHeading>
                  <Analogy items={MONITOR_ANALOGY} />
                  <p>The inflexibility is the same list, item for item:</p>
                  <Analogy items={LIMITS_ANALOGY} />
                  <SubHeading>Pros and cons</SubHeading>
                  <ProsCons pros={<BulletList items={SYNC_PROS} />} cons={<BulletList items={SYNC_CONS} />} />
                  <Callout tone="side">
                    Two historical notes. <strong>Biased locking</strong>, an optimisation for uncontended locks, was disabled by default in JDK 15 and removed
                    in JDK 18. And until JDK 24 a <code>synchronized</code> block would <strong>pin a virtual thread</strong> to its carrier (see virtual
                    threads below).
                  </Callout>
                </Section>

                <Section id="volatile" title="Fixing visibility only: volatile">
                  <p>If the problem is only visibility, a lock is overkill.</p>
                  <CodeBlock language="kotlin" code={VOLATILE_CODE} />
                  <p>
                    <code>volatile</code> guarantees visibility and prevents reordering around the access, but <strong>not atomicity</strong>. A volatile{" "}
                    <code>count++</code> is still a broken read-modify-write, exactly as the simulator’s <em>volatile int</em> mode shows: its 20 schedules give
                    the same 18 lost updates as a plain int. Use it for flags, and for the safe-publication reference in double-checked locking, and nothing
                    more.
                  </p>
                  <CodeBlock language="kotlin" caption="Double-checked locking" code={DCL_CODE} />
                </Section>

                <Section id="atomics" title="Fixing “blocking is too expensive”: atomics and CAS">
                  <p>
                    <code>java.util.concurrent.atomic</code> replaces locking with a hardware instruction, <strong>compare-and-swap (CAS)</strong>: “if the
                    value is still <code>x</code>, set it to <code>y</code>, atomically; otherwise tell me you failed and I’ll retry.”
                  </p>
                  <CodeBlock language="kotlin" code={ATOMIC_CODE} />
                  <Row>
                    <ShowMode mode="atomic" schedule={BAD}>
                      Show me: the same bad schedule, with CAS
                    </ShowMode>
                  </Row>
                  <p>
                    Run the same interleaving that lost an update and watch B’s compare-and-set fail, because <code>count</code> is no longer what B read, so
                    B goes round again with the fresh value. All 20 schedules end at 2; 18 of them needed a retry.
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>Non-blocking and lock-free:</strong> a thread never sleeps; it retries. No deadlock, no priority inversion.
                      </>,
                      <>
                        Good for a <strong>single</strong> variable. Several related variables still need a lock (or an immutable object swapped atomically
                        through an <code>AtomicReference</code>).
                      </>,
                      <>
                        Under heavy contention CAS retries burn CPU, which is what <code>LongAdder</code>/<code>LongAccumulator</code> fix by striping
                        across cells and summing on read.
                      </>,
                      <>
                        The <strong>ABA problem</strong>: a value can change A → B → A between your read and your CAS. <code>AtomicStampedReference</code>{" "}
                        adds a version stamp when that matters.
                      </>,
                    ]}
                  />
                </Section>

                <Section id="locks" title="Fixing “the lock is too rigid”: explicit locks">
                  <p>
                    <code>ReentrantLock</code> is <code>synchronized</code> with all the missing knobs.
                  </p>
                  <CodeBlock language="kotlin" code={LOCK_CODE} />
                  <p>
                    For the plain blocking case Kotlin’s <code>lock.withLock {"{ ... }"}</code> writes the <code>try/finally</code> for you.
                  </p>
                  <Row>
                    <ShowMode mode="trylock" schedule={[0, 1, 0, 0, 0, 0]}>
                      Show me: tryLock giving up
                    </ShowMode>
                  </Row>
                  <p>
                    With <code>tryLock</code> and no waiting, the second thread finds the lock busy and declines its increment instead of queueing. Nothing is
                    corrupted, but the count comes out short by design: the caller must decide what “couldn’t get the lock” means.
                  </p>
                  <CheckMatrix
                    criterion="Capability"
                    options={[
                      { key: "sync", label: <code>synchronized</code> },
                      { key: "rl", label: <code>ReentrantLock</code> },
                    ]}
                    rows={[
                      { label: "tryLock() / timed acquisition", values: { sync: false, rl: true } },
                      { label: "Interruptible while waiting", values: { sync: false, rl: true } },
                      { label: "Fairness policy", note: "at a throughput cost", values: { sync: false, rl: true } },
                      { label: "Multiple condition queues", note: "synchronized has one per object", values: { sync: false, rl: true } },
                      { label: "Lock across method boundaries / hand-over-hand", values: { sync: false, rl: true } },
                      { label: "Query state (isLocked, getQueueLength)", values: { sync: false, rl: true } },
                      { label: "Auto-release on exception", note: "ReentrantLock needs unlock() in a finally", values: { sync: true, rl: false } },
                    ]}
                  />
                  <p>
                    <strong>Multiple conditions</strong> are the big correctness win: a bounded buffer can wake only the threads that can actually proceed.
                  </p>
                  <CodeBlock language="kotlin" code={CONDITION_CODE} />
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong><code>ReentrantReadWriteLock</code>:</strong> many concurrent readers, one exclusive writer. A win only when reads dominate and
                        are non-trivial; write-heavy use makes it slower than a plain lock, and readers can starve writers.
                      </>,
                      <>
                        <strong><code>StampedLock</code>:</strong> adds <strong>optimistic reads</strong>: read without locking, then <code>validate()</code> the
                        stamp and retry if a writer intervened. Fastest of the three for read-mostly data, but not reentrant and easy to misuse.
                      </>,
                    ]}
                  />
                  <Callout emphasis>
                    Use <code>synchronized</code> by default, since it can’t leak, and reach for <code>ReentrantLock</code> only when you specifically need a
                    timeout, interruptibility, fairness or multiple conditions.
                  </Callout>
                </Section>

                <Section id="interruption" title="Interruption: what “interruptible while waiting” means">
                  <p>
                    Java has <strong>no safe way to kill a thread</strong>: <code>Thread.stop()</code> was deprecated for decades and, since JDK 20, always
                    throws <code>UnsupportedOperationException</code>, because it could abort a thread mid-update and leave objects broken. What exists instead
                    is <strong>cooperative cancellation</strong>: <code>t.interrupt()</code> sets a flag on the thread and asks it to stop. Whether anything
                    happens depends entirely on what that thread is doing.
                  </p>
                  <p>A thread notices an interrupt in one of two ways:</p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>It’s parked at a blocking call that takes part in the protocol:</strong> that call throws <code>InterruptedException</code>{" "}
                        immediately.
                      </>,
                      <>
                        <strong>It’s running code:</strong> nothing happens automatically; the code must poll{" "}
                        <code>Thread.currentThread().isInterrupted</code> and decide to stop.
                      </>,
                    ]}
                  />
                  <p>That is where <code>synchronized</code> and <code>ReentrantLock</code> differ:</p>
                  <CodeBlock language="kotlin" code={INTERRUPT_CODE} />
                  <p>
                    The distinction is <strong>acquiring</strong> versus <strong>waiting inside</strong>. <code>Object.wait()</code> <em>is</em> interruptible:
                    once inside a <code>synchronized</code> block, an interrupt during <code>wait()</code> throws (after re-acquiring the monitor). Only the{" "}
                    <em>entry</em> to the monitor ignores interrupts. And <code>lock.lock()</code> is just as uninterruptible as <code>synchronized</code>:
                    you must call <code>lockInterruptibly()</code> or <code>tryLock(timeout)</code>.
                  </p>
                  <DataTable columns={["Responds to interrupt()", "Ignores it"]} rows={INTERRUPT_TABLE} caption="What responds to interrupt" />
                  <p>
                    <strong>The contract that gets broken constantly:</strong> when a method throws <code>InterruptedException</code>, the flag is{" "}
                    <strong>cleared</strong>, so swallowing it destroys the information that cancellation was requested.
                  </p>
                  <CodeBlock language="kotlin" code={SWALLOW_CODE} />
                  <p>The canonical worker loop combines both detection mechanisms:</p>
                  <CodeBlock language="kotlin" code={WORKER_CODE} />
                  <p>
                    <strong>Why it matters:</strong> <code>ExecutorService.shutdownNow()</code> works by interrupting its workers, and{" "}
                    <code>future.cancel(true)</code> does the same to one task. If your tasks block in a way that ignores interrupts, both are silently
                    useless: the pool won’t stop, the app won’t shut down cleanly, and a container orchestrator eventually sends SIGKILL. An uninterruptible
                    wait plus a deadlock is permanent.
                  </p>
                  <p>
                    <strong>Diagnosing it:</strong> a thread dump (<code>jstack</code>) tells the two apart directly. <code>BLOCKED (on object monitor)</code>{" "}
                    means stuck entering a <code>synchronized</code> block (uninterruptible); <code>WAITING (parking)</code> on an{" "}
                    <code>AbstractQueuedSynchronizer</code> means it’s in a lock or queue that can be interrupted.
                  </p>
                  <SubHeading>Analogy, extending the bathroom key</SubHeading>
                  <Analogy items={INTERRUPT_ANALOGY} />
                </Section>
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
              <div className="lg:order-2">
                <StickySim>
                  <DeadlockSim />
                </StickySim>
              </div>
              <div className="space-y-14 lg:order-1">
                <Section id="failure-modes" title="The classic failure modes">
                  <p>
                    Locks fix lost updates and introduce a new failure of their own. <strong>Deadlock</strong> needs two locks and two threads that take them
                    in opposite order: A holds X and wants Y, B holds Y and wants X, and neither can ever proceed.
                  </p>
                  <Row>
                    <ShowLocks order="opposite" schedule={[0, 1]}>
                      Show me: a deadlock
                    </ShowLocks>
                    <ShowLocks order="same">Show me: a global lock order</ShowLocks>
                    <ShowLocks order="trylock" schedule={[0, 1, 1]}>
                      Show me: tryLock backing off
                    </ShowLocks>
                  </Row>
                  <p>
                    With opposite orders only some schedules deadlock (the simulator counts them), which is why deadlocks survive testing and strike in
                    production. Two fixes break the cycle: <strong>acquire locks in one global order</strong>, so nobody can hold the later lock while waiting
                    for the earlier one, or <strong>give up</strong> with a <code>tryLock</code> timeout, release what you hold and retry.
                  </p>
                  <DataTable columns={["Failure", "What happens", "Prevention"]} rows={FAILURES} caption="Classic concurrency failure modes" />
                </Section>
              </div>
            </div>

            <div className="max-w-3xl space-y-14">
              <Section id="collections" title="Fixing “I’m locking a whole collection”: concurrent collections">
                <p>
                  The old approach wrapped a collection in one big lock (<code>Hashtable</code>, <code>Vector</code>, <code>Collections.synchronizedMap</code>).
                  Every operation was then <strong>serialised</strong>, forced to run strictly one at a time, so ten threads calling <code>get()</code> queue up
                  behind each other and you gain no parallelism at all. (This is “serialise” in the sense of sequencing operations in time, as in a
                  database’s <code>SERIALIZABLE</code> isolation level or Amdahl’s law, not turning an object into bytes.) And compound operations were still
                  broken:
                </p>
                <CodeBlock language="kotlin" code={SYNC_MAP_CODE} />
                <p>
                  <code>java.util.concurrent</code> replaces the single lock with finer-grained coordination:
                </p>
                <DataTable columns={["Collection", "Mechanism", "Use it for"]} rows={COLLECTIONS} caption="Concurrent collections" />
                <p>
                  Two caveats: <code>ConcurrentHashMap.size()</code> is an estimate, since there is no global lock to give an exact answer, and its iterators
                  are <strong>weakly consistent</strong>: they reflect some state and never throw, but aren’t a snapshot.
                </p>
              </Section>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
              <div className="lg:order-2">
                <StickySim>
                  <PoolSim />
                </StickySim>
              </div>
              <div className="space-y-14 lg:order-1">
                <Section id="executors" title="Fixing “I’m managing threads by hand”: executors and futures">
                  <p>
                    Creating a <code>new Thread()</code> per task is expensive (about 1 MB of stack each, plus OS scheduling) and unbounded: one traffic spike
                    and you’re out of memory. The <strong>executor framework</strong> separates what to run from the thread that runs it.
                  </p>
                  <CodeBlock language="kotlin" code={POOL_CODE} />
                  <p>
                    <strong>Pool sizing.</strong> CPU-bound work wants roughly <code>cores</code> threads, since more only adds context switching. I/O-bound
                    work wants more, because threads sit blocked. The classic formula is{" "}
                    <code>threads = cores × target utilisation × (1 + wait ÷ compute)</code>. In the simulator a task that waits 90 ms and computes 10 ms
                    needs 8 × (1 + 9) = 80 threads to keep 8 cores busy; below that the pool, not the CPU, is the limit.
                  </p>
                  <Row>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 0, poolSize: 8, kind: "fixed", arrivalPerSec: 1000 } }}>
                      Show me: CPU-bound, pool = cores
                    </ShowMePool>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, poolSize: 16, kind: "fixed", arrivalPerSec: 1000 } }}>
                      Show me: I/O-bound, too few threads
                    </ShowMePool>
                  </Row>
                  <p>
                    <strong>The trap:</strong> <code>Executors.newFixedThreadPool()</code> uses an <strong>unbounded</strong> queue, so overload becomes silent
                    memory growth instead of pushback. In production construct a <code>ThreadPoolExecutor</code> with a <strong>bounded</strong> queue and an
                    explicit rejection policy (<code>AbortPolicy</code>, or <code>CallerRunsPolicy</code> for natural backpressure).
                  </p>
                  <Row>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, poolSize: 16, kind: "fixed", arrivalPerSec: 1500, queueCapacity: null } }}>
                      Show me: an unbounded queue under overload
                    </ShowMePool>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, poolSize: 16, kind: "fixed", arrivalPerSec: 1500, queueCapacity: 100 } }}>
                      Show me: a bounded queue
                    </ShowMePool>
                  </Row>
                  <p>
                    <code>Future.get()</code> blocks, which throws away the point of asynchrony. <strong>CompletableFuture</strong> composes instead:
                  </p>
                  <CodeBlock language="kotlin" code={FUTURE_CODE} />
                  <p>
                    Without an explicit executor, the <code>*Async</code> methods run on <strong><code>ForkJoinPool.commonPool()</code></strong>, shared
                    process-wide and sized to <code>cores - 1</code>. Blocking I/O there (or inside a <strong>parallel stream</strong>, which uses the same
                    pool) starves everything else in the JVM. <code>ForkJoinPool</code> itself is built for <strong>work-stealing</strong> divide-and-conquer
                    CPU work (<code>RecursiveTask</code>), not for blocking calls.
                  </p>
                  <SubHeading>Coordination helpers</SubHeading>
                  <p>
                    All in <code>java.util.concurrent</code>, all built on <code>AbstractQueuedSynchronizer</code>:
                  </p>
                  <DataTable columns={["Class", "Meaning", "Typical use"]} rows={HELPERS} caption="Coordination helpers" />
                </Section>
              </div>
            </div>

            <div className="max-w-3xl space-y-14">
              <Section id="virtual-threads" title="Fixing “threads are too expensive”: virtual threads (Java 21+)">
                <p>
                  Platform threads map 1:1 to OS threads, so “thread per request” caps out in the low thousands, which is why the industry moved to thread
                  pools, then to callback and reactive styles that are fast but hard to read and debug.
                </p>
                <p>
                  <strong>Virtual threads</strong> (Project Loom, final in <strong>Java 21</strong>) are scheduled by the JVM onto a small pool of{" "}
                  <strong>carrier</strong> platform threads. When a virtual thread blocks on I/O, the JVM <strong>unmounts</strong> it from its carrier, which
                  then runs something else. Blocking becomes cheap, so simple sequential code scales.
                </p>
                <CodeBlock language="kotlin" code={VIRTUAL_CODE} />
                <Row>
                  <ShowMePool action={{ type: "set", patch: { waitMs: 90, kind: "virtual", arrivalPerSec: 1500 } }}>
                    Show me: virtual threads, I/O-bound
                  </ShowMePool>
                </Row>
                <p>
                  In the sizing simulator, switching to virtual threads removes the pool-size limit: capacity jumps to the CPU’s ceiling, and the “threads
                  needed” figure (about 80 in flight for this workload) is no longer a number you tune. What changes in how you write code:
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Don’t pool virtual threads.</strong> They’re cheap and disposable; pooling reinstates the limit you were escaping. Use a
                      semaphore if you need to limit concurrency to a resource.
                    </>,
                    <>
                      <strong>Blocking is fine again:</strong> plain <code>InputStream</code>/JDBC/<code>HttpClient</code> calls, sequential and debuggable,
                      instead of reactive chains. Stack traces make sense again.
                    </>,
                    <>
                      <strong><code>ThreadLocal</code> becomes a liability</strong> at a million threads; <strong><code>ScopedValue</code></strong> (finalised in
                      JDK 25) is the replacement for passing context down a call chain.
                    </>,
                    <>
                      <strong>Pinning:</strong> in JDK 21–23, blocking inside a <code>synchronized</code> block pinned the carrier thread and could starve
                      the scheduler, hence the old advice to prefer <code>ReentrantLock</code> in virtual threads. <strong>JDK 24 (JEP 491) removed that
                      limitation</strong>, so <code>synchronized</code> no longer pins. Still avoid blocking while holding any lock.
                    </>,
                    <>Virtual threads don’t make CPU-bound work faster: they solve waiting, not computing.</>,
                    <>
                      <strong>Structured concurrency</strong> (<code>StructuredTaskScope</code>, still a preview API as of JDK 25) makes a group of subtasks
                      a single unit: fork children, join them, and cancellation and errors propagate as a scope instead of leaking orphan tasks.
                    </>,
                  ]}
                />
              </Section>

              <Section id="dont-share" title="The safest tool of all: don’t share mutable state">
                <p>Every mechanism above manages shared mutable state. Removing the sharing removes the problem.</p>
                <BulletList spacing="relaxed" items={NO_SHARE} />
              </Section>
            </div>

            <Section id="how-to-decide" title="Which tool for which problem?">
              <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
              <div className="max-w-3xl">
                <Callout emphasis>
                  Start by not sharing. When you must share, pick the smallest tool that covers the invariant: <code>volatile</code> for one flag, an atomic
                  for one value, <code>synchronized</code> for several fields, an explicit lock only for the extra knobs.
                </Callout>
              </div>
            </Section>

            <div className="max-w-3xl space-y-14">
              <Section id="connections" title="Where this connects">
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <Link href="/concepts/java-memory-model/" className={link}>
                        The Java Memory Model
                      </Link>
                      : the rules underneath every tool here, and what the JMM guarantees when nothing creates an edge.
                    </>,
                    <>
                      <Link href="/concepts/redis-single-threaded/" className={link}>
                        Why Redis is single-threaded
                      </Link>
                      : the opposite design, avoiding all of this by having exactly one thread.
                    </>,
                    <>
                      <Link href="/concepts/scheduler-internals/" className={link}>
                        Scheduler internals
                      </Link>
                      : the delay-queue executor behind <code>@Scheduled</code> is one of these pools.
                    </>,
                  ]}
                />
              </Section>

              <Section id="key-takeaways" title="Key takeaways">
                <Takeaways items={TAKEAWAYS} />
              </Section>
            </div>
          </PoolProvider>
        </LocksProvider>
      </CounterProvider>
    </ConceptPage>
  );
}
