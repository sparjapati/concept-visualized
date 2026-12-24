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
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { EventSourcingSim } from "@/components/sims/event-sourcing-cqrs/event-sourcing-sim";
import type { Demo } from "@/components/sims/event-sourcing-cqrs/state";
import { EventSourcingProvider, ShowMeEventSourcing } from "@/components/sims/event-sourcing-cqrs/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  APPEND_KOTLIN,
  APPEND_SQL,
  CDC_FLOW,
  CDC_KINDS,
  CDC_SETUP,
  CHANGE_EVENT,
  COMMAND_EVENT_ROWS,
  COMMAND_QUERY_ROWS,
  COSTS,
  CRUD_LOSSES,
  CRUD_SQL,
  DEBEZIUM_CONFIG,
  DECIDE_EVOLVE_KOTLIN,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EVENT_TABLE_SQL,
  INTERVIEW_ROWS,
  LEDGER_ANALOGY,
  PITFALLS,
  PROJECTION_KOTLIN,
  REAL_USES,
  RYW_FIXES,
  SHRED_KOTLIN,
  SNAPSHOT_KOTLIN,
  STREAM_STATES,
  TAKEAWAYS,
  UPCAST_KOTLIN,
  VERSIONING,
} from "./content";

const SLUG = "event-sourcing-cqrs";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const DBZ = "https://debezium.io/documentation/reference/stable";
const PG = "https://www.postgresql.org/docs/current";

