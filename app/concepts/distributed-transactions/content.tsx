/** Text and data for the distributed transactions page, kept apart from its layout in page.tsx. */
import Link from "@/components/navigation-link";
import {
  Ban,
  Building2,
  Clock,
  Database,
  Eye,
  HardDrive,
  Layers,
  Link2,
  Lock,
  Plug,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Send,
  Skull,
  Undo2,
  Unplug,
  Workflow,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";
import type { FailureKind } from "@/components/sims/distributed-transactions/failure-kinds";
import type { Pitfall } from "@/components/concept/pitfall-list";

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
    href: "#chapter-3",
    deepDive: { title: "Saga Pattern", href: "/concepts/saga-pattern/" },
  },
  {
    number: 4,
    title: "Idempotency",
    coverage: "Essentials",
    href: "#chapter-4",
    deepDive: { title: "Idempotency", href: "/concepts/idempotency/" },
  },
  { number: 5, title: "Transactional Inbox", coverage: "Essentials", href: "#chapter-5" },
  { number: 6, title: "Transactional Outbox", coverage: "Essentials + full lifecycle", href: "#chapter-6" },
  { number: 7, title: "Concurrency control, claiming and leases", coverage: "In full", href: "#chapter-7" },
  { number: 8, title: "How to decide", coverage: "Decision checklists", href: "#chapter-8" },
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
  { label: "Order row", detail: "rolled back", tone: "failure" },
  { label: "Charge", detail: "committed in payments DB", tone: "side" },
  { label: "Reservation", detail: "committed in inventory DB", tone: "side" },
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

// ── Chapter 3: Saga essentials ───────────────────────────────────────────────

export const SAGA_FORWARD: FlowStep[] = [
  { label: "T1 Create order", detail: "commits locally", tone: "primary" },
  { label: "T2 Reserve stock", detail: "commits locally", tone: "primary" },
  { label: "T3 Charge payment", detail: "fails", tone: "failure" },
];

export const SAGA_COMPENSATE: FlowStep[] = [
  { label: "C2 Release stock", detail: "compensates T2", tone: "side" },
  { label: "C1 Cancel order", detail: "compensates T1", tone: "side" },
  { label: "Order CANCELLED", tone: "failure" },
];

export const SAGA_ESSENTIALS: IconCard[] = [
  {
    icon: Undo2,
    title: "Compensation is not rollback",
    body: (
      <>
        A rollback erases; a compensation is a <em>new</em>, forward business action that semantically cancels the old
        one: a refund, not an un-charge; <code>CANCELLED</code>, not a deleted row. Other services may already have seen
        and acted on the intermediate state (an email went out), and the compensation must cope with that.
      </>
    ),
  },
  {
    icon: Eye,
    title: "No isolation",
    body: (
      <>
        While a saga runs, other requests see <code>PENDING</code> orders and reserved stock. Pending states (
        <em>semantic locks</em>) are how you design for that.
      </>
    ),
  },
  {
    icon: Workflow,
    title: "Orchestration vs choreography",
    body: "A central orchestrator drives the steps explicitly and keeps durable saga state, or each service reacts to the others’ events. Orchestration wins as soon as there are several steps or several failure paths.",
  },
  {
    icon: RefreshCw,
    title: "Compensations can fail too",
    body: "And they get delivered more than once. They must be retryable and idempotent, and there must be an escalation path (a reconciliation job, a manual-review queue) for the ones that still fail.",
  },
  {
    icon: ScrollText,
    title: "Saga state must be durable",
    body: (
      <>
        An orchestrator that keeps its progress only in memory, or a choreography that relies on events alone with no
        record of where each saga is, can leave an order stuck in <code>PENDING</code> forever after a crash or a lost
        event, with nothing to notice.
      </>
    ),
  },
];

