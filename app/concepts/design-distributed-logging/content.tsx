/** Text and data for the distributed logging case study, kept apart from its layout in page.tsx. */
import { Archive, Database, HardDrive, Layers, ListOrdered, Search, Server, Cpu } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import { ESTIMATE_DEFAULTS, estimate } from "@/lib/sim/distributed-logging";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });
const fmt = (n: number, digits = 0) => n.toLocaleString("en", { maximumFractionDigits: digits, minimumFractionDigits: digits });

// ---------------------------------------------------------------- requirements

export const FUNCTIONAL: React.ReactNode[] = [
  <>
    <strong>Ingest</strong> log lines from every host and container in the fleet: application logs, access logs and audit logs.
  </>,
  <>
    <strong>Search</strong> by time range, service, environment, level and free text (&ldquo;every line containing{" "}
    <code>payment declined</code> from checkout in the last hour&rdquo;), and jump from a line to its trace by <code>trace_id</code>.
  </>,
  <>
    <strong>Tail live</strong>: follow one service&apos;s logs as they arrive, like <code>tail -f</code> across many hosts.
  </>,
  <>
    <strong>Alert on patterns</strong>: &ldquo;more than 50 <code>OutOfMemoryError</code> lines in 5 minutes&rdquo; pages someone.
  </>,
  <>Metrics dashboards and distributed tracing are named and kept out of scope; they are separate signals with their own stores.</>,
];

export const NON_FUNCTIONAL: Term[] = [
  { term: "Ingest throughput, with bursts", detail: "Tens of thousands of lines a second normally, and roughly ten times that during an incident, exactly when the logs matter most." },
  { term: "Freshness of seconds", detail: "A line should be searchable a few seconds after it is written. During a burst it may fall behind, but it must catch up." },
  { term: "Durability depends on the log", detail: "Audit and security logs must never be lost; debug logs are best effort and can be shed under load." },
  { term: "Never slow down the app", detail: "Logging is a side effect. A logging outage must not become an application outage." },
  { term: "Retention and cost", detail: "Days searchable quickly, months (or years for audit) kept cheaply. Storage is the biggest line on the bill." },
  { term: "Multi-tenant isolation", detail: "One noisy team or tenant can't starve the others' ingest or queries, and can't read their logs." },
];

// ---------------------------------------------------------------- estimates

export const E = estimate(ESTIMATE_DEFAULTS);
const A = ESTIMATE_DEFAULTS;
/** Kafka keeps a day of raw lines, three replicas, so indexers can replay after an outage. */
export const KAFKA_REPLAY_TB = (E.rawGbPerDay * 3) / 1_000;

export const ASSUMPTION_ROWS: DataTableRow[] = [
  row("fleet", "Fleet", `${fmt(A.hosts)} hosts, ${A.linesPerHostPerS} lines/s each on average, ${A.bytesPerLine} bytes per JSON line`),
  row("peak", "Peak", `${A.peakFactor}× the average during an incident`),
  row("compression", "Compression", `${A.compression}:1 on raw log text (repetitive text compresses well; varies a lot by content)`),
  row("retention", "Retention", `${A.hotDays} days hot (fast search), ${A.coldDays} days cold; audit logs kept longer`),
];

