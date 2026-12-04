import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ConsumerCrash } from "@/components/sims/dual-write/consumer-crash";
import { DualWriteSim } from "@/components/sims/dual-write/dual-write-sim";
import { DualWriteProvider, ShowMeDualWrite } from "@/components/sims/dual-write/store";
import { OutboxInboxSim } from "@/components/sims/outbox-inbox/outbox-inbox-sim";
import { OutboxProvider, ShowMeOutbox } from "@/components/sims/outbox-inbox/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Run } from "@/lib/sim/dual-write";
import {
  CDC,
  CLAIM_VARIANTS,
  CLERK_ANALOGY,
  CONSUMER_CODE,
  DUAL_WRITE,
  INBOX_ROWS,
  INBOX_SQL,
  INBOX_TABLE,
  INBOX_YES,
  LIFECYCLE,
  METADATA,
  MISTAKES,
  NATURAL,
  NEED_ROWS,
  NO,
  OUTBOX_SQL,
  OUTBOX_TABLE,
  POLLING,
  RELAY_FLOW,
  RELAY_KINDS,
  RELAY_ROWS,
  SPRING_CODE,
  TAKEAWAYS,
  TOGETHER,
  YES,
} from "./content";

const SLUG = "outbox-inbox";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ run, children }: { run: Run; children: React.ReactNode }) {
  return <ShowMeDualWrite action={{ type: "setVariant", variant: run, play: true }}>{children}</ShowMeDualWrite>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function OutboxInboxPage() {
  return (
    <ConceptPage slug={SLUG}>
      <DualWriteProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Two systems, one truth, no transaction between them.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            The outbox makes sure the message is never lost; the inbox makes sure it is never applied twice. You need both, because
            neither is enough alone.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <DualWriteSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="dual-write" title="The problem: the dual write">
              <p>
                Almost every service eventually has to do two things at once: <strong>change its own database</strong> (save the
                order) and <strong>tell the outside world</strong> (publish <code>OrderPlaced</code>). They live in two systems, your
                database and your broker, with no transaction spanning them, so whichever order you pick, a crash in the gap breaks
                something:
              </p>
              <DataTable columns={["Order", "Crash in the gap", "Result"]} rows={DUAL_WRITE} />
              <p>
                Both failures are <strong>rare and silent</strong>, the worst combination: they don’t show up in testing, and when
                they happen in production the data is already inconsistent.
              </p>
              <Row>
                <Show run="publish-first">Show me: publish, then commit</Show>
                <Show run="commit-first">Show me: commit, then publish</Show>
              </Row>
              <Callout tone="side">
                <strong>“But I publish inside @Transactional.”</strong> That binds one database connection. <code>kafkaTemplate.send()</code>{" "}
                talks to a system that isn’t in that transaction, so the message is out, perhaps already consumed, before the
                database decides whether to commit. Kafka’s own transactions make several Kafka writes and offset commits atomic with{" "}
                <em>each other</em>, not with PostgreSQL; chaining the two commits only narrows the gap.
              </Callout>
              <p>
                <strong>Why not a distributed transaction?</strong>{" "}
                <Link href="/concepts/distributed-transactions/" className={link}>
                  Two-phase commit
                </Link>{" "}
                technically solves it, but it blocks when the coordinator fails, it’s slow, and Kafka, SQS and RabbitMQ in typical
                setups don’t do XA with your database in a way anyone wants to run. These two patterns are what the industry did
                instead.
              </p>
              <Analogy items={CLERK_ANALOGY} />
            </Section>

            <Section id="outbox" title="The outbox (producer side)">
              <p>
                <strong>Write the event into your own database, in the same transaction as the business change.</strong> Both rows
                commit or neither does, because it’s one transaction in one database. The dual write is gone; there is only one write.
              </p>
              <CodeBlock language="sql" code={OUTBOX_SQL} />
              <p>A separate <strong>relay</strong> then reads unpublished rows and pushes them to the broker:</p>
              <CodeBlock language="text" code={RELAY_FLOW} />
              <p>
                “Relay” means a forwarder, as in a relay race: your service runs its leg and drops the baton in the out-tray; the
                relay runs the next. It’s a <strong>role, not a technology</strong>: a <code>@Scheduled</code> method in the same
                service (the usual start), a small separate deployment, or a CDC connector like Debezium. What makes it work is that it
                runs <strong>outside the original transaction, asynchronously</strong>, which is exactly what removes the dual write,
                and exactly why delivery can only be at-least-once.
              </p>
              <SubHeading>Two ways to run the relay</SubHeading>
              <DataTable columns={["", "Polling publisher", "CDC / log tailing"]} rows={RELAY_KINDS} />
              <p>
                <strong>Start with polling.</strong> It’s a scheduled job, easy to reason about, and fast enough for most systems.
                Move to CDC, which tails the{" "}
                <Link href="/concepts/write-ahead-log/" className={link}>
                  write-ahead log
                </Link>
                , when polling load or latency actually hurts.
              </p>
              <SubHeading>Why the outbox is only half the answer</SubHeading>
              <p>
                The relay publishes a row, then marks it published. If it crashes between the two, the row still looks unpublished, so
                it’s published again on restart. That’s unavoidable: marking first and publishing second loses messages instead, which
                is worse. So duplicates are a normal part of the outbox, not a bug to fix on the producer side.
              </p>
              <Row>
                <Show run="outbox">Show me: the outbox alone</Show>
              </Row>
            </Section>

            <Section id="inbox" title="The inbox (consumer side)">
              <p>
                Since duplicates are guaranteed, the consumer must make re-processing harmless. The inbox records what it has already
                handled, <strong>in the same transaction as the work itself</strong>:
              </p>
              <CodeBlock language="sql" code={INBOX_SQL} />
              <p>
                A second copy inserts zero rows, so the work is skipped: the primary key does the deduplication, with no extra locking.
                Use <code>ON CONFLICT DO NOTHING</code> and check the row count rather than letting the insert fail: in PostgreSQL a
                unique-violation error aborts the whole transaction. The atomicity is the point: record-then-work loses messages on a
                crash between them; work-then-record applies them twice.
              </p>
              <Row>
                <Show run="outbox-inbox">Show me: outbox + inbox</Show>
              </Row>
              <p>
                Where the operation is naturally{" "}
                <Link href="/concepts/idempotency/" className={link}>
                  idempotent
                </Link>{" "}
                (setting a status to a fixed value, an upsert by key), you may not need an inbox table at all.
              </p>
              <CodeBlock language="sql" caption="The inbox table" code={INBOX_TABLE} />
              <SubHeading>Where the consumer crashes</SubHeading>
              <p>
                A Kafka consumer runs: receive → <code>BEGIN</code> → inbox insert → business change → <code>COMMIT</code> → commit the
                offset. Crash it anywhere, and see which orderings survive:
              </p>
              <ConsumerCrash />
              <p>
                Turn Kafka auto-commit off for inbox consumers, or make sure the listener container commits offsets only after the
                listener method and its transaction return. A message that fails every time is a <strong>poison message</strong>: after
                N attempts, send it to a dead-letter topic.
              </p>
              <SubHeading>Several consumer instances</SubHeading>
              <p>
                Within a consumer group each partition has one reader, but concurrent duplicates still happen{" "}
                <strong>during a rebalance</strong>, when a partition moves to instance B while A is still mid-transaction. Both insert
                the same inbox id; PostgreSQL makes the second <strong>wait</strong> on the first’s uncommitted row, then it sees a
                conflict (A committed: skip) or succeeds (A rolled back: process). The unique index is the lock. Two{" "}
                <em>different</em> messages about the same entity need a business-level unique constraint instead.
              </p>
              <SubHeading>Insert in the transaction, or claim with statuses?</SubHeading>
              <DataTable columns={["", "Insert within the business transaction", "Store first, then claim and process"]} rows={CLAIM_VARIANTS} />
              <p>
                Use the status-based variant only when you need it (external side effects, long processing, decoupling from Kafka): it
                needs the lease and fencing machinery from{" "}
                <Link href="/concepts/distributed-transactions/" className={link}>
                  distributed transactions
                </Link>
                , and the work it guards will sometimes run twice.
              </p>
            </Section>

            <Section id="together" title="Together: effectively-once">
              <CodeBlock language="text" code={TOGETHER} />
              <p>
                That is <strong>not</strong> exactly-once <em>delivery</em>, which is impossible across a network: the message may
                cross the wire several times. It’s <strong>exactly one effect</strong>, the property anyone actually wanted. Outbox
                without inbox means double charges; inbox without outbox means deduplicating messages that sometimes never arrive.
              </p>
            </Section>
          </div>
        </div>
      </DualWriteProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="implementation" title="Implementation notes">
          <SubHeading>The outbox table</SubHeading>
          <CodeBlock language="sql" code={OUTBOX_TABLE} />
          <p>The partial index covers only the unpublished backlog, so the relay’s query stays fast however big the table gets.</p>

          <SubHeading>The full lifecycle: PENDING → PROCESSING → PUBLISHED / DEAD</SubHeading>
          <p>Once several publishers, retries and poison events are involved, an explicit status makes the lifecycle visible:</p>
          <CodeBlock language="text" code={LIFECYCLE} />
          <p>A <code>PROCESSING</code> row whose lease has expired, because its publisher crashed or stalled, is re-claimed by another publisher.</p>
          <DataTable columns={["Column", "Why"]} rows={METADATA} />
          <BulletList
            spacing="relaxed"
            items={[
              <>
                <strong>Publish outside the DB transaction, and mark PUBLISHED only after the broker ack</strong> (with{" "}
                <code>acks=all</code>). Publishing then marking duplicates on a crash: the acceptable direction.
              </>,
              <>
                <strong>Retry with exponential backoff and jitter,</strong> so a broker outage doesn’t turn every publisher into a tight
                loop.
              </>,
              <>
                <strong>Classify errors:</strong> a broker timeout is retryable; a payload too large or unserialisable will fail forever,
                so send it to <code>DEAD</code> at once.
              </>,
              <>
                <strong>Per-aggregate ordering vs retries:</strong> if event 2 for order 42 is published while event 1 sits in backoff,
                consumers see them out of order. Skip aggregates with an earlier unpublished event, or publish an aggregate’s events
                serially.
              </>,
            ]}
          />
          <p>
            <strong>Where duplicates come from</strong>, so the inbox is never optional: a crash after the ack but before{" "}
            <code>PUBLISHED</code>; an ack lost to a timeout, then a retry; a stale publisher sending after its lease expired; a manual
            re-drive of <code>DEAD</code> rows that had in fact been published. Kafka’s idempotent producer removes the lost-ack kind
            only when the retry is the producer’s own, within one session; the others are separate sends it can’t recognise.
          </p>
          <p>
            <strong>Monitor</strong> the age of the oldest <code>PENDING</code> row (publisher lag, the most useful single metric),{" "}
            <code>PROCESSING</code> rows with expired leases, any <code>DEAD</code> rows, and the publish error rate. <code>DEAD</code>{" "}
            rows are never deleted automatically: investigate, fix, re-drive.
          </p>
          <p>Step through the whole pipeline, claims and leases included:</p>
          <OutboxProvider>
            <OutboxInboxSim />
            <div className="mt-3">
              <ShowMeOutbox action={{ type: "setVariant", variant: "relay-crash", play: true }}>
                Show me: the publisher crashes after the Kafka ack
              </ShowMeOutbox>
            </div>
          </OutboxProvider>

          <SubHeading>Writing and relaying, in Spring</SubHeading>
          <CodeBlock language="kotlin" code={SPRING_CODE} />
          <p>
            <code>SKIP LOCKED</code> makes a multi-instance relay safe. This relay is the simplest correct shape: it holds the
            transaction, and its row locks, open across the broker calls. Under load that ties up connections for the length of network
            I/O; the production shape is a short claim transaction (<code>PROCESSING</code> + lease), publish outside any transaction,
            then a conditional <code>PUBLISHED</code> update.
          </p>
          <SubHeading>Consuming with an inbox</SubHeading>
          <CodeBlock language="kotlin" code={CONSUMER_CODE} />

          <SubHeading>Housekeeping and ordering</SubHeading>
          <BulletList
            spacing="relaxed"
            items={[
              <>
                <strong>Clean up the outbox</strong> on a schedule (say, published rows older than 7 days). An unbounded outbox is the
                most common complaint about this pattern.
              </>,
              <>
                <strong>Prune the inbox</strong> only beyond the broker’s maximum redelivery window, or a late redelivery is reprocessed.
              </>,
              <>
                <strong>Keep payloads small:</strong> for a large event, publish a reference and let consumers fetch.
              </>,
              <>
                <strong>Order per entity:</strong> a parallel relay can emit rows out of order, so use the <code>aggregate_id</code> as
                the partition key. Global ordering is far more expensive and almost never needed.
              </>,
            ]}
          />
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide">
        <SubHeading>Do I need the outbox here?</SubHeading>
        <DecisionTable options={[YES, NO]} rows={NEED_ROWS} />
        <SubHeading>Polling relay or CDC?</SubHeading>
        <DecisionTable options={[POLLING, CDC]} rows={RELAY_ROWS} />
        <SubHeading>Do I need an inbox table?</SubHeading>
        <DecisionTable options={[INBOX_YES, NATURAL]} rows={INBOX_ROWS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes">
          <DataTable columns={["Mistake", "Consequence"]} rows={MISTAKES} />
        </Section>

        <Section id="connections" title="Where this connects">
          <BulletList
            spacing="relaxed"
            items={[
              <>
                <Link href="/concepts/distributed-transactions/" className={link}>
                  Distributed transactions
                </Link>
                : 2PC, and the claiming, leases and fencing a multi-instance relay or inbox worker needs.
              </>,
              <>
                <Link href="/concepts/idempotency/" className={link}>
                  Idempotency
                </Link>
                : the inbox is one way to get it; a naturally idempotent operation may not need the table.
              </>,
              <>
                <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                  Message queue vs pub/sub
                </Link>
                : what the relay publishes into, and why at-least-once is the normal guarantee.
              </>,
              <>
                <Link href="/concepts/saga-pattern/" className={link}>
                  The saga pattern
                </Link>
                : multi-service workflows whose every step publishes its events this way.
              </>,
              <>
                The{" "}
                <Link href="/concepts/write-ahead-log/" className={link}>
                  write-ahead log
                </Link>
                : the log a CDC relay tails.
              </>,
            ]}
          />
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
      </div>
    </ConceptPage>
  );
}