export const SAGA_FAILURE_ROWS: DataTableRow[] = [
  {
    key: "transient",
    cells: ["Transient", "Timeout, 503, broker unavailable", <strong key="a">Retry</strong>],
  },
  {
    key: "permanent",
    cells: ["Permanent (business)", "Card declined, out of stock", <strong key="a">Compensate</strong>],
  },
  {
    key: "ambiguous",
    cells: [
      "Ambiguous",
      "The outcome is unknown",
      <>
        <strong>Find out</strong>: query status, retry idempotently, or reconcile. Never “assume failed and compensate”.
      </>,
    ],
  },
];

// ── Chapter 4: Idempotency essentials ────────────────────────────────────────

export const DEDUP_LEVELS: IconCard[] = [
  {
    icon: ScrollText,
    title: "Message-level",
    body: (
      <>
        “Have I processed <strong>event <code>e-77</code></strong> before?” This is the inbox table, keyed by event ID.
      </>
    ),
  },
  {
    icon: Lock,
    title: "Business-level",
    body: (
      <>
        “Has <strong>order 42</strong> already been charged?” This is a unique constraint on the business key.
      </>
    ),
  },
];

export const CHECK_THEN_INSERT_ROWS: DataTableRow[] = [
  { key: "1", cells: ["1", <code key="a">SELECT … order 42</code>, "—"] },
  { key: "2", cells: ["2", "→ not found", <code key="b">SELECT … order 42</code>] },
  { key: "3", cells: ["3", <code key="a">INSERT charge</code>, "→ not found"] },
  {
    key: "4",
    cells: [
      "4",
      "✅ committed",
      <>
        <code>INSERT charge</code> <strong className="text-flow-failure">→ charged twice</strong>
      </>,
    ],
  },
];

export const ATOMIC_INSERT_ROWS: DataTableRow[] = [
  { key: "1", cells: ["1", <code key="a">INSERT … ON CONFLICT DO NOTHING</code>, "—"] },
  { key: "2", cells: ["2", "→ 1 row: do the work", <code key="b">INSERT … ON CONFLICT DO NOTHING</code>] },
  {
    key: "3",
    cells: [
      "3",
      "✅ committed",
      <>
        → 0 rows: <strong className="text-flow-success">already done, skip</strong>
      </>,
    ],
  },
];

export const EFFECTIVELY_ONCE: FlowStep[] = [
  { label: "At-least-once delivery", detail: "never lost, maybe twice", tone: "primary" },
  { label: "Idempotent effects", detail: "a repeat changes nothing", tone: "primary" },
  { label: "Effectively-once", tone: "success" },
];

// ── Chapter 5: Transactional inbox essentials ───────────────────────────────

export const INBOX_SQL = `
BEGIN;
  INSERT INTO inbox (event_id, event_type, received_at)
       VALUES ('e-77', 'OrderPlaced', now())
  ON CONFLICT (event_id) DO NOTHING;          -- 0 rows → duplicate → skip the work, just ack
  UPDATE stock SET reserved = reserved + 2 WHERE sku = 'SKU-1';   -- only if 1 row inserted
COMMIT;
-- only now: commit the Kafka offset
`;

export const INBOX_PAIRING_ROWS: DataTableRow[] = [
  {
    key: "record-then-work",
    cells: [
      "Record, then work, in two transactions",
      <>
        <strong className="text-flow-failure">Loses the work</strong>: a crash after the record leaves the event marked
        processed, so the redelivery is skipped.
      </>,
    ],
  },
  {
    key: "work-then-record",
    cells: [
      "Work, then record, in two transactions",
      <>
        <strong className="text-flow-failure">Double-applies it</strong>: a crash before the record means the
        redelivery runs the work again.
      </>,
    ],
  },
  {
    key: "together",
    cells: [
      "Record and work in one local transaction",
      <>
        <strong className="text-flow-success">Exactly the pairing that works</strong>: both persist, or neither.
      </>,
    ],
  },
];

// ── Chapter 6: Transactional outbox essentials ──────────────────────────────

export const PUBLISH_THEN_COMMIT: FlowStep[] = [
  { label: "Publish OrderPlaced", tone: "primary" },
  { label: "DB rolls back", tone: "failure" },
  { label: "Phantom event", detail: "for an order that doesn’t exist", tone: "failure" },
];

