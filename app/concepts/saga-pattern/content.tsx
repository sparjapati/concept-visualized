/** Text and data for the saga pattern page, kept apart from its layout in page.tsx. */
import Link from "@/components/navigation-link";
import { Ban, Lock, RefreshCw, RotateCw, Siren, Sigma } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import type { StepOutcome } from "@/components/sims/saga/outcome-picker";

export const MONOLITH_FLOW: FlowStep[] = [
  { label: "BEGIN", detail: "one database" },
  { label: "Create order" },
  { label: "Reserve inventory" },
  { label: "Charge payment", detail: "fails", tone: "failure" },
  { label: "ROLLBACK", detail: "as if the order never existed", tone: "success" },
];

export const MICROSERVICES_FLOW: FlowStep[] = [
  { label: "Order Service", detail: "own DB · committed", tone: "success" },
  { label: "Inventory Service", detail: "own DB · committed", tone: "success" },
  { label: "Payment Service", detail: "fails", tone: "failure" },
  { label: "Nothing to roll back", detail: "the order is a committed fact", tone: "side" },
];

export type RollbackRow = { forward: string; rollback: string; compensation: React.ReactNode };

export const ROLLBACK_ROWS: RollbackRow[] = [
  {
    forward: "Charge ₹999",
    rollback: "The charge never existed",
    compensation: (
      <>
        A <strong>refund</strong> of ₹999. Two ledger entries, possibly a fee, and it shows on the customer’s
        statement.
      </>
    ),
  },
  {
    forward: "Reserve 2 units of SKU-1",
    rollback: "The reservation never existed",
    compensation: (
      <>
        <strong>Release</strong> the reservation. Meanwhile another customer may have been told “only 1 left”.
      </>
    ),
  },
  {
    forward: "Create order 42",
    rollback: "No row",
    compensation: (
      <>
        Order 42 moves to <code>CANCELLED</code> with a reason; history keeps it.
      </>
    ),
  },
  {
    forward: "Send “order confirmed” email",
    rollback: "Impossible",
    compensation: (
      <>
        A second “sorry, your order was cancelled” email. Some actions have <strong>no</strong> compensation at all.
      </>
    ),
  },
];

export const SUCCESS_PATH: FlowStep[] = [
  { label: "Order 42 created", detail: "saga state STARTED" },
  { label: "ReserveStock", detail: "order 42, SKU-1 × 2", tone: "primary" },
  { label: "StockReserved", detail: "reservationId r-9", tone: "success" },
  { label: "ChargePayment", detail: "order 42, ₹999, p-42", tone: "primary" },
  { label: "PaymentCompleted", tone: "success" },
  { label: "CreateShipment", detail: "order 42", tone: "primary" },
  { label: "ShipmentCreated", tone: "success" },
  { label: "COMPLETED", detail: "order 42 CONFIRMED", tone: "success" },
];

export const FAILURE_PATH: FlowStep[] = [
  { label: "ReserveStock", detail: "order 42", tone: "primary" },
  { label: "StockReserved", detail: "r-9", tone: "success" },
  { label: "ChargePayment", detail: "order 42, p-42", tone: "primary" },
  { label: "PaymentFailed", detail: "CARD_DECLINED", tone: "failure" },
  { label: "COMPENSATING", detail: "permanent failure", tone: "side" },
  { label: "ReleaseStock", detail: "r-9", tone: "side" },
  { label: "StockReleased", tone: "side" },
  { label: "COMPENSATED", detail: "order 42 CANCELLED (PAYMENT_DECLINED)", tone: "side" },
];

export const STEP_KINDS: FlowStep[] = [
  { label: "Create order", detail: "compensatable → cancel", tone: "primary" },
  { label: "Reserve stock", detail: "compensatable → release", tone: "primary" },
  { label: "Charge payment", detail: "pivot: go / no-go", tone: "side" },
  { label: "Create shipment", detail: "retriable: never undone", tone: "success" },
];