function Show({ demo, children }: { demo: Demo; children: React.ReactNode }) {
  return <ShowMeEventSourcing action={{ type: "demo", demo }}>{children}</ShowMeEventSourcing>;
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

const DEPOSIT = { type: "command", command: { type: "deposit", amount: 50 } } as const;
const WITHDRAW = { type: "command", command: { type: "withdraw", amount: 80 } } as const;
const RENAME = { type: "command", command: { type: "rename" } } as const;

const DEMO_STALE: Demo = { lagMs: 5000, steps: [DEPOSIT] };
const DEMO_RYW: Demo = { lagMs: 5000, readYourWrites: true, steps: [DEPOSIT] };
const DEMO_DOUBLE_SPEND: Demo = { lagMs: 2000, steps: [WITHDRAW, { type: "stale" }], settleBeforeLast: true };
const DEMO_RETRY_OK: Demo = { lagMs: 2000, steps: [DEPOSIT, { type: "stale" }], settleBeforeLast: true };
const DEMO_TRAVEL: Demo = { lagMs: 500, steps: [DEPOSIT, WITHDRAW, RENAME, DEPOSIT], settleBeforeLast: true, travel: 3 };
const LONG: Demo["steps"] = [DEPOSIT, DEPOSIT, DEPOSIT, DEPOSIT, DEPOSIT, DEPOSIT];
const DEMO_NO_SNAPSHOT: Demo = { lagMs: 500, steps: [...LONG, WITHDRAW], settleBeforeLast: true };
const DEMO_SNAPSHOT: Demo = { lagMs: 500, steps: [...LONG, { type: "snapshot" }, WITHDRAW], settleBeforeLast: true };
const DEMO_REBUILD: Demo = { lagMs: 500, steps: [...LONG, WITHDRAW, RENAME, { type: "rebuild" }], settleBeforeLast: true };

export default function EventSourcingCqrsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <EventSourcingProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <EventSourcingSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: CRUD remembers only the last answer">
              <p>
                Most systems store the current state: an <code>accounts</code> row with a <code>balance</code> column, updated in place. That
                is simple, fast, and right for most data. But every <code>UPDATE</code> throws something away:
              </p>
              <CodeBlock language="sql" caption="Current state only, history bolted on" code={CRUD_SQL} />
              <TermList items={CRUD_LOSSES} />
              <p>
                This page walks the chain of fixes interviewers expect you to know, each answering what the previous one couldn’t:{" "}
                <strong>CQRS</strong> (separate read models), <strong>event sourcing</strong> (store the events, derive the state),{" "}
                <strong>snapshots</strong> (when replaying gets slow) and <strong>change data capture</strong> (get events out of a CRUD
                database you can’t rewrite). The sim on the right is a bank account stored as events.
              </p>
              <Analogy items={LEDGER_ANALOGY} />
            </Section>

            <Section id="cqrs" title="Step 1: CQRS, a separate model for reads">
              <p>
                <strong>Command Query Responsibility Segregation</strong>: use one model to change data and a different one to read it.
                Martin Fowler, who first heard it described by Greg Young, puts it as “you can use a different model to update information
                than the model you use to read information”. Commands go to a write model that enforces the rules; queries go to{" "}
                <strong>read models</strong> (also called projections or materialized views), each shaped for one screen or query.
              </p>
              <DataTable caption="Commands and queries" columns={["", "Command", "Query"]} rows={COMMAND_QUERY_ROWS} />
              <p>
                CQRS doesn’t require events, a message bus or a second database: two sets of classes over one schema is already CQRS. It
                gets interesting when the read models live in their own stores (a denormalised table, a document store, a{" "}
                <L slug="search-inverted-index">search index</L>), updated from the write side’s changes. Then the read side can scale and
                change shape independently, and it becomes <strong>eventually consistent</strong>: a query right after a command may not
                see it yet.
              </p>
              <Row>
                <Show demo={DEMO_STALE}>Show me: a stale read model</Show>
              </Row>
              <p>
                In the sim, the projector applies each event a set lag after it was written; until then the read model shows the old
                balance in orange. Getting the changes to the read side reliably is its own problem: updating the database and publishing a
                message in two steps is the dual write that the <P slug="outbox-inbox">outbox pattern</P> solves.
              </p>
              <p>
                The limitation: CQRS separates reads from writes, but the write model still stores only current state. History, intent and
                audit are still lost on every update, and a new read model can only be built from today’s data, not from what happened.
              </p>
            </Section>

            <Section id="event-sourcing" title="Step 2: event sourcing, store what happened">
              <p>
                Fowler’s definition: “Capture all changes to an application state as a sequence of events.” The events are the source of
                truth; the current state is derived by replaying them, a left fold. Nothing is updated or deleted: a correction is a new,
                compensating event.
              </p>
              <CodeBlock language="kotlin" caption="decide and evolve: the whole aggregate" code={DECIDE_EVOLVE_KOTLIN} />
              <p>
                An <strong>aggregate</strong> (one account, one order) is the unit of consistency, and its events form one{" "}
                <strong>stream</strong>, here <code>account-42</code>. To handle a command, load the stream, fold it into state, run the
                rules, and append the resulting events. Each event has a <strong>version</strong>, its position in the stream.
              </p>
              <CodeBlock language="sql" caption="An events table" code={EVENT_TABLE_SQL} />
              <p>What you get for free, because nothing is thrown away:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Audit:</strong> the log is the data, so it can’t drift from it.
                  </>,
                  <>
                    <strong>Temporal queries:</strong> the state at any past point is the fold of the events up to it. Drag the sim’s time
                    travel slider.
                  </>,
                  <>
                    <strong>New read models from old data:</strong> a new projection replays the whole history, as if it had always existed.
                  </>,
                  <>
                    <strong>Debugging:</strong> replay the exact events that led to a bug.
                  </>,
                ]}
              />
              <Row>
                <Show demo={DEMO_TRAVEL}>Show me: the state at event 3</Show>
              </Row>
              <p>
                Design events around business intent. Microsoft’s pattern guide: an event saying “two seats were reserved” is worth more
                than one saying “remaining seats changed to 42”; the second turns the store into a change log with no business meaning.
              </p>
            </Section>

            <Section id="commands-events" title="Commands and events are different things">
              <DataTable caption="Commands vs events" columns={["", "Command", "Event"]} rows={COMMAND_EVENT_ROWS} />
              <p>
                In the sim, “Withdraw 80” on a balance of 20 is a rejected command: no event is written. Fowler warns against the opposite
                mistake, an event that is really a request for someone to act (“a passive-aggressive command”): if the sender expects
                something to happen, send a command.
              </p>
            </Section>

            <Section id="concurrency" title="Appending with an expected version">
              <p>
                Two handlers can load the same account at the same time, both see balance 100, and both approve a withdrawal of 80. Event
                stores stop this with <strong>optimistic concurrency</strong>: each append says which version it decided on, and the store
                refuses it if the stream has moved on.
              </p>
              <CodeBlock language="sql" caption="The check is a unique key" code={APPEND_SQL} />
              <CodeBlock language="kotlin" caption="Load, decide, append, retry on conflict" code={APPEND_KOTLIN} />
              <Row>
                <Show demo={DEMO_DOUBLE_SPEND}>Show me: B’s double spend rejected</Show>
                <Show demo={DEMO_RETRY_OK}>B’s retry succeeds</Show>
              </Row>
              <p>
                In the first demo, A withdraws 80 (balance 20, v3). B had loaded v2 and decided on 100; its append expects v2 and is
                rejected. On retry B folds v3, sees 20, and the rule now refuses the withdrawal. In the second, A deposited instead, so B’s
                retry passes. In KurrentDB’s Java client the check is the expected stream state passed to an append:
              </p>
              <TermList items={STREAM_STATES} />
              <p>
                It is the same idea as a version column on a row (see{" "}
                <P slug="contention-and-locking">contention and locking</P>), applied to a stream. It only guards one stream: a rule across
                aggregates (“no two accounts with the same email”) needs a separate mechanism, such as a reservation table or a{" "}
                <P slug="saga-pattern">saga</P>.
              </p>
            </Section>

            <Section id="projections" title="Projections: building and rebuilding read models">
              <p>
                A projection subscribes to the events in order, updates its read table, and records a <strong>checkpoint</strong> (the last
                position applied). Delivery is usually at least once, so the handler must be idempotent: store the checkpoint in the same
                transaction as the update and skip anything at or below it (see <P slug="idempotency">idempotency</P>).
              </p>
              <CodeBlock language="kotlin" caption="An idempotent projection with a checkpoint" code={PROJECTION_KOTLIN} />
              <p>
                Because the events are kept, a read model is disposable. Need a new column, a bug fixed, a whole new view? Empty it and
                replay from event 1. In production you build the new version beside the old one and switch reads over once it has caught
                up, because a half-rebuilt view returns wrong answers.
              </p>
              <Row>
                <Show demo={DEMO_REBUILD}>Show me: rebuild a projection</Show>
              </Row>
            </Section>

            <Section id="read-your-writes" title="The UI problem: reading your own writes">
              <p>
                A user withdraws 80, the page reloads from the read model, and the old balance is still there. They assume it failed and try
                again. This is the most visible cost of CQRS, and an interview favourite. The fixes:
              </p>
              <TermList items={RYW_FIXES} />
              <Row>
                <Show demo={DEMO_RYW}>Show me: wait for my version</Show>
              </Row>
              <p>
                With the switch on, the UI holds its query until the read model reaches the version the command returned, instead of showing
                a stale value. The same consistency models (read-your-writes, monotonic reads) appear across replicas in{" "}
                <P slug="consistency-and-quorums">consistency and quorums</P>.
              </p>
            </Section>

            <Section id="snapshots" title="Step 3: snapshots, when replay gets long">
              <p>
                The limitation of loading by replay: every command folds the whole stream. A long-lived account with years of transactions
                means thousands of events read on every withdrawal. A <strong>snapshot</strong> stores the folded state at a version; loading
                starts there and replays only the newer events.
              </p>
              <Row>
                <Show demo={DEMO_NO_SNAPSHOT}>Show me: a full replay</Show>
                <Show demo={DEMO_SNAPSHOT}>With a snapshot</Show>
              </Row>
              <p>
                Watch the caption: the same withdrawal replays 8 events without a snapshot and 0 with one taken just before. Fowler and
                Microsoft both describe snapshots as an optimization: the stream remains the truth, and any snapshot can be thrown away and
                recomputed. That is also how you handle a change to the snapshot’s shape: version it, and ignore (then regenerate) old
                ones.
              </p>
              <CodeBlock language="kotlin" caption="Load from a snapshot" code={SNAPSHOT_KOTLIN} />
              <p>
                The cost in return: another store to keep and a frequency to tune. Measure first; short streams (an order with ten events)
                never need snapshots. A long stream is often a modelling hint too: an account can be split into periods, each closed with
                a “carried forward” event, as accountants do.
              </p>
            </Section>

            <Section id="versioning" title="Changing events: versioning and upcasting">
              <p>
                Events are stored forever, but the code that reads them changes. You can never edit history in place, so plan how old
                shapes are read:
              </p>
              <TermList items={VERSIONING} />
              <CodeBlock language="kotlin" caption="An upcaster (illustrative interface)" code={UPCAST_KOTLIN} />
              <p>
                Bugs are the same problem: a bug that wrote wrong events leaves them in the store. Fix the code, then append compensating
                events or upcast the bad ones on read.
              </p>
            </Section>

            <Section id="gdpr" title="Deleting personal data from an immutable log">
              <p>
                Regulations such as the GDPR’s right to erasure collide with “never delete”. Two designs, from Microsoft’s pattern guide:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Keep personal data out of the events.</strong> Store it in an ordinary table and put only an id in the events;
                    delete the row when asked.
                  </>,
                  <>
                    <strong>Crypto-shredding</strong> (a pattern). Encrypt personal fields in events with a key per person; deleting the key
                    makes every copy unreadable, backups included, while the events’ structure stays. It costs encryption on every read and
                    write, and key management becomes critical.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="Crypto-shredding" code={SHRED_KOTLIN} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="cdc" title="Step 4: CDC, events from a database you already have">
            <p>
              The limitation of everything so far: it assumes you can design the write side. Most companies have a CRUD database that a
              dozen services depend on, and rewriting it to event sourcing is out of the question. Yet search, caches, the warehouse and new
              services all want to know what changed. <strong>Change data capture</strong> turns the database’s committed changes into a
              stream, without touching the application.
            </p>
            <DataTable caption="Ways to capture changes" columns={["Approach", "How", "Trade-off"]} rows={CDC_KINDS} />
            <FlowChain steps={CDC_FLOW} label="Log-based CDC with Debezium" />
            <p>
              Log-based CDC reads the log the database already writes for crash recovery and replication (see{" "}
              <P slug="write-ahead-log">write-ahead log</P>). <strong>Debezium</strong> (3.8 is the current stable series, December 2026) is
              the common open-source choice. A connector first takes a <strong>consistent snapshot</strong> of the tables (emitted as{" "}
              <code>op: &quot;r&quot;</code> read events) and then <strong>streams</strong> from the log position it recorded before the
              snapshot, so nothing falls in the gap; with the default <code>snapshot.mode=initial</code> it snapshots only when it has no
              stored offsets. Each change event carries <code>before</code> and <code>after</code> row images and an <code>op</code> of{" "}
              <code>c</code>, <code>u</code> or <code>d</code>; a delete is followed by a tombstone so Kafka log compaction can drop the key.
            </p>
            <DataTable caption="Debezium on PostgreSQL and MySQL" columns={["", "PostgreSQL", "MySQL"]} rows={CDC_SETUP} />
            <CodeBlock language="json" caption="A Debezium PostgreSQL connector, as registered with Kafka Connect" code={DEBEZIUM_CONFIG} />
            <CodeBlock language="json" caption="What consumers receive" code={CHANGE_EVENT} />
            <p>
              Debezium runs two ways: as source connectors inside <strong>Kafka Connect</strong>, writing one topic per table, or as{" "}
              <strong>Debezium Server</strong>, a standalone app that runs one connector and sends events to a sink such as Amazon Kinesis,
              Google Cloud Pub/Sub, Apache Pulsar, Redis Streams, NATS JetStream or Kafka, with no Kafka Connect cluster.
            </p>
            <Callout tone="side">
              CDC events are <strong>row changes</strong> (“accounts row 42: balance 100 → 20”), not domain events (“MoneyWithdrawn”). That
              is perfect for replication, search indexes and analytics, but it couples consumers to your table schema. To publish real
              events, write them to an outbox table in the same transaction and let Debezium’s <strong>outbox event router</strong> route
              them: <code>aggregatetype</code> picks the topic (<code>outbox.event.&lt;type&gt;</code>), <code>aggregateid</code> becomes the
              message key so one aggregate’s events stay in order. The pattern itself is on <P slug="outbox-inbox">outbox and inbox</P>.
            </Callout>
            <p>
              CDC doesn’t make the source event-sourced: the database still keeps only current state, and the log is retained for days, not
              forever. What it gives you is the CQRS half (read models in other systems, fed reliably) without a rewrite. Downstream delivery
              guarantees are covered in <L slug="kafka-delivery-guarantees">Kafka delivery guarantees</L>.
            </p>
          </Section>

          <Section id="when-not" title="When not to use event sourcing">
            <p>
              Fowler on CQRS: “for most systems CQRS adds risky complexity”. Microsoft’s guide is as blunt about event sourcing: “For most
              systems and most parts of a system, traditional data management is sufficient.” It is costly to migrate to or away from, and
              it constrains later design. Skip it for plain CRUD with no history requirement, prototypes and MVPs, mostly static reference
              data, views that must be consistent in real time, and teams new to event-driven systems.
            </p>
            <ProsCons
              prosLabel="What you gain"
              consLabel="What it costs"
              pros={<BulletList spacing="tight" items={COSTS.pros} />}
              cons={<BulletList spacing="tight" items={COSTS.cons} />}
            />
            <p>
              It doesn’t have to be all or nothing: event-source the ledger or the order pipeline, and keep user profiles and configuration
              as CRUD.
            </p>
          </Section>

          <Section id="real-world" title="Where it’s used">
            <TermList items={REAL_USES} />
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Plain CRUD by default; add CQRS read models when reads need another shape; event-source only where history is the business;
              and use CDC to get changes out of a database you can’t rewrite.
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
                  <P slug="outbox-inbox">Outbox and inbox</P>: publishing events atomically with a write, and consuming them once.
                </>,
                <>
                  <P slug="saga-pattern">Saga pattern</P>: workflows across aggregates and services, driven by events and compensations.
                </>,
                <>
                  <P slug="write-ahead-log">Write-ahead log</P>: the database’s own event log, and what CDC reads.
                </>,
                <>
                  <P slug="message-queue-vs-pubsub">Message queues vs pub/sub</P>: how events reach projections and other services.
                </>,
                <>
                  <P slug="idempotency">Idempotency</P>: projections and consumers that survive redelivery.
                </>,
                <>
                  <P slug="distributed-transactions">Distributed transactions</P>: why “save and publish” can’t be one transaction.
                </>,
                <>
                  <P slug="contention-and-locking">Contention and locking</P>: the version-column check that expected versions mirror.
                </>,
                <>
                  <P slug="consistency-and-quorums">Consistency and quorums</P>: read-your-writes and eventual consistency in general.
                </>,
                <>
                  <P slug="database-indexing">Database indexing</P>: read models are often just tables indexed for one query.
                </>,
                <>
                  <L slug="kafka-delivery-guarantees">Kafka delivery guarantees</L> and{" "}
                  <L slug="search-inverted-index">search and inverted indexes</L>: where CDC streams and read models often end up.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="f-es" href="https://martinfowler.com/eaaDev/EventSourcing.html" {...ext}>
                  Martin Fowler: Event Sourcing (2005)
                </a>,
                <a key="f-cqrs" href="https://martinfowler.com/bliki/CQRS.html" {...ext}>
                  Martin Fowler: CQRS (2011)
                </a>,
                <a key="f-ed" href="https://martinfowler.com/articles/201701-event-driven.html" {...ext}>
                  Martin Fowler: What do you mean by “Event-Driven”? (2017)
                </a>,
                <a key="az-es" href="https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing" {...ext}>
                  Azure Architecture Center: Event Sourcing pattern
                </a>,
                <a key="az-cqrs" href="https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs" {...ext}>
                  Azure Architecture Center: CQRS pattern
                </a>,
                <a key="kurrent" href="https://docs.kurrent.io/clients/java/v1.2/appending-events.html" {...ext}>
                  KurrentDB Java client: appending events
                </a>,
                <a key="kurrent-rename" href="https://www.kurrent.io/blog/kurrent-re-brand-faq" {...ext}>
                  Kurrent: rebrand FAQ
                </a>,
                <a key="axon" href="https://docs.axoniq.io/axon-framework-reference/5.3/release-notes/major-releases/" {...ext}>
                  Axon Framework reference: major releases
                </a>,
                <a key="solaris" href="https://www.solarisgroup.com/blog/solarisbank-core-banking-beginning-of-a-journey" {...ext}>
                  solarisBank: Core banking, beginning of a journey (2018)
                </a>,
                <a key="dbz-rel" href="https://debezium.io/releases/" {...ext}>
                  Debezium releases
                </a>,
                <a key="dbz-pg" href={`${DBZ}/connectors/postgresql.html`} {...ext}>
                  Debezium: PostgreSQL connector
                </a>,
                <a key="dbz-my" href={`${DBZ}/connectors/mysql.html`} {...ext}>
                  Debezium: MySQL connector
                </a>,
                <a key="dbz-outbox" href={`${DBZ}/transformations/outbox-event-router.html`} {...ext}>
                  Debezium: Outbox event router
                </a>,
                <a key="dbz-server" href={`${DBZ}/operations/debezium-server.html`} {...ext}>
                  Debezium Server
                </a>,
                <a key="pg-ld" href={`${PG}/logicaldecoding-explanation.html`} {...ext}>
                  PostgreSQL: Logical decoding concepts
                </a>,
                <a key="pg-wal" href={`${PG}/runtime-config-wal.html`} {...ext}>
                  PostgreSQL: WAL settings (wal_level)
                </a>,
                <a key="pg-repl" href={`${PG}/runtime-config-replication.html`} {...ext}>
                  PostgreSQL: Replication settings (max_slot_wal_keep_size)
                </a>,
              ]}
            />
          </Section>
        </div>
      </EventSourcingProvider>
    </ConceptPage>
  );
}