export const ESTIMATE_ROWS: DataTableRow[] = [
  row("rate", "Lines per second", `${fmt(A.hosts)} × ${A.linesPerHostPerS}`, `${fmt(E.linesPerS)} lines/s, ${fmt(E.peakLinesPerS)} at peak`),
  row("bytes", "Ingest bandwidth", `${fmt(E.linesPerS)} × ${A.bytesPerLine} B`, `${fmt(E.mbPerS)} MB/s, ${fmt(E.peakMbPerS)} MB/s at peak`),
  row("day", "Raw volume per day", `${fmt(E.mbPerS)} MB/s × 86,400 s`, `≈ ${fmt(E.rawGbPerDay / 1_000, 2)} TB/day (${fmt(E.linesPerDay / 1e9, 2)} billion lines)`),
  row("compressed", "Compressed per day", `${fmt(E.rawGbPerDay)} GB ÷ ${A.compression}`, `≈ ${fmt(E.compressedGbPerDay)} GB/day`),
  row(
    "hot",
    `Hot, full-text index (${A.hotDays} days)`,
    `${fmt(E.rawGbPerDay)} GB × 1.1 (source + index) × 2 (one replica) × ${A.hotDays}`,
    `≈ ${fmt(E.fullTextHotTb, 1)} TB on SSD`,
  ),
  row("cold", `Cold (${A.coldDays} days)`, `compressed archive: ${fmt(E.compressedGbPerDay)} GB × ${A.coldDays}; searchable copy: ${fmt(E.rawGbPerDay)} GB × 1.1 × ${A.coldDays}`, `≈ ${fmt(E.coldTb, 1)} TB archived, or ${fmt(E.coldSearchableTb)} TB kept searchable`),
  row("kafka", "Kafka replay buffer", `one day of raw lines × 3 replicas`, `≈ ${fmt(KAFKA_REPLAY_TB, 1)} TB`),
];

// ---------------------------------------------------------------- API

export const LOG_LINE_JSON = `
{
  "timestamp": "2026-12-27T10:15:42.318Z",
  "service": "checkout",
  "env": "prod",
  "host": "checkout-7f9c-2",
  "level": "ERROR",
  "message": "payment declined orderId=ord_8812 reason=insufficient_funds",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "logger": "com.example.checkout.PaymentService"
}
`;

export const INGEST_HTTP = `
POST /v1/logs/batch
Authorization: Bearer <tenant token>
Content-Type: application/x-ndjson
Content-Encoding: gzip

{"timestamp":"2026-12-27T10:15:42.318Z","service":"checkout","level":"ERROR","message":"payment declined ..."}
{"timestamp":"2026-12-27T10:15:42.401Z","service":"checkout","level":"INFO","message":"order created ..."}
... (up to a few thousand lines or 1 MB per batch)

202 Accepted
{ "accepted": 2048 }

429 Too Many Requests        <- tenant over its ingest quota
Retry-After: 5
`;

export const LOGQL = `{service="checkout", env="prod"} |= "payment declined"`;

export const ES_QUERY = `
POST /logs-checkout-prod/_search
{
  "query": {
    "bool": {
      "filter": [
        { "term": { "level": "ERROR" } },
        { "range": { "@timestamp": { "gte": "now-1h" } } }
      ],
      "must": [{ "match_phrase": { "message": "payment declined" } }]
    }
  },
  "sort": [{ "@timestamp": "desc" }],
  "size": 100
}
`;

// ---------------------------------------------------------------- data model

export const DATA_MODEL_ROWS: DataTableRow[] = [
  row(
    "stream",
    "Log stream (Loki)",
    <>
      A unique set of labels, e.g. <code>{`{service="checkout", env="prod", level="error"}`}</code>
    </>,
    "Lines of one stream are appended to compressed chunks; the index maps labels and time to chunk references only.",
  ),
  row(
    "index",
    "Time-partitioned index",
    <>
      Elasticsearch data stream <code>logs-checkout-prod</code> with backing indices like <code>.ds-logs-checkout-prod-2026.12.27-000001</code>;
      in Loki, one TSDB index per period (24 h in its example schema config)
    </>,
    "Rolled over by size or age; dropping old data is deleting a whole index or table, never deleting rows.",
  ),
  row("chunks", "Chunks / segments", "Compressed blocks of lines, a few MB each, in object storage (Loki) or on search nodes, later in snapshots (Elasticsearch)", "Immutable once written, which makes them cheap to cache, copy and tier."),
  row("tenant", "Tenant", "tenant_id on every line; separate indices or a tenant header (Loki's X-Scope-OrgID)", "Quotas, retention and access control are per tenant."),
  row("rules", "Alert rules", "rule_id, tenant_id, query, window, threshold, notify", "Small, relational; evaluated continuously against the stream or the store."),
];

