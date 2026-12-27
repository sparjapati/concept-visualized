import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const COUNT_ANALOGY: AnalogyItem[] = [
  {
    analogy: "On election night, ballot boxes reach the counting hall one by one, all night long",
    stands_for: "an unbounded stream of events",
  },
  {
    analogy: "Each ballot was cast at a polling time printed on it, but reaches the hall whenever its van arrives",
    stands_for: "event time vs processing time",
  },
  {
    analogy: "Tallies are kept per constituency, so a ballot goes on the pile of the place it was cast, not the van it came in",
    stands_for: "a window keyed by event time",
  },
  {
    analogy: "The returning officer declares a constituency once they judge that almost every van from it is in",
    stands_for: "the watermark firing a window",
  },
  {
    analogy: "A van that turns up after the declaration but before the legal recount deadline gets counted, and the result is reissued",
    stands_for: "allowed lateness and a late firing",
  },
  {
    analogy: "Ballots that arrive after the deadline go into a sealed box for the inquiry instead of the bin",
    stands_for: "a side output for too-late events",
  },
  {
    analogy: "Every hour the counters sign a tally sheet listing which boxes they have opened; if a counter faints, the next one starts from the last signed sheet and reopens only the boxes after it",
    stands_for: "a checkpoint of state plus source offsets, and replay after a failure",
  },
  {
    analogy: "A batch count would instead wait until every box is in the hall the next morning and count once, slowly but completely",
    stands_for: "a batch job over bounded data",
  },
];

export const BATCH_STEPS: FlowStep[] = [
  { label: "Day's events", detail: "land as files" },
  { label: "Nightly job", detail: "MapReduce / Spark", tone: "primary" },
  { label: "Report", detail: "complete, hours old", tone: "side" },
];

export const LAMBDA_STEPS: FlowStep[] = [
  { label: "Events", detail: "to both layers" },
  { label: "Batch layer", detail: "exact, slow", tone: "primary" },
  { label: "Speed layer", detail: "approximate, fast", tone: "side" },
  { label: "Serving layer", detail: "merges both views" },
];

export const KAPPA_STEPS: FlowStep[] = [
  { label: "Durable log", detail: "e.g. Kafka, long retention" },
  { label: "One stream job", detail: "event time + state", tone: "primary" },
  { label: "Results", detail: "fresh and corrected", tone: "success" },
  { label: "Reprocess", detail: "replay the log with v2", tone: "side" },
];

export const BOUNDED_ROWS: DataTableRow[] = [
  { key: "input", cells: ["Input", "Bounded: a known set of files or a table snapshot", "Unbounded: events keep arriving, with no last record"] },
  { key: "when", cells: ["When results appear", "Once, after the job finishes (minutes to hours)", "Continuously, as windows fire (milliseconds to seconds)"] },
  { key: "complete", cells: ["Completeness", "Everything that landed before the run is included", "A window has to be declared done while stragglers may still be on their way"] },
  { key: "failure", cells: ["Failure", "Rerun the job or the failed tasks from the same input", "Restore state from a checkpoint and replay the source from saved offsets"] },
  { key: "state", cells: ["State", "Intermediate data exists only for the run", "Long-lived per-key, per-window state that must be bounded and backed up"] },
];

export const WINDOW_ROWS: DataTableRow[] = [
  { key: "tumbling", cells: ["Tumbling", "Fixed size, no overlap; each event in exactly one window", "Orders per minute, hourly billing totals"] },
  { key: "sliding", cells: ["Sliding (hopping)", "Fixed size, a new window every slide; size / slide windows per event", "Average latency over the last 5 min, updated every minute"] },
  { key: "session", cells: ["Session", "One window per burst of activity, closed by a gap with no events; merges when a late event bridges two", "A user's visit to a shop site, a driver's shift"] },
  { key: "global", cells: ["Global (with a custom trigger)", "One window per key, fired by count or a custom trigger", "Emit every 100 readings per sensor"] },
];

export const ENGINE_ROWS: DataTableRow[] = [
  {
    key: "flink",
    cells: [
      "Apache Flink (2.x)",
      "Record at a time; the same DataStream API runs bounded input in batch mode (the DataSet API was removed in 2.0)",
      "Per-source WatermarkStrategy; allowedLateness (default 0) and sideOutputLateData per window",
      "Aligned or unaligned checkpoint barriers; exactly-once state, transactional Kafka sink",
    ],
  },
  {
    key: "spark",
    cells: [
      "Spark Structured Streaming (4.x)",
      "Micro-batches by default (~100 ms at best); experimental continuous mode since 2.3 (at-least-once, no aggregations); real-time mode since 4.1",
      "withWatermark(column, delay) on the max event time seen; output modes append, update, complete",
      "Checkpointed offsets and state per micro-batch; exactly-once with replayable sources and idempotent sinks",
    ],
  },
  {
    key: "kafka-streams",
    cells: [
      "Kafka Streams",
      "A library inside your service, record at a time, reading and writing Kafka topics",
      "Stream time per task plus a window grace period (TimeWindows.ofSizeAndGrace since Kafka 3.0)",
      "State in changelog topics; processing.guarantee=exactly_once_v2 uses Kafka transactions",
    ],
  },
];

