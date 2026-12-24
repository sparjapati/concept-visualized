/** Text and data for the Kafka delivery guarantees page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

const Bad = ({ children }: { children: React.ReactNode }) => <span className="text-flow-failure">{children}</span>;
const Good = ({ children }: { children: React.ReactNode }) => <span className="text-flow-success">{children}</span>;
const Meh = ({ children }: { children: React.ReactNode }) => <span className="text-flow-side">{children}</span>;

export const LEDGER_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A ledger where clerks only ever add numbered lines at the bottom and never rub one out",
    stands_for: "a partition: an append-only log, each record at a fixed offset",
  },
  {
    analogy: "Six ledgers instead of one, and a customer’s lines always go in the ledger their surname picks",
    stands_for: "a topic with six partitions; the record key’s hash picks the partition, so one key’s records stay in order",
  },
  {
    analogy: "Each team that reads the ledgers keeps its own bookmark in each one",
    stands_for: "a consumer group and its committed offset per partition",
  },
  {
    analogy: "Billing and analytics read the same ledgers with separate bookmarks; reading a line doesn’t remove it",
    stands_for: "independent consumer groups; records stay until retention deletes them, not when they are read",
  },
  {
    analogy: "Within one team, each ledger is read by one person at a time, so a team of eight with six ledgers has two people idle",
    stands_for: "one consumer per partition within a group: partitions cap a group’s parallelism",
  },
  {
    analogy: "Move the bookmark before doing the work, faint half-way, and whoever takes over starts after lines nobody handled",
    stands_for: "commit before processing: at-most-once, a crash loses records",
  },
  {
    analogy: "Move it only after the work, faint half-way, and the next reader redoes the lines you already did",
    stands_for: "commit after processing: at-least-once, a crash duplicates records",
  },
  {
    analogy: "Two copy clerks in other rooms copy each line; a line only counts as written once both copies have it",
    stands_for: "followers in the in-sync replica set, and acks=all",
  },
];

export const QUEUE_VS_LOG: DataTableRow[] = [
  row("read", "What reading does", "Removes the message once acknowledged", "Nothing to the data: the consumer moves its offset"),
  row("who", "Who gets a message", "One consumer of the queue (competing consumers)", "One consumer per group, and every group gets everything"),
  row("replay", "Reprocess last week after a bug fix", <Bad key="q">Gone</Bad>, <Good key="l">Reset the group’s offsets and read again</Good>),
  row("new", "A new service wants the history", <Bad key="q">Starts from now (needs its own queue from day one)</Bad>, <Good key="l">New group, reads from the earliest offset</Good>),
  row(
    "state",
    "State the broker keeps per consumer",
    "Per-message delivery and acknowledgement state",
    "One number per partition per group (the committed offset)",
  ),
  row("order", "Ordering", "Usually per queue (weakened by competing consumers and redelivery)", "Per partition only"),
  row("retry", "Retry or delay one message", <Good key="q">Built in: nack, redeliver, delay, dead-letter</Good>, <Meh key="l">Not per record: the offset moves past it or not at all</Meh>),
];

export const TOPIC_CLI = `# 12 partitions, 3 copies of each, and a write needs 2 in-sync copies with acks=all
kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders \\
  --partitions 12 --replication-factor 3 \\
  --config min.insync.replicas=2`;

export const PRODUCER_KOTLIN = `val props = Properties().apply {
    put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092")
    put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java)
    put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java)
    put(ProducerConfig.ACKS_CONFIG, "all")               // the default since 3.0
    put(ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG, true)  // the default since 3.0; set it so a conflicting setting fails loudly
    put(ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG, 2 * 60 * 1000)  // default: retry for up to 2 minutes, then report failure
}

KafkaProducer<String, String>(props).use { producer ->
    // The key picks the partition: every event of one order lands in the same one, in order.
    producer.send(ProducerRecord("orders", order.id, order.toJson())) { _, e ->
        if (e != null) log.error("order event not sent orderId={}", order.id, e)
    }
}`;

export const AT_LEAST_ONCE_KOTLIN = `val props = Properties().apply {
    put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092")
    put(ConsumerConfig.GROUP_ID_CONFIG, "billing")
    put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java)
    put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java)
    put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false)   // default true: commits every 5 s in the background
    put(ConsumerConfig.GROUP_PROTOCOL_CONFIG, "consumer")  // KIP-848 protocol, GA in 4.0 (the default is still "classic")
}

KafkaConsumer<String, String>(props).use { consumer ->
    consumer.subscribe(listOf("orders"))
    while (running) {
        val records = consumer.poll(Duration.ofMillis(500))
        for (record in records) {
            billing.charge(record.key(), record.value())   // may run twice for one record: make it idempotent
        }
        consumer.commitSync()   // only after the whole batch: at least once
    }
}`;

export const AT_MOST_ONCE_FRAGMENT = `// Fragment: the same loop, committing first. A crash after commitSync() skips the batch.
val records = consumer.poll(Duration.ofMillis(500))
consumer.commitSync()
for (record in records) sendPushNotification(record.value())`;

export const TRANSACTION_KOTLIN = `val producer = KafkaProducer<String, String>(Properties().apply {
    put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092")
    put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java)
    put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java)
    put(ProducerConfig.TRANSACTIONAL_ID_CONFIG, "order-enricher-1")  // stable per instance; implies idempotence
})
val consumer = KafkaConsumer<String, String>(Properties().apply {
    put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092")
    put(ConsumerConfig.GROUP_ID_CONFIG, "order-enricher")
    put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java)
    put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java)
    put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false)
    put(ConsumerConfig.ISOLATION_LEVEL_CONFIG, "read_committed")  // don't read other producers' aborted writes
})

producer.initTransactions()
consumer.subscribe(listOf("orders"))
while (running) {
    val records = consumer.poll(Duration.ofMillis(500))
    if (records.isEmpty) continue
    producer.beginTransaction()
    try {
        for (r in records) producer.send(ProducerRecord("orders-enriched", r.key(), enrich(r.value())))
        val offsets = records.partitions().associateWith { tp -> OffsetAndMetadata(records.records(tp).last().offset() + 1) }
        producer.sendOffsetsToTransaction(offsets, consumer.groupMetadata())  // the offsets join the transaction
        producer.commitTransaction()        // outputs and offsets become visible together
    } catch (e: ProducerFencedException) {
        producer.close(); throw e           // a newer instance with the same transactional.id took over
    } catch (e: KafkaException) {
        producer.abortTransaction()         // outputs and offsets are discarded together
        consumer.rewindToCommitted()        // the consumer does not rewind by itself
    }
}

fun KafkaConsumer<*, *>.rewindToCommitted() {
    val committed = committed(assignment())
    for (tp in assignment()) committed[tp]?.let { seek(tp, it) } ?: seekToBeginning(listOf(tp))
}`;

export const SPRING_DLT_KOTLIN = `@Configuration
class KafkaErrorHandlingConfig {

    // Spring Boot wires a single CommonErrorHandler bean into its listener container factory.
    @Bean
    fun errorHandler(template: KafkaTemplate<Any, Any>): DefaultErrorHandler {
        val recoverer = DeadLetterPublishingRecoverer(template)   // default target: "<topic>-dlt", same partition
        return DefaultErrorHandler(recoverer, FixedBackOff(1_000L, 2L)).apply {   // 3 attempts, 1 s apart
            addNotRetryableExceptions(IllegalArgumentException::class.java)  // bad data: straight to the DLT
        }
    }
}

@Component
class OrderListener(private val billing: Billing) {
    @KafkaListener(topics = ["orders"], groupId = "billing")
    fun onOrder(record: ConsumerRecord<String, String>) = billing.charge(record.key(), record.value())
}`;

export const CONNECT_DLQ = `# Fragment of a sink connector's config (Kafka Connect): skip bad records into a DLQ topic
errors.tolerance=all
errors.deadletterqueue.topic.name=orders-dlq
errors.deadletterqueue.context.headers.enable=true`;

export const COMPACT_CLI = `# Keep the latest value per key forever: a changelog, not a history
kafka-topics.sh --bootstrap-server localhost:9092 --create --topic user-profiles \\
  --partitions 6 --replication-factor 3 \\
  --config cleanup.policy=compact`;

export const ACKS_ROWS: DataTableRow[] = [
  row(
    "0",
    <code key="c">acks=0</code>,
    "When the record is in the socket buffer",
    <Bad key="l">Anything the leader never got, and anything it hadn’t replicated when it died; the producer never knows (no retries)</Bad>,
    "Metrics, logs you can afford to drop",
  ),
  row(
    "1",
    <code key="c">acks=1</code>,
    "When the leader has written it",
    <Bad key="l">Records acknowledged by a leader that dies before a follower copies them</Bad>,
    "The default before 3.0",
  ),
  row(
    "all",
    <code key="c">acks=all</code>,
    "When every in-sync replica has it",
    <Good key="l">Nothing, while one in-sync replica survives. min.insync.replicas sets how many that must be</Good>,
    "Default since 3.0; anything you’d be sorry to lose",
  ),
];

export const FAILURE_ROWS: DataTableRow[] = [
  row(
    "rf3-2",
    "RF 3, min.insync 2, acks=all",
    "Keeps accepting writes",
    "Producers get NotEnoughReplicas: writes stop, reads go on",
    <Good key="o">The usual production setting: survives one broker loss with no data loss</Good>,
  ),
  row(
    "rf3-1",
    "RF 3, min.insync 1, acks=all",
    "Keeps accepting writes",
    "Still accepts writes on the leader alone",
    <Bad key="o">If that last copy then dies, acknowledged writes exist nowhere else</Bad>,
  ),
  row(
    "unclean",
    "Add unclean.leader.election.enable=true",
    "No change",
    "If every in-sync replica is gone, an out-of-sync replica may become leader",
    <Bad key="o">Available again, minus whatever it hadn’t copied. Default false</Bad>,
  ),
];

export const EOS_STEPS: FlowStep[] = [
  { label: "poll", detail: "read_committed", tone: "neutral" },
  { label: "beginTransaction", tone: "primary" },
  { label: "send outputs", detail: "to output topics", tone: "primary" },
  { label: "sendOffsetsToTransaction", detail: "input offsets", tone: "primary" },
  { label: "commit", detail: "both, or neither", tone: "success" },
];

export const SEMANTICS_ROWS: DataTableRow[] = [
  row(
    "amo",
    "At most once",
    "Commit, then process",
    <Bad key="c">Records in flight are skipped</Bad>,
    <Good key="d">Never</Good>,
    "Live metrics, “someone is typing”",
  ),
  row(
    "alo",
    "At least once",
    "Process, then commit (what auto-commit gives a simple single-threaded poll loop)",
    <Good key="c">Nothing lost</Good>,
    <Meh key="d">Records since the last commit are redelivered</Meh>,
    "Almost everything, with an idempotent consumer",
  ),
  row(
    "eos",
    "Exactly once (inside Kafka)",
    "Outputs + offsets in one transaction; readers use read_committed",
    <Good key="c">Nothing lost</Good>,
    <Good key="d">Aborted attempts are invisible</Good>,
    "Kafka Streams, topic-to-topic pipelines",
  ),
];

export const VS_ROWS: DataTableRow[] = [
  row(
    "model",
    "Model",
    "Partitioned, replicated log; consumers pull and track offsets",
    "Broker pushes messages from queues, deletes on ack (Streams add a log since 3.9)",
    "Managed queue; consumers poll, delete on success",
  ),
  row("replay", "Replay", <Good key="k">Yes, within retention</Good>, "Classic queues: no; streams: yes", <Bad key="s">No</Bad>),
  row("order", "Ordering", "Per partition", "Per queue, one consumer", "FIFO queues: per message group"),
  row(
    "retry",
    "Per-message retry / DLQ",
    "Not per record in consumer groups (share groups, 4.2+, add per-record acks)",
    <Good key="r">Built in: nack, dead-letter exchanges</Good>,
    <Good key="s">Built in: visibility timeout, redrive to DLQ</Good>,
  ),
  row("scale", "Sweet spot", "High-throughput event streams, many readers, replay", "Task queues, routing, per-message work", "Zero-ops queues on AWS"),
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "payments",
    "Payment or order pipeline",
    "acks=all, RF 3, min.insync 2; key by order id; at-least-once with an idempotent consumer (dedupe on the payment id)",
    "Losing a charge is unacceptable; a duplicate is caught by the unique key",
  ),
  row(
    "feed",
    "News feed / notification fan-out",
    "One topic of posts, one consumer group per downstream (feed builder, push, search indexer)",
    "Each service reads everything at its own pace; a new one replays from the start",
  ),
  row(
    "metrics",
    "Clickstream, metrics, logs",
    "Keyless or keyed by user, many partitions, acks=1 or all, at-most-once or at-least-once consumers",
    "Volume matters more than every single event",
  ),
  row(
    "streams",
    "Aggregations: counts per minute, fraud scores",
    "Kafka Streams with processing.guarantee=exactly_once_v2",
    "Topic-to-topic, so Kafka transactions give exactly-once counts",
  ),
  row(
    "cdc",
    "Keep a search index or cache in sync with a database",
    "Outbox or change data capture into a compacted topic keyed by row id",
    "Latest value per key, replayable to rebuild the index",
  ),
];

const AMO = "At most once";
const ALO = "At least once + idempotent consumer";
const EOS = "Kafka transactions (exactly once)";
export const DECIDE_OPTIONS = [AMO, ALO, EOS];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What does losing one message cost?",
    answers: {
      [AMO]: "Nothing that matters: the next one supersedes it",
      [ALO]: "Real money or a broken promise to a user",
      [EOS]: "Same, and the result is itself a Kafka record",
    },
    examples: {
      [AMO]: "A GPS ping from a delivery driver every 2 seconds",
      [ALO]: "An order-placed event that triggers a charge",
      [EOS]: "A per-merchant running total of today’s sales",
    },
  },
  {
    question: "What does processing one twice cost?",
    answers: {
      [AMO]: "Something visible and annoying, worse than missing it",
      [ALO]: "Nothing, once the consumer dedupes by a business key",
      [EOS]: "A wrong number that can’t be detected afterwards",
    },
    examples: {
      [AMO]: "A “your driver is here” push notification sent twice",
      [ALO]: "Upserting a product by SKU into a search index",
      [EOS]: "Counting ad clicks for billing advertisers",
    },
  },
  {
    question: "Where does the output go?",
    answers: {
      [AMO]: "Anywhere; nothing is retried",
      [ALO]: "Outside Kafka: a database, an email, a payment API",
      [EOS]: "Only into Kafka topics (and Kafka offsets)",
    },
    examples: {
      [AMO]: "A dashboard websocket",
      [ALO]: "Insert into Postgres with ON CONFLICT DO NOTHING",
      [EOS]: "orders → Kafka Streams → orders-enriched",
    },
  },
  {
    question: "Is there a natural id to dedupe on?",
    answers: {
      [AMO]: "Not needed",
      [ALO]: "Yes, or you can add one (an event id in the record)",
      [EOS]: "Not needed inside Kafka; transactions do it",
    },
    examples: {
      [AMO]: "Typing indicators",
      [ALO]: "paymentId as a unique key in the ledger table",
      [EOS]: "Joining a click stream with an impression stream",
    },
  },
  {
    question: "How much latency and complexity can you spend?",
    answers: {
      [AMO]: "Least: no waiting, no dedupe store",
      [ALO]: "A dedupe check or upsert per record",
      [EOS]: "Transaction commits per batch, read_committed readers wait for the commit",
    },
    examples: {
      [AMO]: "Live viewer counts on a stream",
      [ALO]: "Sending order emails with a sent-emails table",
      [EOS]: "A fraud-scoring pipeline that must not double-count",
    },
  },
];

const KAFKA = "Kafka (a log)";
const QUEUE = "A classic queue (RabbitMQ, SQS)";
export const LOG_OPTIONS = [KAFKA, QUEUE];

export const LOG_ROWS: DecisionRow[] = [
  {
    question: "Will anyone need to read the same messages again, or later?",
    answers: { [KAFKA]: "Yes: replay, backfills, new consumers", [QUEUE]: "No: each message is a job done once" },
    examples: { [KAFKA]: "Rebuilding a recommendations model from 30 days of clicks", [QUEUE]: "Resizing an uploaded image" },
  },
  {
    question: "How many independent services consume it?",
    answers: { [KAFKA]: "Several, each at its own pace", [QUEUE]: "One worker pool" },
    examples: { [KAFKA]: "Order events read by billing, shipping and analytics", [QUEUE]: "Sending password-reset emails" },
  },
  {
    question: "Do individual messages need their own retries, delays or priorities?",
    answers: { [KAFKA]: "Rarely; handled with retry topics or a DLT", [QUEUE]: "Often" },
    examples: { [KAFKA]: "Streaming page views to a warehouse", [QUEUE]: "Retry a webhook delivery in 1, 5, then 30 minutes" },
  },
  {
    question: "What throughput and ordering do you need?",
    answers: { [KAFKA]: "Very high, ordered per key", [QUEUE]: "Moderate; order rarely matters" },
    examples: { [KAFKA]: "Millions of ride location updates per minute, ordered per ride", [QUEUE]: "A few hundred PDF reports an hour" },
  },
];

export const TERMS: Term[] = [
  { term: "Offset", detail: "A record’s position in its partition: 0, 1, 2 … It never changes and is never reused." },
  { term: "High watermark", detail: "The end of the part of the log every in-sync replica has. Consumers only read below it." },
  { term: "ISR", detail: "In-sync replicas: the leader plus followers that have caught up within replica.lag.time.max.ms (30 s by default)." },
  { term: "Committed offset", detail: "The next offset a group will read in a partition, stored in the internal __consumer_offsets topic." },
  { term: "Lag", detail: "Latest offset minus committed offset: how far a group is behind, per partition." },
  { term: "Rebalance", detail: "Re-dividing a group’s partitions when a member joins, leaves, or is declared dead." },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Leaving enable.auto.commit on and assuming at-least-once",
    consequence:
      "Auto-commit commits every 5 s whatever you did with the records. Handing records to another thread, or committing during a long batch, turns it into at-most-once without anyone noticing.",
  },
  {
    mistake: "Calling a Kafka pipeline “exactly once” when it writes to a database or calls an API",
    consequence:
      "Transactions cover Kafka topics and offsets only. The database write can happen and the commit fail, so the record is processed again. Make the side effect idempotent, or store the offset with the output.",
  },
  {
    mistake: "acks=all with min.insync.replicas=1",
    consequence: "When the ISR shrinks to the leader alone, acks=all means one copy, and losing that broker loses acknowledged writes.",
  },
  {
    mistake: "Choosing a key with a few huge values",
    consequence: "One partition (and one consumer) gets most of the traffic: a hot partition no amount of extra consumers can help.",
  },
  {
    mistake: "Adding partitions to a keyed topic in production",
    consequence: "hash % P changes, so new records for a key land in a different partition from its old ones, and ordering per key breaks at the switch.",
  },
  {
    mistake: "More consumers than partitions",
    consequence: "The extras sit idle. Parallelism inside one group is capped at the partition count (share groups, 4.2+, are the exception).",
  },
  {
    mistake: "Retrying a poison record forever in the listener",
    consequence: "The partition stops moving and lag grows without bound. Retry a bounded number of times, then send it to a dead-letter topic.",
  },
  {
    mistake: "Slow processing inside the poll loop",
    consequence: "Exceed max.poll.interval.ms (5 minutes by default) and the consumer is kicked out, its partitions reassigned, and its uncommitted work redone: a rebalance storm.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A queue deletes a message once it is handled; Kafka keeps an append-only log per partition and each consumer group keeps its own offset, so many services can read the same data and replay it.",
  "The key picks the partition (murmur2 hash mod the partition count). Order is guaranteed per partition only, so key by the entity whose events must stay in order.",
  "A group uses at most one consumer per partition: the partition count is your ceiling on parallelism, and changing it later remaps keys.",
  "Durability is acks=all with replication factor 3 and min.insync.replicas 2, plus unclean leader election off (the default). acks=all and idempotence have been the producer defaults since 3.0.",
  "Commit before processing gives at-most-once (crash = loss); commit after gives at-least-once (crash = duplicates). Both are visible in the sim.",
  "Exactly-once inside Kafka is the idempotent producer plus transactions plus read_committed consumers: outputs and offsets commit together or not at all.",
  "The moment a side effect leaves Kafka, you are back to at-least-once: make the consumer idempotent, or use an inbox or outbox.",
  "Kafka has no per-record retry in consumer groups: bounded retries then a dead-letter topic is an application pattern (Spring Kafka, Kafka Connect, and share groups in 4.4 provide one).",
];
