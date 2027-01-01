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
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TraceparentAnatomy, UncorrelatedLogs } from "@/components/sims/tracing/panels";
import { ShowTracing, TracingProvider, TracingSim } from "@/components/sims/tracing/tracing-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { initial, type TracingState } from "@/lib/sim/tracing";
import {
  BURN_RATE,
  CARDINALITY,
  INJECT_CODE,
  METHODS,
  MISTAKES,
  PARCEL_ANALOGY,
  PIPELINE,
  SAMPLING_DECISIONS,
  SAMPLING_OPTIONS,
  SIGNAL_DECISIONS,
  SIGNAL_OPTIONS,
  SIGNALS,
  SPAN_CODE,
  SPAN_KINDS,
  TAKEAWAYS,
} from "./content";

const SLUG = "observability-and-distributed-tracing";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ children, ...patch }: Partial<TracingState> & { children: React.ReactNode }) {
  return <ShowTracing action={{ ...initial, ...patch }}>{children}</ShowTracing>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ObservabilityPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TracingProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TracingSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="monitoring-vs-observability" title="Monitoring vs observability">
              <p>
                <strong>Monitoring</strong> watches signals you chose in advance for failures you can predict: a dashboard of
                request rate, an alert when the error ratio passes a line. It answers questions you thought of before the incident.
              </p>
              <p>
                <strong>Observability</strong> is how well you can explain a behaviour you did <em>not</em> predict from what the
                system already emits, without shipping new code. “Why are checkouts from one region slow only when they include a
                gift card?” needs per-request data that carries context: which services a request touched, how long each took and
                what each one decided.
              </p>
              <p>
                The sim is one checkout request. The gateway calls auth, then inventory and pricing in parallel, inventory queries
                Postgres, payment is called last, and an <code>order.placed</code> event goes onto a queue for a worker. A batch of
                1,000 such requests feeds every number in it.
              </p>
              <Row>
                <Show fault="none" view="typical">Show me: a healthy request</Show>
              </Row>
            </Section>

            <Section id="why-tracing" title="Why per-service logs and metrics stopped being enough">
              <p>
                In a monolith, one request runs in one process, so its log lines sit together and a stack trace shows the whole path.
                Split it into{" "}
                <ConceptLink slug="monolith-vs-microservices" className={link}>
                  services
                </ConceptLink>{" "}
                and each service writes its own log and its own metrics. Each one is accurate and none can tell you the path of one
                request: the payment service sees a 503, the gateway sees a 502, and nothing in either record says they were the
                same checkout.
              </p>
              <UncorrelatedLogs />
              <p>
                Matching by timestamp breaks down as soon as requests overlap, which is always. Google’s{" "}
                <a className={link} href="https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/">
                  Dapper paper (2010)
                </a>{" "}
                described the fix that the industry then copied: give each request an id at the edge, pass it on every call, and have
                every service record its work as a <strong>span</strong> tagged with that id. Dapper also introduced the cost
                problem that comes with it, and its answer: record only a sample of requests.
              </p>
              <Analogy items={PARCEL_ANALOGY} />
            </Section>

            <Section id="spans" title="Traces, spans and the critical path">
              <p>
                A <strong>trace</strong> is the tree of spans for one request. Each span has a name, a start and end time, its own
                8-byte span id, the 16-byte trace id it belongs to, its parent’s span id (empty for the root), attributes, events and
                a status of <code>Unset</code>, <code>Ok</code> or <code>Error</code>. Each row in the sim is a span. Click one to see
                its ids.
              </p>
              <DataTable columns={["Span kind", "Meaning", "In the sim"]} rows={SPAN_KINDS} />
              <p>
                The response time is set by the <strong>critical path</strong>: start from the root’s end and walk back to the child
                that finished last, into that child, then on from where it started. Inventory and pricing run side by side, so only
                the slower one counts. Making pricing twice as fast would not move the response by one millisecond.
              </p>
              <Row>
                <Show fault="none" view="typical">Show me: the critical path</Show>
                <Show fault="slowDb" view="worst">Slow the database</Show>
              </Row>
              <p>
                With a slow query the database span and inventory dominate the path. The worker’s consumer span starts after the
                response went out: it belongs to the trace (its parent is the producer span) but holds nobody up. When one consumer
                batch handles messages from many traces, OpenTelemetry suggests span links instead of a single parent.
              </p>
            </Section>

            <Section id="propagation" title="Context propagation: the traceparent header">
              <p>
                For a downstream service to attach its span to the right parent, the caller sends the context along with the call.
                The{" "}
                <a className={link} href="https://www.w3.org/TR/trace-context/">
                  W3C Trace Context Recommendation
                </a>{" "}
                (Level 1, November 2021) standardises it as one HTTP header:
              </p>
              <TraceparentAnatomy />
              <p>
                The parent-id is the span id of the caller, so each hop sends a different header with the same trace id. Select the
                Postgres row in the sim: the header it received ends with inventory’s span id. The flag is the head-sampling decision,
                so every service downstream records or skips the trace in agreement.
              </p>
              <Row>
                <Show view="typical" fault="none" panel="span" sampling="head1">Show me: a header with the flag at 1%</Show>
              </Row>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>tracestate</code>
                    </strong>{" "}
                    carries vendor-specific key-value pairs alongside it: at most 32 list members, and services should pass on at
                    least 512 characters of it.
                  </>,
                  <>
                    <strong>Baggage</strong> (a separate W3C header) carries application key-value pairs such as a tenant id to every
                    downstream service. It travels on every call, so keep it small and never put secrets in it.
                  </>,
                  <>
                    <strong>Queues need it too.</strong> Inject the context into the message headers when producing and extract it
                    when consuming, or the trace stops at the{" "}
                    <ConceptLink slug="message-queue-vs-pubsub" className={link}>
                      queue
                    </ConceptLink>
                    .
                  </>,
                  <>
                    A draft Level 2 (Candidate Recommendation Draft, March 2024) adds a second flag bit saying the trace id is
                    random, which samplers can rely on.
                  </>,
                ]}
              />
            </Section>

            <Section id="three-signals" title="Metrics, logs and traces: what each answers">
              <p>
                <a className={link} href="https://opentelemetry.io/docs/concepts/signals/">
                  OpenTelemetry
                </a>{" "}
                currently supports traces, metrics, logs and baggage, with profiles still under development. They answer different
                questions, and the trace id is what joins them.
              </p>
              <DataTable columns={["Signal", "Answers", "Shape", "Cost"]} rows={SIGNALS} />
              <p>
                Inject the payment fault and look at all three. The RED table says payment errors went from 0% to about 5% and the
                gateway fails 1.8% of requests. The waterfall shows three attempts and the backoff between them. The log line, found by
                its <code>trace_id</code>, says what payment returned.
              </p>
              <Row>
                <Show fault="payFail" panel="red">Show me: the metrics</Show>
                <Show fault="payFail" panel="span">The trace and its log</Show>
              </Row>
              <p>
                Note that payment’s rate went up too, from 16.7 to 17.3 calls a second: each{" "}
                <ConceptLink slug="retries-backoff-jitter" className={link}>
                  retry
                </ConceptLink>{" "}
                is another call, which is exactly the extra load a{" "}
                <ConceptLink slug="circuit-breaker" className={link}>
                  circuit breaker
                </ConceptLink>{" "}
                exists to cut off.
              </p>
            </Section>

            <Section id="sampling" title="Sampling: head-based vs tail-based">
              <p>
                Storing every span of every request is often more expensive than the service itself. So traces are sampled. The
                question is <em>when</em> the decision is made.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Head sampling</strong> decides at the first service, before anything has happened, usually from the
                    trace id (consistent probability sampling): the same id gives the same answer everywhere. It is cheap, since
                    unsampled spans are never recorded, but it can’t know which requests will fail.
                  </>,
                  <>
                    <strong>Tail sampling</strong> buffers every span and decides once the trace is complete: keep it if any span
                    errored, if it was slow, plus a small random baseline. It keeps the evidence, at the price of shipping every span
                    to a stateful collector.
                  </>,
                ]}
              />
              <p>
                In the sim’s batch, 18 requests hit the payment fault. Head sampling at 10% stores about 100 traces and only 3 of the
                18 failures. At 1% it stores 12 traces and none of the failures. Tail sampling stores 30 traces: all 18 failures plus a
                12-trace baseline.
              </p>
              <Row>
                <Show fault="payFail" sampling="head10" panel="sampling">Show me: what head sampling misses</Show>
                <Show fault="slowDb" sampling="tail" panel="sampling">Tail keeps slow traces</Show>
              </Row>
              <p>
                The OpenTelemetry Collector’s{" "}
                <a className={link} href="https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/processor/tailsamplingprocessor">
                  tail sampling processor
                </a>{" "}
                (beta for traces at the time of writing) requires that all spans of a trace reach the same Collector instance, which
                is usually done with a trace-id-aware load-balancing exporter in front. It waits <code>decision_wait</code> (30 s by
                default) before deciding. Large systems often combine both: head-sample to protect the pipeline, then tail-sample
                from what remains.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="red-use" title="What to measure: RED, USE and the golden signals">
            <p>
              Three checklists, each for a different kind of thing. Use RED for every service, USE for every resource it depends on,
              and the golden signals for what users see.
            </p>
            <DataTable columns={["Method", "Apply to", "Measure", "From"]} rows={METHODS} />
            <p>
              The sim’s RED table is computed from the same spans as the waterfall: rate is calls per second over a 60-second window,
              errors are spans with status <code>Error</code>, and duration is p50 and p99 by nearest rank. Duration must be a
              histogram, not an average: see{" "}
              <ConceptLink slug="latency-percentiles" className={link}>
                latency percentiles
              </ConceptLink>{" "}
              for why. With the slow-DB fault, inventory’s p50 stays at 30 ms while its p99 jumps past 400 ms: a classic sign that
              a minority of requests take a slower path.
            </p>
            <Row>
              <Show fault="slowDb" panel="red">Show me: p50 flat, p99 up</Show>
            </Row>
          </Section>

          <Section id="cardinality" title="Cardinality: the metric that costs the most">
            <p>
              Every unique combination of label values is a separate time series. The{" "}
              <a className={link} href="https://prometheus.io/docs/practices/naming/#labels">
                Prometheus docs
              </a>{" "}
              warn: do not use labels for high-cardinality dimensions such as user ids, email addresses or other unbounded sets.
            </p>
            <CodeBlock language="text" caption="How labels multiply (illustrative numbers)" code={CARDINALITY} />
            <p>
              Per-request detail belongs in traces and logs. To jump from a latency spike on a dashboard to an example request,
              attach the trace id as an <strong>exemplar</strong> (an OpenMetrics feature) on the histogram sample instead of as a
              label.
            </p>
          </Section>

          <Section id="alerting" title="Alert on symptoms and SLO burn, not on causes">
            <p>
              The{" "}
              <a className={link} href="https://sre.google/sre-book/monitoring-distributed-systems/">
                Google SRE book
              </a>{" "}
              frames monitoring as two questions, “what’s broken, and why?”, and advises paging on symptoms (what users feel)
              rather than causes (high CPU, a restarted pod). A cause may never hurt users. A symptom always does, whatever caused it.
            </p>
            <p>
              The sharpest symptom alert is an <strong>SLO burn rate</strong>: how fast you are spending the error budget. The{" "}
              <a className={link} href="https://sre.google/workbook/alerting-on-slos/">
                SRE workbook
              </a>{" "}
              suggests paging when the burn rate over one hour is at least 14.4, which spends 2% of a 30-day budget in that hour.
            </p>
            <CodeBlock language="text" caption="The sim’s SLO (illustrative target)" code={BURN_RATE} />
            <p>
              Every fault in the sim makes 18 of 1,000 requests bad: 1.8% against a 0.1% budget is a burn rate of 18, so it pages.
              The slow-DB fault returns 200 OK every time and still pages, because the SLO counts slow as bad. A cause alert on
              database CPU would have missed it if the slowness came from a lock. To size the budget and the traffic behind these
              numbers, see{" "}
              <ConceptLink slug="back-of-envelope-estimation" className={link}>
                back-of-envelope estimation
              </ConceptLink>
              .
            </p>
            <Row>
              <Show fault="slowDb" panel="red">Show me: a page with no errors</Show>
              <Show fault="none" panel="red">No fault: no page</Show>
            </Row>
          </Section>

          <Section id="opentelemetry" title="Instrumenting with OpenTelemetry" collapsible>
            <p>
              OpenTelemetry is the vendor-neutral standard: an API you code against, an SDK that records and exports, and{" "}
              <strong>OTLP</strong>, the wire protocol. The <strong>Collector</strong> sits between services and backends, so you can
              batch, sample or switch vendors without redeploying services. Edge traffic usually enters through an{" "}
              <ConceptLink slug="api-gateway-and-api-styles" className={link}>
                API gateway
              </ConceptLink>
              , which is the natural place to start the trace.
            </p>
            <FlowChain label="Telemetry pipeline" steps={PIPELINE} />
            <p>
              On the JVM the OpenTelemetry Java agent instruments common HTTP clients, servers, JDBC and messaging libraries with no
              code changes, propagates <code>traceparent</code> by default, and can put <code>trace_id</code> and{" "}
              <code>span_id</code> into the logging MDC. Manual spans are for your own business operations:
            </p>
            <CodeBlock language="kotlin" caption="A manual span around a payment call" code={SPAN_CODE} />
            <CodeBlock language="kotlin" caption="Propagating context by hand" code={INJECT_CODE} />
            <SubHeading>What to put on a span</SubHeading>
            <p>
              Use the OpenTelemetry semantic conventions for standard attributes (HTTP method, route, status code, database system)
              so backends can group them. Add your own low-cardinality business attributes. High-cardinality ones such as an order id
              are fine on spans, which are stored per request, unlike metric labels.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: which signal, and which sampling?">
          <SubHeading>Which signal answers the question?</SubHeading>
          <DecisionTable options={SIGNAL_OPTIONS} rows={SIGNAL_DECISIONS} />
          <SubHeading>Head or tail sampling?</SubHeading>
          <DecisionTable options={SAMPLING_OPTIONS} rows={SAMPLING_DECISIONS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Alert on metrics, investigate with traces, explain with logs, and make sure all three carry the same trace id.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="common-mistakes" title="Common mistakes">
            <PitfallList items={MISTAKES} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </TracingProvider>
    </ConceptPage>
  );
}
