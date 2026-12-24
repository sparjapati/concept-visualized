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
import { TermList } from "@/components/concept/term-list";
import { MarkWord } from "@/components/sims/java-synchronized/mark-word";
import { MonitorSim } from "@/components/sims/java-synchronized/monitor-sim";
import { ShowMeSynchronized, SynchronizedProvider } from "@/components/sims/java-synchronized/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { ScenarioId } from "@/lib/sim/java-synchronized";
import {
  BIASED_CONS,
  BIASED_PROS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  INFLATE_TERMS,
  JAVAP_CODE,
  LIMIT_TERMS,
  LOCKED_OBJECT_ROWS,
  LOCKING_TIMELINE,
  MARK_TAG_ROWS,
  MUTEX_TERMS,
  MUTEX_VS_SEMAPHORE,
  PITFALLS,
  ROOM_ANALOGY,
  STATIC_SYNC_CODE,
  STRING_LOCK_CODE,
  SYNC_FORMS_CODE,
  TAKEAWAYS,
  WAIT_NESTED_CODE,
} from "./content";

const SLUG = "java-synchronized";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const JLS = "https://docs.oracle.com/javase/specs/jls/se25/html";
const JVMS = "https://docs.oracle.com/javase/specs/jvms/se25/html";

function Show({ id, children }: { id: ScenarioId; children: React.ReactNode }) {
  return <ShowMeSynchronized action={{ type: "scenario", id }}>{children}</ShowMeSynchronized>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function To({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

function Jep({ n }: { n: number }) {
  return (
    <a href={`https://openjdk.org/jeps/${n}`} {...ext}>
      JEP {n}
    </a>
  );
}

export default function JavaSynchronizedPage() {
  return (
    <ConceptPage slug={SLUG}>
      <SynchronizedProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <MonitorSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="from-the-race" title="Where the last page left off">
              <p>
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java Concurrency
                </Link>{" "}
                showed the race: two threads run <code>count++</code> at once and updates vanish, and wrapping it in{" "}
                <code>synchronized</code> makes every schedule end at the right total. That page treats <code>synchronized</code> as a black
                box that “just works”. This one opens the box: what a mutex is, which object is actually locked, what the compiler emits, what
                the JVM does when the lock is free and when it’s fought over, and the limits that led to explicit locks.
              </p>
            </Section>

            <Section id="mutex" title="The idea: a mutex">
              <p>
                A <strong>mutex</strong> (mutual-exclusion lock) is the simplest fix for a race: make the racing code run one thread at a time.
                Five words carry the whole idea:
              </p>
              <TermList items={MUTEX_TERMS} />
              <SubHeading>A mutex is not a binary semaphore</SubHeading>
              <p>
                A <code>Semaphore</code> with one permit also lets one thread in at a time, so it looks like a mutex. The difference is
                ownership:
              </p>
              <DataTable columns={["", "Mutex (Java monitor)", "Binary semaphore"]} rows={MUTEX_VS_SEMAPHORE} />
              <p>
                The <code>Semaphore</code> javadoc calls that missing ownership a feature “in some specialized contexts, such as deadlock
                recovery”. For guarding data, you want the owner rule. Semaphores proper (limiting N at once) are on{" "}
                <Link href="/concepts/java-thread-coordination/#semaphore" className={link}>
                  Coordinating threads: Semaphore
                </Link>
                .
              </p>
              <Analogy items={ROOM_ANALOGY} />
            </Section>

            <Section id="monitors" title="Every object has a monitor">
              <p>
                Java builds the mutex into every object. In the words of{" "}
                <a href={`${JLS}/jls-17.html#jls-17.1`} {...ext}>
                  JLS §17.1
                </a>
                : “Each object in Java is associated with a monitor, which a thread can lock or unlock. Only one thread at a time may hold a lock
                on a monitor.” A monitor is that lock plus a <strong>wait set</strong> for <code>wait()</code>/<code>notify()</code>. There
                are two ways to use it, a block and a method; in Kotlin they are the <code>synchronized(lock) {"{ }"}</code> standard-library
                function and the <code>@Synchronized</code> annotation:
              </p>
              <CodeBlock language="kotlin" code={SYNC_FORMS_CODE} />
              <p>
                Kotlin has no <code>static</code>, so the third form is Java-only syntax. A static synchronized method locks the{" "}
                <code>Class</code> object, which is the same monitor as <code>synchronized (Registry.class)</code> (JLS §8.4.3.6 spells out
                exactly this equivalence):
              </p>
              <CodeBlock language="java" code={STATIC_SYNC_CODE} />
              <DataTable columns={["You write", "The monitor locked"]} rows={LOCKED_OBJECT_ROWS} />
              <p>
                The lock is on the <em>object</em>, not on the code. Two different blocks on the same object exclude each other; the same
                block run on two different objects doesn’t:
              </p>
              <Row>
                <Show id="different">Show me: different objects</Show>
                <Show id="contend">Same object</Show>
              </Row>
              <SubHeading>Which object to lock: a private final one</SubHeading>
              <p>
                Since any code with a reference can lock an object, locking <code>this</code> (what a synchronized method does) or a public
                field lets outside code take your lock, on purpose or by accident. A <code>private val lock = Any()</code> can’t be reached
                from outside, and being a <code>val</code> it can’t be swapped for a different object halfway through. The worst choices are
                objects that are secretly shared across the whole JVM:
              </p>
              <CodeBlock language="kotlin" code={STRING_LOCK_CODE} />
              <p>
                String literals are interned (
                <a href={`${JLS}/jls-3.html#jls-3.10.5`} {...ext}>
                  JLS §3.10.5
                </a>
                ), so every <code>&quot;LOCK&quot;</code> in the program is one object. <code>Integer.valueOf</code> “will always cache
                values in the range -128 to 127”, so a boxed small number is shared too.
              </p>
              <Row>
                <Show id="stringLiteral">Show me: two classes, one String</Show>
              </Row>
            </Section>

            <Section id="reentrancy" title="Reentrancy, the hold count, and wait()">
              <p>
                JLS §17.1: “A thread <em>t</em> may lock a particular monitor multiple times; each unlock reverses the effect of one lock
                operation.” So a synchronized method can call another synchronized method on the same object without deadlocking itself.
                The JVMS describes it as an <strong>entry count</strong>: <code>monitorenter</code> by the owner increments it,{" "}
                <code>monitorexit</code> decrements it, and the monitor is free only at zero. Leaving one block from hold count 2 keeps the
                lock:
              </p>
              <Row>
                <Show id="reentrant">Show me: hold count 2</Show>
              </Row>
              <p>
                <code>wait()</code> is the one call that gives a monitor up from the inside.{" "}
                <a href={`${JLS}/jls-17.html#jls-17.2.1`} {...ext}>
                  JLS §17.2.1
                </a>{" "}
                says the waiting thread “performs <em>n</em> unlock actions”, all its holds at once, and on the way out “performs{" "}
                <em>n</em> lock actions”, so it comes back with the same count. And the <code>Object.wait</code> javadoc: “only the locks
                on this object are relinquished; any other objects on which the current thread may be synchronized remain locked while the
                thread waits.” <code>Object.wait</code> isn’t visible on Kotlin’s <code>Any</code>, so this one is Java:
              </p>
              <CodeBlock language="java" code={WAIT_NESTED_CODE} />
              <Row>
                <Show id="waitReleases">Show me: wait() releases only lockB</Show>
              </Row>
              <p>
                In that preset worker-3 stays BLOCKED on <code>lockA</code> for as long as worker-1 waits: a classic way to stall a system
                (and, with the locks taken in the other order elsewhere, to deadlock it). How <code>wait</code>/<code>notify</code> are used
                properly is on{" "}
                <Link href="/concepts/java-thread-coordination/#wait-notify" className={link}>
                  Coordinating threads
                </Link>
                .
              </p>
            </Section>

            <Section id="guarantees" title="What synchronized guarantees, and what it doesn’t">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Mutual exclusion</strong> among threads that lock the <em>same</em> object.
                  </>,
                  <>
                    <strong>Visibility and ordering:</strong> “An unlock action on monitor m <em>synchronizes-with</em> all subsequent lock
                    actions on m” (
                    <a href={`${JLS}/jls-17.html#jls-17.4.4`} {...ext}>
                      JLS §17.4.4
                    </a>
                    ), which makes every write before the unlock visible to the next thread that locks it. That edge is what the{" "}
                    <Link href="/concepts/java-memory-model/" className={link}>
                      Java Memory Model
                    </Link>{" "}
                    page builds on.
                  </>,
                  <>
                    <strong>Release on every exit</strong>, normal or by exception (the bytecode below shows how).
                  </>,
                  <>
                    <strong>Not</strong> protection of the object’s fields from code that doesn’t lock: “Acquiring the lock associated with an
                    object does not in itself prevent other threads from accessing fields of the object or invoking un-synchronized methods
                    on the object” (
                    <a href={`${JLS}/jls-14.html#jls-14.19`} {...ext}>
                      JLS §14.19
                    </a>
                    ). A lock is a convention every access must follow.
                  </>,
                  <>
                    <strong>Not</strong> any order among waiting threads, and no deadlock detection: the JLS “neither prevents nor requires
                    detection of deadlock conditions”. Take two locks in opposite orders in the sim and it reports the cycle; see{" "}
                    <To slug="java-deadlock">Deadlock and liveness</To>.
                  </>,
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="bytecode" title="What the compiler emits">
            <p>
              A synchronized block compiles to a <code>monitorenter</code>, the body, and <strong>two</strong> <code>monitorexit</code>s: one
              on the normal path, and one in a catch-all exception handler that releases the monitor and rethrows. This is real{" "}
              <code>javap -c -v</code> output from javac 21 for <code>synchronized (lock) {"{ count++; }"}</code>, trimmed to the method
              bodies (the comments on the right are added):
            </p>
            <CodeBlock language="text" caption="Excerpt: javap -c -v Counter.class (javac 21), constant pool and line tables trimmed" code={JAVAP_CODE} />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  The second exception-table row makes the handler cover its own instructions (offsets 22 to 25), a pattern javac emits so the
                  monitor is still released if something is thrown inside the handler.
                </>,
                <>
                  A synchronized <em>method</em> has no such instructions: the method’s <code>ACC_SYNCHRONIZED</code> flag tells the JVM to
                  enter the monitor on invocation and exit it “whether the method invocation completes normally or abruptly” (
                  <a href={`${JVMS}/jvms-2.html#jvms-2.11.10`} {...ext}>
                    JVMS §2.11.10
                  </a>
                  ). Kotlin’s <code>@Synchronized</code> sets the same flag, and its <code>synchronized(lock) {"{ }"}</code> inlines to the
                  same <code>monitorenter</code>/<code>monitorexit</code> pair (checked with kotlinc and javap).
                </>,
                <>
                  <a href={`${JVMS}/jvms-6.html#jvms-6.5.monitorexit`} {...ext}>
                    monitorexit
                  </a>{" "}
                  by a thread that isn’t the owner throws <code>IllegalMonitorStateException</code>: the “only the owner releases” rule,
                  enforced by the JVM. And after the count reaches zero, “other threads that are blocking to enter the monitor are allowed to
                  attempt to do so”: an attempt, not a hand-over in order.
                </>,
              ]}
            />
          </Section>

          <Section id="hotspot" title="Underneath: what HotSpot does">
            <Callout tone="side">
              Everything in this section is how <strong>HotSpot</strong> (the JVM in OpenJDK and most distributions) implements monitors. The
              JVMS leaves it open on purpose: a monitor “may be dynamically allocated at the time when a thread attempts to gain exclusive
              access to the object and freed at some later time”. None of it is a language guarantee, and it has changed several times.
            </Callout>
            <SubHeading>The mark word</SubHeading>
            <p>
              Every object starts with a header. Its first word, the <strong>mark word</strong>, holds the identity hash, the GC age and two{" "}
              <strong>lock tag bits</strong> that say what state the object’s lock is in:
            </p>
            <MarkWord />
            <DataTable columns={["Tag", "State", "What the rest means (JDK 26)"]} rows={MARK_TAG_ROWS} />
            <SubHeading>Fast path: lightweight locking</SubHeading>
            <p>
              Most locks are never contended, so the common case must be cheap. Since JDK 23 HotSpot’s default is{" "}
              <strong>lightweight locking</strong>: a compare-and-swap flips the tag from 01 to 00, and the object is pushed onto the
              thread’s small <strong>lock stack</strong> (8 entries in the JDK 26 source) so the JVM knows who owns it. Re-entering the object
              on top of that stack just pushes it again. Leaving pops it and flips the tag back. No other memory is involved. Before that,{" "}
              <strong>legacy stack-locking</strong> copied the header to the owner’s stack and wrote a pointer to the copy into the mark word,
              which compact object headers can’t allow because the class pointer lives there (
              <Jep n={450} />
              ).
            </p>
            <SubHeading>Slow path: inflation to an ObjectMonitor</SubHeading>
            <p>
              When the fast path isn’t enough, HotSpot <strong>inflates</strong> the lock: it allocates an <code>ObjectMonitor</code> and sets
              the tag to 10. The monitor holds the owner, a recursion count, an <strong>entry list</strong> of blocked threads (the entry set
              in the sim) and the <strong>wait set</strong>. What triggers it, from <code>synchronizer.cpp</code> at <code>jdk-26-ga</code>:
            </p>
            <TermList items={INFLATE_TERMS} />
            <p>
              <code>notify()</code> on a fast-locked object returns without inflating, since nobody can be in a wait set that doesn’t exist
              yet. An inflated monitor that falls idle isn’t freed at once: a background deflation thread later detaches it and the object
              goes back to unlocked. The lock-state row and the HotSpot line in the sim follow these rules.
            </p>
            <DataTable columns={["Version", "What changed in HotSpot locking"]} rows={LOCKING_TIMELINE} />

            <SubHeading>Biased locking: why it came and why it went</SubHeading>
            <p>
              Lightweight locking still costs one atomic CAS per uncontended lock. When biased locking was added to HotSpot, atomic
              instructions cost a lot more than they do today, and a lot of code locked objects that only one thread ever used. <strong>Biased locking</strong> removed even that: the first thread to lock
              an object wrote its own pointer into the header (the layout in the diagram), and from then on its re-locks were a plain
              comparison. <Jep n={374} /> lays out the trade:
            </p>
            <ProsCons prosLabel="What it bought" consLabel="Why it was removed" pros={<BulletList spacing="tight" items={BIASED_PROS} />} cons={<BulletList spacing="tight" items={BIASED_CONS} />} />
            <p>
              The JEP points out that code which benefited usually used the old synchronized collections, and newer code uses{" "}
              <code>HashMap</code>/<code>ArrayList</code> or the <code>java.util.concurrent</code> classes. So JDK 15 turned it off by default
              and JDK 18 removed it. The cost of its replacement is that one CAS on the uncontended path, which modern CPUs make cheap.
            </p>

            <SubHeading>JIT optimisations: elision and coarsening</SubHeading>
            <p>
              HotSpot’s C2 compiler can also remove locking it proves unnecessary. With <strong>escape analysis</strong> (
              <code>-XX:+DoEscapeAnalysis</code>, on by default) it can drop the lock on an object that never leaves the method, since no
              other thread could ever lock it. <strong>Lock coarsening</strong> (<code>-XX:+EliminateLocks</code>, on by default) merges
              back-to-back lock/unlock pairs on the same object into one, and <code>-XX:+EliminateNestedLocks</code> removes nested re-locks
              of an object already held. These are optimisations the compiler may or may not apply; correctness must never depend on them, and
              the memory-model guarantees stay the same either way.
            </p>
          </Section>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="limits" title="The limits of synchronized">
            <p>
              <code>synchronized</code> is simple and can’t leak, and for most shared state it’s the right default. But it is one fixed
              design, and these are the things it can’t do:
            </p>
            <TermList items={LIMIT_TERMS} />
            <SubHeading>Virtual threads: pinning, fixed in JDK 24</SubHeading>
            <p>
              On JDK 21 to 23 a virtual thread that blocked inside <code>synchronized</code> (on I/O, <code>wait()</code>, or entering a held
              monitor) <strong>pinned</strong> its carrier platform thread, because the monitor was owned through the carrier. A few long
              pins could stall the whole scheduler, and the advice was to replace <code>synchronized</code> with <code>ReentrantLock</code>.{" "}
              <Jep n={491} /> (JDK 24) changed that so virtual threads can “release their underlying platform threads” while blocked in
              synchronized code; the remaining pinning cases it lists are about class loading and initialisation, not <code>synchronized</code>.
              The details and a sim are on{" "}
              <Link href="/concepts/java-virtual-threads/#pinning" className={link}>
                Virtual threads: pinning
              </Link>
              .
            </p>
            <p>
              Each limit has a fix in <code>java.util.concurrent.locks</code>: <code>tryLock</code> with a timeout,{" "}
              <code>lockInterruptibly</code>, a fairness flag, several <code>Condition</code>s per lock, and <code>lock()</code>/
              <code>unlock()</code> you can call wherever you like (with the duty to call <code>unlock()</code> in a <code>finally</code>).
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: synchronized or something else?">
          <p>
            Ask these about the state you’re protecting. Each column says what the answer looks like when that tool fits, with a real-life
            case.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="next" title="Next: explicit locks">
            <p>
              Every limit above is a reason <code>ReentrantLock</code>, <code>ReadWriteLock</code> and <code>StampedLock</code> exist.{" "}
              <To slug="java-locks">Explicit locks</To> shows what each adds over <code>synchronized</code>, and what it costs you in return.
              For the overview of every shared-state tool, go back to the{" "}
              <Link href="/concepts/java-concurrency/" className={link}>
                Java Concurrency hub
              </Link>
              .
            </p>
          </Section>
        </div>
      </SynchronizedProvider>
    </ConceptPage>
  );
}
