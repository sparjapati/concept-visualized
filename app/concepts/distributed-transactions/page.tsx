import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Database } from "lucide-react";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { ProsCons } from "@/components/concept/pros-cons";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { AmbiguousTimeout } from "@/components/sims/distributed-transactions/ambiguous-timeout";
import { FailureKinds } from "@/components/sims/distributed-transactions/failure-kinds";
import { LocalVsDistributed } from "@/components/sims/distributed-transactions/local-vs-distributed";
import { LeaseFencingSim } from "@/components/sims/lease-fencing/lease-fencing-sim";
import { LEASE_PRESETS } from "@/components/sims/lease-fencing/state";
import { LeaseProvider, ShowMeLease } from "@/components/sims/lease-fencing/store";
import { OutboxInboxSim } from "@/components/sims/outbox-inbox/outbox-inbox-sim";
import { OutboxProvider, ShowMeOutbox } from "@/components/sims/outbox-inbox/store";
import { AvailabilityCalculator } from "@/components/sims/two-phase-commit/availability-calculator";
import { ShowMeButton, TwoPhaseCommitProvider } from "@/components/sims/two-phase-commit/store";
import { TwoPhaseCommitSim } from "@/components/sims/two-phase-commit/two-phase-commit-sim";
import { ClaimingProvider, ShowMeClaiming } from "@/components/sims/work-claiming/store";
import { WorkClaimingSim } from "@/components/sims/work-claiming/work-claiming-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { entityColour } from "@/components/viz/palette";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ACID_ROWS,
  ACROSS_SERVICES_ROWS,
  AFTER_CLAIM_CODE,
  ATOMIC_CLAIM_SQL,
  ATOMIC_INSERT_ROWS,
  BOUNDARY,
  CHAPTERS,
  CHECK_THEN_INSERT_ROWS,
  CHEQUE,
  CLAIM_DECISION_ROWS,
  CLAIM_STEPS,
  CLERKS,
  COMMIT_THEN_PUBLISH,
  COMPARISON_ROWS,
  CONNECTIONS,
  CONSISTENCY_REFINEMENTS,
  CONSISTENCY_ROWS,
  CONVERGENCE_MACHINERY,
  CONVERGE_CANCELLED,
  CONVERGE_COMPLETED,
  DB_NATIVE_LOCKS,
  DEDUP_LEVELS,
  EFFECTIVELY_ONCE,
  EXTERNAL_LOCK,
  FAILURE_KINDS,
  FOR_UPDATE_SQL,
  HOTEL,
  INBOX_PAIRING_ROWS,
  INBOX_SQL,
  LEASE_COLUMN_ROWS,
  LEASE_RULES,
  LOCAL,
  OUTBOX_RULES,
  PARTICIPANT_FAILURE_ROWS,
  PG_RECOVERY_SQL,
  PITFALLS,
  PLAIN_FOR_UPDATE,
  POLLING_VS_CDC_ROWS,
  PREPARED_HOLDS,
  PUBLISH_THEN_COMMIT,
  RECOVERY_RULES,
  REDIS_LOCK_CODE,
  SAGA,
  SAGA_COMPENSATE,
  SAGA_ESSENTIALS,
  SAGA_FAILURE_ROWS,
  SAGA_FORWARD,
  SAGA_OPTION,
  SERVICES,
  SKIP_LOCKED_LEASE,
  SKIP_LOCKED_SQL,
  SKIP_LOCKED_SUPPORT_ROWS,
  STILL_APPROPRIATE,
  TAKEAWAYS,
  TRANSACTIONAL_CODE,
  TRANSFER_SQL,
  TRAVEL_AGENT,
  TWO_PC,
  TWO_PC_OR_SAGA_ROWS,
  VAULT_RELAY,
  WEDDING,
  WHEN_IT_THROWS,
  WHY_NOT,
  XA,
  type IconCard,
} from "./content";

const SLUG = "distributed-transactions";
const LINK = "underline underline-offset-4 hover:text-flow-primary";

export const metadata: Metadata = conceptMetadata(SLUG);

/**
 * Opens a chapter: a numbered h2 the chapter map links to. Its topics follow as `<Section level={3}>`
 * (and `<SubHeading level={4}>`), so the heading outline nests chapter → topic.
 */
function ChapterHeading({ number, title }: { number: number; title: string }) {
  return (
    <div id={`chapter-${number}`} data-toc className="scroll-mt-20 border-t pt-8">
      <h2 className="text-3xl font-semibold tracking-tight text-balance">
        <span className="mb-1 block font-mono text-xs font-medium tracking-widest text-flow-primary uppercase">
          Chapter {number}
        </span>
        <span className="sr-only">: </span>
        {title}
      </h2>
    </div>
  );
}

function IconCards({ cards }: { cards: IconCard[] }) {
  return (
    <InfoCardGrid>
      {cards.map(({ icon, title, body }) => (
        <InfoCard key={title} title={title} icon={icon}>
          <p>{body}</p>
        </InfoCard>
      ))}
    </InfoCardGrid>
  );
}

