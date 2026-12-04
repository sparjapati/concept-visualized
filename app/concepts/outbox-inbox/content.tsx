/** Text and data for the outbox and inbox page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const CLERK_ANALOGY: AnalogyItem[] = [
  { analogy: "a clerk must record a sale in the ledger and hand the order slip to the courier", stands_for: "a database change plus a published event" },
  { analogy: "slip to the courier first, then the card is declined", stands_for: "publish, then roll back: a phantom event" },
  { analogy: "sale recorded, then the clerk collapses before reaching the courier", stands_for: "commit, then crash: a lost event" },
  { analogy: "instead, write the sale and a note in an out-tray, in the same ledger, in one stroke of the pen", stands_for: "the outbox: one database transaction" },
  { analogy: "a runner empties the out-tray whenever they pass", stands_for: "the relay" },
  { analogy: "the runner sometimes delivers a slip twice", stands_for: "at-least-once delivery" },
  { analogy: "so the courier keeps a list of slip numbers already accepted, and bins repeats", stands_for: "the inbox" },
];

export const DUAL_WRITE: DataTableRow[] = [
  row(
    "publish-first",
    <strong key="s">Publish, then commit</strong>,
    "The DB transaction rolls back after the message went out",
    <>
      <strong>Phantom event:</strong> the world believes in an order that doesn’t exist. Inventory reserved, email sent, nothing to ship
    </>,
  ),
  row(
    "commit-first",
    <strong key="s">Commit, then publish</strong>,
    "The process dies before publishing",
    <>
      <strong>Lost event:</strong> the order exists but nothing downstream hears of it. Silent, and usually discovered by a customer
    </>,
  ),
];

export const OUTBOX_SQL = `BEGIN;
  INSERT INTO orders (id, customer_id, total) VALUES (...);
  INSERT INTO outbox (id, aggregate_id, type, payload, created_at)
       VALUES (..., 'OrderPlaced', '{...}', now());
COMMIT;`;

export const RELAY_FLOW = `[ Service ] ──one txn──► [ orders table ]
                         [ outbox table ] ──► [ relay ] ──► [ broker ] ──► consumers`;

export const RELAY_KINDS: DataTableRow[] = [
  row("how", "How", <><code>SELECT … WHERE published_at IS NULL</code> on a timer</>, "Read the database’s replication log: Debezium on the Postgres WAL or MySQL binlog"),
  row("latency", "Latency", "The polling interval, typically 100 ms–1 s", "Near real time"),
  row("load", "Load", "Constant queries, even when idle", "None on the table"),
  row("ordering", "Ordering", "Whatever your query orders by", "Exactly the commit order"),
  row("complexity", "Complexity", "Trivial: a scheduled job", "A connector to deploy, configure and operate"),
  row("deletes", "Clean-up", "You mark and delete rows", "Rows can be deleted at once: the log already has them"),
];

export const INBOX_SQL = `BEGIN;
  INSERT INTO inbox (message_id) VALUES ('msg-abc')
    ON CONFLICT (message_id) DO NOTHING;      -- 1 row: new; 0 rows: seen before, skip the work
  UPDATE inventory SET reserved = reserved + 1 WHERE sku = 'X';
COMMIT;`;

export const INBOX_TABLE = `CREATE TABLE inbox (
    event_id     UUID PRIMARY KEY,          -- the dedup key: the producer's outbox row id
    event_type   VARCHAR(128) NOT NULL,
    source       VARCHAR(64)  NOT NULL,     -- producing service/topic, if ids are only unique per source
    received_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ               -- only needed with the status-based variant
);`;

export const CLAIM_VARIANTS: DataTableRow[] = [
  row("steps", "Steps", "One transaction: inbox row + business change", <>Txn 1: insert <code>RECEIVED</code>, ack Kafka. Txn 2: claim → <code>PROCESSING</code>. Work. Txn 3: mark <code>PROCESSED</code></>),
  row("atomic", "Dedup and effect atomic?", "Yes: one commit", "No: a crash between the work and “mark PROCESSED” leaves it unclear whether the work happened"),
  row("kafka", "Kafka coupling", "Offset held until processing finishes", "Acked once stored: the inbox becomes your own queue, with its own retries, not blocked by one slow message"),
  row("external", "Work outside the database (an API call)", "Doesn’t fit", "Fits, but the external call must itself be idempotent"),
  row("recovery", "Crash recovery", "Nothing to recover: it rolled back", <>Rows stuck in <code>PROCESSING</code> need a lease so another worker can reclaim them, and reclaimed work may run twice</>),
];

export const TOGETHER = `OUTBOX  →  the event is never LOST          (at-least-once out)
INBOX   →  the event is never APPLIED TWICE (dedup on the way in)
─────────────────────────────────────────────────────────────────
         =  effectively-once processing`;

export const OUTBOX_TABLE = `CREATE TABLE outbox (
    id            UUID PRIMARY KEY,
    aggregate_id  VARCHAR(64) NOT NULL,   -- becomes the partition key: per-aggregate ordering
    type          VARCHAR(128) NOT NULL,
    payload       JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at  TIMESTAMPTZ              -- NULL = not yet published
);

CREATE INDEX ON outbox (created_at) WHERE published_at IS NULL;   -- partial: stays tiny`;

export const LIFECYCLE = `PENDING ──claimed──► PROCESSING ──broker ack──► PUBLISHED ──► cleanup
   ▲                     │  │
   └──send failed────────┘  └──retries exhausted──► DEAD ──manual re-drive──► PENDING`;

export const METADATA: DataTableRow[] = [
  row("status", <code key="c">status</code>, <><code>PENDING</code> / <code>PROCESSING</code> / <code>PUBLISHED</code> / <code>DEAD</code></>),
  row("attempts", <code key="c">attempts, next_attempt_at</code>, <>Retry bookkeeping; the claim query takes only rows whose <code>next_attempt_at &lt;= now()</code></>),
  row("error", <code key="c">last_error</code>, <>The latest failure, for whoever investigates a <code>DEAD</code> row</>),
  row("claim", <code key="c">claimed_by, lease_until, claim_token</code>, "Multi-instance claiming and crash recovery"),
  row("published", <code key="c">published_at</code>, "When the broker acknowledged: cleanup and lag metrics"),
  row("trace", <code key="c">headers / trace_id</code>, "Copied into the Kafka record so a trace spans producer → consumer"),
];

export const SPRING_CODE = `@Service
class OrderService(
    private val orders: OrderRepository,
    private val outbox: OutboxRepository,
) {
    /** The whole point: the order and its event commit together, or not at all. */
    @Transactional
    fun place(order: Order): Order {
        val saved = orders.save(order)
        outbox.save(OutboxMessage(aggregateId = saved.id, type = "OrderPlaced", payload = saved.toEvent()))
        return saved
    }
}

