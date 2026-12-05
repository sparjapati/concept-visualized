import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CollectorSim } from "@/components/sims/garbage-collection/collector-sim";
import { GenerationalSim } from "@/components/sims/garbage-collection/generational-sim";
import { ReclaimSim } from "@/components/sims/garbage-collection/reclaim-sim";
import { ReclaimProvider, ShowMeReclaim } from "@/components/sims/garbage-collection/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  BUILDING_ANALOGY,
  CACHE_CODE,
  CLOSE_CODE,
  COLLECTOR_DECISION,
  COLLECTOR_OPTIONS,
  COLLECTOR_ROWS,
  CPP_CODE,
  GC_OPTIONS,
  GC_ROWS,
  HOTEL_ANALOGY,
  INNER_CODE,
  KOTLIN_CODE,
  LEAKS,
  LIBRARY_ANALOGY,
  MOVE_ROWS,
  TAKEAWAYS,
  THREADLOCAL_CODE,
  TLAB_NOTE,
} from "./content";

const SLUG = "garbage-collection";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function GarbageCollectionPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ReclaimProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “C makes it easy to shoot yourself in the foot; C++ makes it harder, but when you do, it blows your whole leg off.”
          </p>
          <p className="mt-1 text-sm">Bjarne Stroustrup</p>
          <p className="mt-2 text-sm italic text-pretty">Manual memory management is the loaded end of that gun, and the reason Java chose a collector instead.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ReclaimSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Who frees it, and when?">
              <p>
                Every running program must give memory back once it no longer needs it, or it eventually exhausts RAM. The languages differ
                in <strong>who</strong> does it and <strong>when</strong>: C++ ties reclamation to a <strong>scope ending</strong>, decided at
                compile time; Java ties it to <strong>reachability</strong>, decided at runtime by a background collector. C++{" "}
                <em>could</em> have a tracing collector (nothing in the language forbids one, and libraries like the Boehm GC exist). It is a
                deliberate design choice either way, not a technical impossibility.
              </p>
              <p>
                The sim holds the same small object graph and lets you reclaim it three ways. Drop a pointer with its ×, and see what each
                approach does about the objects left behind.
              </p>
              <Row>
                <ShowMeReclaim action={{ type: "scenario", mode: "manual", steps: [{ type: "free", object: "order" }] }}>
                  Show me: free an object that is still referenced
                </ShowMeReclaim>
                <ShowMeReclaim action={{ type: "scenario", mode: "manual", steps: [{ type: "cut", pointer: "root:cache" }] }}>
                  Show me: drop the last pointer without freeing
                </ShowMeReclaim>
              </Row>
            </Section>

            <Section id="cpp" title="How C++ manages memory">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Stack allocation, automatic destruction.</strong> A local variable’s destructor runs the instant it leaves
                    scope: deterministic, inserted by the compiler, with no runtime bookkeeping.
                  </>,
                  <>
                    <strong>Raw new / delete is fully manual.</strong> Forget the <code>delete</code> and the memory leaks forever;{" "}
                    <code>delete</code> it twice, or use it after deleting, and behaviour is undefined (a classic source of crashes and
                    security vulnerabilities).
                  </>,
                  <>
                    <strong>Smart pointers</strong> (<code>unique_ptr</code>, <code>shared_ptr</code>, <code>weak_ptr</code>, standard since
                    C++11) apply RAII (Resource Acquisition Is Initialization) to heap memory: the smart pointer’s own destructor calls{" "}
                    <code>delete</code> when it leaves scope (<code>unique_ptr</code>) or when the last owner disappears (
                    <code>shared_ptr</code>’s reference count reaches zero). That is automatic and deterministic, but still not a garbage
                    collector: it follows scope and ownership, not reachability.
                  </>,
                ]}
              />
              <CodeBlock language="cpp" code={CPP_CODE} />
              <Analogy items={HOTEL_ANALOGY} />
              <p>
                In the sim, <strong>By hand</strong> is the raw <code>delete</code> world: free an object while a pointer still names it and
                you have a use-after-free; drop the last pointer without freeing it and the memory is leaked; free it twice and it is
                undefined behaviour.
              </p>
              <Row>
                <ShowMeReclaim action={{ type: "scenario", mode: "refcount", steps: [{ type: "cut", pointer: "root:order" }] }}>
                  Show me: reference counting frees a chain
                </ShowMeReclaim>
                <ShowMeReclaim action={{ type: "scenario", mode: "refcount", steps: [{ type: "cut", pointer: "root:view" }] }}>
                  Show me: a shared_ptr cycle leaks
                </ShowMeReclaim>
              </Row>
              <p>
                A <code>shared_ptr</code> cycle (the parent and child views point at each other) keeps both counts above zero forever,
                because counting has no way to notice that this cluster is reachable only from itself. Breaking it is the programmer’s job,
                with a <code>weak_ptr</code> for the back-reference: drop <code>child.parent</code> first in the sim, then the root, and both
                are freed.
              </p>
            </Section>

            <Section id="java" title="How Java manages memory: reachability">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Every non-primitive value is conceptually heap-allocated. (The JIT’s escape analysis can sometimes prove an object never
                    escapes a method and eliminate the allocation by scalar replacement, keeping its fields in registers or on the stack, but
                    that is an optimisation the language doesn’t expose.)
                  </>,
                  <>
                    There is <strong>no <code>delete</code></strong>: the language gives you no way to free an object manually.
                  </>,
                  <>
                    Instead the collector starts from the <strong>GC roots</strong> (local variables on every thread’s stack, static fields,
                    JNI references), <strong>marks</strong> every object reachable from them, and treats the unmarked rest as garbage: nothing
                    in the program can reach it any more. It is then <strong>swept</strong> (or the survivors are copied away and the region
                    reused).
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={KOTLIN_CODE} />
              <Analogy items={BUILDING_ANALOGY} />
              <Row>
                <ShowMeReclaim action={{ type: "scenario", mode: "tracing", steps: [{ type: "cut", pointer: "root:view" }] }}>
                  Show me: an unreachable cycle, before the GC runs
                </ShowMeReclaim>
                <ShowMeReclaim action={{ type: "scenario", mode: "tracing", steps: [{ type: "cut", pointer: "root:order" }] }}>
                  Show me: a shared object survives
                </ShowMeReclaim>
              </Row>
              <p>
                Press <strong>Run the garbage collector</strong> to see it mark and sweep. The two views were collected even though each
                still pointed at the other, because reachability, not a reference count, decides. Item 2 survives the loss of the order, since{" "}
                <code>report.lastItem</code> still reaches it. Notice also that the garbage sat there until the collector ran: reclamation is{" "}
                <em>eventual</em>, so non-memory resources (files, sockets, locks) still need explicit cleanup.
              </p>
              <CodeBlock language="kotlin" caption="Scope-based cleanup for non-memory resources" code={CLOSE_CODE} />
              <p>
                Java’s GC timing is deliberately unreliable for such resources (finalizers are deprecated for removal since Java 18, with{" "}
                <code>Cleaner</code> as the last-resort safety net), so Java bolts on <code>try-with-resources</code> /{" "}
                <code>AutoCloseable</code> (Kotlin: <code>use {"{ }"}</code>) as an opt-in, scope-based mechanism: effectively borrowing
                C++’s RAII for the one category of resource where “eventually, whenever” isn’t good enough.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="generations" title="The generational heap">
            <p>
              Most objects die young (the <strong>weak generational hypothesis</strong>): a request’s temporary strings and DTOs are garbage
              within milliseconds, while a cache or connection pool lives for hours. So HotSpot splits the heap by age and collects the young
              part far more often.
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Eden</strong> is where <code>new</code> allocates. {TLAB_NOTE} When Eden fills, a <strong>minor GC</strong> runs.
                </>,
                <>
                  <strong>Survivor spaces</strong> (S0 and S1): a minor GC copies the live objects out of Eden and the <em>from</em>{" "}
                  survivor into the empty <em>to</em> survivor, adding one to each object’s <strong>age</strong>. The two swap roles every
                  time. (G1 uses survivor <em>regions</em> instead of two fixed spaces, with the same age-based idea.)
                </>,
                <>
                  <strong>Old generation</strong>: an object whose age reaches the <strong>tenuring threshold</strong> (at most 15, adapted at
                  runtime by default) is <strong>promoted</strong> here. It is also promoted early if the survivor space overflows
                  (<strong>premature promotion</strong>), which pushes medium-lived objects into old space where they die late.
                </>,
                <>
                  A <strong>full GC</strong> (or a G1 mixed or concurrent cycle) collects the old generation. Dead old objects, including
                  ones that still reference young objects, are <strong>floating garbage</strong> until then; HotSpot tracks old-to-young
                  references with a card table so a minor GC need not scan the whole old generation.
                </>,
              ]}
            />
            <GenerationalSim />
            <p>
              A minor GC copies only the survivors, so its cost tracks the <strong>live young objects</strong>, not the garbage. Try{" "}
              <em>Small young gen</em> with a high promotion age, then <em>Allocate 500</em> a few times: medium-lived objects get promoted
              early, old space fills with objects that are already dead, and the full GCs (the expensive ones) pile up. That is the classic
              tuning trap: a young generation so small that medium-lived objects reach old space.
            </p>
          </Section>

          <Section id="collectors" title="Choosing a collector">
            <p>
              Modern collectors do much of their work concurrently with the application. <strong>G1</strong> (the default since Java 9)
              aims for a configurable pause goal, 200 ms by default, and typically lands in the tens of milliseconds. <strong>ZGC</strong>{" "}
              (generational mode production-ready since Java 21 and the only mode since Java 24) and <strong>Shenandoah</strong> (in OpenJDK
              builds, not Oracle’s) keep pauses around a millisecond or less regardless of heap size. The old “GC means unpredictable
              multi-second freezes” reputation is largely outdated, though a badly sized heap or the wrong collector can bring it back.
            </p>
            <p>
              The sim below is an order-of-magnitude model, not a benchmark. Raise the live data and watch Serial’s pause grow with it,
              Parallel shrink it with cores, G1 stop at its goal, and ZGC stay put, at the price of some throughput.
            </p>
            <div className="max-w-xl">
              <CollectorSim />
            </div>
          </Section>
        </div>

        <div className="space-y-3">
          <DataTable
            caption="The collectors compared"
            columns={["Collector", "Idea", "Pauses", "Throughput", "Default / availability"]}
            rows={COLLECTOR_ROWS}
          />
        </div>

        <Section id="how-to-decide-collector" title="How to decide which collector">
          <DecisionTable options={COLLECTOR_OPTIONS} rows={COLLECTOR_DECISION} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Keep G1 until measurement shows pause time or throughput is the problem, then change one collector flag at a time.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="objects-move" title="Objects move: why an address is never stable in Java">
            <p>
              A consequence of tracing GC that is easy to miss: <strong>the JVM relocates live objects, so an object’s address changes during
              its lifetime, even while your program runs.</strong> In C++ an object stays exactly where <code>new</code> put it until you{" "}
              <code>delete</code> it, which is why raw pointers, references and iterators into it stay valid. In Java there is no such
              guarantee, and that explains several otherwise-odd properties of the language.
            </p>
            <SubHeading>Why a collector moves objects at all</SubHeading>
            <p>
              Reclaiming memory in place (<strong>mark-sweep</strong>) leaves the heap full of holes: total free space may be large while no
              single hole fits a new array, so you get an <code>OutOfMemoryError</code> with plenty of “free” memory. Moving objects fixes
              that and buys four more things:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Compaction:</strong> survivors are packed together, eliminating fragmentation.
                </>,
                <>
                  <strong>Bump-pointer allocation:</strong> with one contiguous free region, allocating is “advance a pointer” (a few
                  instructions in a thread-local TLAB) instead of searching a free list the way <code>malloc</code> must.
                </>,
                <>
                  <strong>Generational copying:</strong> young-gen collection <em>evacuates</em> the few survivors (Eden to Survivor to Old)
                  and declares the whole region free. Cost scales with what <strong>survives</strong>, not with what was allocated.
                </>,
                <>
                  <strong>Locality:</strong> objects allocated together and surviving together end up adjacent, which is friendlier to CPU
                  caches.
                </>,
              ]}
            />
            <SubHeading>Which collectors move things</SubHeading>
            <DataTable caption="How each collector moves objects" columns={["Collector", "Movement"]} rows={MOVE_ROWS} />
            <SubHeading>How references survive the move</SubHeading>
            <p>
              For a <strong>stop-the-world</strong> copy the JVM copies the object, leaves a <strong>forwarding pointer</strong> at the old
              location, and fixes up every reference to it, using remembered sets and card tables to find references from regions it didn’t
              collect. When the pause ends, no reference to the old address remains.
            </p>
            <p>
              <strong>Concurrent</strong> relocation is harder, because your threads may dereference an object while it is being moved, so
              both designs add a <strong>read barrier</strong> on reference loads:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>ZGC</strong> uses <strong>coloured pointers</strong>: metadata bits inside the reference itself. Loading a
                  reference whose colour is stale triggers the barrier, which relocates or remaps it and then <strong>self-heals</strong>{" "}
                  the field so later loads are free.
                </>,
                <>
                  <strong>Shenandoah</strong> uses a <strong>load-reference barrier</strong> (since Java 13; earlier versions used a Brooks
                  forwarding word, an extra header word per object): when a loaded reference points at an evacuated object, the barrier
                  follows the forwarding pointer to the current copy.
                </>,
              ]}
            />
            <p>Those barriers are the runtime cost you pay for pauses that don’t grow with heap size.</p>
            <Analogy items={LIBRARY_ANALOGY} />
            <SubHeading>What this means for you</SubHeading>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>You cannot store or persist a reference.</strong> This is the deep reason serialization exists at all: an address is
                  meaningless in another process <em>and</em> potentially stale in this one.
                </>,
                <>
                  <strong>Java has no pointer arithmetic and no <code>&amp;</code> operator.</strong> It isn’t a syntax choice; a moving
                  collector makes raw addresses unusable as a programming concept.
                </>,
                <>
                  <strong><code>System.identityHashCode()</code> is not an address.</strong> HotSpot computes it once and caches it in the
                  object’s mark word, precisely so it stays stable when the object moves.
                </>,
                <>
                  <strong>Compressed oops</strong> make “address” even more of an abstraction: on heaps under about 32 GB a reference is a
                  32-bit offset from the heap base, not a machine address.
                </>,
                <>
                  <strong>Native code must pin or copy.</strong> JNI hands out opaque <em>handles</em>, not raw pointers, and{" "}
                  <code>GetPrimitiveArrayCritical</code> exists to pin an array (blocking GC) for a short window. Off-heap memory (
                  <code>ByteBuffer.allocateDirect</code>, <code>Unsafe.allocateMemory</code>, the Foreign Function &amp; Memory API, final in
                  Java 22) is never moved, which is part of why it is used for interop and for large caches.
                </>,
                <>
                  <strong>Pause time tracks the live set.</strong> Copying cost is proportional to how much <em>survives</em>, so a huge heap of
                  short-lived garbage can collect faster than a small heap of long-lived objects.
                </>,
              ]}
            />
            <Callout tone="side">
              <strong>The C++ contrast is the whole trade-off.</strong> C++ objects don’t move, so pointers stay valid, interop is trivial and
              there are no read barriers, but nothing compacts the heap, so long-running processes fight fragmentation and custom allocators
              or arena patterns exist largely to manage it. Java accepts relocation (and barrier overhead, and opaque references) and gets
              nearly free allocation, no fragmentation and no dangling pointers in return. Address stability and automatic compaction are
              mutually exclusive.
            </Callout>
          </Section>

          <Section id="philosophy" title="Why the difference: design philosophy, not capability">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Zero-overhead principle.</strong> C++’s rule is “don’t pay for what you don’t use.” A tracing GC needs runtime
                  bookkeeping on every object (metadata, write barriers to track reference changes) even for programs that never need it,
                  unacceptable in OS kernels, embedded firmware, game engines and real-time audio, where that overhead and pause
                  unpredictability are the problem being avoided.
                </>,
                <>
                  <strong>Safety and simplicity over control.</strong> Java’s designers accepted a managed runtime’s overhead to eliminate
                  dangling pointers, use-after-free and double-free, in exchange for giving up control over <em>when</em> memory is freed.
                </>,
                <>
                  <strong>Reference cycles.</strong> A tracing GC handles them for free: if A references B and B references A but nothing
                  external reaches either, both are collected, because reachability matters, not a count. C++’s <code>shared_ptr</code>{" "}
                  counts references, which does <strong>not</strong> handle cycles unless one side uses <code>weak_ptr</code>.
                </>,
                <>
                  <strong>Non-memory resources.</strong> Neither approach lets a language ignore file handles, sockets or locks, which is why
                  Java added try-with-resources.
                </>,
              ]}
            />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: GC or manual / RAII">
          <DecisionTable options={GC_OPTIONS} rows={GC_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="leaks" title="Common memory leak patterns in Java">
            <p>
              A tracing GC only reclaims what is <em>unreachable</em>. Every one of these “leaks” has the same root cause: something still
              holds a reference to an object long after the program is logically done with it. The GC is doing its job; the bug is in what
              the program kept referencing. Java’s equivalent of a leak is not forgetting to free, but forgetting to stop referencing.
            </p>
            <PitfallList items={LEAKS} />
            <CodeBlock language="kotlin" caption="Pitfall 1: a static cache with no eviction" code={CACHE_CODE} />
            <CodeBlock language="kotlin" caption="Pitfall 3: always remove a ThreadLocal in a finally" code={THREADLOCAL_CODE} />
            <CodeBlock language="java" caption="Pitfall 4: an implicit outer reference" code={INNER_CODE} />
          </Section>

          <Section id="gotchas" title="Common gotchas">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>“No delete” doesn’t mean Java can’t leak memory.</strong> See the patterns above.
                </>,
                <>
                  <strong>Modern C++ rarely uses raw new / delete</strong> directly: idiomatic C++11+ code reaches for smart pointers almost
                  everywhere, so manual memory bugs are rarer in practice than the language’s reputation suggests.
                </>,
                <>
                  <strong><code>shared_ptr</code> cycles leak silently.</strong> Reference counting can’t notice that a cluster of objects is
                  only reachable from itself; breaking cycles with <code>weak_ptr</code> is the programmer’s responsibility.
                </>,
                <>
                  <strong>GC pauses are not what they used to be.</strong> ZGC and Shenandoah keep pauses around a millisecond or less even on
                  multi-gigabyte heaps, and G1 targets a bounded pause goal (200 ms by default, usually far less).
                </>,
              ]}
            />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching fundamentals
                  </Link>
                  : an unbounded in-process cache is the first leak pattern above, and eviction is what prevents it.
                </>,
                <>
                  <Link href="/concepts/latency-percentiles/" className={link}>
                    Latency percentiles
                  </Link>
                  : a GC pause shows up in the tail (p99, p99.9), not in the average.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ReclaimProvider>
    </ConceptPage>
  );
}
