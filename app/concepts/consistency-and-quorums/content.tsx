/** Text and data for the consistency models and quorums page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { CheckMatrixOption, CheckMatrixRow } from "@/components/concept/check-matrix";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const NOTEBOOK_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A family keeps the shopping list in three notebooks: kitchen, car and office",
    stands_for: "one key stored on N = 3 replicas",
  },
  {
    analogy: "You add “milk” and only leave once two of the notebooks have it",
    stands_for: "a write acknowledged after W = 2 replicas ack",
  },
  {
    analogy: "Whoever shops checks two notebooks and trusts the longer list; any two of three include one you wrote in",
    stands_for: "a read of R = 2 replicas returning the newest version, and R + W > N forcing an overlap",
  },
  {
    analogy: "Checking just the car notebook can miss the milk",
    stands_for: "R = 1, W = 2 on N = 3: R + W ≤ N, so the read can hit only a replica that hasn’t got the write yet",
  },
  {
    analogy: "Spotting the car notebook is behind, they copy “milk” into it on the spot",
    stands_for: "read repair: the coordinator writes the newest value back to the stale replicas it read",
  },
  {
    analogy: "While the car is at the garage, a neighbour keeps a sticky note “add milk to the car notebook” and hands it over later",
    stands_for: "hinted handoff; counting the neighbour as one of the two is a sloppy quorum",
  },
];

/* ——— The models ——— */

export const MODEL_ROWS: DataTableRow[] = [
  row(
    "lin",
    <strong key="s">Linearizable</strong>,
    "Every operation appears to take effect at one instant between its call and its return, in one order that respects real time. Once a write has returned, every later read sees it or something newer.",
    "Herlihy & Wing, 1990",
    "Not available: the minority side of a partition must stop",
  ),
  row(
    "seq",
    <strong key="s">Sequential</strong>,
    "Everyone sees the same single order of operations, and each client’s own operations appear in the order it issued them; that order needn’t match real time across clients.",
    "Lamport, 1979",
    "Not available",
  ),
  row(
    "causal",
    <strong key="s">Causal</strong>,
    "Writes that are causally related (B was written by someone who had seen A) are seen in that order by everyone; unrelated writes may be seen in different orders.",
    "Ahamad et al., 1995",
    "Sticky available: works on either side of a partition if a client stays with one replica",
  ),
  row(
    "session",
    <strong key="s">Session guarantees</strong>,
    "Four per-client promises: read-your-writes, monotonic reads, monotonic writes, writes-follow-reads.",
    "Terry et al., 1994",
    "Read-your-writes is sticky available; the other three totally available",
  ),
  row(
    "eventual",
    <strong key="s">Eventual</strong>,
    "If writes stop, replicas converge. Says nothing about what a read returns meanwhile.",
    "Vogels, 2008",
    "Totally available",
  ),
];

const LIN = "lin";
const SEQ = "seq";
const CAUSAL = "causal";
const EVENTUAL = "eventual";

export const ANOMALY_OPTIONS: CheckMatrixOption[] = [
  { key: LIN, label: "Linearizable" },
  { key: SEQ, label: "Sequential" },
  { key: CAUSAL, label: "Causal" },
  { key: EVENTUAL, label: "Eventual" },
];

