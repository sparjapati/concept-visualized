import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { JmmSim } from "@/components/sims/java-memory-model/jmm-sim";
import { JmmProvider, ShowMeJmm } from "@/components/sims/java-memory-model/store";
import { TearingSim } from "@/components/sims/java-memory-model/tearing-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  BROKEN_DCL_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  HB_CONSEQUENCES,
  HOIST_CODE,
  LAYERS,
  LETTER_ANALOGY,
  LIBRARY_EDGES,
  MISCONCEPTIONS,
  NOTEPAD_ANALOGY,
  OFFICE_ANALOGY,
  ORDERING_CAUSES,
  ORDER_CODE,
  PIGGYBACK_CODE,
  PUBLISH_CODE,
  REORDER_CODE,
  RULES,
  SB_CODE,
  STOP_CODE,
  TAKEAWAYS,
  VERIFYING,
  VISIBILITY_CAUSES,
  VISIBILITY_VS_ORDERING,
} from "./content";

const SLUG = "java-memory-model";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ scenario, variant, children }: { scenario: string; variant: string; children: React.ReactNode }) {
  return <ShowMeJmm action={{ type: "set", scenario, variant }}>{children}</ShowMeJmm>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaMemoryModelPage() {
  return (
    <ConceptPage slug={SLUG}>
      <JmmProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Threads cannot be implemented as a library.”</p>
          <p className="mt-1 text-sm">Hans-J. Boehm (2005 paper title)</p>
          <p className="mt-2 text-sm italic text-pretty">
            Which is exactly why happens-before lives in the Java Language Specification: only the language can define what one thread is allowed to see of
            another.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <JmmSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="What may one thread see of another?">
              <p>
                This is the deep version of the happens-before summary in{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java concurrency
                </Link>
                . Read it when you want to know <em>why</em> those tools work and how to reason about code that has neither. The simulator is a small
                executable model of the rules: pick a litmus test and how its fields are declared, and it lists <strong>every outcome the memory model
                allows</strong>, computed by trying every legal reordering and interleaving, and draws the happens-before edges of any one of them.
              </p>
            </Section>

            <Section id="why" title="Why a memory model has to exist">
              <p>You write this:</p>
              <CodeBlock language="kotlin" code={REORDER_CODE} />
              <p>Between your source and the CPU actually storing those values, four separate layers are free to rearrange things:</p>
              <BulletList spacing="relaxed" items={LAYERS} />
              <p>
                Every one of those is allowed, because they preserve the results of a <strong>single-threaded</strong> program (the “as-if-serial” rule).
                Nothing about them preserves what <em>another</em> thread observes. And because the guarantees differ wildly per CPU architecture (x86 is
                strongly ordered, ARM and POWER are weakly ordered), Java can’t just say “whatever the hardware does.” A portable language needs its own rules.
              </p>
              <p>
                Those rules are the <strong>Java Memory Model (JMM)</strong>, rewritten in Java 5 by JSR-133, and its central relation is{" "}
                <strong>happens-before</strong>.
              </p>
              <SubHeading>The example that shows the problem</SubHeading>
              <CodeBlock language="kotlin" code={SB_CODE} />
              <p>
                Intuitively <code>r1 == 0 &amp;&amp; r2 == 0</code> looks impossible: one of the writes must come first. <strong>It’s legal and it happens on
                real hardware.</strong> Each thread’s two statements are independent, so either layer may reorder them, and neither write is required to be
                visible to the other thread. There is no happens-before edge anywhere in this code, so the JMM offers no guarantee at all.
              </p>
              <p>
                In the simulator, the “Two threads, two variables” test lists the three outcomes some interleaving can produce and a fourth that only
                reordering can: the last one is flagged “needs reordering”. Make both fields volatile, or wrap both threads in the same lock, and it disappears.
              </p>
              <Row>
                <Show scenario="store-buffering" variant="plain">
                  Show me: both reads return 0
                </Show>
                <Show scenario="store-buffering" variant="volatile">
                  Show me: with volatile
                </Show>
              </Row>
            </Section>

            <Section id="visibility-ordering" title="Visibility and ordering: two different failures">
              <p>
                These get lumped together as “memory issues”, but they’re distinct, they have different causes, and it’s worth being able to name which one
                you’re looking at.
              </p>
              <SubHeading>Visibility: whether another thread ever sees your write</SubHeading>
              <p>
                A write can be complete and permanent from the writing thread’s point of view while remaining <strong>invisible to every other thread
                indefinitely</strong>. Three independent layers cause it:
              </p>
              <BulletList spacing="relaxed" items={VISIBILITY_CAUSES} />
              <CodeBlock language="kotlin" code={STOP_CODE} />
              <p>
                The critical nuance: the JMM does <strong>not</strong> promise “the write becomes visible eventually.” Without an edge there is no bound at all,
                not one nanosecond, not one hour. Reasoning about a <em>duration</em> here is the mistake; the question is only whether an edge exists.
              </p>
              <Callout tone="side">
                <strong>The cache-coherence trap.</strong> “Modern CPUs have coherent caches, so writes must become visible.” Coherence does guarantee cores
                agree on a single value per cache line eventually, but it says nothing about store buffers, and nothing at all about the compiler keeping your
                field in a register. Hardware coherence does not give you Java-level visibility.
              </Callout>
              <Analogy items={NOTEPAD_ANALOGY} />
              <SubHeading>Ordering: in what sequence another thread sees your writes</SubHeading>
              <p>Even when writes do become visible, the order in which another thread observes them may differ from your program order. Causes:</p>
              <BulletList spacing="relaxed" items={ORDERING_CAUSES} />
              <CodeBlock language="kotlin" code={ORDER_CODE} />
              <p>
                Here <code>Config()</code> is really <em>allocate, run constructor, publish reference</em>, and the publish can be observed before the
                constructor’s writes. That is the ordering failure behind broken double-checked locking: nothing is stale or invisible; the writes simply
                arrive in the wrong order. The simulator’s “Publishing an object” test shows it: a plain field behind a plain reference allows a reader to see
                the reference with the field still 0.
              </p>
              <Row>
                <Show scenario="object" variant="plain">
                  Show me: a half-built object
                </Show>
                <Show scenario="publication" variant="plain">
                  Show me: flag up, data stale
                </Show>
              </Row>
              <Analogy items={LETTER_ANALOGY} />
              <SubHeading>Why they’re usually solved together</SubHeading>
              <DataTable columns={["", "Visibility", "Ordering"]} rows={VISIBILITY_VS_ORDERING} caption="Visibility versus ordering" />
              <p>
                One happens-before edge gives you <strong>both</strong>, which is why the JMM defines one relation instead of two. A <code>volatile</code>{" "}
                write is simultaneously “flush what I wrote” <em>and</em> “don’t move these writes past this point”; acquiring a monitor is both “fetch what the
                last holder published” and “don’t hoist my later reads above this point.” That is also why <code>synchronized</code> is not just mutual
                exclusion: the barrier is half of what you’re buying.
              </p>
              <p>
                <strong>Atomicity is the third, separate problem</strong>, and the one <code>volatile</code> does <em>not</em> solve: <code>count++</code> is
                read-modify-write, so two threads can interleave inside it even with perfect visibility and ordering. That needs a lock or a CAS (see{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java concurrency
                </Link>
                ).
              </p>
            </Section>

            <Section id="happens-before" title="What “happens-before” actually means">
              <Callout emphasis>
                Happens-before is not about time. It is not “A executed earlier than B.”
              </Callout>
              <p>
                <code>A happens-before B</code> means: <strong>if</strong> A and B are ordered by this relation, then (1) everything A wrote to memory is{" "}
                <strong>visible</strong> to B, and (2) B cannot observe an ordering of events that contradicts it. Consequences worth stating explicitly:
              </p>
              <BulletList spacing="relaxed" items={HB_CONSEQUENCES} />
              <SubHeading>Real-life analogy: two offices and a filing cabinet</SubHeading>
              <Analogy items={OFFICE_ANALOGY} />
            </Section>

            <Section id="rules" title="The rules that create an edge">
              <p>
                These are the only ways to get a happens-before relationship. Everything else in <code>java.util.concurrent</code> is built on them. In the
                simulator, the blue arrows between the threads are exactly these: pick “volatile ready” and the flag write points at the flag read; pick{" "}
                “synchronized” and an unlock points at the next lock; pick “Thread start and join” and you see <code>start()</code> and <code>join()</code>.
              </p>
              <DataTable columns={["Rule", "The edge"]} rows={RULES} caption="The rules that create a happens-before edge" />
              <Row>
                <Show scenario="publication" variant="volatile-ready">
                  Show me: a volatile edge
                </Show>
                <Show scenario="publication" variant="synchronized">
                  Show me: a monitor edge
                </Show>
                <Show scenario="start-join" variant="safe">
                  Show me: start and join
                </Show>
                <Show scenario="start-join" variant="no-join">
                  Show me: no join
                </Show>
              </Row>
              <p>
                Plus one special mechanism that isn’t quite an edge: <strong><code>final</code> field semantics.</strong> There’s a “freeze” at the end of the
                constructor. Any thread that receives a reference to a <strong>properly constructed</strong> object is guaranteed to see its{" "}
                <code>final</code> fields fully initialised, with no synchronisation at all. “Properly constructed” means <code>this</code> never escaped the
                constructor: no registering listeners, no starting threads, no assigning to a static field from inside it.
              </p>
              <Row>
                <Show scenario="object" variant="final">
                  Show me: a final field
                </Show>
                <Show scenario="object" variant="escape">
                  Show me: this escapes
                </Show>
              </Row>
              <p>
                Notice the final-field test still reports a data race (there is no edge from the write to the read), yet its outcomes are all ones the
                source order could produce: the freeze is a guarantee that does not need an edge. Let <code>this</code> escape and the reference is shared
                before the freeze, so the stale read comes back.
              </p>
              <SubHeading>Piggybacking: the pattern all of java.util.concurrent uses</SubHeading>
              <p>
                Because the edge publishes <em>everything</em>, you can write plain non-volatile fields and then publish them all with <strong>one</strong>{" "}
                synchronisation action:
              </p>
              <CodeBlock language="kotlin" code={PIGGYBACK_CODE} />
              <p>This is exactly why library calls give you visibility “for free”: each of these carries an edge.</p>
              <BulletList items={LIBRARY_EDGES} />
            </Section>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TearingSim />
            </StickySim>
          </div>
          <div className="space-y-14 lg:order-1">
            <Section id="promise" title="The promise: data-race-free ⟹ sequentially consistent">
              <p>Two terms that get used interchangeably and shouldn’t be:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    A <strong>race condition</strong> is a <em>correctness</em> bug: the result depends on timing (for example check-then-act).
                  </>,
                  <>
                    A <strong>data race</strong> is a <em>formal</em> condition: two threads access the same non-<code>volatile</code> field, at least one
                    writes, and there is no happens-before edge between them.
                  </>,
                ]}
              />
              <p>
                The JMM’s central guarantee: <strong>if your program has no data races, it behaves as if it were sequentially consistent</strong>, as if all
                actions from all threads happened in one simple global order, each seeing the latest value. All the reordering weirdness above becomes
                unobservable. You can check it in the simulator: every variant it labels race-free has no “needs reordering” outcome.
              </p>
              <p>
                If you <em>do</em> have a data race, you get no bounds at all. Not “you might read a stale value”: the code is simply outside the spec, and the
                JIT is entitled to do things like hoist your field read out of the loop entirely:
              </p>
              <CodeBlock language="kotlin" code={HOIST_CODE} />
              <p>
                That is not a theoretical concern. It is the classic “my thread won’t stop” bug, and it reproduces reliably in C2-compiled code.
              </p>
              <p>
                Two things the JMM still guarantees even for racy code: no <strong>out-of-thin-air</strong> values (you read some value that was actually
                written, not a random one), and no <strong>word tearing</strong> for fields, with one explicit exception: non-<code>volatile</code>{" "}
                <code>long</code> and <code>double</code> reads and writes may be split into two 32-bit halves, so a racy 64-bit read can see one half of each
                of two different writes. Declaring them <code>volatile</code> makes them atomic.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="safe-publication" title="Safe publication: the four correct idioms">
            <p>“Publication” means making a newly built object visible to other threads. There are four core safe ways (plus the library handoffs above, such as <code>BlockingQueue.put</code> → <code>take</code> or <code>submit</code>, which are built from these):</p>
            <CodeBlock language="kotlin" code={PUBLISH_CODE} />
            <p>And the classic broken version, plus why:</p>
            <CodeBlock language="kotlin" code={BROKEN_DCL_CODE} />
            <p>
              The <code>synchronized</code> block is not enough because the <em>reader</em> on the fast path never acquires the monitor, so there’s no edge.
              Marking <code>config</code> <code>volatile</code> supplies one.
            </p>
            <Row>
              <Show scenario="object" variant="plain">
                Show me: the broken version
              </Show>
              <Show scenario="object" variant="volatile-ref">
                Show me: volatile reference
              </Show>
              <Show scenario="object" variant="synchronized">
                Show me: a lock on both sides
              </Show>
            </Row>
          </Section>

          <Section id="misconceptions" title="Common misconceptions">
            <DataTable columns={["Belief", "Reality"]} rows={MISCONCEPTIONS} caption="Common misconceptions about the Java Memory Model" />
          </Section>
        </div>

        <Section id="how-to-decide" title="How do I get the edge I need?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Pick the cheapest tool that creates an edge from the writer to the reader: <code>final</code> for things that never change, <code>volatile</code>{" "}
              for one published value, a lock when several fields move together.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="verifying" title="Verifying, since testing barely helps">
            <BulletList spacing="relaxed" items={VERIFYING} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/java-concurrency/" className={link}>
                    Java concurrency
                  </Link>
                  : the practical toolbox built on these rules: <code>synchronized</code>, <code>volatile</code>, atomics, locks, concurrent collections,
                  executors, virtual threads.
                </>,
                <>
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    Why Redis is single-threaded
                  </Link>
                  : sidestepping all of it by having exactly one thread.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </JmmProvider>
    </ConceptPage>
  );
}