export const OUTCOMES: StepOutcome[] = [
  {
    key: "permanent",
    short: "Business “no”",
    outcome: "Permanent business failure",
    example: (
      <>
        <code>CARD_DECLINED</code>, <code>OUT_OF_STOCK</code>
      </>
    ),
    meaning: "The participant ran and said no. Retrying gives the same answer.",
    action: (
      <>
        <strong>Compensate</strong> earlier steps.
      </>
    ),
    tone: "failure",
  },
  {
    key: "transient",
    short: "Technical error",
    outcome: "Transient technical failure",
    example: "503, connection refused, broker unavailable",
    meaning: "The participant didn’t run, or failed before committing.",
    action: (
      <>
        <strong>Retry</strong> with exponential backoff + jitter, same idempotency key.
      </>
    ),
    tone: "primary",
  },
  {
    key: "ambiguous",
    short: "Timeout",
    outcome: "Ambiguous outcome",
    example: "Timeout, connection reset after the request was sent",
    meaning: "Unknown. It may have succeeded.",
    action: (
      <>
        <strong>Find out</strong>: query status by idempotency key, or retry idempotently. Never compensate on a
        guess.
      </>
    ),
    tone: "side",
  },
  {
    key: "silence",
    short: "No reply for ages",
    outcome: "No reply for a long time",
    example: "Command sent, no event back after 10 min",
    meaning: "Lost message, stuck consumer, or still running.",
    action: (
      <>
        Saga-level <strong>timeout → reconciliation</strong>.
      </>
    ),
    tone: "side",
  },
  {
    key: "exhausted",
    short: "Retries exhausted",
    outcome: "Retries exhausted",
    example: "Payment provider down for an hour",
    meaning: "A transient failure that hasn’t cleared.",
    action: (
      <>
        A business decision: keep waiting, or treat it as a failure and compensate. Pick one <strong>explicitly</strong>{" "}
        per step.
      </>
    ),
    tone: "primary",
  },
];

export const COMPENSATION_RULES = [
  {
    icon: RotateCw,
    title: "Compensations must be retryable",
    body: "Design them so retrying until success is always safe, which means idempotent. Retry with backoff for as long as it takes. A compensation that gives up after three tries leaves the system permanently inconsistent.",
  },
  {
    icon: Ban,
    title: "They shouldn’t fail for business reasons",
    body: "“Release reservation r-9” should succeed even if r-9 was already released or expired. A refund should be accepted even if the original charge was partially refunded. Validation that could reject a compensation belongs in the forward step.",
  },
  {
    icon: Siren,
    title: "Have an escalation path",
    body: "When a compensation keeps failing (say the card was closed, so the refund bounces), move the saga to COMPENSATION_FAILED, alert, and hand it to a manual-review queue or a finance reconciliation process. The saga state table is what makes these findable at all.",
  },
];

export const SAGA_TABLE_SQL = `
CREATE TABLE order_saga (
    saga_id        UUID PRIMARY KEY,
    order_id       BIGINT NOT NULL UNIQUE,
    state          VARCHAR(32) NOT NULL,   -- STARTED, STOCK_RESERVED, PAYMENT_PENDING, COMPLETED, COMPENSATING, COMPENSATED, COMPENSATION_FAILED …
    reservation_id VARCHAR(64),            -- data later compensations need
    payment_id     VARCHAR(64),
    updated_at     TIMESTAMPTZ NOT NULL,
    deadline_at    TIMESTAMPTZ             -- when to stop waiting for the current step
);`;

export const TIMEOUT_SCAN_SQL = `
SELECT saga_id, state
FROM order_saga
WHERE state NOT IN ('COMPLETED', 'FAILED', 'COMPENSATED', 'COMPENSATION_FAILED')  -- not terminal
  AND deadline_at < now();`;

