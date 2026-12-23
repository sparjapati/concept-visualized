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
import { ComposeDiagram } from "@/components/sims/java-completable-future/compose-diagram";
import { ExceptionSteps } from "@/components/sims/java-completable-future/exception-steps";
import { PipelineSimView } from "@/components/sims/java-completable-future/pipeline-sim";
import { CfSimProvider, ShowMeCf } from "@/components/sims/java-completable-future/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { PresetKey } from "@/lib/sim/java-completable-future";
import {
  ALLOF_CODE,
  BRIDGE_CODE,
  CF_ANALOGY,
  CF_CODE,
  COMPOSE_ROWS,
  COROUTINE_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EXCEPTION_TERMS,
  EXECUTOR_CODE,
  FUTURE_CODE,
  FUTURE_TERMS,
  HANDLE_CODE,
  INVOKE_CODE,
  PITFALLS,
  RESULT_BY_HAND_CODE,
  TAKEAWAYS,
  THREAD_ROWS,
  TIMEOUT_CODE,
  VIRTUAL_CODE,
} from "./content";

const SLUG = "java-completable-future";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const JDK = "https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent";
const SRC = "https://github.com/openjdk/jdk/blob";

function Show({ preset, children }: { preset: PresetKey; children: React.ReactNode }) {
  return <ShowMeCf action={{ type: "preset", preset }}>{children}</ShowMeCf>;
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

export default function CompletableFuturePage() {
  return (
    <ConceptPage slug={SLUG}>
      <CfSimProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PipelineSimView />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="no-result" title="What a pool’s Runnable couldn’t hand back">
              <p>
                <To slug="java-thread-pools">Thread pools</To> fixed the cost of a thread per task, but the task they run is a{" "}
                <code>Runnable</code>: <code>run()</code> returns nothing and can’t throw a checked exception. To get a value back you
                share state with the task and coordinate by hand:
              </p>
              <CodeBlock language="kotlin" caption="A result by hand: shared state plus a latch" code={RESULT_BY_HAND_CODE} />
              <p>
                That is a shared variable that has to be safely published (see <To slug="java-concurrency">shared state</To>), a latch
                from <To slug="java-thread-coordination">thread coordination</To>, and no way for the task’s failure to reach the caller.
                Every call site writes it again.
              </p>
            </Section>

            <Section id="future" title="Callable and Future (Java 5)">
              <p>
                <code>Callable&lt;V&gt;</code> is a task that returns a <code>V</code> and may throw. <code>ExecutorService.submit()</code>{" "}
                takes one and immediately returns a{" "}
                <a href={`${JDK}/Future.html`} {...ext}>
                  Future
                </a>
                : a handle to a result that doesn’t exist yet. A failure inside the task is caught and kept, then rethrown from{" "}
                <code>get()</code> as an <code>ExecutionException</code> whose cause is the original exception.
              </p>
              <CodeBlock language="kotlin" caption="Submit, wait with a timeout, unwrap the cause" code={FUTURE_CODE} />
              <TermList items={FUTURE_TERMS} />
              <Row>
                <Show preset="sequential">Show me: sequential calls</Show>
                <Show preset="future">Futures + get()</Show>
              </Row>
              <p>
                In the sim, sequential calls take 770 ms. With Futures, orders and prices overlap and the request takes 570 ms, but the
                grey bars show the request thread blocked in <code>get()</code> for 550 ms of it: pool threads make the calls while
                the request thread just waits. The fixed pool starts a new thread for each of the three tasks, because a{" "}
                <code>ThreadPoolExecutor</code> below its core size never reuses an idle one.
              </p>
            </Section>

            <Section id="future-limits" title="What Future can’t do">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>get() blocks the caller.</strong> The only way to use the result is to wait for it on some thread.
                  </>,
                  <>
                    <strong>No completion callback.</strong> You can’t say “when this is done, do that”; you can only poll{" "}
                    <code>isDone()</code> or block.
                  </>,
                  <>
                    <strong>No composition.</strong> “Fetch the user, then that user’s orders” means blocking on the first before
                    submitting the second, and fan-in means one blocking <code>get()</code> per future, in an order you pick in
                    advance.
                  </>,
                  <>
                    <strong>No manual completion.</strong> Only the executor running the task can complete it, so a callback-based
                    client can’t hand you a <code>Future</code> you complete yourself.
                  </>,
                ]}
              />
              <Row>
                <Show preset="futureFail">Show me: orders fails</Show>
              </Row>
              <p>
                When orders fails, <code>get(orders)</code> throws at 400 ms, but prices keeps running on its thread until 550 ms
                (the faded bar): nobody reads its result and nothing cancels it unless you write that code.
              </p>
              <SubHeading>The pre-Java-8 workaround: invokeAll and invokeAny</SubHeading>
              <CodeBlock language="kotlin" caption="Batch helpers on ExecutorService" code={INVOKE_CODE} />
              <p>
                From the{" "}
                <a href={`${JDK}/ExecutorService.html`} {...ext}>
                  ExecutorService javadoc
                </a>
                : <code>invokeAll</code> returns when all tasks are complete (normally or not) or the timeout passes, cancelling the
                unfinished ones; <code>invokeAny</code> returns the first <em>successful</em> result and cancels the rest. Both still
                block the caller, neither lets one task feed the next, and <code>invokeAll</code> has no fail-fast. An{" "}
                <code>ExecutorCompletionService</code> hands you futures in completion order, but you still block on{" "}
                <code>take()</code>.
              </p>
            </Section>

            <Section id="completable-future" title="CompletableFuture (Java 8): say what happens next">
              <p>
                <a href={`${JDK}/CompletableFuture.html`} {...ext}>
                  CompletableFuture
                </a>{" "}
                implements both <code>Future</code> and{" "}
                <a href={`${JDK}/CompletionStage.html`} {...ext}>
                  CompletionStage
                </a>
                . Instead of waiting for a value you attach what to do with it, and each step runs when the one before completes.{" "}
                <code>supplyAsync(supplier)</code> starts a task that returns a value; <code>runAsync(runnable)</code> one that
                doesn’t.
              </p>
              <Analogy items={CF_ANALOGY} />
              <CodeBlock language="kotlin" caption="The sim’s request as a pipeline" code={CF_CODE} />
              <Row>
                <Show preset="cf">Show me: the pipeline</Show>
              </Row>
              <p>
                Same 570 ms, but the request thread builds the pipeline and returns at once: caller blocked 0 ms. Nothing waits in{" "}
                <code>get()</code>; the pool threads only work while a call is in flight.
              </p>
              <SubHeading>map, flatMap, zip</SubHeading>
              <DataTable columns={["Method", "Like", "Function", "Use it for"]} rows={COMPOSE_ROWS} />
              <ComposeDiagram />
              <CodeBlock language="kotlin" caption="allOf returns CompletableFuture<Void>: join each one afterwards" code={ALLOF_CODE} />
            </Section>

            <Section id="which-thread" title="Which thread runs each stage">
              <p>The class javadoc spells it out, and it’s the most common surprise:</p>
              <DataTable columns={["You write", "Runs on"]} rows={THREAD_ROWS} />
              <p>
                “Actions supplied for dependent completions of non-async methods may be performed by the thread that completes the
                current CompletableFuture, or by any other caller of a completion method.” In the sim the combine step runs on
                whichever pool thread finished last (io-3, the one that ran prices). If the stage before is already complete when you
                attach a non-async stage, the{" "}
                <a href={`${SRC}/jdk-25%2B36/src/java.base/share/classes/java/util/concurrent/CompletableFuture.java`} {...ext}>
                  source
                </a>{" "}
                runs it immediately on the thread doing the attaching, which may be your request thread.
              </p>
              <Row>
                <Show preset="hangTimeout">Show me: a stage on the timer thread</Show>
              </Row>
              <p>
                When a timeout completes a future, the stages attached without <code>Async</code> run on the thread that fired the
                timeout: the combine step lands on the <strong>timer</strong> lane. Cheap work there is fine; slow work delays every
                other timeout, so hand it on with <code>thenApplyAsync(fn, executor)</code>.
              </p>
            </Section>

            <Section id="exceptions" title="Exceptions: skipped stages and CompletionException">
              <p>
                From the CompletionStage javadoc: if a stage’s computation throws, “all dependent stages requiring its completion
                complete exceptionally as well, with a CompletionException holding the exception as its cause.” Three methods let you
                react:
              </p>
              <TermList items={EXCEPTION_TERMS} />
              <ExceptionSteps />
              <p>
                <code>join()</code> throws that unchecked <code>CompletionException</code>; <code>get()</code> unwraps it and throws
                a checked <code>ExecutionException</code> with the same cause. Java code must catch the checked ones, which is why
                Java pipelines tend to use <code>join()</code>; in Kotlin both compile without a try/catch.
              </p>
              <CodeBlock language="kotlin" caption="Log, unwrap, recover only from what you expect" code={HANDLE_CODE} />
              <Row>
                <Show preset="cfUserFail">Show me: user fails</Show>
                <Show preset="cfFail">orders fails</Show>
                <Show preset="fallback">orders fails, with a fallback</Show>
              </Row>
              <p>
                If user fails, thenCompose’s function never runs: orders, prices and the combine step are all skipped, and the
                pipeline fails at 100 ms. If orders fails, the result fails only at 550 ms: <code>thenCombine</code> fires when{" "}
                <em>both</em> inputs are complete, even if one has already failed (the same holds for <code>allOf</code>), so a failure
                doesn’t make it fail fast. With a fallback, <code>exceptionally</code> turns the orders failure into an empty list and
                the request finishes at 570 ms, degraded.
              </p>
            </Section>

            <Section id="manual" title="Completing one yourself: bridging callback APIs">
              <p>
                Unlike a <code>Future</code>, anyone holding a <code>CompletableFuture</code> can complete it:{" "}
                <code>complete(value)</code> and <code>completeExceptionally(ex)</code> return false if it was already completed. That
                makes it the adapter between a callback API and a pipeline. <code>completedFuture(v)</code> and{" "}
                <code>failedFuture(ex)</code> (Java 9) make ready-made ones for tests and short-circuits.
              </p>
              <CodeBlock language="kotlin" caption="A listener-style client as a CompletableFuture" code={BRIDGE_CODE} />
            </Section>

            <Section id="timeouts" title="Timeouts, cancellation, join() and get()">
              <CodeBlock language="kotlin" caption="Java 9 timeouts" code={TIMEOUT_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>orTimeout</strong> completes the future with <code>TimeoutException</code>;{" "}
                    <strong>completeOnTimeout</strong> completes it with a value. Both since Java 9, and the clock starts when you call
                    them, so time spent queued counts.
                  </>,
                  <>
                    <strong>They complete the future, not the task.</strong> A hung supplier keeps its thread. A task still in the
                    queue is skipped when a thread finally takes it, because <code>supplyAsync</code>’s task checks whether its future
                    is already complete.
                  </>,
                  <>
                    <strong>cancel(true) doesn’t interrupt.</strong> The javadoc: <em>mayInterruptIfRunning</em> “has no effect in
                    this implementation because interrupts are not used to control processing”. <code>cancel</code> is just{" "}
                    <code>completeExceptionally(CancellationException())</code>.
                  </>,
                ]}
              />
              <Row>
                <Show preset="hang">Show me: prices hangs</Show>
                <Show preset="hangTimeout">with orTimeout</Show>
                <Show preset="futureTimeout">Future get(1 s)</Show>
              </Row>
              <p>
                With no timeout the pipeline never completes, and the stuck-threads tile stays at 1. With <code>orTimeout</code> the
                request answers at 1,320 ms with last-known prices (1 s after the prices future was created at 300 ms), yet io-3 is
                still held. A Future’s <code>get(1, SECONDS)</code> starts counting only when it is called, after orders returns at 500
                ms, so it answers later, at 1,520 ms. Switch the style to sequential: there the timeout belongs to the HTTP client
                itself, which ends the call and frees the thread, the one place a timeout stops the work.
              </p>
            </Section>

            <Section id="default-executor" title="The default executor and the common-pool trap">
              <p>
                Every <code>*Async</code> method without an executor argument, and every delay, uses{" "}
                <a href={`${JDK}/ForkJoinPool.html#commonPool()`} {...ext}>
                  ForkJoinPool.commonPool()
                </a>
                : one pool for the whole JVM, whose parallelism defaults to the number of processors minus one (at least 1). Parallel
                streams use it too (see <To slug="java-fork-join">ForkJoin and parallel streams</To>). It is sized for CPU work; a
                blocking call parks one of its few workers for the whole wait.
              </p>
              <Row>
                <Show preset="starve">Show me: 8 requests on the common pool</Show>
                <Show preset="dedicated">on a dedicated pool</Show>
                <Show preset="starveHang">common pool + a hang</Show>
              </Row>
              <p>
                Eight requests on a 3-thread common pool: tasks wait up to about a second in the queue, the slowest request takes about
                2 s instead of 570 ms, and a parallel stream someone else starts at 600 ms takes 715 ms instead of 40. On a dedicated
                16-thread pool every request takes 570 ms and the stream is untouched. Add a hang and three hung calls take every
                common-pool worker for good: the requests still answer, via timeouts and fallbacks, but the parallel stream never
                finishes.
              </p>
              <Callout tone="side">
                <strong>Changed in JDK 25.</strong> Up to JDK 24, if the common pool’s parallelism was below 2 (for example on a
                1- or 2-CPU container), CompletableFuture didn’t use it and started a new thread for every async task (
                <a href={`${SRC}/jdk-24%2B36/src/java.base/share/classes/java/util/concurrent/CompletableFuture.java`} {...ext}>
                  ThreadPerTaskExecutor
                </a>
                ). From JDK 25 the default is always the common pool (
                <a href={`${SRC}/jdk-25%2B36/src/java.base/share/classes/java/util/concurrent/ForkJoinPool.java`} {...ext}>
                  asyncCommonPool()
                </a>
                , which raises a parallelism of 0 to 2), so on a 2-CPU box all default async work now shares one worker. JDK 25 also
                moved timeouts from a dedicated CompletableFutureDelayScheduler thread to the common pool’s own delay scheduler.
              </Callout>
              <CodeBlock language="kotlin" caption="Pass your own executor for anything that blocks" code={EXECUTOR_CODE} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="limits" title="What CompletableFuture still can’t do">
            <ProsCons
              prosLabel="What it fixed"
              consLabel="What it still costs"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    "No blocking get() between steps",
                    "Callbacks, composition and fan-in (thenCompose, thenCombine, allOf)",
                    "Errors as values: exceptionally, handle, timeouts",
                    "Complete it yourself to wrap any async API",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "Callback style: no ordinary loops or try/catch across stages",
                    "Stack traces show pool threads, not the code that built the chain",
                    "ThreadLocal context (MDC, security, transactions) doesn’t follow the stages",
                    "A blocking stage still holds a platform thread",
                    "No cancellation of siblings: cancel() doesn’t interrupt",
                  ]}
                />
              }
            />
            <p>
              Each stage may run on a different thread, so anything kept in a <code>ThreadLocal</code> on the request thread, a
              logging MDC, a security context, a transaction, isn’t there inside the stage unless you copy it in by hand (see{" "}
              <To slug="java-threadlocal">ThreadLocal</To>). And unless every library underneath is truly asynchronous, some stage
              still blocks a platform thread, so a pool size still caps throughput.
            </p>
            <p>
              <To slug="java-virtual-threads">Virtual threads</To> (Java 21) take the other road: write the flow as plain blocking
              code, and a blocked virtual thread gives back its carrier. Structured concurrency adds fan-out and fan-in with real
              cancellation: a failed subtask cancels its siblings and the parent waits for them. It is final in JDK 28 (
              <a href="https://openjdk.org/jeps/543" {...ext}>
                JEP 543
              </a>
              ) after previews in JDK 21 to 27.
            </p>
            <CodeBlock language="kotlin" caption="The same request on virtual threads" code={VIRTUAL_CODE} />
            <p>
              Reactive libraries such as Project Reactor and RxJava go further than CompletableFuture: streams of many values,
              back-pressure and their own schedulers, at the price of a whole new programming model. In Kotlin, coroutines bridge to
              CompletableFuture with <code>await()</code>, which suspends instead of blocking; that integration used to be the{" "}
              <code>kotlinx-coroutines-jdk8</code> artifact and has lived in <code>kotlinx-coroutines-core</code> since 1.7.
            </p>
            <CodeBlock language="kotlin" caption="Fragment: awaiting CompletableFutures from a coroutine" code={COROUTINE_CODE} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              On Java 21+, start with plain blocking code on virtual threads, and structured concurrency for a request’s parallel
              calls once you’re on JDK 28. Reach for CompletableFuture when a library already hands you one (HttpClient.sendAsync,
              the AWS SDK), when you bridge a callback API, or on older JDKs, and always with your own executor for blocking work.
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

          <Section id="next" title="Next: ForkJoin and parallel streams">
            <p>
              The common pool kept coming up as the place not to block. It exists for a different job: CPU-bound divide-and-conquer,
              where each worker keeps its own deque and idle workers steal tasks. <To slug="java-fork-join">ForkJoin and parallel streams</To>{" "}
              shows how it splits work, and when a parallel stream is slower than a plain loop.
            </p>
          </Section>
        </div>
      </CfSimProvider>
    </ConceptPage>
  );
}