export const FIELD_ROWS: DataTableRow[] = [
  row("labels", "Indexed labels (low cardinality)", "service, env, cluster, level, region", "Few values each; selects which streams or indices to read."),
  row("fields", "Structured fields (high cardinality)", "trace_id, user_id (hashed), order_id, status code, latency", "Stored with the line; full-text stores can index them as keywords, Loki keeps them in the line or as structured metadata (schema v13 and the TSDB index), never as labels."),
  row("text", "Message text", "free-form message, stack trace", "Full-text indexed, or scanned with a line filter."),
];

// ---------------------------------------------------------------- high-level design

export const PIPELINE_FLOW: FlowStep[] = [
  { label: "App", detail: "JSON to stdout or a file", icon: Server },
  { label: "Agent", detail: "Fluent Bit / Vector / OTel Collector, disk buffer", icon: HardDrive, tone: "side" },
  { label: "Kafka", detail: "partitioned, days of retention", icon: ListOrdered, tone: "primary" },
  { label: "Indexers", detail: "parse, redact, batch, write", icon: Cpu, tone: "side" },
  { label: "Hot store", detail: "Elasticsearch / OpenSearch or Loki", icon: Database, tone: "success" },
  { label: "Object storage", detail: "cold chunks, snapshots", icon: Archive, tone: "primary" },
];

export const QUERY_FLOW: FlowStep[] = [
  { label: "UI / alert rule", detail: "query or tail", icon: Search },
  { label: "Query service", detail: "auth, tenant, limits", icon: Layers },
  { label: "Hot store", detail: "recent days", icon: Database, tone: "success" },
  { label: "Cold tier", detail: "older, slower", icon: Archive, tone: "primary" },
];

// ---------------------------------------------------------------- the burst

export const BURST_ANALOGY: AnalogyItem[] = [
  { analogy: "A post office in the holiday rush", stands_for: "the logging pipeline during an incident, when every service logs ten times more" },
  { analogy: "Each street's post box, with limited room", stands_for: "the agent's buffer on each host (memory is small; a disk spool is large)" },
  { analogy: "The van that empties post boxes into the sorting hall", stands_for: "agents forwarding batches into Kafka, at a limited rate" },
  { analogy: "Sacks piling up in the sorting hall, which has plenty of floor space", stands_for: "Kafka consumer lag: kept for days, so nothing is lost while it grows" },
  { analogy: "The sorters at their desks", stands_for: "indexer consumers, one per partition; more desks need more partitions" },
  { analogy: "A full post box: refuse the letter, throw away flyers first, or make the sender wait at the box", stands_for: "the overload policy: drop newest, drop debug first, or block the app" },
];

export const POLICY_ROWS: DataTableRow[] = [
  row("block", "Block", "Nothing (the app waits)", "Request threads stall on a log call; a logging problem becomes an outage", "Vector's default when_full: block; Logback AsyncAppender with neverBlock=false"),
  row("drop-newest", "Drop newest", "A share of every level, errors included", "Errors from the incident are lost along with the noise", "Vector when_full: drop_newest; Logback neverBlock=true"),
  row("drop-debug", "Drop by level", "Debug first, then info", "Debug detail from the incident window is gone", "Logback AsyncAppender's default discardingThreshold drops TRACE/DEBUG/INFO when under 20% of the queue is left"),
  row("sample", "Sample early", "Most debug and info, evenly", "Counts from sampled levels must be scaled back up", "Sampling or rate-limit filters in the agent (e.g. a throttle per stream)"),
  row("disk", "Spill to disk", "Nothing, until the disk is full", "Lines arrive late; disk I/O on the host; still bounded", "Fluent Bit storage.type filesystem; Vector disk buffer"),
];

// ---------------------------------------------------------------- snippets

