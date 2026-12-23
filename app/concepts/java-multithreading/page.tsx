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
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { AsyncTimeline } from "@/components/sims/java-multithreading/async-timeline";
import { RunSim } from "@/components/sims/java-multithreading/run-sim";
import { ShowMeThreads, ThreadsProvider } from "@/components/sims/java-multithreading/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Mode, Workload } from "@/lib/sim/java-multithreading";
import {
  BRANCH,
  CF_CODE,
  CHAIN,
  CHAIN_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DEEP_PAGES,
  EXTENDS_THREAD_CODE,
  FUTURE_CODE,
  KITCHEN_ANALOGY,
  PARALLEL_CODE,
  PITFALLS,
  POOL_CODE,
  RUNNABLE_KOTLIN_CODE,
  STRUCTURED_CODE,
  TAKEAWAYS,
  VIRTUAL_CODE,
} from "./content";

const SLUG = "java-multithreading";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({
  mode,
  workload,
  tasks,
  poolSize,
  children,
}: {
  mode: Mode;
  workload?: Workload;
  tasks?: number;
  poolSize?: number;
  children: React.ReactNode;
}) {
  return <ShowMeThreads action={{ type: "demo", mode, workload, tasks, poolSize }}>{children}</ShowMeThreads>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function GoDeeper({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <p>
      <ConceptLink slug={slug} className="font-medium text-flow-primary underline-offset-4 hover:underline">
        Go deeper → {children}
      </ConceptLink>
    </p>
  );
}

function Costs({ items }: { items: React.ReactNode[] }) {
  return (
    <Callout tone="failure">
      <p className="mb-2 font-medium">What it still can’t do</p>
      <BulletList spacing="tight" items={items} />
    </Callout>
  );
}

export default function JavaMultithreadingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ThreadsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RunSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="One problem, seven answers">
              <p>
                Running work concurrently in Java has been answered seven times, and <strong>each answer exists because the previous one hit a
                concrete limit</strong>. This overview walks the chain briefly: for every step, what broke before it, how it fixes that (one short
                snippet), and what it costs, which is the reason for the next step. Each step links to a page that covers it in depth.
              </p>
              <FlowChain steps={CHAIN} label="The main chain, oldest first" />
              <p>
                A side branch grew out of thread pools for <em>CPU-bound</em> work. It is not a successor for waiting on I/O:
              </p>
              <FlowChain steps={BRANCH} label="The CPU-bound side branch" />
              <p>
                The simulator runs the same batch of tasks under each step. Each task waits on I/O for 100 ms and then computes for 5 ms (or, as
                CPU-bound work, computes for 40 ms) on an illustrative 4-core machine. It is a real scheduler: cores are shared tick by tick, a
                blocked platform thread keeps its thread for the whole wait, and a virtual thread lets go of its carrier. This page is about running
                work; protecting the state that threads share (<code>synchronized</code>, <code>volatile</code>, atomics, locks, concurrent
                collections) is covered in{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java Concurrency
                </Link>
                .
              </p>
              <Analogy items={KITCHEN_ANALOGY} />
            </Section>

            <Section id="where-next" title="Where to go next">
              <p>This page is the map. Each step below ends with a link to its deep page; in learning order:</p>
              <ol className="space-y-2">
                {DEEP_PAGES.map((page, i) => (
                  <li key={page.slug} className="flex gap-3">
                    <span aria-hidden className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                      {i + 1}.
                    </span>
                    <span>
                      <ConceptLink slug={page.slug} className={link}>
                        {page.title}
                      </ConceptLink>
                      <span className="text-muted-foreground">: {page.blurb}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Section>

            <Section id="extends-thread" title="Step 1: extends Thread">
              <p>
                From Java 1.0: subclass <code>Thread</code> and override <code>run()</code>, so the class <em>is</em> both the work and the thread
                that runs it (Java syntax, since the point is the class hierarchy):
              </p>
              <CodeBlock language="java" code={EXTENDS_THREAD_CODE} />
              <Costs
                items={[
                  <>The task is welded to a thread: the same work can’t be handed to another thread or a pool.</>,
                  <>Single inheritance: a class that extends Thread can’t extend anything else.</>,
                  <>
                    Calling <code>run()</code> instead of <code>start()</code> runs it on the current thread, silently.
                  </>,
                ]}
              />
              <GoDeeper slug="java-threads">Threads and their lifecycle</GoDeeper>
            </Section>

            <Section id="runnable" title="Step 2: Runnable, and lambdas since Java 8">
              <p>
                <strong>Fixes:</strong> the work was the thread. A <code>Runnable</code> is just the work, handed to a <code>Thread</code> (an
                anonymous class before Java 8, a lambda since):
              </p>
              <CodeBlock language="kotlin" code={RUNNABLE_KOTLIN_CODE} />
              <p>
                Every task still gets a new <strong>platform thread</strong>, a wrapper around an OS thread with its own reserved stack (the default{" "}
                <code>-Xss</code> is platform-dependent: 1 MB on Linux/x64, 2 MB on macOS/AArch64), and nothing limits how many you create. At 2,000
                tasks the sim hits its illustrative OS limit and <code>start()</code> throws{" "}
                <code>OutOfMemoryError: unable to create native thread</code>.
              </p>
              <Row>
                <Show mode="thread">Show me: a thread per task</Show>
                <Show mode="thread" tasks={2000}>
                  2,000 tasks: out of threads
                </Show>
              </Row>
              <Costs
                items={[
                  <>One OS thread per task: creation cost, stack memory, no bound.</>,
                  <>
                    No return value and no checked exceptions; a result travels through a shared variable, which then needs{" "}
                    <Link href="/concepts/java-concurrency/" className={link}>
                      mutual exclusion
                    </Link>
                    .
                  </>,
                  <>
                    Waiting is by hand: <code>join()</code> each thread, or build your own{" "}
                    <Link href="/concepts/java-thread-coordination/" className={link}>
                      coordination
                    </Link>
                    .
                  </>,
                ]}
              />
              <GoDeeper slug="java-threads">Threads and their lifecycle</GoDeeper>
            </Section>

            <Section id="thread-pools" title="Step 3: ExecutorService and thread pools (Java 5)">
              <p>
                <strong>Fixes:</strong> one new, unbounded thread per task. Java 5’s <code>java.util.concurrent</code> (JSR 166) lets you submit tasks
                to a pool that reuses a bounded number of threads. Beware the convenient <code>Executors.newFixedThreadPool</code>: its queue is
                unbounded, so overload turns into memory growth instead of an error.
              </p>
              <CodeBlock language="kotlin" code={POOL_CODE} />
              <Row>
                <Show mode="pool">Show me: a pool of 20, I/O-bound</Show>
              </Row>
              <p>
                Twenty threads instead of 400, and it can’t run out, but the batch takes about 2.2 s instead of 0.6 s: most of the time all 20
                threads are blocked on I/O while the cores sit idle.
              </p>
              <Costs
                items={[
                  <>A thread blocked on I/O is still held: throughput is capped by the pool size, not the CPU.</>,
                  <>
                    <code>execute(Runnable)</code> still gives the caller no result and no exception.
                  </>,
                  <>You choose the queue, size and rejection policy, and must shut it down.</>,
                ]}
              />
              <GoDeeper slug="java-thread-pools">Thread pools in depth</GoDeeper>
            </Section>

            <Section id="future" title="Step 4: Callable and Future (Java 5)">
              <p>
                <strong>Fixes:</strong> no result. A <code>Callable</code> returns a value and may throw; <code>submit()</code> returns a{" "}
                <code>Future</code>, and a task failure comes back from <code>get()</code> as <code>ExecutionException</code>.
              </p>
              <CodeBlock language="kotlin" code={FUTURE_CODE} />
              <Row>
                <Show mode="future">Show me: Future + get()</Show>
              </Row>
              <Costs
                items={[
                  <>get() blocks the caller until the result exists: in the sim, for the whole run.</>,
                  <>No chaining (“start B with A’s result”) without blocking on A, and no completion callback.</>,
                  <>Cancellation only interrupts, which works only if the task checks.</>,
                ]}
              />
              <GoDeeper slug="java-completable-future">Futures and CompletableFuture</GoDeeper>
            </Section>

            <Section id="completable-future" title="Step 5: CompletableFuture (Java 8)">
              <p>
                <strong>Fixes:</strong> blocking <code>get()</code>. You describe what happens next, and each stage runs when the previous one
                completes, with no thread waiting:
              </p>
              <CodeBlock language="kotlin" code={CF_CODE} />
              <AsyncTimeline />
              <p>
                Without an executor argument, the async methods run on <code>ForkJoinPool.commonPool()</code>: shared by the whole JVM and, by
                default, one thread fewer than the processors. Blocking I/O there starves it. (Up to JDK 24, if the common pool’s parallelism was below
                2, CompletableFuture started a new thread per task instead; since JDK 25 it always uses the common pool.)
              </p>
              <Row>
                <Show mode="cf-common">Show me: I/O on the common pool</Show>
                <Show mode="cf-pool">With your own pool</Show>
              </Row>
              <Costs
                items={[
                  <>Callback style: no ordinary loops or try/catch across stages; stack traces show pool threads, not your call chain.</>,
                  <>Blocking I/O inside a stage still holds a platform thread, so the pool still caps throughput unless every library is non-blocking.</>,
                ]}
              />
              <GoDeeper slug="java-completable-future">Futures and CompletableFuture</GoDeeper>
            </Section>

            <Section id="fork-join" title="Side branch: ForkJoinPool and parallel streams (Java 7 and 8)">
              <p>
                A different problem: <strong>CPU-bound divide-and-conquer</strong>. <code>ForkJoinPool</code> (Java 7) gives each worker its own
                deque, and idle workers <strong>steal</strong> queued subtasks from busy ones; Java 8 added the common pool and parallel streams on
                top. This is a branch for computing, not a successor for waiting.
              </p>
              <CodeBlock language="kotlin" code={PARALLEL_CODE} />
              <Row>
                <Show mode="pool" workload="cpu" poolSize={4}>
                  Show me: CPU work, pool = cores
                </Show>
                <Show mode="cf-common" workload="cpu">
                  On the common pool
                </Show>
              </Row>
              <Costs
                items={[
                  <>Wrong for blocking I/O: a few threads, easily all blocked.</>,
                  <>The common pool is shared: one slow parallel stream slows every other user.</>,
                ]}
              />
              <GoDeeper slug="java-fork-join">ForkJoin and parallel streams</GoDeeper>
            </Section>

            <Section id="virtual-threads" title="Step 6: virtual threads (Java 21)">
              <p>
                <strong>Fixes:</strong> a blocked platform thread is an expensive OS thread doing nothing, so you had to cap concurrency or write
                callbacks. Virtual threads (JEP 444, final in Java 21) run on a few <strong>carrier</strong> platform threads; when one blocks on I/O
                it <strong>unmounts</strong> and the carrier runs another. Plain blocking code scales again.
              </p>
              <CodeBlock language="kotlin" code={VIRTUAL_CODE} />
              <Row>
                <Show mode="virtual">Show me: virtual threads, I/O-bound</Show>
                <Show mode="virtual" tasks={2000}>
                  2,000 tasks
                </Show>
                <Show mode="virtual" workload="cpu">
                  CPU-bound: no gain
                </Show>
              </Row>
              <p>
                They are cheap, so <strong>don’t pool them</strong>; JEP 444 says to limit access to a scarce resource with a construct made for it,
                such as a{" "}
                <Link href="/concepts/java-thread-coordination/" className={link}>
                  semaphore
                </Link>
                . For what changes in a server’s worker pool, see{" "}
                <Link href="/concepts/tomcat-threading/#virtual-threads" className={link}>
                  Tomcat threading
                </Link>
                .
              </p>
              <Costs
                items={[
                  <>No speedup for CPU-bound work: the cores are the limit, and the scheduler does no time sharing.</>,
                  <>
                    <strong>Pinning:</strong> blocking inside a native frame keeps the carrier; inside <code>synchronized</code> too on JDK 21–23 (JEP
                    491 removed that in JDK 24).
                  </>,
                  <>ThreadLocal per thread adds up at a million threads.</>,
                  <>Still unstructured: a submitted task can outlive its request, and one failing subtask doesn’t stop its siblings.</>,
                ]}
              />
              <GoDeeper slug="java-virtual-threads">Virtual threads and structured concurrency</GoDeeper>
            </Section>

            <Section id="structured-concurrency" title="Step 7: structured concurrency and scoped values">
              <p>
                <strong>Fixes:</strong> unstructured subtasks. <code>StructuredTaskScope</code> ties subtasks to a block: they finish or are cancelled
                before it ends, a failure cancels the siblings, and a thread dump shows them under their scope. <code>ScopedValue</code> replaces{" "}
                <code>ThreadLocal</code> for passing context down to them.
              </p>
              <CodeBlock language="kotlin" code={STRUCTURED_CODE} />
              <p>
                <strong>Status, December 2026:</strong> structured concurrency is a preview API in every released JDK (21 to 27, with API changes in
                25 and 27);{" "}
                <a href="https://openjdk.org/jeps/543" {...ext}>
                  JEP 543
                </a>{" "}
                finalises it unchanged in JDK 28, in rampdown with general availability scheduled for March 2027. <code>ScopedValue</code> is final
                since{" "}
                <a href="https://openjdk.org/jeps/506" {...ext}>
                  JDK 25 (JEP 506)
                </a>
                .
              </p>
              <Costs
                items={[
                  <>A preview with a changing API until JDK 28.</>,
                  <>Cancellation is an interrupt: a subtask that ignores interrupts delays the scope’s close().</>,
                ]}
              />
              <GoDeeper slug="java-virtual-threads">Virtual threads and structured concurrency</GoDeeper>
            </Section>

            <Section id="at-a-glance" title="The chain at a glance">
              <DataTable columns={["Step", "Since", "Fixed", "Still couldn’t"]} rows={CHAIN_ROWS} caption="Each step, what it fixed and what it left" />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              On Java 21+, start with plain blocking code on virtual threads, and use structured concurrency for a request’s parallel subtasks once
              you are on JDK 28 (or accept the preview). Keep a fixed pool or ForkJoin for CPU-bound work, and CompletableFuture for non-blocking
              libraries or older JDKs.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/java-concurrency/" className={link}>
                    Java Concurrency
                  </Link>
                  : once threads share state, <code>synchronized</code>, <code>volatile</code>, atomics, locks and concurrent collections.
                </>,
                <>
                  <Link href="/concepts/java-memory-model/" className={link}>
                    The Java Memory Model
                  </Link>
                  : what one thread is guaranteed to see of another’s writes; <code>Thread.start()</code> and <code>join()</code> create
                  happens-before edges.
                </>,
                <>
                  <Link href="/concepts/tomcat-threading/" className={link}>
                    Tomcat threading
                  </Link>
                  : thread-per-request in a real server, its worker pool, and what virtual threads change there.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ThreadsProvider>
    </ConceptPage>
  );
}
