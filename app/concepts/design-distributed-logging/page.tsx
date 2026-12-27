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
import { TermList } from "@/components/concept/term-list";
import { IndexPanel, RetentionPanel } from "@/components/sims/distributed-logging/deep-dive-panels";
import { PipelineSim } from "@/components/sims/distributed-logging/pipeline-sim";
import { PipelineProvider, ShowMePipeline } from "@/components/sims/distributed-logging/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import type { PipelineConfig } from "@/lib/sim/distributed-logging";
import { conceptMetadata } from "@/lib/metadata";
import {
  ASSUMPTION_ROWS,
  BOTTLENECK_ROWS,
  BURST_ANALOGY,
  DATA_MODEL_ROWS,
  E,
  ES_QUERY,
  ESTIMATE_ROWS,
  FIELD_ROWS,
  FLUENT_BIT_CONF,
  FOLLOW_UPS,
  FUNCTIONAL,
  INDEX_OPTIONS,
  INDEX_ROWS,
  INGEST_HTTP,
  KOTLIN_MDC,
  LOG_LINE_JSON,
  LOGBACK_XML,
  LOGQL,
  NON_FUNCTIONAL,
  OVERLOAD_OPTIONS,
  OVERLOAD_ROWS,
  PIPELINE_FLOW,
  PITFALLS,
  POLICY_ROWS,
  QUERY_FLOW,
  TAKEAWAYS,
} from "./content";