export const COMMIT_THEN_PUBLISH: FlowStep[] = [
  { label: "COMMIT order", tone: "success" },
  { label: "Crash in the gap", tone: "failure" },
  { label: "Lost event", detail: "nobody hears about the order", tone: "failure" },
];

export const OUTBOX_RULES: IconCard[] = [
  {
    icon: Send,
    title: "Mark PUBLISHED only after the broker acks",
    body: (
      <>
        Use <code>acks=all</code> for durability. The reverse order loses events.
      </>
    ),
  },
  {
    icon: Unplug,
    title: "Publish outside the DB transaction",
    body: "Holding row locks and a DB connection open across a network call to Kafka makes slow brokers hold up your database. The short claim transaction (Chapter 7) fixes that.",
  },
  {
    icon: RefreshCw,
    title: "Duplicates are by design",
    body: "The crash window between the Kafka ack and the PUBLISHED update, a publish whose ack was lost, and a stale publisher (Chapter 7) all re-publish. The outbox gives reliable at-least-once publication; consumers get effectively-once through the inbox. Kafka’s idempotent producer only dedups the producer’s own retries within a session, not a second publisher’s send.",
  },
];

export const POLLING_VS_CDC_ROWS: DataTableRow[] = [
  {
    key: "polling",
    cells: [
      "Polling publisher",
      "A scheduler queries the outbox table (every 500 ms here) and claims rows.",
      "Simple, and fine at moderate volume.",
    ],
  },
  {
    key: "cdc",
    cells: [
      "CDC (Debezium)",
      "Tails the PostgreSQL WAL and publishes each committed outbox row.",
      "Commit-ordered, near-real-time publication with no polling load, at the cost of running Kafka Connect.",
    ],
  },
];

// ── Chapter 7: Concurrency control and distributed claiming ─────────────────

export const FOR_UPDATE_SQL = `
BEGIN;
  SELECT * FROM outbox WHERE id = 7 FOR UPDATE;   -- take an exclusive row lock
  -- … do something with row 7 …
  UPDATE outbox SET status = 'PUBLISHED' WHERE id = 7;
COMMIT;                                            -- lock released here
`;

export const SKIP_LOCKED_SQL = `
SELECT id, payload FROM outbox
 WHERE status = 'PENDING'
 ORDER BY created_at
 LIMIT 100
 FOR UPDATE SKIP LOCKED;
`;

export const SKIP_LOCKED_SUPPORT_ROWS: DataTableRow[] = [
  {
    key: "pg",
    cells: ["PostgreSQL 9.5+", <code key="a">FOR UPDATE SKIP LOCKED</code>, "Row-level; works with LIMIT and ORDER BY; can sit in a subquery of an UPDATE"],
  },
  {
    key: "mysql",
    cells: [
      "MySQL 8.0+ (InnoDB)",
      <code key="a">FOR UPDATE SKIP LOCKED</code>,
      "Needs a usable index on the WHERE, or InnoDB locks (and skips) far more rows than intended",
    ],
  },
  { key: "oracle", cells: ["Oracle", <code key="a">FOR UPDATE SKIP LOCKED</code>, "Long supported; ROWNUM / FETCH FIRST interaction needs care"] },
  { key: "mssql", cells: ["SQL Server", <code key="a">WITH (UPDLOCK, READPAST)</code>, "Table hints: same idea, different spelling"] },
];

export const CLERKS: AnalogyItem[] = [
  { analogy: "A pile of job folders on a counter", stands_for: "the outbox table" },
  { analogy: "Without the rule, every clerk reaches for the top folder", stands_for: "same first rows" },
  {
    analogy: "and if someone’s already holding it, the next clerk stands and waits",
    stands_for: "blocking on the row lock",
  },
  {
    analogy: "With the rule, a clerk who sees a folder already in someone’s hand just takes the next free one",
    stands_for: "SKIP LOCKED: skip, don’t wait",
  },
  { analogy: "But a hand on the folder only lasts while it’s held", stands_for: "lock lives until commit" },
  {
    analogy: "Once the clerk puts it down to make a phone call, another clerk can grab it",
    stands_for: "commit, then publish",
  },
  { analogy: "unless the first one wrote “taken by Asha” on it first", stands_for: "update to PROCESSING" },
];

