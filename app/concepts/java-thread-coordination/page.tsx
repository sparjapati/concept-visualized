import type { Metadata } from "next";
import Link from "next/link";
import { ConceptLink } from "@/components/concept/concept-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { BufferSim } from "@/components/sims/java-thread-coordination/buffer-sim";
import { GateSteps } from "@/components/sims/java-thread-coordination/gate-steps";
import { SemaphoreSim } from "@/components/sims/java-thread-coordination/semaphore-sim";
import { BufferProvider, ShowMeBuffer } from "@/components/sims/java-thread-coordination/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Mode } from "@/lib/sim/java-thread-coordination";
import {
  AWAIT_VARIANTS,
  BARRIER_CODE,
  BUSY_WAIT_CODE,
  CHAIN,
  CONDITION_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  KITCHEN_ANALOGY,
  LATCH_CODE,
  LATER_TOOLS,
  PHASER_CODE,
  PITFALLS,
  QUEUE_CODE,
  QUEUE_IMPLS,
  QUEUE_METHODS,
  SEMAPHORE_ANALOGY,
  SEMAPHORE_CODE,
  SEMAPHORE_VS_LOCK,
  TAKEAWAYS,
  VIRTUAL_SEMAPHORE_CODE,
  WAIT_NOTIFY_CODE,
} from "./content";

const SLUG = "java-thread-coordination";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const API = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base";