const SLUG = "design-distributed-logging";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ patch, children }: { patch: Partial<PipelineConfig>; children: React.ReactNode }) {
  return <ShowMePipeline action={{ type: "demo", patch }}>{children}</ShowMePipeline>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function DistributedLoggingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <div className="max-w-3xl space-y-14">
        <Section id="requirements" title="Requirements">
          <p>
            &ldquo;Design a logging system&rdquo; sounds like storage, but the hard parts are the edges: thousands of hosts writing at once, an
            incident that multiplies the volume exactly when people need to search it, and a bill that grows with every day kept. Pin down
            what must be searchable, how fast, and what may be lost.
          </p>
          <SubHeading>Functional</SubHeading>
          <BulletList spacing="relaxed" items={FUNCTIONAL} />
          <SubHeading>Non-functional</SubHeading>
          <TermList items={NON_FUNCTIONAL} />
        </Section>

        <Section id="estimates" title="Back-of-the-envelope estimates">
          <p>
            Illustrative assumptions, chosen to be round (method in{" "}
            <ConceptLink slug="back-of-envelope-estimation" className={link}>
              back-of-the-envelope estimation
            </ConceptLink>
            ; decimal units):
          </p>
          <DataTable columns={["Assumption", "Value"]} rows={ASSUMPTION_ROWS} />
          <DataTable columns={["Quantity", "Working", "Result"]} rows={ESTIMATE_ROWS} />
          <p>
            Three things fall out. Ingest is only {Math.round(E.mbPerS)} MB/s on average, but {Math.round(E.peakMbPerS)} MB/s during an
            incident, so capacity planning is about the burst. Indexing every word roughly doubles the bytes again and replicas double that,
            so a week of hot full-text search is already {Math.round(E.fullTextHotTb)} TB of SSD. And months of retention only stay affordable
            compressed in object storage: that is where retention tiers come from.
          </p>
        </Section>

        <Section id="api" title="API and log format">
          <p>
            The contract that matters most is the <strong>log line</strong>. Structured JSON with fixed field names lets the pipeline route,
            filter and index without regexes, and a <code>trace_id</code> links a line to the request&apos;s trace. The{" "}
            <a href="https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html" {...ext}>
              OWASP Logging Cheat Sheet
            </a>{" "}
            also recommends structured formats such as JSON, partly because escaping values stops log injection (a user-supplied newline
            forging a fake entry).
          </p>
          <CodeBlock language="json" caption="One log line" code={LOG_LINE_JSON} />
          <p>
            Apps don&apos;t call the ingest API per line: they write to stdout or a file, and the agent on the host batches, compresses and
            sends. If you expose an HTTP endpoint (for agents, or for clients without an agent), it takes batches and answers{" "}
            <code>429</code> when a tenant is over quota. The standard alternative is{" "}
            <a href="https://opentelemetry.io/docs/specs/otlp/" {...ext}>
              OTLP
            </a>
            , OpenTelemetry&apos;s protocol, which has a logs signal.
          </p>
          <CodeBlock language="http" caption="Batch ingest (illustrative endpoint)" code={INGEST_HTTP} />
          <p>Search is a time range, a label selector and a text filter. In Loki&apos;s LogQL the selector chooses streams and the filter scans their lines:</p>
          <CodeBlock language="logql" caption="LogQL: checkout prod lines containing a phrase" code={LOGQL} />
          <p>In Elasticsearch or OpenSearch the same search is a query against the inverted index, with filters that don&apos;t affect scoring:</p>
          <CodeBlock language="http" caption="Elasticsearch: last hour's checkout errors with a phrase" code={ES_QUERY} />
        </Section>

        <Section id="data-model" title="Data model">
          <DataTable columns={["Thing", "Shape", "Notes"]} rows={DATA_MODEL_ROWS} />
          <p>
            Logs are append-only and queried by time, so everything is <strong>partitioned by time</strong> (and by tenant). New data goes to
            the current partition; retention is deleting whole old partitions, which is cheap, instead of deleting rows, which is not.
            Elasticsearch&apos;s{" "}
            <a href="https://www.elastic.co/docs/manage-data/lifecycle/index-lifecycle-management" {...ext}>
              data streams
            </a>{" "}
            are this: one name over a series of backing indices, rolled over by size or age.
          </p>
          <SubHeading>Labels vs fields vs text</SubHeading>
          <DataTable columns={["Part of the line", "Examples", "How it is used"]} rows={FIELD_ROWS} />
          <p>
            The split matters most for Loki, where{" "}
            <a href="https://grafana.com/docs/loki/latest/get-started/labels/cardinality/" {...ext}>
              every unique label combination is its own stream
            </a>
            : a <code>trace_id</code> or <code>user_id</code> label creates millions of streams and floods object storage with tiny chunks.
            The same cardinality trap exists for metrics; see{" "}
            <ConceptLink slug="observability-and-distributed-tracing" className={link}>
              observability and distributed tracing
            </ConceptLink>
            .
          </p>
        </Section>

        <Section id="high-level-design" title="High-level design">
          <SubHeading>Write path</SubHeading>
          <FlowChain steps={PIPELINE_FLOW} label="Log ingest path" />
          <BulletList
            spacing="relaxed"
            items={[
              <>
                <strong>Agent</strong> on every host (Fluent Bit, Vector or the OpenTelemetry Collector) tails files or stdout, adds host and
                Kubernetes labels, batches and forwards. It buffers locally, in memory or on disk, so a slow downstream doesn&apos;t touch the
                app.
              </>,
              <>
                <strong>Kafka</strong> decouples producers from indexers. Its retention (7 days by default, <code>log.retention.hours=168</code>)
                makes it a shock absorber: indexers can fall behind, or be down for a deploy, and replay from their offset. Partitions set how
                many indexer consumers can work in parallel; see{" "}
                <ConceptLink slug="kafka-delivery-guarantees" className={link}>
                  Kafka delivery guarantees
                </ConceptLink>{" "}
                for consumer groups and lag, and{" "}
                <ConceptLink slug="message-queue-vs-pubsub" className={link}>
                  message queue vs pub/sub
                </ConceptLink>{" "}
                for why several consumers (indexer, alerting, archiver) can read the same stream.
              </>,
              <>
                <strong>Indexers</strong> parse, redact, drop or sample, then write in bulk to the hot store. They commit Kafka offsets only after
                the write succeeds, so a crash means a replay (at-least-once); a deterministic document id per line makes the replay{" "}
                <ConceptLink slug="idempotency" className={link}>
                  idempotent
                </ConceptLink>
                .
              </>,
              <>
                <strong>Hot store</strong> answers recent searches (an inverted index, or Loki&apos;s label index plus chunks); older data moves to{" "}
                <ConceptLink slug="blobs-and-large-objects" className={link}>
                  object storage
                </ConceptLink>
                .
              </>,
            ]}
          />
          <SubHeading>Read path</SubHeading>
          <FlowChain steps={QUERY_FLOW} label="Log query path" />
          <p>
            The query service authenticates, pins the tenant, enforces a time range and limits, splits a long range into per-day pieces that
            run in parallel, and merges results by timestamp. The same stream feeds an alert evaluator and the live-tail endpoint.
          </p>
        </Section>
      </div>

      <PipelineProvider>
        <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PipelineSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="deep-dive-burst" title="Deep dive: surviving an incident burst">
              <p>
                An incident makes every service log more (retries, stack traces, timeouts) at the moment engineers start searching. The sim
                replays six minutes of the fleet: at 60 s the log rate jumps 10× for a minute. The orange line is what waits in agent buffers on
                the hosts, the blue line is Kafka consumer lag, and the lower chart is how long a line logged at that moment takes to become
                searchable.
              </p>
              <Analogy items={BURST_ANALOGY} />

              <SubHeading>Why shipping straight from the app fails</SubHeading>
              <p>
                The predecessor is each app writing directly to the search cluster (or a syslog server). When the cluster slows down, every app
                feels it: either its log calls block request threads or its in-memory queue overflows and lines vanish, and the cluster is hit
                by thousands of small writes exactly when it is busiest. A local agent with a buffer plus a durable log in the middle moves the
                waiting out of the app, at the cost of two more components to run.
              </p>

              <SubHeading>Kafka absorbs it, partitions drain it</SubHeading>
              <Row>
                <Show patch={{ partitions: 32 }}>Show me: 32 partitions</Show>
                <Show patch={{ partitions: 16 }}>16 partitions</Show>
                <Show patch={{}}>8 partitions</Show>
              </Row>
              <p>
                With 32 partitions the indexers can index 640 k lines/s, more than the 500 k/s burst: nothing queues and lines stay searchable in
                about 2 s. With 16, agents forward almost everything (their buffers peak around 1 M lines), so the burst lands in Kafka: lag climbs to 10 M lines and freshness to
                about 35 s, then the indexers catch up 39 s after the burst. Nothing is lost, because Kafka keeps days. With 8, even the agents
                can&apos;t forward fast enough, their 2 MB memory buffers fill, and the overload policy decides what is lost. Partitions are the
                ceiling on consumer parallelism, so autoscaling indexers on lag only helps up to the partition count.
              </p>

              <SubHeading>When the agent buffer is full</SubHeading>
              <Row>
                <Show patch={{ policy: "drop-newest" }}>Show me: drop newest</Show>
                <Show patch={{ policy: "drop-debug" }}>Drop debug first</Show>
                <Show patch={{ policy: "sample" }}>Sample</Show>
                <Show patch={{ policy: "block" }}>Block</Show>
              </Row>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Drop newest</strong> sheds every level in proportion: about 0.2 M <em>error</em> lines from the incident are lost
                    along with the noise. That is Vector&apos;s <code>when_full: drop_newest</code>, which its docs suggest only for low-value data
                    such as debug logs.
                  </>,
                  <>
                    <strong>Drop debug first</strong> fills the space by priority, so all errors, warnings and info lines survive and only debug
                    is lost. Logback&apos;s AsyncAppender does this by default inside the app: when less than 20% of its queue is left it drops
                    TRACE, DEBUG and INFO and keeps WARN and ERROR.
                  </>,
                  <>
                    <strong>Sample</strong> starts earlier, once the buffer is half full, keeping 1 in 10 debug and info lines. The buffer never
                    fills and the pipeline catches up sooner, but info lines are thinned too.
                  </>,
                  <>
                    <strong>Block</strong> loses nothing, but the app&apos;s threads wait on every log call for over a minute: the logging
                    pipeline has become an application outage. It is Vector&apos;s default <code>when_full</code> and Logback&apos;s default (
                    <code>neverBlock=false</code>), which is fine between pipeline stages and dangerous on request threads.
                  </>,
                ]}
              />

              <SubHeading>Spill to disk</SubHeading>
              <Row>
                <Show patch={{ buffer: "disk" }}>Show me: disk buffer</Show>
                <Show patch={{ buffer: "disk", partitions: 4 }}>Disk, 4 partitions</Show>
              </Row>
              <p>
                A 1 GB disk buffer per agent holds the whole burst: nothing is lost, but lines wait longer, so freshness peaks near 100 s. Fluent
                Bit does this with{" "}
                <a href="https://docs.fluentbit.io/manual/administration/buffering-and-storage" {...ext}>
                  <code>storage.type filesystem</code>
                </a>
                ; with memory-only buffering an input that reaches <code>mem_buf_limit</code> is paused instead. A disk buffer is still bounded:
                when an output&apos;s <code>storage.total_limit_size</code> is reached, Fluent Bit discards the oldest chunks. With only 4
                partitions the backlog is still draining when the run ends: buffering buys time, only capacity clears the backlog. See{" "}
                <ConceptLink slug="backpressure-and-load-shedding" className={link}>
                  backpressure and load shedding
                </ConceptLink>{" "}
                for the general pattern.
              </p>
              <CodeBlock language="ini" caption="Fluent Bit: filesystem buffering into Kafka (excerpt)" code={FLUENT_BIT_CONF} />
              <DataTable columns={["Policy", "What is lost", "Cost", "Where you'll see it"]} rows={POLICY_ROWS} />
              <Callout>
                The OpenTelemetry Collector&apos;s{" "}
                <a href="https://github.com/open-telemetry/opentelemetry-collector/blob/main/processor/memorylimiterprocessor/README.md" {...ext}>
                  memory_limiter
                </a>{" "}
                is the same decision inside a collector: above its soft limit it refuses data with a retryable error, so receivers retry or
                push back on their sources. Its docs warn that data is lost if the component in front doesn&apos;t retry.
              </Callout>
            </Section>

            <Section id="deep-dive-app" title="Deep dive: logging from the app without blocking it">
              <p>
                The first buffer is inside the process. Request threads should only enqueue a log event; a background thread formats and writes
                it. Put the <code>trace_id</code> in the MDC (mapped diagnostic context) so every line of a request carries it as a JSON field.
              </p>
              <CodeBlock language="kotlin" caption="Structured lines with a trace_id (SLF4J + logstash-logback-encoder)" code={KOTLIN_MDC} />
              <CodeBlock language="xml" caption="logback.xml: JSON to stdout through a non-blocking async appender" code={LOGBACK_XML} />
              <p>
                <code>neverBlock=true</code> trades a blocked app for dropped lines, of any level, once the queue is full; the discarding
                threshold keeps WARN and ERROR the longest. Defaults are from the{" "}
                <a href="https://logback.qos.ch/manual/appenders-async-sift.html" {...ext}>
                  Logback AsyncAppender docs
                </a>
                . In practice an OpenTelemetry agent usually fills in the trace context for you; how trace ids propagate between services is in{" "}
                <ConceptLink slug="observability-and-distributed-tracing" className={link}>
                  observability and distributed tracing
                </ConceptLink>
                .
              </p>
            </Section>

            <Section id="deep-dive-indexing" title="Deep dive: index every word, or only labels?">
              <p>
                This is the central storage decision. A <strong>full-text index</strong> (Elasticsearch, OpenSearch) tokenises every line into an{" "}
                <ConceptLink slug="search-inverted-index" className={link}>
                  inverted index
                </ConceptLink>
                : any word in any line is a lookup, but the index is about as large as the data, every replica indexes it again, and it lives on
                fast disks. A <strong>label index</strong> (Grafana Loki){" "}
                <a href="https://grafana.com/docs/loki/latest/get-started/overview/" {...ext}>
                  indexes only metadata labels
                </a>{" "}
                and stores the lines as compressed chunks in object storage; a query uses the labels to choose chunks, then decompresses and
                scans them.
              </p>
              <IndexPanel />
              <p>
                Try a week-long search across all services, then narrow to one pod. The label store&apos;s query time is proportional to the
                bytes it must scan, so it is fast exactly when the labels narrow the search, and very slow for a needle across everything. The
                full-text store answers both quickly, and pays for it every second at ingest and every month in storage.
              </p>
            </Section>

            <Section id="deep-dive-retention" title="Deep dive: retention tiers">
              <p>
                Most searches are about the last few hours. Elasticsearch&apos;s index lifecycle management moves indices through hot, warm,
                cold, frozen and delete phases: hot takes writes, warm is read-only, cold moves to cheaper hardware, delete removes the index.
                Rollover starts a new write index by size, document count or age.
              </p>
              <RetentionPanel />
              <p>
                Moving everything after day 7 out of the replicated SSD tier cuts the full-text bill by more than half here. The label-only store
                is cheap at any tier because its data is small and already in object storage. Audit logs get their own, longer retention (often
                set by regulation), and debug logs a much shorter one.
              </p>
            </Section>
          </div>
        </div>
      </PipelineProvider>

      <div className="mt-14 max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Bottleneck", "Mitigation", "What it costs"]} rows={BOTTLENECK_ROWS} />
          <p>
            Logs as a stream also feed real-time jobs (alerting, metrics derived from logs) alongside the batch-style search store; see{" "}
            <ConceptLink slug="batch-vs-stream-processing" className={link}>
              batch vs stream processing
            </ConceptLink>
            . Scaling the hot store itself is sharding by time and tenant (see{" "}
            <ConceptLink slug="database-scaling" className={link}>
              database scaling
            </ConceptLink>
            ); spreading tenants over partitions or ingesters by hash is{" "}
            <ConceptLink slug="consistent-hashing" className={link}>
              consistent hashing
            </ConceptLink>
            .
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: full-text index or label index">
        <DecisionTable options={INDEX_OPTIONS} rows={INDEX_ROWS} />
        <div className="max-w-3xl">
          <Callout emphasis>
            If most searches start from a service and a time window, a label index is far cheaper. If people search for arbitrary values
            across everything, or need aggregations over log content, pay for the full-text index. Many teams run both: labels for bulk
            operational logs, full-text for security and audit.
          </Callout>
        </div>
      </Section>

      <Section id="how-to-decide-overload" title="How to decide: block or shed when buffers fill">
        <DecisionTable options={OVERLOAD_OPTIONS} rows={OVERLOAD_ROWS} />
        <div className="max-w-3xl">
          <Callout emphasis>
            Block only where waiting is safe (a stage that can pause and replay); shed, lowest level first, wherever a user request would
            otherwise wait. Must-keep logs get a durable path of their own rather than a blocking one.
          </Callout>
        </div>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions">
          <TermList items={FOLLOW_UPS} />
        </Section>

        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
          <p>
            Why host clocks disagree and how they are kept close is in{" "}
            <ConceptLink slug="clock-synchronization" className={link}>
              clock synchronization
            </ConceptLink>
            .
          </p>
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
      </div>
    </ConceptPage>
  );
}
