import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { ConditionsPanel } from "@/components/sims/java-deadlock/conditions-panel";
import { DeadlockSim } from "@/components/sims/java-deadlock/deadlock-sim";
import { LivenessTimelines } from "@/components/sims/java-deadlock/liveness-timelines";
import { DeadlockProvider, ShowMeDeadlock } from "@/components/sims/java-deadlock/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Mode, Setup } from "@/lib/sim/java-deadlock";
import {
  ALIEN_CODE,
  COMPARE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DETECTION_TOOLS,
  DUMP_COMMANDS,
  FIXES,
  INTERSECTION_ANALOGY,
  MXBEAN_CODE,
  ORDERING_CODE,
  OWNABLE_EXCERPT,
  PITFALLS,
  POOL_CODE,
  SAFETY_LIVENESS,
  STARVATION_CAUSES,
  TAKEAWAYS,
  TRANSFER_CODE,
  TRYLOCK_CODE,
} from "./content";

const SLUG = "java-deadlock";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const API = "https://docs.oracle.com/en/java/javase/25/docs/api";
const HOTSPOT = "https://github.com/openjdk/jdk/blob/master/src/hotspot/share";

function To({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

function Show({ mode, setup, children }: { mode: Mode; setup?: Partial<Setup>; children: React.ReactNode }) {
  return <ShowMeDeadlock action={{ type: "demo", mode, setup }}>{children}</ShowMeDeadlock>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaDeadlockPage() {
  return (
    <ConceptPage slug={SLUG}>
      <DeadlockProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <DeadlockSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="when-threads-stop" title="When threads stop making progress">
              <p>
                <To slug="java-synchronized">synchronized</To> and <To slug="java-locks">explicit locks</To> fix races: only one
                thread at a time touches the shared state. But a lock makes threads <em>wait</em>, and waiting adds a failure that
                races never had: threads that stop and never start again. Two words keep the two kinds of bug apart:
              </p>
              <TermList items={SAFETY_LIVENESS} />
              <p>
                There are three ways to lose liveness. In a <strong>deadlock</strong> threads wait for each other in a cycle and
                never move again. In a <strong>livelock</strong> they keep moving, reacting to each other, and get nothing done.
                In <strong>starvation</strong> the system progresses but one thread never gets its turn. The{" "}
                <To slug="java-concurrency">Java Concurrency</To> hub gave the one-paragraph version; this page takes each apart.
              </p>
              <p>
                The sim draws a <strong>wait-for graph</strong>: thread nodes (circles), lock nodes (squares), a solid arrow from
                a lock to the thread that <em>holds</em> it and a dashed arrow from a thread to the lock it <em>waits for</em>. A
                deadlock is a cycle in that graph.
              </p>
              <Analogy items={INTERSECTION_ANALOGY} />
            </Section>

            <Section id="four-conditions" title="The four conditions for a deadlock">
              <p>
                In{" "}
                <a href="https://doi.org/10.1145/356586.356588" {...ext}>
                  “System Deadlocks”
                </a>{" "}
                (ACM Computing Surveys 3(2), June 1971), E. G. Coffman Jr., M. J. Elphick and A. Shoshani listed the conditions
                under which a deadlock exists. All four must hold at once:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Mutual exclusion</strong>: tasks claim exclusive control of the resources they need. A monitor or a{" "}
                    <code>ReentrantLock</code> has one owner.
                  </>,
                  <>
                    <strong>Hold and wait</strong> (the paper calls it the “wait for” condition): tasks hold what they already have
                    while waiting for more. <code>synchronized(to)</code> nested inside <code>synchronized(from)</code>.
                  </>,
                  <>
                    <strong>No preemption</strong>: resources can’t be taken away from a task until it’s done with them. The JVM
                    never takes a monitor from a thread, and <code>synchronized</code> can’t time out.
                  </>,
                  <>
                    <strong>Circular wait</strong>: a chain of tasks in which each holds a resource the next one is requesting,
                    closing into a loop.
                  </>,
                ]}
              />
              <p>
                That gives the whole strategy: <strong>break any one condition and a deadlock can’t happen</strong>. The checklist
                follows the sim: switch modes (or use the buttons in the next sections) and see which condition each fix breaks.
              </p>
              <ConditionsPanel />
              <p className="text-sm text-muted-foreground">
                The paper even uses traffic as its example: cars on a square of streets that can’t release their space until they
                get the next one.
              </p>
            </Section>

            <Section id="lock-ordering" title="The lock-ordering deadlock">
              <p>
                The textbook case is one method, called twice with its arguments swapped. Each call locks its first argument, then
                its second:
              </p>
              <CodeBlock language="kotlin" caption="Deadlock-prone: the lock order comes from the arguments" code={TRANSFER_CODE} />
              <p>
                It only deadlocks when both threads get their first lock before either gets its second. Play the sim in{" "}
                <strong>Opposite order</strong>: the two threads complete transfers for a while, until think times line up, then the
                cycle T1 → b → T2 → a → T1 forms, turns red, both threads show <strong>BLOCKED</strong>, and the dump panel shows
                the report HotSpot prints.
              </p>
              <Row>
                <Show mode="opposite">Show me: a deadlock forms</Show>
              </Row>
              <p>
                Or produce the bad interleaving by hand: press reset, click T1 until it locks <code>a</code>, click T2 until it
                locks <code>b</code>, then click each once more. With three threads the ring is T1 → b → T2 → c → T3 → a; it
                needs all three to hold their first lock at once, so most seeds run for ever and a few lock up at the start.
                That’s why deadlocks pass every test and strike under production load.
              </p>
              <SubHeading>Dynamic lock order</SubHeading>
              <p>
                Nothing in <code>transfer</code> looks wrong: it always locks “from, then to”. The order is decided at run time by
                the callers, which is why reading one method never reveals the bug. Any code that locks two objects chosen by its
                arguments (two accounts, two nodes of a graph, two cache entries) has the same hazard.
              </p>
              <SubHeading>Cooperating objects: calling alien code under a lock</SubHeading>
              <p>
                The two locks needn’t be in one method. If a method calls out to code it doesn’t control (a listener, a callback, an
                overridable method) while holding its lock, and that code takes another lock, then the lock order is now spread over
                two classes. The other class may well call back in the opposite direction:
              </p>
              <CodeBlock language="kotlin" caption="An alien call under a lock, and the open-call fix" code={ALIEN_CODE} />
              <p>
                An <strong>open call</strong> is a call made while holding no lock. Making every call out of your class an open
                call means a thread holding your lock never waits for anyone else’s, which removes hold and wait for that pair. The
                cost: the state the listener sees may already be one update old, so pass it the values, not a live reference.
              </p>
            </Section>

            <Section id="resource-deadlocks" title="Deadlocks without locks: pools and gates">
              <p>
                Any resource that threads hold while waiting for another resource can deadlock, and many of them aren’t locks at
                all.
              </p>
              <SubHeading>Thread-starvation deadlock in a bounded pool</SubHeading>
              <p>
                A task that submits a subtask to its <em>own</em> pool and blocks on the result holds a worker while it waits. If
                every worker is doing that, the subtasks sit in the queue with nobody to run them. Java Concurrency in Practice
                calls this <strong>thread-starvation deadlock</strong>. Switch the sim to <strong>Pool</strong>:
              </p>
              <CodeBlock language="kotlin" caption="Outer tasks waiting on inner tasks in the same pool" code={POOL_CODE} />
              <Row>
                <Show mode="pool">Show me: a pool of 2 deadlocks</Show>
                <Show mode="pool" setup={{ poolSize: 3 }}>
                  Show me: a pool of 3 gets through
                </Show>
                <Show mode="pool" setup={{ separatePool: true }}>
                  Show me: a separate inner pool
                </Show>
              </Row>
              <p>
                With a pool of 1 or 2 and two outer tasks, both workers end up in <code>get()</code> on tasks queued behind them:
                the cycle runs worker → queued task → the pool → worker. A third worker gets the jobs through, but only for this
                load: three outer tasks would fill it again. The real fix is a separate pool for the dependent tasks, or not
                blocking at all (<To slug="java-completable-future">CompletableFuture</To>’s <code>thenCompose</code>). The dump
                panel shows the nasty part: the workers are <code>WAITING (parking)</code> on a <code>FutureTask</code>, and there
                is no deadlock report, because a <code>FutureTask</code> isn’t a lock the JVM can trace to an owner.{" "}
                <To slug="java-thread-pools">Thread pools</To> covers sizing, and{" "}
                <To slug="java-fork-join">ForkJoin</To> how <code>join()</code> avoids this by running queued work itself.
              </p>
              <SubHeading>Connection-pool deadlocks</SubHeading>
              <p>
                The same shape with database connections: a thread holds one connection and asks the pool for a second (a nested
                transaction, an audit write on a separate connection). With the pool at its limit and every thread holding one,
                everyone waits for a connection only they could return. HikariCP’s{" "}
                <a href="https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing" {...ext}>
                  pool-sizing guide
                </a>{" "}
                gives the minimum pool that makes it impossible: <em>threads × (connections each thread holds at once − 1) + 1</em>
                , e.g. 3 threads needing 4 connections each need a pool of 10. Its{" "}
                <a href="https://github.com/brettwooldridge/HikariCP" {...ext}>
                  connectionTimeout
                </a>{" "}
                (default 30 s) turns the hang into a <code>SQLException</code>.
              </p>
              <SubHeading>Gates that never open</SubHeading>
              <p>
                A <code>CountDownLatch</code> whose last <code>countDown()</code> sits after a line that threw, a{" "}
                <code>Condition</code> nobody signals, a <code>CyclicBarrier</code> missing one party: no cycle, but the waiting
                threads never wake. Count down in <code>finally</code>, wait with a timeout, and see{" "}
                <To slug="java-thread-coordination">coordinating threads</To> for each tool’s rules.
              </p>
            </Section>

            <Section id="prevention" title="Preventing deadlock">
              <SubHeading>A global lock order</SubHeading>
              <p>
                If every thread takes locks in the same global order, every wait-for arrow points from a lower lock to a higher one
                and the arrows can’t close into a ring: circular wait is gone. Order by a stable, unique key. When there isn’t one,
                ordering by <code>System.identityHashCode</code> works only with a tie-breaker, because two objects can share an
                identity hash:
              </p>
              <CodeBlock language="kotlin" caption="Ordering by id, and by identity hash with a tie lock" code={ORDERING_CODE} />
              <Row>
                <Show mode="ordered">Show me: global order, no cycle possible</Show>
              </Row>
              <p>
                In <strong>Global order</strong> the threads still contend and block, but only ever on a thread that holds the lock
                and can finish, so transfers keep coming.
              </p>
              <SubHeading>tryLock with a timeout, and back off</SubHeading>
              <p>
                <code>synchronized</code> can only wait forever. A <code>ReentrantLock</code>’s{" "}
                <a href={`${API}/java.base/java/util/concurrent/locks/ReentrantLock.html#tryLock(long,java.util.concurrent.TimeUnit)`} {...ext}>
                  tryLock(timeout, unit)
                </a>{" "}
                gives up and returns <code>false</code>. Release everything you hold, wait a little, and retry: no thread ever
                waits while holding a lock, which breaks hold and wait. The cost is an operation that can fail, so it has to be safe
                to retry. More on <To slug="java-locks">explicit locks</To>.
              </p>
              <CodeBlock language="kotlin" caption="Two timed tryLocks, release on failure, randomised back-off" code={TRYLOCK_CODE} />
              <SubHeading>The other fixes</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Open calls</strong>: never call alien code while holding a lock (above).
                  </>,
                  <>
                    <strong>Lock-free state</strong>: an <code>AtomicReference</code> or <code>AtomicLong</code> updated with
                    compare-and-set has no owner to wait for. See <To slug="java-atomics">atomics and CAS</To> and{" "}
                    <To slug="java-concurrent-collections">concurrent collections</To>.
                  </>,
                  <>
                    <strong>One coarser lock</strong>: if two locks are always taken together, make them one. Simple and safe,
                    at the cost of concurrency.
                  </>,
                  <>
                    <strong>Bounded waits</strong>: timeouts on <code>get()</code>, <code>await()</code>, pool borrows and remote
                    calls don’t prevent the cycle, but turn a silent hang into an error you see.
                  </>,
                  <>
                    <strong>Separate pools for dependent tasks</strong>, so a task never waits for a worker its caller occupies.
                  </>,
                ]}
              />
              <DataTable columns={["Fix", "Condition it breaks", "Why"]} rows={FIXES} caption="Which Coffman condition each fix breaks" />
            </Section>

            <Section id="detection" title="Finding a deadlock">
              <p>
                <strong>The JVM does not recover from a deadlock.</strong> No timeout fires, no exception is thrown; the threads stay
                stuck until the process restarts. So the job is to find it fast, restart, and fix the order. (How to read the rest of
                a dump is in{" "}
                <Link href="/concepts/java-threads/#thread-dumps" className={link}>
                  reading a thread dump
                </Link>
                .)
              </p>
              <SubHeading>Thread dumps</SubHeading>
              <CodeBlock language="bash" caption="From the jcmd and jstack docs" code={DUMP_COMMANDS} />
              <p>
                After the threads, HotSpot runs its deadlock search and, for each cycle, prints “Found one Java-level deadlock:”,
                then each thread’s wait and the thread holding what it wants, then the stacks of just those threads, and finally
                “Found 1 deadlock.” (or “Found N deadlocks.”). Per HotSpot’s{" "}
                <a href={`${HOTSPOT}/services/threadService.cpp`} {...ext}>
                  threadService.cpp
                </a>{" "}
                and{" "}
                <a href={`${HOTSPOT}/runtime/vmOperations.hpp`} {...ext}>
                  vmOperations.hpp
                </a>
                , the dump’s search always includes <strong>ownable synchronizers</strong> as well as monitors, so a{" "}
                <code>ReentrantLock</code> cycle is reported too, worded differently (excerpt, addresses trimmed):
              </p>
              <CodeBlock language="text" caption="Excerpt: the same deadlock with ReentrantLocks" code={OWNABLE_EXCERPT} />
              <p>
                The monitor version is in the sim’s dump panel after a deadlock in <strong>Opposite order</strong>. HotSpot skips
                virtual threads in this search (its source says so), and anything that isn’t a monitor or an exclusively owned
                synchronizer is invisible to it.
              </p>
              <SubHeading>From inside the app: ThreadMXBean</SubHeading>
              <p>
                <a href={`${API}/java.management/java/lang/management/ThreadMXBean.html`} {...ext}>
                  ThreadMXBean
                </a>{" "}
                has two methods, and the difference matters:
              </p>
              <TermList items={DETECTION_TOOLS} />
              <CodeBlock language="kotlin" caption="A watchdog that logs deadlocked threads" code={MXBEAN_CODE} />
              <p>
                The javadoc calls both “designed for troubleshooting use, but not for synchronization control” and warns they may be
                expensive: run them every few seconds and alert, don’t build recovery on them. For contention that hasn’t become a
                deadlock yet, JFR’s <code>jdk.JavaMonitorEnter</code> and <code>jdk.ThreadPark</code> events record waits longer
                than 20 ms in the JDK’s default recording settings (default.jfc).
              </p>
            </Section>

            <Section id="livelock" title="Livelock: busy, polite and stuck">
              <p>
                tryLock with back-off can’t deadlock, but it can fail another way. Two threads that collide, both release, both
                sleep the <em>same</em> time and both retry will collide again, and again. Nobody is blocked; the CPU is busy; no
                transfer completes.
              </p>
              <Row>
                <Show mode="tryFixed">Show me: fixed back-off livelocks</Show>
                <Show mode="tryRandom">Show me: random back-off gets through</Show>
              </Row>
              <p>
                In <strong>tryLock, fixed</strong> the retries counter climbs while transfers stay at zero; the sim stops when the
                whole state repeats, which in this deterministic model proves the loop never ends. It runs the threads in exact
                lockstep, the worst case: real schedulers add noise, so a real fixed back-off livelocks for a while rather than for
                ever, which is just as bad for latency. With a <strong>random</strong> back-off one thread soon sleeps longer than
                the other, which gets both locks. That’s the same idea as{" "}
                <To slug="retries-backoff-jitter">jitter in network retries</To>: randomness breaks the symmetry that keeps
                well-meaning clients in step. You can also break the lockstep by hand: click one thread to run it alone.
              </p>
              <p>
                A thread dump doesn’t flag a livelock: threads show <code>RUNNABLE</code> or <code>TIMED_WAITING (sleeping)</code>.
                You notice it from metrics: retry counts rising while throughput is flat.
              </p>
            </Section>

            <Section id="starvation" title="Starvation: progress, just not for you">
              <p>
                A starving thread could run, but others keep getting the lock first. Nothing is stuck for everybody, which makes it
                the hardest of the three to spot. The usual causes:
              </p>
              <TermList items={STARVATION_CAUSES} />
              <p>
                <strong>The fix is fairness or less holding.</strong> <code>new ReentrantLock(true)</code> grants the lock to the
                longest-waiting thread, and the{" "}
                <a href={`${API}/java.base/java/util/concurrent/locks/ReentrantLock.html`} {...ext}>
                  javadoc
                </a>{" "}
                spells out the price: “lower overall throughput (i.e., are slower; often much slower)”, but “smaller variances in
                times to obtain locks” and no starvation. Two catches from the same page: fairness of the lock isn’t fairness of
                thread scheduling, and the untimed <code>tryLock()</code> barges even on a fair lock (use{" "}
                <code>tryLock(0, TimeUnit.SECONDS)</code> to respect it). A read-write lock built fair (
                <code>ReentrantReadWriteLock(true)</code>) makes a new reader wait behind a waiting writer. Often the cheaper fix
                is the other one: do less while holding the lock, so the queue moves.
              </p>
              <Callout tone="side">
                <strong>Priority inversion</strong> is a related trap: a low-priority thread holds a lock a high-priority thread
                needs, while medium-priority threads keep the low one off the CPU, so the high-priority thread effectively runs at
                the lowest priority. Real-time systems answer it with priority inheritance. In ordinary JVM code priorities are only
                hints, so it shows up as plain contention, and the fix is the same: hold hot locks briefly.
              </Callout>
            </Section>
          </div>
        </div>

        <Section id="compare" title="Deadlock vs livelock vs starvation">
          <LivenessTimelines />
          <DataTable columns={["", "Deadlock", "Livelock", "Starvation"]} rows={COMPARE} caption="Deadlock, livelock and starvation compared" />
        </Section>

        <Section id="how-to-decide" title="How to decide which fix">
          <p className="max-w-3xl">
            Questions to ask about the code that can deadlock, with what each answer means for each fix and a real case of it.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Default to a global lock order when the locks are known up front, open calls whenever your code calls out, and
              separate pools whenever tasks wait on tasks. Use tryLock where giving up is acceptable, and always with a randomised
              back-off.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="next" title="Next: coordinating threads">
            <p>
              Locks only say “one at a time”. Threads that depend on each other also need to say “wait until”: an item is in the
              buffer, a permit is free, everyone has arrived.{" "}
              <To slug="java-thread-coordination">Coordinating threads</To> covers wait/notify, Conditions, BlockingQueue,
              Semaphore and the latches, and how to use them without the stuck gates above.
            </p>
          </Section>
        </div>
      </DeadlockProvider>
    </ConceptPage>
  );
}
