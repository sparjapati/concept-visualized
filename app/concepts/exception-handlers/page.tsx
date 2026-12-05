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
import { Takeaways } from "@/components/concept/takeaways";
import { BodySim } from "@/components/sims/exception-handlers/body-sim";
import { HandlerSim } from "@/components/sims/exception-handlers/handler-sim";
import { HandlersProvider, ShowMeHandlers } from "@/components/sims/exception-handlers/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Advice, Config } from "@/lib/sim/exception-handlers";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DESK_ANALOGY,
  FIX_CODE,
  GLOBAL_HANDLER_CODE,
  GOTCHAS,
  PROBLEM_JSON,
  RESOLVERS,
  RESOLVER_COLUMNS,
  SIGNALS,
  SIGNAL_COLUMNS,
  TAKEAWAYS,
  WHERES,
  WHERE_COLUMNS,
} from "./content";

const SLUG = "exception-handlers";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const adv = (profile: Advice["profile"], order: Advice["order"] = 1, reh = false): Advice => ({ profile, reh, order });
const NONE = adv("off", "none");

function Show({ config, children }: { config: Partial<Config>; children: React.ReactNode }) {
  return <ShowMeHandlers action={{ type: "load", config: { a: NONE, b: NONE, ...config } }}>{children}</ShowMeHandlers>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ExceptionHandlersPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HandlersProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Errors should never pass silently. Unless explicitly silenced.”</p>
          <p className="mt-1 text-sm">The Zen of Python</p>
          <p className="mt-2 text-sm italic text-pretty">A handler that logs nothing and a catch-all that swallows Spring&apos;s own errors are the two ways to get it wrong.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HandlerSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="An exception is offered to a chain, and the first taker wins">
              <p>
                When code behind a controller throws, something has to turn that exception into a status code, a body and a log line. Spring MVC
                offers it to an ordered chain of <strong>exception resolvers</strong>; the most important one runs your <code>@ExceptionHandler</code>{" "}
                methods, either local to one controller or global in a <code>@ControllerAdvice</code>. This page is about who gets the exception, in
                what order, what the client sees, and the places the chain cannot reach. Where the chain sits in the whole request path is covered in{" "}
                <Link href="/concepts/spring-request-lifecycle/" className={link}>
                  the request lifecycle
                </Link>
                .
              </p>
              <p>
                Pick an exception and a handler setup in the panel, then step through. Each row is a bean Spring asks, in order; the orange ones
                found a handler, and the small chips show the class distance that decides between several candidates.
              </p>
              <Row>
                <Show config={{ a: adv("domain-catchall", 1, true) }}>Show me: the recommended setup</Show>
                <Show config={{ a: adv("catchall", 1), b: adv("order", 2) }}>Show me: a catch-all that shadows a specific advice</Show>
                <Show config={{ where: "filter", thrown: "IllegalStateException", a: adv("domain-catchall", 1, true) }}>Show me: a filter bug</Show>
              </Row>
            </Section>

            <Section id="analogy" title="The complaints desk">
              <Analogy items={DESK_ANALOGY} />
            </Section>

            <Section id="chain" title="The resolver chain">
              <p>
                <code>DispatcherServlet</code> catches any exception thrown by an interceptor&apos;s <code>preHandle</code>, argument resolution, the
                controller method, or anything it calls, and offers it to each <code>HandlerExceptionResolver</code> in order.{" "}
                <strong>The first resolver that returns a result wins</strong>; the rest never see it.
              </p>
              <DataTable columns={RESOLVER_COLUMNS} rows={RESOLVERS} caption="The exception resolver chain, in order" />
              <p>Two things follow from this table:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A catch-all handler shadows resolvers 2 and 3.</strong> <code>@ExceptionHandler(Exception::class)</code> matches everything,
                    and resolver 1 runs first. Spring&apos;s own 400 / 404 / 405 mappings and every <code>ResponseStatusException</code> turn into
                    whatever the catch-all returns, usually a 500. The fix is to extend <code>ResponseEntityExceptionHandler</code> in the same advice
                    (below), whose more specific handlers win inside that bean.
                  </>,
                  <>
                    <strong>
                      <code>@ResponseStatus</code> and the default resolvers don&apos;t write your error format.
                    </strong>{" "}
                    They call <code>sendError</code>, and the body comes from Spring Boot&apos;s <code>/error</code> endpoint: <code>timestamp</code>,{" "}
                    <code>status</code>, <code>error</code> and <code>path</code>. <code>message</code>, binding errors and the stack trace are left out
                    by default (<code>server.error.include-message</code>, <code>include-binding-errors</code> and <code>include-stacktrace</code> all
                    default to <code>never</code>).
                  </>,
                ]}
              />
              <Row>
                <Show config={{ thrown: "DuplicateOrderException", a: adv("domain", 1) }}>Show me: @ResponseStatus, answered by /error</Show>
                <Show config={{ thrown: "MethodArgumentNotValidException", a: adv("catchall", 1) }}>Show me: a catch-all eating a 400</Show>
                <Show config={{ thrown: "MethodArgumentNotValidException", a: adv("domain-catchall", 1, true) }}>Show me: the same 400, with ResponseEntityExceptionHandler</Show>
              </Row>
            </Section>

            <Section id="choosing" title="How a handler is chosen">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1. The controller&apos;s own <code>@ExceptionHandler</code> methods first.</strong> A handler declared inside the
                    controller that handled the request beats any advice.
                  </>,
                  <>
                    <strong>
                      2. Then each <code>@ControllerAdvice</code> bean, in <code>@Order</code> / <code>Ordered</code> order
                    </strong>{" "}
                    (unordered advices come last, in no guaranteed order). An advice can be limited to some controllers with <code>basePackages</code>,{" "}
                    <code>assignableTypes</code> or <code>annotations</code>.
                  </>,
                  <>
                    <strong>3. Inside one bean, the closest exception type wins.</strong> A handler for <code>OrderNotFoundException</code> beats one
                    for <code>RuntimeException</code>, which beats one for <code>Exception</code>, measured by distance in the exception&apos;s class
                    hierarchy.
                  </>,
                  <>
                    <strong>
                      4. Across beans, the first advice with <em>any</em> match wins, not the most specific.
                    </strong>{" "}
                    If advice A (higher priority) has only <code>@ExceptionHandler(Exception::class)</code> and advice B has{" "}
                    <code>@ExceptionHandler(OrderNotFoundException::class)</code>, A handles the <code>OrderNotFoundException</code>. Keep one global
                    advice, or give catch-all advices the lowest priority.
                  </>,
                  <>
                    <strong>5. Causes count.</strong> If nothing matches the thrown exception itself, Spring also matches against its cause chain, so a
                    handler for <code>OrderNotFoundException</code> still fires when that exception arrives wrapped in another one.
                  </>,
                ]}
              />
              <p>
                If the handler method itself throws, the resolver logs a warning and gives up, and the <em>original</em> exception moves on to the next
                resolver.
              </p>
              <Row>
                <Show config={{ local: "runtime", a: adv("order", 1) }}>Show me: local beats advice</Show>
                <Show config={{ a: adv("domain-catchall", 1) }}>Show me: closest type in one bean</Show>
                <Show config={{ a: adv("catchall", 1), b: adv("order", 2) }}>Show me: first advice wins</Show>
                <Show config={{ a: adv("catchall", 2), b: adv("order", 1) }}>Show me: the same, @Order flipped</Show>
                <Show config={{ wrapped: true, a: adv("order", 1) }}>Show me: the cause matches</Show>
                <Show config={{ wrapped: true, a: adv("domain-catchall", 1) }}>Show me: a wrapper the catch-all grabs first</Show>
              </Row>
              <Callout tone="side">
                The cause is only consulted when <em>no</em> bean matches the wrapper. A wrapper that is itself a <code>RuntimeException</code> is
                matched by any <code>RuntimeException</code> or <code>Exception</code> handler first, so your specific handler for the cause never runs.
                Unwrap exceptions where you can, or rethrow the original.
              </Callout>
            </Section>

            <Section id="global" title="A global handler that keeps Spring's mappings">
              <p>
                Spring Framework 6 has a standard error body: <strong><code>ProblemDetail</code></strong>, the RFC 9457 &quot;problem details&quot; format
                (<code>type</code>, <code>title</code>, <code>status</code>, <code>detail</code>, <code>instance</code>, plus your own properties), sent as{" "}
                <code>application/problem+json</code>. <code>ResponseEntityExceptionHandler</code> maps every Spring MVC exception to a{" "}
                <code>ProblemDetail</code> with the right status. Extending it keeps those mappings while you add your own. Setting{" "}
                <code>spring.mvc.problemdetails.enabled=true</code> registers a bare one for you, if you don&apos;t need your own handlers.
              </p>
              <CodeBlock language="kotlin" caption="One advice: client faults, the catch-all, and Spring's mappings" code={GLOBAL_HANDLER_CODE} />
              <CodeBlock language="json" caption="What the client sees for a missing order (response body excerpt)" code={PROBLEM_JSON} />
              <p>Rules this handler follows:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A 500 never echoes <code>ex.message</code>.</strong> Server-side messages can contain SQL, hostnames or internal ids. Log
                    the full exception, return a generic message and a machine-readable code.
                  </>,
                  <>
                    <strong>A 4xx can show its message only when the message was written for the user.</strong> That is why client faults are their own
                    exception family, separate from server faults.
                  </>,
                  <>
                    <strong>Every handler logs.</strong> A handler that returns a response without logging turns a production bug into a silent 500.
                  </>,
                  <>
                    <strong>Returning <code>ProblemDetail</code> sets the status from its <code>status</code> field;</strong> no{" "}
                    <code>ResponseEntity</code> wrapper is needed.
                  </>,
                ]}
              />
              <BodySim />
            </Section>

            <Section id="signalling" title="Ways to signal an error from your code">
              <DataTable columns={SIGNAL_COLUMNS} rows={SIGNALS} caption="Ways to signal an error and what each one triggers" />
            </Section>

            <Section id="where" title="Where each failure actually ends up">
              <DataTable columns={WHERE_COLUMNS} rows={WHERES} caption="Where an exception ends up depending on where it is thrown" />
              <Row>
                <Show config={{ where: "filter", thrown: "IllegalStateException", a: adv("domain-catchall", 1, true) }}>Show me: a servlet filter</Show>
                <Show config={{ where: "security-chain", thrown: "AuthenticationException", a: adv("catchall", 1) }}>Show me: Security, not logged in</Show>
                <Show config={{ where: "preauthorize", a: adv("domain-catchall", 1, true) }}>Show me: @PreAuthorize with a catch-all</Show>
                <Show config={{ where: "preauthorize", a: adv("access", 1, true), b: adv("catchall", 2) }}>Show me: @PreAuthorize, mapped to 403</Show>
                <Show config={{ where: "async", a: adv("catchall", 1) }}>Show me: @Async</Show>
              </Row>
              <p>Two of these deserve a fix in every app:</p>
              <CodeBlock language="kotlin" caption="Keep @PreAuthorize a 403, and route filter exceptions through the advice" code={FIX_CODE} />
              <p className="text-sm text-muted-foreground">
                What happens to exceptions on threads outside the request is covered in{" "}
                <Link href="/concepts/spring-execution-contexts/" className={link}>
                  Spring execution contexts
                </Link>
                .
              </p>
            </Section>

            <Section id="transactions" title="Exceptions and transactions">
              <p>
                By the time any handler runs, the <code>@Transactional</code> proxy around the service has already decided: it rolls back on a{" "}
                <code>RuntimeException</code> or <code>Error</code>, and <strong>commits</strong> on a checked exception unless you set{" "}
                <code>rollbackFor</code>. Handling an exception in an advice doesn&apos;t undo or redo anything in the database; it only shapes the
                response. Catching the exception inside the transactional method and returning normally means the transaction commits.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide where an error is handled">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default to a domain exception and one global advice. Use a local handler only when one controller must answer differently, and an inline{" "}
              <code>ResponseStatusException</code> for a one-off check in the web layer.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="gotchas" title="Common gotchas">
            <PitfallList items={GOTCHAS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/spring-request-lifecycle/" className={link}>
                    The request lifecycle
                  </Link>
                  : where this chain sits among filters, interceptors and converters.
                </>,
                <>
                  <Link href="/concepts/spring-execution-contexts/" className={link}>
                    Spring execution contexts
                  </Link>
                  : exceptions in <code>@Async</code>, <code>@Scheduled</code> and transaction hooks, which never reach these handlers.
                </>,
                <>
                  <Link href="/concepts/authentication/" className={link}>
                    Authentication
                  </Link>
                  : what the Security filters that answer 401 and 403 are actually checking.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </HandlersProvider>
    </ConceptPage>
  );
}