export const ATOMIC_CLAIM_SQL = `
-- one statement, one short transaction
UPDATE outbox
   SET status      = 'PROCESSING',
       claimed_by  = 'publisher-pod-3',
       claimed_at  = now(),
       lease_until = now() + interval '30 seconds',
       claim_token = claim_token + 1               -- fencing token, see below
 WHERE id IN (
        SELECT id FROM outbox
         WHERE (status = 'PENDING' AND next_attempt_at <= now())
            OR (status = 'PROCESSING' AND lease_until < now())   -- expired claims
         ORDER BY created_at
         LIMIT 100
         FOR UPDATE SKIP LOCKED)
RETURNING id, aggregate_id, payload, claim_token;
-- COMMIT → row locks released, but status=PROCESSING keeps other publishers off these rows
`;

export const AFTER_CLAIM_CODE = `
for row in claimed:
    kafka.send(key = row.aggregateId, value = row.payload).get()   // wait for broker ack
    UPDATE outbox SET status = 'PUBLISHED', published_at = now()
     WHERE id = row.id AND claimed_by = 'publisher-pod-3' AND claim_token = row.claimToken
    -- 0 rows updated → we lost the claim (lease expired, someone else took it): log it, move on
`;

export const CLAIM_STEPS: FlowStep[] = [
  { label: "Select", detail: "eligible rows", tone: "primary" },
  { label: "Lock", detail: "skipping rows others hold", tone: "primary" },
  { label: "Update", detail: "to PROCESSING", tone: "primary" },
  { label: "Record ownership", detail: "claimed_by, lease, token", tone: "primary" },
  { label: "Commit", detail: "milliseconds", tone: "success" },
  { label: "Publish", detail: "afterwards, outside the txn", tone: "side" },
];

export const LEASE_COLUMN_ROWS: DataTableRow[] = [
  { key: "by", cells: [<code key="c">claimed_by</code>, "Which instance holds the claim. For debugging, and for the ownership check on the final update."] },
  { key: "at", cells: [<code key="c">claimed_at</code>, "When it was claimed. For monitoring (“claims older than 5 min” = stuck publisher)."] },
  { key: "until", cells: [<code key="c">lease_until</code>, "Until when the claim is valid. After that, the row is eligible for anyone to re-claim."] },
  {
    key: "token",
    cells: [
      <code key="c">claim_token</code>,
      <>
        Incremented on every claim. A monotonically increasing <em>fencing token</em> that tells the current claim apart
        from stale ones.
      </>,
    ],
  },
];

export const LEASE_RULES: IconCard[] = [
  {
    icon: Skull,
    title: "Crash recovery",
    body: (
      <>
        If pod-3 dies, its rows’ <code>lease_until</code> passes, and the{" "}
        <code>OR (status = &apos;PROCESSING&apos; AND lease_until &lt; now())</code> clause in the claim query picks them
        up again. No coordinator and no manual intervention are needed.
      </>
    ),
  },
  {
    icon: Clock,
    title: "Choosing the lease length",
    body: "Comfortably longer than the worst normal processing time for a batch (publish + ack + status update). Too short, and slow-but-alive publishers lose claims they’re still working on, which causes duplicates. Too long, and a crashed publisher’s rows sit idle for that long.",
  },
  {
    icon: RotateCcw,
    title: "Renewal",
    body: (
      <>
        For long-running work, the holder periodically extends its lease (
        <code>UPDATE … SET lease_until = now() + 30s WHERE id = ? AND claimed_by = me AND claim_token = ?</code>). If the
        renewal updates 0 rows, the holder has lost the claim and should stop.
      </>
    ),
  },
  {
    icon: Database,
    title: "Use the database’s clock",
    body: (
      <>
        Compute <code>lease_until</code> and compare against it with <code>now()</code> on the DB server, never with each
        pod’s local clock. Pods with skewed clocks would otherwise disagree about whether a lease has expired.
      </>
    ),
  },
];

