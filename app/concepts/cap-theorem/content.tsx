/** Text and data for the CAP theorem page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const CAP_PROPERTIES: Term[] = [
  {
    term: "C: Consistency",
    detail: "Every read gets the most recent write (or an error). All nodes see the same data at the same time.",
  },
  {
    term: "A: Availability",
    detail: "Every request gets a (non-error) response, even if it’s not the latest data.",
  },
  {
    term: "P: Partition tolerance",
    detail: "The system keeps working even when network failures split nodes into groups that can’t talk to each other.",
  },
];

export const PARTITION_CAUSES: string[] = [
  "A switch or router failing between racks in the same data center",
  "A firewall or routing misconfiguration isolating one server",
  "A cross-region VPN peering connection dropping",
];

export const US_EUROPE_LINK: FlowStep[] = [
  { label: "US data center", detail: "up, serving locally", tone: "primary" },
  { label: "Undersea link down", detail: "or timing out", tone: "failure" },
  { label: "Europe replica", detail: "up, serving locally", tone: "primary" },
];

export const BANK_BRANCHES: AnalogyItem[] = [
  { analogy: "Two bank branches, Branch A and Branch B, each keep a copy of your balance", stands_for: "two replica nodes" },
  { analogy: "and keep it in sync with each other over a phone line", stands_for: "the network link between them" },
  {
    analogy: "Normally, when you withdraw $100 at Branch A, it calls Branch B, updates the balance everywhere, then confirms",
    stands_for: "a replicated write on a healthy network",
  },
  { analogy: "Then the phone line goes down", stands_for: "a network partition" },
  {
    analogy: "and you ask Branch A for your balance. If it refuses to tell you anything (“can’t reach Branch B, so I can’t guarantee this is correct”) until the line is back, it is correct but unavailable",
    stands_for: "choosing Consistency: CP",
  },
  {
    analogy: "If it tells you its last known balance anyway, you get an answer immediately, but it might be stale: Branch B could have processed a withdrawal it doesn’t know about yet",
    stands_for: "choosing Availability: AP",
  },
];

export const STORM: AnalogyItem[] = [
  {
    analogy: "Whether staff hand you an unverified balance or refuse until they reach the other branch is policy the manager sets",
    stands_for: "C vs A, your system’s behaviour",
  },
  { analogy: "Whether a storm takes the phone line down is weather", stands_for: "P, the network" },
  {
    analogy: "You don’t get to choose whether storms exist, only what staff do when one hits. Declaring yourself “a CA business” declares that storms won’t happen",
    stands_for: "claiming partitions won’t occur",
  },
  {
    analogy: "The only genuinely storm-proof shop is the one with a single branch and no phone line at all",
    stands_for: "a single node",
  },
];

export const CAP_CONDITIONAL = `
IF a partition occurs  →  you must give up C or A
IF no partition        →  you can have both`;

export const ODD_ONE_OUT_ROWS: DataTableRow[] = [
  { key: "C", cells: ["C: Consistency", "How your system behaves", "You, in code and config"] },
  { key: "A", cells: ["A: Availability", "How your system behaves", "You, in code and config"] },
  {
    key: "P",
    cells: ["P: Partition tolerance", "What the network does to you", "Physics, cables, switches and bad luck"],
  },
];

export const CP_AP_ROWS: DataTableRow[] = [
  {
    key: "CP",
    cells: [
      "CP (Consistency + Partition tolerance)",
      "Rejects or blocks requests on the minority side rather than risk stale data",
      "ZooKeeper, etcd, HBase, MongoDB (default config)",
    ],
  },
  {
    key: "AP",
    cells: [
      "AP (Availability + Partition tolerance)",
      "Keeps answering on both sides, reconciles or merges data later (eventual consistency)",
      "Cassandra, DynamoDB, Riak",
    ],
  },
  {
    key: "CA",
    cells: [
      "CA",
      "Only possible without partitions, i.e. a single-node or non-distributed system. Not a real option once you’re distributed.",
      "Traditional single-node RDBMS",
    ],
  },
];

export const CP = "Lean CP";
export const AP = "Lean AP";

export const CP_AP_DECISION: DecisionRow[] = [
  {
    question: "Is stale or conflicting data actually unsafe (money, inventory, locks or leader election)?",
    answers: { [CP]: "Yes.", [AP]: "No: a slightly outdated read is tolerable." },
    examples: {
      [CP]: "A bank rejects a withdrawal it can’t confirm against the latest balance, rather than risk overdrawing the account.",
      [AP]: "An e-commerce product page shows a “4.8★, 1,203 reviews” count that’s a few minutes stale. Nobody is harmed by that.",
    },
  },
  {
    question: "Can the operation be corrected later if it turns out to be wrong (reconciled, refunded, merged)?",
    answers: { [CP]: "No: it must be right the first time.", [AP]: "Yes." },
    examples: {
      [CP]: "A flight seat assignment can’t be double-booked and then “fixed later”: the seat is a single physical resource.",
      [AP]: "Two edits to the same shopping cart from two devices can be merged (union of items) once both sides reconnect, with no harm done by the temporary conflict.",
    },
  },
  {
    question: "Is it acceptable for the system to refuse requests during a network issue rather than answer with possibly-stale data?",
    answers: { [CP]: "Yes.", [AP]: "No: uptime matters more than perfect freshness." },
    examples: {
      [CP]: "A stock trading system halts order placement during an exchange outage rather than accept trades against a price it can’t verify.",
      [AP]: "A social media app keeps showing your feed (even a slightly stale one) during a partial outage rather than an error page.",
    },
  },
  {
    question: "Do you need coordination guarantees (only one leader, no double-booking the same seat)?",
    answers: { [CP]: "Yes.", [AP]: "No." },
    examples: {
      [CP]: "A movie ticketing system uses a lock so only one buyer can grab the last seat in a showing.",
      [AP]: "A “likes” counter on a post doesn’t need a lock: two regions incrementing it concurrently and reconciling later is fine.",
    },
  },
  {
    question: "Is the workload read-heavy with tolerance for eventual convergence (social feed likes, product view counts)?",
    answers: { [CP]: "No.", [AP]: "Yes." },
    examples: {
      [CP]: "N/A: this scenario is specifically what AP is good at.",
      [AP]: "A video platform’s view count is allowed to be approximate and catch up over time; blocking playback to keep it perfectly accurate would be a bad trade.",
    },
  },
];

export const CP_AP_WORKED: Term[] = [
  {
    term: "Bank ledger / payments → CP",
    detail: "Two branches must never show different balances after a confirmed transfer. Better to reject a request during a partition than let both sides process conflicting withdrawals.",
  },
  {
    term: "Distributed lock / leader election (ZooKeeper, etcd) → CP",
    detail: "Two nodes both believing they’re “the leader” during a partition causes split-brain, which is worse than one side being briefly unavailable.",
  },
  {
    term: "Shopping cart / product catalog (DynamoDB, Cassandra) → AP",
    detail: "A cart showing an item that’s one second stale is fine. The store staying up and responsive matters more than instant consistency, and conflicts get merged on reconnect.",
  },
  {
    term: "Social media like counts / view counts → AP",
    detail: "Nobody notices a like count a few seconds behind across regions; refusing to serve the page during a partition would be a worse experience than a stale number.",
  },
];

export const REPLICATION_SHARDING_ROWS: DataTableRow[] = [
  { key: "copies", cells: ["Copies of one key", "Many", "Exactly one"] },
  {
    key: "partition",
    cells: [
      "A partition means",
      <>Both sides can serve and mutate <strong>the same key</strong></>,
      <>The cut-off shard holds the <strong>only</strong> copy of its keys</>,
    ],
  },
  { key: "question", cells: ["The question it forces", "Answer possibly-stale, or refuse?", "None: those keys are simply unreachable"] },
  {
    key: "divergence",
    cells: ["Is divergence possible?", <><strong>Yes</strong>, that’s the whole risk</>, "No: there’s no second copy to disagree with"],
  },
  { key: "rest", cells: ["Effect on the rest of the data", "—", "Every other shard keeps serving normally"] },
];

export const PER_SHARD = `
Shard A (replicas a1 a2 a3)   ← partition here → CP stall, keys of shard A refuse writes
Shard B (replicas b1 b2 b3)   ← unaffected     → serving normally
Shard C (replicas c1 c2 c3)   ← unaffected     → serving normally`;

export const COORDINATION_COST = `
Consistency requires coordination.
Coordination requires network round trips.
Round trips cost latency.`;

export const PACELC_PARTITION: FlowStep[] = [
  { label: "Partition?", detail: "the P branch" },
  { label: "Availability vs Consistency", detail: "a rare event", tone: "side" },
];

export const PACELC_ELSE: FlowStep[] = [
  { label: "Else: healthy network", detail: "the E branch" },
  { label: "Latency vs Consistency", detail: "every request", tone: "primary" },
];

export const RTT_ROWS: DataTableRow[] = [
  { key: "az", cells: ["Same availability zone", "~0.5 ms"] },
  { key: "cross-az", cells: ["Cross-AZ, same region", "~1–2 ms"] },
  { key: "sg", cells: ["Mumbai ↔ Singapore", "~60 ms"] },
  { key: "va", cells: ["Mumbai ↔ Virginia", "~200 ms"] },
];

export const EC = "Lean EC (consistency)";
export const EL = "Lean EL (latency)";

export const EL_EC_DECISION: DecisionRow[] = [
  {
    question: "Would a stale read cause a wrong action, not just a wrong display?",
    answers: { [EC]: "Yes.", [EL]: "No, it only affects what’s displayed." },
    examples: {
      [EC]: "An ATM checking the balance before dispensing cash: reading a replica that missed the last withdrawal dispenses money that isn’t there.",
      [EL]: "A product page showing a view count that’s 30 seconds behind.",
    },
  },
  {
    question: "Does the user immediately re-read what they just wrote?",
    answers: { [EC]: "Yes, and it must be their own value.", [EL]: "No, or a short delay is understood." },
    examples: {
      [EC]: "A user edits their delivery address at checkout and the confirmation screen must show the new one, not the old.",
      [EL]: "Posting a comment that takes a second to appear in a global feed.",
    },
  },
  {
    question: "Are replicas far apart geographically?",
    answers: { [EC]: "The latency cost is real but accepted.", [EL]: "Yes, and users are worldwide." },
    examples: {
      [EC]: "A payments ledger replicated across two regions, where every write pays ~60 ms rather than risk divergence.",
      [EL]: "A social app serving feeds from the region nearest each user rather than a single home region.",
    },
  },
  {
    question: "Is the operation a read-modify-write on a contended value?",
    answers: { [EC]: "Yes.", [EL]: "No, writes are independent." },
    examples: {
      [EC]: "Decrementing the last unit of stock: two concurrent local reads both see “1 available” and both sell it.",
      [EL]: "Appending an event to a per-user activity log, where no two writers touch the same value.",
    },
  },
  {
    question: "What does the business actually measure you on?",
    answers: { [EC]: "Correctness.", [EL]: "Page-load and conversion." },
    examples: {
      [EC]: "A trading system where a mispriced fill is a financial loss and a compliance incident.",
      [EL]: "A retail site where 100 ms of added latency measurably reduces purchases.",
    },
  },
];

export const STRONG = "Lean strong";
export const SESSION = "Lean session / causal";
export const EVENTUAL = "Lean eventual";

export const LEVEL_DECISION: DecisionRow[] = [
  {
    question: "Does a stale read let something wrong happen, not just look wrong?",
    answers: { [STRONG]: "Yes.", [SESSION]: "No, but the user must see their own effect.", [EVENTUAL]: "No." },
    examples: {
      [STRONG]: "Debiting an account, or selling the last seat.",
      [SESSION]: "A user edits their address and the confirmation page must show it.",
      [EVENTUAL]: "A “1,203 people liked this” counter.",
    },
  },
  {
    question: "Who notices the staleness?",
    answers: {
      [STRONG]: "Anyone: the value is globally authoritative.",
      [SESSION]: "The writer themselves.",
      [EVENTUAL]: "Nobody in particular.",
    },
    examples: {
      [STRONG]: "The current inventory count shared by all buyers.",
      [SESSION]: "Your own comment appearing in your own feed.",
      [EVENTUAL]: "Aggregate view counts.",
    },
  },
  {
    question: "Is there a conflict-resolution rule you’re happy with?",
    answers: {
      [STRONG]: "Not needed: one order exists.",
      [SESSION]: "Merge is possible per session.",
      [EVENTUAL]: "Yes, and it’s lossless.",
    },
    examples: {
      [STRONG]: "A ledger where every entry is serialised.",
      [SESSION]: "Draft autosave from one device at a time.",
      [EVENTUAL]: "Adding items to a cart (union).",
    },
  },
  {
    question: "What cost are you willing to pay?",
    answers: {
      [STRONG]: "Cross-region round trips on every write.",
      [SESSION]: "Sticky routing, or a leader read for that user.",
      [EVENTUAL]: "None.",
    },
    examples: {
      [STRONG]: "A payments API at 60 ms.",
      [SESSION]: "Reading the leader for 5 s after a write.",
      [EVENTUAL]: "A globally-cached feed.",
    },
  },
];

export const PER_OPERATION_KNOBS: Term[] = [
  { term: "DynamoDB", detail: "A per-read flag: eventually or strongly consistent." },
  { term: "Cassandra", detail: <>A per-query level: <code>ONE</code>, <code>QUORUM</code>, <code>ALL</code>.</> },
  {
    term: "Azure Cosmos DB",
    detail: "Five named levels: strong, bounded staleness, session, consistent prefix, eventual.",
  },
];

export const CONFLICT_RULES: Term[] = [
  { term: "Last write wins", detail: "Simple, and silent data loss decided by clock skew." },
  { term: "CRDTs", detail: "Data types that merge deterministically: counters, sets, text." },
  { term: "Application-level merge", detail: "You write the rule. Dynamo’s shopping-cart union is the classic." },
];

export const THREE_CS: DataTableRow[] = [
  { key: "acid", cells: ["ACID’s C", "Transactions preserve your declared invariants (constraints, foreign keys)"] },
  { key: "cap", cells: ["CAP’s C", "Linearizability: every read sees the latest write, in one global order"] },
  { key: "eventual", cells: ["Eventual consistency", "Replicas converge given enough quiet time"] },
];

export const WHY_IT_MATTERS: Term[] = [
  {
    term: "Choosing a database",
    detail: "It’s the theoretical backbone behind SQL vs NoSQL trade-offs: a distributed database’s claim of “always consistent and always available” only holds as long as nothing ever partitions, which isn’t realistic at scale.",
  },
  {
    term: "Replication choices",
    detail: "Synchronous vs asynchronous replication, and what a minority-side node does during failover, are exactly the CP-vs-AP decision made concrete.",
  },
  {
    term: "Durability (write-ahead logs)",
    detail: "How many nodes must have the log record before a commit is acknowledged is the knob that turns a CP choice into a latency cost.",
  },
  {
    term: "Coordination services (ZooKeeper)",
    detail: "The canonical CP system: majority quorum makes split brain impossible, and the minority side of a partition refusing writes is this theorem’s trade-off in code.",
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Labelling a whole database “CP” or “AP”",
    consequence:
      "The label belongs to a configuration, not a product: the same MongoDB cluster behaves differently with w: 1 or secondary reads than with its majority defaults, and Cassandra changes with every query’s consistency level. State the guarantee per operation, together with the settings that give it.",
  },
  {
    mistake: "Assuming a CP database never returns stale reads",
    consequence:
      "Reads that skip the quorum can be stale: MongoDB documents that every read preference except primary may return stale data, and even a former primary cut off by a partition can serve stale reads for a while. Raft has the leader confirm with a majority that it still leads before answering a read for exactly this reason. Use the linearizable read path for reads that must be current.",
  },
  {
    mistake: "Treating a timed-out write as a failed write",
    consequence:
      "The leader may have committed it before the reply was lost. Retrying a non-idempotent write applies it twice; giving up tells the user it failed when it didn’t. Send writes with an idempotency key, or read back the outcome before retrying.",
  },
  {
    mistake: "Assuming R + W > N quorums make reads linearizable",
    consequence:
      "In Dynamo-style stores a read that overlaps an in-flight write can see the new value while a later read sees the old one, and last-write-wins can still drop one of two concurrent writes. When you need compare-and-set, use the store’s consensus path, such as Cassandra’s IF conditions, which run Paxos.",
  },
  {
    mistake: "Running a CP store on two nodes, or any even number",
    consequence:
      "A majority of two is two, so losing either node stops writes: no better than one node. etcd’s FAQ notes a 4-member cluster tolerates one failure, the same as 3, and an even split can leave neither side with a majority. Use 3 or 5 members.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    CAP is a <strong>conditional</strong>, not a menu: <em>if</em> the network partitions, a replicated system must
    either refuse some requests (CP) or answer with possibly stale data (AP).
  </>,
  <>
    Partitions are the environment, not a feature, so every multi-node system has P. “CA” only honestly describes a
    single machine.
  </>,
  <>
    CAP’s C is <strong>linearizability</strong> and its A means every non-failing node answers every request; neither
    is ACID’s C or an SLA percentage.
  </>,
  <>
    CAP is about <strong>replication</strong>. Sharding alone only decides how much data a partition makes
    unavailable; the CP/AP choice is made per replica group.
  </>,
  <>
    <strong>PACELC</strong> covers the other 99.9% of the time: with a healthy network you still trade latency against
    consistency on every request.
  </>,
  <>
    Choosing AP gives you eventual consistency, which needs session guarantees to feel correct and a stated conflict
    rule to converge on anything.
  </>,
  <>
    Consistency is picked <strong>per operation</strong>: strong for payments and inventory, session or eventual for
    feeds and counters.
  </>,
];
