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
import { AdderCells } from "@/components/sims/java-atomics/adder-cells";
import { CasSteps } from "@/components/sims/java-atomics/cas-steps";
import { CounterSim } from "@/components/sims/java-atomics/counter-sim";
import { AtomicsProvider, ShowMeAtomics } from "@/components/sims/java-atomics/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  ABA_CODE,
  ACCESS_MODES,
  ADDER_CODE,
  CAS_LOOP_CODE,
  CHAIN,
  CLASSES_CODE,
  CLASS_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  METHOD_ROWS,
  MULTI_VAR_CODE,
  PITFALLS,
  SIDE_EFFECT_CODE,
  TAKEAWAYS,
  TALLY_ANALOGY,
  UPDATER_CODE,
  VARHANDLE_CODE,
  VOLATILE_PLUS_CODE,
} from "./content";

const SLUG = "java-atomics";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const API = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base";
const ATOMIC = `${API}/java/util/concurrent/atomic`;
const SRC = "https://github.com/openjdk/jdk/blob/jdk-25%2B36/src";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaAtomicsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <AtomicsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CounterSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="one-counter" title="A lock for one number">
              <p>
                The{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java Concurrency hub
                </Link>{" "}
                introduced atomics in a paragraph. This page goes underneath: what compare-and-set is, what the{" "}
                <code>java.util.concurrent.atomic</code> classes give you, where CAS breaks (ABA, contention), and what replaced{" "}
                <code>sun.misc.Unsafe</code>. It starts with a counter that many threads increment.
              </p>
              <p>
                A plain <code>count++</code> is three steps: read the value, add one, write it back. Two threads that read the same value
                both write the same result, and one increment disappears. Making the field <code>volatile</code> doesn’t help: it makes
                every read and write visible to other threads (see{" "}
                <Link href="/concepts/java-memory-model/" className={link}>
                  the Java Memory Model
                </Link>
                ), but the three steps are still three.
              </p>
              <CodeBlock language="kotlin" caption="volatile is not atomic" code={VOLATILE_PLUS_CODE} />
              <Row>
                <ShowMeAtomics action={{ type: "demo", mode: "plain", threads: 4 }}>Show me: plain int</ShowMeAtomics>
                <ShowMeAtomics action={{ type: "demo", mode: "volatile", threads: 4 }}>volatile: same losses</ShowMeAtomics>
              </Row>
              <p>
                With the same seed, the two modes lose exactly the same updates: the sim models the read-modify-write race, which{" "}
                <code>volatile</code> doesn’t touch. (A plain field can also be read stale, which the sim doesn’t show.)
              </p>
              <p>
                The classic fix is a lock:{" "}
                <ConceptLink slug="java-synchronized" className={link}>
                  synchronized
                </ConceptLink>{" "}
                or a{" "}
                <ConceptLink slug="java-locks" className={link}>
                  ReentrantLock
                </ConceptLink>{" "}
                around <code>count++</code>. It is correct, but it’s a lot of machinery for a critical section of one add:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Contended threads block.</strong> A thread that finds the lock held is parked by the OS and has to be woken
                    later: a context switch, far slower than the add itself.
                  </>,
                  <>
                    <strong>Convoys.</strong> If the holder is descheduled mid-section, every thread behind it waits too, doing nothing.
                  </>,
                  <>
                    <strong>All-or-nothing progress.</strong> A thread holding the lock that stalls (a page fault, a GC pause, being
                    preempted) stalls everyone who needs that counter.
                  </>,
                ]}
              />
              <Row>
                <ShowMeAtomics action={{ type: "demo", mode: "synchronized", threads: 4 }}>Show me: synchronized parks</ShowMeAtomics>
              </Row>
              <p>
                In the sim the count is exact, but watch the parks: every parked thread needs a wake-up that takes several rounds, and the
                thread that just unlocked often barges straight back in while the others are still waking. The chain this page follows:
              </p>
              <FlowChain steps={CHAIN} label="From a lock per counter to VarHandle" />
              <Analogy items={TALLY_ANALOGY} />
            </Section>

            <Section id="cas" title="Step 1: compare-and-set, the instruction">
              <p>
                <strong>Compare-and-set (CAS)</strong> takes a location, an expected value and a new value. In one indivisible step it
                checks whether the location still holds the expected value; if so it writes the new one and reports success, if not it
                writes nothing and reports failure. No lock is taken; the processor makes the compare and the write atomic.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>x86-64</strong>: HotSpot emits a <code>lock cmpxchg</code> for a CAS, and a single <code>lock xadd</code>{" "}
                    for <code>getAndAdd</code> (see the{" "}
                    <a href={`${SRC}/hotspot/cpu/x86/x86_64.ad`} {...ext}>
                      x86_64.ad
                    </a>{" "}
                    rules <code>compareAndSwapI</code> and the <code>GetAndAddI</code> rules).
                  </>,
                  <>
                    <strong>AArch64</strong>: with the ARMv8.1 LSE atomics (<code>UseLSE</code>), HotSpot emits a CAS instruction;
                    without them, a load-exclusive / store-exclusive pair, where the store fails if another core touched the location in
                    between (
                    <a href={`${SRC}/hotspot/cpu/aarch64/macroAssembler_aarch64.cpp`} {...ext}>
                      MacroAssembler::cmpxchg
                    </a>
                    ).
                  </>,
                ]}
              />
              <p>Built on that, an increment becomes a loop: read, compute on your own copy, CAS, and go round again if you lost.</p>
              <CasSteps />
              <CodeBlock language="kotlin" caption="The retry loop, and the method that already is one" code={CAS_LOOP_CODE} />
              <Row>
                <ShowMeAtomics action={{ type: "demo", mode: "atomic", threads: 8 }}>Show me: AtomicLong, 8 threads</ShowMeAtomics>
              </Row>
              <p>
                Every increment arrives, and no thread ever parks. The price is in the <strong>CAS failed</strong> counter: each failure is
                a thread redoing its read and add. Slide the threads up and failures grow while the increments per round stay flat (the
                chart under the sim).
              </p>
              <SubHeading>Lock-free is not wait-free</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Lock-free</strong>: however the threads are scheduled, <em>some</em> thread completes its operation in a finite
                    number of steps. A CAS only fails because another thread’s succeeded, so the system as a whole always makes progress,
                    and a descheduled thread can’t block the rest the way a lock holder can.
                  </>,
                  <>
                    <strong>Wait-free</strong>: <em>every</em> thread completes in a bounded number of its own steps. A CAS loop doesn’t
                    promise that: an unlucky thread can lose again and again under contention.
                  </>,
                  <>
                    So CAS <strong>doesn’t block, but it can spin</strong>. Under heavy contention many threads burn CPU on failed attempts,
                    all fighting over one cache line, which is what LongAdder (step 4) addresses.
                  </>,
                ]}
              />
            </Section>

            <Section id="atomic-classes" title="Step 2: the atomic classes">
              <p>
                <a href={`${ATOMIC}/package-summary.html`} {...ext}>
                  java.util.concurrent.atomic
                </a>{" "}
                (Java 5) describes itself as “a small toolkit of classes that support lock-free thread-safe programming on single
                variables”.
              </p>
              <DataTable columns={["Classes", "Since", "For"]} rows={CLASS_ROWS} />
              <CodeBlock language="kotlin" caption="Everyday use" code={CLASSES_CODE} />
              <SubHeading>The methods, and their memory effects</SubHeading>
              <p>
                Every method’s javadoc names a{" "}
                <a href={`${API}/java/lang/invoke/VarHandle.html`} {...ext}>
                  VarHandle
                </a>{" "}
                access mode for its memory effects. <code>get()</code> is a volatile read, <code>set()</code> a volatile write, and{" "}
                <code>compareAndSet</code> and the arithmetic methods read and write with volatile semantics. So an atomic gives you{" "}
                <code>volatile</code>’s visibility and ordering (the happens-before edges on the{" "}
                <Link href="/concepts/java-memory-model/#happens-before" className={link}>
                  memory model page
                </Link>
                ) plus an atomic read-modify-write. The Java 8 package docs said it in one line: the memory effects of atomics
                “generally follow the rules for volatiles”.
              </p>
              <DataTable columns={["Method (AtomicInteger / AtomicLong)", "Since", "What it does"]} rows={METHOD_ROWS} />
              <p>
                The <code>weakCompareAndSet</code> story: in Java 5–8 its javadoc said it “may fail spuriously and does not provide
                ordering guarantees”, unlike <code>compareAndSet</code> beside it. Java 9 deprecated it, because the name “implies
                volatile memory effects” while it has plain ones, and added{" "}
                <code>weakCompareAndSetPlain</code>, <code>weakCompareAndSetVolatile</code>, <code>weakCompareAndSetAcquire</code> and{" "}
                <code>weakCompareAndSetRelease</code>. Note that VarHandle’s own <code>weakCompareAndSet</code> (no suffix) has
                volatile effects; AtomicInteger’s <code>weakCompareAndSetVolatile</code> maps to it.
              </p>
              <CodeBlock language="kotlin" caption="updateAndGet’s function may run more than once" code={SIDE_EFFECT_CODE} />
              <SubHeading>Field updaters: CAS without an object per field</SubHeading>
              <p>
                An <code>AtomicInteger</code> field is a separate object, with its header and a pointer to follow. A structure with
                millions of nodes can instead keep a <code>volatile int</code> in each node and share one{" "}
                <a href={`${ATOMIC}/AtomicIntegerFieldUpdater.html`} {...ext}>
                  AtomicIntegerFieldUpdater
                </a>
                . Its javadoc warns the guarantees are weaker: its <code>compareAndSet</code> is atomic only “with respect to other
                calls to compareAndSet and set” on the same updater, not to other writes of the field. Today a VarHandle (step 5) does the
                same job with the full guarantees.
              </p>
              <CodeBlock language="java" caption="Java only: a reference count through a field updater" code={UPDATER_CODE} />
            </Section>

            <Section id="aba" title="Step 3: the ABA problem">
              <p>
                A CAS compares values, not histories. If a location goes A → B → A between your read and your CAS, the CAS sees A and
                succeeds, though everything you computed from the first A may now be wrong. For a counter that’s harmless. For a
                pointer-based structure it can be a corruption: the classic case is a lock-free stack (a Treiber stack) whose{" "}
                <code>pop()</code> reads <code>top</code> and <code>top.next</code>, then CASes <code>top</code> from one to the other.
              </p>
              <Row>
                <ShowMeAtomics action={{ type: "abaDemo", variant: "reference" }}>Show me: ABA corrupts the stack</ShowMeAtomics>
                <ShowMeAtomics action={{ type: "abaDemo", variant: "stamped" }}>AtomicStampedReference catches it</ShowMeAtomics>
              </Row>
              <p>
                In the first run T1 reads top = A and A.next = B, then pauses. T2 pops A and B, puts B in a free list, and pushes A back.
                T1’s CAS(A → B) succeeds: top now points at B, a node T2 already took, and C is unreachable.
              </p>
              <p>
                The fix is to make “changed and changed back” visible.{" "}
                <a href={`${ATOMIC}/AtomicStampedReference.html`} {...ext}>
                  AtomicStampedReference
                </a>{" "}
                pairs the reference with an <code>int</code> stamp, and its <code>compareAndSet</code> succeeds only if the reference is{" "}
                <code>==</code> the expected one <em>and</em> the stamp equals the expected stamp. Bump the stamp on every change and T1’s
                CAS fails on stamp 3 ≠ 0. (Its javadoc notes the implementation boxes each [reference, stamp] pair into an internal
                object, so every update allocates.){" "}
                <a href={`${ATOMIC}/AtomicMarkableReference.html`} {...ext}>
                  AtomicMarkableReference
                </a>{" "}
                pairs it with one boolean instead; the package docs suggest using the bit to mean “logically deleted” in a data
                structure.
              </p>
              <CodeBlock language="kotlin" caption="A stack whose CAS checks a stamp" code={ABA_CODE} />
              <Callout tone="side">
                <strong>Where garbage collection helps.</strong> In C, ABA often comes from memory reuse: a node is freed and{" "}
                <code>malloc</code> hands the same address to a new node. In Java a node can’t be reclaimed while any thread still holds a
                reference to it, so a stack that allocates a fresh node on every push doesn’t get that kind of ABA. It still bites when{" "}
                <strong>your code reuses</strong> nodes (a pool or free list, as T2 does above), or when the value itself can{" "}
                <strong>legitimately repeat</strong>: an <code>AtomicInteger</code> state that goes IDLE → BUSY → IDLE, or a reference to
                a shared cached object such as a small boxed <code>Integer</code>.
              </Callout>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="contention" title="Step 4: contention, LongAdder and LongAccumulator">
            <p>
              Lock-free doesn’t mean contention-free. With many threads incrementing one <code>AtomicLong</code>, all of them want the
              same cache line in exclusive state: one CAS wins, the rest fail and go round, and the line bounces from core to core. The
              chart under the sim shows the shape (illustrative): AtomicLong’s increments per round stay flat as threads grow, while
              failures per increment climb.
            </p>
            <p>
              <a href={`${ATOMIC}/LongAdder.html`} {...ext}>
                LongAdder
              </a>{" "}
              (Java 8) gives up on one variable. It is built on the package-private{" "}
              <a href={`${SRC}/java.base/share/classes/java/util/concurrent/atomic/Striped64.java`} {...ext}>
                Striped64
              </a>
              , and its source comment describes the scheme:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  With no contention, every update CASes a single <code>base</code> field.
                </>,
                <>
                  On the first failed CAS on base, a table of <strong>cells</strong> is created, size 2. Each thread picks a cell by a
                  per-thread hash (its <code>ThreadLocalRandom</code> probe).
                </>,
                <>
                  On further contention the table doubles, up to “the nearest power of two greater than or equal to the number of CPUS”;
                  a thread that keeps colliding rehashes to another cell.
                </>,
                <>
                  <code>sum()</code> is base plus every cell.
                </>,
              ]}
            />
            <AdderCells />
            <Row>
              <ShowMeAtomics action={{ type: "demo", mode: "adder", threads: 8 }}>Show me: LongAdder, 8 threads</ShowMeAtomics>
            </Row>
            <p>
              Watch the cells appear after the first failure on base, and the failures stay low once threads land in different cells.
              Press <strong>sum()</strong> while it runs: the reader walks base and the cells one per round while other threads keep
              adding, and the result lands somewhere between the count when it started and the count when it returned. The javadoc is
              blunt about it: “The returned value is NOT an atomic snapshot”.
            </p>
            <CodeBlock language="kotlin" caption="LongAdder and LongAccumulator" code={ADDER_CODE} />
            <ProsCons
              prosLabel="What LongAdder fixed"
              consLabel="What it costs"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    "Writes scale: contended threads update different cells",
                    "Same as AtomicLong when uncontended (one CAS on base)",
                    "Drop-in for statistics and counters",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "sum() is not an atomic snapshot",
                    "More memory: padded cells, up to the CPU count",
                    "No compareAndSet, no incrementAndGet",
                    "reset() is only safe with no concurrent updates",
                  ]}
                />
              }
            />
            <p>
              The javadoc’s own guidance: LongAdder is “usually preferable to AtomicLong when multiple threads update a common sum that
              is used for purposes such as collecting statistics, not for fine-grained synchronization control”. So{" "}
              <strong>AtomicLong is still right</strong> when contention is low (the two behave alike), when you need the value an
              update produced (<code>incrementAndGet</code> for an id), or when you need an exact <code>compareAndSet</code>.{" "}
              <a href={`${ATOMIC}/LongAccumulator.html`} {...ext}>
                LongAccumulator
              </a>{" "}
              generalises the idea to any function, which must be side-effect-free and, because accumulation order isn’t guaranteed,
              should be associative and commutative (max, min, sum).
            </p>
            <SubHeading>False sharing and @Contended</SubHeading>
            <p>
              Cells sitting next to each other in an array would share a cache line, and two threads writing “different” cells would
              still fight over it: <strong>false sharing</strong>. Striped64’s <code>Cell</code> class is annotated{" "}
              <a href={`${SRC}/java.base/share/classes/jdk/internal/vm/annotation/Contended.java`} {...ext}>
                <code>@jdk.internal.vm.annotation.Contended</code>
              </a>
              , a hint that the object should be isolated from others; HotSpot pads it by <code>ContendedPaddingWidth</code>, 128 bytes
              by default. The annotation is JDK-internal, and the <code>RestrictContended</code> flag (on by default) limits it to
              trusted classes; application code would need <code>-XX:-RestrictContended</code>. It trades memory for speed, so it pays
              only where different threads hammer neighbouring fields.
            </p>
          </Section>

          <Section id="varhandle" title="Step 5: VarHandle, CAS on any field">
            <p>
              Field updaters are reflective and weaker, and an Atomic object per field costs memory. So libraries reached for{" "}
              <code>sun.misc.Unsafe.compareAndSwapInt</code>, which is unsupported and can crash the JVM if misused.{" "}
              <a href="https://openjdk.org/jeps/193" {...ext}>
                JEP 193
              </a>{" "}
              (Java 9) added <strong>VarHandle</strong>: “a standard means to invoke the equivalents of various
              java.util.concurrent.atomic and sun.misc.Unsafe operations upon object fields and array elements”, with performance meant
              to match Unsafe’s and the usual access checks. Since Java 9 the atomic classes themselves are specified in terms of
              VarHandle access modes.
            </p>
            <CodeBlock language="java" caption="Java only: CAS on a field through a VarHandle" code={VARHANDLE_CODE} />
            <p>
              Every access names its memory mode, from weakest to strongest (the full meaning is on the{" "}
              <Link href="/concepts/java-memory-model/" className={link}>
                memory model page
              </Link>
              ):
            </p>
            <DataTable columns={["Mode", "Methods", "Guarantees (VarHandle javadoc)"]} rows={ACCESS_MODES} />
            <p>
              A VarHandle’s mode overrides the field’s declaration: a plain <code>get</code> on a <code>volatile</code> field is a plain
              read, and the javadoc warns that mixing modes on one variable needs “extreme care”. Default to the volatile modes;
              weaker ones are for library authors who can prove they suffice.
            </p>
            <Callout tone="side">
              Context:{" "}
              <a href="https://openjdk.org/jeps/471" {...ext}>
                JEP 471
              </a>{" "}
              (JDK 23) deprecated the memory-access methods in <code>sun.misc.Unsafe</code> for removal, naming VarHandle and the
              Foreign Function &amp; Memory API as their replacements, and{" "}
              <a href="https://openjdk.org/jeps/498" {...ext}>
                JEP 498
              </a>{" "}
              (JDK 24) makes the first use of one print a warning at run time.
            </Callout>
          </Section>

          <Section id="one-variable" title="The limit: one variable">
            <p>
              Every tool on this page makes <em>one</em> variable safe. An invariant that spans two (low ≤ high, a balance and its
              transaction list) breaks if you update them with two atomics, because another thread can act between the calls. Two
              ways out: put the related values in one immutable object and swap it with a single CAS, or use a lock.
            </p>
            <CodeBlock language="kotlin" caption="Two atomics vs one immutable snapshot" code={MULTI_VAR_CODE} />
            <p>
              The snapshot works well when writes are rare (each update copies the object). For whole data structures (a map many
              threads update, a queue), don’t build them from atomics yourself: use{" "}
              <ConceptLink slug="java-concurrent-collections" className={link}>
                concurrent collections
              </ConceptLink>
              , which are built from these same CAS operations and locks.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Start from the invariant. One flag with one writer: volatile. One number many threads update: an atomic, or a LongAdder
              if it’s a hot statistic. Several values that must agree: an immutable snapshot behind an AtomicReference, or a lock.
              A whole structure: a concurrent collection.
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

          <Section id="next" title="Next">
            <p>
              Why does a successful CAS make the writer’s earlier writes visible to the next reader, and what exactly do acquire and
              release promise? That’s{" "}
              <Link href="/concepts/java-memory-model/" className={link}>
                the Java Memory Model
              </Link>
              . After it,{" "}
              <ConceptLink slug="java-concurrent-collections" className={link}>
                concurrent collections
              </ConceptLink>{" "}
              put these pieces together into maps and queues you can share. Back to the{" "}
              <Link href="/concepts/java-concurrency/" className={link}>
                Java Concurrency hub
              </Link>
              .
            </p>
          </Section>
        </div>
      </AtomicsProvider>
    </ConceptPage>
  );
}