export const HOTEL: AnalogyItem[] = [
  { analogy: "A hotel room key card", stands_for: "the lease" },
  { analogy: "that stops working at checkout time", stands_for: "lease_until" },
  { analogy: "A guest is taken ill and never checks out", stands_for: "publisher crash" },
  {
    analogy: "but the room still frees up at noon and housekeeping can give it to someone else",
    stands_for: "expired-claim reclamation",
  },
  { analogy: "A guest staying longer extends at the desk", stands_for: "lease renewal" },
  { analogy: "A guest who dozed off past checkout", stands_for: "GC pause" },
  { analogy: "can still order room service on the phone", stands_for: "external side effect" },
  {
    analogy: "before discovering their card no longer opens the door",
    stands_for: "fenced out of the DB",
  },
  {
    analogy: "The kitchen has to check that order against the current booking, or two breakfasts get made",
    stands_for: "idempotency at the receiver",
  },
];

export const REDIS_LOCK_CODE = `
# acquire: only if the key doesn't exist, with a 30 s expiry
SET lock:outbox-publisher <uniqueValue> NX PX 30000

# release: a Lua script that deletes the key only if the value still matches
if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
end
return 0
`;

export const DB_NATIVE_LOCKS: Term[] = [
  {
    term: "Row claiming",
    detail:
      "SKIP LOCKED + status + lease, as above. The usual answer for work queues that live in the database anyway: the claim and the data are in the same transactional store, and the ownership check is a plain WHERE clause.",
  },
  {
    term: "Advisory locks",
    detail: (
      <>
        PostgreSQL <code>pg_try_advisory_lock(key)</code> / <code>pg_try_advisory_xact_lock(key)</code>: application-defined
        locks on arbitrary integers, not tied to any row. Useful for “only one instance runs the nightly reconciliation”
        (leader-per-job). A session-level advisory lock is released when the connection drops, so a crashed holder frees
        it automatically. Watch out for connection poolers (PgBouncer in transaction mode), which can break session-level
        locks.
      </>
    ),
  },
  {
    term: "A lock table / ShedLock-style scheduler locks",
    detail: (
      <>
        One row per job name with <code>locked_until</code> and <code>locked_by</code>, acquired by a conditional{" "}
        <code>UPDATE</code>. The same lease idea at job granularity, and what libraries like ShedLock implement for{" "}
        <code>@Scheduled</code> jobs.
      </>
    ),
  },
  {
    term: "Consensus-backed locks (ZooKeeper, etcd)",
    detail: "Suit leader election and correctness-critical locks, with real fencing tokens (zxid, revision).",
  },
];

// ── Chapter 8: How to decide ────────────────────────────────────────────────

export const CONSISTENCY_ROWS: DataTableRow[] = [
  { key: "a", cells: ["Atomicity", "✅ Real, all-or-nothing", "Semantic: compensations", "Semantic: compensations"] },
  {
    key: "i",
    cells: ["Isolation", "✅ Locks held until the decision", "❌ Intermediate states visible", "❌ Intermediate states visible"],
  },
  {
    key: "c",
    cells: [
      "Consistency model",
      "Strong, all-or-nothing",
      "Eventual",
      <>
        Eventual. <strong>Same model as choreography</strong>
      </>,
    ],
  },
  {
    key: "adds",
    cells: [
      "What the variant adds",
      "—",
      "Decoupling",
      "Control and visibility: durable saga state, timeouts, ordered compensations",
    ],
  },
];

