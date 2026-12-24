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
import { ChmBinSteps } from "@/components/sims/java-concurrent-collections/chm-bin-steps";
import { CowSteps } from "@/components/sims/java-concurrent-collections/cow-steps";
import { MapSim } from "@/components/sims/java-concurrent-collections/map-sim";
import { SharedMapProvider, ShowMeMap } from "@/components/sims/java-concurrent-collections/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { CountKind, IterKind } from "@/lib/sim/java-concurrent-collections";
import {
  ADDER_CODE,
  ANALOGY,
  BULK_CODE,
  CHAIN,
  COMPOUND_OPS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  HASHMAP_RACE_CODE,
  LISTENER_CODE,
  MERGE_CODE,
  PITFALLS,
  QUEUE_CODE,
  QUEUE_FAMILY,
  SKIPLIST_CODE,
  SNAPSHOT_CODE,
  SYNC_ITERATE_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "java-concurrent-collections";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const API = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base";
const SRC = "https://github.com/openjdk/jdk/blob/jdk-25-ga/src/java.base/share/classes/java/util/concurrent";

function Count({ kind, children }: { kind: CountKind; children: React.ReactNode }) {
  return <ShowMeMap action={{ type: "demo", scenario: "count", kind }}>{children}</ShowMeMap>;
}
function Iterate({ kind, children }: { kind: IterKind; children: React.ReactNode }) {
  return <ShowMeMap action={{ type: "demo", scenario: "iterate", kind }}>{children}</ShowMeMap>;
}
function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaConcurrentCollectionsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <SharedMapProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <MapSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: one map, many threads">
              <p>
                Locks and atomics protect a field or a block of code. The moment the shared state is a <em>collection</em>, a cache,
                a registry, a counter per key, the question becomes which collection is safe to share and what “safe” covers. The
                classic test is counting words from several threads into one map:
              </p>
              <CodeBlock language="kotlin" caption="Word counting into a plain HashMap" code={HASHMAP_RACE_CODE} />
              <p>
                <code>HashMap</code>’s javadoc is blunt: “this implementation is not synchronized”, and if several threads use it
                and at least one changes its structure, it “must be synchronized externally”. Without that, three things go wrong:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Lost updates.</strong> Two threads read <code>cat = 4</code>, both write 5: one increment vanishes. That’s
                    a read-modify-write race, the same one the{" "}
                    <Link href="/concepts/java-concurrency/" className={link}>
                      concurrency hub
                    </Link>{" "}
                    shows for a plain counter.
                  </>,
                  <>
                    <strong>Lost keys.</strong> Inside <code>put</code>, an empty bucket is filled with{" "}
                    <code>tab[i] = newNode(…)</code>. Two threads that both saw the bucket empty each write their own node, and the
                    second wipes out the first, whole key and all. (How buckets work is on the{" "}
                    <Link href="/concepts/java-hashmap/" className={link}>
                      HashMap page
                    </Link>
                    .)
                  </>,
                  <>
                    <strong>A corrupted structure.</strong> In an OpenJDK bug report against Java 1.4.2 (
                    <a href="https://bugs.openjdk.org/browse/JDK-6423457" {...ext}>
                      JDK-6423457
                    </a>
                    ), threads spun at 100% CPU inside <code>HashMap.get()</code>; the heap dump showed a bucket’s list had become
                    circular. It was closed “Not an Issue”: an unsynchronized HashMap, not a JDK bug. Java 8 changed how a resize
                    moves a bucket (its source now keeps the list’s order), but the javadoc still promises nothing for
                    unsynchronized writers: entries and updates are still lost.
                  </>,
                ]}
              />
              <Row>
                <Count kind="hashmap">Show me: HashMap from 4 threads</Count>
              </Row>
              <p>
                The demo loses increments, and one of its <code>put</code>s writes a fresh node over a bin that another thread had
                just filled, wiping a key.
              </p>
              <SubHeading>ConcurrentModificationException is a bug detector, not a guard</SubHeading>
              <p>
                Iterate a <code>HashMap</code> or <code>ArrayList</code> while another thread adds to it and you may get a{" "}
                <a href={`${API}/java/util/ConcurrentModificationException.html`} {...ext}>
                  <code>ConcurrentModificationException</code>
                </a>
                . Its javadoc: fail-fast behaviour “cannot be guaranteed”, it is thrown “on a best-effort basis”, and it “should be
                used only to detect bugs”. The iterator compares a modification counter that isn’t even volatile, so another
                thread’s change may simply go unnoticed.
              </p>
              <Row>
                <Iterate kind="hashmap">Show me: iterate a HashMap while writing</Iterate>
              </Row>
              <p>Java’s answers came as a chain, each fixing what the one before couldn’t:</p>
              <FlowChain steps={CHAIN} label="The chain of thread-safe collections, oldest first" />
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="synchronized-wrappers" title="Step 1: Hashtable, Vector and synchronizedMap: one big lock">
              <p>
                <a href={`${API}/java/util/Hashtable.html`} {...ext}>
                  <code>Hashtable</code>
                </a>{" "}
                and{" "}
                <a href={`${API}/java/util/Vector.html`} {...ext}>
                  <code>Vector</code>
                </a>{" "}
                (Java 1.0) declare their methods <code>synchronized</code>. Java 1.2 added the unsynchronized <code>HashMap</code>{" "}
                and <code>ArrayList</code>, plus wrappers that add the lock back:{" "}
                <a href={`${API}/java/util/Collections.html#synchronizedMap(java.util.Map)`} {...ext}>
                  <code>Collections.synchronizedMap</code>
                </a>
                , <code>synchronizedList</code> and friends. Every method of the wrapper runs inside{" "}
                <code>synchronized</code> on the wrapper object. Each single call is now safe. Three problems remain:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>One lock for everything.</strong> Readers queue behind readers; ten threads calling <code>get()</code>{" "}
                    run one at a time.
                  </>,
                  <>
                    <strong>Compound actions are still racy.</strong> <code>get</code> and <code>put</code> each take the lock, but
                    nothing holds it <em>between</em> them, so check-then-act loses updates exactly as before.
                  </>,
                  <>
                    <strong>Iteration must be locked by hand.</strong> The javadoc: “It is imperative that the user manually
                    synchronize on the returned map when traversing any of its collection views”, synchronizing on the map, not
                    the view. Otherwise: “non-deterministic behavior”.
                  </>,
                ]}
              />
              <Row>
                <Count kind="syncRacy">Show me: lost updates despite the lock</Count>
                <Count kind="syncLocked">Correct, but serialised</Count>
              </Row>
              <p>
                Compare the two: with the lock held around get and put, every count is right, but only one thread works per tick.
                Watch the <strong>waits</strong> counter and the queue on the map lock, and the illustrative ops/tick.
              </p>
              <CodeBlock language="kotlin" caption="What synchronizedMap needs from you" code={SYNC_ITERATE_CODE} />
              <Row>
                <Iterate kind="syncNoLock">Show me: iterate without the lock</Iterate>
                <Iterate kind="syncLocked">Iterate holding the lock</Iterate>
              </Row>
              <p>
                Holding the lock for the whole iteration is safe, and blocks every writer until it ends. Since Java 8 the wrapper’s
                own <code>merge</code> and <code>compute</code> also run under its lock, so they’re atomic, but still one thread
                at a time. <code>Hashtable</code>’s own javadoc now says to use <code>ConcurrentHashMap</code> “if a thread-safe
                highly-concurrent implementation is desired”.
              </p>
            </Section>

            <Section id="concurrent-hash-map" title="Step 2: ConcurrentHashMap">
              <p>
                <a href={`${API}/java/util/concurrent/ConcurrentHashMap.html`} {...ext}>
                  <code>ConcurrentHashMap</code>
                </a>{" "}
                (Java 5) keeps <code>Hashtable</code>’s contract but, per its javadoc, “retrieval operations do <em>not</em> entail
                locking, and there is <em>not</em> any support for locking the entire table”. The{" "}
                <a href={`${API}/java/util/concurrent/package-summary.html`} {...ext}>
                  package summary
                </a>{" "}
                spells out the difference: a “synchronized” collection is governed by a single exclusion lock, a “concurrent” one is
                thread-safe without one.
              </p>
              <SubHeading>Java 5–7: lock striping with Segments</SubHeading>
              <p>
                The first design split the table into <strong>Segments</strong>, each a small hash table that extended{" "}
                <code>ReentrantLock</code>. A write locked only its segment; reads didn’t lock. The number of segments came from
                the <code>concurrencyLevel</code> constructor argument, <strong>16 by default</strong> (
                <a href="https://github.com/openjdk/jdk7u/blob/master/jdk/src/share/classes/java/util/concurrent/ConcurrentHashMap.java" {...ext}>
                  jdk7u source
                </a>
                ), so at most about 16 writers could proceed at once, however big the map.
              </p>
              <SubHeading>Java 8+: CAS into empty bins, a lock per bin</SubHeading>
              <p>
                Java 8 rewrote it. The implementation notes in the{" "}
                <a href={`${SRC}/ConcurrentHashMap.java`} {...ext}>
                  source (jdk-25-ga)
                </a>{" "}
                describe it: inserting the first node into an empty bin is “just CASing it to the bin”, “by far the most common
                case”; other updates lock the bin, using “the first node of a bin list itself as a lock” with plain{" "}
                <code>synchronized</code>, so there are no lock objects to store. Reads are volatile reads with no lock. A bin
                holding too many keys (more than 8, with a table of at least 64 bins) becomes a red-black <strong>TreeBin</strong>
                . <code>concurrencyLevel</code> is still accepted but is only a sizing hint now.
              </p>
              <ChmBinSteps />
              <p>
                Two threads now block each other only when they update the <em>same bin</em> at the same moment. But a
                ConcurrentHashMap does not fix the word counter by itself:
              </p>
              <Row>
                <Count kind="chmRacy">Show me: CHM get+put, still racy</Count>
              </Row>
              <p>
                Every call was thread-safe and the totals are still wrong: the race is between the calls. The fix is to send the
                whole read-modify-write to the map as <strong>one call</strong>:
              </p>
              <Row>
                <Count kind="chmMerge">Show me: CHM merge, correct and parallel</Count>
              </Row>
              <p>
                Every count is right, in a fraction of the ticks the external lock needed. Green bins were filled by CAS, blue
                ones updated under their head’s lock, and orange is a CAS that lost a race and retried.
              </p>
              <SubHeading>Atomic compound operations</SubHeading>
              <DataTable columns={["Method", "Since", "What it does atomically"]} rows={COMPOUND_OPS} />
              <CodeBlock language="kotlin" caption="Compound actions as single calls" code={MERGE_CODE} />
              <Callout tone="side">
                The javadoc of <code>computeIfAbsent</code>: other updates “may be blocked while computation is in progress, so the
                computation should be short and simple”, and “the mapping function must not modify this map”. A recursive update
                can throw <code>IllegalStateException</code>. Don’t make a remote call inside it.
              </Callout>
              <p>For hot counters the javadoc itself suggests a scalable frequency map: one <code>LongAdder</code> per key.</p>
              <CodeBlock language="kotlin" caption="A frequency map, from the ConcurrentHashMap javadoc" code={ADDER_CODE} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="chm-contract" title="What ConcurrentHashMap promises, and what it doesn’t">
            <TermList
              items={[
                {
                  term: "Weakly consistent iterators",
                  detail: (
                    <>
                      The package summary: they “may proceed concurrently with other operations”, “will never throw
                      ConcurrentModificationException”, and traverse elements as they existed at construction exactly once, and
                      “may (but are not guaranteed to) reflect any modifications subsequent to construction”. Not a snapshot.
                    </>
                  ),
                },
                {
                  term: "size() is an estimate",
                  detail:
                    "size, isEmpty and containsValue “reflect transient states that may be adequate for monitoring or estimation purposes, but not for program control”. mappingCount() (Java 8) returns a long and is preferred, since the map can hold more than Integer.MAX_VALUE entries; it is still an estimate under concurrent change.",
                },
                {
                  term: "No null keys or values",
                  detail: (
                    <>
                      If <code>get(k)</code> returns null, it must mean “absent”: with nulls allowed you’d need a second call (
                      <code>containsKey</code>) to tell, and another thread could change the map in between. The{" "}
                      <code>ConcurrentSkipListMap</code> javadoc gives the reason in one line: null return values “cannot be
                      reliably distinguished from the absence of elements”. The bulk operations rely on it too.
                    </>
                  ),
                },
                {
                  term: "Happens-before per key",
                  detail:
                    "An update for a key happens-before any non-null retrieval for that key reporting the updated value; more generally, putting an object into any concurrent collection happens-before another thread accessing or removing it. A value is safely published by the put itself.",
                },
              ]}
            />
            <SubHeading>Iterate it while writers add keys</SubHeading>
            <p>
              The iterator walks the bins in order. A key added to a bin it has already passed is missed; one added ahead of it is
              seen. Same map, same moment, different answers depending on where the key hashes:
            </p>
            <Row>
              <Iterate kind="chm">Show me: weakly consistent iteration</Iterate>
            </Row>
            <SubHeading>Bulk operations (Java 8)</SubHeading>
            <p>
              <code>forEach</code>, <code>search</code> and <code>reduce</code> (each in several forms) are designed to run
              safely on a map that is being updated. Each takes a <code>parallelismThreshold</code>: below that estimated size
              they run sequentially, at 1 they use the whole{" "}
              <Link href="/concepts/java-fork-join/" className={link}>
                ForkJoinPool common pool
              </Link>
              , and <code>Long.MAX_VALUE</code> turns parallelism off. Results are not atomic with respect to the whole map.
            </p>
            <CodeBlock language="kotlin" caption="Bulk operations" code={BULK_CODE} />
            <ProsCons
              prosLabel="What ConcurrentHashMap fixed"
              consLabel="Its limit"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    "Reads never lock",
                    "Writers to different bins run in parallel",
                    "Atomic per-key read-modify-write (merge, compute…)",
                    "Iteration never throws CME",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "Atomicity is per key: a two-key invariant still needs a lock",
                    "Iteration and size() aren’t a consistent snapshot",
                    "No nulls; no ordering",
                  ]}
                />
              }
            />
            <p>
              A transfer between two keys done as two <code>merge</code> calls can be seen half-done by a reader, and nothing in the
              map can make the pair atomic. That needs an external lock around both (see{" "}
              <ConceptLink slug="java-locks" className={link}>
                explicit locks
              </ConceptLink>
              ), or one immutable value that holds both, swapped atomically (step 6).
            </p>
          </Section>

          <Section id="copy-on-write" title="Step 3: CopyOnWriteArrayList and CopyOnWriteArraySet">
            <p>
              A ConcurrentHashMap iterator can’t give a consistent view, and a synchronized list can only give one by locking out
              every writer. For lists that are read far more than written,{" "}
              <a href={`${API}/java/util/concurrent/CopyOnWriteArrayList.html`} {...ext}>
                <code>CopyOnWriteArrayList</code>
              </a>{" "}
              (Java 5) turns that around: all mutative operations are “implemented by making a fresh copy of the underlying array”.
              Writers serialise on one lock, copy, and publish the new array with a volatile write; readers never lock.
            </p>
            <CowSteps />
            <p>
              The javadoc calls the iterator “snapshot” style: it “will not reflect additions, removals, or changes to the list
              since the iterator was created” and is “guaranteed not to throw ConcurrentModificationException”. Unlike the other
              concurrent collections, it permits <code>null</code>. <code>CopyOnWriteArraySet</code> (Java 5) is the same thing as
              a Set, best when sets “stay small”.
            </p>
            <Row>
              <Iterate kind="cow">Show me: iterate a snapshot while writers copy</Iterate>
            </Row>
            <CodeBlock language="kotlin" caption="The textbook use: a listener list" code={LISTENER_CODE} />
            <p>
              <strong>Its limit</strong>: “This is ordinarily too costly”, says the javadoc, unless traversals vastly outnumber
              mutations. Every write is O(n) and allocates a whole new array; a list written often, or large, wastes CPU and
              memory. And it is a list: no keyed lookup, no hand-off between producers and consumers.
            </p>
          </Section>

          <Section id="queues" title="Step 4: concurrent queues and deques">
            <p>
              Maps and lists hold state; many concurrent programs instead <em>pass work along</em>. A synchronized{" "}
              <code>LinkedList</code> used as a queue has the same one-lock problems as above. Java 5 and 7 added queues built for
              it:
            </p>
            <TermList items={QUEUE_FAMILY} />
            <CodeBlock language="kotlin" caption="Non-blocking and transfer queues" code={QUEUE_CODE} />
            <p>
              The choice between them is whether a consumer should <em>wait</em>. <code>ConcurrentLinkedQueue</code> never waits,
              so a consumer polling an empty queue has to spin or sleep; a <code>BlockingQueue</code> parks it until work arrives
              and, when bounded, slows producers down. The waiting side is covered on{" "}
              <Link href="/concepts/java-thread-coordination/" className={link}>
                coordinating threads
              </Link>
              . <strong>Their limit</strong>: a queue is ordered by arrival (or priority), not by key; you can’t ask “the order
              nearest to price 1,000”.
            </p>
          </Section>

          <Section id="skip-list" title="Step 5: ConcurrentSkipListMap and ConcurrentSkipListSet">
            <p>
              ConcurrentHashMap has no order, and a sorted <code>TreeMap</code> can only be shared behind one lock. The package
              summary: a <code>ConcurrentSkipListMap</code> “is normally preferable to a synchronized TreeMap”.{" "}
              <a href={`${API}/java/util/concurrent/ConcurrentSkipListMap.html`} {...ext}>
                <code>ConcurrentSkipListMap</code>
              </a>{" "}
              and <code>ConcurrentSkipListSet</code> (both Java 6) keep keys sorted with “expected average log(n) time” for get,
              put and remove, safe for concurrent use, with weakly consistent iterators and views.
            </p>
            <p>
              <strong>Why a skip list, not a tree?</strong> A skip list is a sorted linked list with extra “express lane” lists
              above it. Every change is a few pointer swaps in linked lists, which can be done with CAS: the{" "}
              <a href={`${SRC}/ConcurrentSkipListMap.java`} {...ext}>
                source’s notes
              </a>{" "}
              base the bottom list on Harris’s and Michael’s non-blocking linked-list algorithms. A balanced tree rebalances with
              rotations that rewire several nodes and may change the root; ConcurrentHashMap’s own notes say tree traversal can’t
              run during updates “mainly because of tree-rotations”, which is why its TreeBins need an extra lock.
            </p>
            <CodeBlock language="kotlin" caption="A sorted, shared order book" code={SKIPLIST_CODE} />
            <p>
              <strong>Its limit</strong>: O(log n) instead of O(1), more memory per entry for the index nodes, and{" "}
              <code>size()</code> walks every element. If you don’t need order, ConcurrentHashMap is faster.
            </p>
          </Section>

          <Section id="immutable" title="Step 6: immutable snapshots, no lock at all">
            <p>
              Every collection above still coordinates writers with readers. Data that rarely changes doesn’t need that: if nobody
              can modify it, any number of threads can read it with no lock, no CAS and no surprises.{" "}
              <a href={`${API}/java/util/Map.html#unmodifiable`} {...ext}>
                <code>Map.of</code>
              </a>{" "}
              and <code>List.of</code> (Java 9) and <code>Map.copyOf</code> / <code>List.copyOf</code> (Java 10) build{" "}
              <em>unmodifiable</em> collections: any mutator throws <code>UnsupportedOperationException</code>, nulls are
              rejected, and <code>Map.of</code>’s iteration order is unspecified.
            </p>
            <p>
              To change the data, build a new copy and <strong>publish</strong> it with one atomic reference swap: a{" "}
              <code>@Volatile</code> field, or an <code>AtomicReference</code> when updates must not overwrite each other (see{" "}
              <ConceptLink slug="java-atomics" className={link}>
                atomics and CAS
              </ConceptLink>
              ). Readers see the old copy or the new one, never half of each, which also solves the multi-key invariant from step 2
              when both keys live in one value.
            </p>
            <CodeBlock language="kotlin" caption="Copy, change, swap" code={SNAPSHOT_CODE} />
            <Callout tone="side">
              Unmodifiable isn’t deeply immutable: the javadoc warns that mutable keys or values can make the map “behave
              inconsistently”. Store immutable values (Kotlin <code>data class</code> with <code>val</code>s, records). And{" "}
              <code>Collections.unmodifiableMap(m)</code> is only a read-only <em>view</em>: whoever still holds <code>m</code> can
              change it underneath. Publishing safely is covered on the{" "}
              <Link href="/concepts/java-memory-model/" className={link}>
                Java Memory Model
              </Link>{" "}
              page.
            </Callout>
            <p>
              <strong>Its limit</strong>: each change copies the whole collection, so it suits data written rarely (config, flags,
              routing tables), the same trade as copy-on-write, made explicit.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which collection">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Default to ConcurrentHashMap for shared maps and use its atomic methods for every read-modify-write. Reach for
              copy-on-write or an immutable snapshot when reads dominate and you need a consistent view, a queue when work moves
              between threads, and a skip list only when you need order.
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

          <Section id="next" title="Next: deadlock, livelock and starvation">
            <p>
              Concurrent collections remove most locks from your code, and the ones that remain (external locks for multi-key
              invariants, a slow function inside <code>compute</code>) are where threads can end up waiting on each other forever.{" "}
              <ConceptLink slug="java-deadlock" className={link}>
                Deadlock, livelock and starvation
              </ConceptLink>{" "}
              covers how that happens and how to break it.
            </p>
          </Section>
        </div>
      </SharedMapProvider>
    </ConceptPage>
  );
}
