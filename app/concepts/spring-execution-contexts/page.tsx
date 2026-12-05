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
import { AmbientSim } from "@/components/sims/spring-execution/ambient-sim";
import { ContextMatrix } from "@/components/sims/spring-execution/context-matrix";
import { ExecutionSim } from "@/components/sims/spring-execution/execution-sim";
import { ExecProvider, ShowMeExec } from "@/components/sims/spring-execution/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { DEFAULT_INPUTS, type Inputs } from "@/lib/sim/spring-execution";
import {
  ANALOGY,
  ASYNC_CODE,
  ASYNC_ROWS,
  BEAN_CODE,
  BEAN_HOOK_ROWS,
  COMPARE_CODE,
  CTX_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ERROR_ROWS,
  EVENT_CODE,
  EVENT_ROWS,
  HANDLER_CODE,
  HANDLER_ROWS,
  HOLDER_ROWS,
  REQUEST_CONTEXT_CODE,
  SELF_INVOCATION_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "spring-execution-contexts";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ patch, children }: { patch: Partial<Inputs>; children: React.ReactNode }) {
  return <ShowMeExec action={{ type: "setVariant", variant: { ...DEFAULT_INPUTS, ...patch }, play: true }}>{children}</ShowMeExec>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SpringExecutionContextsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ExecProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Don’t call us, we’ll call you.”</p>
          <p className="mt-1 text-sm">The Hollywood Principle (inversion of control)</p>
          <p className="mt-2 text-sm italic text-pretty">Every hook on this page is the framework calling you, so it also decides which thread you run on and who hears you fail.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ExecutionSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Same failure, different fate">
              <p>
                Spring lets you attach code outside the plain “controller calls service calls repository” stack: at startup, on another
                thread, in reaction to an event, or bound to a transaction boundary. Choosing a hook is choosing three things at once:{" "}
                <strong>which thread runs your code</strong>, <strong>whether it is inside the caller’s transaction</strong>, and{" "}
                <strong>who hears about it if it throws</strong>. The same <code>placeOrder()</code> saves an order and then runs one
                piece of work that fails:
              </p>
              <CodeBlock language="kotlin" code={COMPARE_CODE} />
              <Row>
                <Show patch={{ context: "request" }}>Show me: an inline call</Show>
                <Show patch={{ context: "async-void" }}>Show me: @Async void</Show>
                <Show patch={{ context: "event-after-commit" }}>Show me: AFTER_COMMIT</Show>
                <Show patch={{ context: "scheduled" }}>Show me: @Scheduled</Show>
              </Row>
              <ContextMatrix />
              <Callout tone="side">
                Two rows in the table are the dangerous ones. <strong>Nowhere</strong>: an <code>@Async</code> future nobody reads
                swallows the failure whole. <strong>Saved, but the caller saw a failure</strong>: an after-commit hook throws after the
                data is safe, so a client retry creates the order twice.
              </Callout>
            </Section>

            <Section id="analogy" title="An office, hook by hook">
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="inline" title="Inline and synchronous events: one stack, one fate">
              <p>
                A plain call, and a synchronous <code>@EventListener</code>, run on the caller’s thread in the caller’s transaction.
                The exception unwinds through <code>placeOrder()</code>, the <code>@Transactional</code> proxy sees a{" "}
                <code>RuntimeException</code> and rolls back, and the caller gets the error. That is the behaviour every other context
                departs from.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <code>SimpleApplicationEventMulticaster</code> stops at the <strong>first listener that throws</strong>: the listeners
                    not yet run for that event are skipped, not only the failing one.
                  </>,
                  <>
                    There is no dedicated error-handler bean for synchronous listeners. Either try/catch inside each listener, or replace
                    the <code>ApplicationEventMulticaster</code> to change stop-on-first-failure globally.
                  </>,
                ]}
              />
              <Row>
                <Show patch={{ context: "event-sync" }}>Show me: a synchronous listener throwing</Show>
              </Row>
            </Section>

            <Section id="async" title="@Async: another thread, no transaction, no caller">
              <p>
                <code>@Async</code> returns to the caller at once and runs the work on a pooled thread. The caller’s transaction is bound
                to the caller’s thread, so the work has none: its failure can’t roll the order back, and the caller’s rollback can’t undo
                the work. Where the exception goes depends on the return type.
              </p>
              <CodeBlock language="kotlin" code={ASYNC_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>void</code>:
                    </strong>{" "}
                    the caller already returned, so the exception goes to the <code>AsyncUncaughtExceptionHandler</code> (default: log it).
                  </>,
                  <>
                    <strong>
                      <code>Future</code> / <code>CompletableFuture</code>:
                    </strong>{" "}
                    the exception is stored in the future and surfaces only if the caller calls <code>get()</code> or chains{" "}
                    <code>exceptionally()</code> / <code>handle()</code>. Ignore it and the failure is invisible. Call{" "}
                    <code>get()</code> inside the transaction and it comes straight back as a rollback.
                  </>,
                  <>
                    <strong>
                      <code>@EventListener</code> + <code>@Async</code>:
                    </strong>{" "}
                    the same as <code>void</code>; the exception never reaches the publisher.
                  </>,
                  <>
                    The task is queued the moment it is called, so it can start before the caller commits and then <strong>not see the
                    uncommitted row</strong>. Work that needs the committed data belongs in an after-commit hook.
                  </>,
                ]}
              />
              <Row>
                <Show patch={{ context: "async-void" }}>Show me: @Async void</Show>
                <Show patch={{ context: "async-future", observe: "ignore" }}>Show me: a future nobody reads</Show>
                <Show patch={{ context: "async-future", observe: "get" }}>Show me: future.get() in the tx</Show>
                <Show patch={{ context: "async-future", observe: "handle" }}>Show me: .exceptionally()</Show>
              </Row>
            </Section>

            <Section id="self-invocation" title="Self-invocation: the annotation that does nothing">
              <p>
                <code>@Async</code> works because other beans hold a <strong>proxy</strong> that submits the call to the pool. Calling{" "}
                <code>this.send()</code> from another method of the same class goes to the raw object, not the proxy, so there is no
                handoff: the method runs synchronously on the caller’s thread and a failure propagates like any ordinary call. The same
                is true of <code>@Transactional</code>.
              </p>
              <CodeBlock language="kotlin" code={SELF_INVOCATION_CODE} />
              <Row>
                <Show patch={{ context: "async-void", selfInvocation: true }}>Show me: this.send() with @Async void</Show>
                <Show patch={{ context: "async-future", selfInvocation: true }}>Show me: this.send() returning a future</Show>
              </Row>
              <p>
                Events don’t have this problem: the multicaster looks the listener bean up and calls it through its own proxy, so{" "}
                <code>@EventListener</code> + <code>@Async</code> still hands off to the pool.
              </p>
            </Section>

            <Section id="after-commit" title="After the commit: safe to run, too late to undo">
              <p>
                <code>@TransactionalEventListener</code> is built on <code>TransactionSynchronizationManager.registerSynchronization(…)</code>,
                which you can use directly with <code>beforeCommit</code>, <code>afterCommit</code> and <code>afterCompletion</code>.
                Their phase fixes their blast radius.
              </p>
              <CodeBlock language="kotlin" code={EVENT_CODE} />
              <DataTable
                columns={["Hook", "Fails with"]}
                rows={[
                  { key: "bc", cells: [<code key="a">beforeCommit()</code>, "Still inside the transaction: can abort the commit, turning it into a rollback."] },
                  {
                    key: "ac",
                    cells: [
                      <code key="a">afterCommit()</code>,
                      "Can’t undo the commit, but is not swallowed: it propagates out of commit() to the caller, and the data stays saved.",
                    ],
                  },
                  { key: "co", cells: [<code key="a">afterCompletion()</code>, "Only logged by the transaction manager; the caller sees success."] },
                ]}
              />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Published with <strong>no active transaction</strong>, a <code>@TransactionalEventListener</code> is silently dropped
                    unless <code>fallbackExecution = true</code>.
                  </>,
                  <>
                    In <code>AFTER_COMMIT</code> the transaction’s resources are still bound to the thread, but it has completed: database
                    work there is not written unless the listener opens a new one with{" "}
                    <code>@Transactional(propagation = REQUIRES_NEW)</code>.
                  </>,
                  <>
                    For a side effect that must not be lost when the process dies right after the commit, an in-memory listener isn’t
                    enough; see the{" "}
                    <Link href="/concepts/outbox-inbox/" className={link}>
                      transactional outbox
                    </Link>
                    .
                  </>,
                ]}
              />
              <Row>
                <Show patch={{ context: "event-after-commit" }}>Show me: AFTER_COMMIT throwing</Show>
                <Show patch={{ context: "sync-after-completion" }}>Show me: afterCompletion() throwing</Show>
              </Row>
            </Section>

            <Section id="scheduled" title="@Scheduled: no caller to tell">
              <p>
                A scheduled job is started by a timer, on the scheduler’s thread, with no request, no caller and no transaction unless the
                method is itself <code>@Transactional</code>. The default error handler logs the exception and suppresses it for repeating
                tasks, so the next run still fires; one failure never cancels the job. Spring Boot’s scheduler defaults to a{" "}
                <strong>single thread</strong>, so one slow job delays every other <code>@Scheduled</code> task. How the timer itself works
                is in{" "}
                <Link href="/concepts/scheduler-internals/" className={link}>
                  scheduler internals
                </Link>
                .
              </p>
              <Row>
                <Show patch={{ context: "scheduled" }}>Show me: a scheduled job throwing</Show>
              </Row>
            </Section>

            <Section id="ambient" title="Thread-bound context doesn’t follow the work">
              <p>
                Some state is not code you write into a hook but state you <em>read</em> from wherever you are, without it being a
                parameter. All but one of these live on the current thread, so <strong>moving work to another thread loses them</strong>.
              </p>
              <DataTable columns={["Holder", "Carries"]} rows={HOLDER_ROWS} />
              <AmbientSim />
              <p>
                Fix it for <code>@Async</code> / <code>ExecutorService</code> work by wrapping the submitted <code>Runnable</code> with a{" "}
                <code>TaskDecorator</code> (or <code>DelegatingSecurityContextExecutor</code>) that re-sets MDC, the security context and the
                request attributes on the new thread first.
              </p>
              <SubHeading>RequestContextHolder in detail</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Populated by</strong> <code>FrameworkServlet</code> (the superclass of <code>DispatcherServlet</code>), which
                    binds it to the request thread for every request and clears it afterwards. A servlet filter that runs before it may not
                    have it yet; Spring Boot registers an <code>OrderedRequestContextFilter</code> early in the chain to cover that (outside
                    Boot, add a <code>RequestContextFilter</code> or <code>RequestContextListener</code>). None of them helps a non-request
                    thread: there is no request to bind.
                  </>,
                  <>
                    <strong>Holds</strong> a <code>ServletRequestAttributes</code> wrapping the request and response, with two scopes:{" "}
                    <code>SCOPE_REQUEST</code> (cleared at the end of the request) and <code>SCOPE_SESSION</code> (backed by the{" "}
                    <code>HttpSession</code>).
                  </>,
                  <>
                    <strong>Underpins request-scoped beans:</strong> a <code>@RequestScope</code> bean is stored as a request attribute, and
                    the scoped proxy injected into your singleton resolves through <code>RequestContextHolder</code> on every call.
                  </>,
                  <>
                    <strong>Fails hard</strong> off a request thread (a <code>@Scheduled</code> job, a <code>@KafkaListener</code>, an
                    unpropagated <code>@Async</code> method): <code>IllegalStateException: No thread-bound request found</code>.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={REQUEST_CONTEXT_CODE} />
            </Section>

            <Section id="hooks" title="The full list of hook points">
              <SubHeading>Bean lifecycle: once per bean, not per request</SubHeading>
              <DataTable columns={["Hook", "Fires", "Notes"]} rows={BEAN_HOOK_ROWS} />
              <CodeBlock language="kotlin" code={BEAN_CODE} />
              <SubHeading>Deferred and asynchronous execution</SubHeading>
              <DataTable columns={["Mechanism", "Runs on", "Notes"]} rows={ASYNC_ROWS} />
              <SubHeading>Event-driven hooks</SubHeading>
              <DataTable columns={["Mechanism", "Timing", "Notes"]} rows={EVENT_ROWS} />
              <SubHeading>Context-scoped beans</SubHeading>
              <p>
                Scopes tied to a container-recognised lifecycle rather than the default singleton. A request- or session-scoped bean used
                from a non-request thread fails at the scoped proxy’s first call.
              </p>
              <DataTable columns={["Scope", "Meaning"]} rows={CTX_ROWS} />
              <p>
                The hooks along one HTTP request’s own path (filters, interceptors, AOP, <code>ResponseBodyAdvice</code>) and its
                exception path are in{" "}
                <Link href="/concepts/spring-request-lifecycle/" className={link}>
                  the Spring request lifecycle
                </Link>
                .
              </p>
            </Section>

            <Section id="errors" title="How errors are handled in each context">
              <p>
                Every hook has a different default failure mode: some stop the app, some are silently swallowed, and some affect only part
                of the pipeline. Nothing here retries automatically unless you configure it.
              </p>
              <DataTable columns={["Context", "What happens to the exception"]} rows={ERROR_ROWS} />
            </Section>

            <Section id="centralised" title="What plays the role of @ExceptionHandler">
              <p>
                On the request path, <code>@RestControllerAdvice</code> puts exception handling in one place instead of a try/catch in every
                controller. Each other context has its own answer, from just as central to none.
              </p>
              <DataTable columns={["Context", "Central mechanism", "Compared with @ExceptionHandler"]} rows={HANDLER_ROWS} />
              <CodeBlock language="kotlin" code={HANDLER_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: thread, event or message queue">
          <p className="max-w-3xl">
            Several of these solve the same problem, “don’t do this work inline, right now, on this thread”, but under different constraints.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Pick by the failure you can live with: if losing the work on a crash is fine, a thread or an in-process event is enough;
              if it must survive a restart, or another service must react, use a queue (see{" "}
              <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                queue vs pub/sub
              </Link>
              ).
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="gotchas" title="Common gotchas">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>
                    <code>@Async</code> self-invocation:
                  </strong>{" "}
                  the proxy is bypassed and the method runs synchronously on the caller’s thread. Call it through another bean.
                </>,
                <>
                  <strong>Thread-bound context doesn’t cross threads:</strong> <code>SecurityContextHolder</code>, MDC and{" "}
                  <code>RequestContextHolder</code> need a <code>TaskDecorator</code> or <code>DelegatingSecurityContextExecutor</code>;
                  otherwise the new thread sees no user, no request and no correlation id.
                </>,
                <>
                  <strong>
                    <code>BeanFactoryPostProcessor</code> vs <code>BeanPostProcessor</code>:
                  </strong>{" "}
                  the first runs on bean <em>definitions</em> before any bean exists, the second on bean <em>instances</em> during
                  initialisation.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ExecProvider>
    </ConceptPage>
  );
}