export const CONSISTENCY_REFINEMENTS: React.ReactNode[] = [
  <>
    <strong>2PC isn’t automatically a single consistent snapshot across databases.</strong> Phase-2 COMMIT messages
    reach participants one after another. A plain MVCC read across both databases at that instant can see{" "}
    <code>orders</code> committed and <code>inventory</code> not yet. Writers and locking readers are blocked by the held
    locks, but there’s no global snapshot unless the system provides one (Spanner’s TrueTime, CockroachDB’s HLC
    timestamps).
  </>,
  <>
    <strong>Orchestration doesn’t make a saga more consistent.</strong> It makes <em>reaching</em> the consistent end
    state more reliable and observable. Every step still commits locally and is visible mid-flight.
  </>,
  <>
    <strong>“Eventual” is conditional.</strong> It holds only if messages aren’t lost (outbox), duplicates don’t
    overshoot (inbox / idempotency), and compensations eventually succeed (retries + escalation). Without those a saga
    ends up <em>permanently</em> inconsistent.
  </>,
];

export const VAULT_RELAY: AnalogyItem[] = [
  { analogy: "2PC is a bank vault that needs two keyholders: it is either open or shut, never half-open", stands_for: "atomicity" },
  { analogy: "and both keyholders must wait at the door until both turn their keys", stands_for: "locks held until the decision" },
  { analogy: "A saga is a relay race: each runner finishes their leg independently", stands_for: "local commit" },
  { analogy: "spectators can see the baton mid-race", stands_for: "no isolation" },
  {
    analogy: "and if a later runner falls, earlier legs can’t be un-run, only corrected afterwards",
    stands_for: "compensation",
  },
  { analogy: "Whether a coach shouts instructions to each runner", stands_for: "orchestrator" },
  { analogy: "or each runner just watches for the baton", stands_for: "choreography" },
  { analogy: "it’s the same race with the baton visibly in transit", stands_for: "the same eventual consistency" },
];

export const TWO_PC = "2PC / XA";
export const SAGA_OPTION = "Saga";

export const TWO_PC_OR_SAGA_ROWS: DecisionRow[] = [
  {
    question: "Do all participants support a prepare phase (XA or equivalent)?",
    answers: { [TWO_PC]: "Yes: all are databases / brokers you control.", [SAGA_OPTION]: "No: HTTP APIs, Kafka, third-party providers." },
    examples: {
      [TWO_PC]: "Two PostgreSQL databases in one billing app, via Narayana.",
      [SAGA_OPTION]: "Order Service → Kafka → a payment gateway that can only charge or refund.",
    },
  },
  {
    question: "Must intermediate states be invisible to others?",
    answers: { [TWO_PC]: "Yes: strict isolation required.", [SAGA_OPTION]: "No: a visible PENDING state is acceptable." },
    examples: {
      [TWO_PC]: "Moving money between two internal ledger DBs, where a half-moved balance must never be read.",
      [SAGA_OPTION]: "An order showing “processing payment” for a few seconds.",
    },
  },
  {
    question: "Who owns the participants?",
    answers: { [TWO_PC]: "One team, one deployment boundary.", [SAGA_OPTION]: "Different teams, independently deployed." },
    examples: {
      [TWO_PC]: "One monolith with two datasources.",
      [SAGA_OPTION]: "Separate Order, Payment and Inventory teams.",
    },
  },
  {
    question: "How long can locks be held?",
    answers: { [TWO_PC]: "Milliseconds; low contention.", [SAGA_OPTION]: "Must not hold locks across network calls." },
    examples: {
      [TWO_PC]: "A low-traffic back-office app.",
      [SAGA_OPTION]: "A flash sale hammering one SKU’s stock row.",
    },
  },
  {
    question: "Can the business express “undo” as an action?",
    answers: { [TWO_PC]: "No meaningful compensation exists.", [SAGA_OPTION]: "Yes: refund, release, cancel." },
    examples: {
      [TWO_PC]: "A transfer between two ledger databases you own: once the customer has seen the credit, a half-done move can’t be “un-sent”, so it must never happen half-way.",
      [SAGA_OPTION]: "Refund the card, release the reservation.",
    },
  },
  {
    question: "Is a distributed database available instead?",
    answers: { [TWO_PC]: "Let it do 2PC internally.", [SAGA_OPTION]: "Not applicable." },
    examples: {
      [TWO_PC]: "A cross-shard transaction in CockroachDB or Spanner.",
      [SAGA_OPTION]: "Not applicable: with a distributed database, the cross-shard transaction is the database’s job.",
    },
  },
];

