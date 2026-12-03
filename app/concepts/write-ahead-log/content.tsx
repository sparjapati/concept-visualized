/** Text and data for the write-ahead log page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const TRANSFER_SQL = `UPDATE accounts SET balance = balance - 500 WHERE account_id = 42;
COMMIT;`;

export const COMMIT_FLOW = `Change the page in memory          (fast, not durable)
        ↓
Append a record describing the change to the log
        ↓
fsync the log                       ← ONE sequential write: the commit point
        ↓
Ack the client
        ↓
…much later, flush the dirty pages to the data files (checkpoint)`;

export const PHARMACY_ANALOGY: AnalogyItem[] = [
  {
    analogy: "filing each prescription into the right patient folder in the back-room cabinet takes a walk and a search",
    stands_for: "a random page write",
  },
  { analogy: "if the lights go out mid-filing, a folder can end up half-updated", stands_for: "a torn page" },
  {
    analogy: "so the pharmacist keeps a bound daybook on the counter and writes one line per transaction, in order, never going back",
    stands_for: "the append-only log",
  },
  { analogy: "and only tells the customer “done” once the line is in ink", stands_for: "fsync, then ack" },
  { analogy: "filing into the folders happens later, in a quiet moment", stands_for: "the checkpoint" },
  {
    analogy: "after a power cut, the morning starts by reading the daybook forward from the last “all filed up to here” note and redoing what wasn’t filed",
    stands_for: "replay from the last checkpoint",
  },
  { analogy: "the daybook is the truth; the cabinet is a convenient index of it", stands_for: "the log vs the data files" },
];

export const WHY_FASTER: DataTableRow[] = [
  row("seq", <strong key="s">Sequential beats random</strong>, "The log is one file, appended to. Even on NVMe, sequential writes beat scattered ones; on spinning disks it was 100×."),
  row("one", <strong key="s">One fsync per commit, not N</strong>, "A transaction touching 12 pages still costs one log flush."),
  row(
    "group",
    <strong key="s">Group commit</strong>,
    "Transactions committing at the same moment share a single fsync, so 50 of them can commit for the price of one flush.",
  ),
];

export const FSYNC_LAYERS = `write()                → copies into the OS page cache. Returns success. NOT durable.
fsync() / fdatasync()  → asks the OS to push to the device, and waits.
disk write cache       → the drive may still buffer it, unless it honours a flush barrier.`;

export const CHECKPOINT_ROWS: DataTableRow[] = [
  row("frequent", <strong key="s">Frequent</strong>, "High: constant page flushing, latency spikes", "Short"),
  row("rare", <strong key="s">Rare</strong>, "Low", "Long: potentially many minutes of replay"),
];

export const ARIES_ROWS: DataTableRow[] = [
  row("analysis", <strong key="s">Analysis</strong>, "Scan forward from the checkpoint to find which transactions were in flight and which pages were dirty"),
  row(
    "redo",
    <strong key="s">REDO</strong>,
    "Replay all logged changes forward, including those of transactions that never committed, restoring the exact pre-crash memory state",
  ),
  row("undo", <strong key="s">UNDO</strong>, "Roll back the transactions that had no commit record, using undo information"),
];

export const REDO_UNDO = `Redo log  → "the new value was X"   → replay forward to recover committed work
Undo log  → "the old value was Y"   → roll back uncommitted work; also serves MVCC reads`;

export const LOG_FEATURES: DataTableRow[] = [
  row("crash", <strong key="s">Crash recovery</strong>, "Replay from the last checkpoint"),
  row("replication", <strong key="s">Replication</strong>, "Ship the log to another node and replay it there: a follower is just continuous recovery"),
  row(
    "pitr",
    <strong key="s">Point-in-time recovery</strong>,
    "Restore a base backup, then replay archived WAL up to a chosen time: “restore to 14:32, just before the bad migration”",
  ),
  row("cdc", <strong key="s">Change data capture</strong>, "Decode the log into a stream of row changes: Debezium, Postgres logical decoding, MySQL binlog readers"),
  row("standby", <strong key="s">Read replicas / standbys</strong>, "A node that replays but never writes"),
  row("upgrade", <strong key="s">Zero-downtime major upgrades</strong>, "Logical (row-level) log shipping decouples the replica’s storage format from the leader’s"),
];

export const AOF_ORDER = `True WAL (Postgres, InnoDB):
    log record durable  →  commit counts  →  client told OK

Redis AOF:
    command executed in memory  →  appended to AOF buffer  →  client told OK  →  fsync later`;

export const AOF_MAPPING: DataTableRow[] = [
  row("wal", "WAL / redo log", <strong key="s">AOF</strong>, "Append-only record of mutations"),
  row("fsync", <>fsync policy (<code key="c">synchronous_commit</code>)</>, <code key="c">appendfsync always / everysec / no</code>, "Same dial, different names"),
  row("checkpoint", "Checkpoint", <strong key="s">AOF rewrite</strong>, "Compacts the log to the minimum needed to reproduce current state"),
  row("base", "Base backup", <strong key="s">RDB snapshot</strong>, "Point-in-time full copy"),
  row(
    "hybrid",
    "Base backup + WAL archive",
    <strong key="s">Hybrid AOF (Redis 4+)</strong>,
    "An AOF rewrite writes an RDB-format base plus a tail of recent commands: structurally snapshot + log",
  ),
  row("replay", "Replay from checkpoint", "Replay the AOF on startup", "Slower than loading a snapshot, hence the hybrid"),
  row("ship", "Log shipping to a replica", "Redis replication stream", "Redis ships its own command stream, not the AOF file"),
  row("tail", "Torn-tail truncation", <code key="c">aof-load-truncated yes</code>, "Same “the last record is expected to be partial” reasoning"),
];

export const TOY_WAL = `class ToyWal(path: Path) {
    private val channel = FileChannel.open(path, CREATE, WRITE, APPEND)

    /** Appends a record and makes it durable. Returns only once the bytes are on the device. */
    fun logAndSync(record: Record) {
        channel.write(record.encodeWithChecksum())   // still only in the page cache
        channel.force(true)                          // fsync: without this the log is a lie
    }
}

