/** Text and data for the distributed transactions page, kept apart from its layout in page.tsx. */
import Link from "next/link";
import { Ban, Building2, Database, HardDrive, Layers, Link2, Lock, Plug, Unplug } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import type { FailureKind } from "@/components/sims/distributed-transactions/failure-kinds";

const LINK = "underline underline-offset-4 hover:text-flow-primary";

export type Chapter = {
  number: number;
  title: string;
  /** How much of the topic this page covers: in full, or its essentials. */
  coverage: string;
  /** In-page anchor; set once the chapter's sections are on the page. */
  href?: string;
  /** A concept page with the full treatment, when one is published. */
  deepDive?: { title: string; href: string };
};

export const CHAPTERS: Chapter[] = [
  { number: 1, title: "Understanding distributed transactions", coverage: "In full", href: "#chapter-1" },
  { number: 2, title: "Two-Phase Commit (2PC)", coverage: "In full", href: "#chapter-2" },
  {
    number: 3,
    title: "Saga pattern",
    coverage: "Essentials",
    deepDive: { title: "Saga Pattern", href: "/concepts/saga-pattern/" },
  },
  { number: 4, title: "Idempotency", coverage: "Essentials" },
  { number: 5, title: "Transactional Inbox", coverage: "Essentials" },
  { number: 6, title: "Transactional Outbox", coverage: "Essentials + full lifecycle" },
  { number: 7, title: "Concurrency control, claiming and leases", coverage: "In full" },
  { number: 8, title: "How to decide", coverage: "Decision checklists" },
];

/** The running example's services, each owning its own PostgreSQL database. */
export const SERVICES = ["Order Service", "Payment Service", "Inventory Service", "Shipping Service"] as const;

// ── Chapter 1 ────────────────────────────────────────────────────────────────

export const TRANSFER_SQL = `
BEGIN;
  UPDATE accounts SET balance = balance - 500 WHERE id = 'A';
  UPDATE accounts SET balance = balance + 500 WHERE id = 'B';
COMMIT;   -- both happen, or (on ROLLBACK / crash) neither does
`;

export const BOUNDARY: FlowStep[] = [
  { label: "HTTP call", detail: "before BEGIN: not protected", tone: "side" },
  { label: "BEGIN", tone: "primary" },
  { label: "Debit A", detail: "inside: ACID", tone: "primary" },
  { label: "Credit B", detail: "inside: ACID", tone: "primary" },
  { label: "COMMIT", tone: "success" },
  { label: "Kafka send", detail: "after COMMIT: not protected", tone: "side" },
];

export const ACID_ROWS: DataTableRow[] = [
  {
    key: "a",
    cells: [
      "Atomicity",
      "All writes of the transaction happen, or none do",
      "Undo information + a single durable commit record (the write-ahead log)",
    ],
  },
  {
    key: "c",
    cells: [
      "Consistency",
      "The transaction moves the data from one valid state to another: constraints, foreign keys, invariants hold",
      <>
        Constraints enforced at commit, plus <em>your</em> application logic
      </>,
    ],
  },
  {
    key: "i",
    cells: [
      "Isolation",
      "Concurrent transactions don’t see each other’s half-done work (to the degree the isolation level promises)",
      "Locks and/or MVCC snapshots",
    ],
  },
  {
    key: "d",
    cells: [
      "Durability",
      <>
        Once <code>COMMIT</code> returns, the change survives a crash
      </>,
      <>
        <code>fsync</code> of the WAL before acknowledging the commit
      </>,
    ],
  },
];

export const TRAVEL_AGENT: AnalogyItem[] = [
  {
    analogy: "Booking a holiday at a single travel agent who sells flight + hotel as one package",
    stands_for: "a local transaction: one resource manager",
  },
  { analogy: "If the hotel is full, the agent simply doesn’t issue the flight ticket", stands_for: "rollback" },
  {
    analogy: "Booking the flight on the airline’s site and the hotel on the hotel’s site",
    stands_for: "a distributed transaction: independent resource managers",
  },
  {
    analogy:
      "If the hotel booking fails after the flight is ticketed, you can’t “un-happen” the ticket: you have to cancel it, possibly paying a fee",
    stands_for: "compensation, as in the saga pattern",
  },
];