/** A tick means the model forbids the anomaly. */
export const ANOMALY_ROWS: CheckMatrixRow[] = [
  {
    label: "Stale after a completed write",
    detail: "Alice’s write returned OK; a moment later Bob, on another device, reads the old value.",
    note: "Only real time rules this out, and only linearizability uses real time.",
    values: { [LIN]: true, [SEQ]: false, [CAUSAL]: false, [EVENTUAL]: false },
  },
  {
    label: "Two observers disagree on order",
    detail: "Two people set their status at the same time; one viewer sees A then B, another B then A.",
    note: "The writes are unrelated, so causal allows either order per viewer.",
    values: { [LIN]: true, [SEQ]: true, [CAUSAL]: false, [EVENTUAL]: false },
  },
  {
    label: "An answer before its question",
    detail: "A reply shows up in a thread before the comment it replies to.",
    note: "The reply was written after its author read the comment: a causal dependency.",
    values: { [LIN]: true, [SEQ]: true, [CAUSAL]: true, [EVENTUAL]: false },
  },
  {
    label: "Your own write disappears",
    detail: "You save a new display name, the page reloads, and it shows the old one.",
    values: { [LIN]: true, [SEQ]: true, [CAUSAL]: true, [EVENTUAL]: false },
  },
  {
    label: "Time goes backwards",
    detail: "One refresh shows a comment; the next refresh, served by another replica, doesn’t.",
    values: { [LIN]: true, [SEQ]: true, [CAUSAL]: true, [EVENTUAL]: false },
  },
];

export const SESSION_ROWS: DataTableRow[] = [
  row(
    "ryw",
    <strong key="s">Read-your-writes</strong>,
    "A read sees every earlier write of the same session",
    "You edit your profile and the reload shows the old version",
    "Route the writer’s reads to the leader or a quorum for a while; or wait until the replica has your write’s log position",
  ),
  row(
    "mr",
    <strong key="s">Monotonic reads</strong>,
    "A read never sees an older state than an earlier read of the session saw",
    "A comment appears, then vanishes on refresh",
    "Pin the session to one replica, or send the last version seen and make the replica catch up first",
  ),
  row(
    "mw",
    <strong key="s">Monotonic writes</strong>,
    "A session’s writes are applied everywhere in the order it made them",
    "You set your status to “busy”, then to “free”; a replica applies them in reverse and shows you busy",
    "Sequence numbers per session; apply in order",
  ),
  row(
    "wfr",
    <strong key="s">Writes-follow-reads</strong>,
    "A write is ordered after the writes the session had read when it made it",
    "You reply to a post; a replica shows your reply to people who can’t see the post yet",
    "Carry the read’s version with the write (a causal token); replicas hold the write until they have its dependencies",
  ),
];

export const THREE_THINGS_ROWS: DataTableRow[] = [
  row(
    "models",
    <strong key="s">Consistency model</strong>,
    "Replicas of the same data: after a write, which values may a read return?",
    "This page",
  ),
  row(
    "isolation",
    <strong key="s">Isolation level</strong>,
    "Concurrent transactions on one database: which interleavings of their reads and writes are allowed? (read committed, snapshot, serializable)",
    "Contention and locking",
  ),
  row(
    "cap",
    <strong key="s">CAP’s C</strong>,
    "Exactly linearizability, and nothing weaker: the top rung of the ladder above",
    "CAP theorem",
  ),
];

/* ——— Quorums ——— */

export const QUORUM_CONFIGS: DataTableRow[] = [
  row("wn", <code key="c">W = N, R = 1</code>, "Read-heavy, rarely written data", "Any one replica down stops writes"),
  row("q", <code key="c">W = R = QUORUM</code>, "The balanced default: N = 3 tolerates one replica down for both", "Each operation waits for the second-fastest of three"),
  row("w1", <code key="c">W = 1, R = N</code>, "Write-heavy data read rarely", "Any one replica down stops reads"),
  row("11", <code key="c">W = 1, R = 1</code>, "Fastest; logs, metrics, caches", "No overlap: reads can be stale"),
];

