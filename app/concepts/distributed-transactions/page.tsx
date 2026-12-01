import type { Metadata } from "next";
import Link from "next/link";
import { Database } from "lucide-react";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { TermList } from "@/components/concept/term-list";
import { AmbiguousTimeout } from "@/components/sims/distributed-transactions/ambiguous-timeout";
import { FailureKinds } from "@/components/sims/distributed-transactions/failure-kinds";
import { LocalVsDistributed } from "@/components/sims/distributed-transactions/local-vs-distributed";
import { AvailabilityCalculator } from "@/components/sims/two-phase-commit/availability-calculator";
import { ShowMeButton, TwoPhaseCommitProvider } from "@/components/sims/two-phase-commit/store";
import { TwoPhaseCommitSim } from "@/components/sims/two-phase-commit/two-phase-commit-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { entityColour } from "@/components/viz/palette";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  ACID_ROWS,
  ACROSS_SERVICES_ROWS,
  BOUNDARY,
  CHAPTERS,
  CHEQUE,
  COMPARISON_ROWS,
  CONVERGE_CANCELLED,
  CONVERGE_COMPLETED,
  CONVERGENCE_MACHINERY,
  FAILURE_KINDS,
  LOCAL,
  PARTICIPANT_FAILURE_ROWS,
  PG_RECOVERY_SQL,
  PREPARED_HOLDS,
  RECOVERY_RULES,
  SAGA,
  SERVICES,
  STILL_APPROPRIATE,
  TRANSACTIONAL_CODE,
  TRANSFER_SQL,
  TRAVEL_AGENT,
  WEDDING,
  WHEN_IT_THROWS,
  WHY_NOT,
  XA,
  type IconCard,
} from "./content";

const SLUG = "distributed-transactions";
const concept = getConcept(SLUG);
const LINK = "underline underline-offset-4 hover:text-flow-primary";

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

/**
 * Opens a chapter: a numbered h2 the chapter map links to. Its topics follow as `<Section level={3}>`
 * (and `<SubHeading level={4}>`), so the heading outline nests chapter → topic.
 */
function ChapterHeading({ number, title }: { number: number; title: string }) {
  return (
    <div id={`chapter-${number}`} className="scroll-mt-20 border-t pt-8">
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
      </TwoPhaseCommitProvider>
    </ConceptPage>
  );
}
