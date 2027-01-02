import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CheckMatrix } from "@/components/concept/check-matrix";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CounterSim } from "@/components/sims/java-concurrency/counter-sim";
import { DeadlockSim } from "@/components/sims/java-concurrency/deadlock-sim";
import { PoolSim } from "@/components/sims/java-concurrency/pool-sim";
import { CounterProvider, LocksProvider, PoolProvider, ShowMeCounter, ShowMeLocks, ShowMePool } from "@/components/sims/java-concurrency/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { LockOrder, Mode, ThreadId } from "@/lib/sim/java-concurrency";
import { conceptMetadata } from "@/lib/metadata";
import {
  ATOMIC_CODE,
  COLLECTIONS,
  DCL_CODE,
  DECIDE_OPTIONS,
  DECIDE_PAGES,
  DECIDE_ROWS,
  FAILURES,
  INTERRUPT_ANALOGY,
  INTERRUPT_CODE,
  INTERRUPT_TABLE,
  LIMITS_ANALOGY,
  LOCK_CODE,
  MONITOR_ANALOGY,
  MUTEX_CODE,
  MUTEX_ROWS,
  NO_SHARE,
  PITFALLS,
  POOL_CODE,
  SERIES,
  SWALLOW_CODE,
  SYNC_CODE,
  SYNC_MAP_CODE,
  TAKEAWAYS,
  THREE_PROBLEMS,
  VIRTUAL_CODE,
  VOLATILE_CODE,
  WORKER_CODE,
} from "./content";

const SLUG = "java-concurrency";

export const metadata: Metadata = conceptMetadata(SLUG);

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

