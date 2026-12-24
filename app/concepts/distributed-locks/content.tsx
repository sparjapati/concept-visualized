/** Text and data for the distributed locks page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({
  key,
  cells,
});

export const MEETING_ROOM_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Several teams share one meeting room, and the front desk hands out the room’s single badge",
    stands_for: "workers on different machines, one shared resource, and a lock service granting one lock",
  },
  {
    analogy: "The badge stops working after an hour unless you come back to the desk to renew it",
    stands_for: "a lease: a lock with a TTL, renewed by a watchdog or a session heartbeat",
  },
  {
    analogy: "Someone falls asleep in the room past the hour; the desk gives a new badge to the next team",
    stands_for: "a holder paused (GC, swapping, a stopped VM) past its lease; the lock server grants the lock to another worker",
  },
  {
    analogy: "The sleeper wakes up, still holding a badge, and starts writing on the whiteboard over the new team’s notes",
    stands_for: "the stale holder’s write reaching storage: two writers at once, corrupted data",
  },
  {
    analogy: "Every new badge carries a higher number, and the whiteboard only accepts a pen from the highest number it has seen",
    stands_for: "a fencing token issued with each lock, checked by the storage service, which rejects lower tokens",
  },
];

export const NEED_ROWS: DataTableRow[] = [
  row(
    "efficiency",
    <strong key="k">Efficiency lock</strong>,
    "Two workers doing the job twice only wastes effort: a report generated twice, a cache warmed twice, a duplicate notification",
    "A best-effort lock is fine. A single Redis node is enough; occasional failure is acceptable",
  ),
  row(
    "correctness",
    <strong key="k">Correctness lock</strong>,
    "Two workers doing the job at once corrupts data: a file overwritten, money moved twice, two leaders accepting writes",
    "The lock alone is never enough. You need fencing tokens checked by the resource, or a design without a lock",
  ),
];

export const ALTERNATIVES: DataTableRow[] = [
  row(
    "unique",
    "Unique constraint",
    "Two workers both INSERT the same payment id; the database lets exactly one succeed",
    <code key="c">INSERT … ON CONFLICT (payment_id) DO NOTHING</code>,
  ),
  row(
    "conditional",
    "Conditional (compare-and-set) update",
    "The write itself carries the check, so it fails if someone changed the row first",
    <code key="c">UPDATE jobs SET state = &apos;RUNNING&apos;, owner = :me WHERE id = :id AND state = &apos;PENDING&apos;</code>,
  ),
  row(
    "partition",
    "One owner per partition",
    "Route every request for a key to one consumer (a Kafka partition, a shard owner), so there is never a second writer",
    "Kafka consumer groups assign each partition to one consumer at a time",
  ),
  row(
    "idempotency",
    "Idempotency",
    "Let the work run twice, and make the second run a no-op",
    "An idempotency key on a payment request; a dedup table on the consumer",
  ),
];

export const IN_PROCESS_KOTLIN = `// One JVM: a ReentrantLock (or synchronized) makes threads take turns.
private val reportLock = ReentrantLock()

fun generateReport() = reportLock.withLock {
    val data = loadData()
    storage.write("report", render(data))
}
// Run two instances behind a load balancer and each has its own reportLock:
// both generate and both write.`;

export const DB_LOCK_SQL = `-- Option 1: lock a row that stands for the job, for one transaction
BEGIN;
SELECT * FROM jobs WHERE name = 'daily-report' FOR UPDATE;   -- others wait here
-- … do the work, write the results in this same transaction …
COMMIT;                                                       -- lock released

-- Option 2: a PostgreSQL advisory lock on an application-chosen number
SELECT pg_try_advisory_lock(42);      -- true: we hold it; false: someone else does
-- … do the work …
SELECT pg_advisory_unlock(42);

-- Or tied to a transaction, released at COMMIT / ROLLBACK, no unlock call
BEGIN;
SELECT pg_advisory_xact_lock(42);     -- waits until free
-- … work …
COMMIT;`;

export const REDIS_LOCK_REDIS = `# Acquire: create the key only if it doesn't exist (NX), expiring in 30 s (PX).
# The value is a random token unique to this acquisition.
SET lock:report 9f1c2e7a-3b4d-4c5e-8f60-7a1b2c3d4e5f NX PX 30000
# → OK when acquired, (nil) when someone else holds it

# Release (Redis 8.4+): delete only if the value is still ours
DELEX lock:report IFEQ 9f1c2e7a-3b4d-4c5e-8f60-7a1b2c3d4e5f

# Release before 8.4: the same check-and-delete as one atomic Lua script
EVAL "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end" 1 lock:report 9f1c2e7a-3b4d-4c5e-8f60-7a1b2c3d4e5f`;

export const REDISSON_KOTLIN = `// Redisson 4.x. tryLock without a lease time turns on the lock watchdog:
// the key gets lockWatchdogTimeout (30 s by default) and is renewed every
// lockWatchdogTimeout / 3 (10 s) for as long as this client keeps running.
val lock = redisson.getLock("lock:report")

if (lock.tryLock(5, TimeUnit.SECONDS)) {      // wait up to 5 s for the lock
    try {
        generateReport()
    } finally {
        lock.unlock()
    }
}

// lock.tryLock(5, 30, TimeUnit.SECONDS): a fixed 30 s lease, and no watchdog.`;

export const PAUSE_STEPS: FlowStep[] = [
  { label: "A acquires", detail: "lease 10 s", tone: "success" },
  { label: "A checks", detail: "“8 s left, fine”", tone: "neutral" },
  { label: "GC pause", detail: "A frozen 15 s", tone: "side" },
  { label: "Lease expires", detail: "B acquires", tone: "side" },
  { label: "A wakes, writes", detail: "over B’s data", tone: "failure" },
];

export const PAUSE_CAUSES: Term[] = [
  {
    term: "Stop-the-world garbage collection",
    detail: "Every thread stops. Modern collectors (G1, ZGC, Shenandoah) keep most pauses short, but a pause is never bounded to zero, and a full GC on a large heap can take seconds.",
  },
  {
    term: "The machine, not the process",
    detail: "Swapping to disk, a VM paused for live migration, a container throttled by its CPU quota, a laptop lid closed: the process can’t tell it was stopped.",
  },
  {
    term: "The network",
    detail: "A packet can sit in a queue or be retransmitted long after it was sent. The request you gave up on can still arrive, after the lock has moved on.",
  },
  {
    term: "Clocks",
    detail: "Redis expires keys by wall-clock time, not a monotonic clock (Redis’s own docs warn about this): a clock step on the server can end a lease early.",
  },
];

export const FENCING_SQL = `-- The storage service keeps the highest token it has accepted for each report,
-- and applies a write only if its token is at least that high.
-- One statement, so the check and the write can't be interleaved.
UPDATE reports
SET    body        = :body,
       fence_token = :token
WHERE  id = :reportId
  AND  fence_token <= :token;
-- 0 rows updated: a newer lock holder has already written. Stop: our lock is stale.`;

export const FENCED_KOTLIN = `// Redisson's RFencedLock: every acquisition returns a higher token (an INCR in Redis).
val lock = redisson.getFencedLock("lock:report")
val token: Long = lock.tryLockAndGetToken(5, TimeUnit.SECONDS) ?: return  // null: not acquired

try {
    val updated = jdbc.update(
        "UPDATE reports SET body = ?, fence_token = ? WHERE id = ? AND fence_token <= ?",
        render(loadData()), token, reportId, token,
    )
    if (updated == 0) log.warn("stale lock token reportId={} token={}", reportId, token)
} finally {
    lock.unlock()
}`;

export const TOKEN_SOURCES: DataTableRow[] = [
  row(
    "redis",
    "Redis",
    <span key="s">
      <code>INCR</code> on a counter key (Redisson’s <code>RFencedLock</code> does this)
    </span>,
    "Only as durable as the counter: an asynchronous failover can lose the increment and issue the same token twice",
  ),
  row(
    "zk",
    "ZooKeeper",
    "The lock node’s czxid (the transaction id that created it), its sequence number, or a znode version",
    "Committed on a quorum before the client hears back, so a new leader never reissues one",
  ),
  row(
    "etcd",
    "etcd",
    "The revision of the lock key (etcd’s docs read Kleppmann’s fencing token as the revision number)",
    "Raft-replicated; revisions only grow",
  ),
  row(
    "chubby",
    "Google Chubby (2006)",
    "A sequencer: an opaque string naming the lock, its mode and a generation number, checked by servers",
    "The design Kleppmann’s fencing token is modelled on",
  ),
  row(
    "db",
    "The database itself",
    "A version column or a sequence, bumped by the claim",
    "As on the distributed transactions page: the claim and the check live in one store",
  ),
];

export const CURATOR_KOTLIN = `// Apache Curator: InterProcessMutex implements ZooKeeper's lock recipe
// (ephemeral sequential nodes, each waiter watching only its predecessor).
val client = CuratorFrameworkFactory.newClient(
    "zk1:2181,zk2:2181,zk3:2181", ExponentialBackoffRetry(1000, 3),
)
client.start()

val mutex = InterProcessMutex(client, "/locks/report")
if (mutex.acquire(5, TimeUnit.SECONDS)) {
    try {
        // The holder is the lowest node; its czxid only ever grows: use it as the fencing token.
        val token = client.checkExists().forPath(mutex.participantNodes.first())!!.czxid
        writeReport(token)
    } finally {
        mutex.release()
    }
}

// Curator's advice: watch connection state. After SUSPENDED you can't be sure you
// still hold the lock until RECONNECTED; after LOST you no longer hold it.
client.connectionStateListenable.addListener { _, state ->
    if (state == ConnectionState.SUSPENDED || state == ConnectionState.LOST) stopWriting()
}`;

export const ZK_RECIPE: React.ReactNode[] = [
  <>
    Create a node under the lock path with the <strong>ephemeral</strong> and <strong>sequential</strong> flags:{" "}
    <code>/locks/report/lock-0000000007</code>. Ephemeral means it is deleted when your session ends; sequential means ZooKeeper
    appends an increasing number.
  </>,
  <>
    List the children (without a watch). If yours has the <strong>lowest number</strong>, you hold the lock.
  </>,
  <>
    Otherwise set a watch on <strong>the node just before yours</strong>, not on the parent, and wait. When it disappears, list again.
    Watching only the predecessor means a release wakes one waiter, not all of them (the herd effect).
  </>,
  <>
    To release, delete your node. If you crash or your session expires, ZooKeeper deletes it for you, so there are no stuck locks
    waiting for a TTL.
  </>,
];

export const ETCD_SHELL = `# etcd v3.6. A lease: a TTL the client must keep alive, or everything attached to it is deleted
etcdctl lease grant 10
# lease 694d77aa9e38260f granted with TTL(10s)

# etcdctl lock opens its own session (a lease, --ttl 10 s by default, kept alive while it runs),
# takes the lock through the concurrency API, runs the command, then releases
etcdctl lock /locks/report ./generate-report.sh`;

export const REDLOCK_STEPS: React.ReactNode[] = [
  <>
    Run <strong>N independent Redis masters</strong> (the docs use N = 5), with no replication between them.
  </>,
  <>
    Note the current time, then <code>SET key value NX PX ttl</code> on all N in parallel, with a short per-node timeout (a few to
    tens of milliseconds for a 10 s TTL).
  </>,
  <>
    The lock is acquired only if a <strong>majority</strong> (3 of 5) said OK and the elapsed time is less than the TTL. Its validity
    is the TTL minus the time spent acquiring (and a small allowance for clock drift).
  </>,
  <>Otherwise, unlock all N (even those that seemed to fail) and retry after a random delay.</>,
];

export const DEBATE_ROWS: DataTableRow[] = [
  row(
    "pause",
    "Process pauses and network delay",
    "A pause or delay after acquiring can outlast the lease; two clients then both think they hold the lock",
    "True of every lock that expires on its own, not only Redlock; Redlock’s elapsed-time check covers delays during acquisition",
  ),
  row(
    "fencing",
    "Fencing tokens",
    "Redlock generates no monotonic token, so it can’t fence; use a lock service that can",
    "If the storage can check tokens, it is already doing the hard part; a random token with check-and-set works there too",
  ),
  row(
    "clocks",
    "Clocks",
    "Expiry relies on wall-clock time; a clock jump on one node can let a second client in",
    "Agreed that Redis should use a monotonic clock; Redlock only needs clocks to run at about the same rate, with sane operations",
  ),
  row(
    "model",
    "System model",
    "Safe only in a synchronous model (bounded delays, pauses and drift); a correctness lock should be safe in an asynchronous one",
    "Real systems mostly behave within bounds; invites testing (Jepsen) rather than rejecting it",
  ),
  row(
    "verdict",
    "Verdict",
    "Too heavy for efficiency, not safe enough for correctness: one Redis node, or ZooKeeper plus fencing",
    "Safe enough for mutual exclusion under realistic assumptions",
  ),
];

export const WATCHDOG_LUA = `-- Renew only if the lock is still ours (the pattern behind lease renewal)
-- KEYS[1] = lock key, ARGV[1] = our token, ARGV[2] = new TTL in ms
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('pexpire', KEYS[1], ARGV[2])
else
    return 0
end`;

export const PRACTICAL: Term[] = [
  {
    term: "Granularity",
    detail:
      "Lock the smallest thing that has to be exclusive: lock:report:2026-12-24, not lock:reports. A coarse lock serialises unrelated work; a lock per entity scales with the number of entities.",
  },
  {
    term: "Two timeouts, not one",
    detail:
      "How long you wait to acquire (tryLock’s wait time) and how long the lease lasts once you have it. Waiting forever turns a stuck holder into a stuck fleet; a lease shorter than the work invites the pause problem; a very long lease means a crashed holder blocks everyone for that long.",
  },
  {
    term: "Reentrancy",
    detail:
      "Can the holder acquire again without deadlocking itself? A bare SET NX can’t (the second SET fails). Redisson’s RLock and Curator’s InterProcessMutex count re-acquisitions by the same thread; PostgreSQL advisory locks stack per session, one unlock per lock.",
  },
  {
    term: "Fairness",
    detail:
      "SET NX with retries has none: whoever retries at the right moment wins, so a waiter can starve. ZooKeeper’s sequential nodes are first-come, first-served by construction; Redisson has a separate fair lock that queues waiters.",
  },
  {
    term: "Deadlocks across services",
    detail:
      "Service 1 holds lock X and wants Y; service 2 holds Y and wants X. No database detects this across services. Acquire in a fixed global order, use tryLock with a wait timeout and back off, and keep leases so a dead holder eventually frees its locks.",
  },
];

export const PARTITION_ROWS: DataTableRow[] = [
  row(
    "redis",
    "Single Redis",
    "A holder cut off from Redis keeps working until it notices; its key expires after the TTL and a worker on the other side takes the lock. Two holders unless fenced",
  ),
  row(
    "redis-replica",
    "Redis with a replica",
    "If the partition triggers a failover, the promoted replica may not have the latest lock keys (asynchronous replication): a second holder at once",
  ),
  row(
    "redlock",
    "Redlock",
    "A client that can reach only a minority can’t acquire. A holder partitioned away keeps its keys until they expire, so others wait up to a TTL",
  ),
  row(
    "zk",
    "ZooKeeper / etcd",
    "The minority side of the ensemble stops serving. A client cut off from the majority can’t renew its session or lease; once it expires the lock moves, so the cut-off holder must stop or be fenced",
  ),
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "cron",
    "A scheduled job must run once, though the service has 10 instances",
    "A Redis lock with a TTL (or ShedLock on the database); make the job idempotent",
    "Efficiency: a rare double run only wastes work",
  ),
  row(
    "leader",
    "One writer / leader for a partition or shard",
    "ZooKeeper or etcd election, epoch or revision as a fencing token checked by followers or storage",
    "Correctness: two leaders means split brain",
  ),
  row(
    "booking",
    "Ticketmaster: hold a seat for 10 minutes",
    "Not a lock service: a conditional UPDATE with an expiry on the seat row, or a Redis key with a TTL plus a database check at payment",
    "The hold is data with an expiry; the database decides the final sale",
  ),
  row(
    "inventory",
    "Decrement stock across many app servers",
    "An atomic decrement in the database or Redis, not a lock around read-modify-write",
    "One atomic operation needs no lock at all",
  ),
  row(
    "file",
    "Several workers compact the same file in object storage",
    "Lease plus fencing token, or a conditional write (If-Match / generation precondition) on the object",
    "Correctness, and object stores do offer compare-and-set",
  ),
];

const NONE = "No lock: idempotency / unique constraint";
const DB = "Database lock (FOR UPDATE / advisory)";
const REDIS = "Single-node Redis lock";
const CONSENSUS = "ZooKeeper / etcd lock + fencing";
const REDLOCK = "Redlock";

export const DECIDE_OPTIONS = [NONE, DB, REDIS, CONSENSUS, REDLOCK];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What does a double run cost: wasted work (efficiency) or corrupt data (correctness)?",
    answers: {
      [NONE]: "Either; best when you can make the second attempt harmless",
      [DB]: "Correctness, when the protected data is in that same database",
      [REDIS]: "Efficiency: an occasional double run is acceptable",
      [CONSENSUS]: "Correctness, across systems, with the resource checking tokens",
      [REDLOCK]: "Efficiency, if you want it to survive one Redis node failing",
    },
    examples: {
      [NONE]: "A payment API: a unique idempotency key means a retried charge is a no-op",
      [DB]: "Monthly invoicing: lock the account row, write invoice rows, commit",
      [REDIS]: "Ten instances, one nightly cache warm-up; twice is merely wasteful",
      [CONSENSUS]: "HBase / Kafka-before-KRaft style master election via ZooKeeper",
      [REDLOCK]: "De-duplicating expensive thumbnail renders across a fleet",
    },
  },
  {
    question: "What infrastructure do you already run?",
    answers: {
      [NONE]: "Nothing new: a constraint or a condition in the existing store",
      [DB]: "A relational database every worker already talks to",
      [REDIS]: "Redis, already there for caching",
      [CONSENSUS]: "ZooKeeper or etcd (e.g. you run Kubernetes, which runs etcd)",
      [REDLOCK]: "Five independent Redis masters you would add just for this",
    },
    examples: {
      [NONE]: "An order service adds UNIQUE (order_id) to its outbox table",
      [DB]: "A Spring app uses ShedLock with its PostgreSQL table for scheduled jobs",
      [REDIS]: "A Node.js API reuses its ElastiCache Redis for a per-user rate-limit lock",
      [CONSENSUS]: "Kubernetes controllers elect a leader with a Lease object stored in etcd",
      [REDLOCK]: "Rare in practice; Redisson deprecated its RedLock object",
    },
  },
  {
    question: "Which failures must it survive?",
    answers: {
      [NONE]: "Any: there is no lock to lose",
      [DB]: "As available as the database; a dead session releases its locks",
      [REDIS]: "Not a Redis failover: async replication can lose the key",
      [CONSENSUS]: "A minority of the ensemble failing; pauses need the fencing token",
      [REDLOCK]: "A minority of Redis nodes failing, under timing assumptions",
    },
    examples: {
      [NONE]: "A consumer crashes mid-message; the redelivery hits the dedup table",
      [DB]: "An app server dies holding pg_advisory_lock; its connection closes and the lock is freed",
      [REDIS]: "The primary fails over and two cron runs overlap once: tolerable",
      [CONSENSUS]: "One of three ZooKeeper servers is rebooted; locks carry on",
      [REDLOCK]: "One of five Redis nodes restarts; clients still reach 3 of 5",
    },
  },
  {
    question: "How much latency can each acquisition add?",
    answers: {
      [NONE]: "None beyond the write itself",
      [DB]: "A round trip, plus waiting; and one connection held per waiter",
      [REDIS]: "Sub-millisecond on a LAN: one round trip",
      [CONSENSUS]: "A quorum write (a few ms on a LAN); fine per job, not per request",
      [REDLOCK]: "N parallel round trips; the slowest of the majority decides",
    },
    examples: {
      [NONE]: "A checkout insert that fails fast on a duplicate key",
      [DB]: "A batch job that takes minutes; a few ms to lock is noise",
      [REDIS]: "A per-request lock on a hot path, e.g. one refresh of an expired cache entry",
      [CONSENSUS]: "Electing a leader once, then serving many requests",
      [REDLOCK]: "Locking a render job that runs for seconds",
    },
  },
  {
    question: "Can the protected resource check a fencing token?",
    answers: {
      [NONE]: "Not needed: the resource itself rejects the duplicate",
      [DB]: "Not needed when the work is inside the locking transaction",
      [REDIS]: "Usually not used; add a token only if storage checks it",
      [CONSENSUS]: "Yes, required: zxid / revision checked on every write",
      [REDLOCK]: "No monotonic token by itself (Kleppmann’s main objection)",
    },
    examples: {
      [NONE]: "INSERT … ON CONFLICT DO NOTHING on a payments table",
      [DB]: "SELECT … FOR UPDATE, then UPDATE in the same transaction",
      [REDIS]: "Sending a digest email: there is nothing to check a token",
      [CONSENSUS]: "A storage service storing the highest epoch and rejecting older leaders",
      [REDLOCK]: "Writing to S3 under Redlock: a paused holder can still overwrite",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Releasing with a plain DEL",
    consequence:
      "If your lease expired and someone else now holds the key, you delete their lock. Release with compare-and-delete: DELEX … IFEQ (Redis 8.4+) or the Lua script.",
  },
  {
    mistake: "SETNX followed by EXPIRE as two commands",
    consequence:
      "A crash between them leaves a key with no expiry: a lock nobody ever releases. Use SET key value NX PX ttl, one atomic command.",
  },
  {
    mistake: "Using a fixed value such as \"locked\" or the hostname",
    consequence: "Two acquisitions by different threads or after a restart look the same, so one can release the other’s lock. Use a random value per acquisition.",
  },
  {
    mistake: "Checking “is my lease still valid?” right before writing",
    consequence: "A pause can strike between the check and the write. Only the resource, at the moment it applies the write, can decide; that is what fencing does.",
  },
  {
    mistake: "Treating a Redis lock as a correctness guarantee",
    consequence:
      "A GC pause, a delayed packet or a failover with asynchronous replication gives two holders. Use it for efficiency, or fence every write.",
  },
  {
    mistake: "Generating fencing tokens somewhere that can lose them",
    consequence: "A counter on an asynchronously replicated Redis can be reissued after failover, and equal tokens pass the check. Tokens must come from a durable, linearizable source.",
  },
  {
    mistake: "A lease shorter than the work, with no renewal",
    consequence: "Every slow run lets a second worker in. Either renew (a watchdog) or size the lease well above the worst-case run, and fence anyway.",
  },
  {
    mistake: "Adding a distributed lock where the database could decide",
    consequence: "A unique constraint or a conditional UPDATE is atomic, durable and already there. A lock service is new infrastructure and a new failure mode.",
  },
  {
    mistake: "Ignoring Curator’s SUSPENDED state (or etcd lease loss)",
    consequence: "The client keeps writing as if it held the lock while its session may already have expired. Stop on SUSPENDED or LOST.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "First ask whether you need a lock at all: a unique constraint, a conditional update, a single owner per partition or idempotent work often removes the race with no lock service.",
  "Efficiency locks stop duplicate work and can fail now and then; correctness locks protect data and must never fail. They need different tools.",
  "Each step up the chain fixes the one before: an in-process lock covers one JVM; a database lock covers every process that shares that database; a Redis lock covers any process, but its lease can expire under a living holder.",
  "Any lock that expires on its own (Redis TTL, ZooKeeper session, etcd lease) can end while its holder is paused or its packets are delayed. The holder can’t detect this in time.",
  "Fencing tokens make that safe: a number that grows with every acquisition, sent with every write, and checked by the resource, which rejects anything lower than it has seen.",
  "ZooKeeper and etcd give a lock that survives failover (quorum-committed) and a natural token (czxid, revision). Redlock tolerates Redis node failures but relies on timing and has no token; Kleppmann and antirez still disagree on whether that is enough.",
  "In an interview: say whether the lock is for efficiency or correctness, how it is released (lease, session), what happens on a pause or partition, and where the fencing check lives.",
];