export const TRANSACTIONAL_CODE = `
@Transactional
fun placeOrder(cmd):
    orderRepo.save(order)                  // ✅ inside the orders-DB transaction
    paymentClient.charge(order)            // ❌ an HTTP call: Payment Service commits in ITS DB, now
    inventoryClient.reserve(order)         // ❌ same
    kafka.send("OrderPlaced", order)       // ❌ Kafka is not enrolled either
    // if this method now throws, the order row rolls back...
    // ...but the charge and the reservation have already happened elsewhere
`;

export const WHEN_IT_THROWS: FlowStep[] = [
  { label: "placeOrder throws", tone: "failure" },
  { label: "Order row", detail: "rolled back", tone: "success" },
  { label: "Charge", detail: "committed in payments DB", tone: "failure" },
  { label: "Reservation", detail: "committed in inventory DB", tone: "failure" },
];

type Survival = { label: string; tone: "failure" | "side" | "success" };

function SurvivalBadge({ label, tone }: Survival) {
  const cls = { failure: "text-flow-failure", side: "text-flow-side", success: "text-flow-success" }[tone];
  return <strong className={cls}>{label}</strong>;
}

export const ACROSS_SERVICES_ROWS: DataTableRow[] = [
  {
    key: "a",
    cells: [
      "Atomicity",
      "Guaranteed by the engine",
      <>
        <SurvivalBadge label="Lost." tone="failure" /> Each service commits independently. Rebuilt{" "}
        <em>semantically</em> with compensations (saga), or <em>technically</em> with 2PC (rarely used between
        services).
      </>,
    ],
  },
  {
    key: "c",
    cells: [
      "Consistency",
      "Constraints enforced at commit",
      <>
        <SurvivalBadge label="Per service only." tone="side" /> Cross-service invariants (“every paid order has reserved
        stock”) become <em>eventually</em> true, not always true.
      </>,
    ],
  },
  {
    key: "i",
    cells: [
      "Isolation",
      "Other transactions can’t see half-done work",
      <>
        <SurvivalBadge label="Lost." tone="failure" /> Other requests <em>can</em> see an order that is{" "}
        <code>PENDING</code> while payment runs. Must be designed for (semantic locks, pending states).
      </>,
    ],
  },
  {
    key: "d",
    cells: [
      "Durability",
      <>
        <code>fsync</code> before commit returns
      </>,
      <>
        <SurvivalBadge label="Kept per service," tone="success" /> but “the overall business operation is durable” now
        depends on not losing the <em>messages</em> between services (the transactional outbox).
      </>,
    ],
  },
];

export const CONVERGE_COMPLETED: FlowStep[] = [
  { label: "Order exists", detail: "payment not run yet", tone: "primary" },
  { label: "Payment succeeded", detail: "stock not confirmed yet", tone: "primary" },
  { label: "Completed", detail: "paid, stock deducted", tone: "success" },
];

export const CONVERGE_CANCELLED: FlowStep[] = [
  { label: "Order exists", detail: "a later step fails", tone: "primary" },
  { label: "Compensations run", tone: "side" },
  { label: "Cancelled", detail: "refunded, stock released", tone: "failure" },
];

export const CONVERGENCE_MACHINERY: Term[] = [
  { term: "Outbox", detail: "The messages that drive convergence are never lost." },
  { term: "Inbox / idempotency", detail: "Redelivered messages don’t overshoot." },
  {
    term: "Saga",
    detail: (
      <>
        A failure partway through converges to a clean “cancelled” state rather than staying half-done. Full treatment
        on the{" "}
        <Link href="/concepts/saga-pattern/" className={LINK}>
          Saga Pattern
        </Link>{" "}
        page.
      </>
    ),
  },
  {
    term: "Claiming and leases",
    detail: "Background workers driving all of the above don’t trip over each other or stall forever.",
  },
];