function GoDeeper({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <p>
      <ConceptLink slug={slug} className="font-medium text-flow-primary underline-offset-4 hover:underline">
        Go deeper → {children}
      </ConceptLink>
    </p>
  );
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
                <Section id="short-answer" title="Shared state: three problems, one story">
                  <p>
                    Threads that share mutable data need protecting, and in Java that is one long story:{" "}
                    <strong><code>synchronized</code> was the original answer, and almost everything added since exists to fix one of its specific
                    weaknesses.</strong> This page is the hub for that story. It names the three problems, then gives each tool a short section: the
                    problem it solves, a minimal snippet, what it costs, and a link to the page that covers it in depth. Start with the simulator: two
                    threads each run <code>count++</code>, and you decide the order their steps run in.
                  </p>
                </Section>

                <Section id="where-this-fits" title="Where this fits">
                  <p>
                    This page is the third stop of the multithreading series. Running work is the{" "}
                    <Link href="/concepts/java-multithreading/" className={link}>
                      overview
                    </Link>
                    ’s story; protecting what threads share is this one’s. In learning order:
                  </p>
                  <ol className="space-y-2">
                    {SERIES.map((page, i) => (
                      <li key={page.slug} className="flex gap-3">
                        <span aria-hidden className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                          {i + 1}.
                        </span>
                        <span>
                          {page.slug === SLUG ? (
                            <strong>{page.title}</strong>
                          ) : (
                            <ConceptLink slug={page.slug} className={link}>
                              {page.title}
                            </ConceptLink>
                          )}
                          <span className="text-muted-foreground">: {page.blurb}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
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
                    <strong>happens-before</strong> relationships:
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
                  <GoDeeper slug="java-memory-model">The Java Memory Model</GoDeeper>
                </Section>

                <Section id="mutex" title="Mutex: the idea behind every lock">
                  <p>
                    A <strong>mutex</strong> (mutual exclusion lock) guards a <strong>critical section</strong>, a stretch of code that touches shared
                    state, so that at most one thread runs it at a time. Every lock on this page is a mutex with extras. Four properties define it:
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>Mutual exclusion:</strong> while one thread holds it, every other thread that asks waits (or, with a try, gives up).
                      </>,
                      <>
                        <strong>One owner:</strong> the mutex remembers which thread holds it.
                      </>,
                      <>
                        <strong>Only the owner releases:</strong> <code>ReentrantLock.unlock()</code> from any other thread throws{" "}
                        <code>IllegalMonitorStateException</code>, and <code>synchronized</code> releases only when the owner leaves its block.
                      </>,
                      <>
                        <strong>Reentrancy:</strong> both Java mutexes let the owner acquire again without blocking itself; a hold count goes up and the
                        mutex is free only when it is back to zero.
                      </>,
                    ]}
                  />
                  <p>
                    A <strong>semaphore</strong> is the related tool people confuse it with. It holds N <strong>permits</strong> and has no owner, so it
                    caps how many threads are inside rather than guaranteeing one. Java’s <code>Semaphore</code> javadoc is explicit that a thread may
                    release a permit it never acquired; a one-permit (“binary”) semaphore therefore excludes like a mutex, but it is not reentrant and does
                    not check who releases it.
                  </p>
                  <DataTable caption="Mutex versus semaphore" columns={["", "Mutex", "Semaphore"]} rows={MUTEX_ROWS} />
                  <CodeBlock language="kotlin" code={MUTEX_CODE} />
                  <p>
                    <strong>Analogy:</strong> a mutex is a single room key with your name written on the tag while you hold it (<strong>the owner</strong>);
                    only you can hang it back (<strong>only the owner releases</strong>), and holding it already gets you into the inner cubicle too (
                    <strong>reentrancy</strong>). A semaphore is a car park with N spaces and a counter at the barrier (<strong>the permits</strong>): the
                    barrier lifts while the count is above zero and counts any car that leaves, without asking which car came in (
                    <strong>no owner</strong>).
                  </p>
                  <GoDeeper slug="java-synchronized">synchronized and monitors, the mutex every object carries</GoDeeper>
                  <p>
                    Semaphores in practice:{" "}
                    <Link href="/concepts/java-thread-coordination/#semaphore" className={link}>
                      Coordinating threads: Semaphore
                    </Link>
                    .
                  </p>
                </Section>

                <Section id="synchronized" title="synchronized: the original tool">
                  <p>
                    <strong>Problem it solves:</strong> <code>count++</code> and every other multi-step update. Every Java object has an invisible{" "}
                    <strong>monitor</strong>, a reentrant mutex; <code>synchronized</code> acquires it, and only one thread can hold it at a time. A{" "}
                    <code>static synchronized</code> method locks the <code>Class</code> object instead of an instance.
                  </p>
                  <CodeBlock language="kotlin" code={SYNC_CODE} />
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
                      <>
                        <strong>Can’t leak:</strong> the JVM releases the monitor even when the block throws.
                      </>,
                    ]}
                  />
                  <Row>
                    <ShowMode mode="synchronized">Show me: the same counter, synchronized</ShowMode>
                  </Row>
                  <p>
                    In the simulator, once one thread takes the lock the other’s button reads “Waiting for lock”, and every one of the 2 possible schedules
                    ends at the full count.
                  </p>
                  <SubHeading>Real-life analogy: the single bathroom key</SubHeading>
                  <Analogy items={MONITOR_ANALOGY} />
                  <SubHeading>What it costs: the weaknesses everything below fixes</SubHeading>
                  <Analogy items={LIMITS_ANALOGY} />
                  <GoDeeper slug="java-synchronized">synchronized and monitors: lock states, wait/notify, misuse</GoDeeper>
                </Section>

                <Section id="volatile" title="Fixing visibility only: volatile">
                  <p>
                    <strong>Problem it solves:</strong> a flag one thread writes and others only read. A lock is overkill for that.
                  </p>
                  <CodeBlock language="kotlin" code={VOLATILE_CODE} />
                  <p>
                    <strong>Cost:</strong> <code>volatile</code> guarantees visibility and prevents reordering around the access, but{" "}
                    <strong>not atomicity</strong>. A volatile <code>count++</code> is still a broken read-modify-write, exactly as the simulator’s{" "}
                    <em>volatile int</em> mode shows: its 20 schedules give the same 18 lost updates as a plain int. Use it for flags and for the
                    safe-publication reference in double-checked locking, and nothing more.
                  </p>
                  <CodeBlock language="kotlin" caption="Double-checked locking" code={DCL_CODE} />
                  <GoDeeper slug="java-memory-model">The Java Memory Model: why the write can be invisible at all</GoDeeper>
                </Section>

                <Section id="atomics" title="Fixing “blocking is too expensive”: atomics and CAS">
                  <p>
                    <strong>Problem it solves:</strong> a lock parks waiting threads, which is costly for a one-variable update.{" "}
                    <code>java.util.concurrent.atomic</code> uses a hardware instruction instead, <strong>compare-and-swap (CAS)</strong>: “if the value is
                    still <code>x</code>, set it to <code>y</code>, atomically; otherwise tell me you failed and I’ll retry.”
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
                  <p>
                    <strong>Cost:</strong> it covers a <strong>single</strong> variable (several related ones still need a lock, or an immutable object
                    swapped through an <code>AtomicReference</code>); retries burn CPU under heavy contention, which <code>LongAdder</code> fixes by
                    striping; and a value can change A → B → A between your read and your CAS (the <strong>ABA problem</strong>).
                  </p>
                  <GoDeeper slug="java-atomics">Atomics and CAS: the retry loop, ABA, LongAdder</GoDeeper>
                </Section>

                <Section id="locks" title="Fixing “the lock is too rigid”: explicit locks">
                  <p>
                    <strong>Problem it solves:</strong> every weakness of <code>synchronized</code> listed above. <code>ReentrantLock</code> is the same
                    reentrant mutex with the missing knobs.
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
                      { label: "Auto-release on exception", note: "ReentrantLock needs unlock() in a finally", values: { sync: true, rl: false } },
                    ]}
                  />
                  <p>
                    <strong>Cost:</strong> forget the <code>finally {"{ unlock() }"}</code> and the lock leaks forever. For read-mostly data,{" "}
                    <code>ReentrantReadWriteLock</code> lets readers share and <code>StampedLock</code> adds optimistic reads; multiple{" "}
                    <code>Condition</code>s are covered in{" "}
                    <Link href="/concepts/java-thread-coordination/#lock-condition" className={link}>
                      Coordinating threads
                    </Link>
                    .
                  </p>
                  <Callout emphasis>
                    Use <code>synchronized</code> by default, since it can’t leak, and reach for <code>ReentrantLock</code> only when you specifically need a
                    timeout, interruptibility, fairness or multiple conditions.
                  </Callout>
                  <GoDeeper slug="java-locks">Explicit locks: ReentrantLock, ReadWriteLock, StampedLock</GoDeeper>
                </Section>

                <Section id="interruption" title="Interruption: what “interruptible while waiting” means">
                  <p>
                    Java has <strong>no way to kill a thread</strong>. <code>Thread.stop()</code> could abort a thread mid-update and leave objects
                    broken, so it was deprecated in JDK 1.2, deprecated for removal in JDK 18, made to always throw{" "}
                    <code>UnsupportedOperationException</code> in JDK 20, and{" "}
                    <a href="https://www.oracle.com/java/technologies/javase/26-relnote-issues.html" className={link} target="_blank" rel="noreferrer">
                      removed in JDK 26
                    </a>
                    : code that calls it no longer compiles, and old bytecode that calls it gets <code>NoSuchMethodError</code>. What exists instead is{" "}
                    <strong>cooperative cancellation</strong>: <code>t.interrupt()</code> sets a flag on the thread and asks it to stop. Whether anything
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
                    production. Two fixes break the cycle: <strong>acquire locks in one global order</strong>, or <strong>give up</strong> with a{" "}
                    <code>tryLock</code> timeout, release what you hold and retry.
                  </p>
                  <DataTable columns={["Failure", "What happens", "Prevention"]} rows={FAILURES} caption="Classic concurrency failure modes" />
                  <GoDeeper slug="java-deadlock">Deadlock, livelock and starvation: the four conditions and thread dumps</GoDeeper>
                </Section>
              </div>
            </div>

            <div className="max-w-3xl space-y-14">
              <Section id="collections" title="Fixing “I’m locking a whole collection”: concurrent collections">
                <p>
                  <strong>Problem it solves:</strong> the old approach wrapped a collection in one big lock (<code>Hashtable</code>, <code>Vector</code>,{" "}
                  <code>Collections.synchronizedMap</code>), so ten threads calling <code>get()</code> queued behind each other, and compound operations were
                  still broken:
                </p>
                <CodeBlock language="kotlin" code={SYNC_MAP_CODE} />
                <p>
                  <code>java.util.concurrent</code> replaces the single lock with finer-grained coordination and atomic compound operations:
                </p>
                <DataTable columns={["Collection", "Mechanism", "Use it for"]} rows={COLLECTIONS} caption="Concurrent collections" />
                <p>
                  <strong>Cost:</strong> no global lock means no global answer: <code>ConcurrentHashMap.size()</code> is an estimate under concurrent updates,
                  and iterators are <strong>weakly consistent</strong>, never throwing but not a snapshot.
                </p>
                <GoDeeper slug="java-concurrent-collections">Concurrent collections: what each makes safe and what it doesn’t</GoDeeper>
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
                    <strong>Problem it solves:</strong> a <code>new Thread()</code> per task is expensive and unbounded, so one traffic spike can exhaust
                    memory. The <strong>executor framework</strong> separates what to run from the thread that runs it.
                  </p>
                  <CodeBlock language="kotlin" code={POOL_CODE} />
                  <p>
                    <strong>Cost:</strong> now the pool size is a number you must get right. Blocked threads still hold their slot, so I/O-bound work needs
                    far more threads than cores; in the simulator a task that waits 90 ms and computes 10 ms needs about 80 threads to keep 8 cores busy.
                    And <code>Executors.newFixedThreadPool()</code> uses an <strong>unbounded</strong> queue, so overload becomes silent memory growth.
                  </p>
                  <Row>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, poolSize: 16, kind: "fixed", arrivalPerSec: 1000 } }}>
                      Show me: I/O-bound, too few threads
                    </ShowMePool>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, poolSize: 16, kind: "fixed", arrivalPerSec: 1500, queueCapacity: 100 } }}>
                      Show me: a bounded queue under overload
                    </ShowMePool>
                  </Row>
                  <p>
                    <code>Future.get()</code> blocks the caller; <code>CompletableFuture</code> chains steps instead, and should be given your own executor
                    rather than the shared <code>ForkJoinPool.commonPool()</code>. <code>ForkJoinPool</code> itself is built for work-stealing,
                    divide-and-conquer CPU work. Making threads wait for each other (latches, barriers, semaphores, <code>BlockingQueue</code>) has its own
                    page,{" "}
                    <Link href="/concepts/java-thread-coordination/" className={link}>
                      Coordinating threads
                    </Link>
                    .
                  </p>
                  <GoDeeper slug="java-thread-pools">Thread pools in depth: queueing, rejection, sizing</GoDeeper>
                  <GoDeeper slug="java-completable-future">Futures and CompletableFuture</GoDeeper>
                  <GoDeeper slug="java-fork-join">ForkJoin and parallel streams</GoDeeper>
                </Section>

                <Section id="virtual-threads" title="Fixing “threads are too expensive”: virtual threads (Java 21+)">
                  <p>
                    <strong>Problem it solves:</strong> platform threads map 1:1 to OS threads, so “thread per request” caps out in the low thousands, which
                    pushed the industry to pools and then to callback and reactive styles that are fast but hard to read.{" "}
                    <strong>Virtual threads</strong> (final in Java 21, JEP 444) run on a small pool of <strong>carrier</strong> threads; when one blocks on
                    I/O the JVM unmounts it and the carrier runs something else.
                  </p>
                  <CodeBlock language="kotlin" code={VIRTUAL_CODE} />
                  <Row>
                    <ShowMePool action={{ type: "set", patch: { waitMs: 90, kind: "virtual", arrivalPerSec: 1500 } }}>
                      Show me: virtual threads, I/O-bound
                    </ShowMePool>
                  </Row>
                  <p>
                    In the simulator the pool-size limit disappears: capacity jumps to the CPU’s ceiling. What it means for shared state:
                  </p>
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        <strong>The tools on this page still apply unchanged:</strong> a virtual thread races on <code>count++</code> exactly like a platform
                        thread.
                      </>,
                      <>
                        <strong>Pinning:</strong> in JDK 21–23, blocking inside <code>synchronized</code> pinned the carrier, hence the old advice to prefer{" "}
                        <code>ReentrantLock</code>. <strong>JDK 24 (JEP 491) removed that</strong>; a virtual thread is still pinned in native code that
                        calls back into Java and while blocking in a class initializer.
                      </>,
                      <>
                        <strong>Don’t pool them;</strong> cap access to a scarce resource with a <code>Semaphore</code> instead.
                      </>,
                      <>
                        <strong>Cost:</strong> they solve waiting, not computing, so CPU-bound work gets no faster. <code>ThreadLocal</code> becomes a
                        liability at a million threads: <code>ScopedValue</code> is final since JDK 25 (JEP 506). <code>StructuredTaskScope</code> is a
                        preview API in JDK 21–27 and is finalised in JDK 28 (JEP 543), scheduled for general availability on 9 March 2027.
                      </>,
                    ]}
                  />
                  <GoDeeper slug="java-virtual-threads">Virtual threads and structured concurrency</GoDeeper>
                </Section>
              </div>
            </div>

            <div className="max-w-3xl space-y-14">
              <Section id="dont-share" title="The safest tool of all: don’t share mutable state">
                <p>Every mechanism above manages shared mutable state. Removing the sharing removes the problem.</p>
                <BulletList spacing="relaxed" items={NO_SHARE} />
                <GoDeeper slug="java-threadlocal">ThreadLocal: confinement per thread, its pool leak, and ScopedValue</GoDeeper>
              </Section>
            </div>

            <Section id="how-to-decide" title="Which tool for which problem?">
              <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
              <div className="max-w-3xl space-y-4">
                <p className="text-sm">
                  <span className="text-muted-foreground">Deep pages named in the table: </span>
                  {DECIDE_PAGES.map((page, i) => (
                    <span key={page.slug}>
                      {i > 0 && <span className="text-muted-foreground"> · </span>}
                      <ConceptLink slug={page.slug} className={link}>
                        {page.title}
                      </ConceptLink>
                    </span>
                  ))}
                </p>
                <Callout emphasis>
                  Start by not sharing. When you must share, pick the smallest tool that covers the invariant: <code>volatile</code> for one flag, an atomic
                  for one value, <code>synchronized</code> for several fields, an explicit lock only for the extra knobs.
                </Callout>
              </div>
            </Section>

            <div className="max-w-3xl space-y-14">
              <Section id="mistakes" title="Common mistakes">
                <p>
                  Deadlocks, lost updates and the other{" "}
                  <a href="#failure-modes" className={link}>
                    classic failure modes
                  </a>{" "}
                  are covered above. These are the everyday API mistakes:
                </p>
                <PitfallList items={PITFALLS} />
              </Section>

              <Section id="connections" title="Where this connects">
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <Link href="/concepts/java-multithreading/" className={link}>
                        Java Multithreading
                      </Link>
                      : the companion story of running work, from <code>extends Thread</code> to structured concurrency.
                    </>,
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
