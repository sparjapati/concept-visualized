import type { Metadata } from "next";
import { ConceptLink } from "@/components/concept/concept-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { PoolSimView } from "@/components/sims/java-thread-pools/pool-sim";
import { ScheduleTimeline } from "@/components/sims/java-thread-pools/schedule-timeline";
import { SizingCalculator } from "@/components/sims/java-thread-pools/sizing-calculator";
import { PoolProvider, ShowMePool } from "@/components/sims/java-thread-pools/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { PresetKey } from "@/lib/sim/java-thread-pools";
import {
  CONSTRUCTOR_TERMS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EXCEPTION_CODE,
  FACTORY_ROWS,
  LIFECYCLE_TERMS,
  PITFALLS,
  POLICY_TERMS,
  POOL_ANALOGY,
  POOL_CODE,
  QUEUE_ROWS,
  SCHEDULED_CODE,
  SCHEDULE_ROWS,
  SHUTDOWN_CODE,
  SPRING_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "java-thread-pools";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const JDK = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent";

function Show({ preset, children }: { preset: PresetKey; children: React.ReactNode }) {
  return <ShowMePool action={{ type: "preset", preset }}>{children}</ShowMePool>;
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

const EXECUTE_STEPS = [
  { label: "1. threads < core?", detail: "start a new thread for it" },
  { label: "2. queue.offer()", detail: "accepted: it waits (or an idle thread takes it)" },
  { label: "3. threads < max?", detail: "start a new thread for THIS task", tone: "side" as const },
  { label: "4. reject", detail: "RejectedExecutionHandler", tone: "failure" as const },
];

export default function ThreadPoolsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <PoolProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PoolSimView />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why-pools" title="Why a pool: what a thread per task can’t do">
              <p>
                The <To slug="java-threads">previous step</To> started a <code>new Thread</code> for each task. That works for a handful,
                and breaks under load in three ways:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Creation cost on every task.</strong> Each platform thread is an OS thread with its own stack, created and torn
                    down for work that may take a millisecond.
                  </>,
                  <>
                    <strong>No bound.</strong> A traffic spike means a spike in threads, until memory or the OS limit runs out, and long
                    before that the CPU spends its time switching between them.
                  </>,
                  <>
                    <strong>No reuse and no control.</strong> Nothing decides what happens to the thousandth task when the machine is busy:
                    it just gets another thread.
                  </>,
                ]}
              />
              <p>
                A <strong>thread pool</strong> fixes all three: a set of long-lived worker threads loops, taking tasks from a queue and
                running them. Submitting a task only puts it on the queue; the pool decides when, and on which thread, it runs. That
                queue is a <code>BlockingQueue</code> (see <To slug="java-thread-coordination">thread coordination</To>): idle workers
                block on <code>take()</code> until a task arrives. Java 5’s <code>ExecutorService</code> made this the standard way to
                run concurrent work (the <To slug="java-multithreading">multithreading overview</To> places it in the chain), and{" "}
                <code>ThreadPoolExecutor</code> is the class behind nearly every pool in <code>java.util.concurrent</code>.
              </p>
              <Analogy items={POOL_ANALOGY} />
            </Section>

            <Section id="parameters" title="The six constructor parameters">
              <p>
                The{" "}
                <a href={`${JDK}/ThreadPoolExecutor.html`} {...ext}>
                  ThreadPoolExecutor javadoc
                </a>{" "}
                (JDK 25) is the source for the rules on this page. Its fullest constructor takes:
              </p>
              <TermList items={CONSTRUCTOR_TERMS} />
              <p>
                The constructor throws <code>IllegalArgumentException</code> if core is negative, max is not positive or max is less
                than core; the sim’s sliders keep to the same rule.
              </p>
            </Section>

            <Section id="execute" title="What execute() does with each task">
              <p>Every task goes through the same four checks, in this order:</p>
              <FlowChain steps={EXECUTE_STEPS} label="ThreadPoolExecutor.execute() decision order" />
              <p>
                Press Play in the sim: core 2, max 4, a bounded queue of 4, a task every 250 ms that each run 750 ms. Two threads can
                finish 2.67 tasks a second against 4 arriving, so the queue fills, and only then does a third thread start. Three
                things surprise most people:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Below core, a new thread starts even when another is idle.</strong> Core threads are created lazily, one per
                    task, not reused until there are <code>corePoolSize</code> of them (unless you call{" "}
                    <code>prestartAllCoreThreads()</code>).
                  </>,
                  <>
                    <strong>The pool grows only when the queue is full.</strong> It prefers queuing to adding threads. With an unbounded
                    queue the queue is never full, so <em>no more than core threads are ever created</em>, and the javadoc says outright
                    that maximumPoolSize then has no effect.
                  </>,
                  <>
                    <strong>A thread started in step 3 runs the new task</strong>, not the one at the head of the queue, so the newest
                    task overtakes those that waited.
                  </>,
                ]}
              />
              <Row>
                <Show preset="unbounded">Show me: an unbounded queue, max 8</Show>
              </Row>
              <p>
                Core 2, max 8, an unbounded <code>LinkedBlockingQueue</code>, and a burst of 25 tasks. The pool line in the chart never
                leaves 2; the queue climbs past 20, and the last task of each burst finishes almost 7 s after it arrived. The six extra threads you asked for
                are never started.
              </p>
            </Section>

            <Section id="queues" title="Choosing the work queue">
              <DataTable columns={["Queue", "What execute() sees", "Consequence"]} rows={QUEUE_ROWS} />
              <Row>
                <Show preset="cached">Show me: a cached pool under slow I/O</Show>
              </Row>
              <p>
                A cached pool (core 0, max unbounded, <code>SynchronousQueue</code>) with tasks that each wait 3 s on I/O, one every
                100 ms: every task finds no idle thread, so each gets a new one until 30 threads exist, the number Little’s law predicts
                (10 per second × 3 s). Make the tasks slower or more frequent and it simply keeps growing. The real pool keeps idle
                threads for 60 s; the sim uses 2 s so you can watch them die.
              </p>
              <SubHeading>What the Executors factories build</SubHeading>
              <p>
                The{" "}
                <a href={`${JDK}/Executors.html`} {...ext}>
                  Executors
                </a>{" "}
                convenience methods are preset combinations of the same parameters:
              </p>
              <DataTable columns={["Factory", "Threads", "Queue", "Note"]} rows={FACTORY_ROWS} />
            </Section>

            <Section id="rejection" title="Rejection policies">
              <p>
                A task is rejected when the pool has been shut down, or when both the queue and the thread count are bounded and full.
                Then <code>execute()</code> hands it to the <code>RejectedExecutionHandler</code>. Four come with the JDK:
              </p>
              <TermList items={POLICY_TERMS} />
              <Row>
                <Show preset="abortBurst">Show me: AbortPolicy and a burst</Show>
                <Show preset="callerRuns">CallerRunsPolicy under overload</Show>
              </Row>
              <p>
                With core 2, max 4 and a queue of 4, a burst of 25 tasks in one second overflows: about half are rejected with{" "}
                <code>RejectedExecutionException</code>. Under the slow I/O load, CallerRunsPolicy never rejects anything; instead the
                submitter keeps running tasks itself (the green box), falls further behind schedule, and the arrival rate the pool sees
                drops to what it can handle. That is back-pressure: in a server, the request thread that submitted the work slows down,
                and so does whatever is calling it. Switch the policy picker to <code>DiscardPolicy</code> or{" "}
                <code>DiscardOldestPolicy</code> to compare.
              </p>
            </Section>

            <Section id="threads" title="Keep-alive, core time-outs and thread names">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>keepAliveTime</strong> applies to threads above core: one idle for longer exits. The orange bar under an idle
                    thread in the sim is its remaining keep-alive. <code>Long.MAX_VALUE</code> nanoseconds disables it.
                  </>,
                  <>
                    <strong>allowCoreThreadTimeOut(true)</strong> (Java 6) applies the same time-out to core threads, so an idle pool
                    can shrink to zero. The keep-alive must be greater than zero.
                  </>,
                  <>
                    <strong>prestartAllCoreThreads()</strong> starts every core thread now, idle, instead of one per task. The javadoc
                    suggests it if you construct the pool with a queue that already holds tasks.
                  </>,
                  <>
                    <strong>A ThreadFactory</strong> decides each thread’s name, daemon status and priority. The default names them{" "}
                    <code>pool-N-thread-M</code>, which says nothing in a thread dump; name them after their job.
                  </>,
                ]}
              />
              <SubHeading>Where exceptions go: execute() vs submit()</SubHeading>
              <CodeBlock language="kotlin" caption="The same failure, two fates" code={EXCEPTION_CODE} />
              <p>
                The javadoc of <code>afterExecute</code> spells out the difference: tasks wrapped in a <code>FutureTask</code>, “either
                explicitly or via methods such as <code>submit</code>”, catch and keep their exceptions, so they don’t terminate the
                thread and aren’t passed to <code>afterExecute</code>. With <code>execute()</code> the exception escapes, the worker
                thread dies, and the pool replaces it.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="lifecycle" title="Shutting a pool down">
            <p>
              The default thread factory makes <strong>non-daemon</strong> threads, and a pool’s idle core threads wait for work for ever.
              The JVM doesn’t exit while a non-daemon thread is alive, so a <code>main</code> that forgets to shut its pool down never
              ends.
            </p>
            <TermList items={LIFECYCLE_TERMS} />
            <CodeBlock language="kotlin" caption="Graceful shutdown, and close() on Java 19+" code={SHUTDOWN_CODE} />
          </Section>

          <Section id="sizing" title="How many threads?">
            <p>
              There is no single right number, but there is a right way to start. Any numbers here are illustrative; measure your own
              wait and compute times and load-test.
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>CPU-bound work: about the number of cores</strong> (<code>Runtime.getRuntime().availableProcessors()</code>
                  ), give or take one. Each extra runnable thread only competes for the same cores.
                </>,
                <>
                  <strong>Blocking I/O: more threads than cores</strong>, because a waiting thread uses no CPU. Brian Goetz et al.,{" "}
                  <em>Java Concurrency in Practice</em> (2006), §8.2, give{" "}
                  <code>N_threads = N_cpu × U_cpu × (1 + W/C)</code>: cores × target CPU utilisation (0 to 1) × (1 + wait time ÷
                  compute time). A task that waits 90 ms for every 10 ms of CPU needs 10 threads per core to keep the cores busy.
                </>,
                <>
                  <strong>Little’s law</strong>, <code>L = λ × W</code>, gives the concurrency the load needs: 200 tasks a second
                  that each take 50 ms means 10 in flight on average. Fewer threads and the rest wait in the queue; if the arrival rate
                  stays above what the threads finish, the queue grows without limit.
                </>,
                <>
                  <strong>The pool is rarely the only limit.</strong> 200 threads calling a database with a 20-connection pool means
                  180 threads waiting for a connection. Size against the scarcest resource downstream.
                </>,
              ]}
            />
            <SizingCalculator />
            <SubHeading>Separate pools per workload: bulkheads</SubHeading>
            <p>
              Put slow I/O and quick CPU work in the same pool and, when the slow dependency stalls, its tasks take every thread while
              the quick tasks queue behind them. One pool per workload (or per slow dependency) contains the damage, like the
              watertight compartments in a ship’s hull: a stalled payment API can exhaust only the payment pool. This is the same
              bulkhead idea as the <To slug="circuit-breaker">circuit breaker</To> page’s, and it’s why a web server keeps its request
              workers apart from your background executors (see <To slug="tomcat-threading">Tomcat’s threading</To>).
            </p>
          </Section>

          <Section id="scheduled" title="Scheduled pools: fixed rate vs fixed delay">
            <p>
              <code>ScheduledThreadPoolExecutor</code> (from <code>Executors.newScheduledThreadPool(n)</code>) runs tasks after a
              delay or periodically. Its{" "}
              <a href={`${JDK}/ScheduledThreadPoolExecutor.html`} {...ext}>
                javadoc
              </a>{" "}
              says it acts as a fixed-size pool of <code>corePoolSize</code> threads with an unbounded queue, so changing{" "}
              <code>maximumPoolSize</code> has no useful effect, and that core size 0 or <code>allowCoreThreadTimeOut</code> are
              almost never a good idea.
            </p>
            <DataTable columns={["Method", "When the next run starts", "If a run takes longer than the period"]} rows={SCHEDULE_ROWS} />
            <ScheduleTimeline />
            <Callout tone="failure">
              From the{" "}
              <a href={`${JDK}/ScheduledExecutorService.html`} {...ext}>
                ScheduledExecutorService javadoc
              </a>
              : if any run throws, “subsequent executions are suppressed”. The exception is kept in the returned future, which
              nobody usually reads, so the job just stops, with nothing in the log. Catch everything inside a periodic task.
            </Callout>
            <CodeBlock language="kotlin" caption="A periodic task that survives a failure" code={SCHEDULED_CODE} />
            <p>
              Cancelled tasks stay in the queue until their delay passes unless you call <code>setRemoveOnCancelPolicy(true)</code>{" "}
              (default <code>false</code>). For how a scheduler sleeps until the next deadline instead of polling, see{" "}
              <To slug="scheduler-internals">scheduler internals</To>; for what Spring’s <code>@Scheduled</code> and{" "}
              <code>@Async</code> do with failures, see <To slug="spring-execution-contexts">Spring execution contexts</To>.
            </p>
          </Section>

          <Section id="limits" title="What a pool still can’t do">
            <ProsCons
              prosLabel="What the pool fixed"
              consLabel="What it still costs"
              pros={
                <BulletList
                  spacing="tight"
                  items={["Threads are reused, not created per task", "A cap on concurrency", "A queue and a policy decide what happens under overload", "One place to name, monitor and shut down threads"]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "A thread blocked on I/O is still held: throughput ≤ pool size ÷ wait time",
                    "Runnable returns nothing; Future.get() blocks the caller",
                    "Sizing and queue tuning are guesswork until measured",
                    "Tasks waiting on tasks in the same pool can deadlock it",
                  ]}
                />
              }
            />
            <p>
              The first limit is the big one. Load the sim with slow I/O: each thread spends 3 s waiting and almost no time computing,
              yet the pool is “full” at 4 threads. Raising the pool to thousands of platform threads costs memory and scheduling. The
              next pages take two ways out:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <To slug="java-completable-future">CompletableFuture</To>: chain what happens when a result arrives, so the caller
                  doesn’t block on <code>get()</code>. With non-blocking I/O clients, no thread waits at all.
                </>,
                <>
                  <To slug="java-virtual-threads">Virtual threads</To> (Java 21): keep plain blocking code, and the JVM unmounts a
                  waiting virtual thread from its carrier. They are cheap, so <strong>don’t pool them</strong>: use{" "}
                  <code>Executors.newVirtualThreadPerTaskExecutor()</code>, and cap a scarce resource with a{" "}
                  <code>Semaphore</code> instead.
                </>,
                <>
                  For CPU-bound divide-and-conquer, <To slug="java-fork-join">ForkJoinPool</To> is a different kind of pool: each
                  worker has its own deque and idle workers steal tasks from busy ones.
                </>,
              ]}
            />
            <p>
              The last limit is a liveness bug: if every pool thread is blocked on a <code>Future</code> whose task is still queued
              in the same pool, nothing can run again. That is thread-starvation deadlock, covered with its relatives in{" "}
              <To slug="java-deadlock">deadlock and liveness</To>.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which executor">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              For a production service on platform threads, the default answer is a bounded custom <code>ThreadPoolExecutor</code>{" "}
              per workload, with named threads and a deliberate policy. On Java 21+, blocking I/O fan-out usually goes to virtual
              threads instead, with CPU work kept on a pool the size of the machine.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="Code">
            <SubHeading>A production-shaped pool, in Kotlin</SubHeading>
            <CodeBlock language="kotlin" caption="Bounded queue, named threads, CallerRunsPolicy" code={POOL_CODE} />
            <SubHeading>Spring’s ThreadPoolTaskExecutor</SubHeading>
            <p>
              Spring wraps a <code>ThreadPoolExecutor</code> in{" "}
              <a href="https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/scheduling/concurrent/ThreadPoolTaskExecutor.html" {...ext}>
                ThreadPoolTaskExecutor
              </a>
              . Checked against Spring Framework 7.1: its defaults are core 1, max <code>Integer.MAX_VALUE</code> and queue
              capacity <code>Integer.MAX_VALUE</code>, which the javadoc calls “roughly equivalent to{" "}
              <code>Executors.newSingleThreadExecutor()</code>”, so setting only the max pool size changes nothing. A positive
              capacity gives a <code>LinkedBlockingQueue</code>, 0 a <code>SynchronousQueue</code>; keep-alive defaults to 60 s.
            </p>
            <CodeBlock language="kotlin" caption="Fragment: a @Bean in a @Configuration class" code={SPRING_CODE} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
            <p>
              Two of these have their own pages: why ThreadLocal values leak between pooled tasks and how to clean them up is in{" "}
              <To slug="java-threadlocal">ThreadLocal</To>, and thread-starvation deadlock is in{" "}
              <To slug="java-deadlock">deadlock and liveness</To>.
            </p>
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </PoolProvider>
    </ConceptPage>
  );
}