export const FAILURE_KINDS: FailureKind[] = [
  {
    key: "business",
    short: "Business “no”",
    name: "Transaction (business) failure",
    example: "Payment declined: insufficient funds. Stock check finds 0 left.",
    realities: ["The remote side ran, decided “no”, and said so."],
    callerSees: "DECLINED: insufficient funds",
    callerKnows: <strong>Exactly what happened.</strong>,
    action: (
      <>
        <strong>Compensate</strong> earlier steps. Retrying won’t help.
      </>
    ),
    tone: "failure",
  },
  {
    key: "service",
    short: "Service crash",
    name: "Service failure",
    example: "Payment Service pod crashes mid-request.",
    realities: ["It crashed before commit: nothing happened.", "It crashed after commit: the charge happened."],
    callerSees: "an error, or no reply",
    callerKnows: "Depends when it crashed, and the caller usually can’t tell which.",
    action: (
      <>
        <strong>Retry</strong> (idempotently) once it’s back.
      </>
    ),
    tone: "primary",
  },
  {
    key: "network",
    short: "Network",
    name: "Network failure",
    example: "Request packet dropped; or response packet dropped.",
    realities: ["The request was lost: nothing happened.", "The response was lost: it happened."],
    callerSees: "no reply",
    callerKnows: <strong>The two cases are identical from the caller’s side.</strong>,
    action: (
      <>
        <strong>Retry with the same idempotency key.</strong>
      </>
    ),
    tone: "primary",
  },
  {
    key: "ambiguous",
    short: "Timeout",
    name: "Ambiguous outcome",
    example: "The call times out after 5 s.",
    realities: ["The operation failed.", "The operation succeeded.", "The operation is still running."],
    callerSees: "timeout after 5 s",
    callerKnows: <strong>Nothing.</strong>,
    action: (
      <>
        <strong>Never assume failure.</strong> Query status, retry idempotently, or reconcile.
      </>
    ),
    tone: "side",
  },
];

export const CHEQUE: AnalogyItem[] = [
  { analogy: "You post a cheque by ordinary mail", stands_for: "the request" },
  { analogy: "and never hear back", stands_for: "timeout" },
  { analogy: "Maybe it was lost in the post", stands_for: "request lost" },
  { analogy: "maybe it was cashed and the receipt was lost", stands_for: "response lost" },
  { analogy: "maybe it’s sitting in someone’s in-tray", stands_for: "still processing" },
  { analogy: "Writing a second cheque risks paying twice", stands_for: "naive retry" },
  {
    analogy: "Assuming it was never cashed and cancelling the purchase risks paying for nothing",
    stands_for: "treat timeout as failure",
  },
  {
    analogy: "The sane move is to phone the bank and ask whether cheque #1234 cleared",
    stands_for: "status query by idempotency key",
  },
];

// ── Chapter 2 ────────────────────────────────────────────────────────────────

export type IconCard = { icon: LucideIcon; title: string; body: React.ReactNode };

export const PREPARED_HOLDS: IconCard[] = [
  {
    icon: Lock,
    title: "Row locks",
    body: "On everything T wrote. Other transactions trying to touch those rows block.",
  },
  {
    icon: HardDrive,
    title: "Log and storage",
    body: (
      <>
        For the prepared transaction. In PostgreSQL, a prepared transaction also pins the oldest visible transaction
        ID, so <code>VACUUM</code> can’t clean dead rows behind it and tables bloat.
      </>
    ),
  },
  {
    icon: Plug,
    title: "A connection / transaction slot",
    body: (
      <>
        PostgreSQL caps them with <code>max_prepared_transactions</code>: default <code>0</code>, i.e. 2PC is disabled
        until you turn it on.
      </>
    ),
  },
];

