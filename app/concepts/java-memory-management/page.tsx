import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { MemorySim } from "@/components/sims/java-memory/memory-sim";
import { OopsSim } from "@/components/sims/java-memory/oops-sim";
import { MemoryProvider, OopsProvider, ShowMeMemory, ShowMeOops } from "@/components/sims/java-memory/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Scenario } from "@/lib/sim/java-memory";
import { ANALOGY, COOPS_CHECK, HEADER_TABLE, LOCALS_CODE, OOPS_CODE, PER_THREAD, PITFALLS, SHARED, STRING_CODE, TAKEAWAYS } from "./content";

const SLUG = "java-memory-management";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Run({ scenario, children }: { scenario: Scenario; children: React.ReactNode }) {
  return <ShowMeMemory action={{ type: "setVariant", variant: scenario, play: true }}>{children}</ShowMeMemory>;
}

export default function JavaMemoryManagementPage() {
  return (
    <ConceptPage slug={SLUG}>
      <MemoryProvider>
        <OopsProvider>
          <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
            <p className="text-pretty">“Premature optimization is the root of all evil.”</p>
            <p className="mt-1 text-sm">Donald Knuth</p>
            <p className="mt-2 text-sm italic text-pretty">Worth remembering before tuning any of the regions below, but you can’t tune what you can’t name.</p>
          </blockquote>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
            <div className="lg:order-2">
              <StickySim>
                <MemorySim />
              </StickySim>
            </div>

            <div className="space-y-14 lg:order-1">
              <Section id="short-answer" title="More than “stack versus heap”">
                <p>
                  Java memory isn’t just a stack and a heap. The JVM spec defines several distinct runtime data areas, and knowing what lives
                  in each explains a lot of confusing behaviour: why passing an object only ever copies a reference, why unbounded recursion
                  and a huge object graph fail with two <em>different</em> errors, and why <code>==</code> on strings sometimes “just works”
                  and sometimes doesn’t. This page is about where things <em>physically live</em>; how they get reclaimed is the garbage
                  collector’s job. Step the program in the sim beside the text to watch it happen.
                </p>
                <Analogy items={ANALOGY} intro="Think of a large corporate office building:" />
              </Section>

              <Section id="areas" title="The JVM’s runtime data areas">
                <SubHeading>Per thread: every thread gets its own private copy</SubHeading>
                <DataTable columns={["Area", "Holds"]} rows={PER_THREAD} caption="Per-thread runtime data areas" />
                <SubHeading>Shared across the whole JVM process</SubHeading>
                <DataTable columns={["Area", "Holds"]} rows={SHARED} caption="Shared runtime data areas" />
                <p>
                  The per-thread stacks versus the shared heap are also why visibility between threads is a problem; that’s the territory
                  of Java concurrency and the memory model.
                </p>
              </Section>

              <Section id="locals" title="Where do local variables actually live?">
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Local primitives</strong> (<code>int</code>, <code>boolean</code>, <code>double</code>, …) are stored directly,
                      by value, in the current frame’s local-variable array. When the method returns, the frame and the value go with it. No
                      GC is involved, ever.
                    </>,
                    <>
                      <strong>Local references</strong> (<code>String s</code>, <code>Order o</code>, any object type): the{" "}
                      <em>reference itself</em> lives in the frame, like a primitive. The object it points to is allocated on the heap.{" "}
                      <code>Order o = Order()</code> puts a small reference on the stack and the real <code>Order</code> and its fields on
                      the heap.
                    </>,
                    <>
                      <strong>When the method returns,</strong> the frame and its reference disappear immediately, but the heap object is
                      untouched. It lives until the GC determines nothing reachable points to it: the very next collection, or much later.
                    </>,
                    <>
                      <strong>Instance fields</strong> always live on the heap as part of their object, primitive or reference: an{" "}
                      <code>int</code> field inside an <code>Order</code> lives inside that <code>Order</code>’s heap block.
                    </>,
                    <>
                      <strong>Static fields</strong> belong to the <em>class</em>, not any instance, and live as long as the class stays
                      loaded. The spec files them under the method area, but in HotSpot the static values are stored in the heap, inside the{" "}
                      <code>java.lang.Class</code> object (the class’s “mirror”); metaspace holds only the metadata describing them. Either
                      way they are never on a stack, and a static reference is a GC root, which is why a <code>static</code> collection is the
                      classic memory leak.
                    </>,
                    <>
                      <strong>Virtual threads</strong> (Java 21+) bend the “stack is a fixed native region” picture: a parked virtual
                      thread’s frames are copied into the heap as a growable <em>stack chunk</em> object, which is why you can have millions of
                      them.
                    </>,
                  ]}
                />
                <CodeBlock language="kotlin" code={LOCALS_CODE} />
                <Row>
                  <Run scenario="call-return">Show me: build() returns its Order, discard() doesn’t</Run>
                </Row>
                <Callout tone="side">
                  <strong>Escape analysis</strong> (a JIT optimisation, not a language guarantee): if C2 can prove an object never “escapes” a
                  method (never returned, stored in a field or passed elsewhere), it can eliminate the allocation by{" "}
                  <strong>scalar replacement</strong>: the object’s fields become plain locals and no object is ever created, skipping the heap
                  and GC. HotSpot does this rather than allocating a whole object on the stack. It’s invisible and non-guaranteed; you can’t
                  force or rely on it. See how the compiler decides in{" "}
                  <Link href="/concepts/java-program-execution/" className={link}>
                    How a Java program runs
                  </Link>
                  .
                </Callout>

                <SubHeading>Two different ways to run out</SubHeading>
                <p>
                  The stack and the heap are limited separately, so they fail separately. Unbounded or too-deep recursion exhausts a thread’s
                  stack and throws <code>StackOverflowError</code>; too many reachable objects exhaust the heap and throw{" "}
                  <code>OutOfMemoryError: Java heap space</code>. Generating huge numbers of classes at run time exhausts metaspace.
                </p>
                <Row>
                  <Run scenario="stack-overflow">Show me: recursion with no end</Run>
                  <Run scenario="heap-oom">Show me: a static list that keeps everything alive</Run>
                </Row>
              </Section>

              <Section id="heap" title="The heap in detail: generations">
                <p>
                  Most collectors split the heap using the “weak generational hypothesis”: most objects die young, so that region is worth
                  collecting far more often and more cheaply than the whole heap.
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Young generation:</strong> <code>Eden</code> (where new objects are first allocated) plus two{" "}
                      <code>Survivor</code> spaces (<code>S0</code>/<code>S1</code>). A <strong>minor GC</strong> collects Eden; what’s still
                      reachable is copied into a survivor space, and after surviving enough minor GCs (the tenuring threshold) is promoted to
                      the old generation.
                    </>,
                    <>
                      <strong>Old generation (tenured):</strong> long-lived objects, collected less often by a major or full GC, typically
                      more expensive because the region is larger.
                    </>,
                  ]}
                />
                <p>
                  G1, the default collector since Java 9, doesn’t carve the heap into three contiguous blocks: it splits it into equal-sized{" "}
                  <strong>regions</strong> and labels each Eden, Survivor or Old, so “young” and “old” are <em>sets of regions</em> that change
                  size as it tunes itself. ZGC (generational since Java 21, and the only mode from Java 24) and Shenandoah (non-generational by
                  default; its generational mode is experimental) differ again.
                </p>
                <Callout tone="side">
                  <strong>PermGen (historical).</strong> Before Java 8, class metadata and the string pool lived in a fixed-size area inside
                  the heap, a frequent source of <code>OutOfMemoryError: PermGen space</code>. Java 8 removed it in favour of metaspace, which
                  lives in native (off-heap) memory and grows automatically.
                </Callout>
              </Section>

              <Section id="compressed-oops" title="Compressed oops: why a 64-bit JVM stores 32-bit references">
                <p>
                  An <strong>oop</strong> is HotSpot’s name for an <em>ordinary object pointer</em>: a reference to a heap object. Every
                  reference field, every element of a reference array and the class pointer in each object header is one. On a 64-bit JVM a
                  native oop is <strong>8 bytes</strong>, which when the industry left 32-bit meant pointer-heavy structures needing around 1.5×
                  the heap, and cache lines holding half as many references: the “64-bit tax”.
                </p>
                <p>
                  <strong>Compressed oops</strong> (<code>-XX:+UseCompressedOops</code>) store references as <strong>32-bit scaled offsets
                  from a heap base</strong> instead. It works because objects are 8-byte aligned, so the low 3 bits of every object address
                  are always zero and carry no information. Drop them:
                </p>
                <CodeBlock language="text" code={OOPS_CODE} />
                <p>
                  HotSpot picks the cheapest of three modes: <strong>unscaled</strong> (heap in the low 4 GB, the narrow value <em>is</em> the
                  address), <strong>zero-based</strong> (heap low enough that the base is 0, so decoding is one shift) or{" "}
                  <strong>base + shift</strong> for anything higher. The shift usually folds into the CPU’s addressing mode, so the runtime
                  cost is close to nothing, and the smaller footprint often makes programs <em>faster</em> through better cache use.
                </p>

                <SubHeading>The 32 GB cliff</SubHeading>
                <p>
                  Compressed oops are <strong>on by default whenever the maximum heap fits under ~32 GB</strong>, and silently{" "}
                  <strong>off</strong> above it. That produces the most counter-intuitive tuning result in the JVM: a 33 GB heap can hold{" "}
                  <strong>less live data</strong> than a 31 GB one, because every reference in the whole heap doubled. Stay under ~32 GB, or go
                  far enough above (roughly 48 GB+) that the extra capacity outweighs the loss. <code>-XX:ObjectAlignmentInBytes=16</code>{" "}
                  raises the ceiling to 64 GB by shifting 4 bits instead of 3, at the cost of more per-object padding.
                </p>
                <Row>
                  <ShowMeOops action={{ type: "set", heapGb: 31, alignment: 8 }}>Show me: 31 GB</ShowMeOops>
                  <ShowMeOops action={{ type: "set", heapGb: 33, alignment: 8 }}>Show me: 33 GB, fewer objects</ShowMeOops>
                  <ShowMeOops action={{ type: "set", heapGb: 48, alignment: 8 }}>Show me: 48 GB, past break-even</ShowMeOops>
                </Row>
                <OopsSim />

                <SubHeading>What it changes about object size</SubHeading>
                <DataTable columns={["", "Compressed oops on", "Off"]} rows={HEADER_TABLE} caption="Object header and reference sizes" />
                <p>
                  Compressed <strong>class</strong> pointers are a separate but related switch (<code>-XX:+UseCompressedClassPointers</code>),
                  which is why metaspace has a dedicated <em>compressed class space</em> (1 GB by default,{" "}
                  <code>-XX:CompressedClassSpaceSize</code>).
                </p>
                <SubHeading>Two nuances</SubHeading>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>ZGC doesn’t use compressed oops at all:</strong> its coloured pointers need the full 64 bits, so choosing ZGC
                      means 8-byte references whatever the heap size.
                    </>,
                    <>
                      <strong>“The address” of a Java object is an abstraction anyway.</strong> With compressed oops a reference is an encoded
                      offset, not a machine address, which is one more reason references can’t be persisted or handed to native code (the
                      collector can also relocate objects, and serialization exists for this reason).
                    </>,
                  ]}
                />
                <CodeBlock language="bash" code={COOPS_CHECK} />
              </Section>

              <Section id="string-pool" title="The string pool">
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      A string <strong>literal</strong> in source (<code>&quot;hello&quot;</code>) is interned automatically: placed in the
                      pool if not already there, and every occurrence anywhere in the program reuses the <em>same</em> <code>String</code>.
                    </>,
                    <>
                      <code>new String(&quot;hello&quot;)</code> bypasses the pool: it allocates a brand-new object on the regular heap even
                      though <code>&quot;hello&quot;</code> is already pooled.
                    </>,
                    <>
                      <code>.intern()</code> adds a heap-created string’s content to the pool, or returns the existing pooled instance. Useful
                      for deduplicating many separately created but equal strings.
                    </>,
                    <>
                      Since Java 7 the pool lives in the regular heap rather than PermGen, so pooled strings are properly garbage-collectible
                      instead of only clearing on a full PermGen GC.
                    </>,
                    <>
                      Sharing is safe <em>because</em> <code>String</code> is immutable: many references can use one pooled object with no risk
                      that mutating it through one corrupts it for every other holder.
                    </>,
                  ]}
                />
                <CodeBlock language="kotlin" code={STRING_CODE} />
                <p>
                  In Java the same checks are <code>a == b</code>, <code>a == c</code> and <code>a.equals(c)</code>: Java’s <code>==</code> is
                  Kotlin’s <code>===</code>.
                </p>
                <Row>
                  <Run scenario="strings">Show me: literals, new String and the pool</Run>
                </Row>
              </Section>
            </div>
          </div>

          <div className="max-w-3xl space-y-14">
            <Section id="gotchas" title="Common gotchas">
              <PitfallList items={PITFALLS} />
            </Section>

            <Section id="connections" title="Where this connects">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <Link href="/concepts/java-program-execution/" className={link}>
                      How a Java program runs
                    </Link>
                    : how the classes that fill metaspace get loaded, and how escape analysis and the JIT decide what really gets allocated.
                  </>,
                ]}
              />
            </Section>

            <Section id="key-takeaways" title="Key takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </OopsProvider>
      </MemoryProvider>
    </ConceptPage>
  );
}