export const REPAIR_TERMS: Term[] = [
  {
    term: "Read repair",
    detail: (
      <>
        The read already compares replies, so the coordinator writes the newest version back to the stale replicas it asked.
        Cassandra 4.0+ does it <em>blocking</em> by default (table option <code>read_repair = &apos;BLOCKING&apos;</code>): the
        read waits for the repair to reach the consistency level, which gives <strong>monotonic quorum reads</strong> even after a
        failed write. <code>&apos;NONE&apos;</code> skips it. The old background <code>read_repair_chance</code> options were
        removed in 4.0. It only fixes data someone reads.
      </>
    ),
  },
  {
    term: "Hinted handoff",
    detail: (
      <>
        When a replica is down, the coordinator stores the write as a <em>hint</em> and replays it when the replica comes back.
        Cassandra keeps hints for a replica that has been down up to <code>max_hint_window</code> (3 hours by default); after
        that only repair can catch it up. In Cassandra a hint doesn’t count towards the consistency level, except at{" "}
        <code>ANY</code>.
      </>
    ),
  },
  {
    term: "Anti-entropy repair",
    detail: (
      <>
        A background comparison of whole replicas. Each replica builds a <strong>Merkle tree</strong> (a tree of hashes over
        ranges of keys); comparing roots, then only the subtrees that differ, finds the mismatched ranges without shipping the data.
        In Cassandra this is <code>nodetool repair</code>; it must run on every node within <code>gc_grace_seconds</code> (10
        days by default), or a replica that missed a delete can bring the deleted row back.
      </>
    ),
  },
];

export const SLOPPY_STEPS: FlowStep[] = [
  { label: "Replica A is down", detail: "home replicas: A, B, C", tone: "failure" },
  { label: "Write goes to B and to stand-in D", detail: "D keeps it as a hint for A", tone: "side" },
  { label: "W = 2 acks: success", detail: "but only one home replica has it" },
  { label: "A is back; read A and C", detail: "the hint hasn’t been replayed yet", tone: "failure" },
  { label: "Stale, though R + W > N", tone: "failure" },
];

export const OVERLAP_GAPS: Term[] = [
  {
    term: "A failed write isn’t rolled back",
    detail:
      "A write that reached fewer than W replicas returns an error or a timeout, but the replicas it reached keep the value. One read may see it and the next may not, until read repair or anti-entropy spreads it. The client was told “failed”, and the value may win anyway.",
  },
  {
    term: "Sloppy quorums",
    detail:
      "If stand-in nodes count towards W, the W nodes that acked may not be home replicas at all, and a read of R home replicas can miss every one of them.",
  },
  {
    term: "A read racing a write",
    detail:
      "While a write is still spreading, one reader’s quorum may include a replica that has it and the next reader’s may not: new, then old. Linearizable quorum reads need the reader to write the value it returns back to a quorum before returning (the ABD algorithm’s second phase; blocking read repair does this).",
  },
  {
    term: "Concurrent writes and clocks",
    detail:
      "Two clients write the same key at once to overlapping quorums. With last-write-wins, the higher timestamp wins on every replica, and timestamps come from clocks that drift, so an acknowledged write can be silently discarded. Detecting concurrency needs version vectors.",
  },
  {
    term: "No compare-and-set",
    detail:
      "Quorums give you “read the latest”, not “change it only if nobody else did”. Unique usernames, the last seat or a balance check need consensus (Cassandra runs Paxos for lightweight transactions).",
  },
];

/* ——— Real systems ——— */

export const CASSANDRA_LEVELS: DataTableRow[] = [
  row("one", <code key="c">ONE</code>, "1 replica", "Fast, may be stale"),
  row("two", <><code key="a">TWO</code> / <code key="b">THREE</code></>, "2 / 3 replicas", "Rarely used"),
  row("q", <code key="c">QUORUM</code>, "A majority of all replicas: floor(RF / 2) + 1, across every datacenter", "Overlap when both reads and writes use it"),
  row("lq", <code key="c">LOCAL_QUORUM</code>, "A majority in the coordinator’s datacenter", "The usual multi-datacenter choice; reads see the latest write made in the same datacenter"),
  row("eq", <code key="c">EACH_QUORUM</code>, "A majority in every datacenter", "Writes; slow and fails if any datacenter is unreachable"),
  row("lo", <code key="c">LOCAL_ONE</code>, "1 replica, never in a remote datacenter", "The Java driver’s default"),
  row("all", <code key="c">ALL</code>, "Every replica", "Any replica down fails the request"),
  row("any", <code key="c">ANY</code>, "Writes only: one replica, or just a hint on the coordinator", "Not readable until the hint lands"),
  row("serial", <><code key="c">SERIAL</code> / <code key="c2">LOCAL_SERIAL</code></>, "The Paxos phase of a lightweight transaction (IF NOT EXISTS, IF col = …)", "Linearizable compare-and-set on one partition, at the cost of extra Paxos round trips"),
];

