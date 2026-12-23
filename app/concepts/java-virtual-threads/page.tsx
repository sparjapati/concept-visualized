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
import { ScopeSteps } from "@/components/sims/java-virtual-threads/scope-steps";
import { ShowMeVt, VtProvider } from "@/components/sims/java-virtual-threads/store";
import { VtSimView } from "@/components/sims/java-virtual-threads/vt-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { VtPresetKey } from "@/lib/sim/java-virtual-threads";
import {
  CF_CODE,
  COROUTINE_CODE,
  CREATE_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DIAGNOSE_CODE,
  DUMP_CODE,
  JOINER_CODE,
  PINNING_CODE,
  PINNING_ROWS,
  PITFALLS,
  PROPERTY_TERMS,
  SCOPED_CODE,
  SC_VERSION_ROWS,
  SEMAPHORE_CODE,
  SPRING_CODE,
  STRUCTURED_CODE,
  STRUCTURED_OLD_CODE,
  TAKEAWAYS,
  THREADLOCAL_ROWS,
  VT_ANALOGY,
} from "./content";

const SLUG = "java-virtual-threads";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const JEP = (n: number) => `https://openjdk.org/jeps/${n}`;

function Show({ preset, children }: { preset: VtPresetKey; children: React.ReactNode }) {
  return <ShowMeVt action={{ type: "preset", preset }}>{children}</ShowMeVt>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a series page that may not be published yet. */
function To({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

function Jep({ n, children }: { n: number; children?: React.ReactNode }) {
  return (
    <a href={JEP(n)} {...ext}>
      {children ?? `JEP ${n}`}
    </a>
  );
}

const SERIES: { slug: string; title: string; note: string }[] = [
  { slug: "java-multithreading", title: "Java multithreading (overview)", note: "the whole chain, one problem at a time" },
  { slug: "java-threads", title: "Threads", note: "what a platform thread is and costs" },
  { slug: "java-concurrency", title: "Java concurrency", note: "protecting shared state: the hub" },
  { slug: "java-synchronized", title: "synchronized and monitors", note: "the built-in mutex" },
  { slug: "java-locks", title: "Explicit locks", note: "ReentrantLock, read-write and stamped locks" },
  { slug: "java-atomics", title: "Atomics and CAS", note: "lock-free counters and updates" },
  { slug: "java-memory-model", title: "The Java Memory Model", note: "visibility and happens-before" },
  { slug: "java-concurrent-collections", title: "Concurrent collections", note: "ConcurrentHashMap and friends" },
  { slug: "java-deadlock", title: "Deadlock and liveness", note: "when threads stop making progress" },
  { slug: "java-thread-coordination", title: "Thread coordination", note: "wait/notify to Semaphore and latches" },
  { slug: "java-thread-pools", title: "Thread pools", note: "reusing and bounding platform threads" },
  { slug: "java-completable-future", title: "CompletableFuture", note: "composing results without blocking" },
  { slug: "java-fork-join", title: "ForkJoin and parallel streams", note: "CPU-bound divide and conquer" },
  { slug: "java-threadlocal", title: "ThreadLocal", note: "per-thread state and its leaks" },
  { slug: SLUG, title: "Virtual threads and structured concurrency", note: "this page" },
];

export default function VirtualThreadsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <VtProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <VtSimView />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="What platform threads can’t do">
              <p>
                Every <code>java.lang.Thread</code> before Java 21 is a <strong>platform thread</strong>: a thin wrapper over one OS thread, with a
                stack the OS reserves up front (see <Link href="/concepts/java-threads/#platform-threads" className={link}>what a platform thread
                costs</Link>). When it blocks on a socket or a database call, the OS thread blocks with it, so a server written thread-per-request can
                have only as many requests in flight as it can afford OS threads, typically a few hundred to a few thousand.
              </p>
              <p>
                Press <strong>Play</strong> with <em>Platform pool</em> and size 4: 32 tasks, each a 20 ms CPU slice, a 300 ms database call and
                another 20 ms slice. Each thread sits blocked through its call, so only 4 tasks are ever in flight and the batch takes 8 rounds of
                340 ms: <strong>2.72 s</strong>, with the cores idle almost all of that time.
              </p>
              <Row>
                <Show preset="platform4">Show me: a pool of 4</Show>
                <Show preset="platform32">A pool of 32</Show>
              </Row>
              <p>The two usual ways out each cost something:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A bigger pool</strong> (<Link href="/concepts/java-thread-pools/" className={link}>thread pools</Link>). 32 threads finish
                    in 0.62 s, but each reserves its own stack (1 MB by default on Linux/x64), and at tens of thousands the memory and the OS’s
                    switching cost become the limit.
                  </>,
                  <>
                    <strong>Asynchronous pipelines</strong> (<To slug="java-completable-future">CompletableFuture</To>, reactive libraries). No
                    thread waits, but the code becomes chains of callbacks: stack traces lose the request’s story, a debugger can’t step through it,
                    and every library in the path must be non-blocking.
                  </>,
                ]}
              />
              <p>
                Virtual threads keep the simple blocking style and drop the cost of waiting. They previewed in JDK 19 and 20 (
                <Jep n={425} />, <Jep n={436} />) and became final in <strong>JDK 21</strong> with <Jep n={444} />.
              </p>
            </Section>

            <Section id="how-it-works" title="How a virtual thread runs: carriers, mount, unmount">
              <p>
                A virtual thread is a <code>Thread</code> object scheduled by the JDK, not the OS. To run, it is <strong>mounted</strong> on a{" "}
                <strong>carrier</strong>, an ordinary platform thread. When the code calls a blocking operation in the JDK (a socket read,{" "}
                <code>BlockingQueue.take()</code>, <code>Thread.sleep</code>, a <code>Semaphore</code> or lock wait), the virtual thread{" "}
                <strong>unmounts</strong>: its stack frames are copied to the heap as <em>stack chunk</em> objects and the carrier is free to mount
                another one. When the operation can complete, the virtual thread is handed back to the scheduler and resumes on whichever carrier is
                free; it keeps no affinity to its old one.
              </p>
              <Row>
                <Show preset="virtual">Show me: 32 virtual threads</Show>
              </Row>
              <p>
                The same 32 tasks on 4 carriers: each virtual thread runs its 20 ms slice, unmounts into the heap row for its database call, and
                the carrier picks up the next. All 32 calls overlap, and the batch finishes in <strong>0.48 s</strong>, against 2.72 s for the
                4-thread pool and 0.62 s for the 32-thread pool, whose 32 threads fight over 4 cores for their CPU slices. Watch the unmount count
                climb: once per task.
              </p>
              <Analogy items={VT_ANALOGY} />
              <SubHeading>The scheduler</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    It is a work-stealing <code>ForkJoinPool</code> in <strong>FIFO mode</strong>, separate from the common pool that parallel streams
                    use (which runs in LIFO mode); see <To slug="java-fork-join">ForkJoin</To> for work stealing. The sim uses a single FIFO queue in
                    place of the per-carrier queues and stealing.
                  </>,
                  <>
                    It does <strong>no time sharing</strong>: JEP 444 says it “does not currently implement time sharing for virtual threads”, so a
                    virtual thread keeps its carrier until it blocks or finishes. A long CPU loop occupies a carrier the whole time.
                  </>,
                  <>
                    Virtual-thread stacks live in the garbage-collected heap, grow and shrink as needed, and are not GC roots, so a collector like G1
                    doesn’t scan them in a stop-the-world pause.
                  </>,
                ]}
              />
              <TermList items={PROPERTY_TERMS} />
              <SubHeading>Creating them</SubHeading>
              <CodeBlock language="kotlin" code={CREATE_CODE} />
              <p>
                <code>Thread.ofVirtual()</code> returns a <code>Thread.Builder</code>; <code>Executors.newVirtualThreadPerTaskExecutor()</code> is
                an <code>ExecutorService</code> that starts a new virtual thread for every task, so code written against executors moves over by
                changing one line.
              </p>
            </Section>

            <Section id="what-for" title="What they are for, and what they are not">
              <p>
                JEP 444 is blunt: “Virtual threads are not faster threads — they do not run code any faster than platform threads. They exist to
                provide scale (higher throughput), not speed (lower latency).” They help when there are many concurrent tasks that{" "}
                <em>mostly wait</em>: a server handling each request on its own thread, a client making thousands of HTTP calls.
              </p>
              <Row>
                <Show preset="cpuVirtual">Show me: CPU-bound on virtual threads</Show>
                <Show preset="cpuPlatform">CPU-bound on 32 platform threads</Show>
              </Row>
              <p>
                Make every task 340 ms of pure CPU and both modes finish in <strong>2.72 s</strong>: 32 × 340 ms of work on 4 cores. Virtual threads
                never unmount because nothing blocks; 32 platform threads only make the OS slice the same 4 cores more finely. No single task is
                faster in either case.
              </p>
              <p>
                In a Spring Boot 3.2+ app on Java 21+, one property makes Tomcat run each request on a new virtual thread; what that changes in the
                server’s worker pool is in{" "}
                <Link href="/concepts/tomcat-threading/#virtual-threads" className={link}>
                  Tomcat threading
                </Link>
                .
              </p>
              <CodeBlock language="properties" code={SPRING_CODE} />
            </Section>

            <Section id="pinning" title="Pinning: when a virtual thread can’t let go">
              <p>
                A virtual thread is <strong>pinned</strong> when it can’t unmount during a blocking operation. A pinned virtual thread that blocks
                holds its carrier, and the OS thread under it, for the whole wait. It isn’t a correctness bug, but the scheduler does not add a
                carrier to make up for it, so a few long pins on a 4-carrier scheduler stall everything.
              </p>
              <Row>
                <Show preset="pinSync21">Show me: synchronized on JDK 21–23</Show>
                <Show preset="pinSync24">The same on JDK 24+</Show>
                <Show preset="pinNative">A native frame</Show>
              </Row>
              <p>
                With the database call inside <code>synchronized</code> on JDK 21–23, every carrier turns red: each virtual thread blocks while
                pinned, and the batch takes <strong>2.72 s</strong>, exactly the 4-thread pool. On JDK 24+ the same code unmounts as normal and
                finishes in 0.48 s. A blocking call under a native frame pins on every JDK.
              </p>
              <DataTable columns={["Where the virtual thread blocks", "JDK 21–23", "JDK 24+"]} rows={PINNING_ROWS} />
              <p>
                <Jep n={491} /> (JDK 24) reworked <code>synchronized</code> so a virtual thread holds the monitor itself, not through its carrier.
                The remaining cases are listed in its “Future Work”, and JEP 491 says they “should rarely cause issues”. Separately, some operations
                capture the carrier without being pinning, e.g. many file-system calls, because of OS limits; for those, the scheduler temporarily
                adds a carrier, up to <code>jdk.virtualThreadScheduler.maxPoolSize</code>. Monitors themselves are covered in{" "}
                <To slug="java-synchronized">synchronized and monitors</To>.
              </p>
              <CodeBlock language="kotlin" caption="Pinning in synchronized, and the JDK 21–23 fix" code={PINNING_CODE} />
              <SubHeading>Finding it</SubHeading>
              <CodeBlock language="bash" code={DIAGNOSE_CODE} />
              <p>
                Since JEP 491, the JFR event also covers native code that calls back into Java and blocks, and reports why the thread was pinned
                and which carrier it held. On JDK 24+ the advice on <code>synchronized</code> versus <code>ReentrantLock</code> goes back to the
                usual: pick whichever fits the problem (see <To slug="java-locks">explicit locks</To>); code already moved to{" "}
                <code>ReentrantLock</code> needn’t move back.
              </p>
            </Section>

            <Section id="semaphore" title="Don’t pool them: limit the resource">
              <p>
                Pools exist because platform threads are scarce. Virtual threads are not, and JEP 444 says they “should never be pooled”: create a
                new one per task. The habit to drop is using a pool’s size as a concurrency limit (a pool of 20 because the database takes 20). With
                virtual threads, put the limit on the resource itself: a{" "}
                <Link href="/concepts/java-thread-coordination/#semaphore" className={link}>
                  Semaphore
                </Link>{" "}
                with that many permits. Oracle’s virtual-threads guide notes that a database connection pool already acts as one.
              </p>
              <Row>
                <Show preset="semaphore">Show me: Semaphore(4) around the DB call</Show>
              </Row>
              <p>
                With 4 permits, at most 4 database calls run at once; the other virtual threads park in <code>acquire()</code>, unmounted (the hollow
                rings in the heap row), so the carriers stay free. The batch takes <strong>2.44 s</strong>: 32 calls of 300 ms, 4 at a time. That’s
                the database’s pace, as it should be. Switch to <em>Platform pool</em> with size 16 and the same permits, and the waiting tasks hold their
                threads instead.
              </p>
              <CodeBlock language="kotlin" code={SEMAPHORE_CODE} />
            </Section>
          </div>
        </div>
      </VtProvider>

      <div className="mt-14 max-w-3xl space-y-14">
        <Section id="scoped-values" title="ThreadLocal at a million threads, and ScopedValue">
          <p>
            Virtual threads support <code>ThreadLocal</code> and <code>InheritableThreadLocal</code> just as platform threads do (the previews
            allowed turning them off; JDK 21 always supports them). The problem is scale. Every thread has its own copy, so per-thread caches that
            made sense for 200 pooled threads become a million copies, never reused because virtual threads aren’t; and an inheritable value is
            copied into every child thread. The JDK’s <code>-Djdk.traceVirtualThreadLocals=true</code> prints a stack trace whenever a virtual thread
            sets one, to find them. The leaks and cleanup rules are on the <To slug="java-threadlocal">ThreadLocal</To> page.
          </p>
          <p>
            <strong>ScopedValue</strong> is the replacement for one-way context such as the current user or a trace id. It was an incubator API in
            JDK 20 (<Jep n={429} />), a preview in 21 to 24, and is <strong>final in JDK 25</strong> (<Jep n={506} />, which made one change:{" "}
            <code>orElse</code> no longer accepts <code>null</code>).
          </p>
          <DataTable columns={["", "ThreadLocal", "ScopedValue"]} rows={THREADLOCAL_ROWS} />
          <CodeBlock language="kotlin" code={SCOPED_CODE} />
          <p>
            Keep <code>ThreadLocal</code> where a callee needs to write a value back up the stack, or for a genuinely per-thread cache on a few
            platform threads. JEP 506 doesn’t deprecate it.
          </p>
        </Section>

        <Section id="structured-concurrency" title="Structured concurrency">
          <p>
            Virtual threads make a thread per subtask cheap, but an <code>ExecutorService</code> doesn’t know which subtasks belong together.{" "}
            <Jep n={543} /> lists what goes wrong when a request forks two subtasks with <code>submit()</code>: if one fails, the other keeps running
            (a thread leak); if the request’s thread is interrupted, the subtasks don’t notice; and if the slow one is joined first, the request waits
            for it even though the fast one has already failed. Fixing that by hand means cancelling futures in catch blocks.
          </p>
          <p>
            <code>StructuredTaskScope</code> ties subtasks to a block, the way a method call ties its callee to the caller. Each <code>fork</code>{" "}
            starts a subtask, by default on a new virtual thread. With the default policy, the first failure <strong>cancels the scope</strong>,
            which interrupts the unfinished subtasks; <code>join()</code> throws; and <code>close()</code> waits until every subtask has finished, so{" "}
            <strong>no thread outlives the block</strong>. Interrupt the owner and the cancellation reaches the subtasks too.
          </p>
          <ScopeSteps />
          <p>
            Step through both. With the scope, <code>fetchOrder</code> fails at 150 ms, both siblings are interrupted, and the exception leaves the
            block at 170 ms. With <code>CompletableFuture.allOf</code>, the returned future completes only when every future has, so the caller
            learns of the failure at 600 ms, after 700 ms of sibling work nobody uses. Failing fast by hand (reacting to the first failed future)
            would return sooner but leave the siblings running: the leak JEP 543 describes. And <code>cancel(true)</code> on a{" "}
            <code>CompletableFuture</code> doesn’t help, because its javadoc says interrupts “are not used to control processing”.
          </p>
          <CodeBlock language="kotlin" caption="JDK 28: the default policy" code={STRUCTURED_CODE} />
          <CodeBlock language="kotlin" caption="The same fan-out with CompletableFuture" code={CF_CODE} />
          <SubHeading>Which API, on which JDK</SubHeading>
          <p>
            Structured concurrency spent seven releases in preview and its API changed along the way, so code from a blog post may not compile on
            your JDK. The snippets on this page use the <strong>JDK 27/28 shape</strong>. Status as of December 2026: JDK 28 is in rampdown and{" "}
            <Jep n={543} /> finalises the API “without further change”, with general availability scheduled for 9 March 2027 (
            <a href="https://openjdk.org/projects/jdk/28/" {...ext}>
              JDK 28 schedule
            </a>
            ). On every released JDK (21 to 27) it needs <code>--enable-preview</code> at compile time and run time.
          </p>
          <DataTable columns={["JDK", "Status", "API shape"]} rows={SC_VERSION_ROWS} />
          <CodeBlock language="kotlin" caption="For comparison: the JDK 21–24 preview shape" code={STRUCTURED_OLD_CODE} />
          <SubHeading>Other policies: Joiners</SubHeading>
          <p>
            From JDK 25 a policy is a <code>Joiner</code> passed to <code>open(…)</code>. In JDK 28, <code>allSuccessfulOrThrow()</code> gives the
            list of results or throws, <code>anySuccessfulOrThrow()</code> returns the first success and cancels the rest (useful for redundant
            services), and <code>allUntil(predicate)</code> stops when a completed subtask matches. A joiner must be new for each scope. An overload
            of <code>open</code> also takes a configuration operator, e.g. a timeout, after which the scope is cancelled.
          </p>
          <CodeBlock language="kotlin" code={JOINER_CODE} />
          <ProsCons
            prosLabel="What the scope fixes"
            consLabel="What it costs"
            pros={
              <BulletList
                spacing="tight"
                items={[
                  "A failure cancels the siblings",
                  "Owner interrupted → subtasks cancelled",
                  "No subtask outlives the block",
                  "Subtasks inherit ScopedValue bindings",
                  "Thread dumps show the scope tree",
                ]}
              />
            }
            cons={
              <BulletList
                spacing="tight"
                items={[
                  "Final only from JDK 28; a changing preview before",
                  "Cancellation is an interrupt: subtasks must respond to it",
                  "fork() and join() only from the owner thread",
                  "One result per subtask: not a streaming tool",
                ]}
              />
            }
          />
        </Section>

        <Section id="observability" title="Thread dumps for a million threads">
          <p>
            A traditional <code>jstack</code> dump is a flat list, fine for hundreds of threads and useless for a million. JEP 444 added a new dump
            through <code>jcmd</code>, in plain text or JSON, that lists virtual threads too and doesn’t pause the application; it leaves out object
            addresses, locks and heap statistics. With structured concurrency the JSON groups threads by scope, each with a reference to its parent,
            so the owner waiting in <code>join()</code> and what each subtask is doing show up as a tree. How to read a dump is on the{" "}
            <Link href="/concepts/java-threads/#thread-dumps" className={link}>
              threads page
            </Link>
            .
          </p>
          <CodeBlock language="bash" code={DUMP_CODE} />
          <p>
            JFR has events for virtual threads as well: <code>jdk.VirtualThreadStart</code> and <code>jdk.VirtualThreadEnd</code> (off by default),{" "}
            <code>jdk.VirtualThreadPinned</code> and <code>jdk.VirtualThreadSubmitFailed</code>.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        <div className="max-w-3xl">
          <Callout>
            On Java 21+, the default for I/O-bound server code is plain blocking code on virtual threads, with a <code>Semaphore</code> or a bounded
            connection pool in front of each scarce resource. Keep CPU-bound work on a platform pool the size of the machine, and use structured
            concurrency for a request’s parallel subtasks once you’re on JDK 28.
          </Callout>
        </div>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="kotlin" title="Kotlin coroutines and virtual threads">
          <p>
            They solve the same problem at different levels. Coroutines are a language and library construct (<code>suspend</code> functions,
            compiled to state machines, scheduled by kotlinx.coroutines); virtual threads are a JVM construct that makes ordinary blocking calls
            cheap without changing the code. They combine: an executor converts to a coroutine dispatcher with <code>asCoroutineDispatcher()</code>,
            so blocking calls inside a coroutine park a virtual thread instead of holding a <code>Dispatchers.IO</code> thread.
          </p>
          <CodeBlock language="kotlin" code={COROUTINE_CODE} />
        </Section>

        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>

        <Section id="series" title="The whole series">
          <p>
            This is the last page of the multithreading series. Each step fixed something the one before couldn’t do: threads gave concurrency,
            locks and the memory model made shared state safe, pools bounded and reused threads, futures returned results, virtual threads made
            waiting cheap, and structured concurrency gives the subtasks a shape. The{" "}
            <Link href="/concepts/java-multithreading/" className={link}>
              overview
            </Link>{" "}
            walks the whole chain in one place.
          </p>
          <ol className="list-decimal space-y-1.5 pl-6 text-sm">
            {SERIES.map((s) => (
              <li key={s.slug}>
                {s.slug === SLUG ? <strong>{s.title}</strong> : <To slug={s.slug}>{s.title}</To>}
                <span className="text-muted-foreground"> · {s.note}</span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </ConceptPage>
  );
}