fun applyTransfer(from: Account, to: Account, amount: Long) {
    val record = Record.transfer(from.id, to.id, amount)

    wal.logAndSync(record)        // 1. durable intent FIRST
    memory.apply(record)          // 2. then mutate in-memory state
    client.ack()                  // 3. only now is the client told OK
    // 4. dirty state reaches the data files at the next checkpoint
}`;

export const TOY_RECOVER = `fun recover(log: Path, memory: State) {
    var lastGoodEnd = 0L

    for (record in readRecords(log)) {
        if (!record.checksumValid()) break   // the crash happened mid-write; the tail stops here
        memory.apply(record)                 // idempotent: skip if page LSN >= record LSN
        lastGoodEnd = record.endOffset
    }

    truncate(log, lastGoodEnd)               // discard the partial record so future appends are clean
}`;

export const SYNC = "Sync on every commit";
export const PERIODIC = "Periodic (~1 s)";
export const NEVER = "Never / OS decides";
export const FSYNC_OPTIONS = [SYNC, PERIODIC, NEVER];

export const FSYNC_ROWS: DecisionRow[] = [
  {
    question: "Is losing the last second of acknowledged writes acceptable?",
    answers: { [SYNC]: "No", [PERIODIC]: "Yes, and it’s rare", [NEVER]: "Yes, always" },
    examples: {
      [SYNC]: "Payments ledger, order placement, inventory decrement",
      [PERIODIC]: "Session store, activity feed, view counters",
      [NEVER]: "A pure cache, or a rebuildable derived index",
    },
  },
  {
    question: "Can the data be reconstructed from somewhere else?",
    answers: { [SYNC]: "No: this is the source of truth", [PERIODIC]: "Partly", [NEVER]: "Yes, entirely" },
    examples: {
      [SYNC]: "A bank’s transaction table",
      [PERIODIC]: "A recommendations cache warmed from the primary DB",
      [NEVER]: "An Elasticsearch index rebuilt from Postgres",
    },
  },
  {
    question: "Is write throughput the binding constraint?",
    answers: { [SYNC]: "No", [PERIODIC]: "Yes", [NEVER]: "Yes, extremely" },
    examples: {
      [SYNC]: "Low-volume, high-value writes",
      [PERIODIC]: "Ingesting 50k events/sec",
      [NEVER]: "Metrics scratch space",
    },
  },
];

export const FSYNC_SETTINGS: DataTableRow[] = [
  row(
    "pg",
    "Postgres",
    <code key="c">synchronous_commit = on</code>,
    <><code key="c">= off</code> (async commit)</>,
    <><code key="c">fsync = off</code>: <strong key="s">never in production</strong></>,
  ),
  row("redis", "Redis", <code key="c">appendfsync always</code>, <><code key="c">appendfsync everysec</code> (the default)</>, <code key="c">appendfsync no</code>),
];

export const LOG = "Log (AOF/WAL)";
export const SNAPSHOT = "Snapshot (RDB/base backup)";
export const PERSIST_OPTIONS = [LOG, SNAPSHOT];

export const PERSIST_ROWS: DecisionRow[] = [
  {
    question: "How much loss is tolerable?",
    answers: { [LOG]: "Seconds, or none", [SNAPSHOT]: "Minutes" },
    examples: { [LOG]: "A queue of pending payouts held in Redis", [SNAPSHOT]: "A nightly-refreshed product catalogue cache" },
  },
  {
    question: "How fast must a restart be?",
    answers: { [LOG]: "Slower: replay takes time", [SNAPSHOT]: "Fast: load one file" },
    examples: { [LOG]: "A small keyspace", [SNAPSHOT]: "A 200 GB cache that must be warm quickly" },
  },
  {
    question: "Do you need point-in-time recovery?",
    answers: { [LOG]: "Yes: the log is what makes “restore to 14:32” possible", [SNAPSHOT]: "No" },
    examples: { [LOG]: "Recovering from a bad migration", [SNAPSHOT]: "Disaster recovery only" },
  },
];

export const MORE = "More frequent";
export const LESS = "Less frequent";
export const CHECKPOINT_OPTIONS = [MORE, LESS];

export const CHECKPOINT_DECIDE: DecisionRow[] = [
  {
    question: "Is a long restart acceptable?",
    answers: { [MORE]: "No: recovery must be quick", [LESS]: "Yes" },
    examples: { [MORE]: "A trading system with a strict RTO", [LESS]: "An internal analytics store" },
  },
  {
    question: "Is the workload latency-sensitive?",
    answers: { [MORE]: "No: it can absorb the flush I/O", [LESS]: "Yes: avoid checkpoint spikes" },
    examples: { [MORE]: "Batch ingestion overnight", [LESS]: "A user-facing API with p99 targets" },
  },
  {
    question: "Is disk space for the log constrained?",
    answers: { [MORE]: "Yes", [LESS]: "No" },
    examples: { [MORE]: "A small instance with a 20 GB volume", [LESS]: "Ample archive storage" },
  },
];

export const MISTAKES: Pitfall[] = [
  { mistake: "Assuming write() returning success means durable", consequence: "It’s in the page cache. A power cut loses it." },
  { mistake: "Trusting fsync on hardware that ignores flush barriers", consequence: "Every durability guarantee above it is void." },
  { mistake: "Running fsync = off or appendfsync no on a source of truth", consequence: "Fast until the first crash, then arbitrary corruption." },
  { mistake: "Treating Redis everysec as “no data loss”", consequence: "It is explicitly up to one second of acknowledged writes." },
  {
    mistake: "Never archiving WAL, then wanting point-in-time recovery",
    consequence: "PITR needs a base backup plus the log since it. Without the archive you have last night’s backup and nothing else.",
  },
  {
    mistake: "Letting WAL fill the disk",
    consequence: "The database stops accepting writes. A common cause: a stuck replication slot or archiver, so WAL can’t be recycled.",
  },
  { mistake: "Confusing InnoDB’s redo log with the binlog", consequence: "Different logs, different jobs: crash recovery vs replication and PITR." },
  { mistake: "Very rare checkpoints to reduce I/O", consequence: "Recovery takes many minutes, and nobody notices until an outage." },
  {
    mistake: "Expecting AOF replay to be exact for non-deterministic commands",
    consequence: "It is, but only because Redis rewrites them: worth knowing when reasoning about custom Lua scripts.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Log first, apply later.</strong> A change isn’t committed when the page is written; it’s committed when the log record is
    durable.
  </>,
  <>
    <strong>Writing twice is faster than writing once badly:</strong> one sequential fsync beats N random ones, and group commit
    amortises even that.
  </>,
  <>
    <strong>fsync is the entire durability story</strong>, and it depends on the whole stack, not just the database config.
  </>,
  <>
    <strong>Checkpoints trade steady-state I/O against recovery time.</strong> Both extremes hurt.
  </>,
  <>
    <strong>Recovery is REDO then UNDO</strong>, made safe by per-page LSNs (idempotent replay) and per-record checksums (an expected
    torn tail).
  </>,
  <>
    <strong>Replication, PITR and CDC are all just “read the log”:</strong> a replica is a node permanently in recovery.
  </>,
  <>
    <strong>Redis AOF is the same idea with two weaker properties:</strong> statement-level records instead of physical ones, and
    write-behind fsync instead of write-ahead. That’s why <code>everysec</code> can lose acknowledged writes and <code>always</code>{" "}
    costs so much.
  </>,
];