export const KOTLIN_MDC = `
import net.logstash.logback.argument.StructuredArguments.kv
import org.slf4j.LoggerFactory
import org.slf4j.MDC

class PaymentService {
    private val log = LoggerFactory.getLogger(PaymentService::class.java)

    fun charge(orderId: String, traceId: String, amountCents: Long) {
        // Every line logged inside the block carries trace_id as a JSON field.
        MDC.putCloseable("trace_id", traceId).use {
            log.info("charging card orderId={} amountCents={}", orderId, amountCents)
            // kv() also adds the value as its own JSON field, so it can be filtered on.
            log.warn("payment declined {}", kv("order_id", orderId))
        }
    }
}
`;

export const LOGBACK_XML = `
<configuration>
  <!-- One JSON object per line on stdout; MDC entries such as trace_id become fields. -->
  <appender name="JSON" class="ch.qos.logback.core.ConsoleAppender">
    <encoder class="net.logstash.logback.encoder.LogstashEncoder"/>
  </appender>

  <!-- Request threads only enqueue; a background thread writes. -->
  <appender name="ASYNC" class="ch.qos.logback.classic.AsyncAppender">
    <queueSize>8192</queueSize>            <!-- default 256 -->
    <!-- discardingThreshold left at its default: once under 20% of the queue is free,
         TRACE, DEBUG and INFO events are dropped and WARN/ERROR kept. -->
    <neverBlock>true</neverBlock>          <!-- default false: a full queue blocks the caller -->
    <appender-ref ref="JSON"/>
  </appender>

  <root level="INFO"><appender-ref ref="ASYNC"/></root>
</configuration>
`;

export const FLUENT_BIT_CONF = `
[SERVICE]
    storage.path              /var/lib/fluent-bit/buffer
    storage.max_chunks_up     128

[INPUT]
    Name                      tail
    Path                      /var/log/containers/*.log
    storage.type              filesystem   # chunks spill to disk, not only memory

[OUTPUT]
    Name                      kafka
    Match                     *
    Brokers                   kafka-1:9092,kafka-2:9092
    Topics                    logs
    storage.total_limit_size  1G           # when full, the oldest chunks are discarded
`;

// ---------------------------------------------------------------- how to decide

export const INDEX_OPTIONS = ["Full-text index (Elasticsearch / OpenSearch)", "Label index + chunk scan (Loki)"];

export const INDEX_ROWS: DecisionRow[] = [
  {
    question: "How do people search: by known labels and a time range, or for arbitrary strings across everything?",
    answers: {
      "Full-text index (Elasticsearch / OpenSearch)": "Arbitrary terms over wide ranges, often without knowing which service logged them.",
      "Label index + chunk scan (Loki)": "Narrow first by service, env and time, then grep inside that slice.",
    },
    examples: {
      "Full-text index (Elasticsearch / OpenSearch)": "A security analyst searches 30 days of every service for one leaked API key prefix or one IP address.",
      "Label index + chunk scan (Loki)": "An on-call engineer opens checkout's prod logs for the last 15 minutes and filters for \"timeout\".",
    },
  },
  {
    question: "Which costs more for you: storage and ingest CPU, or query time?",
    answers: {
      "Full-text index (Elasticsearch / OpenSearch)": "Query speed is worth paying for at ingest: every term is indexed once, on replicated SSDs.",
      "Label index + chunk scan (Loki)": "Ingest and storage dominate: a tiny index and compressed chunks in object storage are far cheaper.",
    },
    examples: {
      "Full-text index (Elasticsearch / OpenSearch)": "A support team runs hundreds of ad-hoc searches a day over customer-facing service logs.",
      "Label index + chunk scan (Loki)": "A platform team keeps terabytes a day of Kubernetes logs that are read only when something breaks.",
    },
  },
  {
    question: "Do you need relevance, aggregations over fields, or analytics on log content?",
    answers: {
      "Full-text index (Elasticsearch / OpenSearch)": "Yes: term and field aggregations, top values, histograms, all from the index.",
      "Label index + chunk scan (Loki)": "Mostly counts and rates over label sets and simple parsed fields at query time.",
    },
    examples: {
      "Full-text index (Elasticsearch / OpenSearch)": "A dashboard of the top 10 error messages by count per customer tier, refreshed every minute.",
      "Label index + chunk scan (Loki)": "An alert on the rate of level=\"error\" lines per service over 5 minutes.",
    },
  },
  {
    question: "Are your high-cardinality values (user ids, trace ids) things you filter on often?",
    answers: {
      "Full-text index (Elasticsearch / OpenSearch)": "Yes: index them as keyword fields and look them up directly.",
      "Label index + chunk scan (Loki)": "Rarely: keep them out of labels and find them with a line filter inside a narrowed stream.",
    },
    examples: {
      "Full-text index (Elasticsearch / OpenSearch)": "Customer support looks up every log line for one user id across all services.",
      "Label index + chunk scan (Loki)": "Following a trace_id from a trace view into the logs of the two services it touched.",
    },
  },
];

