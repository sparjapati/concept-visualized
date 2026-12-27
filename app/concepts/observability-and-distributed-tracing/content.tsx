/** Text and data for the observability and distributed tracing page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const PARCEL_ANALOGY: AnalogyItem[] = [
  { analogy: "A parcel gets one tracking number when it is handed in at the counter", stands_for: "the trace id, created by the first service" },
  { analogy: "and that number is printed on a label stuck to the box, so every depot can read it", stands_for: "the traceparent header carried on each call" },
  { analogy: "Each depot scans the box in and out, noting the times and which depot sent it", stands_for: "a span with start, end and parent span id" },
  { analogy: "A box split into two lighter boxes for two vans travels in parallel", stands_for: "parallel child calls" },
  { analogy: "The delivery date is set by the slowest chain of hand-offs, not by the sum of all scans", stands_for: "the critical path" },
  { analogy: "The depot's own counters (boxes per hour, boxes damaged) say a depot has a problem but not which parcel", stands_for: "metrics" },
  { analogy: "and its notebook of remarks says what happened but only inside that depot", stands_for: "logs" },
  { analogy: "Keeping the full scan history of only some parcels, chosen at the counter", stands_for: "head sampling" },
  { analogy: "or keeping every history for a week and then throwing away the ones that arrived on time", stands_for: "tail sampling" },
];

export const SIGNALS: DataTableRow[] = [
  row("metrics", <strong key="s">Metrics</strong>, "Is something wrong, how much, since when?", "Aggregated numbers per time window: counters, gauges, histograms", "Cheap per request; cost grows with label combinations (cardinality)"),
  row("logs", <strong key="s">Logs</strong>, "What exactly happened inside this service?", "Timestamped records, ideally structured, with trace and span ids", "Grows with every event logged; free text is hard to query"),
  row("traces", <strong key="s">Traces</strong>, "Where did this one request spend its time, and which hop failed?", "A tree of spans sharing one trace id across services", "Grows with request volume, so it is usually sampled"),
  row("profiles", <strong key="s">Profiles</strong>, "Which function burns the CPU or allocates the memory?", "Stack samples over time", "Still under development as an OpenTelemetry signal"),
];

export const SPAN_KINDS: DataTableRow[] = [
  row("server", <code key="c">SERVER</code>, "Handles an incoming synchronous call", "gateway GET /checkout, payment POST /charge"),
  row("client", <code key="c">CLIENT</code>, "Makes an outgoing synchronous call", "inventory’s SELECT stock to Postgres"),
  row("producer", <code key="c">PRODUCER</code>, "Creates a job to be processed later", "gateway publish order.placed"),
  row("consumer", <code key="c">CONSUMER</code>, "Processes a producer’s job, possibly long after it ended", "worker process order.placed"),
  row("internal", <code key="c">INTERNAL</code>, "Work inside one process (the default kind)", "Rendering a receipt template"),
];

export const METHODS: DataTableRow[] = [
  row("red", <strong key="s">RED</strong>, "Each service (request-driven)", "Rate, Errors, Duration", "Tom Wilkie (2015), for microservices"),
  row("use", <strong key="s">USE</strong>, "Each resource (CPU, disk, pool, queue)", "Utilization, Saturation, Errors", "Brendan Gregg, for finding bottlenecks"),
  row("golden", <strong key="s">Four golden signals</strong>, "A user-facing system", "Latency, traffic, errors, saturation", "Google SRE book, chapter 6"),
];

export const CARDINALITY = `http_requests_total{route, method, status}     # 20 routes × 4 methods × 6 statuses
  per instance:                                  480 series
  × 50 instances:                             24,000 series   fine

+ user_id label, 1,000,000 users:   24,000 × 1,000,000 = 24 billion series   (each one stored and indexed)`;

export const PIPELINE: FlowStep[] = [
  { label: "Service + OTel SDK", detail: "creates spans, metrics, logs" },
  { label: "OTLP", detail: "gRPC or HTTP export" },
  { label: "Collector", detail: "receive → process (batch, tail_sampling) → export" },
  { label: "Backends", detail: "trace store, metrics TSDB, log index" },
];

export const SPAN_CODE = `val tracer = GlobalOpenTelemetry.getTracer("checkout")

fun charge(order: Order): Receipt {
    val span = tracer.spanBuilder("POST /charge")
        .setSpanKind(SpanKind.CLIENT)
        .setAttribute("order.id", order.id)
        .startSpan()
    return try {
        // While the scope is open, this span is the current context: an instrumented
        // HTTP client adds traceparent: 00-<trace id>-<this span id>-<flags> to the call.
        span.makeCurrent().use { paymentClient.charge(order) }
    } catch (e: Exception) {
        span.recordException(e)
        span.setStatus(StatusCode.ERROR)
        throw e
    } finally {
        span.end()
    }
}`;

export const INJECT_CODE = `// Without auto-instrumentation: write the current context into the outgoing headers yourself.
val setter = TextMapSetter<HttpRequest.Builder> { builder, key, value -> builder?.header(key, value) }

val request = HttpRequest.newBuilder(URI("https://payment.internal/charge"))
    .also { openTelemetry.propagators.textMapPropagator.inject(Context.current(), it, setter) }
    .POST(body)
    .build()`;

export const BURN_RATE = `SLO:          99.9% of checkouts succeed within 400 ms, over 30 days
Error budget: 0.1% of requests
Burn rate:    bad fraction ÷ 0.1%       (1× spends the budget in exactly 30 days)

Page when:    burn rate ≥ 14.4 over 1 h (and over 5 min, so it stops paging once fixed)
              = 2% of the 30-day budget gone in one hour`;

export const SIGNAL_OPTIONS = ["Metrics", "Logs", "Traces"];
export const SIGNAL_DECISIONS: DecisionRow[] = [
  {
    question: "Do you need to know that something is wrong, and wake someone?",
    answers: { Metrics: "Yes: cheap, always on, aggregatable for alerting", Logs: "Only for rare events no metric counts", Traces: "No: sampled, so counts from them are estimates" },
    examples: {
      Metrics: "Checkout error ratio crosses its SLO burn rate and pages on-call",
      Logs: "Alert on the single line “certificate expires in 7 days”",
      Traces: "Never page on “traces with errors per minute” after 10% head sampling",
    },
  },
  {
    question: "Is the question about one specific request or user?",
    answers: { Metrics: "No: a user id label explodes cardinality", Logs: "Yes, within one service", Traces: "Yes, across every service it touched" },
    examples: {
      Metrics: "Per-route latency histograms, never per customer",
      Logs: "Support pastes an order id; you grep the payment service’s logs for it",
      Traces: "Support pastes a trace id from the error page; one view shows all eight hops",
    },
  },
  {
    question: "Is the slowness or failure spread across several services?",
    answers: { Metrics: "Shows which service’s p99 moved", Logs: "Only if every line carries the trace id", Traces: "Yes: the waterfall shows the critical path" },
    examples: {
      Metrics: "inventory p99 jumps from 42 ms to 430 ms on the dashboard",
      Logs: "Search trace_id=… across services to read each one’s own explanation",
      Traces: "The waterfall shows the DB query holding up payment and the response",
    },
  },
  {
    question: "Do you need the detail of what the code decided?",
    answers: { Metrics: "No: a number has no context", Logs: "Yes: messages, inputs, stack traces", Traces: "Partly: attributes and span events" },
    examples: {
      Metrics: "payment_errors_total rose; it can’t say why",
      Logs: "“charge declined: card expired” with the gateway’s response code",
      Traces: "A span event “retry scheduled, backoff 50 ms” on the payment span",
    },
  },
];

export const SAMPLING_OPTIONS = ["Head sampling", "Tail sampling"];
export const SAMPLING_DECISIONS: DecisionRow[] = [
  {
    question: "Must every error and slow request be kept for debugging?",
    answers: { "Head sampling": "No: a p% sample keeps about p% of the errors too", "Tail sampling": "Yes: policies keep traces with errors or high latency" },
    examples: {
      "Head sampling": "An internal reporting service where a 1% sample shows typical behaviour",
      "Tail sampling": "Checkout: every failed payment trace is evidence for an incident",
    },
  },
  {
    question: "Can you run stateful collectors that hold whole traces?",
    answers: { "Head sampling": "Not needed: each service decides from the trace id", "Tail sampling": "Yes: every span of a trace must reach the same collector, held in memory until the decision" },
    examples: {
      "Head sampling": "A small team exporting straight from the SDK to a hosted backend",
      "Tail sampling": "A collector tier behind a trace-id-aware load-balancing exporter",
    },
  },
  {
    question: "What does exporting every span cost at your volume?",
    answers: { "Head sampling": "Unsampled spans are never recorded or sent: lowest cost", "Tail sampling": "Every span is sent to the collectors before most are dropped" },
    examples: {
      "Head sampling": "A 200,000 requests/s ad server that only needs a statistical picture",
      "Tail sampling": "A 2,000 requests/s payments API where network and memory are affordable",
    },
  },
  {
    question: "Do you need the decision to be consistent with no coordination?",
    answers: { "Head sampling": "Yes: it travels as the sampled flag in traceparent", "Tail sampling": "Decided once, centrally, after the trace ends" },
    examples: {
      "Head sampling": "Gateway samples 5%; every downstream service honours the flag",
      "Tail sampling": "Head-sample 25% to protect the pipeline, then tail-sample errors from that",
    },
  },
];

export const MISTAKES: Pitfall[] = [
  { mistake: "Putting user ids, trace ids or raw URLs in metric labels", consequence: "Every distinct value is a new time series. The metrics store runs out of memory, or the bill explodes. Put per-request ids in traces, logs and exemplars." },
  { mistake: "Alerting on causes (CPU 80%, one pod restarted) instead of user-visible symptoms", consequence: "Pages that need no action train people to ignore pages, while a real outage with normal CPU pages nobody." },
  { mistake: "Head sampling at 1% and expecting to find the failed request", consequence: "About 99% of error traces are dropped before anyone knew they were errors. Use tail sampling for errors and slow traces." },
  { mistake: "Not propagating context across a queue or a thread pool", consequence: "The trace breaks in two at the queue and the consumer starts a new trace. Inject the context into message headers and carry it onto the worker thread." },
  { mistake: "Logs without trace and span ids", consequence: "You can find the trace or the log, but not hop from one to the other during an incident." },
  { mistake: "Counting only the first attempt in RED metrics", consequence: "Retries hide a failing dependency: the caller looks healthy while the callee serves three times the traffic." },
  { mistake: "Averaging latency percentiles across instances", consequence: "The result is not a percentile of anything. Merge histograms, then take the quantile." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Monitoring answers questions you planned for. Observability lets you ask new ones about a request from the telemetry it left behind.",
  "Metrics tell you that something is wrong, traces where a request spent its time, logs why that service behaved as it did. Join them with the trace id.",
  "Trace context travels with each call as traceparent: version, 16-byte trace id, the caller’s 8-byte span id and the sampled flag.",
  "The critical path, not the sum of span durations, sets the response time. Speeding up an off-path span changes nothing.",
  "Head sampling is cheap but blind to outcomes. Tail sampling keeps errors and slow traces but needs every span of a trace in one stateful collector.",
  "Use RED per service, USE per resource, keep labels low-cardinality, and page on SLO burn rate, not on causes.",
];