export const EVENTS_ALONE: Pitfall[] = [
  {
    mistake: "OrderPlaced is published, but Inventory’s consumer has a bug and drops it.",
    consequence: "The order sits in PENDING forever, and no component’s job is to notice.",
  },
  {
    mistake:
      "Payment emits PaymentFailed and Inventory handles it, but Order Service’s handler crashes on a deserialisation error and sends the event to a DLQ.",
    consequence: "Stock is released, but the order still says PENDING.",
  },
  {
    mistake: "An event is replayed out of order: ReleaseStock arrives before ReserveStock.",
    consequence:
      "With no saga state to check against, the release is a no-op, and the late reserve then holds stock forever.",
  },
];

export const ISOLATION_FIXES = [
  {
    icon: Lock,
    title: "Semantic lock",
    body: "A PENDING / *_PENDING status that other operations respect. For example, a “cancel order” request on a PAYMENT_PENDING order is rejected or queued until the saga settles.",
  },
  {
    icon: Sigma,
    title: "Commutative updates",
    body: "Design updates so their order doesn’t matter (reserved += 2 / reserved −= 2), so concurrent sagas interleave safely.",
  },
  {
    icon: RefreshCw,
    title: "Re-read before acting",
    body: "A later step re-checks the current value (is this order still active?) instead of trusting data captured when the saga started.",
  },
];

export const ORCHESTRATION_CODE = `
function placeOrderSaga(order):
    orderService.create(order)
    try:
        inventoryService.reserve(order)
        try:
            paymentService.charge(order)
        except PaymentFailed:
            inventoryService.release(order)   // compensate step 2
            orderService.cancel(order)        // compensate step 1
    except InventoryUnavailable:
        orderService.cancel(order)            // compensate step 1`;

export const CHOREOGRAPHY_CODE = `
// Inside Payment Service
on OrderPlaced(order):
    result = chargeCard(order)
    if result.failed:
        publish PaymentFailed(order)
    else:
        publish PaymentSucceeded(order)

// Inside Inventory Service — has no idea Payment Service exists
on PaymentFailed(order):
    releaseReservedStock(order)

// Inside Order Service — also has no idea Inventory Service exists
on PaymentFailed(order):
    order.status = CANCELLED`;

export const WEDDING_PLANNER: AnalogyItem[] = [
  {
    analogy: "A wedding planner holds the entire plan in their head",
    stands_for: "the saga orchestrator, owning the whole state machine",
  },
  {
    analogy: "They call the caterer, then the venue, then the florist: directly, one by one",
    stands_for: "commands sent to each participant service in sequence",
  },
  {
    analogy: "If the florist cancels, the planner is the one who calls the caterer to adjust the headcount",
    stands_for: "the orchestrator deciding on and triggering the compensations",
  },
];

export const RELAY_RACE: AnalogyItem[] = [
  {
    analogy: "In a relay race, or a bucket brigade fighting a fire, nobody stands at the side directing the whole race",
    stands_for: "no central coordinator",
  },
  {
    analogy: "Each runner just waits for the baton",
    stands_for: "each service subscribes to the event it cares about",
  },
  {
    analogy: "and knows their own leg of it",
    stands_for: "each service’s own event handler, its local reaction",
  },
  {
    analogy: "The result emerges from everyone doing their local job, with no one holding the full picture",
    stands_for: "the workflow is implicit, scattered across every service’s handlers",
  },
];

export const ORCHESTRATION_PROS = [
  "The entire flow is visible in one place: look at the orchestrator to answer “what state is order #123 in, and what happens next?”",
  "Easier to add retries, timeouts or branching logic without touching the participant services.",
  "Easier to debug: one component to trace.",
];
export const ORCHESTRATION_CONS = [
  "That component has to know about every step in the workflow (workflow-level coupling, even if the services themselves stay decoupled).",
  "It needs its own persistence, so an in-flight saga survives a crash or restart.",
];
export const CHOREOGRAPHY_PROS = [
  "Services are fully decoupled: Payment Service doesn’t even know Inventory Service exists.",
  "No single point of failure for the control flow.",
  "Adding a participant (say a fraud-check service) just means subscribing to an existing event; no other service changes.",
];
export const CHOREOGRAPHY_CONS = [
  "The overall flow is invisible: implicit, scattered across every service’s event handlers.",
  "Debugging “why was this order cancelled?” means tracing a chain of events across several services’ logs instead of reading one place.",
  "Risk of tangled or even cyclic event chains as the number of steps grows.",
];