export const RECOVERY_RULES: React.ReactNode[] = [
  <>
    The coordinator <strong>must durably log its decision before announcing it</strong>, and must replay that log on
    restart.
  </>,
  <>
    Participants <strong>must durably log the prepare record before voting YES</strong>, and on restart must come back{" "}
    <em>still prepared</em>, asking the coordinator for the outcome.
  </>,
  <>
    A common optimisation, <strong>presumed abort</strong>: if the coordinator has no record of T after a restart, the
    answer is ABORT, so it only needs to log commits.
  </>,
];

export const PG_RECOVERY_SQL = `
-- find prepared transactions nobody has decided on
SELECT gid, prepared, owner, database FROM pg_prepared_xacts;

-- then settle each one by hand
COMMIT PREPARED 'T';     -- or
ROLLBACK PREPARED 'T';
`;

export const PARTICIPANT_FAILURE_ROWS: DataTableRow[] = [
  {
    key: "before",
    cells: ["Before voting", "Coordinator times out waiting for the vote → decides ABORT → everyone rolls back."],
  },
  {
    key: "after-yes",
    cells: [
      "After voting YES, before the decision arrives",
      "On restart it finds its prepare record, is still in doubt, and asks the coordinator. The coordinator keeps retrying COMMIT until it gets an ACK.",
    ],
  },
  {
    key: "after-commit",
    cells: ["After receiving COMMIT", "On restart it re-applies the commit from its log. Commit must be idempotent."],
  },
];

export const WEDDING: AnalogyItem[] = [
  { analogy: "The officiant", stands_for: "coordinator" },
  { analogy: "asks each partner “Do you take…?”", stands_for: "PREPARE" },
  { analogy: "Each says “I do”", stands_for: "VOTE YES" },
  { analogy: "and from that moment can’t simply walk out", stands_for: "can’t unilaterally abort" },
  { analogy: "but isn’t yet married either", stands_for: "can’t unilaterally commit" },
  { analogy: "The officiant pronounces them married", stands_for: "writes and broadcasts COMMIT" },
  {
    analogy: "If the officiant faints after both said “I do” but before the pronouncement",
    stands_for: "coordinator crash in the in-doubt window",
  },
  { analogy: "the couple stands frozen at the altar", stands_for: "blocked, holding locks" },
  { analogy: "and so does every guest waiting to use the venue", stands_for: "other transactions blocked on those rows" },
  { analogy: "until the officiant recovers", stands_for: "the coordinator restarts and replays its log" },
];

export const WHY_NOT: IconCard[] = [
  {
    icon: Lock,
    title: "Locks held across network round trips",
    body: "Hot rows (a popular SKU’s stock) stay locked for the duration of the slowest participant’s vote, killing throughput.",
  },
  {
    icon: Unplug,
    title: "Blocking on coordinator failure",
    body: "Turns one crashed process into locked rows in several teams’ databases.",
  },
  {
    icon: Link2,
    title: "Tight coupling",
    body: "Every service must expose an XA-style prepare/commit interface and trust a shared coordinator: the opposite of independently deployable services.",
  },
  {
    icon: Ban,
    title: "Unsupported where it matters",
    body: "Kafka does not participate in XA; most HTTP APIs and SaaS providers (payment gateways, email providers) have no prepare phase at all. You can’t ask Stripe to “prepare” a charge and hold it in doubt.",
  },
];

export const STILL_APPROPRIATE: IconCard[] = [
  {
    icon: Database,
    title: "Several databases inside one boundary",
    body: "Within one trust and operations boundary, with low latency between them and modest throughput: e.g. one application writing to two databases it owns, with a JTA manager like Atomikos or Narayana.",
  },
  {
    icon: Layers,
    title: "Inside a distributed database",
    body: "Spanner, CockroachDB, YugabyteDB and Vitess all run 2PC internally for cross-shard transactions, but replicate the coordinator’s state with Paxos/Raft, which removes the single-coordinator blocking problem. You get atomicity without operating the protocol yourself.",
  },
  {
    icon: Building2,
    title: "Legacy enterprise integration",
    body: "Where XA between a database and a JMS broker is already established and throughput needs are low.",
  },
];