export const CQL_EXAMPLE = `-- cqlsh: a three-replica keyspace, a quorum write and a quorum read
CREATE KEYSPACE IF NOT EXISTS shop
  WITH replication = {'class': 'NetworkTopologyStrategy', 'dc1': 3};

CREATE TABLE IF NOT EXISTS shop.carts (
  user_id int, item text, qty int,
  PRIMARY KEY (user_id, item)
);

CONSISTENCY QUORUM;
INSERT INTO shop.carts (user_id, item, qty) VALUES (42, 'book', 1);
SELECT item, qty FROM shop.carts WHERE user_id = 42;`;

export const LWT_EXAMPLE = `-- cqlsh: claim a username only if nobody has it (a lightweight transaction, run with Paxos)
CREATE TABLE IF NOT EXISTS shop.usernames (username text PRIMARY KEY, user_id int);

SERIAL CONSISTENCY LOCAL_SERIAL;
INSERT INTO shop.usernames (username, user_id) VALUES ('asha', 42) IF NOT EXISTS;
-- the result row has [applied] = True for exactly one of any competing inserts`;

export const CASSANDRA_KOTLIN = `// Apache Cassandra Java driver 4.x, from Kotlin: the level is set per statement
val session = CqlSession.builder().withKeyspace("shop").build()

val write = SimpleStatement
    .newInstance("INSERT INTO carts (user_id, item, qty) VALUES (?, ?, ?)", 42, "book", 1)
    .setConsistencyLevel(DefaultConsistencyLevel.LOCAL_QUORUM)
session.execute(write)

val read = SimpleStatement
    .newInstance("SELECT item, qty FROM carts WHERE user_id = ?", 42)
    .setConsistencyLevel(DefaultConsistencyLevel.LOCAL_QUORUM)
session.execute(read).forEach { println("\${it.getString("item")} x\${it.getInt("qty")}") }`;

export const DYNAMO_KOTLIN = `// AWS SDK for Kotlin: one flag per read
suspend fun balance(accountId: String): String? =
    DynamoDbClient.fromEnvironment().use { ddb ->
        ddb.getItem(
            GetItemRequest {
                tableName = "Accounts"
                key = mapOf("accountId" to AttributeValue.S(accountId))
                consistentRead = true // default false: eventually consistent, half the read cost
            },
        ).item?.get("balance")?.asN()
    }`;

export const MONGO_EXAMPLE = `// mongosh: a majority write, then a causally consistent session that reads its own writes
db.profiles.updateOne({ _id: 42 }, { $set: { name: "Asha" } }, { writeConcern: { w: "majority" } })

const session = db.getMongo().startSession({ causalConsistency: true })
const profiles = session.getDatabase("app").profiles
profiles.updateOne({ _id: 42 }, { $set: { city: "Pune" } }, { writeConcern: { w: "majority" } })
profiles.find({ _id: 42 }).readConcern("majority")   // sees city: "Pune", even from a secondary`;

export const SPANNER_STEPS: FlowStep[] = [
  { label: "Transaction commits", detail: "Paxos majority in each split it touched" },
  { label: "Pick timestamp s", detail: "TrueTime: now is in [earliest, latest]" },
  { label: "Commit wait", detail: "until s is certainly in the past everywhere", tone: "side" },
  { label: "Make it visible", detail: "any later transaction gets a larger timestamp", tone: "success" },
];

