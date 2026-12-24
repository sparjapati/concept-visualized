import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { KafkaSim } from "@/components/sims/kafka-delivery-guarantees/kafka-sim";
import type { KafkaSettings } from "@/components/sims/kafka-delivery-guarantees/state";
import { KafkaProvider, ShowMeKafka } from "@/components/sims/kafka-delivery-guarantees/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { TOTAL_RECORDS, type ScriptEvent } from "@/lib/sim/kafka-delivery-guarantees";
import {
  ACKS_ROWS,
  AT_LEAST_ONCE_KOTLIN,
  AT_MOST_ONCE_FRAGMENT,
  COMPACT_CLI,
  CONNECT_DLQ,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EOS_STEPS,
  FAILURE_ROWS,
  INTERVIEW_ROWS,
  LEDGER_ANALOGY,
  LOG_OPTIONS,
  LOG_ROWS,
  PITFALLS,
  PRODUCER_KOTLIN,
  QUEUE_VS_LOG,
  SEMANTICS_ROWS,
  SPRING_DLT_KOTLIN,
  TAKEAWAYS,
  TERMS,
  TOPIC_CLI,
  TRANSACTION_KOTLIN,
  VS_ROWS,
} from "./content";

const SLUG = "kafka-delivery-guarantees";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const KD = "https://kafka.apache.org/44";
const KIP = "https://cwiki.apache.org/confluence/display/KAFKA";

const CRASH_CONSUMER: ScriptEvent[] = [{ at: 6, action: "crashConsumer" }];
const CRASH_BROKER: ScriptEvent[] = [{ at: 5, action: "crashBroker" }];

function Show({ patch, script, children }: { patch: Partial<KafkaSettings>; script?: ScriptEvent[]; children: React.ReactNode }) {
  return <ShowMeKafka action={{ type: "demo", patch, script }}>{children}</ShowMeKafka>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <Link href={`/concepts/${slug}/`} className={link}>
      {children}
    </Link>
  );
}