export const OVERLOAD_OPTIONS = ["Block (backpressure)", "Shed (drop or sample)"];

export const OVERLOAD_ROWS: DecisionRow[] = [
  {
    question: "Is every line legally or financially required?",
    answers: {
      "Block (backpressure)": "Yes: losing one is worse than slowing down; but block a durable queue, not request threads.",
      "Shed (drop or sample)": "No: it is diagnostic, and a gap in debug output is acceptable.",
    },
    examples: {
      "Block (backpressure)": "Audit records of who changed a bank payee, written through a disk-backed queue that is monitored and alerted on.",
      "Shed (drop or sample)": "Debug lines from a recommendation service during a traffic spike.",
    },
  },
  {
    question: "Who waits when the buffer is full?",
    answers: {
      "Block (backpressure)": "A pipeline stage that can pause safely, such as an agent tailing a file that stays on disk.",
      "Shed (drop or sample)": "A user request: it must never wait on logging.",
    },
    examples: {
      "Block (backpressure)": "Fluent Bit pausing a tail input while its buffer is full: the file on disk holds the lines until it resumes (unless it is rotated away first).",
      "Shed (drop or sample)": "A checkout API's request thread calling log.info() during a payment-provider outage.",
    },
  },
  {
    question: "Can the source replay what it couldn't send?",
    answers: {
      "Block (backpressure)": "Yes: pausing only delays, because the data is still at the source.",
      "Shed (drop or sample)": "No: the line exists only in memory, so it is sent or lost.",
    },
    examples: {
      "Block (backpressure)": "An indexer pausing its Kafka consumer: the lines wait in the topic for days.",
      "Shed (drop or sample)": "An in-process async appender queue that would otherwise block the app.",
    },
  },
];

// ---------------------------------------------------------------- bottlenecks

export const BOTTLENECK_ROWS: DataTableRow[] = [
  row("burst", "Incident bursts (10×)", "Disk buffers on agents, Kafka as the shock absorber, autoscale indexers on consumer lag", "Freshness degrades during the burst; partitions cap indexer parallelism"),
  row("index", "Indexing CPU", "Index fewer fields (or labels only); bigger batches; drop debug before indexing", "Slower or less flexible queries"),
  row("hot", "Hot storage size", "Short hot tier, then rollover to cheaper tiers; compress (e.g. Elasticsearch best_compression)", "Older searches are slower; cold restores take time"),
  row("cardinality", "Label / field cardinality", "Allow-list labels; keep ids in the line or structured metadata", "Some filters become scans"),
  row("noisy", "One noisy tenant", "Per-tenant ingest rate limits and query limits; separate partitions for big tenants", "That tenant gets 429s or sampled logs"),
  row("query", "Expensive queries", "Require a time range and label selector; cap scanned bytes per query; split by time and run in parallel", "Some broad searches are refused or slow"),
];

// ---------------------------------------------------------------- follow-ups