export const SYSTEM_ROWS: DataTableRow[] = [
  row(
    "cass",
    <strong key="s">Cassandra / ScyllaDB</strong>,
    "Leaderless quorums; a consistency level per request (table above). LWT (Paxos) for compare-and-set.",
    "Tunable per query; LOCAL_QUORUM reads and writes overlap within one datacenter",
  ),
  row(
    "ddb",
    <strong key="s">DynamoDB</strong>,
    <>
      Reads are eventually consistent by default; <code key="c">ConsistentRead = true</code> returns the latest successful write,
      on tables and local secondary indexes only (never global secondary indexes or streams), at twice the read cost.
    </>,
    "Global tables: multi-Region eventual consistency (MREC, default, last writer wins) or multi-Region strong consistency (MRSC: a write is replicated synchronously to another Region before it returns)",
  ),
  row(
    "mongo",
    <strong key="s">MongoDB</strong>,
    <>
      Single primary. Write concern <code key="w">w: &quot;majority&quot;</code> is the default since 5.0 (<code key="w1">w: 1</code>{" "}
      in some arbiter set-ups); read concern defaults to <code key="l">&quot;local&quot;</code>, which can return data later
      rolled back.
    </>,
    <>
      <code key="m">&quot;majority&quot;</code> reads plus majority writes in a causally consistent session give all four session
      guarantees; <code key="lin">&quot;linearizable&quot;</code> read concern on the primary for single documents
    </>,
  ),
  row(
    "spanner",
    <strong key="s">Google Spanner</strong>,
    "Paxos-replicated splits, TrueTime timestamps, commit wait (a few milliseconds per Google’s docs).",
    "External consistency (strict serializability) by default; stale reads at an exact or bounded staleness are opt-in and cheaper",
  ),
  row(
    "crdb",
    <strong key="s">CockroachDB</strong>,
    "Raft per range; hybrid logical clocks; a maximum clock offset (500 ms by default). A node whose clock is off by 80% of it from at least half the others shuts itself down.",
    "SERIALIZABLE by default; reads restart when a value falls in the clock-uncertainty window. Skew past the bound can break single-key linearizability. Stale reads opt-in with AS OF SYSTEM TIME",
  ),
  row(
    "zk",
    <strong key="s">ZooKeeper / etcd</strong>,
    "A leader and a majority quorum (ZAB / Raft).",
    "Writes are linearizable. ZooKeeper serves reads from any server, so they can lag; call sync() first. etcd reads are linearizable by default, serializable (local, maybe stale) on request",
  ),
];

/* ——— Interview patterns ——— */

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "profile",
    "A user edits their profile and reloads",
    "Read-your-writes, for that user only",
    "Read from the leader (or at QUORUM) for a few seconds after the user writes, or carry a version/session token; everyone else can read replicas",
  ),
  row(
    "likes",
    "A like counter on a viral post",
    "Eventual",
    "Increment locally and merge (a CRDT counter, Cassandra counters, or batched aggregation). Nobody is harmed by 1,203 vs 1,207 for a second",
  ),
  row(
    "bank",
    "A bank balance and a withdrawal",
    "Linearizable (and serializable transactions)",
    "One authority per account: a single-leader database or Spanner/CockroachDB. Never last-write-wins, never a stale replica for the check",
  ),
  row(
    "cart",
    "An online shopping cart (Amazon’s Dynamo)",
    "Eventual, always writeable",
    "Accept “add to cart” on any replica, even during a partition; keep conflicting versions and merge them (union) on read. The known cost: a deleted item can reappear",
  ),
  row(
    "seat",
    "The last seat, a unique username",
    "Linearizable compare-and-set on one key",
    "A conditional write: LWT (IF NOT EXISTS), DynamoDB condition expressions, or a unique index on a single leader",
  ),
  row(
    "feed",
    "Comments and replies in a thread",
    "Causal",
    "A reply must never show before its parent: keep a thread in one partition, or carry the parent’s version with the reply",
  ),
];