/** A link to a page in the series that may not be published yet. */
function L({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

export default function KafkaDeliveryGuaranteesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <KafkaProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <KafkaSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="queue-to-log" title="From a queue to a log">
              <p>
                A classic message queue hands each message to one consumer and deletes it once that consumer acknowledges it (see{" "}
                <P slug="message-queue-vs-pubsub">message queue vs pub/sub</P>). That is right for jobs, and wrong for events that several
                services care about. A second service that wants the same orders needs its own queue, set up before the orders arrive. A bug
                found on Friday can’t be fixed by reprocessing Monday’s messages, because they are gone. And the broker tracks delivery
                state for every single message, which limits how fast it can go.
              </p>
              <p>
                Kafka keeps a <strong>log</strong> instead: each partition of a topic is an append-only file of records at fixed{" "}
                <strong>offsets</strong>, kept for a retention period (7 days by default) whether anyone has read them or not. A consumer
                doesn’t remove anything; it remembers how far it has read, one number per partition. Every <strong>consumer group</strong>{" "}
                keeps its own numbers, so billing, shipping and analytics read the same records independently, and any of them can rewind.
                It is the same idea as a database’s <P slug="write-ahead-log">write-ahead log</P>, exposed as the product.
              </p>
              <Analogy items={LEDGER_ANALOGY} />
              <DataTable caption="A queue vs a log" columns={["", "Classic queue", "Kafka log"]} rows={QUEUE_VS_LOG} />
              <p>
                <strong>What the log costs in return.</strong> Order holds only inside one partition. A group can use at most one consumer
                per partition, so the partition count, chosen up front, caps its parallelism. The broker no longer knows which records were
                handled: the consumer decides when to move its offset, and that one decision is where messages get lost or duplicated,
                which is most of this page. And there is no per-record retry: a record that keeps failing blocks its partition unless you
                move it aside.
              </p>
              <p>
                The sim runs one producer writing {TOTAL_RECORDS} records for six users (A to F) into a topic on three brokers, and one consumer
                group reading them in batches. Every failure button on this page is one of its presets.
              </p>
            </Section>

            <Section id="partitions" title="Topics, partitions and keys">
              <p>
                A <strong>topic</strong> is split into <strong>partitions</strong>, each on a different broker, so writes and reads spread
                across machines. The producer decides which partition each record goes to:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>With a key:</strong> <code>toPositive(murmur2(keyBytes)) % numPartitions</code>, where <code>toPositive</code> clears the sign
                    bit (the producer’s built-in partitioner). The same key always lands in the same partition, so all of one user’s or one order’s events stay in order.
                    The sim hashes its six keys with this exact function.
                  </>,
                  <>
                    <strong>Without a key:</strong> the producer sticks to one partition until it has sent a batch’s worth (
                    <code>batch.size</code>) there, then switches. This is the sticky partitioner (KIP-480, Kafka 2.4), made strictly
                    uniform and load-aware in 3.3 (KIP-794, <code>partitioner.adaptive.partitioning.enable</code>, default true). The old{" "}
                    <code>DefaultPartitioner</code> and <code>UniformStickyPartitioner</code> classes were removed in 4.0;{" "}
                    <code>partitioner.ignore.keys=true</code> spreads even keyed records this way.
                  </>,
                ]}
              />
              <Row>
                <Show patch={{ keys: "none", consumers: 3 }}>Show me: no key, order breaks</Show>
                <Show patch={{ partitions: 6, consumers: 6 }}>6 partitions, 6 consumers</Show>
              </Row>
              <p>
                Without a key, one user’s records end up in several partitions read by different consumers, and the “applied per key” line
                turns red: B4 is applied before B2. Kafka promises order <strong>per partition only</strong>, so choose the key by asking
                “whose events must never be reordered?”: the order id for an order’s lifecycle, the account id for a ledger.
              </p>
              <CodeBlock language="bash" caption="Create a topic: partitions, replication, and the durability floor" code={TOPIC_CLI} />
              <SubHeading>Hot partitions and the partition count</SubHeading>
              <p>
                A hash spreads <em>many</em> keys evenly, but a handful of keys, or one giant key, does not. Hashing the six keys “A” to “F”
                onto 3 partitions puts four of them on partition 1 (the sim’s keys were picked to spread evenly). A celebrity’s user id or a
                single huge tenant makes one partition, and its one consumer, the bottleneck; adding consumers doesn’t help. Fixes: a more
                granular key (order id instead of merchant id), or salting a known hot key across a few partitions and accepting that its
                order is lost.
              </p>
              <p>
                Pick the partition count from the throughput you need divided by what one consumer can process, with headroom (see{" "}
                <L slug="back-of-envelope-estimation">back-of-envelope estimation</L>). You can add partitions later but never remove them,
                and adding them changes <code>hash % P</code>, so new records for a key go to a different partition than its old ones. This
                is plain modulo hashing, not <P slug="consistent-hashing">consistent hashing</P>.
              </p>
            </Section>

            <Section id="replication" title="Replication: leaders, ISR and acks">
              <p>
                Each partition has a <strong>replication factor</strong> (3 in production; the broker default is 1). One replica is the{" "}
                <strong>leader</strong>, which takes all writes; the others are <strong>followers</strong> that copy it. Followers that are
                caught up form the <strong>in-sync replica set (ISR)</strong>; one that falls more than{" "}
                <code>replica.lag.time.max.ms</code> (30 s) behind is dropped from it. A record is <em>committed</em> once every in-sync
                replica has it, and only committed records, those below the <strong>high watermark</strong>, are ever given to consumers.
                In the sim, cells with a dashed border are not replicated yet.
              </p>
              <DataTable caption="acks: when the producer counts a record as written" columns={["Setting", "Acknowledged when", "What a leader crash can lose", "Use for"]} rows={ACKS_ROWS} />
              <Row>
                <Show patch={{ acks: "1" }} script={CRASH_BROKER}>
                  Show me: acks=1, the leader dies
                </Show>
                <Show patch={{ acks: "0" }} script={CRASH_BROKER}>
                  acks=0
                </Show>
                <Show patch={{ acks: "all" }} script={CRASH_BROKER}>
                  acks=all
                </Show>
              </Row>
              <p>
                With <code>acks=1</code> the crashed leader had acknowledged records its followers hadn’t copied; the new leader never had
                them, so they are gone. With <code>acks=0</code> the producer also keeps firing records at a partition with no leader during
                the failover and never learns they failed. With <code>acks=all</code> the same records were never acknowledged, so the
                producer retries them on the new leader, and a retry of a record that <em>had</em> reached the followers is dropped by the
                broker as a duplicate (more on that below).
              </p>
              <p>
                <code>acks=all</code> waits for the current ISR, however small it has shrunk. <code>min.insync.replicas</code> (default 1)
                sets the floor: below it, acks=all writes fail with <code>NotEnoughReplicas</code> rather than succeed on too few copies.
              </p>
              <DataTable caption="Replication factor 3: what happens as brokers fail" columns={["Setup", "One broker down", "Two brokers down", "Result"]} rows={FAILURE_ROWS} />
              <p>
                Since 4.0 the controller also tracks <strong>eligible leader replicas</strong> (KIP-966): replicas outside the ISR that are
                known to have every committed record and so can safely become leader, which narrows the cases where unclean election is
                tempting. It is on by default for new clusters since 4.1.
              </p>
              <SubHeading>KRaft: no more ZooKeeper</SubHeading>
              <p>
                Who leads each partition, and which replicas are in sync, is cluster metadata. Kafka used to keep it in{" "}
                <P slug="zookeeper">ZooKeeper</P>. KRaft (KIP-500) moved it into Kafka itself: a small quorum of controller nodes replicates
                a metadata log with Raft (see <L slug="raft-leader-election">Raft and leader election</L>). KRaft was declared production
                ready in 3.3, and <strong>Kafka 4.0 removed ZooKeeper mode</strong>; a ZooKeeper cluster must migrate to KRaft on 3.x before
                upgrading to 4.x.
              </p>
            </Section>

            <Section id="consumer-groups" title="Consumer groups, rebalances and lag">
              <p>
                Consumers that share a <code>group.id</code> divide the topic’s partitions between them; each partition is read by exactly
                one member. Five partitions and two consumers: one gets three, the other two (range assignment, the first entry in the
                classic consumer’s default list). Six consumers on two partitions: four sit idle. Within a group,{" "}
                <strong>the partition count is the maximum parallelism</strong>.
              </p>
              <Row>
                <Show patch={{ partitions: 2, consumers: 4 }}>Show me: 4 consumers, 2 partitions</Show>
                <Show patch={{ consumers: 1 }}>One consumer: lag builds</Show>
              </Row>
              <p>
                <strong>Lag</strong> is the latest offset minus the committed offset: how far behind the group is, per partition. It is the
                number to alert on. Consumers <em>pull</em> records at their own pace, so a slow consumer simply falls behind, and the log,
                not the consumer’s memory, absorbs the backlog: that is Kafka’s backpressure. With one consumer the sim’s producer writes
                twice as fast as it reads, and lag climbs until the producer stops.
              </p>
              <SubHeading>Rebalances</SubHeading>
              <p>
                When a member joins, leaves, or stops heartbeating for <code>session.timeout.ms</code> (45 s by default), the group
                redivides the partitions. The new owner of a partition starts from the <em>committed</em> offset, which is why the commit
                strategy below matters. Use the + and − buttons while the sim runs: a graceful leave finishes and commits its batch first,
                so nothing is lost or repeated. How the redivision happens has changed three times:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Eager</strong> (the original protocol): every member gives up all its partitions and rejoins, and the whole
                    group stops until the new assignment arrives. Its limitation: one consumer restarting pauses everyone. The sim models
                    this barrier.
                  </>,
                  <>
                    <strong>Cooperative</strong> (KIP-429, 2.4, <code>CooperativeStickyAssignor</code>): members keep the partitions they
                    are keeping and only hand over the ones that move, over two rounds. Its limitation: still a group-wide protocol run by
                    the clients, so one slow or misbehaving member holds up the rest.
                  </>,
                  <>
                    <strong>The consumer rebalance protocol</strong> (KIP-848, GA in 4.0, <code>group.protocol=consumer</code>): the
                    broker’s group coordinator computes the assignment (<code>uniform</code> or <code>range</code>) and members reconcile
                    incrementally with no group-wide barrier; a member whose partitions don’t change is unaffected. In 4.4 the client
                    default is still <code>classic</code>, so you opt in.
                  </>,
                ]}
              />
              <p>
                Avoid needless rebalances: give each instance a stable <code>group.instance.id</code> (static membership) so a quick
                restart doesn’t move its partitions, and keep each poll loop iteration under <code>max.poll.interval.ms</code> (5 minutes),
                or the consumer is presumed stuck and removed.
              </p>
              <TermList items={TERMS} columns={2} />
            </Section>

            <Section id="delivery-semantics" title="Delivery semantics: at most, at least, exactly once">
              <p>
                Kafka’s own docs split delivery guarantees into two problems: getting a record into the log durably (the producer side,
                above) and processing it once (the consumer side). On the consumer side it comes down to one question:{" "}
                <strong>do you commit the offset before or after doing the work?</strong>
              </p>
              <DataTable
                caption="The three guarantees on the consumer side"
                columns={["Guarantee", "How", "On a crash, lost?", "Duplicated?", "Typical use"]}
                rows={SEMANTICS_ROWS}
              />
              <SubHeading>At most once: commit, then process</SubHeading>
              <p>
                The offset moves past the batch first. If the consumer dies half-way, the new owner starts after records nobody processed.
              </p>
              <CodeBlock language="kotlin" caption="At most once (fragment)" code={AT_MOST_ONCE_FRAGMENT} />
              <Row>
                <Show patch={{ commit: "before" }} script={CRASH_CONSUMER}>
                  Show me: commit before, crash
                </Show>
              </Row>
              <SubHeading>At least once: process, then commit</SubHeading>
              <p>
                The offset moves only after the batch is done. A crash half-way means the new owner re-reads from the old offset and
                processes the first part of the batch again: nothing lost, some records twice. This is what you almost always want, paired
                with a consumer that tolerates repeats.
              </p>
              <CodeBlock language="kotlin" caption="At least once: manual commit after processing" code={AT_LEAST_ONCE_KOTLIN} />
              <Row>
                <Show patch={{ commit: "after" }} script={CRASH_CONSUMER}>
                  Show me: commit after, crash
                </Show>
              </Row>
              <p>
                Duplicates also come from rebalances (a consumer that lost its partitions mid-batch can’t commit them) and from producer
                retries. Handle them with an <P slug="idempotency">idempotent consumer</P>: a unique key on the business id, an upsert, or
                an inbox table of processed event ids (<P slug="outbox-inbox">outbox and inbox</P>).
              </p>
              <SubHeading>The idempotent producer</SubHeading>
              <p>
                Before 0.11, a producer that didn’t get an acknowledgement (a timeout, a leader crash) could only resend, and if the first
                write had in fact landed, the log held the record twice. The idempotent producer fixes that: the broker gives each producer
                a <strong>producer id</strong>, the producer numbers its records per partition with a <strong>sequence number</strong>, and
                the broker drops a sequence it has already written (and rejects gaps). It needs <code>acks=all</code>, retries, and at most
                5 in-flight requests per connection (the broker remembers the last 5 batches per producer), and it keeps ordering with
                retries. It is on by default since 3.0 (KIP-679) if no conflicting setting is made; setting <code>acks=1</code> silently
                turns it off. A bug kept the default from applying in 3.0.0 and 3.1.0, fixed in 3.0.1, 3.1.1 and 3.2.0.
              </p>
              <CodeBlock language="kotlin" caption="A durable producer (the 3.0+ defaults, made explicit)" code={PRODUCER_KOTLIN} />
              <p>
                It removes duplicates caused by <em>retries inside one producer session</em>. It does nothing for a producer that restarts
                and sends the same business event again, or for consumers.
              </p>
              <SubHeading>Exactly once inside Kafka: transactions</SubHeading>
              <p>
                For a consume-transform-produce loop (read from one topic, write to another), Kafka can make the output records{" "}
                <em>and</em> the input offsets one atomic write (KIP-98, 0.11). The committed offsets live in an internal topic,{" "}
                <code>__consumer_offsets</code>, so they can be part of the same transaction as the outputs. A <code>transactional.id</code>{" "}
                lets a restarted instance fence off its zombie predecessor. Downstream consumers set{" "}
                <code>isolation.level=read_committed</code> (the default is <code>read_uncommitted</code>) and never see records from
                aborted transactions; they read only up to the last stable offset, so an open transaction delays them.
              </p>
              <FlowChain steps={EOS_STEPS} label="One transaction per batch" />
              <CodeBlock language="kotlin" caption="Consume, transform, produce: exactly once inside Kafka" code={TRANSACTION_KOTLIN} />
              <Row>
                <Show patch={{ commit: "transactional" }} script={CRASH_CONSUMER}>
                  Show me: in a transaction, crash
                </Show>
              </Row>
              <p>
                In the sim the crashed consumer’s outputs are aborted along with its offsets; the new owner redoes the batch and the reader
                sees each output once. Kafka Streams wraps all of this behind <code>processing.guarantee=exactly_once_v2</code>. Since 4.0
                (with 4.0 clients) the transaction protocol bumps the producer epoch on every transaction (KIP-890), closing a gap where a late write from a
                hung transaction could slip into the next one.
              </p>
              <SubHeading>Why end-to-end exactly once still needs an idempotent consumer</SubHeading>
              <p>
                A transaction covers Kafka topics and Kafka offsets, nothing else. Charge a card, send an email or write to Postgres inside
                the loop, and the external write can succeed while the Kafka commit fails: the batch is processed again. Kafka’s docs say
                exactly-once to other systems “generally requires cooperation with such systems”: either store the offset in the same
                database transaction as the output (and seek to it on start), or make the side effect idempotent. On the producing side,
                publishing to Kafka from a service that also writes to its database is the dual-write problem the{" "}
                <P slug="outbox-inbox">transactional outbox</P> solves. See also why exactly-once across systems is hard on the{" "}
                <P slug="idempotency">idempotency</P> page and in <P slug="distributed-transactions">distributed transactions</P>.
              </p>
              <Callout emphasis>
                In practice: acks=all and the idempotent producer for writes, commit after processing, and an idempotent consumer. Reach for
                transactions only when both ends are Kafka.
              </Callout>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="operations" title="Retries, dead letters and poison messages">
            <p>
              A <strong>poison message</strong> is a record that fails every time: it can’t be deserialised, or it breaks a business rule.
              In a consumer group the offset can’t skip one record and come back to it later, so an endless in-place retry stops the whole
              partition while lag grows. The standard answer is a pattern, not a broker feature: retry a few times with backoff (see{" "}
              <P slug="retries-backoff-jitter">retries, backoff and jitter</P>), then publish the record to a{" "}
              <strong>dead-letter topic</strong> with the error in its headers, commit, and move on. Someone inspects and replays the DLT
              later.
            </p>
            <InfoCardGrid>
              <InfoCard title="Spring for Apache Kafka">
                <p>
                  <code>DefaultErrorHandler</code> retries in place (by default 10 attempts with no delay) and then hands the record to a
                  recoverer; <code>DeadLetterPublishingRecoverer</code> publishes it to <code>&lt;topic&gt;-dlt</code> on the same partition,
                  so the DLT needs at least as many partitions. Non-blocking retry topics (<code>@RetryableTopic</code>) move a failing
                  record aside so the partition keeps flowing, at the cost of its order.
                </p>
              </InfoCard>
              <InfoCard title="Kafka Connect">
                <p>
                  Sink connectors can route records that fail conversion, transformation or delivery to a DLQ topic with{" "}
                  <code>errors.tolerance=all</code> and <code>errors.deadletterqueue.topic.name</code> (off by default).
                </p>
              </InfoCard>
              <InfoCard title="Share groups (4.2+)">
                <p>
                  Queues for Kafka (KIP-932, production ready in 4.2): consumers in a share group take records from the same partitions,
                  acknowledge each record, and count delivery attempts. Since 4.4 (KIP-1191) records past the delivery limit or rejected can
                  go to a dead-letter topic set on the group. No ordering guarantee, so use them for independent jobs.
                </p>
              </InfoCard>
            </InfoCardGrid>
            <CodeBlock language="kotlin" caption="Spring Kafka: three attempts, then the dead-letter topic" code={SPRING_DLT_KOTLIN} />
            <CodeBlock language="properties" caption="Kafka Connect sink: errors to a DLQ" code={CONNECT_DLQ} />
            <SubHeading>Retention vs compaction</SubHeading>
            <p>
              <code>cleanup.policy=delete</code> (the default) drops whole old segments after <code>retention.ms</code> (7 days) or a size
              limit: a history with an expiry date. <code>cleanup.policy=compact</code> keeps at least the latest record for every key and
              removes older ones in the background: a changelog you can replay to rebuild current state (a cache, a search index, a
              Kafka Streams table). A record with a null value is a tombstone that deletes its key after{" "}
              <code>delete.retention.ms</code> (1 day). A group’s committed offsets expire too: 7 days (
              <code>offsets.retention.minutes</code>) after the group becomes empty, after which it starts from{" "}
              <code>auto.offset.reset</code>.
            </p>
            <CodeBlock language="bash" caption="A compacted topic" code={COMPACT_CLI} />
          </Section>

          <Section id="vs-queues" title="Kafka vs RabbitMQ vs SQS">
            <p>
              Briefly, since <P slug="message-queue-vs-pubsub">message queue vs pub/sub</P> covers the models themselves:
            </p>
            <DataTable columns={["", "Kafka", "RabbitMQ", "Amazon SQS"]} rows={VS_ROWS} />
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
            <p>
              Streams of events in an interview usually end up feeding something else: a read model rebuilt by replaying the log (
              <L slug="event-sourcing-cqrs">event sourcing and CQRS</L>), or live updates pushed to clients (
              <P slug="real-time-updates">real-time updates</P>).
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which delivery guarantee?</SubHeading>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <SubHeading>A log or a queue?</SubHeading>
          <DecisionTable options={LOG_OPTIONS} rows={LOG_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default to at-least-once with an idempotent consumer. Drop to at-most-once only when a lost message is harmless and a
              duplicate is not; use transactions when input and output are both Kafka topics.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <P slug="message-queue-vs-pubsub">Message queue vs pub/sub</P>: the delivery models a log combines.
                </>,
                <>
                  <P slug="idempotency">Idempotency</P> and <P slug="outbox-inbox">outbox and inbox</P>: how at-least-once becomes
                  effectively once across systems.
                </>,
                <>
                  <P slug="write-ahead-log">Write-ahead log</P>: the same append-only idea inside one database.
                </>,
                <>
                  <P slug="zookeeper">ZooKeeper</P> and <L slug="raft-leader-election">Raft</L>: where Kafka kept its metadata, and how
                  KRaft keeps it now.
                </>,
                <>
                  <P slug="consistent-hashing">Consistent hashing</P>: what Kafka’s modulo partitioner is not, and why adding partitions
                  remaps keys.
                </>,
                <>
                  <P slug="distributed-transactions">Distributed transactions</P> and <P slug="retries-backoff-jitter">retries</P>: the
                  failure handling around a consumer.
                </>,
                <>
                  <L slug="event-sourcing-cqrs">Event sourcing, CQRS and CDC</L>: using the log as the source of truth.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="design" href={`${KD}/design/design/`} {...ext}>
                  Apache Kafka 4.4 docs: Design (delivery semantics, replication, log compaction, pull model)
                </a>,
                <a key="prod" href={`${KD}/configuration/producer-configs/`} {...ext}>
                  Apache Kafka 4.4: Producer configs (acks, enable.idempotence, partitioner.*, max.in.flight, delivery.timeout.ms)
                </a>,
                <a key="cons" href={`${KD}/configuration/consumer-configs/`} {...ext}>
                  Apache Kafka 4.4: Consumer configs (group.protocol, enable.auto.commit, isolation.level, session and poll timeouts)
                </a>,
                <a key="topic" href={`${KD}/configuration/topic-configs/`} {...ext}>
                  Apache Kafka 4.4: Topic configs (min.insync.replicas, unclean.leader.election.enable, retention.ms, cleanup.policy)
                </a>,
                <a key="broker" href={`${KD}/configuration/broker-configs/`} {...ext}>
                  Apache Kafka 4.4: Broker configs (replica.lag.time.max.ms, offsets.retention.minutes, group.consumer.*)
                </a>,
                <a key="connect" href={`${KD}/configuration/kafka-connect-configs/`} {...ext}>
                  Apache Kafka 4.4: Kafka Connect configs (errors.deadletterqueue.*)
                </a>,
                <a key="upgrade" href={`${KD}/getting-started/upgrade/`} {...ext}>
                  Apache Kafka 4.4: Upgrading (ZooKeeper removal in 4.0, KIP-848 GA, KIP-890, KIP-966, KIP-932, KIP-1191)
                </a>,
                <a key="up30" href="https://kafka.apache.org/30/getting-started/upgrade/" {...ext}>
                  Apache Kafka 3.0: Upgrading (KIP-679 defaults, KAFKA-13598)
                </a>,
                <a key="kip98" href={`${KIP}/KIP-98+-+Exactly+Once+Delivery+and+Transactional+Messaging`} {...ext}>
                  KIP-98: Exactly Once Delivery and Transactional Messaging
                </a>,
                <a key="kip480" href={`${KIP}/KIP-480%3A+Sticky+Partitioner`} {...ext}>
                  KIP-480: Sticky Partitioner
                </a>,
                <a key="kip794" href={`${KIP}/KIP-794%3A+Strictly+Uniform+Sticky+Partitioner`} {...ext}>
                  KIP-794: Strictly Uniform Sticky Partitioner
                </a>,
                <a key="kip500" href={`${KIP}/KIP-500%3A+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum`} {...ext}>
                  KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum
                </a>,
                <a key="kip848" href={`${KIP}/KIP-848%3A+The+Next+Generation+of+the+Consumer+Rebalance+Protocol`} {...ext}>
                  KIP-848: The Next Generation of the Consumer Rebalance Protocol
                </a>,
                <a key="kip679" href={`${KIP}/KIP-679%3A+Producer+will+enable+the+strongest+delivery+guarantee+by+default`} {...ext}>
                  KIP-679: Producer will enable the strongest delivery guarantee by default
                </a>,
                <a
                  key="partitioner"
                  href="https://github.com/apache/kafka/blob/trunk/clients/src/main/java/org/apache/kafka/clients/producer/internals/BuiltInPartitioner.java"
                  {...ext}
                >
                  Kafka source: BuiltInPartitioner.partitionForKey and Utils.murmur2
                </a>,
                <a key="spring" href="https://docs.spring.io/spring-kafka/reference/kafka/annotation-error-handling.html" {...ext}>
                  Spring for Apache Kafka 4.2 reference: error handling, DefaultErrorHandler, DeadLetterPublishingRecoverer
                </a>,
              ]}
            />
          </Section>
        </div>
      </KafkaProvider>
    </ConceptPage>
  );
}