export const CHOREOGRAPHY = "Choreography";
export const ORCHESTRATION = "Orchestration";

export const DECISION_ROWS: DecisionRow[] = [
  {
    question: "How many steps are in the saga?",
    answers: { [CHOREOGRAPHY]: "Few (2–3).", [ORCHESTRATION]: "Many (4+)." },
    examples: {
      [CHOREOGRAPHY]:
        "A gym sign-up: the membership service creates the membership and publishes MemberJoined; the access service issues a key card when it hears it.",
      [ORCHESTRATION]:
        "A checkout: create order, reserve stock, charge payment, create shipment, with compensations that must run in a specific order.",
    },
  },
  {
    question: "How complex is failure, retry and branching?",
    answers: {
      [CHOREOGRAPHY]: "One simple failure path.",
      [ORCHESTRATION]: "Several failure paths; needs retries, timeouts or conditional branching.",
    },
    examples: {
      [CHOREOGRAPHY]:
        "A tip added after a food delivery: if charging the tip fails, the tip service publishes TipFailed and the order just shows “tip not added”.",
      [ORCHESTRATION]:
        "A trip with flight, hotel and car: any can fail, the payment provider needs retries with a deadline, and a full hotel may mean offering another hotel before cancelling the flight.",
    },
  },
  {
    question: "Does anyone need central visibility into saga state?",
    answers: {
      [CHOREOGRAPHY]: "No: nobody needs to ask “what state is order #123 in?” from one place.",
      [ORCHESTRATION]: "Yes: ops and support need a single place to inspect progress.",
    },
    examples: {
      [CHOREOGRAPHY]:
        "A product edit that refreshes the search index and the recommendations cache; nobody tracks the pair as one unit.",
      [ORCHESTRATION]:
        "A loan disbursal, where support staff must tell a customer exactly which step their money is waiting on.",
    },
  },
  {
    question: "How often do the participants change?",
    answers: {
      [CHOREOGRAPHY]: "Frequently: new participants just subscribe to existing events, and no one else changes.",
      [ORCHESTRATION]: "Rarely: the workflow is fairly fixed.",
    },
    examples: {
      [CHOREOGRAPHY]:
        "Adding a fraud-check service to an order flow by subscribing it to OrderPlaced, without touching the services already there.",
      [ORCHESTRATION]:
        "An insurance-claim workflow whose steps are fixed by policy and change maybe once a year.",
    },
  },
  {
    question: "What tooling and infrastructure is already in place?",
    answers: {
      [CHOREOGRAPHY]: "Just a pub/sub broker.",
      [ORCHESTRATION]: "A workflow engine (Temporal, AWS Step Functions, Camunda) already adopted, or worth adopting.",
    },
    examples: {
      [CHOREOGRAPHY]:
        "A team running Kafka and nothing else, for whom a workflow engine just for one two-step flow isn’t worth it.",
      [ORCHESTRATION]:
        "A company already on AWS Step Functions, modelling the checkout saga as one more workflow definition.",
    },
  },
  {
    question: "How are the teams structured?",
    answers: {
      [CHOREOGRAPHY]: "Each service team wants full autonomy, with no shared coordinator to maintain together.",
      [ORCHESTRATION]: "One team (or a platform team) already owns the end-to-end business process.",
    },
    examples: {
      [CHOREOGRAPHY]:
        "Separate Inventory and Payment teams, each releasing on its own schedule and owning only its own handlers.",
      [ORCHESTRATION]:
        "A checkout team responsible for the whole purchase flow, which owns an OrderSagaOrchestrator service.",
    },
  },
];

