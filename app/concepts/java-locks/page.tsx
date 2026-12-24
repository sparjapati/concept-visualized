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
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { AqsSteps } from "@/components/sims/java-locks/aqs-steps";
import { CompareTable } from "@/components/sims/java-locks/compare-table";
import { LocksSim } from "@/components/sims/java-locks/locks-sim";
import { OptimisticSteps } from "@/components/sims/java-locks/optimistic-steps";
import { LocksProvider, ShowMeLocks } from "@/components/sims/java-locks/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { PresetKey } from "@/lib/sim/java-locks";
import {
  CHAIN,
  CONVERT_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DOWNGRADE_CODE,
  FAIR_CODE,
  HOLD_COUNT_CODE,
  LOCK_BASICS_CODE,
  PITFALLS,
  RRWL_CODE,
  STAMPED_ANALOGY,
  STAMPED_CODE,
  SYNC_LIMITS,
  TAKEAWAYS,
  TRY_CODE,
  UPGRADE_CODE,
} from "./content";

const SLUG = "java-locks";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const API = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base";
const LOCKS_API = `${API}/java/util/concurrent/locks`;

function Show({ preset, children }: { preset: PresetKey; children: React.ReactNode }) {
  return <ShowMeLocks action={{ type: "demo", preset }}>{children}</ShowMeLocks>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaLocksPage() {
  return (
    <ConceptPage slug={SLUG}>
      <LocksProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <LocksSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-synchronized-cant-do" title="What synchronized can’t do">
              <p>
                <ConceptLink slug="java-synchronized" className={link}>
                  synchronized
                </ConceptLink>{" "}
                is the right default: reentrant, impossible to forget to release, and since it’s built into the language the JVM
                knows all about it. But it has exactly one behaviour. A thread that wants the monitor waits until it gets it, and
                the{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java Concurrency
                </Link>{" "}
                hub lists the knobs that are missing. Here they are, with the API that adds each one:
              </p>
              <DataTable columns={["You need to…", "synchronized", "Explicit lock"]} rows={SYNC_LIMITS} />
              <p>
                The sim on the right runs readers and writers on shared data. It starts on <code>synchronized</code>: press Play
                and watch readers wait behind other readers even though none of them changes anything. The rest of this page is a
                chain where each lock fixes something the one before couldn’t do, and costs something new:
              </p>
              <FlowChain steps={CHAIN} label="The chain of explicit locks, oldest first" />
            </Section>

            <Section id="reentrant-lock" title="Step 1: the Lock interface and ReentrantLock">
              <p>
                Java 5 (JSR 166) added{" "}
                <a href={`${LOCKS_API}/Lock.html`} {...ext}>
                  <code>java.util.concurrent.locks.Lock</code>
                </a>{" "}
                and its main implementation,{" "}
                <a href={`${LOCKS_API}/ReentrantLock.html`} {...ext}>
                  <code>ReentrantLock</code>
                </a>
                : “the same basic behavior and semantics as the implicit monitor lock … but with extended capabilities.” Because
                locking is now a method call, so is unlocking, and that is the one rule you can’t skip:
              </p>
              <CodeBlock language="kotlin" caption="lock() right before try, unlock() first thing in finally" code={LOCK_BASICS_CODE} />
              <SubHeading>Giving up: tryLock, timeouts, interrupts</SubHeading>
              <CodeBlock language="kotlin" caption="Three ways to acquire that synchronized doesn’t have" code={TRY_CODE} />
              <p>
                Switch the sim to <strong>ReentrantLock</strong> and turn on <strong>tryLock</strong>: every acquisition now gives
                up after the timeout, so the worst wait is capped and the <strong>timeouts</strong> counter counts the callers who
                got “busy” instead. Nothing waits for ever, but each timeout is work your code has to handle (retry, fail fast,
                degrade).
              </p>
              <SubHeading>Conditions</SubHeading>
              <p>
                <code>lock.newCondition()</code> gives as many wait sets as you need, each with <code>await()</code> and{" "}
                <code>signal()</code>. That’s coordination rather than mutual exclusion, and it has its own page:{" "}
                <Link href="/concepts/java-thread-coordination/#lock-condition" className={link}>
                  Lock + Condition
                </Link>
                .
              </p>
              <SubHeading>Fairness, and barging</SubHeading>
              <p>
                <code>ReentrantLock()</code> is <strong>non-fair</strong>. <code>ReentrantLock(true)</code> is fair: “under
                contention, locks favor granting access to the longest-waiting thread.” The javadoc’s warning comes straight after:
                fair locks under many threads “may display lower overall throughput (i.e., are slower; often much slower)”, in
                exchange for “smaller variances in times to obtain locks” and no starvation.
              </p>
              <p>
                Why slower? When the holder unlocks, the first queued thread is <em>parked</em> and needs time to wake (the sim charges 1 ms). A non-fair
                lock lets a thread that happens to arrive in that gap take the lock at once (<strong>barging</strong>); the woken
                thread finds it taken and parks again, still first in line. A fair lock makes the newcomer queue, so the lock sits
                idle while the sleeper wakes. Compare the <strong>barged</strong> and worst-wait counters:
              </p>
              <Row>
                <Show preset="barging">Show me: non-fair barging</Show>
                <Show preset="fair">Show me: fair FIFO</Show>
              </Row>
              <CodeBlock language="kotlin" caption="Fair, except when it isn’t" code={FAIR_CODE} />
              <p>
                Two fine-print points from the javadoc: the untimed <code>tryLock()</code> “does not honor the fairness setting”
                and barges anyway, and a fair lock doesn’t make <em>thread scheduling</em> fair: one thread can still get the lock
                several times in a row while others aren’t running.
              </p>
              <SubHeading>Hold counts and memory effects</SubHeading>
              <CodeBlock language="kotlin" caption="Reentrancy, visible" code={HOLD_COUNT_CODE} />
              <p>
                Each <code>lock()</code> by the owner increments the hold count and each <code>unlock()</code> decrements it; the
                lock is free at zero. The javadoc says <code>getHoldCount()</code> is “typically only used for testing and
                debugging”. The limit is 2,147,483,647 recursive holds; past that, locking throws an <code>Error</code>.
              </p>
              <p>
                Memory: the{" "}
                <a href={`${LOCKS_API}/Lock.html`} {...ext}>
                  Lock javadoc
                </a>{" "}
                requires every implementation to give “the same memory synchronization semantics as provided by the built-in
                monitor lock”. A successful <code>lock()</code> acts like entering a monitor, and <code>unlock()</code> like
                leaving one, so the{" "}
                <Link href="/concepts/java-memory-model/" className={link}>
                  happens-before
                </Link>{" "}
                rule is the same as for <code>synchronized</code>. Failed and reentrant lock operations needn’t have any memory
                effects.
              </p>
              <ProsCons
                prosLabel="What ReentrantLock fixed"
                consLabel="What it costs"
                pros={
                  <BulletList
                    spacing="tight"
                    items={[
                      "tryLock, timed tryLock, lockInterruptibly",
                      "A fairness choice",
                      "Any number of Conditions",
                      "Lock and unlock in different scopes",
                      "Inspectable: isLocked, getQueueLength",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "Forget unlock(), or skip finally, and the lock leaks for good",
                      "More code than a synchronized block",
                      "No automatic release when the body throws",
                      "Readers still exclude each other",
                    ]}
                  />
                }
              />
            </Section>

            <Section id="read-write-lock" title="Step 2: ReentrantReadWriteLock, many readers or one writer">
              <p>
                With a mutex, two readers queue behind each other although neither changes anything.{" "}
                <a href={`${LOCKS_API}/ReentrantReadWriteLock.html`} {...ext}>
                  <code>ReentrantReadWriteLock</code>
                </a>{" "}
                (Java 5) is a pair of locks: <code>readLock()</code> can be held by many threads at once, as long as nobody holds{" "}
                <code>writeLock()</code>, which is exclusive. In the read-heavy preset, five readers with long read sections share
                the read lock, and reads per second roughly triple compared with a mutex on the same workload:
              </p>
              <CodeBlock language="kotlin" caption="A read-mostly catalogue" code={RRWL_CODE} />
              <Row>
                <Show preset="readHeavy">Show me: read-heavy</Show>
                <Show preset="writeHeavy">Show me: write-heavy</Show>
              </Row>
              <p>
                Now the write-heavy preset: three readers with short reads and writers that write constantly. Readers rarely
                overlap, every write still excludes everyone, and the extra bookkeeping costs on every acquisition, so the
                read-write lock gets slightly <em>less</em> done than a plain <code>ReentrantLock</code>. The table runs the sim’s
                current workload under every lock:
              </p>
              <CompareTable />
              <p className="text-sm text-muted-foreground">
                The sim charges the read-write lock one extra millisecond per acquisition. That figure is illustrative: the real cost
                depends on the JVM and the hardware. The direction isn’t: it does more work per acquisition than a plain lock (it
                tracks shared holds and each reader’s hold count).
              </p>
              <SubHeading>Who goes next: fair and non-fair modes</SubHeading>
              <p>
                The javadoc: the class “does not impose a reader or writer preference ordering”. In <strong>non-fair</strong> mode
                (the default) the order is unspecified, and “a nonfair lock that is continuously contended may indefinitely
                postpone one or more reader or writer threads”. In practice the JDK hedges: a newly arriving reader blocks if the
                thread at the head of the queue is a waiting writer (a heuristic in the source, which its comment calls “only a
                probabilistic effect”), while writers may barge in whenever the lock is free. The sim follows those rules. In{" "}
                <strong>fair</strong> mode, threads get in in “approximately arrival-order”: when the lock is released, either the
                longest-waiting writer gets it, or the group of readers that have waited longer than every writer.
              </p>
              <SubHeading>Downgrade yes, upgrade never</SubHeading>
              <p>
                Reentrancy works in the directions you’d hope, with one exception the javadoc states flatly: “a writer can acquire
                the read lock, but not vice-versa … If a reader tries to acquire the write lock it will never succeed.” So you can{" "}
                <strong>downgrade</strong> (hold the write lock, take the read lock, release the write lock) but never{" "}
                <strong>upgrade</strong>:
              </p>
              <CodeBlock language="kotlin" caption="Downgrading: allowed" code={DOWNGRADE_CODE} />
              <CodeBlock language="kotlin" caption="Upgrading: a deadlock with yourself" code={UPGRADE_CODE} />
              <Row>
                <Show preset="upgrade">Show me: upgrading deadlocks</Show>
              </Row>
              <p>
                In the sim R1 finishes its read and asks for the write lock while still holding the read lock. The write lock needs
                every read lock released, R1’s own included. Writers queue behind R1, and once R1’s write request heads the queue,
                new readers queue behind it too, until every thread is waiting and nothing can move. Turn on{" "}
                <strong>tryLock</strong> and replay: R1’s timed attempt fails, it releases its read lock in <code>finally</code>,
                and everything moves again. A timeout turns the hang into an error you can see.
              </p>
              <SubHeading>Other limits</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Only the write lock has a Condition; <code>readLock().newCondition()</code> throws{" "}
                    <code>UnsupportedOperationException</code>.
                  </>,
                  <>
                    The non-blocking <code>tryLock()</code> on either lock ignores the fair setting, as with{" "}
                    <code>ReentrantLock</code>.
                  </>,
                  <>
                    <strong>Hold limits changed in JDK 25.</strong> Up to JDK 24 the javadoc gave a maximum of 65,535 recursive write
                    locks and 65,535 read locks (each count was 16 bits of one <code>int</code> state). JDK 25 (
                    <a href="https://bugs.openjdk.org/browse/JDK-8352971" {...ext}>
                      JDK-8352971
                    </a>
                    ) moved the lock onto a <code>long</code> state, and the limit is now <code>Integer.MAX_VALUE</code> for each.
                  </>,
                ]}
              />
              <p>
                <strong>Its limitation</strong>: every read still writes to the lock’s shared state (one more reader in, one more
                out), so with many cores and short reads the lock itself becomes the contended thing. And a writer has to wait for
                every reader to leave.
              </p>
            </Section>

            <Section id="stamped-lock" title="Step 3: StampedLock and optimistic reads">
              <p>
                <a href={`${LOCKS_API}/StampedLock.html`} {...ext}>
                  <code>StampedLock</code>
                </a>{" "}
                (Java 8) has a write lock and a read lock that return a <code>long</code> <strong>stamp</strong>, which you pass
                back to unlock. Its new third mode is the <strong>optimistic read</strong>: <code>tryOptimisticRead()</code> returns
                a stamp without locking anything (zero if a writer holds the lock), you read the fields into locals, then{" "}
                <code>validate(stamp)</code> returns true only “if the lock has not been acquired in write mode since obtaining a
                given stamp.” If it fails, take a real read lock and read again.
              </p>
              <Row>
                <Show preset="optimistic">Show me: optimistic reads</Show>
              </Row>
              <p>
                Short reads with rare writes: almost every optimistic read validates, so readers never touch the lock’s state,
                and writers almost never wait for them (watch the worst write wait). The javadoc calls this mode “an extremely weak version of a
                read-lock, that can be broken by a writer at any time”.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="optimistic-read" title="An optimistic read that fails">
            <p>The sim counts outcomes. Step through one read where a writer gets in between the two field reads:</p>
            <OptimisticSteps />
            <CodeBlock language="kotlin" caption="The javadoc’s Point, in Kotlin" code={STAMPED_CODE} />
            <p>
              The pattern is fragile in exactly the way the javadoc says: “Fields read while in optimistic read mode may be wildly
              inconsistent”. Read only plain fields, copy them to locals, call nothing with side effects, and use the values only
              after <code>validate</code>. If you read a reference optimistically and then follow it, you may follow a reference that
              a writer is halfway through replacing. In memory-model terms, the writes before the last write unlock happen-before your
              reads only “if a later validate returns true”.
            </p>
            <SubHeading>Conversions</SubHeading>
            <p>
              <code>tryConvertToWriteLock(stamp)</code> is the upgrade the read-write lock can’t do, but it’s a <em>try</em>: it
              returns a write stamp if you’re already the writer, the only reader, or holding an optimistic stamp while the lock is
              free, and zero otherwise, so you release and take the write lock the normal way. It never blocks waiting for itself.
            </p>
            <CodeBlock language="kotlin" caption="Upgrading without deadlock" code={CONVERT_CODE} />
            <SubHeading>Not a drop-in replacement</SubHeading>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Not reentrant.</strong> “They are not reentrant, so locked bodies should not call other unknown methods
                  that may try to re-acquire locks.” A second <code>writeLock()</code> from the holder waits for itself.
                </>,
                <>
                  <strong>No owner.</strong> Like a Semaphore, a lock taken in one thread can be released or converted in another,
                  so nothing catches an unlock from the wrong thread.
                </>,
                <>
                  <strong>No Conditions.</strong> It doesn’t implement <code>Lock</code> or <code>ReadWriteLock</code>; the views{" "}
                  <code>asReadLock()</code>, <code>asWriteLock()</code> and <code>asReadWriteLock()</code> adapt it for code that
                  expects them, but their <code>newCondition()</code> throws <code>UnsupportedOperationException</code>.
                </>,
                <>
                  <strong>No fairness option.</strong> Its scheduling “does not consistently prefer readers over writers or vice
                  versa”, and the try methods follow no fairness policy.
                </>,
                <>
                  The javadoc pitches it as an internal tool: “designed for use as internal utilities in the development of
                  thread-safe components”.
                </>,
              ]}
            />
          </Section>

          <Section id="aqs" title="Underneath: AbstractQueuedSynchronizer">
            <p>
              <code>ReentrantLock</code>, <code>Semaphore</code> and <code>CountDownLatch</code> are all thin classes around an inner{" "}
              <code>Sync</code> that extends{" "}
              <a href={`${LOCKS_API}/AbstractQueuedSynchronizer.html`} {...ext}>
                <code>AbstractQueuedSynchronizer</code>
              </a>{" "}
              (AQS, Java 5). It’s “a framework for implementing blocking locks and related synchronizers … that rely on first-in-first-out
              (FIFO) wait queues”, designed around “a single atomic int value to represent state”. Each class decides what the int
              means: the hold count for a lock, the permits left for a Semaphore, the count for a latch. The source describes the
              queue as “a variant of a ‘CLH’ (Craig, Landin, and Hagersten) lock queue”, and waiting threads sleep with{" "}
              <a href={`${LOCKS_API}/LockSupport.html`} {...ext}>
                <code>LockSupport.park()</code>
              </a>{" "}
              until a release calls <code>unpark()</code>.
            </p>
            <AqsSteps />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>
                    <code>ReentrantReadWriteLock</code>
                  </strong>{" "}
                  was built on AQS too, splitting the int into two 16-bit counts. Since JDK 25 its <code>Sync</code> extends{" "}
                  <code>AbstractQueuedLongSynchronizer</code> (the same framework with a <code>long</code> state, Java 6), which is
                  what raised the hold limits.
                </>,
                <>
                  <strong>
                    <code>StampedLock</code>
                  </strong>{" "}
                  is not built on AQS. Its source keeps its own state word and “a modified form of CLH lock used in
                  AbstractQueuedSynchronizer”.
                </>,
                <>
                  <strong>Fairness is one method.</strong> AQS’s default is barging, and its javadoc notes throughput is “generally
                  highest” that way. A fair synchronizer’s <code>tryAcquire</code> simply fails when <code>hasQueuedPredecessors()</code>{" "}
                  is true.
                </>,
              ]}
            />
            <SubHeading>What a thread dump shows</SubHeading>
            <p>
              A thread waiting to enter <code>synchronized</code> is <code>BLOCKED</code>. A thread waiting on any of these locks is
              parked, so its{" "}
              <Link href="/concepts/java-threads/" className={link}>
                Thread.State
              </Link>{" "}
              is <code>WAITING</code> (<code>LockSupport.park</code>), or <code>TIMED_WAITING</code> in a timed{" "}
              <code>tryLock</code> (<code>parkNanos</code>). jstack prints it as <code>WAITING (parking)</code> with the lock or its{" "}
              <code>Sync</code> as the object parked on. The sim labels its waiting threads the same way.
            </p>
            <Callout tone="side">
              <strong>Virtual threads.</strong> In JDK 21–23 a virtual thread that blocked inside <code>synchronized</code> pinned
              its carrier, and the advice was to switch to <code>ReentrantLock</code>, whose parking doesn’t pin.{" "}
              <a href="https://openjdk.org/jeps/491" {...ext}>
                JEP 491
              </a>{" "}
              (JDK 24) removed that pinning, and it says that you can now “choose between synchronized and the APIs in the
              java.util.concurrent.locks package based solely upon which best solves the problem at hand”, with no need to revert
              code already migrated. See{" "}
              <Link href="/concepts/java-virtual-threads/" className={link}>
                virtual threads
              </Link>
              .
            </Callout>
          </Section>

          <Section id="analogy" title="A real-life analogy">
            <Analogy items={STAMPED_ANALOGY} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which lock">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Start with <code>synchronized</code> (JEP 491 and Java Concurrency in Practice agree on this). Move to{" "}
              <code>ReentrantLock</code> for a timeout, interruptibility, fairness or several Conditions, to a read-write lock only
              when measurements show long reads queueing, and to <code>StampedLock</code> inside a small, self-contained class. If
              the shared state is one variable or one map, skip locks: use an atomic or a concurrent collection.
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

          <Section id="next" title="Next: no lock at all">
            <p>
              Every lock on this page parks the threads it makes wait, and waking them up costs time. When the shared state is a
              single variable, a hardware compare-and-set can update it with no lock, no queue and no parking:{" "}
              <ConceptLink slug="java-atomics" className={link}>
                atomics and CAS
              </ConceptLink>
              . If locks are tangling you up instead, see{" "}
              <ConceptLink slug="java-deadlock" className={link}>
                deadlock and liveness
              </ConceptLink>
              .
            </p>
          </Section>
        </div>
      </LocksProvider>
    </ConceptPage>
  );
}