function Show({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  return <ShowMeBuffer action={{ type: "demo", mode }}>{children}</ShowMeBuffer>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaThreadCoordinationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <BufferProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <BufferSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-a-lock-cant-say" title="What a lock can’t say">
              <p>
                The{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  previous page
                </Link>{" "}
                was about protecting shared state: a{" "}
                <ConceptLink slug="java-synchronized" className={link}>
                  mutex
                </ConceptLink>{" "}
                (<code>synchronized</code> or a{" "}
                <ConceptLink slug="java-locks" className={link}>
                  ReentrantLock
                </ConceptLink>
                ) makes sure only one thread at a time is inside. That’s all it says. It has no way to express the questions that come up
                as soon as threads depend on each other:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>“Wait until the buffer has an item.”</strong> A consumer holding the lock over an empty buffer can’t just sit
                    there: no producer could get in to fill it.
                  </>,
                  <>
                    <strong>“At most N at once.”</strong> Ten threads may call the partner API together, not one and not a thousand.
                  </>,
                  <>
                    <strong>“Start when everyone is ready.”</strong> Don’t take traffic until three services have warmed up; don’t
                    start round 2 until every worker has finished round 1.
                  </>,
                ]}
              />
              <p>
                That’s <strong>coordination</strong>: threads waiting for each other, without losing a signal and without burning CPU
                while they wait. Java’s tools for it arrived as a chain, each fixing what the one before couldn’t do:
              </p>
              <FlowChain steps={CHAIN} label="The chain of coordination tools, oldest first" />
              <Analogy items={KITCHEN_ANALOGY} />
            </Section>

            <Section id="busy-waiting" title="Step 0: busy-waiting on a flag">
              <p>The obvious first try is a loop that keeps looking at a flag until another thread sets it:</p>
              <CodeBlock language="kotlin" caption="Spinning until ready" code={BUSY_WAIT_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It burns a core doing nothing.</strong> The waiting thread is always runnable, so the scheduler keeps
                    giving it CPU that the thread it’s waiting for could have used. <code>Thread.onSpinWait()</code> is only a hint
                    to the CPU; the loop still spins.
                  </>,
                  <>
                    <strong>Without <code>volatile</code> it may never see the change.</strong> The JIT may hoist the read out of the
                    loop, and nothing makes the other thread’s write visible: see{" "}
                    <Link href="/concepts/java-memory-model/" className={link}>
                      the Java Memory Model
                    </Link>
                    .
                  </>,
                  <>
                    <strong>A flag can’t express a compound condition safely.</strong> “Not empty, then take one” is two steps; between
                    the check and the take another consumer can get there first.
                  </>,
                ]}
              />
              <p>
                What’s needed is a way to <em>sleep</em> until the state changes, and to check the state and act on it under the
                lock. That’s what every Java object’s monitor offers.
              </p>
            </Section>

            <Section id="wait-notify" title="Step 1: wait() and notify(), the monitor’s wait set">
              <p>
                Every object has a monitor and, per{" "}
                <a href="https://docs.oracle.com/javase/specs/jls/se25/html/jls-17.html#jls-17.2" {...ext}>
                  JLS §17.2
                </a>
                , a <strong>wait set</strong>: the threads that have called <code>wait()</code> on it. The rules, from{" "}
                <a href={`${API}/java/lang/Object.html#wait()`} {...ext}>
                  Object’s javadoc
                </a>
                :
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>You must hold the monitor</strong> to call <code>wait()</code>, <code>notify()</code> or{" "}
                    <code>notifyAll()</code>, i.e. be inside <code>synchronized</code> on that object. Otherwise:{" "}
                    <code>IllegalMonitorStateException</code>.
                  </>,
                  <>
                    <strong><code>wait()</code> releases the monitor</strong> (only that one; other locks you hold stay held) and puts
                    the thread in the wait set. That’s what lets a producer get in. Before <code>wait()</code> returns, the thread
                    must win the monitor back.
                  </>,
                  <>
                    <strong><code>notify()</code> wakes one waiter</strong>, chosen arbitrarily; <code>notifyAll()</code> wakes all of
                    them. A woken thread gets no priority: it competes for the monitor like any other.
                  </>,
                  <>
                    <strong>Spurious wakeups are allowed</strong>: a thread may return from <code>wait()</code> with nobody having
                    notified it. The javadoc’s answer is to always wait in a <code>while</code> loop that re-checks the condition.
                  </>,
                ]}
              />
              <p>
                The sim runs exactly this. Each thread loops: lock, check, then wait or put/take and notify, unlock, work. Start with
                the version that uses <code>if</code>. A consumer waits on the empty buffer; a producer puts an item and{" "}
                <code>notifyAll()</code> wakes it. But before it wins the monitor back, another consumer gets in and takes the item.
                The woken consumer, never re-checking, takes from an empty buffer:
              </p>
              <Row>
                <Show mode="if">Show me: if breaks</Show>
              </Row>
              <p>
                You can also break it yourself: pick the <strong>if</strong> mode, run a consumer until it waits, press{" "}
                <strong>Spurious wakeup</strong>, then click that consumer twice.
              </p>
              <SubHeading>Missed signals: wait for a state, not a signal</SubHeading>
              <p>
                A wait set has no memory. A <code>notify()</code> with nobody waiting does nothing, so a thread that calls{" "}
                <code>wait()</code> afterwards sleeps through the signal it was waiting for. The fix is the same loop: the thing you
                wait for is a <em>condition on shared state</em> (<code>count &gt; 0</code>), checked under the same monitor before
                you wait. If it’s already true you never wait at all.
              </p>
              <SubHeading>notify() vs notifyAll()</SubHeading>
              <p>
                With <code>while</code> the buffer never breaks. But producers and consumers share <em>one</em> wait set, and{" "}
                <code>notify()</code> wakes one waiter of either kind. Wake a producer when only a consumer could proceed, and the
                signal is used up: the producer re-checks, waits again, and the consumer that could have run sleeps on. Do it at the
                wrong moment and every thread is waiting with nobody left to notify:
              </p>
              <Row>
                <Show mode="notify">Show me: notify() stalls</Show>
                <Show mode="notifyAll">notifyAll(): correct, but noisy</Show>
              </Row>
              <p>
                <code>notifyAll()</code> is the safe answer (the JLS’s own example uses it for exactly this reason), but it wakes
                everyone after every put or take. Most of them get the monitor back, find nothing to do, and wait again: watch the{" "}
                <strong>wasted</strong> counter.
              </p>
              <ProsCons
                prosLabel="What wait/notify fixed"
                consLabel="What it still gets wrong"
                pros={
                  <BulletList
                    spacing="tight"
                    items={["Waiting threads sleep, using no CPU", "Check-and-act happens under one lock", "Built into every object since Java 1.0"]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "One wait set per monitor: notify() can wake the wrong kind",
                      "notifyAll() wakes everyone to help one",
                      "No timed wait that tells you it timed out, no uninterruptible wait",
                      "Easy to get wrong: if, missed signals, no lock",
                    ]}
                  />
                }
              />
              <Callout tone="side">
                Virtual threads: in JDK 21–23, a virtual thread blocked in <code>Object.wait()</code> inside{" "}
                <code>synchronized</code> pinned its carrier thread.{" "}
                <a href="https://openjdk.org/jeps/491" {...ext}>
                  JEP 491
                </a>{" "}
                (JDK 24) lets virtual threads block in <code>synchronized</code> and <code>wait()</code> without pinning; see{" "}
                <ConceptLink slug="java-virtual-threads" className={link}>
                  virtual threads
                </ConceptLink>
                .
              </Callout>
            </Section>

            <Section id="lock-condition" title="Step 2: Lock + Condition, one wait set per state">
              <p>
                Java 5 added{" "}
                <a href={`${API}/java/util/concurrent/locks/Condition.html`} {...ext}>
                  <code>Condition</code>
                </a>{" "}
                in <code>java.util.concurrent.locks</code>. Its javadoc describes it as factoring the monitor methods out “into
                distinct objects to give the effect of having multiple wait-sets per object”. You get each one from{" "}
                <code>lock.newCondition()</code>; how the lock itself works is on the{" "}
                <ConceptLink slug="java-locks" className={link}>
                  locks page
                </ConceptLink>
                . Here the point is the wait sets: producers wait on <code>notFull</code>, consumers on <code>notEmpty</code>, so a put
                signals <code>notEmpty</code> and can only ever wake a consumer.
              </p>
              <CodeBlock language="kotlin" caption="The javadoc’s BoundedBuffer, in Kotlin" code={CONDITION_CODE} />
              <Row>
                <Show mode="condition">Show me: two Conditions</Show>
              </Row>
              <p>
                Same seed and threads as the notifyAll demo: let both run a few hundred steps and compare the counters. Fewer wakeups,
                and fewer wasted, because a put never wakes a producer. Some are still wasted, because <code>ReentrantLock</code>{" "}
                is non-fair by default: a thread that just arrived can grab the lock before the one that was signalled and take the
                item first. So the <code>while</code> loop stays, and the javadoc says to keep it for spurious wakeups too.
              </p>
              <p>Condition also has the waits the monitor lacks:</p>
              <DataTable columns={["Method", "Waits"]} rows={AWAIT_VARIANTS} />
              <p>
                <strong>Its limitation</strong>: you still write the buffer, the loops, the signals and the{" "}
                <code>try/finally</code> unlocks by hand. A wrong signal, or a forgotten loop, is the same bug as before.
              </p>
            </Section>

            <Section id="blocking-queue" title="Step 3: BlockingQueue, no waiting code at all">
              <p>
                The bounded buffer is the most common coordination problem, so Java 5 ships it:{" "}
                <a href={`${API}/java/util/concurrent/BlockingQueue.html`} {...ext}>
                  <code>BlockingQueue</code>
                </a>
                . A producer calls <code>put()</code>, which blocks while the queue is full; a consumer calls <code>take()</code>,
                which blocks while it’s empty. There’s no <code>wait</code>, no loop and no signal in your code. Inside,{" "}
                <code>ArrayBlockingQueue</code> is exactly the previous step: one <code>ReentrantLock</code> and two Conditions named{" "}
                <code>notEmpty</code> and <code>notFull</code>.
              </p>
              <Row>
                <Show mode="queue">Show me: BlockingQueue</Show>
              </Row>
              <CodeBlock language="kotlin" caption="Producer and consumer" code={QUEUE_CODE} />
              <p>Each operation comes in four forms, for when the queue can’t do it right now:</p>
              <DataTable columns={["", "Throws", "Returns false / null", "Blocks", "Times out"]} rows={QUEUE_METHODS} />
              <p>
                Queues don’t accept <code>null</code> (it’s <code>poll()</code>’s “nothing there” value), and putting an item{" "}
                <em>happens-before</em> another thread taking it, so the item arrives fully visible.
              </p>
              <DataTable columns={["Implementation", "Capacity", "Notes"]} rows={QUEUE_IMPLS} />
              <p>
                A bounded queue gives you <strong>back-pressure</strong> for free: when consumers fall behind, <code>put()</code>{" "}
                slows the producers to their pace instead of letting a backlog grow without limit.
              </p>
              <p>
                <strong>Its limitation</strong>: a queue moves <em>items</em>. It can’t say “at most ten threads inside this block
                of code at once”, or “wait until three things have happened”. Those need tools that count instead of carrying data.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="semaphore" title="Step 4: Semaphore, at most N at once">
            <p>
              A{" "}
              <a href={`${API}/java/util/concurrent/Semaphore.html`} {...ext}>
                <code>Semaphore</code>
              </a>{" "}
              (Java 5) holds <strong>N permits</strong>. <code>acquire()</code> takes one, blocking until one is free;{" "}
              <code>release()</code> gives one back. That caps how many threads are inside at once. Slide N down to 1 and only one
              thread at a time gets in; slide it up and throughput rises until every thread can hold a permit, after which more
              permits change nothing:
            </p>
            <SemaphoreSim />
            <Analogy items={SEMAPHORE_ANALOGY} />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>
                    <code>tryAcquire()</code>
                  </strong>{" "}
                  returns <code>false</code> at once instead of blocking; <code>tryAcquire(timeout, unit)</code> waits up to a limit.
                  Use them to shed load rather than queue.
                </>,
                <>
                  <strong>Fairness.</strong> <code>Semaphore(n)</code> is non-fair: a newcomer can take a permit ahead of threads
                  already waiting. <code>Semaphore(n, true)</code> hands permits out first-in, first-out (the sim is fair). Even then,
                  plain <code>tryAcquire()</code> barges in if a permit is free; the javadoc suggests{" "}
                  <code>tryAcquire(0, TimeUnit.SECONDS)</code> to honour fairness.
                </>,
                <>
                  <strong>Release in <code>finally</code></strong>, and only after a successful acquire.{" "}
                  <code>acquire()</code> is interruptible (<code>acquireUninterruptibly()</code> isn’t), and if it throws you hold
                  no permit to give back.
                </>,
                <>
                  Releasing <em>happens-before</em> a later successful acquire in another thread.
                </>,
              ]}
            />
            <CodeBlock language="kotlin" caption="Capping calls to a rate-limited API" code={SEMAPHORE_CODE} />
            <SubHeading>Semaphore vs mutex</SubHeading>
            <p>
              A Semaphore with one permit lets one thread in at a time, so it is often called a <strong>binary semaphore</strong>. It
              still isn’t a lock. The javadoc: “semaphores have no notion of ownership”, and for <code>release()</code>, “There is
              no requirement that a thread that releases a permit must have acquired that permit”. For the mutex itself, see{" "}
              <ConceptLink slug="java-synchronized" className={link}>
                synchronized and monitors
              </ConceptLink>
              .
            </p>
            <DataTable columns={["", "Semaphore", <ConceptLink key="l" slug="java-locks" className={link}>ReentrantLock</ConceptLink>]} rows={SEMAPHORE_VS_LOCK} />
            <p>
              Press <strong>Buggy extra release()</strong> in the sim: the semaphore accepts it, and from then on one more thread
              gets in than you designed for. No ownership is occasionally useful (the javadoc mentions deadlock recovery, and one
              thread can release a permit another took, e.g. when an async call completes), but for protecting shared state use a
              lock, which also gives you reentrancy and Conditions.
            </p>
            <SubHeading>Where it’s the right tool</SubHeading>
            <BulletList
              spacing="relaxed"
              items={[
                "Capping concurrent use of a scarce resource: a database with 20 connections, a partner API that allows 10 requests at once, a GPU, a licence count.",
                "Bounding work in flight so a burst doesn’t exhaust memory or file handles.",
                <>
                  <strong>Limiting virtual threads.</strong>{" "}
                  <a href="https://openjdk.org/jeps/444" {...ext}>
                    JEP 444
                  </a>{" "}
                  (JDK 21): “do not be tempted to pool virtual threads in order to limit concurrency. Instead use constructs
                  specifically designed for that purpose, such as semaphores.” Start one cheap thread per task and put the cap
                  around the resource; see{" "}
                  <ConceptLink slug="java-virtual-threads" className={link}>
                    virtual threads
                  </ConceptLink>
                  .
                </>,
              ]}
            />
            <CodeBlock language="kotlin" caption="One virtual thread per request, at most 20 in the database" code={VIRTUAL_SEMAPHORE_CODE} />
            <p>
              <strong>Its limitation</strong>: permits measure how many are inside <em>now</em>. A Semaphore can’t express “wait
              until three things have happened” in a way that stays obvious, or “wait until all of us are here”.
            </p>
          </Section>

          <Section id="latch-barrier-phaser" title="Step 5: CountDownLatch, CyclicBarrier, Phaser">
            <p>
              These three wait for <em>events</em>, not resources. Step through each: a latch opens once and stays open; a barrier
              meets, releases, and resets; and a barrier where one party never arrives breaks for everyone instead of hanging.
            </p>
            <GateSteps />
            <TermList items={LATER_TOOLS} />
            <p>
              Each fixes the one before: a latch can’t be reused, so the barrier resets itself every round; a barrier’s parties are
              fixed, so the Phaser lets them register and leave. All three are in{" "}
              <a href={`${API}/java/util/concurrent/package-summary.html`} {...ext}>
                java.util.concurrent
              </a>
              , and all give the same visibility guarantee: what a thread did before counting down or arriving is visible to the
              threads released.
            </p>
            <CodeBlock language="kotlin" caption="CountDownLatch: a start-up gate" code={LATCH_CODE} />
            <CodeBlock language="kotlin" caption="CyclicBarrier: lock-step rounds" code={BARRIER_CODE} />
            <CodeBlock language="kotlin" caption="Phaser: workers that join and leave" code={PHASER_CODE} />
            <Callout tone="side">
              A latch that never reaches zero, or a waiter nobody will ever signal, is a liveness failure: nothing crashes, threads
              just wait forever. Timeouts (<code>await(timeout)</code>) turn that into an error you can see. More on{" "}
              <ConceptLink slug="java-deadlock" className={link}>
                deadlock and liveness
              </ConceptLink>
              .
            </Callout>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which tool">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Reach for the highest-level tool that fits: a BlockingQueue for hand-offs, a Semaphore for limits, a latch or
              barrier for gates. Write your own Condition loops only when none of them matches the rule, and wait/notify only in
              code that already uses them.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="wait/notify, done right">
            <p>For reference, the correct monitor version of the buffer (the sim’s notifyAll mode):</p>
            <CodeBlock language="java" caption="Java only: the monitor methods" code={WAIT_NOTIFY_CODE} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="next" title="Next: thread pools">
            <p>
              Every tool here assumes you created the threads. Creating one per task and throwing it away is expensive with
              platform threads, and nothing caps how many you start.{" "}
              <Link href="/concepts/java-thread-pools/" className={link}>
                Thread pools
              </Link>{" "}
              keep a fixed set of workers and feed them tasks through, yes, a <code>BlockingQueue</code>.
            </p>
          </Section>
        </div>
      </BufferProvider>
    </ConceptPage>
  );
}