export const RENOVATION: AnalogyItem[] = [
  {
    analogy:
      "A small garage renovation with three contractors gets away with each one watching for the previous one to finish and then starting their own part",
    stands_for: "choreography, for a saga with few steps",
  },
  {
    analogy: "Everyone can keep the whole plan in their head",
    stands_for: "a simple flow stays understandable without a coordinator",
  },
  {
    analogy:
      "A large multi-trade building project (electrical, plumbing, structural, inspections, with delays and rescheduling)",
    stands_for: "a long saga with many failure, retry and branching paths",
  },
  {
    analogy: "needs a general contractor explicitly coordinating everyone",
    stands_for: "orchestration, making the workflow explicit and inspectable",
  },
];

export const PACKAGE_TRIP: AnalogyItem[] = [
  {
    analogy: "You book a flight and a hotel as a package, and the flight gets reserved",
    stands_for: "an earlier step that committed its own local transaction",
  },
  {
    analogy: "Then the hotel booking fails because the card is declined",
    stands_for: "a later step failing permanently",
  },
  {
    analogy: "The airline is a completely separate company with its own system, so there’s nothing to roll back",
    stands_for: "a separate service with its own database; no transaction spans both",
  },
  {
    analogy: "You call the airline and cancel the flight",
    stands_for: "the compensating transaction",
  },
  {
    analogy: "The cancellation leaves a trace, a cancelled-booking record and a refund entry, instead of looking as if you never booked",
    stands_for: "compensation is a new forward action, not an erase",
  },
];

export const RELEASE_SQL = `
-- Release reservation r-9: a conditional update
UPDATE reservations
SET status = 'RELEASED'
WHERE id = 'r-9' AND status = 'RESERVED';
-- 0 rows updated: it was already done, so report success`;

export const CONNECTIONS: Term[] = [
  {
    term: "Distributed transactions",
    detail: (
      <>
        Why local transactions don’t span services, two-phase commit and why sagas replace it, and the general
        taxonomy of failures a step can hit. See{" "}
        <Link href="/concepts/distributed-transactions/" className="underline underline-offset-4 hover:text-flow-primary">
          Distributed Transactions
        </Link>
        .
      </>
    ),
  },
  {
    term: "Outbox and inbox patterns",
    detail:
      "How each saga step publishes its event (and the orchestrator its next command) without a dual write, so a step can’t commit locally and fail to tell the next one.",
  },
  {
    term: "Claiming and leases",
    detail:
      "The timeout scanner is a claimed work queue: the rules for safely claiming rows under a lease apply to it.",
  },
  {
    term: "Sharding",
    detail:
      "Sagas are also the answer inside one application once its database is sharded, because a transaction can no longer span two shards.",
  },
  {
    term: "Idempotency",
    detail: "What idempotency means in general, and how to design every participant and compensation for it.",
  },
  {
    term: "Async transaction confirmation",
    detail:
      "How a saga’s final status reaches the client: polling, a WebSocket or SSE push, or a push notification.",
  },
  {
    term: "Monolith vs microservices",
    detail: "What “service” means here: each step belongs to a different service, with its own database.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    A saga replaces one cross-service ACID transaction with a <strong>chain of local transactions</strong>, each
    paired with a compensating action that runs, in reverse order, if a later step fails.
  </>,
  <>
    Compensation is <strong>not rollback</strong>: it is a new business action that cancels a committed one, and the
    intermediate state was visible to everyone while it existed.
  </>,
  <>
    Put cheap, undoable steps before the <strong>pivot</strong> and retriable ones after it, so a warehouse outage is
    retried rather than refunded.
  </>,
  <>
    A <strong>timeout is not a failure</strong>. Retry with the same idempotency key, ask for the status, or park the
    saga for reconciliation; never compensate on a guess.
  </>,
  <>
    Keep saga state in a database and commit each transition with its next command (an outbox), so a crashed
    orchestrator resumes where it stopped.
  </>,
  <>
    Every step and every compensation must be <strong>idempotent</strong>, treat “nothing to undo” as success, and
    cope with arriving before the action it undoes.
  </>,
  <>
    Choreography suits a few steps with simple reactions; once a saga grows past 3–4 steps or several failure paths,
    orchestration makes the workflow explicit.
  </>,
];
