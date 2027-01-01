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
import { StreamSim } from "@/components/sims/stream-processing/stream-sim";
import { ShowStream, StreamProvider } from "@/components/sims/stream-processing/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { CHECKPOINT_AT, CRASH_AT, END, initialSettings, type StreamSettings } from "@/lib/sim/stream-processing";
import {
  BATCH_STEPS,
  BOUNDED_ROWS,
  COUNT_ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ENGINE_ROWS,
  FLINK_KOTLIN,
  KAPPA_STEPS,
  LAMBDA_STEPS,
  PITFALLS,
  TAKEAWAYS,
  WINDOW_ROWS,
} from "./content";

const SLUG = "batch-vs-stream-processing";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const FLINK = "https://nightlies.apache.org/flink/flink-docs-stable/docs";
const SPARK = "https://spark.apache.org/docs/latest/streaming";

/** A prose button that resets the sim to the defaults plus `patch` and shows the whole replay. */
function Show({ patch, children }: { patch: Partial<StreamSettings>; children: React.ReactNode }) {
  return <ShowStream action={{ ...initialSettings, ...patch, now: END, playing: false }}>{children}</ShowStream>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function L({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

export default function BatchVsStreamProcessingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <StreamProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <StreamSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="bounded-vs-unbounded" title="Bounded data vs data that never ends">
              <p>
                A <strong>batch</strong> job runs over <strong>bounded</strong> data: yesterday’s log files, last month’s orders table. It
                starts when the input is complete, reads all of it, and writes one answer. MapReduce (Google, 2004) and then Spark made
                this scale to thousands of machines. Batch is simple to reason about: a failed task is rerun on the same input, and a bug fix
                is a rerun of the whole job. Its cost is <strong>latency</strong>: the answer is as old as the schedule, often hours.
              </p>
              <p>
                A <strong>stream</strong> job runs over <strong>unbounded</strong> data: payments, clicks and sensor readings that keep
                arriving with no last record. It keeps running and emits results as it goes, within milliseconds or seconds. But it never
                gets to see “all” the data, so it has to decide when a result is complete enough to publish. Most of this page is about how
                stream processors make that decision.
              </p>
              <DataTable caption="Batch vs stream" columns={["", "Batch", "Stream"]} rows={BOUNDED_ROWS} />
              <p>
                The sim counts taps from one user’s app in time windows, the way a stream job would, and compares each window with what a
                batch job computes once at {END}s over everything that has landed. Each dot is one tap: across is when it happened, down is
                when it reached the job. Press Play to watch the job’s clock run.
              </p>
              <Analogy items={COUNT_ANALOGY} />
            </Section>

            <Section id="lambda-and-kappa" title="From nightly batch to Lambda to Kappa">
              <SubHeading>Batch: complete, but hours late</SubHeading>
              <FlowChain steps={BATCH_STEPS} label="A nightly batch pipeline" />
              <p>
                A nightly job can’t tell a bank that a card is being used fraudulently right now, or tell a ride app that demand has just
                spiked downtown. Running the job more often helps only until the job takes longer than the interval, and every run rereads
                data that hasn’t changed.
              </p>
              <SubHeading>Lambda: add a fast path beside the slow one</SubHeading>
              <FlowChain steps={LAMBDA_STEPS} label="Lambda architecture" />
              <p>
                The Lambda architecture (Nathan Marz, around 2011) sends every event to two layers. The batch layer recomputes exact views
                from the full history; a speed layer, an early stream processor, covers the hours since the last batch with approximate
                results; queries merge the two. Early streaming engines couldn’t yet be trusted for exact answers, so this was a sensible
                split. Its limitation is that the same business logic is written and run twice, in two frameworks, and the two versions
                drift apart: the dashboard shows one number until the batch catches up and replaces it with another.
              </p>
              <SubHeading>Kappa and unified engines: one job, replayed when needed</SubHeading>
              <FlowChain steps={KAPPA_STEPS} label="Kappa architecture" />
              <p>
                Jay Kreps’ Kappa architecture (“Questioning the Lambda Architecture”, 2014) keeps only the stream job. Events go into a
                durable, replayable log such as Kafka with long retention; when the logic changes, a second copy of the job reprocesses the
                log from the start and takes over when it has caught up. This works once the stream job can produce the same answer as a
                batch job, which needs the three things the rest of this page covers: <strong>event time</strong>,{" "}
                <strong>watermarks with late-data handling</strong>, and <strong>consistent state</strong>. The Dataflow model (Akidau et
                al., VLDB 2015) framed exactly these, and Apache Beam, Flink and Spark Structured Streaming each run one API over bounded and
                unbounded input. The cost moves into operations: a stream job is a long-running stateful service, and reprocessing a year of
                history through it can take a long time.
              </p>
            </Section>

            <Section id="event-time" title="Event time vs processing time">
              <p>
                <strong>Event time</strong> is when something happened, stamped by the device. <strong>Processing time</strong> is when
                the job sees it. They differ by network delay, queueing, retries, and devices that were offline. In the sim, tap 14 was made
                at 12s on a phone in a tunnel and reached the job at 43s.
              </p>
              <p>
                Group by arrival and windows are trivially complete: [0,20) holds whatever arrived in the first 20 seconds, fires at 20s
                and nothing is ever late. But the counts answer “how many taps reached us”, not “how many taps happened”: [0,20) gets 7
                instead of 9, and [40,60) gets 7 instead of 6 because the offline tap lands there. Replaying the same events tomorrow gives
                different windows again. Group by event time and the answer matches the batch job, at the price of having to wait for
                stragglers. Event time also depends on device clocks being roughly right (see{" "}
                <L slug="clock-synchronization">clock synchronization</L>).
              </p>
              <Row>
                <Show patch={{ domain: "processing" }}>Show me: group by arrival</Show>
                <Show patch={{}}>Show me: group by event time</Show>
              </Row>
            </Section>

            <Section id="windows" title="Windows: tumbling, sliding and session">
              <p>
                An unbounded stream has no total, so aggregations are taken over <strong>windows</strong>. Flink aligns tumbling and
                sliding windows to the epoch by default (an hourly window is 1:00:00.000 to 1:59:59.999), so every key’s windows share
                boundaries.
              </p>
              <DataTable caption="Window types" columns={["Window", "How it groups", "Example"]} rows={WINDOW_ROWS} />
              <p>
                Session windows have no fixed boundaries. Each event opens a window of one gap, and windows that touch merge. With a 5s gap
                the batch job sees one session from 1s to 26s, because tap 14 at 12s bridges the burst ending at 9s and the one starting at
                16s. The stream job, without allowed lateness, has already closed both sessions when tap 14 arrives.
              </p>
              <Row>
                <Show patch={{ windowType: "sliding", size: 20 }}>Show me: sliding windows</Show>
                <Show patch={{ windowType: "session", size: 5 }}>Show me: sessions</Show>
              </Row>
            </Section>

            <Section id="watermarks" title="Watermarks: when is a window complete?">
              <p>
                In event time, the job can’t know whether an older event is still on its way. A <strong>watermark</strong> is its running
                assertion: “no more events with a timestamp below W are expected.” A window [start, end) fires when the watermark reaches
                its end. The common strategy is <strong>bounded out-of-orderness</strong>: W = the largest event time seen so far minus a
                fixed delay (Flink’s <code>WatermarkStrategy.forBoundedOutOfOrderness</code>, Spark’s{" "}
                <code>withWatermark(column, delay)</code>). The blue line in the sim is that watermark; it only moves when a newer event
                arrives.
              </p>
              <p>
                The delay is the trade-off between <strong>latency and completeness</strong>. With a 5s delay, [0,20) fires at 29s with 8
                taps. With no delay it fires at 22s, the moment tap 8 (at 21s) arrives, so tap 9 from 19s, arriving one second later, is
                already too late and [0,20) reports 7. A 20s delay waits until 42s and still misses the offline phone by one second. No delay
                setting catches every straggler; a longer one only buys more of them with more waiting.
              </p>
              <Row>
                <Show patch={{ delay: 0 }}>Show me: no delay</Show>
                <Show patch={{ delay: 20 }}>Show me: 20s delay</Show>
              </Row>
              <Callout tone="side">
                A watermark is a heuristic, not a guarantee. Spark’s guide states it precisely: a 2-hour watermark never drops data that is
                less than 2 hours late, while data later than that “may or may not” be aggregated. With several inputs the watermark is
                the minimum across them, so one idle Kafka partition stops every window from firing unless it is marked idle.
              </Callout>
            </Section>

            <Section id="late-data" title="Late data: update, set aside or drop">
              <p>
                An event whose window has already fired is <strong>late</strong>. Flink keeps a fired window’s state for an extra{" "}
                <strong>allowed lateness</strong> (default 0). A late event inside it is added and, with the default event-time trigger,
                the window fires again with the corrected count, a <strong>late firing</strong>. Once the watermark passes end + allowed
                lateness the state is purged; anything later is dropped, or routed to a <strong>side output</strong> with{" "}
                <code>sideOutputLateData</code> so it can be stored, alerted on or fixed by a batch backfill.
              </p>
              <p>
                With 30s of lateness, [0,20) first reports 8 at 29s, then 9 at 43s when the phone reconnects, matching the batch job. With
                sessions, the same late tap merges two already-fired sessions into one. Every late firing is a second result for the same
                window, so the sink has to update by window key rather than append.
              </p>
              <Row>
                <Show patch={{ lateness: 30 }}>Show me: 30s allowed lateness</Show>
                <Show patch={{ lateAction: "side" }}>Show me: side output</Show>
                <Show patch={{ windowType: "session", size: 5, lateness: 30 }}>Show me: sessions merge late</Show>
              </Row>
              <p>
                Spark expresses the same choice through output modes: <strong>append</strong> (the default) emits each window once, after
                the watermark passes it; <strong>update</strong> emits a window again whenever its count changes; <strong>complete</strong>{" "}
                rewrites the whole result each trigger and never drops old state. Kafka Streams calls the allowed lateness a{" "}
                <strong>grace period</strong>.
              </p>
            </Section>

            <Section id="checkpoints" title="State, checkpoints and exactly-once">
              <p>
                Open windows, per-user sessions and counters are <strong>state</strong> that lives inside the job for as long as it runs.
                If a machine dies, that state must come back consistent with how far the job had read. Flink takes periodic{" "}
                <strong>checkpoints</strong>: sources inject barriers into the stream, each operator snapshots its state when the barrier
                passes, and the checkpoint records each source’s position (for Kafka, the partition offsets) alongside it. This is
                asynchronous barrier snapshotting, inspired by the Chandy-Lamport algorithm.
              </p>
              <p>
                In the sim, with a 10s watermark delay, the job crashes at {CRASH_AT}s. It restores the {CHECKPOINT_AT}s checkpoint,
                rewinds the source to the offset stored there and reads taps 11 and 12 again. Because state and offsets were saved together,
                each tap is counted once and every final count matches the run without a crash: <strong>exactly-once state</strong>. But
                [0,20) had already been emitted at 31s, between the checkpoint and the crash, so it is emitted again. Flink’s Kafka sink avoids
                that duplicate in <code>EXACTLY_ONCE</code> mode by writing in a Kafka transaction committed on each checkpoint, with readers
                using <code>isolation.level=read_committed</code>. The price is that results become visible only after each checkpoint
                completes. The same reasoning is on <L slug="kafka-delivery-guarantees">Kafka delivery guarantees</L> and{" "}
                <L slug="idempotency">idempotency</L>.
              </p>
              <Row>
                <Show patch={{ delay: 10, crash: true }}>Show me: crash and recover</Show>
              </Row>
            </Section>
          </div>
        </div>
      </StreamProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="engines" title="Spark, Flink and Kafka Streams" collapsible>
          <p>All three answer the same questions about event time, lateness and failure. They differ in execution model and defaults:</p>
          <DataTable caption="Stream engines compared" columns={["Engine", "Execution", "Event time and lateness", "Fault tolerance"]} rows={ENGINE_ROWS} />
          <p>
            Spark’s Structured Streaming treats a stream as a table that keeps growing and runs the same query incrementally, by default as
            micro-batches. That makes it a natural step for teams that already run Spark batch jobs, at a latency floor of about 100 ms.
            Flink processes each record as it arrives and has the finest control over watermarks, triggers and state. Kafka Streams is a
            library rather than a cluster, a good fit when both input and output are Kafka topics.
          </p>
        </Section>

        <Section id="code" title="The sim’s settings in code" collapsible>
          <p>
            The sim’s defaults written against Flink’s DataStream API from Kotlin: a 5s bounded-out-of-orderness watermark, 20s tumbling
            event-time windows, 30s allowed lateness, a side output for anything later, and a 10s checkpoint interval.{" "}
            <code>tapSource</code>, <code>CountTaps</code> and the sinks are your own.
          </p>
          <CodeBlock language="kotlin" caption="Event-time windows with late data (Flink 2.x)" code={FLINK_KOTLIN} />
          <BulletList
            spacing="relaxed"
            items={[
              <>
                <code>keyBy</code> passes the key type explicitly: Flink can’t always infer generic types from Kotlin lambdas, and a{" "}
                <code>TypeInformation</code> argument avoids an <code>InvalidTypesException</code>.
              </>,
              <>
                <code>withIdleness</code> lets the watermark advance when a partition goes quiet. Flink checks idleness only when it
                emits watermarks.
              </>,
              <>
                Window sizes take <code>java.time.Duration</code>: Flink 2.0 removed the old <code>Time</code> classes.
              </>,
            ]}
          />
        </Section>
      </div>

      <Section id="how-to-decide" title="When designing a system, how do you decide between batch and stream?">
        <p className="max-w-3xl">
          Ask these questions about the requirement, not about the tools. Many systems end up with both: a stream job for the live view and
          a periodic batch job for reconciliation, model training or reports that must include every straggler.
        </p>
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>
        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
        <Section id="further-reading" title="Further reading" collapsible>
          <p>
            Related pages: <L slug="message-queue-vs-pubsub">message queue vs pub/sub</L>,{" "}
            <L slug="event-sourcing-cqrs">event sourcing and CQRS</L>,{" "}
            <L slug="backpressure-and-load-shedding">backpressure and load shedding</L> (what a stream job does when it can’t keep up).
          </p>
          <BulletList
            items={[
              <a key="flink-win" href={`${FLINK}/dev/datastream/operators/windows/`} {...ext}>
                Flink: windows, allowed lateness and side outputs
              </a>,
              <a key="flink-wm" href={`${FLINK}/dev/datastream/event-time/generating_watermarks/`} {...ext}>
                Flink: generating watermarks
              </a>,
              <a key="flink-state" href={`${FLINK}/concepts/stateful-stream-processing/`} {...ext}>
                Flink: stateful stream processing and checkpoints
              </a>,
              <a key="spark-guide" href={`${SPARK}/apis-on-dataframes-and-datasets.html`} {...ext}>
                Spark Structured Streaming: watermarks and output modes
              </a>,
              <a key="dataflow" href="https://www.vldb.org/pvldb/vol8/p1792-Akidau.pdf" {...ext}>
                Akidau et al., The Dataflow Model (VLDB 2015)
              </a>,
              <a key="s101" href="https://www.oreilly.com/radar/the-world-beyond-batch-streaming-101/" {...ext}>
                Tyler Akidau, Streaming 101
              </a>,
              <a key="kappa" href="https://www.oreilly.com/radar/questioning-the-lambda-architecture/" {...ext}>
                Jay Kreps, Questioning the Lambda Architecture
              </a>,
            ]}
          />
        </Section>
      </div>
    </ConceptPage>
  );
}