/** The chapters of this page, how much of each it covers, and where the full treatment lives. */
function ChapterMap() {
  return (
    <ol className="divide-y rounded-xl border text-sm">
      {CHAPTERS.map((c) => (
        <li key={c.number} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5">
          <span>
            <span className="mr-2 font-mono text-xs text-muted-foreground">{c.number}.</span>
            {c.href ? (
              <a href={c.href} className={LINK}>
                {c.title}
              </a>
            ) : (
              c.title
            )}
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            {c.coverage}
            {c.deepDive && (
              <>
                {" · full: "}
                <Link href={c.deepDive.href} className={LINK}>
                  {c.deepDive.title}
                </Link>
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The running example: four services, each owning its own PostgreSQL, talking through Kafka. */
function RunningExample() {
  return (
    <div className="rounded-xl border p-4">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SERVICES.map((s, i) => (
          <li key={s} className="rounded-lg border p-2.5 text-sm" style={{ borderColor: entityColour(i) }}>
            <p className="font-medium">{s}</p>
            <p className="mt-1 flex items-center gap-1 font-mono text-xs text-muted-foreground">
              <Database aria-hidden className="size-3.5" style={{ color: entityColour(i) }} />
              own PostgreSQL
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-2 rounded-lg border border-dashed px-3 py-1.5 text-center font-mono text-xs text-muted-foreground">
        Kafka: every message between them
      </p>
    </div>
  );
}

export default function DistributedTransactionsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TwoPhaseCommitProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “A distributed system is one in which the failure of a computer you didn’t even know existed can render
            your own computer unusable.” <span className="text-sm">(Leslie Lamport, 1987)</span>
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            A distributed transaction is the attempt to make several such computers agree on one outcome, and most of
            this page is about what to do when they can’t.
          </p>
        </blockquote>

        <div className="max-w-3xl space-y-14">
          <Section id="overview" title="What this page covers">
            <p>
              The fundamentals, Two-Phase Commit and database-backed concurrency control in full, plus the essentials
              of the patterns that build on them:
            </p>
            <ChapterMap />
            <p>
              The running example throughout: an e-commerce checkout with <strong>Order Service</strong>,{" "}
              <strong>Payment Service</strong>, <strong>Inventory Service</strong> and{" "}
              <strong>Shipping Service</strong>, each owning its own <strong>PostgreSQL</strong> database and talking
              through <strong>Kafka</strong>.
            </p>
            <RunningExample />
          </Section>

          <ChapterHeading number={1} title="Understanding distributed transactions" />

          <Section level={3} id="what-is-a-transaction" title="What a transaction is">
            <p>
              A <strong>transaction</strong> is a group of operations that the database treats as one indivisible
              unit: either all of them take effect, or none of them do. “Transfer ₹500 from A to B” is two writes
              (debit A, credit B), but it must never be observed half-done.
            </p>
            <CodeBlock language="sql" caption="Two writes, one unit" code={TRANSFER_SQL} />
            <p>
              The <strong>transaction boundary</strong> is the span between <code>BEGIN</code> and{" "}
              <code>COMMIT</code>/<code>ROLLBACK</code>. Everything inside it is protected by ACID; everything outside
              it, like an HTTP call made before <code>BEGIN</code> or a Kafka message sent after <code>COMMIT</code>,
              is not.
            </p>
            <FlowChain label="The transaction boundary" steps={BOUNDARY} />
          </Section>

          <Section level={3} id="acid" title="ACID, briefly">
            <DataTable
              caption="ACID inside one database"
              columns={["Property", "Meaning inside one database", "How the database delivers it"]}
              rows={ACID_ROWS}
            />
            <Callout>
              “C” is partly the application’s job: the database can enforce <code>stock &gt;= 0</code>, but “an order
              must have a payment” is a rule only your code knows.
            </Callout>
          </Section>

          <Section level={3} id="local-vs-distributed" title="Local vs distributed transactions">
            <p>
              A <strong>local transaction</strong> touches exactly one resource manager: one database. One process,
              one connection, one commit record. Atomicity is easy because there is a single place where “it
              happened” gets written.
            </p>
            <p>
              A <strong>distributed transaction</strong> spans two or more independent resource managers: two
              databases, a database and a message broker, or several services each owning its own database. There is
              no single commit record any more; each participant has its own, and they must somehow agree.
            </p>
            <LocalVsDistributed />
            <p>
              In the monolith, “create order + reserve stock + charge payment” is one <code>BEGIN … COMMIT</code>. If
              the payment step throws, the whole thing rolls back and the order never existed. In the microservice
              version, Order Service commits <em>its</em> row, then Inventory commits <em>its</em> reservation, then
              Payment fails. There is nothing to roll back: the order and the reservation are already durable,
              committed facts in two other databases.
            </p>
            <Analogy items={TRAVEL_AGENT} />
          </Section>

          <Section level={3} id="transactional-annotation" title="Why @Transactional can’t coordinate microservice databases">
            <p>
              <code>@Transactional</code> is not magic glue for “everything this method does”. It asks a{" "}
              <code>PlatformTransactionManager</code> to open a transaction on <strong>one</strong> resource,
              typically one JDBC <code>DataSource</code>, and binds that connection to the current thread. Only work
              done <em>through that connection</em> is inside the transaction.
            </p>
            <CodeBlock language="pseudocode" caption="Only the first line is inside the transaction" code={TRANSACTIONAL_CODE} />
            <p>
              The HTTP call to Payment Service runs a <em>separate</em> transaction in a <em>separate</em> process.
              Payment Service committed its row and returned a 200 before your method even finished. If your method
              then throws, Spring rolls back your connection, and has no way of telling Payment Service to undo
              anything; it doesn’t even know Payment Service exists.
            </p>
            <FlowChain label="When placeOrder throws after the remote calls" steps={WHEN_IT_THROWS} />
            <Callout tone="side">
              JTA/XA transaction managers <em>can</em> span multiple XA-capable resources (two databases, a database
              plus a JMS broker) using 2PC, but only resources that speak the XA protocol and are directly reachable by
              the coordinator. A REST API owned by another team is not an XA resource, and Kafka does not participate
              in XA. That’s the boundary <a href="#chapter-2" className={LINK}>two-phase commit</a> runs into.
            </Callout>
          </Section>

          <Section level={3} id="acid-across-services" title="ACID across services: what survives">
            <DataTable
              caption="What survives of ACID across services"
              columns={["Property", "In a single database", "Across services"]}
              rows={ACROSS_SERVICES_ROWS}
            />
          </Section>

          <Section level={3} id="eventual-consistency" title="Distributed transactions and eventual consistency">
            <p>
              Once you give up a single global commit, the system is necessarily <strong>inconsistent for a
              while</strong>: the order exists but payment hasn’t run; payment succeeded but stock isn’t confirmed.{" "}
              <strong>Eventual consistency</strong> is the promise that, if no new requests arrive and all messages
              are eventually delivered and processed, all services converge on a consistent outcome:
            </p>
            <FlowChain label="Converging on completed" steps={CONVERGE_COMPLETED} />
            <FlowChain label="Converging on cancelled" steps={CONVERGE_CANCELLED} />
            <p>The patterns that build on these fundamentals exist to make “eventually” actually happen:</p>
            <TermList items={CONVERGENCE_MACHINERY} columns={2} />
            <p className="text-sm text-muted-foreground">
              The{" "}
              <Link href="/concepts/cap-theorem/" className={LINK}>
                CAP Theorem
              </Link>{" "}
              page covers the formal consistency models, and why “eventual” promises so little on its own.
            </p>
          </Section>

          <Section level={3} id="four-failures" title="Four kinds of failure, and why the fourth is the hard one">
            <p>
              When a call to another service doesn’t come back with success, it can be one of four things, and they
              differ in how much the caller actually knows:
            </p>
            <FailureKinds kinds={FAILURE_KINDS} />
            <AmbiguousTimeout />
            <Callout emphasis>A timeout is not a failure; it is the absence of an answer.</Callout>
            <p>
              The ambiguous outcome is the single most important idea here. Treating it as a failure (cancel the
              order) when the payment actually succeeded produces a customer who was charged for an order that no
              longer exists. Most of the machinery that follows (idempotency keys, status queries, reconciliation)
              exists because of this one case.
            </p>
            <Analogy items={CHEQUE} />
          </Section>

          <ChapterHeading number={2} title="Two-Phase Commit (2PC)" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TwoPhaseCommitSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section level={3} id="what-2pc-solves" title="What it solves">
              <p>
                2PC is a protocol that makes several independent resource managers (<strong>participants</strong>)
                all commit or all abort a single distributed transaction, coordinated by one{" "}
                <strong>transaction coordinator</strong>. It restores real atomicity across databases, at a price.
              </p>
              <p>
                The sim runs transaction T across three participants: the orders, inventory and payments databases.
                Step through it, or make Payment or the coordinator misbehave.
              </p>
              <ShowMeButton action={{ type: "preset", preset: "happy" }}>Show me: everyone votes YES</ShowMeButton>
            </Section>

            <Section level={3} id="two-phases" title="The two phases">
              <p>
                <strong>Phase 1: Prepare (voting).</strong> The coordinator asks every participant: <em>“Can you
                commit transaction T?”</em> Each participant:
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Executes its part of the work and acquires all the locks it needs.</li>
                <li>
                  Writes everything needed to commit <strong>durably</strong> to its own log (a{" "}
                  <em>prepare record</em>), so it could still commit after a crash.
                </li>
                <li>
                  Votes <strong>YES</strong> (“prepared: I promise I can commit if told to”) or <strong>NO</strong> (“I
                  can’t: abort”).
                </li>
              </ol>
              <Callout emphasis>
                After voting YES, a participant gives up the right to decide on its own. It may not commit (others may
                have voted NO) and may not abort (others may already be committing). It holds its locks and waits.
              </Callout>
              <p>
                <strong>Phase 2: Commit / Abort (decision).</strong> The coordinator collects all votes:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>All YES</strong> → it writes a durable <code>COMMIT T</code> decision to its own log (
                    <em>this write is the actual moment the distributed transaction commits</em>), then tells every
                    participant to commit.
                  </>,
                  <>
                    <strong>Any NO, or a timeout during voting</strong> → it decides <code>ABORT</code> and tells
                    everyone to roll back.
                  </>,
                ]}
              />
              <p>
                Participants apply the decision, release their locks, and acknowledge. Once all acknowledgements are
                in, the coordinator can forget T.
              </p>
              <ShowMeButton action={{ type: "preset", preset: "vote-no" }}>Show me: Payment votes NO</ShowMeButton>
            </Section>

            <Section level={3} id="locks-while-prepared" title="Locks and resources held while prepared">
              <p>
                Between voting YES and hearing the decision, a participant is <strong>in doubt</strong>. During that
                window it holds:
              </p>
              <IconCards cards={PREPARED_HOLDS} />
              <p>
                In the happy path this window lasts a few milliseconds. The danger is when it doesn’t. In the sim, the
                lock badges stay lit from each participant’s YES until the decision reaches it.
              </p>
            </Section>

            <Section level={3} id="blocking-problem" title="Coordinator failure: the blocking problem">
              <p>
                Every participant has voted YES, and the coordinator crashes before sending (or even logging) the
                decision. Each participant is in doubt, holding row locks. It can’t commit (did the coordinator hear
                everyone’s vote?) and can’t abort (maybe the coordinator logged COMMIT). Other transactions touching
                those rows block too, until the coordinator comes back and replays its log.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", preset: "coordinator-before-log" }}>
                  Show me: the coordinator crashes before logging
                </ShowMeButton>
                <ShowMeButton action={{ type: "preset", preset: "coordinator-after-log" }}>
                  Show me: it crashes after logging COMMIT
                </ShowMeButton>
              </div>
              <p>
                Press <strong>Restart coordinator</strong> in the sim: it reads its log and sends{" "}
                <code>COMMIT T</code> if it finds one, or <code>ABORT T</code> if nothing was logged.
              </p>
              <p>
                This is why 2PC is called a <strong>blocking protocol</strong>: a prepared participant cannot make
                progress without the coordinator. If the coordinator’s disk is gone, a human has to inspect the
                participants and decide manually. In PostgreSQL:
              </p>
              <CodeBlock language="sql" caption="Settling orphaned prepared transactions in PostgreSQL" code={PG_RECOVERY_SQL} />
              <SubHeading level={4}>Recovery requirements that fall out of this</SubHeading>
              <BulletList spacing="relaxed" items={RECOVERY_RULES} />
            </Section>

            <Section level={3} id="participant-failure" title="Participant failure">
              <p>Less dramatic, because the coordinator is still alive to decide:</p>
              <DataTable caption="Participant failure in 2PC" columns={["When the participant fails", "What happens"]} rows={PARTICIPANT_FAILURE_ROWS} />
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", preset: "crash-before-vote" }}>
                  Show me: Payment crashes before voting
                </ShowMeButton>
                <ShowMeButton action={{ type: "preset", preset: "crash-after-vote" }}>
                  Show me: Payment crashes after voting YES
                </ShowMeButton>
                <ShowMeButton action={{ type: "preset", preset: "crash-after-commit" }}>
                  Show me: Payment crashes after COMMIT
                </ShowMeButton>
              </div>
              <Analogy intro="A wedding ceremony:" items={WEDDING} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section level={3} id="why-not-between-microservices" title="Why 2PC is usually wrong between microservices">
            <p>
              <strong>Availability multiplies down.</strong> The transaction commits only if <em>every</em>{" "}
              participant and the coordinator are up. Five services each at 99.9% give roughly 99.5% for the whole,
              and a slow participant slows everyone.
            </p>
            <AvailabilityCalculator />
            <IconCards cards={WHY_NOT} />
          </Section>

          <Section level={3} id="when-2pc-fits" title="When 2PC is still appropriate">
            <IconCards cards={STILL_APPROPRIATE} />
            <Callout tone="side">
              Three-Phase Commit adds a pre-commit round to avoid blocking, but only under timing assumptions real
              networks violate, so it is rarely used. Consensus-replicated coordinators are the practical answer.
            </Callout>
          </Section>
        </div>

        <Section level={3} id="2pc-vs-alternatives" title="2PC vs local transactions vs application-level orchestration">
          <p className="max-w-3xl">
            Ask these questions about the work in front of you. Where the answers land tells you whether it fits in
            one local transaction, needs 2PC, or needs a saga (see the{" "}
            <Link href="/concepts/saga-pattern/" className={LINK}>
              Saga Pattern
            </Link>{" "}
            page).
          </p>
          <DecisionTable options={[LOCAL, XA, SAGA]} rows={COMPARISON_ROWS} />
        </Section>

        <ClaimingProvider>
          <LeaseProvider>
            <OutboxProvider>
              <div className="max-w-3xl space-y-14">
                <ChapterHeading number={3} title="Saga pattern (essentials)" />

                <Section level={3} id="saga-essentials" title="Local steps, compensated in reverse">
                  <p>
                    A <strong>saga</strong> replaces one distributed transaction with a <strong>sequence of local
                    transactions</strong>, one per service, each committing on its own. Every step that can succeed and
                    later need undoing has a paired <strong>compensating transaction</strong>. If step <em>n</em> fails,
                    compensations for steps <em>n−1 … 1</em> run in reverse.
                  </p>
                  <FlowChain label="Forward steps, until step 3 fails" steps={SAGA_FORWARD} />
                  <FlowChain label="Compensations, in reverse" steps={SAGA_COMPENSATE} />
                  <p className="text-sm text-muted-foreground">
                    The full treatment (the complete order, payment and inventory example with success and failure
                    paths, timeouts, failing compensations, saga state persistence and recovery) is on the{" "}
                    <Link href="/concepts/saga-pattern/" className={LINK}>
                      Saga Pattern
                    </Link>{" "}
                    page. The ideas that matter most:
                  </p>
                  <IconCards cards={SAGA_ESSENTIALS} />
                  <SubHeading level={4}>Transient vs permanent failure</SubHeading>
                  <DataTable
                    caption="Which failure means retry, compensate or find out"
                    columns={["Failure", "Looks like", "Means"]}
                    rows={SAGA_FAILURE_ROWS}
                  />
                </Section>

                <ChapterHeading number={4} title="Idempotency (essentials)" />

                <Section level={3} id="idempotency-essentials" title="At-least-once delivery needs idempotent effects">
                  <p>
                    Brokers like Kafka and retrying clients give you <strong>at-least-once</strong> delivery: losing a
                    message is unacceptable, so any uncertainty is resolved by sending again. Every consumer and every API
                    that matters must therefore be <strong>idempotent</strong>: applying the same logical operation twice
                    must leave the same end state as applying it once. The{" "}
                    <Link href="/concepts/idempotency/" className={LINK}>
                      idempotency
                    </Link>{" "}
                    page covers it in full: keys, their three outcomes, and the bugs around them.
                  </p>
                  <SubHeading level={4}>Two levels of dedup</SubHeading>
                  <IconCards cards={DEDUP_LEVELS} />
                  <p>
                    You usually need both. The event ID alone can’t stop <em>two different events</em> (a producer bug, a
                    user’s double-click, a republished event with a fresh ID) from causing the same business effect.
                  </p>
                  <SubHeading level={4}>Check-then-insert is a race</SubHeading>
                  <p>
                    “<code>SELECT</code> → not found → <code>INSERT</code>” lets two concurrent requests both see “not
                    found”. The database’s <strong>unique constraint</strong>, used with an atomic{" "}
                    <code>INSERT … ON CONFLICT DO NOTHING</code>, is the only reliable arbiter.
                  </p>
                  <div className="grid gap-3 md:grid-cols-2">
                    <DataTable caption="Check, then insert: both requests charge" columns={["t", "Request 1", "Request 2"]} rows={CHECK_THEN_INSERT_ROWS} />
                    <DataTable caption="Atomic insert: the constraint decides" columns={["t", "Request 1", "Request 2"]} rows={ATOMIC_INSERT_ROWS} />
                  </div>
                  <SubHeading level={4}>Lost responses after a successful commit</SubHeading>
                  <p>
                    These are the normal case idempotency exists for (the{" "}
                    <a href="#four-failures" className={LINK}>
                      ambiguous outcome
                    </a>{" "}
                    in Chapter 1). A retry with the same key must return the <em>original</em> result, not run again and
                    not be rejected.
                  </p>
                  <SubHeading level={4}>Exactly-once across independent systems isn’t available</SubHeading>
                  <p>
                    No message can be both acknowledged and acted on atomically across two systems without a shared
                    transaction. What you can build is at-least-once delivery plus idempotent effects:
                  </p>
                  <FlowChain label="Effectively-once" steps={EFFECTIVELY_ONCE} />
                </Section>

                <ChapterHeading number={5} title="Transactional inbox (essentials)" />

                <Section level={3} id="inbox" title="Record the event ID with the work it causes">
                  <p>
                    The consumer records each processed event ID in an <code>inbox</code> table{" "}
                    <strong>in the same local transaction</strong> as the business change it causes:
                  </p>
                  <CodeBlock language="sql" caption="Inventory Service consuming OrderPlaced e-77" code={INBOX_SQL} />
                  <BulletList
                    spacing="relaxed"
                    items={[
                      <>
                        Crash <strong>before</strong> <code>COMMIT</code> → nothing persisted, offset not committed →
                        Kafka redelivers → processed for real.
                      </>,
                      <>
                        <code>COMMIT</code> succeeds but the <strong>Kafka offset commit fails</strong> → Kafka redelivers
                        → the inbox insert conflicts → skipped, offset committed.
                      </>,
                    ]}
                  />
                  <div className="flex flex-wrap gap-2">
                    <ShowMeOutbox action={{ type: "setVariant", variant: "consumer-crash", play: true }}>
                      Show me: the consumer crashes before COMMIT
                    </ShowMeOutbox>
                    <ShowMeOutbox action={{ type: "setVariant", variant: "offset-fail", play: true }}>
                      Show me: the offset commit fails
                    </ShowMeOutbox>
                  </div>
                  <p>The pairing is the whole point:</p>
                  <DataTable caption="Why the inbox record and the work share one transaction" columns={["Order", "Outcome on a crash"]} rows={INBOX_PAIRING_ROWS} />
                  <Callout tone="side">
                    A separate <code>RECEIVED → PROCESSING → PROCESSED</code> status lifecycle is only worth it when
                    processing can’t fit in one DB transaction, for example when it calls an external API. It then needs{" "}
                    <a href="#leases" className={LINK}>
                      leases
                    </a>{" "}
                    (Chapter 7) for crash recovery, and it gives up the atomic pairing.
                  </Callout>
                </Section>

                <ChapterHeading number={6} title="Transactional outbox (essentials)" />

                <Section level={3} id="dual-write" title="The dual write">
                  <p>
                    Saving the order and publishing <code>OrderPlaced</code> are writes to two systems with no
                    transaction between them. Publish-then-commit produces <em>phantom events</em>; commit-then-publish{" "}
                    <em>loses</em> events on a crash in the gap.
                  </p>
                  <FlowChain label="Publish, then commit" steps={PUBLISH_THEN_COMMIT} />
                  <FlowChain label="Commit, then publish" steps={COMMIT_THEN_PUBLISH} />
                  <p>
                    Calling <code>kafkaTemplate.send()</code> inside <code>@Transactional</code> doesn’t help: Kafka
                    isn’t enrolled in the DB transaction, so the message can go out and the DB can still roll back.
                    Kafka’s own transactions make writes <em>within Kafka</em> atomic (multiple partitions + consumer
                    offsets), not Kafka and PostgreSQL together.
                  </p>
                </Section>

                <Section level={3} id="outbox-lifecycle" title="The fix, and its full lifecycle">
                  <p>
                    Write the event into an <code>outbox</code> table in the <strong>same local transaction</strong> as
                    the business change, and let a separate publisher deliver it afterwards. The publisher claims rows
                    with the short claim transaction from{" "}
                    <a href="#atomic-claiming" className={LINK}>
                      Chapter 7
                    </a>
                    , produces to Kafka outside any DB transaction, and on an error or timeout puts the row back to{" "}
                    <code>PENDING</code> with <code>attempts + 1</code> and <code>next_attempt_at = now() + backoff</code>{" "}
                    (or <code>DEAD</code> after N attempts). Step through one order, end to end:
                  </p>
                  <OutboxInboxSim />
                  <ShowMeOutbox action={{ type: "setVariant", variant: "relay-crash", play: true }}>
                    Show me: the publisher crashes after the Kafka ack
                  </ShowMeOutbox>
                  <p>
                    A crash between the Kafka ack and the <code>PUBLISHED</code> update means the lease expires, the row
                    is re-claimed and published again: <strong>at-least-once, never lost</strong>. The{" "}
                    <Link href="/concepts/outbox-inbox/" className={LINK}>
                      outbox and inbox
                    </Link>{" "}
                    page covers both patterns in full.
                  </p>
                  <IconCards cards={OUTBOX_RULES} />
                  <SubHeading level={4}>Polling vs CDC</SubHeading>
                  <DataTable caption="Two ways to drain the outbox" columns={["Publisher", "How", "Trade-off"]} rows={POLLING_VS_CDC_ROWS} />
                </Section>

                <ChapterHeading number={7} title="Concurrency control and distributed claiming" />

                <Section level={3} id="table-as-queue" title="A table used as a work queue">
                  <p>
                    The outbox publisher, an inbox worker and a saga timeout scanner are all the same thing:{" "}
                    <strong>a database table used as a work queue, drained by several instances of a service at
                    once.</strong> This chapter is about making sure two instances don’t take the same row, and that a
                    row taken by an instance which then dies doesn’t stay taken forever.
                  </p>
                </Section>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
                <div className="lg:order-2">
                  <StickySim>
                    <WorkClaimingSim />
                  </StickySim>
                </div>

                <div className="space-y-14 lg:order-1">
                  <Section level={3} id="for-update" title="Pessimistic row locking: SELECT … FOR UPDATE">
                    <CodeBlock language="sql" caption="Lock one row for the length of a transaction" code={FOR_UPDATE_SQL} />
                    <BulletList
                      spacing="relaxed"
                      items={[
                        <>
                          <code>FOR UPDATE</code> takes an <strong>exclusive row-level lock</strong> on each row the
                          query returns, as if you were about to update them.
                        </>,
                        <>
                          Another transaction that tries to <code>UPDATE</code>, <code>DELETE</code> or{" "}
                          <code>SELECT … FOR UPDATE</code> the same row <strong>blocks</strong> until the first one
                          commits or rolls back. Plain <code>SELECT</code>s are not blocked in PostgreSQL (MVCC readers
                          don’t take row locks): they just see the last committed version.
                        </>,
                        <>
                          <strong>The lock lives exactly as long as the transaction.</strong> There is no “unlock”
                          statement. <code>COMMIT</code> or <code>ROLLBACK</code> releases it, and so does a dropped
                          connection, because the server aborts that transaction. So you can’t use a row lock to protect
                          work done <em>after</em> commit.
                        </>,
                        <>
                          Variants: <code>NOWAIT</code> fails immediately instead of waiting.{" "}
                          <code>FOR NO KEY UPDATE</code> / <code>FOR SHARE</code> are weaker modes that conflict with
                          fewer operations.
                        </>,
                      ]}
                    />
                    <p>
                      The problem for a work queue: if publisher A runs{" "}
                      <code>SELECT … WHERE status = &apos;PENDING&apos; ORDER BY id LIMIT 100 FOR UPDATE</code>,
                      publisher B’s identical query <strong>waits on the same first rows</strong>. Then, once A commits,
                      B re-evaluates them, finds they’re no longer <code>PENDING</code>, and moves on. You get N
                      instances that queue behind each other instead of working in parallel.
                    </p>
                    <p>
                      In the sim, publisher A is the slow one (its Kafka call takes three ticks), and it holds its
                      transaction and locks the whole time.
                    </p>
                    <ShowMeClaiming action={{ type: "setVariant", variant: "for-update", play: true }}>
                      Show me: B queues behind A
                    </ShowMeClaiming>
                  </Section>

                  <Section level={3} id="skip-locked" title="SKIP LOCKED" collapsible>
                    <CodeBlock language="sql" caption="Take some work nobody else holds" code={SKIP_LOCKED_SQL} />
                    <p>
                      <code>SKIP LOCKED</code> changes “row is locked by someone else → wait” into{" "}
                      <strong>“row is locked by someone else → pretend it isn’t there”</strong>. Publisher A locks rows
                      1–100. Publisher B’s identical query skips straight past them and locks rows 101–200. Nobody waits,
                      and no row is handed to two instances at once.
                    </p>
                    <SubHeading level={4}>Why selecting locked rows isn’t enough on its own</SubHeading>
                    <p>
                      The locks disappear at <code>COMMIT</code>. If A’s transaction only <em>selects</em> rows with{" "}
                      <code>SKIP LOCKED</code>, commits, and then publishes them, those rows are unlocked and still{" "}
                      <code>PENDING</code> during the publish. B’s next poll happily takes them too.
                    </p>
                    <ShowMeClaiming action={{ type: "setVariant", variant: "skip-locked", play: true }}>
                      Show me: SKIP LOCKED alone, then a duplicate
                    </ShowMeClaiming>
                    <p>You have two options:</p>
                    <ol className="list-decimal space-y-1.5 pl-5">
                      <li>
                        Keep the transaction (and the locks) open for the whole publish. This is simple, but it holds a
                        DB connection and row locks across a Kafka network call.
                      </li>
                      <li>
                        <strong>Change the row’s state inside the locking transaction</strong> so the claim outlives the
                        lock. This is atomic claiming, below.
                      </li>
                    </ol>
                    <SubHeading level={4}>Database support and semantics</SubHeading>
                    <DataTable caption="SKIP LOCKED by database" columns={["Database", "Syntax", "Notes"]} rows={SKIP_LOCKED_SUPPORT_ROWS} />
                    <Callout tone="side">
                      <strong>Not for consistent reads.</strong> <code>SKIP LOCKED</code> deliberately returns an{" "}
                      <strong>inconsistent view</strong>: the result silently omits whatever happens to be locked right
                      now. That is exactly right for “give me <em>some</em> work nobody else has”, and exactly wrong for
                      “how many orders are pending?”, a report, or any query whose answer must be complete. A dashboard
                      counting pending outbox rows with <code>SKIP LOCKED</code> would under-count whenever publishers are
                      busy: watch the sim’s <code>COUNT</code> line while rows are locked.
                    </Callout>
                    <Analogy items={CLERKS} />
                  </Section>

                  <Section level={3} id="atomic-claiming" title="Atomic claiming" collapsible>
                    <p>
                      The claim pattern is a short transaction that does five things at once: it <strong>selects</strong>{" "}
                      eligible rows, <strong>locks</strong> them (skipping rows others hold), <strong>updates</strong>{" "}
                      them to <code>PROCESSING</code>, <strong>records ownership</strong>, and <strong>commits</strong>.
                      Publishing happens afterwards, outside the transaction.
                    </p>
                    <FlowChain label="One claim" steps={CLAIM_STEPS} />
                    <CodeBlock language="sql" caption="Claim a batch in one statement" code={ATOMIC_CLAIM_SQL} />
                    <CodeBlock language="pseudocode" caption="Then, outside any transaction" code={AFTER_CLAIM_CODE} />
                    <p>
                      The lock is now held for a few milliseconds per batch, regardless of how slow Kafka is. The claim
                      itself lives in the data, where it survives commits, and it stays visible to monitoring as long as
                      it’s held.
                    </p>
                    <ShowMeClaiming action={{ type: "setVariant", variant: "atomic", play: true }}>
                      Show me: atomic claiming, in parallel with no duplicates
                    </ShowMeClaiming>
                  </Section>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
                <div className="lg:order-2">
                  <StickySim>
                    <LeaseFencingSim />
                  </StickySim>
                </div>

                <div className="space-y-14 lg:order-1">
                  <Section level={3} id="leases" title="Leases" collapsible>
                    <p>
                      A <code>PROCESSING</code> status alone has a fatal flaw. If <code>publisher-pod-3</code> is killed
                      after claiming, its 100 rows stay <code>PROCESSING</code> <strong>forever</strong>, because nobody
                      else will touch them. Claims need an <strong>expiry</strong>: a lease.
                    </p>
                    <DataTable caption="The columns behind a lease" columns={["Column", "Purpose"]} rows={LEASE_COLUMN_ROWS} />
                    <ShowMeLease action={{ type: "setVariant", variant: LEASE_PRESETS.crash, play: true }}>
                      Show me: a publisher crashes holding a claim
                    </ShowMeLease>
                    <IconCards cards={LEASE_RULES} />
                  </Section>

                  <Section level={3} id="fencing-tokens" title="Stale publishers and fencing tokens" collapsible>
                    <p>
                      The dangerous case isn’t a publisher that crashes. It’s one that <strong>pauses</strong> (a 40 s GC
                      pause, a network partition) and then wakes up still believing it holds the claim. Meanwhile its lease
                      expired, B claimed the row with token 2, published it and marked it <code>PUBLISHED</code>.
                    </p>
                    <ShowMeLease action={{ type: "setVariant", variant: LEASE_PRESETS.fenced, play: true }}>
                      Show me: A wakes up, with fencing
                    </ShowMeLease>
                    <p>
                      The ownership check (<code>WHERE claimed_by = me AND claim_token = myToken</code>){" "}
                      <strong>fences</strong> the stale publisher out of the <em>database</em>. It can’t overwrite B’s
                      state, reset the row to <code>PENDING</code>, or bump attempt counters. Turn fencing off to see each
                      of those happen:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <ShowMeLease action={{ type: "setVariant", variant: LEASE_PRESETS.unfenced, play: true }}>
                        Show me: no fencing, A overwrites B’s row
                      </ShowMeLease>
                      <ShowMeLease action={{ type: "setVariant", variant: LEASE_PRESETS.unfencedReset, play: true }}>
                        Show me: no fencing, A resets the row to PENDING
                      </ShowMeLease>
                    </div>
                    <p>
                      The same idea appears in lock services as the ZooKeeper fencing token, which works because the
                      resource being protected checks the token.
                    </p>
                  </Section>

                  <Section level={3} id="leases-not-exactly-once" title="Why leases can’t give exactly-once side effects" collapsible>
                    <p>
                      Notice what the fencing <em>didn’t</em> stop: <strong>A’s duplicate publish to Kafka.</strong> Kafka
                      doesn’t know about <code>claim_token</code> and accepts both sends. In general, a lease guarantees
                      that <strong>at most one holder is valid at a time</strong>. It can’t guarantee that an{" "}
                      <em>invalid</em> holder does nothing. Between “my lease expired” and “I noticed it”, a paused process
                      can still act on the outside world. Every external side effect done under a lease (Kafka publish,
                      HTTP call, email) can therefore happen more than once. The only complete defences are:
                    </p>
                    <BulletList
                      spacing="relaxed"
                      items={[
                        "the external system checking a fencing token itself (rare; most don’t), or",
                        <>
                          the external effect being <strong>idempotent at the receiver</strong>: an inbox keyed by event
                          ID, or a payment API with idempotency keys.
                        </>,
                      ]}
                    />
                    <p>
                      That’s why the outbox is honestly described as <em>at-least-once</em>, and why{" "}
                      <a href="#chapter-4" className={LINK}>
                        Chapters 4
                      </a>{" "}
                      and{" "}
                      <a href="#chapter-5" className={LINK}>
                        5
                      </a>{" "}
                      aren’t optional.
                    </p>
                    <Analogy items={HOTEL} />
                  </Section>
                </div>
              </div>

              <div className="max-w-3xl space-y-14">
                <Section level={3} id="alternatives" title="Alternative approaches">
                  <SubHeading level={4}>Redis distributed locks</SubHeading>
                  <p>
                    <code>SET lock:outbox-publisher &lt;uniqueValue&gt; NX PX 30000</code> acquires a key only if it
                    doesn’t exist, with a 30 s expiry. Release it with a Lua script that deletes the key only if the value
                    still matches.
                  </p>
                  <CodeBlock language="redis" caption="Acquire, and release only your own lock" code={REDIS_LOCK_CODE} />
                  <ProsCons
                    prosLabel="Good for: efficiency locks"
                    consLabel="Weak for: correctness locks"
                    pros="You want to avoid two schedulers doing the same expensive work twice, and an occasional duplicate is harmless. A single Redis lock is fast, simple and has nothing to do with the database’s load."
                    cons="The same pause problem as any lease, plus Redis-specific risks: with asynchronous replication, a failover can lose a just-acquired lock, and two holders appear. Plain SET NX hands out no fencing token. Redlock (acquire on a majority of independent Redis nodes) addresses failover, but still depends on timing assumptions; Martin Kleppmann’s critique (“How to do distributed locking”, 2016) argues it is unsafe for correctness without fencing."
                  />
                  <Callout tone="side">
                    <strong>Granularity mismatch.</strong> A Redis lock usually guards “one publisher runs at a time”,
                    which throws away parallelism. Per-row claiming in the database scales with instances.
                  </Callout>
                  <SubHeading level={4}>Database-native locking</SubHeading>
                  <TermList items={DB_NATIVE_LOCKS} />
                </Section>

                <ChapterHeading number={8} title="How to decide" />

                <Section level={3} id="consistency-model" title="Consistency model: what 2PC and sagas each actually give you">
                  <p>
                    A useful one-line summary is “2PC for strong consistency, sagas (choreographed or orchestrated) for
                    eventual consistency”. Three refinements make it precise:
                  </p>
                  <DataTable
                    caption="What 2PC and each saga variant give you"
                    columns={["", "2PC", "Saga: choreography", "Saga: orchestration"]}
                    rows={CONSISTENCY_ROWS}
                  />
                  <BulletList spacing="relaxed" items={CONSISTENCY_REFINEMENTS} />
                  <Analogy items={VAULT_RELAY} />
                </Section>
              </div>

              <Section level={3} id="2pc-or-saga" title="2PC or saga?">
                <DecisionTable options={[TWO_PC, SAGA_OPTION]} rows={TWO_PC_OR_SAGA_ROWS} />
              </Section>

              <Section level={3} id="how-to-claim" title="How should workers claim work from a table?">
                <DecisionTable options={[PLAIN_FOR_UPDATE, SKIP_LOCKED_LEASE, EXTERNAL_LOCK]} rows={CLAIM_DECISION_ROWS} />
              </Section>

              <div className="max-w-3xl space-y-14">
                <Section level={3} id="mistakes" title="Common mistakes">
                  <p>
                    The big ones (the{" "}
                    <a href="#dual-write" className={LINK}>
                      dual write
                    </a>
                    , treating a{" "}
                    <a href="#four-failures" className={LINK}>
                      timeout as a failure
                    </a>
                    , 2PC between services) have their own sections above. These are the ones that slip through once
                    the design is right:
                  </p>
                  <PitfallList items={PITFALLS} />
                </Section>

                <Section level={3} id="takeaways" title="Key takeaways">
                  <Takeaways items={TAKEAWAYS} />
                </Section>

                <Section level={3} id="connections" title="Where it connects">
                  <TermList items={CONNECTIONS} />
                </Section>
              </div>
            </OutboxProvider>
          </LeaseProvider>
        </ClaimingProvider>
      </TwoPhaseCommitProvider>
    </ConceptPage>
  );
}