export const PLAIN_FOR_UPDATE = "Plain FOR UPDATE (hold the txn during the work)";
export const SKIP_LOCKED_LEASE = "SKIP LOCKED + status + lease";
export const EXTERNAL_LOCK = "External lock (Redis / advisory / ZooKeeper)";

export const CLAIM_DECISION_ROWS: DecisionRow[] = [
  {
    question: "How many concurrent workers?",
    answers: {
      [PLAIN_FOR_UPDATE]: "One, or contention is negligible.",
      [SKIP_LOCKED_LEASE]: "Many instances draining one table in parallel.",
      [EXTERNAL_LOCK]: "Exactly one should run at all.",
    },
    examples: {
      [PLAIN_FOR_UPDATE]: "A single nightly job updating one config row.",
      [SKIP_LOCKED_LEASE]: "6 pods of Order Service, each running the outbox publisher.",
      [EXTERNAL_LOCK]: "A nightly settlement-reconciliation job.",
    },
  },
  {
    question: "Does the work involve slow network I/O?",
    answers: {
      [PLAIN_FOR_UPDATE]: "No: pure DB work, milliseconds.",
      [SKIP_LOCKED_LEASE]: "Yes: must not hold a DB transaction across it.",
      [EXTERNAL_LOCK]: "Varies.",
    },
    examples: {
      [PLAIN_FOR_UPDATE]: "Recomputing a cached total inside the DB.",
      [SKIP_LOCKED_LEASE]: "Publishing to Kafka, calling a payment gateway.",
      [EXTERNAL_LOCK]: "Generating a large report.",
    },
  },
  {
    question: "What if the worker crashes mid-work?",
    answers: {
      [PLAIN_FOR_UPDATE]: "The txn aborts and the lock is freed automatically: fine.",
      [SKIP_LOCKED_LEASE]: "Lease expiry lets another worker re-claim.",
      [EXTERNAL_LOCK]: "The lock’s TTL or session end frees it.",
    },
    examples: {
      [PLAIN_FOR_UPDATE]: "The nightly config job’s pod dies: its transaction rolls back and the row unlocks.",
      [SKIP_LOCKED_LEASE]: "A pod OOM-killed mid-batch.",
      [EXTERNAL_LOCK]: "The leader pod restarted by Kubernetes.",
    },
  },
  {
    question: "Is a duplicate execution harmful?",
    answers: {
      [PLAIN_FOR_UPDATE]: "Prevented: the work is inside the txn.",
      [SKIP_LOCKED_LEASE]: "Possible on stale workers: the receiver must be idempotent.",
      [EXTERNAL_LOCK]: "Possible with Redis; fence with ZooKeeper / etcd for correctness.",
    },
    examples: {
      [PLAIN_FOR_UPDATE]: "A second worker’s FOR UPDATE blocks on the same job row; once the first commits, it re-evaluates the row, finds it no longer PENDING, and moves on, so the work runs once.",
      [SKIP_LOCKED_LEASE]: "The consumer’s inbox dedups a re-published event.",
      [EXTERNAL_LOCK]: "A duplicate cache warm-up is fine; a duplicate payout is not → use etcd + fencing.",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>A transaction is atomic only within one resource.</strong> <code>@Transactional</code> covers one connection;
    HTTP calls and Kafka sends inside it are not covered.
  </>,
  <>
    <strong>A timeout is an unknown outcome, not a failure.</strong> Resolve it by asking or by retrying idempotently,
    never by assuming.
  </>,
  <>
    <strong>2PC gives real atomicity by holding locks and blocking on coordinator failure.</strong> That’s fine inside one
    system you own or a distributed database, and wrong between independent services.
  </>,
  <>
    <strong>Sagas trade atomicity and isolation for availability.</strong> Use compensations, durable saga state, and an
    escalation path for compensations that fail.
  </>,
  <>
    <strong>At-least-once + idempotency = effectively-once.</strong> Dedup at the message level (inbox) <em>and</em> the
    business level (unique constraints).
  </>,
  <>
    <strong>The outbox removes the dual write.</strong> Publish after commit, outside the transaction, mark published only
    after the broker ack, and expect duplicates.
  </>,
  <>
    <strong>Claim rows with SKIP LOCKED, but persist the claim.</strong> Locks die at commit; status +{" "}
    <code>claimed_by</code> + <code>lease_until</code> + fencing token survive it.
  </>,
  <>
    <strong>Leases bound how long a dead worker blocks progress. They can’t stop a paused worker’s external side
    effects.</strong> The receiver’s idempotency is the last line of defence.
  </>,
];

export const CONNECTIONS: Term[] = [
  {
    term: "Saga Pattern",
    detail: (
      <>
        The full treatment of Chapter 3: the complete order / payment / inventory example with success and failure paths,
        timeouts, failing compensations, saga state persistence and recovery. See{" "}
        <Link href="/concepts/saga-pattern/" className={LINK}>
          Saga Pattern
        </Link>
        .
      </>
    ),
  },
  {
    term: "CAP Theorem",
    detail: (
      <>
        The consistency models behind “eventually consistent”, and the three different meanings of “C”. See{" "}
        <Link href="/concepts/cap-theorem/" className={LINK}>
          CAP Theorem
        </Link>
        .
      </>
    ),
  },
  {
    term: "Sharding, partitioning and replication",
    detail: "Why cross-shard transactions push you into exactly these trade-offs even inside one application.",
  },
  {
    term: "ZooKeeper and distributed coordination",
    detail: "Consensus-backed locks and fencing tokens, which work because the protected resource checks the token.",
  },
  {
    term: "Write-ahead log",
    detail: "How a single database achieves atomicity and durability, and the log that CDC tails.",
  },
  {
    term: "Message queues vs pub/sub",
    detail: "The broker semantics behind at-least-once delivery.",
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Using an after-commit event listener as an outbox",
    consequence:
      "A @TransactionalEventListener in the AFTER_COMMIT phase keeps the event only in memory: if the process dies after the commit and before the listener publishes, or the publish fails, it is gone and nothing retries it. That is the dual write again, one step later. Write the event to an outbox table in the same transaction.",
  },
  {
    mistake: "Treating ChainedTransactionManager as a distributed transaction",
    consequence:
      "It commits its transaction managers one after another, so the first can commit and a later one fail, leaving a partial commit (it throws HeuristicCompletionException). Its own Javadoc says to use it only if you can tolerate or recover from that, and it has been deprecated since Spring Data Commons 2.5.",
  },
  {
    mistake: "Letting several publishers send outbox rows of the same aggregate in parallel",
    consequence:
      "Kafka keeps order per partition in the order sends arrive, so OrderPaid can overtake OrderPlaced when two workers race. Key by aggregate id and claim an aggregate’s rows in order, one worker at a time, or give events a version consumers can check.",
  },
  {
    mistake: "Committing the consumer offset before the work is done",
    consequence:
      "A crash after the commit loses the message for good. The plain Kafka consumer defaults enable.auto.commit to true, which commits on a later poll even if you handed the records to another thread; Spring for Apache Kafka turns it off (since 2.3) and commits after the listener returns. Commit only after the inbox row and the work have committed.",
  },
  {
    mistake: "Never pruning the outbox and inbox tables",
    consequence:
      "Published outbox rows pile up and the publisher’s polling query slows down. Delete or partition them away once published; keep inbox rows at least as long as a duplicate can still arrive (the broker’s retention and your longest redelivery), or a late duplicate is processed again.",
  },
];