@Component
class OutboxRelay(private val outbox: OutboxRepository, private val broker: MessagePublisher) {

    @Scheduled(fixedDelay = 500)
    @Transactional
    fun publishPending() {
        // SKIP LOCKED lets several instances drain the table without two grabbing the same row.
        outbox.findUnpublishedForUpdateSkipLocked(limit = 100).forEach { message ->
            broker.publish(topic = message.type, key = message.aggregateId, payload = message.payload)
            message.markPublished()   // dirty checking flushes at commit
        }
    }
}`;

export const CONSUMER_CODE = `@Component
class InventoryConsumer(private val inbox: InboxRepository, private val inventory: InventoryService) {

    @Transactional
    fun onOrderPlaced(messageId: String, event: OrderPlaced) {
        // The unique constraint on messageId does the deduplication.
        if (!inbox.recordIfNew(messageId)) return    // already processed: skip

        inventory.reserve(sku = event.sku, quantity = event.quantity)
    }
}`;

export const YES = "Use an outbox";
export const NO = "Publish directly";
export const NEED_ROWS: DecisionRow[] = [
  {
    question: "Does a lost event cause real damage?",
    answers: { [YES]: "Yes", [NO]: "No: it’s advisory" },
    examples: { [YES]: "An order placed but never sent to fulfilment", [NO]: "A “user viewed page” analytics ping" },
  },
  {
    question: "Does a phantom event cause real damage?",
    answers: { [YES]: "Yes", [NO]: "No" },
    examples: { [YES]: "Inventory reserved for a rolled-back order", [NO]: "A cache-warming hint" },
  },
  {
    question: "Is the publish inside a DB transaction that can still roll back?",
    answers: { [YES]: "Yes", [NO]: "No: the write already committed independently" },
    examples: { [YES]: "Anything in a @Transactional service method", [NO]: "A batch job publishing a summary afterwards" },
  },
  {
    question: "Can the consumer tolerate silent gaps?",
    answers: { [YES]: "No", [NO]: "Yes" },
    examples: { [YES]: "Payments, inventory, ledgers", [NO]: "Metrics, logs, recommendations" },
  },
];

export const POLLING = "Polling relay";
export const CDC = "CDC (Debezium)";
export const RELAY_ROWS: DecisionRow[] = [
  {
    question: "How much end-to-end latency is acceptable?",
    answers: { [POLLING]: "Hundreds of ms is fine", [CDC]: "Must be near real time" },
    examples: { [POLLING]: "An order confirmation email", [CDC]: "A trading or pricing feed" },
  },
  {
    question: "What’s the event volume?",
    answers: { [POLLING]: "Moderate", [CDC]: "Very high, or polling load shows on the DB" },
    examples: { [POLLING]: "A few hundred events a minute", [CDC]: "Tens of thousands a second" },
  },
  {
    question: "Do you want to operate a connector?",
    answers: { [POLLING]: "No: a @Scheduled job is it", [CDC]: "Yes, and you may already run one" },
    examples: { [POLLING]: "A small team", [CDC]: "An existing CDC pipeline feeding a warehouse" },
  },
  {
    question: "Is strict commit ordering required?",
    answers: { [POLLING]: "Per aggregate is enough", [CDC]: "Yes" },
    examples: { [POLLING]: "Per-order ordering via the partition key", [CDC]: "Rebuilding a downstream replica" },
  },
];

export const INBOX_YES = "Inbox table";
export const NATURAL = "Natural idempotency";
export const INBOX_ROWS: DecisionRow[] = [
  {
    question: "Is the operation an increment or an append?",
    answers: { [INBOX_YES]: "Yes: it accumulates", [NATURAL]: "No" },
    examples: { [INBOX_YES]: "reserved = reserved + 1, appending a ledger entry", [NATURAL]: "status = SHIPPED (setting a fixed value)" },
  },
  {
    question: "Does it have an external side effect?",
    answers: { [INBOX_YES]: "Yes", [NATURAL]: "No" },
    examples: { [INBOX_YES]: "Charging a card, sending an email", [NATURAL]: "An internal upsert" },
  },
  {
    question: "Can you dedupe on a natural key instead?",
    answers: { [INBOX_YES]: "No", [NATURAL]: "Yes: a unique constraint does it" },
    examples: { [INBOX_YES]: "A generic event stream", [NATURAL]: "INSERT … ON CONFLICT DO NOTHING keyed by order id" },
  },
];

export const MISTAKES: DataTableRow[] = [
  row("pub-in", "Publishing inside the transaction, before commit", "Phantom events for transactions that roll back"),
  row("pub-after", "Publishing after commit, in the same method", "Lost events when the process dies in the gap"),
  row("no-inbox", "Outbox without a consumer-side inbox", "Duplicates applied: double charges, double decrements"),
  row("sep-txn", "Inbox id recorded in a separate transaction from the work", "Reintroduces the dual write you were fixing"),
  row("cleanup", "Never cleaning up the outbox", "Unbounded growth; the relay query slows over time"),
  row("prune", "Pruning the inbox faster than the broker’s redelivery window", "A late redelivery is reprocessed as new"),
  row("skip-locked", <>Multi-instance relay without <code>SKIP LOCKED</code> or a lock</>, "The same row published by several instances at once"),
  row("exactly-once", "Expecting exactly-once delivery", "Impossible across a network; aim for exactly-once effect"),
  row("ordering", "Assuming global ordering", "The relay parallelises; partition by aggregate id for per-entity order"),
  row("payload", "Large payloads in the outbox", "Table bloat and slow replication; publish a reference"),
  row("mark-first", <>Marking a row <code>PUBLISHED</code> before the broker ack</>, "A crash or failed send loses the event"),
  row("lease", <><code>PROCESSING</code> without a lease</>, "A crashed publisher’s rows stay claimed forever"),
  row("offset", "Committing the Kafka offset before the inbox transaction", "A crash in between loses the message"),
  row("dead", "Retrying non-retryable publish errors forever", <>A poison event blocks its aggregate; move it to <code>DEAD</code></>),
];

export const TAKEAWAYS = [
  <>
    <strong>The problem is the dual write:</strong> a DB change and a publish with no transaction between them. Both orderings fail,
    silently.
  </>,
  <>
    <strong>The outbox turns two writes into one</strong> by putting the event in your own database, in the same transaction.
  </>,
  <>
    <strong>A relay publishes it afterwards:</strong> polling to start with, CDC when latency or load demands it.
  </>,
  <>
    <strong>The outbox guarantees at-least-once, so duplicates are expected,</strong> not a defect.
  </>,
  <>
    <strong>The inbox makes duplicates harmless</strong> by recording processed ids in the same transaction as the work.
  </>,
  <>
    <strong>Together they give exactly-once effect, not exactly-once delivery,</strong> and neither works alone.
  </>,
  <>
    <strong>Order per entity, not globally:</strong> partition by aggregate id.
  </>,
];
