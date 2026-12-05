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
import { ResolverGrid } from "@/components/sims/spring-request/resolver-grid";
import { RequestSim } from "@/components/sims/spring-request/request-sim";
import { RequestProvider, ShowMeRequest } from "@/components/sims/spring-request/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { AdviceMode, Fault } from "@/lib/sim/spring-request";
import {
  AIRPORT_ANALOGY,
  BEANS,
  BEANS_COLUMNS,
  BODY_ADVICE_CODE,
  CONTROLLER_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EXCEPTION_CODE,
  FILTER_CODE,
  GOTCHAS,
  RESPONSE_ADVICE_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "spring-request-lifecycle";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ fault, advice, children }: { fault: Fault; advice?: AdviceMode; children: React.ReactNode }) {
  return <ShowMeRequest action={{ type: "set", fault, advice }}>{children}</ShowMeRequest>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SpringRequestLifecyclePage() {
  return (
    <ConceptPage slug={SLUG}>
      <RequestProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Write programs that do one thing and do it well. Write programs to work together.”</p>
          <p className="mt-1 text-sm">Doug McIlroy, the Unix philosophy</p>
          <p className="mt-2 text-sm italic text-pretty">Filters, interceptors, advices, converters: a pipeline of small single-purpose pieces.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RequestSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Three layers, and the layer decides who handles a failure">
              <p>
                An HTTP request in a Spring Boot app passes through <strong>servlet filters</strong> (Tomcat&apos;s world, Spring Security among
                them), then <code>DispatcherServlet</code> and the <strong>interceptors</strong> (Spring MVC&apos;s world), then your controller,
                service and repository. It comes back out through the message converters. When something throws, <em>where</em> it throws decides
                who answers: a rejected token never meets your <code>@ControllerAdvice</code>, a malformed body does.
              </p>
              <p>
                Inject a failure in the panel and step through it. Each row is a hook; watch which ones run, which are skipped, and who wrote the
                status.
              </p>
              <Row>
                <Show fault="bad-token">Show me: a bad token</Show>
                <Show fault="invalid-field" advice="specific">
                  Show me: an invalid field
                </Show>
                <Show fault="service-bug" advice="specific">
                  Show me: a service bug
                </Show>
              </Row>
              <p className="text-sm text-muted-foreground">
                What happens before step 1 (TCP, TLS, which thread picks the request up) is covered in{" "}
                <Link href="/concepts/tomcat-threading/" className={link}>
                  Tomcat connections and threads
                </Link>
                .
              </p>
            </Section>

            <Section id="forward" title="The forward path: request coming in">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1. Client to Tomcat:</strong> the embedded servlet container accepts the connection and hands the request into the
                    servlet pipeline. It knows only &quot;servlets&quot; and &quot;filters&quot;, nothing about Spring.
                  </>,
                  <>
                    <strong>2. Filters</strong> (<code>jakarta.servlet.Filter</code>): a chain that runs before Spring MVC is involved. Servlet-spec,
                    not Spring-specific. Typical uses: CORS headers, request logging, auth token extraction, wrapping streams so they can be re-read.{" "}
                    <strong>Spring Security is one of these filters.</strong> Order matters: Boot registers the security chain at order -100, while a
                    plain <code>@Component</code> filter gets the lowest precedence and runs <em>after</em> it; use <code>@Order</code> or a{" "}
                    <code>FilterRegistrationBean</code> to put a logging filter in front.
                  </>,
                  <>
                    <strong>3. DispatcherServlet:</strong> itself just a <code>Servlet</code>, the last stop in the filter chain. Spring MVC&apos;s{" "}
                    <em>front controller</em>: every request funnels through it.
                  </>,
                  <>
                    <strong>4. HandlerMapping:</strong> usually <code>RequestMappingHandlerMapping</code>, it finds the controller method for this URL
                    and HTTP method, and which <code>HandlerInterceptor</code>s apply to the route.
                  </>,
                  <>
                    <strong>
                      5. Interceptors, <code>preHandle()</code>:
                    </strong>{" "}
                    Spring MVC-specific, run only for requests mapped to a <em>handler</em> (a controller method, or the static-resource handler Spring
                    Boot 3.2+ falls back to for unmatched URLs). They run in registration order, and one returning <code>false</code> must write the
                    response itself: the controller is skipped. Good for checks that need to know <em>which controller</em> is called.
                  </>,
                  <>
                    <strong>6. Argument resolution, RequestBodyAdvice, converters (deserialize):</strong> for a <code>@RequestBody</code>,{" "}
                    <code>RequestResponseBodyMethodProcessor</code> calls each <code>RequestBodyAdvice.beforeBodyRead()</code> (wrap or replace the
                    stream, e.g. decrypt), then an <code>HttpMessageConverter</code> (Jackson&apos;s <code>MappingJackson2HttpMessageConverter</code>)
                    turns the bytes into your DTO, then <code>afterBodyRead()</code> may mutate it. An empty body calls <code>handleEmptyBody()</code>{" "}
                    instead. <code>@Valid</code> runs after this. <code>@PathVariable</code> and <code>@RequestParam</code> go through{" "}
                    <code>ConversionService</code> instead. Unparseable JSON throws <code>HttpMessageNotReadableException</code> and a failed constraint{" "}
                    <code>MethodArgumentNotValidException</code>, both before the controller or any transaction starts.
                  </>,
                  <>
                    <strong>7. Controller:</strong> your method runs, with every argument resolved.
                  </>,
                  <>
                    <strong>8. AOP proxy:</strong> calling a <code>@Transactional</code> service (or anything advised: <code>@Cacheable</code>, an{" "}
                    <code>@Aspect</code>) means calling a Spring-generated proxy around the real bean, which runs its &quot;before&quot; logic, such as
                    starting a transaction.
                  </>,
                  <>
                    <strong>9. Service</strong> runs the business logic inside that wrapper, and <strong>10. Repository to DB</strong> issues the query.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="Steps 2 and 5" code={FILTER_CODE} />
              <CodeBlock language="kotlin" caption="Step 6" code={BODY_ADVICE_CODE} />
              <CodeBlock language="kotlin" caption="Steps 7 to 9" code={CONTROLLER_CODE} />
            </Section>

            <Section id="security" title="Where Spring Security sits">
              <p>
                Spring Security is not part of Spring MVC: it is a <strong>servlet filter</strong>. Boot hands each request to{" "}
                <code>FilterChainProxy</code>, which picks a <code>SecurityFilterChain</code> (CSRF, authentication,{" "}
                <code>ExceptionTranslationFilter</code>, <code>AuthorizationFilter</code>, and so on) and runs it <em>before</em>{" "}
                <code>DispatcherServlet</code> is reached. That placement decides who handles a security failure:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Not authenticated</strong> (no or bad token): an <code>AuthenticationException</code> is caught by{" "}
                    <code>ExceptionTranslationFilter</code>, which calls the <code>AuthenticationEntryPoint</code> and writes <strong>401</strong> (for a
                    bearer token, with <code>WWW-Authenticate</code>).
                  </>,
                  <>
                    <strong>Authenticated but not allowed</strong> by a URL rule: an <code>AccessDeniedException</code>, same filter, the{" "}
                    <code>AccessDeniedHandler</code>, <strong>403</strong>.
                  </>,
                  <>
                    In both cases <strong>
                      <code>DispatcherServlet</code>, interceptors and <code>@ControllerAdvice</code> never run
                    </strong>
                    . Customise the body with your own entry point and access-denied handler, not an <code>@ExceptionHandler</code>.
                  </>,
                  <>
                    <strong>Method security is different.</strong> <code>@PreAuthorize</code> runs inside the controller or service, so its{" "}
                    <code>AccessDeniedException</code> reaches the resolvers like any other exception. A catch-all{" "}
                    <code>@ExceptionHandler(Exception::class)</code> then turns that 403 into a 500; handle <code>AccessDeniedException</code>{" "}
                    explicitly or rethrow it.
                  </>,
                  <>
                    <strong>CORS preflight</strong> (<code>OPTIONS</code>) carries no credentials, so the CORS filter must run before the security
                    filters (<code>http.cors()</code>) or every preflight gets a 401.
                  </>,
                ]}
              />
              <Row>
                <Show fault="bad-token" advice="catchall">
                  Show me: 401 with a catch-all advice
                </Show>
                <Show fault="wrong-role" advice="catchall">
                  Show me: 403
                </Show>
                <Show fault="filter-bug" advice="catchall">
                  Show me: a bug in a filter
                </Show>
              </Row>
            </Section>

            <Section id="return" title="The return path: response going out">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>11. DB to repository to service:</strong> the result returns as an ordinary Java value.
                  </>,
                  <>
                    <strong>12. AOP proxy (commit):</strong> the proxy runs its &quot;after&quot; logic: commit, or roll back on a runtime exception.
                  </>,
                  <>
                    <strong>13. Controller returns</strong> a DTO or <code>ResponseEntity&lt;T&gt;</code>.
                  </>,
                  <>
                    <strong>14. Return value handling and converters (serialize):</strong> a <code>HandlerMethodReturnValueHandler</code> recognises
                    the type and hands the object to an <code>HttpMessageConverter</code> to produce JSON bytes.
                  </>,
                  <>
                    <strong>15. ResponseBodyAdvice:</strong> right before those bytes are written, every registered bean&apos;s{" "}
                    <code>beforeBodyWrite()</code> sees the object: the place to wrap every response in a standard envelope without touching each
                    controller.
                  </>,
                  <>
                    <strong>
                      16. Interceptors, <code>postHandle()</code> then <code>afterCompletion()</code>:
                    </strong>{" "}
                    both in <em>reverse</em> registration order. <code>postHandle</code> runs only after the controller succeeds. For{" "}
                    <code>@ResponseBody</code> the body is already written at step 14, so it is too late to change the body or, once committed, the
                    headers. <code>afterCompletion</code> runs for every interceptor whose <code>preHandle</code> returned true, exception or not.
                  </>,
                  <>
                    <strong>17. Filters (response side):</strong> control unwinds back through the same filter chain in reverse: add a header, log the
                    final status.
                  </>,
                  <>
                    <strong>18. Tomcat to client:</strong> the bytes go out over the socket.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="Step 15" code={RESPONSE_ADVICE_CODE} />
              <Row>
                <Show fault="none">Show me: the happy path, unwound</Show>
                <Show fault="interceptor-no">Show me: an interceptor refusing</Show>
              </Row>
            </Section>

            <Section id="exceptions" title="The exception path">
              <p>
                An exception can come from the controller, the service, the repository or the proxy itself (a <code>@Transactional</code> rollback).
                It propagates as a normal Java exception: the proxy sees it and rolls back instead of committing (on a <code>RuntimeException</code>{" "}
                or <code>Error</code>, not by default on a checked one), and it leaves the controller method. It never reaches steps 13 to 16 the
                normal way. Instead <code>DispatcherServlet</code> hands it to its ordered chain of <code>HandlerExceptionResolver</code>s:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>ExceptionHandlerExceptionResolver</code>:
                    </strong>{" "}
                    looks for a matching <code>@ExceptionHandler</code>, first in the <em>current controller</em>, then in{" "}
                    <code>@ControllerAdvice</code> beans. Several matches: the most specific type in the exception&apos;s hierarchy wins.
                  </>,
                  <>
                    <strong>
                      <code>ResponseStatusExceptionResolver</code>:
                    </strong>{" "}
                    exceptions annotated <code>@ResponseStatus</code>, or thrown as <code>ResponseStatusException</code>.
                  </>,
                  <>
                    <strong>
                      <code>DefaultHandlerExceptionResolver</code>:
                    </strong>{" "}
                    Spring&apos;s own exceptions (unsupported method, unreadable body, failed <code>@Valid</code>, no resource found) mapped to 405,
                    400, 400, 404.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={EXCEPTION_CODE} />
              <p>
                The first resolver to handle it wins, and that has two consequences. A catch-all{" "}
                <code>@ExceptionHandler(Exception::class)</code> matches <em>everything</em>, so it pre-empts the other two resolvers and turns Spring&apos;s
                own 400s and 404s, and every <code>ResponseStatusException</code>, into its own response (usually 500); extend{" "}
                <code>ResponseEntityExceptionHandler</code> to keep the built-in mappings. And the second and third resolvers only call{" "}
                <code>response.sendError(status)</code>: the JSON body then comes from Spring Boot&apos;s <code>/error</code> page, not from your advice.
              </p>
              <ResolverGrid />
              <Callout tone="side">
                <strong>The detail that is easy to miss:</strong> whatever the <code>@ExceptionHandler</code> returns goes through the same message
                converter and <code>ResponseBodyAdvice</code> pipeline as a normal response (steps 14 and 15), so an error DTO is serialised and can be
                re-wrapped by the same envelope advice. Then <code>afterCompletion</code> runs (not <code>postHandle</code>, and with{" "}
                <code>ex = null</code>, because a resolver handled it) and the response goes back through the filters like any other.
              </Callout>
              <SubHeading>When no resolver handles it</SubHeading>
              <p>
                <code>DispatcherServlet</code> rethrows, <code>afterCompletion</code> still runs (with the exception), the exception propagates through
                the filter chain, and Tomcat forwards to <code>/error</code> for a 500. Filter code after <code>chain.doFilter(...)</code> is skipped
                unless it sits in a <code>finally</code>.
              </p>
              <SubHeading>The mirror-image gap: exceptions thrown in a filter</SubHeading>
              <p>
                An exception thrown <strong>in a filter</strong> never reaches <code>DispatcherServlet</code>, so <code>@ControllerAdvice</code>{" "}
                cannot see it; it goes straight to the container&apos;s <code>/error</code> page. To route it through your advice anyway, inject the{" "}
                <code>HandlerExceptionResolver</code> bean into the filter and call <code>resolveException(...)</code>.
              </p>
              <Row>
                <Show fault="bad-json" advice="specific">
                  Show me: bad JSON
                </Show>
                <Show fault="bad-json" advice="catchall">
                  Show me: bad JSON with a catch-all
                </Show>
                <Show fault="not-found" advice="specific">
                  Show me: not found, rolled back
                </Show>
                <Show fault="status-exception" advice="catchall">
                  Show me: a 403 turned into 500
                </Show>
                <Show fault="no-route" advice="specific">
                  Show me: an unmatched URL
                </Show>
              </Row>
            </Section>

            <Section id="analogy" title="An airport">
              <Analogy items={AIRPORT_ANALOGY} />
            </Section>

            <Section id="beans" title="Other important beans in the pipeline">
              <p>Beyond the components named in the steps, these beans do most of the remaining heavy lifting.</p>
              <DataTable columns={BEANS_COLUMNS} rows={BEANS} caption="Supporting beans in the Spring MVC pipeline" />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide where cross-cutting logic belongs">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Filter for anything that must see every raw request (including unmatched ones and authentication), interceptor when you need the handler,
              advice or an aspect when you are working with controller inputs, outputs and errors.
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
                  <Link href="/concepts/tomcat-threading/" className={link}>
                    Tomcat connections and threads
                  </Link>
                  : everything before step 1, and which thread runs all of this.
                </>,
                <>
                  <Link href="/concepts/spring-execution-contexts/" className={link}>
                    Spring execution contexts
                  </Link>
                  : what happens to exceptions on threads outside this pipeline (<code>@Async</code>, <code>@Scheduled</code>).
                </>,
                <>
                  <Link href="/concepts/authentication/" className={link}>
                    Authentication
                  </Link>
                  : what the security filters at step 2 are actually checking.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </RequestProvider>
    </ConceptPage>
  );
}
