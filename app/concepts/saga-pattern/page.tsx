import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { IdempotentRelease } from "@/components/sims/saga/idempotent-release";
import { OutcomePicker } from "@/components/sims/saga/outcome-picker";
import { SagaSim } from "@/components/sims/saga/saga-sim";
import { SagaProvider, ShowMeButton } from "@/components/sims/saga/store";
import { TimeoutAmbiguity } from "@/components/sims/saga/timeout-ambiguity";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { TRANSIENT_FAILURES } from "@/lib/sim/saga";
import { conceptMetadata } from "@/lib/metadata";
import {
  CHOREOGRAPHY,
  CHOREOGRAPHY_CODE,
  CHOREOGRAPHY_CONS,
  CHOREOGRAPHY_PROS,
  COMPENSATION_RULES,
  CONNECTIONS,
  DECISION_ROWS,
  EVENTS_ALONE,
  FAILURE_PATH,
  ISOLATION_FIXES,
  MICROSERVICES_FLOW,
  MONOLITH_FLOW,
  ORCHESTRATION,
  ORCHESTRATION_CODE,
  ORCHESTRATION_CONS,
  ORCHESTRATION_PROS,
  OUTCOMES,
  PACKAGE_TRIP,
  RELAY_RACE,
  RELEASE_SQL,
  RENOVATION,
  ROLLBACK_ROWS,
  SAGA_TABLE_SQL,
  STEP_KINDS,
  SUCCESS_PATH,
  TAKEAWAYS,
  TIMEOUT_SCAN_SQL,
  WEDDING_PLANNER,
} from "./content";

const SLUG = "saga-pattern";

export const metadata: Metadata = conceptMetadata(SLUG);