export const DECIDE_OPTIONS = ["Batch", "Stream"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How fresh must the answer be?",
    answers: { Batch: "Hours or the next morning is fine.", Stream: "Seconds matter: the answer changes what happens next." },
    examples: {
      Batch: "Monthly payroll is computed overnight from the month's timesheets.",
      Stream: "A card payment is scored for fraud before the authorisation is approved.",
    },
  },
  {
    question: "Is the input a closed period or a feed that never ends?",
    answers: { Batch: "A closed period: yesterday's files, last month's table.", Stream: "A feed with no last record." },
    examples: {
      Batch: "Generating invoices for every customer on the 1st of the month.",
      Stream: "Temperature readings from refrigerated trucks, checked for a broken cooler.",
    },
  },
  {
    question: "Must the first answer already include every straggler?",
    answers: {
      Batch: "Yes: one correct number, published once.",
      Stream: "An early answer is useful, and a later correction is acceptable.",
    },
    examples: {
      Batch: "A regulatory capital report filed with the central bank.",
      Stream: "A live dashboard of orders per minute during a sale.",
    },
  },
  {
    question: "Does the computation need all the data at once?",
    answers: {
      Batch: "Yes: a global sort, a join of two full histories, training a model.",
      Stream: "No: it can be updated per key or per window, one event at a time.",
    },
    examples: {
      Batch: "Retraining a recommendation model on a year of purchases.",
      Stream: "Keeping each user's running session length and last page.",
    },
  },
  {
    question: "Who will run it, and how often does the logic change?",
    answers: {
      Batch: "A scheduled job that is cheap to rerun after a bug fix.",
      Stream: "A 24×7 service with state, checkpoints, watermarks and on-call.",
    },
    examples: {
      Batch: "Weekly marketing analytics on spot instances, rerun freely.",
      Stream: "Ride pricing that reacts to demand in each area every few seconds.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Windowing by arrival time when the question is about when things happened",
    consequence:
      "Results depend on network delays and replays. A phone that was offline lands its taps in the wrong minute, and reprocessing yesterday's data gives a different answer from the live run.",
  },
  {
    mistake: "Picking the watermark delay by guesswork",
    consequence:
      "Too small and ordinary stragglers are dropped; too large and every result waits that long. Measure the real lateness distribution (for example the 99th percentile of arrival − event time) and choose from it.",
  },
  {
    mistake: "Forgetting idle partitions",
    consequence:
      "A watermark is the minimum over all inputs, so one Kafka partition with no traffic holds every window open. Mark idle inputs (Flink's withIdleness) or route traffic so every partition sees events.",
  },
  {
    mistake: "Allowing lateness with an append-only sink",
    consequence:
      "A late firing emits an updated count for a window that was already written. Appending it double-counts; the sink must upsert by window key or the consumer must take the latest value.",
  },
  {
    mistake: "Reading exactly-once as exactly-once side effects",
    consequence:
      "Checkpoints make the job's state exactly-once. Emails sent, HTTP calls made or rows written to a non-transactional sink between the checkpoint and a crash happen again on replay unless the sink is transactional or idempotent.",
  },
  {
    mistake: "Letting state grow without bound",
    consequence:
      "Windows that never close (no watermark), keys that never expire, or Spark's complete output mode keep everything in state until the job runs out of memory or checkpoints take minutes.",
  },
  {
    mistake: "Running a Lambda architecture by accident",
    consequence:
      "A streaming job for today plus a separate batch job for history means two codebases that drift apart, and two numbers for the same metric.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Batch waits for bounded data and answers once, completely; streaming answers continuously and has to decide when a window is complete enough.",
  "Group by event time when the question is about when things happened; processing-time windows are simpler but change with delays and replays.",
  "A watermark is the engine's estimate that no older events are coming; its delay trades result latency against how many late events are dropped.",
  "Allowed lateness turns late events into corrected results, and a side output keeps the ones after that instead of losing them silently.",
  "Checkpoints store state together with source offsets, so recovery replays from a consistent point; end-to-end exactly-once still needs a transactional or idempotent sink.",
  "Lambda ran batch and stream side by side to get both completeness and speed; Kappa and unified engines get both from one event-time stream job you can replay.",
];

export const FLINK_KOTLIN = `
// Flink 2.x DataStream API from Kotlin
data class Tap(val userId: String = "", val ts: Long = 0) // ts: epoch millis of the tap

val env = StreamExecutionEnvironment.getExecutionEnvironment()
env.enableCheckpointing(10_000) // snapshot state + source offsets every 10 s

val watermarks = WatermarkStrategy
    .forBoundedOutOfOrderness<Tap>(Duration.ofSeconds(5))
    .withTimestampAssigner { tap, _ -> tap.ts }
    .withIdleness(Duration.ofMinutes(1))

val tooLate = object : OutputTag<Tap>("too-late") {}

val counts = env
    .fromSource(tapSource, watermarks, "taps")          // tapSource: KafkaSource<Tap>
    .keyBy({ it.userId }, Types.STRING)
    .window(TumblingEventTimeWindows.of(Duration.ofSeconds(20)))
    .allowedLateness(Duration.ofSeconds(30))
    .sideOutputLateData(tooLate)
    .aggregate(CountTaps())                             // AggregateFunction<Tap, Long, Long>

counts.sinkTo(countsSink)                               // upserts by (user, window)
counts.getSideOutput(tooLate).sinkTo(lateTapsSink)
`;
