/** Text and data for the database scaling page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const CHAPTERS = [
  { number: 1, title: "Replication" },
  { number: 2, title: "Partitioning and sharding" },
  { number: 3, title: "Combining them" },
  { number: 4, title: "When not to shard" },
  { number: 5, title: "How to decide" },
];

export const THREE_WORDS = `Replication            → every node holds ALL the data
Sharding               → each node holds SOME OF THE ROWS
Vertical partitioning  → each node holds SOME OF THE COLUMNS`;

export const BOTTLENECKS: DataTableRow[] = [
  row("reads", <strong key="s">Read throughput</strong>, "CPU pegged on reads, queries queueing", "Read replicas, caching", "Sharding (adds complexity for nothing)"),
  row("writes", <strong key="s">Write throughput</strong>, "Replication lag climbing, write queue growing", "Sharding", <>Read replicas (every replica does <em key="e">all</em> the writes)</>),
  row("size", <strong key="s">Dataset size</strong>, "Disk full, backups take a day, index no longer fits in RAM", "Sharding, archiving, vertical partitioning", "Replication (each copy is just as big)"),
  row("availability", <strong key="s">Availability</strong>, "One machine dying = outage", "Replication + failover", <>Sharding (more machines = <em key="e">more</em> things that can fail)</>),
  row("latency", <strong key="s">Latency for distant users</strong>, "Users in Sydney hitting a Virginia database", "Geo-replication, multi-leader", "Sharding by anything other than region"),
  row("width", <strong key="s">Row width</strong>, "A few huge BLOB columns dragging every query", "Vertical partitioning, moving BLOBs to object storage", "Sharding"),
];

export const LIBRARY_ANALOGY: AnalogyItem[] = [
  { analogy: "A library chain keeps the same book at three branches", stands_for: "each replica holds the full dataset" },
  { analogy: "You can borrow it from whichever branch is nearest", stands_for: "read from any replica" },
  { analogy: "which is why the chain handles far more borrowers than one branch could", stands_for: "replication scales reads" },
  { analogy: "But only head office publishes new editions", stands_for: "all writes go to the leader" },
  { analogy: "and it takes a day for a new edition to reach the branches", stands_for: "replication lag" },
  { analogy: "so for a day a branch hands you the old edition while insisting it’s current", stands_for: "a stale read" },
  { analogy: "Adding a fourth branch doesn’t help head office publish faster", stands_for: "replicas don’t scale writes" },
];

export const SYNC_ASYNC: DataTableRow[] = [
  row("sync", <strong key="s">Synchronous</strong>, "Yes, before acking the client", "Slower: bounded by the slowest follower", "No acknowledged write lost", <>If the sync follower is down, writes <strong key="b">block</strong></>),
  row("async", <strong key="s">Asynchronous</strong>, "No, acks immediately", "Fast", <>Writes not yet shipped are <strong key="b">lost</strong></>, "Leader keeps accepting writes regardless"),
  row("semi", <strong key="s">Semi-synchronous</strong>, <>Waits for <em key="e">one</em> of N</>, "Middle", "Safe if that one survives", "Best practical compromise"),
];

export const READ_YOUR_WRITES_CODE = `// Route reads to the leader briefly after a user writes, so they see their own change.
private val readYourWritesWindow = Duration.ofSeconds(5)

fun profileFor(userId: String): Profile {
    val source = if (writeTracker.wroteWithin(userId, readYourWritesWindow)) leader
                 else replicas.next()
    return source.loadProfile(userId)
}`;

export const SHIPPING: DataTableRow[] = [
  row("statement", <strong key="s">Statement-based</strong>, "The literal SQL", <><code key="a">NOW()</code>, <code key="b">RAND()</code> and auto-increment produce <em key="e">different</em> results on the replica</>),
  row("wal", <strong key="s">WAL / physical</strong>, "Byte-level changes to storage pages", "Tightly coupled to the storage engine version: often blocks a zero-downtime major upgrade"),
  row("logical", <strong key="s">Logical / row-based</strong>, "The changed rows themselves", "Decoupled from the storage format; the basis of CDC and Debezium-style pipelines"),
];

export const SPLIT_WHERE: DataTableRow[] = [
  row("app", <strong key="s">In the application</strong>, <>Two <code key="c">DataSource</code>s, chosen per transaction</>, "No new infrastructure; you control the rules", "Every service reimplements it; easy to get read-your-writes wrong"),
  row("proxy", <strong key="s">In a proxy</strong>, "ProxySQL, pgpool-II, MaxScale or RDS Proxy in front of the cluster", "Language-agnostic, one place to change, can route by SQL statement", "Another hop to operate; statement-based routing misjudges edge cases"),
  row("endpoint", <strong key="s">At the endpoint</strong>, "The provider gives you a writer and a reader DNS name (Aurora, Cloud SQL)", "Trivial to adopt; failover handled for you", "Coarse: you still choose an endpoint per connection"),
];

export const ROUTING_DATASOURCE_CODE = `// Spring sets the read-only flag before the DataSource is consulted,
// so the routing key is simply "is this transaction read-only?".
class ReadWriteRoutingDataSource : AbstractRoutingDataSource() {
    override fun determineCurrentLookupKey(): Any =
        if (TransactionSynchronizationManager.isCurrentTransactionReadOnly()) "replica" else "primary"
}

@Service
class OrderService(private val orders: OrderRepository) {

    @Transactional(readOnly = true)                 // → replica
    fun findOrders(customerId: String): List<Order> = orders.findByCustomerId(customerId)

    @Transactional                                   // → primary
    fun placeOrder(order: Order): Order = orders.save(order)
}`;

export const LAG_FALLBACK_CODE = `fun readSource(): DataSource =
    replicas.firstOrNull { it.lag() < maxAcceptableLag } ?: primary   // fall back rather than serve stale data`;

export const PURPOSE_REPLICAS: DataTableRow[] = [
  row("analytics", <strong key="s">Analytics replica</strong>, "Long reporting queries that would otherwise disturb the primary’s buffer cache"),
  row("delayed", <strong key="s">Delayed replica</strong>, <>Kept an hour behind on purpose, so an accidental <code key="c">DELETE</code> can be recovered before it replicates</>),
  row("cascading", <strong key="s">Cascading replica</strong>, "Replicates from another replica, so a large fan-out doesn’t burden the primary"),
];

export const CONFLICTS: DataTableRow[] = [
  row("lww", <strong key="s">Last write wins (LWW)</strong>, "The highest timestamp survives", <><strong key="b">Silent data loss</strong>, and clock skew decides your business logic</>),
  row("crdt", <strong key="s">CRDTs</strong>, "Data structures that merge deterministically", "Only works for structures that fit the model (counters, sets, text)"),
  row("merge", <strong key="s">Application-level merge</strong>, "You write the merge function", "Correct, but you must handle every field"),
  row("avoid", <strong key="s">Avoidance</strong>, "Route all writes for a given record to one leader", "Loses the benefit exactly when a region fails over"),
];

export const TERMS: DataTableRow[] = [
  row("vertical", <strong key="s">Vertical partitioning</strong>, "Columns", "Tables, or machines"),
  row("horizontal", <strong key="s">Horizontal partitioning</strong>, "Rows", "Usually within one database instance"),
  row("sharding", <strong key="s">Sharding</strong>, "Rows", <strong key="b">Across independent machines</strong>),
];

export const PARTITION_SQL = `CREATE TABLE orders (
    order_id    BIGINT,
    created_at  TIMESTAMP NOT NULL,
    total       NUMERIC(12,2)
) PARTITION BY RANGE (created_at);

CREATE TABLE orders_2026_08 PARTITION OF orders
    FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');`;

export const VERTICAL_SQL = `-- Hot: tiny, read on every request
CREATE TABLE users (
    user_id  BIGINT PRIMARY KEY,
    email    VARCHAR(255) NOT NULL,
    name     VARCHAR(255) NOT NULL
);

-- Cold: large, read rarely
CREATE TABLE user_profiles (
    user_id      BIGINT PRIMARY KEY REFERENCES users(user_id),
    bio          TEXT,
    avatar_blob  BYTEA
);`;

export const HOSPITAL_ANALOGY: AnalogyItem[] = [
  { analogy: "A hospital keeps a thin front sheet with the name and patient number at reception", stands_for: "hot columns, read constantly" },
  { analogy: "and the bulky X-ray films in the basement archive", stands_for: "cold columns, large and rarely read" },
  { analogy: "linked by patient number", stands_for: "the join key" },
  { analogy: "The receptionist doesn’t haul films upstairs to check a phone number", stands_for: "hot queries no longer drag cold data through memory" },
];

export const RANGE_HASH: DataTableRow[] = [
  row("split", "Split on", <>The ordered key itself (<code key="c">A–H</code>, <code key="d">I–P</code>, <code key="e">Q–Z</code>)</>, <code key="c">hash(key) mod partitions</code>),
  row("scans", "Range scans", <><strong key="s">One shard</strong>: efficient</>, <><strong key="s">Every shard</strong>: scatter-gather</>),
  row("writes", "Write distribution", "Skewed if keys are sequential", "Even"),
  row("failure", "Classic failure", <>A timestamp or auto-increment key → <strong key="s">all writes hit the newest shard</strong>, and the others sit idle</>, "“Give me last week’s orders” touches every shard"),
  row("used", "Used by", "HBase, Bigtable, MongoDB (range mode)", "Cassandra, DynamoDB, MongoDB (hashed mode)"),
];

export const DIRECTORY_EXAMPLE = `tenant_id  →  shard
─────────────────────
acme          shard_3
globex        shard_3
initech       shard_7      ← moved here last month; nothing else had to change
bigcorp       shard_9      ← large enough to get a shard to itself`;

export const TECHNIQUES: DataTableRow[] = [
  row("range", <strong key="s">Range</strong>, "Calculated", "Automatic splits", "Range boundary shift", "Ordered scans, time-series with a hashed prefix"),
  row("hash", <strong key="s">Hash</strong>, "Calculated", "Painful unless partitions are fixed", <strong key="b">No</strong>, "Uniform point-lookup workloads"),
  row("ring", <strong key="s">Consistent hashing</strong>, "Calculated", <><code key="c">~1/N</code> moves</>, "No", "Fleets where nodes come and go"),
  row("directory", <strong key="s">Directory</strong>, "Lookup + cache", "Trivially flexible", <strong key="b">Yes</strong>, "Multi-tenant SaaS with uneven tenants"),
  row("entity", <strong key="s">Entity group</strong>, "Either", "Follows the underlying mechanism", "Depends", "Anything with a natural ownership boundary"),
  row("geo", <strong key="s">Geo</strong>, "Calculated", "Rare, and manual", "On relocation", "Data-residency requirements"),
];

export const SALTING_CODE = `private const val BUCKETS = 16

fun recordLike(postId: String) {
    val bucket = Random.nextInt(BUCKETS)            // one write, now spread over 16 partitions
    db.increment("likes:$postId:%02d".format(bucket))
}

fun likeCount(postId: String): Long =
    (0 until BUCKETS).sumOf { bucket ->             // 16 reads plus a merge
        db.get("likes:$postId:%02d".format(bucket))
    }`;

export const SALT_MERGES: DataTableRow[] = [
  row("counter", "Counter", "Sum the buckets", "✅"),
  row("set", "Follower set", "Union", "✅"),
  row("feed", "Recent-activity feed", "Merge-sort", "✅"),
  row("stock", "“Reserve the last unit of stock”", "—", "❌"),
];

export const STADIUM_ANALOGY: AnalogyItem[] = [
  { analogy: "A stadium shop sells the one souvenir everybody wants from a single till", stands_for: "one key, one partition" },
  { analogy: "so it opens 16 tills selling the same item", stands_for: "16 salted keys for one logical key" },
  { analogy: "and each customer picks a till at random", stands_for: "a random suffix at write time" },
  { analogy: "No single till knows the day’s total, so the manager visits all 16 and adds up", stands_for: "scatter-read and merge" },
  {
    analogy: "and can’t enforce “stop at exactly 5,000 sold” without a stock-take that’s stale before it finishes",
    stands_for: "no atomic conditional update on the logical value",
  },
];

export const SALT_ALTERNATIVES: DataTableRow[] = [
  row("local", <strong key="s">Local aggregation</strong>, <>Buffer in memory and flush one write per second per instance. Very often the best answer: 200k increments/s across 50 instances becomes 50 writes/s with <strong key="b">no read fan-out at all</strong>. Cost: whatever is buffered is lost if an instance dies</>),
  row("cache", <strong key="s">Cache in front</strong>, <>When the <em key="e">reads</em> are hot rather than the writes</>),
  row("dedicated", <strong key="s">A dedicated shard for that entity</strong>, "When one tenant is permanently huge: give it hardware rather than splitting its keys (directory sharding)"),
  row("time", <strong key="s">Time bucketing</strong>, <>Suffix a window (<code key="c">likes:post123:2026-08-31T12</code>) instead of a random number, when you also want to bound partition size; reads of the current window touch one bucket</>),
  row("crdt", <strong key="s">Native / CRDT counters</strong>, "Cassandra counters accumulate per replica and sum on read: salting implemented inside the database"),
  row("hll", <strong key="s">Approximate structures</strong>, "HyperLogLog, when an exact count was never actually required"),
];

export const MOD_N_CODE = `// BAD: the shard for almost every key changes when nodeCount changes.
fun shardFor(key: String, nodeCount: Int): Int =
    Math.floorMod(key.hashCode(), nodeCount)`;

export const FIXED_PARTITIONS_CODE = `// Chosen once, at design time, and never changed.
private const val LOGICAL_PARTITIONS = 1024

fun partitionFor(shardKey: String): Int =
    Math.floorMod(hash64(shardKey), LOGICAL_PARTITIONS)

// A separate, mutable mapping — this is what changes when you add capacity.
fun nodeFor(partition: Int): NodeId = partitionMap[partition]`;

export const ROUTING: DataTableRow[] = [
  row("client", <strong key="s">Client-side</strong>, "The client library holds the topology and connects directly", "Cassandra drivers, Kafka clients"),
  row("proxy", <strong key="s">Proxy / router tier</strong>, "A middle tier parses queries and routes them", <>Vitess, <code key="c">mongos</code>, ProxySQL</>),
  row("any", <strong key="s">Any-node coordinator</strong>, "Hit any node; it forwards to the right one", "Cassandra, Elasticsearch"),
];

export const INDEXES: DataTableRow[] = [
  row("local", <strong key="s">Local (document-partitioned)</strong>, "Each shard indexes only its own rows", <><strong key="b">Scatter-gather</strong>: query every shard, merge</>, "Cheap: one shard, one transaction"),
  row("global", <strong key="s">Global (term-partitioned)</strong>, "The index itself is sharded by the indexed term", <strong key="b">One shard</strong>, <>Expensive: the write must update an index on a <em key="e">different</em> shard, so it’s a distributed write and usually async</>),
];

export const BREAKS: DataTableRow[] = [
  row("joins", <strong key="s">Cross-shard joins</strong>, "No shard can join against data it doesn’t have", "Denormalise; join in the application; or keep related rows on the same shard"),
  row("acid", <strong key="s">ACID across shards</strong>, "Single-shard transactions still work; multi-shard needs 2PC", "2PC (slow, blocking on coordinator failure), or a saga"),
  row("unique", <strong key="s">Global uniqueness</strong>, <>A <code key="c">UNIQUE</code> constraint on <code key="d">email</code> only holds within a shard</>, "Shard by the unique column, or a separate uniqueness-registry service"),
  row("ids", <strong key="s">Auto-increment IDs</strong>, "Two shards would generate the same ID", "UUIDv7 / ULID (sortable, no coordination), Snowflake IDs, or per-shard offsets"),
  row("agg", <strong key="s">COUNT / SUM / ORDER BY over everything</strong>, "Must query all shards and merge", "Pre-aggregate; accept approximation; use a separate analytics store"),
  row("paging", <strong key="s">Deep pagination</strong>, "Page 50 across 16 shards needs 50 pages from each, merged", "Cursor-based pagination on the shard key"),
  row("ops", <strong key="s">Operational simplicity</strong>, "Schema migrations, backups and restores now run N times and can partially fail", "Automation, and treating the topology as code"),
];

export const SITUATION = `orders table          1.2 TB
peak write rate       8,000 writes/sec
instance              64 vCPU, 256 GB RAM   ← already the large one
working set           no longer fits in RAM; disk reads climbing
nightly backup        9 hours and growing`;

export const REJECTED: DataTableRow[] = [
  row("order", <code key="c">order_id</code>, "Kills the 71% query: every customer-orders read becomes scatter-gather"),
  row("created", <code key="c">created_at</code>, <>Range-sharded on a timestamp, <strong key="s">100% of writes land on the newest shard</strong>. The worst possible choice, and the most commonly proposed one</>),
  row("region", <code key="c">region</code>, "Cardinality ~6, and one region is 60% of traffic: a permanent hot spot"),
];

export const ORDER_ID_CODE = `// customer_id is known when the order is created, so stamp its partition into the ID.
fun newOrderId(customerId: String): String =
    "%04d-%s".format(partitionFor(customerId), Ulid.next())   // "0731-01J9Z3K…"

// Routing a lookup is then pure string parsing — no directory, no fan-out.
fun partitionOf(orderId: String): Int = orderId.substringBefore('-').toInt()`;

export const LEFTOVERS: DataTableRow[] = [
  row("ops", "Ops dashboard (5%)", "Local secondary index + scatter-gather, capped page size, on replicas only. Rare and internal, so fan-out is acceptable"),
  row("analytics", "Analytics (2%)", "Stream changes out via CDC to a warehouse. Analytics should never have been on the transactional store"),
  row("email", "Global unique email", "Doesn’t hold across shards: a separate uniqueness registry keyed by email"),
];

export const RESULT = `per node       150 GB, ~1,000 writes/sec      ← comfortably in RAM again
single-shard   93% of queries
scatter-gather 5% (internal dashboards only)
transactions   still ACID within one customer`;

export const LADDER: DataTableRow[] = [
  row("1", "1", <strong key="s">Add the missing index</strong>, "Often 100×+", "Hours"),
  row("2", "2", <><strong key="s">Fix the queries</strong>: N+1, <code key="c">SELECT *</code>, missing pagination</>, "Large", "Days"),
  row("3", "3", <strong key="s">Cache</strong>, "Removes most read load", "Days"),
  row("4", "4", <><strong key="s">Vertical scaling</strong>: a bigger machine</>, "Cloud instances go to hundreds of cores and TBs of RAM", "Hours, and it’s just money"),
  row("5", "5", <strong key="s">Read replicas</strong>, "Scales reads to N×", "Days"),
  row("6", "6", <strong key="s">Native table partitioning</strong>, "Prunes scans, makes deletes cheap", "Days, reversible"),
  row("7", "7", <><strong key="s">Move the heavy things out</strong>: BLOBs to object storage, search to Elasticsearch, analytics to a warehouse</>, "Often removes the pressure entirely", "Weeks"),
  row("8", "8", <strong key="s">Shard</strong>, "Scales writes and storage without limit", "Months, irreversible"),
];

export const REPLICATION = "Replication";
export const SHARDING = "Sharding";
export const TECHNIQUE_ROWS: DecisionRow[] = [
  {
    question: "Is the pain reads or writes?",
    answers: { [REPLICATION]: "Reads", [SHARDING]: "Writes" },
    examples: { [REPLICATION]: "A news site: one write when an article is published, 2M reads", [SHARDING]: "An IoT platform ingesting 500k sensor readings a second" },
  },
  {
    question: "Does the dataset still fit on one machine?",
    answers: { [REPLICATION]: "Yes", [SHARDING]: "No" },
    examples: { [REPLICATION]: "A 200 GB e-commerce catalogue", [SHARDING]: "40 TB of clickstream events" },
  },
  {
    question: "Is downtime of one node acceptable?",
    answers: { [REPLICATION]: "No: you need failover", [SHARDING]: "Irrelevant: shard for capacity, replicate for uptime" },
    examples: { [REPLICATION]: "A payments ledger", [SHARDING]: "Any large system does both" },
  },
  {
    question: "Are users geographically spread?",
    answers: { [REPLICATION]: "Yes: put replicas near them", [SHARDING]: "Only if the data can be partitioned by region" },
    examples: { [REPLICATION]: "A SaaS app with EU and US users reading shared reference data", [SHARDING]: "A platform where EU user data must stay in the EU" },
  },
];

export const SYNC = "Synchronous";
export const ASYNC = "Asynchronous";
export const SYNC_ROWS: DecisionRow[] = [
  {
    question: "Is losing the last few seconds of writes acceptable?",
    answers: { [SYNC]: "No", [ASYNC]: "Yes" },
    examples: { [SYNC]: "Bank transfers, order payments, inventory decrements", [ASYNC]: "Analytics events, activity feeds, view counters" },
  },
  {
    question: "Can you afford write latency bounded by the slowest replica?",
    answers: { [SYNC]: "Yes", [ASYNC]: "No" },
    examples: { [SYNC]: "Low-volume, high-value writes", [ASYNC]: "High-throughput ingestion" },
  },
  {
    question: "Are replicas in another region?",
    answers: { [SYNC]: "Rarely: cross-region sync means every write pays the round trip", [ASYNC]: "Yes" },
    examples: { [SYNC]: "Sync within a region, async across", [ASYNC]: "A DR replica 200 ms away" },
  },
];

export const RANGE = "Range";
export const HASH = "Hash";
export const KEY_ROWS: DecisionRow[] = [
  {
    question: "Do your queries scan ranges of the key?",
    answers: { [RANGE]: "Yes", [HASH]: "No, only point lookups" },
    examples: { [RANGE]: "“All invoices from last quarter” in a finance system", [HASH]: "“Fetch session by token” in a session store" },
  },
  {
    question: "Is the key sequential (timestamp, auto-increment)?",
    answers: { [RANGE]: "Only with a hashed prefix", [HASH]: "Yes: hash it" },
    examples: { [RANGE]: "Time-series with a device_id prefix", [HASH]: "Order IDs generated monotonically" },
  },
  {
    question: "Is even write distribution critical?",
    answers: { [RANGE]: "No", [HASH]: "Yes" },
    examples: { [RANGE]: "Archival data written in bulk", [HASH]: "Live user-facing writes" },
  },
];

export const SINGLE = "Single-leader";
export const MULTI = "Multi-leader";
export const LEADERLESS = "Leaderless";
export const LEADER_ROWS: DecisionRow[] = [
  {
    question: "Do you need writes in more than one region with local latency?",
    answers: { [SINGLE]: "No", [MULTI]: "Yes", [LEADERLESS]: "Yes, with tunable quorums" },
    examples: {
      [SINGLE]: "A single-region SaaS app",
      [MULTI]: "A global collaborative doc editor",
      [LEADERLESS]: "A globally distributed activity feed on Cassandra",
    },
  },
  {
    question: "Can you tolerate writing conflict-resolution logic?",
    answers: { [SINGLE]: "Not needed", [MULTI]: "Yes", [LEADERLESS]: "Yes" },
    examples: {
      [SINGLE]: "A standard CRUD app",
      [MULTI]: "An offline-first mobile app syncing on reconnect",
      [LEADERLESS]: "Shopping-cart merges on DynamoDB",
    },
  },
  {
    question: "Do you need strong single-key consistency?",
    answers: { [SINGLE]: "Yes, easily", [MULTI]: "Hard", [LEADERLESS]: "Only with W + R > N, and care" },
    examples: {
      [SINGLE]: "An order state machine",
      [MULTI]: "Two regions editing the same order would need conflict resolution",
      [LEADERLESS]: "Read-after-write on a quorum read",
    },
  },
];

export const REAL_SYSTEMS: DataTableRow[] = [
  row("pg", <strong key="s">Postgres</strong>, "None built in (Citus, Vitess-style tooling, or app-level)", "Streaming physical or logical; sync/async per standby"),
  row("mysql", <strong key="s">MySQL</strong>, "None built in (Vitess)", "Binlog; semi-sync common"),
  row("mongo", <strong key="s">MongoDB</strong>, <>Native, hashed or ranged, <code key="c">mongos</code> router</>, "Replica sets with automatic election"),
  row("cassandra", <strong key="s">Cassandra</strong>, "Consistent hashing ring, partition key", "Leaderless, tunable W/R quorums"),
  row("dynamo", <strong key="s">DynamoDB</strong>, "Partition key, fully managed", "Leaderless, multi-AZ; global tables are multi-leader"),
  row("es", <strong key="s">Elasticsearch</strong>, "Fixed primary shard count per index", "Replica shards per primary"),
  row("kafka", <strong key="s">Kafka</strong>, "Topic partitions by key", <>Per-partition leader + follower replicas, <code key="a">acks</code> / <code key="b">min.insync.replicas</code></>),
  row("redis", <strong key="s">Redis</strong>, "Redis Cluster hash slots (16384)", "Async primary/replica"),
];

export const MISTAKES: Pitfall[] = [
  { mistake: "Adding read replicas to fix a write bottleneck", consequence: "No improvement: every replica applies every write. Lag gets worse." },
  { mistake: "Sharding because the dataset is “big” without checking whether one machine fits it", consequence: "Months of complexity for a problem a bigger instance solved." },
  { mistake: "Choosing a shard key that isn’t in the hot query", consequence: "Every read becomes scatter-gather; latency is now the slowest shard." },
  { mistake: "Sharding on a low-cardinality field (country, status)", consequence: "Permanent, unfixable hot spots." },
  { mistake: "A sequential shard key with range sharding", consequence: "All writes on the newest shard; the rest idle." },
  { mistake: "hash(key) mod nodeCount for routing", consequence: "Adding a node moves ~80% of the data." },
  { mistake: "Assuming async replicas are current", consequence: "Read-your-writes bugs that look like “the save didn’t work”." },
  { mistake: "Automatic failover with aggressive timeouts", consequence: "Failover storms triggered by GC pauses, exactly under load." },
  { mistake: "Last-write-wins without understanding it", consequence: "Silent data loss decided by clock skew." },
  { mistake: "Forgetting global uniqueness after sharding", consequence: "Two users register the same email on different shards." },
  { mistake: "Confusing native partitioning with sharding", consequence: "Expecting cross-machine scale from a single-instance feature." },
];

export const TAKEAWAYS = [
  <>
    <strong>Name the bottleneck first.</strong> Replication scales reads and buys availability; sharding scales writes and storage;
    vertical partitioning fixes row width. They aren’t interchangeable.
  </>,
  <>
    <strong>Replication is a copy; sharding is a split.</strong> Three replicas of a too-big dataset are three too-big datasets.
  </>,
  <>
    <strong>Async replication means stale reads.</strong> Read-your-writes, monotonic reads and consistent prefix reads each have a
    specific fix.
  </>,
  <>
    <strong>The shard key is the architecture.</strong> It decides which queries are fast, and it’s the hardest thing to change later.
  </>,
  <>
    <strong>
      Never route with <code>mod N</code>.
    </strong>{" "}
    Use a fixed, large partition count or consistent hashing.
  </>,
  <>
    <strong>Sharding breaks joins, cross-shard transactions, global uniqueness and auto-increment IDs.</strong> Plan for all four
    before starting.
  </>,
  <>
    <strong>Shard last.</strong> Indexes, queries, caching, a bigger machine, read replicas and native partitioning come first, and
    usually suffice.
  </>,
];