/* ——— How to decide ——— */

const STRONG = "Strong (linearizable)";
const SESSION = "Causal or session guarantees";
const EVENT = "Eventual";
export const MODEL_OPTIONS = [STRONG, SESSION, EVENT];

export const MODEL_DECIDE: DecisionRow[] = [
  {
    question: "Can a stale read cause a wrong action, not just a wrong display?",
    answers: {
      [STRONG]: "Yes: a decision is made on the value",
      [SESSION]: "Only if a user acts on their own stale data",
      [EVENT]: "No: it only looks slightly out of date",
    },
    examples: {
      [STRONG]: "Approving a withdrawal against the balance",
      [SESSION]: "A user adds a shipping address and the checkout must offer it",
      [EVENT]: "A product’s review count",
    },
  },
  {
    question: "Who would notice the staleness?",
    answers: {
      [STRONG]: "Anyone comparing notes across devices or people",
      [SESSION]: "The person who made the change, or who saw the cause",
      [EVENT]: "Nobody in particular",
    },
    examples: {
      [STRONG]: "Two agents both seeing a support ticket as unassigned and taking it",
      [SESSION]: "You post a comment and your own feed must show it",
      [EVENT]: "A follower count seen by visitors",
    },
  },
  {
    question: "Must it keep working on both sides of a network partition?",
    answers: {
      [STRONG]: "No: the minority side may refuse",
      [SESSION]: "Yes, if each client sticks to a reachable replica",
      [EVENT]: "Yes, on any replica",
    },
    examples: {
      [STRONG]: "A leader election lock in ZooKeeper or etcd",
      [SESSION]: "A chat app serving each user from their nearest region",
      [EVENT]: "Dynamo’s shopping cart taking adds during an outage",
    },
  },
  {
    question: "What latency can each operation afford?",
    answers: {
      [STRONG]: "A quorum or cross-region round trip per write, and per read unless leases or TrueTime help",
      [SESSION]: "Local reads; a little bookkeeping per session",
      [EVENT]: "Local reads and writes",
    },
    examples: {
      [STRONG]: "A Spanner write paying commit wait",
      [SESSION]: "MongoDB causal sessions reading from a nearby secondary",
      [EVENT]: "A metrics write at Cassandra ONE",
    },
  },
  {
    question: "How are concurrent writes resolved?",
    answers: {
      [STRONG]: "There is one order; conflicts can’t happen",
      [SESSION]: "Causally ordered ones are ordered; truly concurrent ones still need a rule",
      [EVENT]: "You must supply a lossless merge, or accept last-write-wins losses",
    },
    examples: {
      [STRONG]: "Seat 14C sold exactly once",
      [SESSION]: "Two edits to a shared document merged by a CRDT",
      [EVENT]: "A like counter merged as a sum",
    },
  },
];

const WRITE_ALL = "W = N, R = 1";
const QUORUMS = "W = R = QUORUM";
const ONES = "W = 1, R = 1";
export const QUORUM_OPTIONS = [WRITE_ALL, QUORUMS, ONES];

