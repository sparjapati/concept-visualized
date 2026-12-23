import type { Metadata } from "next";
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
import { DequeDemo } from "@/components/sims/java-fork-join/deque-demo";
import { ForkJoinSimView } from "@/components/sims/java-fork-join/fork-join-sim";
import { SplitTree } from "@/components/sims/java-fork-join/split-tree";
import { ForkJoinProvider, ShowMeForkJoin } from "@/components/sims/java-fork-join/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { PresetKey } from "@/lib/sim/java-fork-join";
import {
  API_TERMS,
  BLOCKER_CODE,
  COMMON_POOL_ROWS,
  COMMON_PROPS,
  CUSTOM_POOL_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  KITCHEN_ANALOGY,
  PARALLEL_LOSES,
  PITFALLS,
  RECURSIVE_TASK_CODE,
  STREAM_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "java-fork-join";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const JDK = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util";

function Show({ preset, children }: { preset: PresetKey; children: React.ReactNode }) {
  return <ShowMeForkJoin action={{ type: "preset", preset }}>{children}</ShowMeForkJoin>;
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

export default function ForkJoinPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ForkJoinProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ForkJoinSimView />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="What a thread pool can’t do with one big job">
              <p>
                A <To slug="java-thread-pools">ThreadPoolExecutor</To> is built for many independent tasks arriving from outside. Hand it one
                big CPU-bound job, say summing a million numbers on four cores, and three things go wrong:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It knows nothing about splitting.</strong> You cut the work into chunks yourself, up front, from one submitting
                    thread. Too few chunks and an uneven chunk leaves cores idle; too many and the submitter spends its time creating tasks.
                  </>,
                  <>
                    <strong>One shared queue.</strong> Every submit and every take goes through the same queue and its lock. With thousands of
                    small chunks, the threads queue for the lock instead of computing.
                  </>,
                  <>
                    <strong>A task that waits for its own subtasks holds its thread.</strong> Split recursively (submit the left half, compute
                    the right, call <code>get()</code> on the left) and each waiting task blocks a pool thread. Once every thread is waiting
                    on a subtask still in the queue, nothing can run: thread-starvation deadlock (see{" "}
                    <To slug="java-deadlock">deadlock and liveness</To>).
                  </>,
                ]}
              />
              <Row>
                <Show preset="deadlock">Show me: a recursive split deadlocks the pool</Show>
                <Show preset="static">A static split with uneven work</Show>
              </Row>
              <p>
                In the first, four pool threads each block in <code>get()</code> within about 30 µs of simulated time, with the halves they
                wait for still queued: the sim stops with a deadlock. In the second, the array is cut into one chunk per thread and some
                regions cost six times more per element (the orange ticks): the threads with cheap chunks finish early and sit idle (gaps
                in their timeline) while one grinds on, so four cores give about ×2.5.
              </p>
            </Section>

            <Section id="work-stealing" title="ForkJoinPool: a deque per worker, and work-stealing">
              <p>
                <code>ForkJoinPool</code> arrived in Java 7, from Doug Lea’s JSR 166 work, for exactly this shape of problem: a task
                that splits itself into subtasks, recursively. The{" "}
                <a href={`${JDK}/concurrent/ForkJoinPool.html`} {...ext}>
                  ForkJoinPool javadoc
                </a>{" "}
                (JDK 25) says it differs from other executors “mainly by virtue of employing <em>work-stealing</em>: all threads in the
                pool attempt to find and execute tasks submitted to the pool and/or created by other active tasks”.
              </p>
              <p>
                Each worker owns a double-ended queue. The implementation notes in the OpenJDK source (jdk-25+36) describe it as a deque
                supporting three operations: <strong>push</strong> and <strong>pop</strong>, called only by the owner, and{" "}
                <strong>poll</strong> (“aka steal”), called by other threads. Workers first process their own queue, then make
                “randomized FIFO steals of tasks in other queues”. So:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The owner works LIFO at the top.</strong> The task it forked last is the one it takes next: small, recent, and
                    still hot in its cache.
                  </>,
                  <>
                    <strong>Thieves take FIFO from the base.</strong> The oldest task there is the biggest piece, near the root of the
                    split tree, so one steal hands a thief a lot of work, and it then splits that piece on its own deque.
                  </>,
                  <>
                    <strong>Owner and thief work at opposite ends,</strong> so they rarely contend; a steal is a compare-and-set on one
                    slot, not a pool-wide lock.
                  </>,
                ]}
              />
              <DequeDemo />
              <p>
                Press Play in the sim: <code>pool.invoke(root)</code> on four workers. Watch w0 push halves onto its deque while w1, w2 and
                w3 wake and take from its base; the arrows mark each steal, and the strip under the tree shows who summed which part of
                the array. Only a handful of steals happen in a whole run: after the first few, every worker has its own big subtree.
              </p>
              <Row>
                <Show preset="uneven">Show me: uneven work balanced by stealing</Show>
              </Row>
              <p>
                Same uneven array, now as 128 leaves of about 7,800 elements. Workers that finish their cheap regions steal, or help,
                from the ones still working through the expensive band, and every timeline stays full: about ×3.6 against ×2.5 for the
                static split. Stealing balances at the granularity of tasks, so it needs leaves noticeably smaller than the uneven
                regions. (A ThreadPoolExecutor fed many small chunks also balances, since its queue hands work out on demand; switch the
                mode to compare. ForkJoin’s advantages are that the split happens in parallel, without a submitter, and that a task can
                wait for its subtasks without blocking a thread.)
              </p>
              <Analogy items={KITCHEN_ANALOGY} />
              <SubHeading>asyncMode: FIFO for tasks that are never joined</SubHeading>
              <p>
                The constructor’s <code>asyncMode</code> flag “establishes local first-in-first-out scheduling mode for forked tasks that
                are never joined”, which the javadoc says may suit “event-style asynchronous tasks” better than the default
                “locally stack-based” (LIFO) mode. Steals stay FIFO either way; only the owner’s order changes. Leave it{" "}
                <code>false</code> for divide and conquer. <code>Executors.newWorkStealingPool()</code> (Java 8) builds a ForkJoinPool
                with <code>asyncMode = true</code> and parallelism = available processors.
              </p>
            </Section>

            <Section id="recursive-task" title="RecursiveTask: fork one half, compute the other, join">
              <p>You describe the work as a task that either does it directly or splits itself:</p>
              <TermList items={API_TERMS} />
              <CodeBlock language="kotlin" caption="Summing an array with a RecursiveTask" code={RECURSIVE_TASK_CODE} />
              <p>
                The shape matters. Forking the left half and computing the right half <em>in place</em> means the current thread never
                sits idle and creates one queued task per split, not two. The{" "}
                <a href={`${JDK}/concurrent/ForkJoinTask.html`} {...ext}>
                  ForkJoinTask javadoc
                </a>{" "}
                adds that joins should be “performed innermost-first”: <code>a.fork(); b.fork(); b.join(); a.join();</code> is “likely
                to be substantially more efficient than joining a before b”.
              </p>
              <SplitTree />
              <SubHeading>Choosing the threshold</SubHeading>
              <p>
                The threshold decides how many tasks exist. Halve it and the number of tasks doubles. The javadoc’s “very rough rule of
                thumb”: a task should perform “more than 100 and less than 10000 basic computational steps”. Too big and some workers
                run out of work to steal; too small and “memory and internal task maintenance overhead may overwhelm processing”.
              </p>
              <Row>
                <Show preset="overhead">Show me: a 100-element threshold</Show>
              </Row>
              <p>
                A million elements with leaves of about 61 means 32,767 tasks. At an illustrative 100 ns of overhead per task against
                1 ns per element, the orange overhead dwarfs the summing, and four workers finish later than one plain loop (×0.85).
                Set the threshold back to 10,000 and it drops to 255 tasks and about ×3.6.
              </p>
            </Section>

            <Section id="join" title="join() doesn’t just wait">
              <p>
                In a ThreadPoolExecutor, <code>get()</code> parks the thread. A ForkJoin worker calling <code>join()</code> on an unfinished
                task tries to keep working, as the OpenJDK source’s implementation notes describe:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Still in its own deque?</strong> Take it back and run it (the common case: nobody stole it, it’s on top). The
                    sim’s caption says “pops it and runs it itself”.
                  </>,
                  <>
                    <strong>Stolen?</strong> <em>Help</em>: find the thread that stole it and run tasks from that thread’s queue that
                    belong to the stolen task, so the joiner “executes a task that would be on its own local deque if the to-be-joined
                    task had not been stolen”. Green arrows in the sim.
                  </>,
                  <>
                    <strong>Nothing to help with?</strong> Fall back to <em>compensation</em>: block, and possibly activate or create
                    another worker to keep the target parallelism. The javadoc promises adjustments only for joins and managed blocking:
                    “no such adjustments are guaranteed in the face of blocked I/O or other unmanaged synchronization”.
                  </>,
                ]}
              />
              <p>
                That is why a recursive split that deadlocks a fixed ThreadPoolExecutor runs fine in a ForkJoinPool of the same size.
                The sim models popping and helping, and lets a joiner with nothing to help with wait; it doesn’t model spare threads.
              </p>
              <SubHeading>ManagedBlocker for unavoidable blocking</SubHeading>
              <p>
                If a task must block on something other than a join, wrap it in a <code>ForkJoinPool.ManagedBlocker</code> and call{" "}
                <code>ForkJoinPool.managedBlock(blocker)</code>. In a ForkJoinPool this “possibly arranges for a spare thread to be
                activated if necessary to ensure sufficient parallelism” while the current thread blocks; outside one it just loops on{" "}
                <code>isReleasable()</code> and <code>block()</code>. Spare threads are capped (for the common pool,{" "}
                <code>maximumSpares</code>, default 256), so it’s a safety valve, not a way to run I/O on a ForkJoinPool.
              </p>
              <CodeBlock language="kotlin" caption="Waiting on a BlockingQueue inside a ForkJoin task" code={BLOCKER_CODE} />
            </Section>

            <Section id="common-pool" title="The common pool (Java 8): one pool for the whole JVM">
              <p>
                Java 8 added <code>ForkJoinPool.commonPool()</code>, a static pool “appropriate for most applications”, whose threads are
                slowly reclaimed when unused. Its size isn’t in the javadoc; in the OpenJDK source (jdk-25+36) the default parallelism is{" "}
                <code>availableProcessors() − 1</code>, at least 1. Like every ForkJoinPool worker its threads are daemon threads, and
                calling <code>shutdown()</code> on it has no effect. Shared by:
              </p>
              <DataTable columns={["User", "What runs there"]} rows={COMMON_POOL_ROWS} />
              <p>It is configured by system properties, read once when the pool is created:</p>
              <TermList items={COMMON_PROPS} />
              <Row>
                <Show preset="blocking">Show me: a blocking call in the common pool</Show>
              </Row>
              <p>
                The sim gives the common pool 3 workers (4 cores − 1) plus the calling thread. Another request has run a blocking HTTP call
                through <code>supplyAsync</code> with no executor, and two of the three workers are stuck in it (red). Your parallel stream
                gets one worker and the caller: about ×2 instead of ×3.8. Nothing in your stream changed; someone else’s code ate the
                capacity. That is the one-blocking-task-starves-everyone problem, and why I/O belongs on{" "}
                <To slug="java-completable-future">its own executor</To>.
              </p>
            </Section>

            <Section id="parallel-streams" title="Parallel streams (Java 8): ForkJoin without the boilerplate">
              <p>
                Writing a RecursiveTask for every loop is tedious and easy to get wrong, which is the limitation parallel streams
                addressed: call <code>.parallel()</code> or <code>parallelStream()</code> and the library does the splitting. The{" "}
                <a href={`${JDK}/stream/package-summary.html`} {...ext}>
                  java.util.stream docs
                </a>{" "}
                put it simply: “All streams operations can execute either in serial or in parallel”, and the mode set last applies to the
                whole pipeline.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The source splits through its Spliterator,</strong> “the parallel analogue of an Iterator”, whose{" "}
                    <code>trySplit()</code> hands off part of the data. An array’s splits are even halves with exact sizes; an
                    iterator-based one “will likely offer poor parallel performance” because it has “lost sizing information”.
                  </>,
                  <>
                    <strong>Each piece becomes a ForkJoin task.</strong> In OpenJDK’s <code>AbstractTask</code> a pipeline stops splitting
                    at <code>size ÷ (4 × parallelism)</code> elements: about four leaves per thread, “to allow load balancing”. You don’t
                    choose a threshold; in stream mode the sim shows the size the stream picks instead.
                  </>,
                  <>
                    <strong>The calling thread works too.</strong> It runs the root task (<code>invoke()</code> “commences performing this
                    task”), so cores − 1 pool workers plus the caller fill every core.
                  </>,
                  <>
                    <strong>Completion is counted, not joined:</strong> stream tasks are <code>CountedCompleter</code>s, so the last child
                    to finish completes its parent, and no worker waits in <code>join()</code>.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="Parallel streams from Kotlin (Java interop)" code={STREAM_CODE} />
              <SubHeading>When a parallel stream loses</SubHeading>
              <TermList items={PARALLEL_LOSES} />
              <Row>
                <Show preset="small">Show me: a small input in a parallel stream</Show>
              </Row>
              <p>
                A thousand elements: the loop takes about 1 µs. The stream splits into 16 leaves of 62, forks 15 tasks, and wakes a worker,
                which takes 5 µs (illustrative) to start; by then the caller has done everything alone, plus the overhead: about 4 µs, ×0.24.
                The source for the threshold above is Doug Lea’s{" "}
                <a href="https://gee.cs.oswego.edu/dl/html/StreamParallelGuidance.html" {...ext}>
                  When to use parallel streams
                </a>{" "}
                (draft, 2014): “check that N*Q is at least 10000 … if feeling cowardly, add another zero or two”.
              </p>
              <SubHeading>Running a stream in your own pool</SubHeading>
              <CodeBlock language="kotlin" caption="Implementation-dependent, works in OpenJDK" code={CUSTOM_POOL_CODE} />
              <p>
                The <code>fork()</code> javadoc says a task forked from inside a ForkJoinPool runs in that pool, and in OpenJDK a parallel
                stream started from a worker thread forks there, so this keeps heavy streams off the common pool. But no specification
                promises that streams use the caller’s pool, so treat it as a known trick that could change, and prefer a RecursiveTask
                or your own executor when isolation really matters.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="limits" title="What ForkJoin can’t do, and what comes next">
            <ProsCons
              prosLabel="What ForkJoin fixed"
              consLabel="What it still can’t do"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    "Recursive splitting without a submitter thread",
                    "No pool-wide queue lock: per-worker deques",
                    "Idle cores steal big pieces; uneven work balances",
                    "join() helps instead of blocking, so recursion can’t starve the pool",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "Built for CPU-bound work: a thread waiting on I/O computes nothing",
                    "Blocking and locks get no help unless wrapped in a ManagedBlocker",
                    "The common pool is shared JVM-wide, cores − 1 threads",
                    "Overhead and splitting quality decide whether it wins at all",
                  ]}
                />
              }
            />
            <p>
              ForkJoin makes a few threads compute a lot. It does nothing for the other common case: thousands of tasks that each spend
              most of their time waiting on a network or a disk. Pool threads blocked there are capacity gone. That is what{" "}
              <To slug="java-virtual-threads">virtual threads</To> (Java 21) are for: millions of cheap threads that unmount from their
              carrier while they wait.
            </p>
            <Callout>
              A nice connection, from{" "}
              <a href="https://openjdk.org/jeps/444" {...ext}>
                JEP 444
              </a>
              : “The JDK’s virtual thread scheduler is a work-stealing ForkJoinPool that operates in FIFO mode.” Its parallelism defaults
              to the number of available processors (system property <code>jdk.virtualThreadScheduler.parallelism</code>), and it “is
              distinct from the common pool which is used, for example, in the implementation of parallel streams, and which operates in
              LIFO mode”. Work-stealing schedules the carriers; your code just blocks.
            </Callout>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: loop, parallel stream, ForkJoin, pool or virtual threads">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Start with the plain loop. Reach for a parallel stream only when the work is CPU-bound, large, independent and over a
              source that splits well, and you have measured a gain. Write a RecursiveTask when the problem is naturally recursive or
              you need your own pool and threshold. For I/O, use virtual threads or a dedicated executor, never the common pool.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
            <p>
              Shared mutable state in a lambda is the same data race as anywhere else: see{" "}
              <To slug="java-concurrency">Java concurrency</To> for why unsynchronised writes from several threads lose updates.
            </p>
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="next" title="Next">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <To slug="java-threadlocal">ThreadLocal</To>: per-thread state, and why it surprises you on pooled and ForkJoin
                  threads (in OpenJDK the common pool’s default workers clear ThreadLocals between top-level tasks).
                </>,
                <>
                  <To slug="java-virtual-threads">Virtual threads and structured concurrency</To>: plain blocking code at a scale no
                  pool of platform threads can reach.
                </>,
              ]}
            />
          </Section>
        </div>
      </ForkJoinProvider>
    </ConceptPage>
  );
}
