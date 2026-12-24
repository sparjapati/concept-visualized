/** Text and data for the event sourcing, CQRS and CDC page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const LEDGER_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A bank passbook lists every deposit and withdrawal, one line each, in ink",
    stands_for: "the event stream: append-only, each line an immutable event with a position (its version)",
  },
  {
    analogy: "The balance printed on the last line is worked out by adding up the lines above it",
    stands_for: "current state as a fold over the events",
  },
  {
    analogy: "A mistake is never erased; the clerk writes a correcting line below it",
    stands_for: "a compensating event instead of an update or delete",
  },
  {
    analogy: "“What was my balance on 1 March?” is answered by adding up only the lines before that date",
    stands_for: "a temporal query: replay up to event N",
  },
  {
    analogy: "At year end the clerk writes “carried forward: 1,240” so nobody has to re-add ten years of lines",
    stands_for: "a snapshot: cached state at a version, the lines before it still kept",
  },
  {
    analogy: "The statement board in the branch lobby is updated from the passbooks a little later",
    stands_for: "a projection (read model), eventually consistent with the stream",
  },
  {
    analogy: "Two clerks with the same passbook: the second may only write if no new line appeared since they looked",
    stands_for: "optimistic concurrency on the expected version",
  },
];

export const CRUD_SQL = `-- CRUD: the row holds only the latest state
UPDATE accounts SET balance = balance - 80, updated_at = now() WHERE id = 42;

-- History has to be bolted on, and can drift from the row it describes:
INSERT INTO account_audit (account_id, change, at) VALUES (42, 'balance -80', now());`;

export const CRUD_LOSSES: Term[] = [
  {
    term: "History is overwritten",
    detail: "After the UPDATE nobody can say what the balance was yesterday, or why it changed, unless you also wrote it somewhere else.",
  },
  {
    term: "Audit is a second write",
    detail: "An audit table or trigger is written beside the real data. Forget one code path and the audit lies; nothing forces them to agree.",
  },
  {
    term: "Intent is lost",
    detail: "“balance changed from 100 to 20” doesn’t say whether it was a withdrawal, a fee or a correction. The business meaning lived only in the code that ran.",
  },
  {
    term: "One model serves very different reads and writes",
    detail:
      "The normalised tables that make updates safe make the account screen, the monthly statement and the fraud dashboard need heavy joins, and every new screen adds load to the table that takes the writes.",
  },
];

export const COMMAND_QUERY_ROWS: DataTableRow[] = [
  row("what", "What it is", "A request to change something: “withdraw 80”", "A request for data: “show account 42”"),
  row("returns", "Returns", "Accepted or rejected (and, often, the new version)", "Data, never a side effect"),
  row("model", "Model it uses", "The write model: rules, invariants, one aggregate at a time", "A read model shaped for that one screen or query"),
  row("store", "Typical store", "Normalised SQL tables, or an event store", "Denormalised tables, a document store, a search index, a cache"),
  row("scale", "Scales by", "Partitioning by aggregate id", "Adding replicas or more read models"),
];

export const COMMAND_EVENT_ROWS: DataTableRow[] = [
  row("tense", "Grammar", <code key="c">WithdrawMoney</code>, <code key="e">MoneyWithdrawn</code>),
  row("meaning", "Meaning", "Asks for something to happen; imperative", "Records that it happened; past tense, a fact"),
  row("reject", "Can it be refused?", "Yes: the aggregate checks its rules (“insufficient funds”)", "No: it already happened; you can only add a compensating event"),
  row("who", "Who sends it, to whom", "One sender to one handler, which owns the decision", "One publisher, any number of subscribers, none of whom it knows"),
  row("stored", "Stored?", "Usually not (log it if you like)", "Yes: in event sourcing it is the source of truth"),
];

export const DECIDE_EVOLVE_KOTLIN = `sealed interface AccountEvent {
    data class Opened(val owner: String) : AccountEvent
    data class Deposited(val amount: Long) : AccountEvent
    data class Withdrawn(val amount: Long) : AccountEvent
}

sealed interface AccountCommand {
    data class Deposit(val amount: Long) : AccountCommand
    data class Withdraw(val amount: Long) : AccountCommand
}

data class Account(val owner: String = "", val balance: Long = 0)

// evolve: an event's effect on state. Never fails: events are facts.
fun evolve(state: Account, event: AccountEvent): Account = when (event) {
    is AccountEvent.Opened -> Account(owner = event.owner)
    is AccountEvent.Deposited -> state.copy(balance = state.balance + event.amount)
    is AccountEvent.Withdrawn -> state.copy(balance = state.balance - event.amount)
}

// decide: business rules against the current state. May refuse the command.
fun decide(state: Account, command: AccountCommand): List<AccountEvent> = when (command) {
    is AccountCommand.Deposit -> listOf(AccountEvent.Deposited(command.amount))
    is AccountCommand.Withdraw ->
        if (command.amount > state.balance) throw InsufficientFunds(state.balance, command.amount)
        else listOf(AccountEvent.Withdrawn(command.amount))
}

// Current state is a left fold over the stream.
fun rehydrate(events: List<AccountEvent>): Account = events.fold(Account(), ::evolve)`;

export const EVENT_TABLE_SQL = `-- An event store on PostgreSQL (one common layout; purpose-built stores do this for you)
CREATE TABLE events (
  global_position BIGSERIAL PRIMARY KEY,         -- order across all streams, for projections
  stream_id       TEXT        NOT NULL,          -- 'account-42': one stream per aggregate
  version         INT         NOT NULL,          -- position within the stream, from 1
  type            TEXT        NOT NULL,          -- 'MoneyWithdrawn'
  data            JSONB       NOT NULL,          -- { "amount": 80 }
  metadata        JSONB       NOT NULL DEFAULT '{}',  -- causation id, user, schema version
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (stream_id, version)                    -- the optimistic concurrency check
);`;

export const APPEND_SQL = `-- The handler loaded account-42 at version 7 and decided on a withdrawal.
-- It appends version 8. If another writer already appended version 8, the
-- UNIQUE (stream_id, version) constraint rejects this insert: reload and decide again.
INSERT INTO events (stream_id, version, type, data)
VALUES ('account-42', 8, 'MoneyWithdrawn', '{"amount": 80}');`;

export const APPEND_KOTLIN = `// Read, decide, append with the version you read. On conflict: reload and decide again.
fun handle(accountId: String, command: AccountCommand, attempts: Int = 3) {
    repeat(attempts) {
        val stream = store.read("account-$accountId")          // events + last version
        val state = stream.events.fold(Account(), ::evolve)
        val newEvents = decide(state, command)                  // may throw InsufficientFunds
        try {
            store.append("account-$accountId", expectedVersion = stream.version, newEvents)
            return
        } catch (e: WrongExpectedVersion) {
            // someone appended since we read: our decision was based on stale state
        }
    }
    throw ConcurrencyConflict(accountId)
}`;

export const STREAM_STATES: Term[] = [
  { term: "StreamState.noStream()", detail: "The stream must not exist yet: creating a new aggregate, and stopping two clients creating the same one." },
  { term: "StreamState.streamExists()", detail: "The stream must already exist." },
  { term: "StreamState.streamRevision(n)", detail: "The stream must be exactly at revision n: the usual “expected version” check." },
  { term: "StreamState.any()", detail: "No concurrency check at all; fine for streams only one writer appends to." },
];

export const PROJECTION_KOTLIN = `// A projection: consume events in order, update a read table, remember how far you got.
@Transactional
fun on(event: StoredEvent) {
    val checkpoint = checkpoints.find("account_view")
    if (event.globalPosition <= checkpoint) return         // already applied: at-least-once delivery
    when (val e = event.payload) {
        is AccountEvent.Opened -> views.insert(event.streamId, owner = e.owner, balance = 0)
        is AccountEvent.Deposited -> views.addToBalance(event.streamId, e.amount)
        is AccountEvent.Withdrawn -> views.addToBalance(event.streamId, -e.amount)
    }
    checkpoints.save("account_view", event.globalPosition)  // same transaction as the update
}`;

export const RYW_FIXES: Term[] = [
  {
    term: "Return the version, wait for it",
    detail:
      "The command returns the version it wrote (v8). The UI’s next query says “at least v8”, and the read side waits or polls until its checkpoint passes it. Exactly what the sim’s switch does.",
  },
  {
    term: "Return the new state from the command",
    detail: "The handler already has the folded state; send it back and let the UI show it, while the read model catches up for everyone else.",
  },
  {
    term: "Optimistic UI",
    detail: "Show the change locally at once and reconcile when the read model agrees. Common in chat and social feeds.",
  },
  {
    term: "Read the author’s own data from the write side",
    detail: "For a few seconds after a write, route that user’s reads of that aggregate to the write model (a load and fold). Others read the projection.",
  },
  {
    term: "Project synchronously for the critical view",
    detail: "Update one small read model in the same transaction as the append (possible when both live in one relational database). Strong, but it couples the write to that view.",
  },
];

export const SNAPSHOT_KOTLIN = `// Load from the latest snapshot, then replay only the newer events.
fun load(streamId: String): Pair<Account, Int> {
    val snap = snapshots.latest(streamId)                    // e.g. (version = 900, state)
    val from = snap?.version ?: 0
    val newer = store.read(streamId, fromVersionExclusive = from)
    val state = newer.events.fold(snap?.state ?: Account(), ::evolve)
    return state to (from + newer.events.size)
}

// Take one every N events (N is a tuning choice; measure load time first).
if (version % 100 == 0) snapshots.save(streamId, version, state, schema = ACCOUNT_SNAPSHOT_V3)`;

export const UPCAST_KOTLIN = `// v1 stored  { "amount": 80 }           (implicitly INR)
// v2 expects { "amount": 80, "currency": "INR" }
// The stored v1 events stay as they are; the upcaster converts them as they are read.
object WithdrawnV1toV2 : Upcaster {
    override fun canUpcast(type: String, schemaVersion: Int) = type == "MoneyWithdrawn" && schemaVersion == 1
    override fun upcast(json: ObjectNode): ObjectNode =
        json.put("currency", "INR").also { it.put("schemaVersion", 2) }
}`;

export const VERSIONING: Term[] = [
  {
    term: "Tolerant reading",
    detail: "Consumers ignore unknown fields and default missing ones. Handles additive changes (a new optional field) with no work.",
  },
  {
    term: "Versioned event types",
    detail: "Put a schema version in the metadata or the type name (MoneyWithdrawn.v2), and keep handlers for each version you still have stored.",
  },
  {
    term: "Upcasting",
    detail: "Transform old events to the current shape as they are read, chaining v1 → v2 → v3, so the domain code only knows the latest. Stored events are untouched.",
  },
  {
    term: "Rewrite the stream (last resort)",
    detail:
      "Copy events into a new stream or store in the new shape. It breaks the “never changed” property your audit relies on, so do it rarely and record that you did.",
  },
];

export const SHRED_KOTLIN = `// Crypto-shredding (a pattern, not a product feature): personal data in events is
// encrypted with a key per person. Forgetting the person = deleting their key.
val key = keys.getOrCreate(subjectId = customerId)          // a KMS or a key table
val event = CustomerRegistered(
    customerId = customerId,
    email = encrypt(key, "user@example.com"),               // ciphertext in the immutable log
    country = "IN",                                          // non-personal fields stay readable
)

// Right to erasure:
keys.delete(customerId)     // every copy of those events, backups included, is now unreadable`;

export const CDC_KINDS: DataTableRow[] = [
  row(
    "poll",
    "Polling (query-based)",
    <>
      <code>SELECT … WHERE updated_at &gt; :last</code> on a timer
    </>,
    "Misses deletes and intermediate states between polls; needs an updated_at column on every table; adds query load",
  ),
  row(
    "trigger",
    "Trigger-based",
    "A trigger copies every change into a changes table",
    "Sees every change, but adds a write to every transaction, and triggers are logic hidden in the schema",
  ),
  row(
    "log",
    "Log-based",
    "Read the database’s own replication log: the PostgreSQL WAL through logical decoding, the MySQL binlog",
    "Every committed change, deletes included, in commit order, without touching the application or its queries. The usual choice; Debezium works this way",
  ),
];

export const CDC_FLOW: FlowStep[] = [
  { label: "App", detail: "unchanged CRUD code" },
  { label: "PostgreSQL WAL / MySQL binlog", detail: "the commit log", tone: "primary" },
  { label: "Debezium connector", detail: "snapshot, then stream", tone: "side" },
  { label: "Kafka topic per table", detail: "or a sink via Debezium Server" },
  { label: "Consumers", detail: "search, cache, warehouse, read models", tone: "success" },
];

export const DEBEZIUM_CONFIG = `{
  "name": "bank-accounts",
  "config": {
    "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
    "database.hostname": "db.internal",
    "database.port": "5432",
    "database.user": "debezium",
    "database.password": "\${file:/secrets/db.properties:password}",
    "database.dbname": "bank",
    "topic.prefix": "bank",
    "plugin.name": "pgoutput",
    "table.include.list": "public.accounts",
    "snapshot.mode": "initial"
  }
}`;

export const CHANGE_EVENT = `// Fragment: the value of one change event for an UPDATE (schema and most source fields omitted).
// On PostgreSQL, "before" holds the whole old row only with REPLICA IDENTITY FULL.
{
  "before": { "id": 42, "owner": "Asha", "balance": 100 },
  "after":  { "id": 42, "owner": "Asha", "balance": 20 },
  "source": { "connector": "postgresql", "db": "bank", "table": "accounts", "lsn": 24023128 },
  "op": "u",
  "ts_ms": 1798093253904
}`;

export const CDC_SETUP: DataTableRow[] = [
  row(
    "src",
    "Reads",
    <span key="pg">
      Logical decoding through a replication slot. Plug-ins: <code>pgoutput</code> (built into PostgreSQL 10+, no install) or{" "}
      <code>decoderbufs</code>. The connector’s default <code>plugin.name</code> is <code>decoderbufs</code>, so set <code>pgoutput</code>{" "}
      explicitly.
    </span>,
    <span key="my">
      The binary log, like a replica would. Requires <code>binlog_format=ROW</code> and <code>binlog_row_image=FULL</code>; GTIDs
      optional but recommended.
    </span>,
  ),
  row(
    "cfg",
    "Server setting",
    <span key="pg">
      <code>wal_level=logical</code> (Debezium’s docs). In PostgreSQL 19’s docs, with <code>wal_level=replica</code> the effective level
      rises to logical automatically while a logical slot exists.
    </span>,
    <span key="my">
      Binary logging on (<code>log_bin</code>); retention by <code>binlog_expire_logs_seconds</code> (default 30 days).
    </span>,
  ),
  row(
    "risk",
    "Operational risk",
    <span key="pg">
      The slot keeps every WAL segment the connector hasn’t confirmed, even while it is down: a stopped connector fills the disk.{" "}
      <code>max_slot_wal_keep_size</code> (default <code>-1</code>, unlimited) caps it, at the cost of the slot losing its place.
    </span>,
    <span key="my">If the binlog position the connector saved has been purged, it can’t resume and needs a new snapshot.</span>,
  ),
];

export const COSTS: { pros: string[]; cons: string[] } = {
  pros: [
    "A complete, trustworthy audit trail by construction",
    "State at any past point (temporal queries) and replay for debugging",
    "New read models from old events, without touching the write side",
    "Intent is stored: “withdrawn” not “balance changed”",
    "Appends avoid in-place update contention",
  ],
  cons: [
    "More moving parts: event store, projectors, checkpoints, snapshots",
    "Read models are eventually consistent; the UI has to cope",
    "No ad-hoc queries over current state without a projection",
    "Events are forever: schema changes need versioning and upcasters",
    "Deleting personal data needs a design up front",
    "Hard to adopt or abandon later; few engineers have run it in production",
  ],
};

export const REAL_USES: Term[] = [
  {
    term: "Accounting ledgers",
    detail:
      "Double-entry bookkeeping is event sourcing on paper: entries are appended, never erased, and a balance is their sum. Fowler: “an Account is itself an example of Event Sourcing.”",
  },
  {
    term: "solarisBank (Solaris), core banking",
    detail:
      "Built its core banking proof of concept event-sourced (Ruby on MySQL, later Go and PostgreSQL), because the regulator requires an audit log and “for financial ledger systems, the concepts around event sourcing are a natural fit” (2018 engineering post). It names the costs too: a very large store, eventual consistency, backward-compatible events.",
  },
  {
    term: "KurrentDB (formerly EventStoreDB)",
    detail:
      "A database built for event sourcing: streams, appends with an expected stream state or revision, and subscriptions. Event Store (company and product) rebranded as Kurrent in November 2024; KurrentDB 25.0 was the first release under the new name.",
  },
  {
    term: "Axon Framework",
    detail:
      "A JVM framework for CQRS and event sourcing (aggregates, command and event buses, projections, upcasters). The 5.x line is current; from 5.1 some modules moved to the commercial Axoniq Framework.",
  },
  {
    term: "Debezium (CDC)",
    detail:
      "Open-source log-based CDC for PostgreSQL, MySQL, SQL Server, Oracle, MongoDB and more. 3.8 is the current stable series (December 2026). Runs as Kafka Connect connectors, or standalone as Debezium Server streaming to Kinesis, Pub/Sub, Pulsar, Redis, NATS and other sinks without Kafka.",
  },
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("bank", "Design a payment system or wallet", "Ledger as an append-only event log; balance as a projection", "Audit and disputes need every movement; double-spend stopped by expected version per account"),
  row("feed", "Design a news feed / timeline", "CQRS: write posts once, fan out to precomputed per-user read models", "Reads outnumber writes by orders of magnitude and need a completely different shape"),
  row("search", "Keep search in sync with the product database", "CDC (Debezium) from the database into the index", "No dual write in the app; deletes and every update captured, in order"),
  row("orders", "Design an order system with many downstream services", "Outbox + CDC to publish domain events; consumers build their own views", "Atomic “save and publish”; each service owns a read model"),
  row("cart", "Shopping cart analytics (“what do people remove?”)", "Event-source the cart (ItemAdded, ItemRemoved)", "CRUD keeps only the final cart; removals are exactly the history it throws away"),
  row("profile", "User profile or settings", "Plain CRUD", "No history requirement; event sourcing would be pure cost"),
];

const CRUD = "Plain CRUD";
const CQRS = "CRUD + CQRS read models";
const ES = "Event sourcing (+ CQRS)";
const CDC = "CRUD + CDC";

export const DECIDE_OPTIONS = [CRUD, CQRS, ES, CDC];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Do you need the full history: audit, “why did this change”, state as of a date?",
    answers: {
      [CRUD]: "No, or an audit table on a few columns is enough",
      [CQRS]: "Not as the source of truth; history isn’t the point",
      [ES]: "Yes, and it must be trustworthy: history is the product",
      [CDC]: "A change history downstream is useful, but row changes are enough",
    },
    examples: {
      [CRUD]: "A user’s notification settings",
      [CQRS]: "A product catalogue with a fast search page",
      [ES]: "A bank ledger, an insurance claim’s life, a trading order book",
      [CDC]: "Feeding every change of the orders table into a data warehouse",
    },
  },
  {
    question: "Do reads and writes want very different shapes or scale?",
    answers: {
      [CRUD]: "No: screens look like the tables",
      [CQRS]: "Yes: denormalised views, search, heavy read traffic",
      [ES]: "Yes, and you’ll want new views later from old data",
      [CDC]: "Yes, but the views live in other systems",
    },
    examples: {
      [CRUD]: "An admin CRUD screen over a few tables",
      [CQRS]: "A social feed precomputed per user",
      [ES]: "A new fraud dashboard built by replaying two years of transactions",
      [CDC]: "Elasticsearch kept in sync with the products table",
    },
  },
  {
    question: "Is there an existing system you can’t rewrite?",
    answers: {
      [CRUD]: "It stays as it is",
      [CQRS]: "Add read models fed by the existing writes",
      [ES]: "Only for a new or rewritten part; migrating costs a lot",
      [CDC]: "Yes: CDC gets changes out without touching its code",
    },
    examples: {
      [CRUD]: "A stable internal tool",
      [CQRS]: "Adding a reporting replica with its own schema",
      [ES]: "A new payments service, while the legacy CRM stays CRUD",
      [CDC]: "A 15-year-old monolith’s MySQL streamed to new microservices",
    },
  },
  {
    question: "What has the team run in production before?",
    answers: {
      [CRUD]: "Anyone can maintain it",
      [CQRS]: "Comfortable with async messaging and eventual consistency",
      [ES]: "Has built event-driven systems, versioning and projections before",
      [CDC]: "Can operate Kafka Connect (or Debezium Server) and watch replication slots",
    },
    examples: {
      [CRUD]: "A two-person startup’s MVP",
      [CQRS]: "A team that already runs Kafka consumers",
      [ES]: "A fintech team with a dedicated platform group",
      [CDC]: "A data platform team already running Kafka",
    },
  },
  {
    question: "Must every read see the latest write?",
    answers: {
      [CRUD]: "Yes, simply: read the row you wrote",
      [CQRS]: "No: views may lag; fix read-your-writes where it matters",
      [ES]: "Only the write side (the folded aggregate) is current; views lag",
      [CDC]: "The source is current; downstream copies lag by seconds",
    },
    examples: {
      [CRUD]: "Seat inventory checked at checkout",
      [CQRS]: "“Your post is live” shown from the command’s response",
      [ES]: "Withdrawal checked against the folded balance, statement page from a projection",
      [CDC]: "Search results that can be a second behind the catalogue",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Event-sourcing the whole system",
    consequence:
      "Settings, profiles and reference data gain nothing from history and pay full price. Apply it to the parts where history is the point (ledgers, orders, claims) and keep the rest CRUD.",
  },
  {
    mistake: "Treating Kafka as the event store",
    consequence:
      "A broker topic has no per-aggregate stream to load and no expected-version append, so two writers can both decide on the same state. Use Kafka to distribute events; keep the source of truth in a store that checks versions.",
  },
  {
    mistake: "Appending without an expected version",
    consequence: "Two handlers load balance 100, both approve a withdrawal of 80, both append. The fold now says −60: a double spend.",
  },
  {
    mistake: "State-shaped events (BalanceChanged {new: 20})",
    consequence: "You’ve built a change log, not an event store: intent is gone, and new projections can’t tell a withdrawal from a fee.",
  },
  {
    mistake: "Calling external systems from projections or event handlers during replay",
    consequence:
      "A rebuild re-sends every email and re-charges every card. Keep side effects out of replay paths, or behind a gateway that knows it is replaying (Fowler).",
  },
  {
    mistake: "Non-idempotent projections",
    consequence:
      "Delivery is at least once; a redelivered Deposited adds the money twice and the view drifts from the stream. Store a checkpoint with the update, in one transaction.",
  },
  {
    mistake: "Showing the read model right after a write",
    consequence: "The user withdraws, the screen still shows the old balance, and they try again. Design read-your-writes in from the start.",
  },
  {
    mistake: "Putting personal data in events with no plan to delete it",
    consequence: "The right to erasure collides with an immutable log. Keep personal data outside the events or crypto-shred it.",
  },
  {
    mistake: "Leaving a CDC replication slot behind",
    consequence:
      "A stopped or deleted Debezium connector’s PostgreSQL slot keeps retaining WAL until the disk fills. Monitor slot lag; drop slots you no longer use.",
  },
  {
    mistake: "Publishing raw CDC row changes as your public events",
    consequence:
      "Consumers couple to your table schema and see “row updated” instead of “order shipped”. Publish deliberate events through an outbox; use raw CDC for replication, search and analytics.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "CRUD stores only the latest state: history, intent and audit are lost or bolted on, and one model has to serve both writes and very different reads.",
  "CQRS splits the write model (commands, rules) from read models (queries, projections). It doesn’t need events or separate databases, but separate read stores make reads eventually consistent.",
  "Event sourcing makes the append-only stream of events the source of truth; state is a fold over it. You get audit, temporal queries and new projections from old data for free.",
  "Appends carry an expected version, so two writers who decided on the same state can’t both succeed: the loser reloads and decides again.",
  "Snapshots cut replay cost; they are a cache, and the events stay the truth. Upcasters let old event shapes live forever.",
  "Read models lag; design read-your-writes (return the version, wait for it, or return the new state) and make projections idempotent with checkpoints.",
  "CDC gets events out of an existing CRUD database without rewriting it: Debezium reads the PostgreSQL WAL (logical decoding) or MySQL binlog, snapshot first, then stream. Pair it with an outbox for real domain events.",
  "Most systems should stay CRUD. Reach for event sourcing where history is the business (ledgers, orders, claims), and only in those parts.",
];