export const QUORUM_DECIDE: DecisionRow[] = [
  {
    question: "What is the read:write ratio?",
    answers: {
      [WRITE_ALL]: "Reads vastly outnumber writes",
      [QUORUMS]: "Mixed",
      [ONES]: "Either; correctness of each read doesn’t matter much",
    },
    examples: {
      [WRITE_ALL]: "A feature-flag table read on every request, changed weekly",
      [QUORUMS]: "User accounts in Cassandra",
      [ONES]: "Click events and request logs",
    },
  },
  {
    question: "Must reads after an acknowledged write see it?",
    answers: {
      [WRITE_ALL]: "Yes, since every replica has it before the ack",
      [QUORUMS]: "Yes, with strict quorums and no failed writes in flight",
      [ONES]: "No; usually, but not guaranteed",
    },
    examples: {
      [WRITE_ALL]: "A config value that every service must read the same way",
      [QUORUMS]: "An order’s status page",
      [ONES]: "A “last seen online” timestamp",
    },
  },
  {
    question: "Which must survive one replica down: reads, writes, or both?",
    answers: {
      [WRITE_ALL]: "Reads only; any replica down blocks writes",
      [QUORUMS]: "Both, with N = 3 (and two down with N = 5)",
      [ONES]: "Both, until only one replica is left",
    },
    examples: {
      [WRITE_ALL]: "A catalogue that is bulk-loaded nightly and can retry",
      [QUORUMS]: "A session store that must keep taking logins during a node restart",
      [ONES]: "A sensor stream that must never refuse a write",
    },
  },
  {
    question: "How much tail latency can a request absorb?",
    answers: {
      [WRITE_ALL]: "Writes wait for the slowest replica",
      [QUORUMS]: "Each waits for the median replica",
      [ONES]: "Each waits for the fastest replica",
    },
    examples: {
      [WRITE_ALL]: "An admin tool where a slow save is fine",
      [QUORUMS]: "A checkout API with a 100 ms budget",
      [ONES]: "An ad-impression counter on a hot path",
    },
  },
];

/* ——— Mistakes and takeaways ——— */

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Saying R + W > N makes the store linearizable",
    consequence: "It only guarantees overlap. Failed writes, sloppy quorums, read/write races and last-write-wins clocks all still produce anomalies",
  },
  {
    mistake: "QUORUM in one datacenter, LOCAL_QUORUM in another",
    consequence: "The read and write sets no longer have to overlap; pick one scheme for both reads and writes",
  },
  {
    mistake: "Treating a timed-out write as “didn’t happen”",
    consequence: "Some replicas kept it and it may win later. Retry it idempotently, or read to find out",
  },
  {
    mistake: "A read-modify-write (check balance, then write) at QUORUM",
    consequence: "Two clients both read 100 and both write; quorums have no compare-and-set. Use a conditional write or a transaction",
  },
  {
    mistake: "Never running anti-entropy repair",
    consequence: "Replicas that missed writes stay wrong until read; one that missed a delete past gc_grace_seconds brings the row back",
  },
  {
    mistake: "Reading your own write from a lagging replica",
    consequence: "The user thinks the save failed and does it again. Route that user’s reads to the leader or a quorum for a while",
  },
  {
    mistake: "Last-write-wins on data where every write matters",
    consequence: "Concurrent writes are silently dropped by clock order; use version vectors and merges, or a single leader",
  },
  {
    mistake: "Calling CAP’s C and ACID’s C the same thing",
    consequence: "One is linearizability across replicas, the other invariants inside one database; neither says anything about isolation",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A consistency model answers one question:</strong> after a write, what may a read return? Linearizable (latest, in
    real time) → sequential (one agreed order) → causal (causes before effects) → session guarantees (per client) → eventual
    (converges some day).
  </>,
  <>
    <strong>Each step down buys availability and latency.</strong> Linearizable and sequential can’t stay available in a
    partition; causal and read-your-writes can if clients stick to a replica; the rest work anywhere.
  </>,
  <>
    <strong>R + W &gt; N makes the read and write sets overlap</strong>, so a strict-quorum read reaches at least one replica
    with the latest acknowledged write. R + W ≤ N gives no guarantee, and is stale more often the longer replica latencies’ tail.
  </>,
  <>
    <strong>Overlap isn’t linearizability.</strong> Failed writes survive partially, sloppy quorums ack from stand-ins, reads race
    writes, and last-write-wins trusts clocks.
  </>,
  <>
    <strong>Replicas converge through three mechanisms:</strong> read repair (on read), hinted handoff (after an outage), and
    Merkle-tree anti-entropy (everything else).
  </>,
  <>
    <strong>Choose per operation:</strong> strong for money and uniqueness, read-your-writes for a user’s own edits, eventual for
    counters and feeds.
  </>,
];