/** Forward step, what a rollback would mean, and what the compensation really is. */
function RollbackTable() {
  return (
    <ol className="space-y-2">
      {ROLLBACK_ROWS.map((row) => (
        <li key={row.forward} className="grid gap-2 rounded-xl border p-3 text-sm leading-6 sm:grid-cols-3">
          <div>
            <p className="font-mono text-[0.7rem] tracking-wide text-muted-foreground uppercase">Forward step</p>
            <p className="font-medium">{row.forward}</p>
          </div>
          <div>
            <p className="font-mono text-[0.7rem] tracking-wide text-muted-foreground uppercase">Rollback would mean</p>
            <p className="text-muted-foreground line-through decoration-muted-foreground/50">{row.rollback}</p>
          </div>
          <div className="border-l-2 border-l-flow-side pl-2.5">
            <p className="font-mono text-[0.7rem] tracking-wide text-flow-side uppercase">Compensation actually is</p>
            <p>{row.compensation}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function SagaPatternPage() {
  return (
    <ConceptPage slug={SLUG}>
      <SagaProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “To err is human; to forgive, divine.”{" "}
            <span className="text-sm">(Alexander Pope, An Essay on Criticism)</span>
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            A compensating transaction is a distributed system forgiving itself, one step at a time.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <SagaSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The core problem">
              <p>
                In a single-database monolith, “create order + reserve inventory + charge payment” can be wrapped in
                one ACID transaction. If payment fails, the whole thing rolls back atomically, as if the order never
                existed.
              </p>
              <FlowChain label="Monolith: one transaction" steps={MONOLITH_FLOW} />
              <p>
                In an event-driven or microservices system, each step belongs to a{" "}
                <strong>different service with its own database</strong>. The order service has already committed its
                own local transaction and returned before payment even runs. No single transaction spans all three
                services, so there’s nothing to roll back: by the time payment fails, the order is a durable,
                committed fact in the order service’s database.
              </p>
              <FlowChain label="Microservices: three local transactions" steps={MICROSERVICES_FLOW} />
            </Section>

            <Section id="compensating-transactions" title="The fix: compensating transactions">
              <p>
                Instead of one atomic transaction, the flow becomes a <strong>chain of local transactions</strong>,
                and every step that can succeed gets a paired “undo” action, a <strong>compensating transaction</strong>
                , triggered if a later step fails:
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  Order Service creates the order with <code>status = PENDING</code> (local commit).
                </li>
                <li>
                  Inventory Service reserves stock for the order (local commit). Its compensating action: release the
                  reserved stock.
                </li>
                <li>Payment Service charges the card, and it fails.</li>
                <li>
                  Compensations run in <strong>reverse order</strong>: Inventory Service releases the reserved stock,
                  then Order Service moves the order to <code>CANCELLED</code> / <code>PAYMENT_FAILED</code>.{" "}
                  <strong>Not deleted</strong>: analytics, order history and the user’s own app need to know it
                  existed and why it ended.
                </li>
              </ol>
              <ShowMeButton action={{ type: "preset", preset: "declined" }}>Show me: the card is declined</ShowMeButton>
              <p>
                That final status still has to reach the customer’s app, by polling, a WebSocket or SSE push, or a
                push notification.
              </p>

              <SubHeading>Compensation is not rollback</SubHeading>
              <p>
                A database rollback <strong>erases</strong>: the rolled-back rows were never visible to anyone else, so
                afterwards it is exactly as if nothing happened. A compensation is a{" "}
                <strong>new, forward business action</strong> that semantically cancels an earlier, already-committed
                one:
              </p>
              <RollbackTable />
              <p>
                The intermediate state was <strong>visible</strong> to other transactions and users while it existed
                (sagas have <a href="#no-isolation" className="underline underline-offset-4 hover:text-flow-primary">no isolation</a>
                ), so a compensation has to cope with whatever happened in between.
              </p>
            </Section>

            <Section id="complete-example" title="A complete example: success and failure">
              <p>
                An orchestrated checkout with four participants. Each arrow is a command or a reply over Kafka, and
                each participant commits its own local transaction. The orchestrator creates order 42 and records the
                saga as <code>STARTED</code> (a local commit), then:
              </p>
              <FlowChain label="Success path" steps={SUCCESS_PATH} />
              <ShowMeButton action={{ type: "preset", preset: "success" }}>Show me: the happy path</ShowMeButton>
              <p>
                <strong>Failure path: the card is declined</strong>, a permanent business failure. The orchestrator
                moves the saga to <code>COMPENSATING</code> and undoes, in reverse, what already happened:
              </p>
              <FlowChain label="Failure path" steps={FAILURE_PATH} />
              <p>
                Shipping never ran, so it needs no compensation.{" "}
                <strong>Compensations only run for steps that completed.</strong> In the sim, try failing at each step
                in turn: the earlier the failure, the fewer steps there are to undo, and a failure at the very first
                step has nothing to undo at all.
              </p>
              <Callout tone="side">
                In the sim, creating the order is the first step, run by Order Service, so you can watch it get
                cancelled too.
              </Callout>
            </Section>

            <Section id="step-kinds" title="Compensatable, pivot and retriable steps">
              <p>It helps to classify each step by what can happen to it after it succeeds:</p>
              <FlowChain label="The checkout's steps by kind" steps={STEP_KINDS} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Compensatable</strong> steps can be undone: create order (→ cancel), reserve stock (→
                    release).
                  </>,
                  <>
                    The <strong>pivot</strong> step is the go/no-go point. Once it succeeds, the saga is committed to
                    finishing. Here that’s <strong>charge payment</strong>.
                  </>,
                  <>
                    <strong>Retriable</strong> steps come after the pivot and are designed to always{" "}
                    <em>eventually</em> succeed with enough retries, so they never need compensating. Here that’s{" "}
                    <strong>create shipment</strong>: if Shipping is down, you retry until it’s up. You don’t refund
                    the customer because a warehouse API had an outage.
                  </>,
                ]}
              />
              <ShowMeButton action={{ type: "preset", preset: "shipping-retry" }}>
                Show me: Shipping is down for a while
              </ShowMeButton>
              <p>
                In the sim, Shipping fails with a 503 {TRANSIENT_FAILURES} times, gets retried, and the saga still
                completes. Nothing is undone.
              </p>
              <Callout>
                Order the steps with the cheap, easily undone ones <strong>before</strong> the pivot and the
                guaranteed-to-eventually-succeed ones <strong>after</strong> it. That keeps the number of compensation
                paths small.
              </Callout>
            </Section>

            <Section id="retry-or-compensate" title="Retry, compensate, wait or reconcile?">
              <p>
                When a step doesn’t return success, the orchestrator first has to work out{" "}
                <strong>what kind of not-success it is</strong>. Each kind calls for a different response:
              </p>
              <OutcomePicker outcomes={OUTCOMES} />
            </Section>

            <Section id="timeouts" title="Why a timeout doesn’t mean the operation failed">
              <p>
                The orchestrator sends <code>ChargePayment</code> and its 5 s timeout fires. Three different things may
                really have happened, and from the orchestrator’s side all three look identical. Pick a response and
                see where each reality ends up:
              </p>
              <TimeoutAmbiguity />
              <p>
                Treating the timeout as “payment failed” and cancelling the order leaves realities 2 and 3 with a{" "}
                <strong>charged customer and a cancelled order</strong>, the worst outcome in e-commerce. The right
                responses:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Retry the same command with the same <code>paymentId</code></strong> as the idempotency key.
                    If the charge already happened, Payment Service (and the gateway behind it) returns the original
                    result instead of charging again.
                  </>,
                  <>
                    Or <strong>ask</strong>: <code>GET /payments/p-42</code>. Many payment gateways expose exactly this
                    status lookup.
                  </>,
                  <>
                    If neither resolves it, move the saga to <code>PAYMENT_UNKNOWN</code> and let a{" "}
                    <strong>reconciliation job</strong> compare against the gateway’s settlement report later, instead
                    of guessing now.
                  </>,
                ]}
              />
            </Section>

            <Section id="compensations-fail" title="When compensations fail">
              <p>
                A compensation is just another remote call, so it can hit every failure above: the refund API is down,
                the release command times out, the message is delivered twice.
              </p>
              <InfoCardGrid>
                {COMPENSATION_RULES.map(({ icon, title, body }) => (
                  <InfoCard key={title} title={title} icon={icon}>
                    <p>{body}</p>
                  </InfoCard>
                ))}
              </InfoCardGrid>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", preset: "compensation-retry" }}>
                  Show me: the release fails, then works
                </ShowMeButton>
                <ShowMeButton action={{ type: "preset", preset: "compensation-stuck" }}>
                  Show me: the release is rejected every time
                </ShowMeButton>
              </div>
              <p>
                In the sim, a release that fails {TRANSIENT_FAILURES} times (Inventory is down for a while) is simply
                retried until it succeeds, and the saga goes on to cancel the order. A release that is rejected every
                time fails for a reason retrying can’t fix, like a refund that bounces because the card was closed:
                the saga stops at <code>COMPENSATION_FAILED</code>, an alert fires, and it waits for a person.
              </p>
            </Section>

            <Section id="state-and-recovery" title="Saga state persistence and crash recovery">
              <p>
                An orchestrator is a state machine, and that state machine must live <strong>in a database</strong>,
                not in memory:
              </p>
              <CodeBlock language="sql" caption="The saga state table" code={SAGA_TABLE_SQL} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Each state transition and the next command commit together.</strong> Moving to{" "}
                    <code>PAYMENT_PENDING</code> and writing the <code>ChargePayment</code> command into the
                    orchestrator’s outbox happen in one local transaction. Otherwise the orchestrator can crash with the
                    state advanced but the command never sent, or the reverse.
                  </>,
                  <>
                    <strong>Recovery after a crash</strong> is then just: on startup, or continuously, load the sagas
                    not in a terminal state and continue from their current state. A command may already have been sent
                    before the crash and will be sent again, so <strong>participants must be idempotent</strong>.
                  </>,
                  <>
                    <strong>Timeouts become queryable.</strong> A scheduled job finds the sagas past their deadline and
                    decides per step: re-send, query status, or compensate. That job is a claimed work queue, so the
                    usual claiming and lease rules apply to it.
                  </>,
                ]}
              />
              <CodeBlock language="sql" caption="The timeout scanner's query" code={TIMEOUT_SCAN_SQL} />
              <ShowMeButton action={{ type: "preset", preset: "crash" }}>
                Show me: the orchestrator crashes while ChargePayment is in flight
              </ShowMeButton>
              <p>
                The sim stops with the orchestrator down and the saga row at <code>PAYMENT_PENDING</code>. Press{" "}
                <strong>Restart orchestrator</strong>: it loads the row, re-sends <code>ChargePayment</code> with the
                same key, and Payment Service answers with the original result instead of charging twice.
              </p>

              <SubHeading>The risk of events alone, without durable workflow state</SubHeading>
              <p>
                Pure choreography spreads the workflow across event handlers, and often nothing records{" "}
                <em>where each saga is</em>. That works until something goes quiet:
              </p>
              <PitfallList items={EVENTS_ALONE} />
              <Callout tone="side">
                Choreographed systems that survive in production almost always add some durable state anyway: an order
                status with a timestamp, plus a <strong>watchdog</strong> that queries “orders in{" "}
                <code>PENDING</code> for more than 15 minutes” and reconciles them. That’s a small orchestrator in
                disguise. Choose it knowingly.
              </Callout>
            </Section>

            <Section id="no-isolation" title="Sagas have no isolation">
              <p>
                While the saga runs, other requests see its intermediate state: an order that’s <code>PENDING</code>,
                stock that’s reserved for a payment that may still fail. In the sim, everything between the first
                “done” and the end is visible to the rest of the system. Common countermeasures:
              </p>
              <InfoCardGrid>
                {ISOLATION_FIXES.map(({ icon, title, body }) => (
                  <InfoCard key={title} title={title} icon={icon}>
                    <p>{body}</p>
                  </InfoCard>
                ))}
              </InfoCardGrid>
              <FlowChain
                label="A semantic lock at work"
                steps={[
                  { label: "Order 42", detail: "PAYMENT_PENDING", tone: "primary" },
                  { label: "“Cancel order 42”", detail: "arrives mid-saga" },
                  { label: "Rejected or queued", detail: "until the saga settles", tone: "side" },
                ]}
              />
            </Section>

            <Section id="orchestration-vs-choreography" title="Orchestration vs choreography">
              <p>
                Both are ways to run a saga’s steps and compensations. The difference is{" "}
                <strong>where the “brain” of the workflow lives</strong>. Switch the sim’s tabs to compare the same
                checkout both ways.
              </p>

              <SubHeading>Orchestration: one coordinator directs everyone</SubHeading>
              <p>
                A dedicated component, the <strong>saga orchestrator</strong>, owns the entire sequence explicitly. It
                calls Order Service and waits for the result, then calls Inventory Service and waits, then calls
                Payment Service. If Payment fails, the orchestrator itself decides “now call Inventory’s release-stock
                and Order’s cancel, in that order”. The whole state machine (what comes next, what to do on failure)
                lives in one place, as explicit code or a workflow definition.
              </p>
              <CodeBlock language="pseudocode" caption="One place drives every step and its compensation" code={ORCHESTRATION_CODE} />
              <ProsCons pros={<BulletList items={ORCHESTRATION_PROS} />} cons={<BulletList items={ORCHESTRATION_CONS} />} />
              <p>
                <strong>Real tools:</strong> AWS Step Functions, Temporal, Camunda, or a hand-rolled{" "}
                <code>OrderSagaOrchestrator</code> service.
              </p>
              <Analogy items={WEDDING_PLANNER} />

              <SubHeading>Choreography: no coordinator, everyone reacts to events</SubHeading>
              <p>
                There’s no central component. Each service publishes events about what happened to it and subscribes
                to the events it cares about, reacting on its own. Payment Service doesn’t call anyone; it just
                publishes <code>PaymentFailed</code>. Inventory Service, independently listening for that event,
                releases stock because it knows that’s its job when it hears that signal. Order Service, also
                listening, independently marks the order cancelled. The overall workflow isn’t written down anywhere:
                it emerges from everyone’s local reactions.
              </p>
              <ShowMeButton action={{ type: "preset", preset: "choreography-declined" }}>
                Show me: a declined card, choreographed
              </ShowMeButton>
              <p>
                In the sim, every service that did its part hears the same <code>PaymentFailed</code> event and undoes
                its own work. The sim plays those reactions one at a time, but really they run independently, in no
                fixed order.
              </p>
              <CodeBlock language="pseudocode" caption="Each service only knows its own reaction" code={CHOREOGRAPHY_CODE} />
              <ProsCons pros={<BulletList items={CHOREOGRAPHY_PROS} />} cons={<BulletList items={CHOREOGRAPHY_CONS} />} />
              <Analogy items={RELAY_RACE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <p className="max-w-3xl">
            When designing a saga, ask these questions about the system’s requirements. The more answers land on one
            side, the stronger the case for it.
          </p>
          <DecisionTable options={[CHOREOGRAPHY, ORCHESTRATION]} rows={DECISION_ROWS} />
          <div className="max-w-3xl space-y-4">
            <p>
              Choreography works well for a small number of steps with simple reactions: it stays decoupled without
              adding a moving part to maintain. As the number of steps or the amount of error, retry and branching
              logic grows, the implicit workflow gets hard to reason about, and orchestration usually wins because it
              makes the workflow explicit and inspectable.{" "}
              <strong>Most teams switch once a saga passes 3–4 steps or has more than one failure path to handle.</strong>
            </p>
            <Callout>
              <strong>A common hybrid:</strong> orchestrate the core business transaction (order → inventory →
              payment, where compensations must fire in a specific order), and let side effects that don’t take part in
              compensation, such as analytics logging or a marketing email, stay choreographed, reacting to the same
              events independently.
            </Callout>
            <Analogy items={RENOVATION} />
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="analogy" title="A real-life analogy">
            <Analogy intro="Booking a flight and a hotel as a package:" items={PACKAGE_TRIP} />
          </Section>

          <Section id="idempotency" title="Idempotency matters">
            <p>
              Message brokers typically guarantee <strong>at-least-once</strong> delivery, so a compensating action
              like “release stock” or “cancel order” may be triggered more than once for the same event. Running it
              twice must be a safe no-op: not a double refund, not a crash, not a double decrement of inventory back
              into stock. What that looks like in practice:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Key the compensation to the forward action’s identity</strong>, not to the message. “Refund{" "}
                  <code>paymentId</code> p-42” can be checked against a <code>refunds</code> table with a unique
                  constraint on <code>payment_id</code>, so a second refund for the same payment is rejected however many
                  events ask for it. “Release reservation r-9” is a conditional update; zero rows updated means it was
                  already done, so report success.
                </>,
                <>
                  <strong>Treat “nothing to undo” as success.</strong> If the release arrives for a reservation that was
                  never made (the reserve command was lost), the compensation still succeeds. Otherwise the saga gets
                  stuck retrying an undo that can never apply.
                </>,
                <>
                  <strong>Handle the compensation overtaking the forward action.</strong> With retries and redelivery,{" "}
                  <code>ReleaseStock(order 42)</code> can arrive <em>before</em> a delayed{" "}
                  <code>ReserveStock(order 42)</code>. Record a tombstone (“order 42 cancelled”) when the release finds
                  nothing. The late reserve then checks it and refuses, instead of holding stock for a dead order
                  forever.
                </>,
              ]}
            />
            <CodeBlock language="sql" caption="An idempotent release" code={RELEASE_SQL} />
            <IdempotentRelease />
          </Section>

          <Section id="connections" title="Where it connects">
            <TermList items={CONNECTIONS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </SagaProvider>
    </ConceptPage>
  );
}