export const LOCAL = "Local DB transaction";
export const XA = "2PC / XA";
export const SAGA = "Application-level orchestration (saga)";

export const COMPARISON_ROWS: DecisionRow[] = [
  {
    question: "What does the work need to span?",
    answers: { [LOCAL]: "One database.", [XA]: "Several XA-capable resources.", [SAGA]: "Any services, any APIs." },
    examples: {
      [LOCAL]: "Transferring ₹500 from account A to account B, both rows in one ledger database.",
      [XA]: "One application writing an order to its orders database and an invoice to a second database it also owns, through Atomikos.",
      [SAGA]: "A checkout across Order, Inventory, Payment and Shipping services, each with its own PostgreSQL.",
    },
  },
  {
    question: "What kind of atomicity do you need?",
    answers: {
      [LOCAL]: "Real, by the engine.",
      [XA]: "Real, by protocol.",
      [SAGA]: "Semantic is enough: undone with compensating actions.",
    },
    examples: {
      [LOCAL]: "The database crashes between the debit and the credit: after recovery, neither update is there.",
      [XA]: "The order and the invoice land in both databases together, or in neither.",
      [SAGA]: "The card is declined: the stock reservation is released and order 42 moves to CANCELLED.",
    },
  },
  {
    question: "May other requests see half-done work?",
    answers: {
      [LOCAL]: "No: isolation.",
      [XA]: "No: locks are held until phase 2.",
      [SAGA]: "Yes: intermediate states are visible, and designed for.",
    },
    examples: {
      [LOCAL]: "A report summing balances never sees A debited before B is credited.",
      [XA]: "A second write to the order’s rows waits until the coordinator’s decision arrives.",
      [SAGA]: "The customer’s app shows order 42 as PENDING while payment runs.",
    },
  },
  {
    question: "How long may locks be held?",
    answers: {
      [LOCAL]: "Milliseconds, in one database.",
      [XA]: "Across all participants until the decision.",
      [SAGA]: "Only within each local step.",
    },
    examples: {
      [LOCAL]: "Two ledger rows, locked for one BEGIN … COMMIT.",
      [XA]: "A popular SKU’s stock row stays locked until the slowest participant has voted and the decision arrives.",
      [SAGA]: "Inventory locks the SKU’s row only for its own reserve-stock transaction, then lets go.",
    },
  },
  {
    question: "What happens if the coordinator crashes?",
    answers: {
      [LOCAL]: "Not applicable: there is no coordinator.",
      [XA]: "Participants block.",
      [SAGA]: "Saga state is persisted; it resumes after restart.",
    },
    examples: {
      [LOCAL]: "Nothing coordinates a transfer inside one database; the engine alone commits or rolls it back.",
      [XA]: "The JTA manager dies after collecting YES votes: rows in both databases stay locked until it restarts and replays its log.",
      [SAGA]: "The orchestrator restarts, loads the saga row at PAYMENT_PENDING and re-sends ChargePayment with the same key.",
    },
  },
  {
    question: "Must Kafka or third-party HTTP APIs take part?",
    answers: {
      [LOCAL]: "Not applicable: they’re outside any local transaction.",
      [XA]: "Can’t: they don’t speak XA.",
      [SAGA]: "Yes, they work.",
    },
    examples: {
      [LOCAL]: "A Kafka message sent after COMMIT is outside the transaction boundary.",
      [XA]: "There is no way to ask Stripe to “prepare” a charge and hold it in doubt.",
      [SAGA]: "The payment step calls the gateway’s charge API; its compensation calls the refund API.",
    },
  },
  {
    question: "Where does it typically fit?",
    answers: {
      [LOCAL]: "Everything inside one service.",
      [XA]: "Within one system you fully own.",
      [SAGA]: "Cross-service business workflows.",
    },
    examples: {
      [LOCAL]: "Inventory Service decrementing stock and inserting its reservation row together.",
      [XA]: "A legacy system where XA between a database and a JMS broker is already established.",
      [SAGA]: "E-commerce checkout spanning several teams’ services.",
    },
  },
];