export const FOLLOW_UPS: Term[] = [
  {
    term: "How do you keep PII and secrets out of the logs?",
    detail: (
      <>
        Don&apos;t log them in the first place: OWASP&apos;s Logging Cheat Sheet lists session ids, access tokens, passwords, encryption keys, card
        data and sensitive personal data as things to remove, mask, hash or encrypt rather than log. As a second line of defence, redact known
        patterns (card numbers, tokens, emails) in the agent or indexer, before anything is stored, and restrict who can search which indices.
      </>
    ),
  },
  {
    term: "How do you cut the volume of noisy logs?",
    detail:
      "Drop debug in production unless switched on per service; sample repetitive info lines (keep 1 in N, record N so counts can be scaled); deduplicate identical lines in a window into one line with a count; and turn high-volume access logs into metrics where only rates matter.",
  },
  {
    term: "How do you stop one tenant from hurting the others?",
    detail:
      "Per-tenant ingest quotas at the gateway (429 with Retry-After), per-tenant partitions or topics for the largest ones, per-tenant query limits (bytes scanned, concurrency), and per-tenant retention. Loki identifies the tenant on every request with the X-Scope-OrgID header.",
  },
  {
    term: "How does log-based alerting work?",
    detail:
      "A rule evaluator runs each rule's query on a schedule over a short window (count of lines matching a pattern, or a rate by service) and fires when it crosses a threshold. For lower latency, evaluate simple pattern rules on the stream itself, consuming Kafka before indexing. Prefer alerting on metrics derived from logs to alerting on single lines.",
  },
  {
    term: "How does live tail work?",
    detail:
      "Don't poll the index: subscribe to the stream. The query service pushes new matching lines over a WebSocket, filtered from the ingest path (Loki's tail endpoint works this way), with a rate cap so a tail on a noisy service doesn't flood the browser.",
  },
  {
    term: "How do you handle multiple regions?",
    detail:
      "Ingest and store in the region where logs are produced (cheaper egress, data-residency rules), and federate queries across regions in the query service. Replicate only audit logs, or only to a central security store.",
  },
];

// ---------------------------------------------------------------- mistakes and takeaways

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Writing logs synchronously on request threads",
    consequence: "A slow disk or a stalled log shipper adds latency to every request, and a full buffer blocks them outright. Enqueue in-process and let a background thread write.",
  },
  {
    mistake: "Making high-cardinality values into labels",
    consequence: "user_id or trace_id as a Loki label creates a stream per value: a huge index and thousands of tiny chunks. Keep labels to a few bounded values.",
  },
  {
    mistake: "Logging PII, tokens or passwords",
    consequence: "Every log reader, backup and cold tier now holds secrets, for the whole retention period. Mask or omit at the source; redact in the pipeline as a backstop.",
  },
  {
    mistake: "No plan for when the pipeline falls behind",
    consequence: "Without bounded buffers and a chosen policy, the default is whatever the library does: block the app, or drop errors along with debug.",
  },
  {
    mistake: "Trusting host timestamps blindly",
    consequence: "Clock skew between hosts reorders lines across services. Synchronise clocks, record both event time and ingest time, and correlate by trace_id rather than by time alone.",
  },
  {
    mistake: "Unstructured text lines",
    consequence: "Parsing free text with regexes at query time is slow and brittle, and user input with newlines can forge fake entries. Log JSON with fixed field names.",
  },
  {
    mistake: "One retention for everything",
    consequence: "Keeping debug logs as long as audit logs multiplies storage cost. Set retention per log class and per tenant.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "The pipeline is app → local agent → Kafka → indexers → hot store → object storage; each hop buffers so the next can fall behind without losing data.",
  "Size for the incident, not the average: bursts are 10× and arrive exactly when logs are needed. Kafka absorbs the burst; partitions cap how fast indexers can drain it.",
  "Decide the overload policy up front: never block request threads; shed debug before errors; spill to disk where lines must not be lost.",
  "A full-text index makes any search fast but costs several times the storage and CPU; a label-only index is cheap and needs queries narrowed by labels and time.",
  "Partition storage by time (and tenant) so retention is dropping whole indices or chunks, and tier hot days to SSD, older days to object storage.",
  "Structured JSON lines with a trace_id link logs to traces; keep PII and secrets out of them entirely.",
];
