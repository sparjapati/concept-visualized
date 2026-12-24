/** Text and data for the gossip, heartbeats and logical clocks page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const OFFICE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Every few minutes each colleague phones one colleague picked at random and passes on everything they have heard",
    stands_for: "a gossip round with fanout 1: each node contacts a random peer and exchanges state",
  },
  {
    analogy: "News reaches a 1,000-person office after a couple of dozen rounds of calls, because the number of people who know roughly doubles each round",
    stands_for: "dissemination in O(log n) rounds",
  },
  {
    analogy: "A colleague who always answers on the second ring and now hasn’t answered for a minute worries you; one who is always slow, much less",
    stands_for: "phi accrual: suspicion measured against that node’s own history of heartbeat gaps",
  },
  {
    analogy: "Before telling everyone someone has left, you ask two other colleagues to try calling them, and you tell them you think they’re gone so they can say “I’m here”",
    stands_for: "SWIM: indirect probes through k members, then a suspicion they can refute",
  },
  {
    analogy: "Letters are numbered “one more than the highest number I’ve seen”, not by each office’s wall clock, because the clocks disagree",
    stands_for: "a Lamport clock instead of skewed physical clocks",
  },
  {
    analogy: "Each letter also carries a tally of how many letters its writer has read from each colleague, so you can tell whether they had read yours before writing",
    stands_for: "a vector clock: it tells happened-before apart from concurrent",
  },
];

export const FD_PROPERTIES: Term[] = [
  {
    term: "Completeness",
    detail: "Every crashed node is eventually suspected by every correct node. Easy on its own: suspect everyone.",
  },
  {
    term: "Accuracy",
    detail: "Correct nodes are not suspected. Easy on its own: suspect no one. A real detector trades one against the other.",
  },
  {
    term: "Detection time",
    detail: "How long after a crash until it is suspected (and, for membership, until every node knows).",
  },
  {
    term: "Load",
    detail: "Messages per node per second, and whether one node carries more than the others.",
  },
];

export const CHAIN_ROWS: DataTableRow[] = [
  row("central", <strong key="s">Central monitor</strong>, "One node pings all n", "O(n) on one node", "The monitor is a single point of failure, and its view of the network is the only one"),
  row("all", <strong key="s">All-to-all heartbeats</strong>, "Every node heartbeats every other", "O(n²) messages per interval", "1,000 nodes at 1 heartbeat/s is about a million messages a second"),
  row("fixed", <strong key="s">Fixed timeout</strong>, "Dead if silent for T", "Any of the above", "One number for every network: too short flags GC pauses, too long is slow"),
  row("phi", <strong key="s">Phi accrual</strong>, "Suspicion level from the gap history", "Heartbeats still needed", "Adapts the threshold per peer; still local, still needs heartbeats from everyone"),
  row("swim", <strong key="s">SWIM</strong>, "Random probe + indirect probes + suspicion", "Constant per node", "Detection time and load independent of n; membership spread by gossip"),
];

export const AKKA_CONF = `# Apache Pekko (and Akka) cluster failure detector, reference.conf defaults
pekko.cluster.failure-detector {
  heartbeat-interval = 1 s
  threshold = 8.0                    # phi; raise it (Akka's docs suggest 12) on noisy cloud networks
  max-sample-size = 1000             # inter-arrival samples kept
  min-std-deviation = 100 ms         # floor, so a very regular history doesn't make phi hair-triggered
  acceptable-heartbeat-pause = 3 s   # added to the mean: tolerates GC pauses and blips
}`;

export const PHI_KOTLIN = `// Illustrative phi accrual detector: one per monitored peer.
class PhiAccrualDetector(private val window: Int = 1000, private val minStdMs: Double = 100.0) {
    private val gaps = ArrayDeque<Double>()
    private var lastBeat: TimeMark? = null

    fun heartbeat() {
        lastBeat?.let { gaps.addLast(it.elapsedNow().inWholeMilliseconds.toDouble()) }
        if (gaps.size > window) gaps.removeFirst()
        lastBeat = TimeSource.Monotonic.markNow()          // monotonic: wall-clock jumps can't fake a gap
    }

    fun phi(): Double {
        val since = lastBeat?.elapsedNow()?.inWholeMilliseconds?.toDouble() ?: return 0.0
        val mean = gaps.average()
        val std = maxOf(sqrt(gaps.sumOf { (it - mean).pow(2) } / gaps.size), minStdMs)
        val pLater = 1 - normalCdf(since, mean, std)          // chance a heartbeat is still coming
        return -log10(pLater)
    }
}

val suspect = detector.phi() >= 8.0`;

export const SWIM_STEPS: FlowStep[] = [
  { label: "Ping a random member", detail: "once per protocol period" },
  { label: "No ack in time", detail: "ask k others to ping-req it" },
  { label: "Still no ack", detail: "mark it suspect, gossip that" },
  { label: "It refutes", detail: "alive, higher incarnation" },
  { label: "Or time runs out", detail: "declare it dead" },
];

export const MEMBERLIST_ROWS: DataTableRow[] = [
  row("probe", <code key="c">ProbeInterval</code>, "1 s", "One random member probed per interval"),
  row("timeout", <code key="c">ProbeTimeout</code>, "500 ms", "Wait for the direct ack"),
  row("indirect", <code key="c">IndirectChecks</code>, "3", "k members asked to probe on your behalf"),
  row("suspicion", <code key="c">SuspicionMult</code>, "4", "Suspicion timeout = 4 × log(N+1) × ProbeInterval, shrinking as independent confirmations arrive (Lifeguard)"),
  row("gossip", <code key="c">GossipInterval</code> , "200 ms", "Gossip messages to GossipNodes = 3 random members"),
  row("retransmit", <code key="c">RetransmitMult</code>, "4", "Each update is retransmitted 4 × log(N+1) times"),
  row("pushpull", <code key="c">PushPullInterval</code>, "30 s", "Full state sync with one random member: anti-entropy"),
  row("awareness", <code key="c">AwarenessMaxMultiplier</code>, "8", "Lifeguard: a struggling node backs its own probe interval off to up to 8 s"),
];

export const GOSSIP_TERMS: Term[] = [
  {
    term: "Anti-entropy (simple epidemic)",
    detail:
      "Every node periodically picks a random peer and the two compare their whole state and fix every difference. Reliable: it eventually spreads every update, but each exchange is heavy, so real systems compare digests or Merkle trees first.",
  },
  {
    term: "Rumour mongering (complex epidemic)",
    detail:
      "A node with a hot update keeps pushing it to random peers, and loses interest after meeting peers that already knew (Demers et al.: stop with probability 1/k, or after k such contacts). Cheap and fast, but a small fraction of nodes can miss the rumour, so it is backed up by occasional anti-entropy.",
  },
  {
    term: "Death certificates",
    detail:
      "A deletion can’t just remove an item, or anti-entropy would copy the old value back from a node that missed the delete. The delete spreads as a record of its own, kept long enough to reach everyone: what Cassandra calls a tombstone.",
  },
];

export const GOSSIP_USERS: DataTableRow[] = [
  row(
    "cassandra",
    <strong key="s">Apache Cassandra</strong>,
    "Every second each node gossips with one random live node, probably an unreachable one, and a seed if it hasn’t just talked to one",
    "Endpoint state with a generation (set at startup) and a version that increments about once a second; phi accrual on the heartbeat state, threshold 8",
  ),
  row(
    "consul",
    <strong key="s">Consul, Serf, Nomad</strong>,
    "HashiCorp memberlist: SWIM with Lifeguard; a LAN pool (port 8301) per datacenter and a WAN pool (8302) between servers",
    "Failure detection, membership and event broadcast in one protocol",
  ),
  row(
    "redis",
    <strong key="s">Redis Cluster</strong>,
    "Cluster bus on the data port + 10000; each node pings a few random nodes every second, plus anyone not heard from for half the node timeout",
    "Ping and pong carry a gossip section about a few random nodes. PFAIL is one node’s opinion; FAIL needs a majority of masters within 2 × node timeout",
  ),
  row(
    "dynamo",
    <strong key="s">Amazon Dynamo (2007 paper)</strong>,
    "Each node contacts a random peer every second and they reconcile their membership change histories; seeds prevent logically partitioned rings",
    "Failure detection is local (a peer that doesn’t answer is avoided); vector clocks version the data",
  ),
  row(
    "akka",
    <strong key="s">Akka / Apache Pekko Cluster</strong>,
    "Gossip of the cluster membership state; heartbeats between a subset of nodes",
    "Phi accrual failure detector, threshold 8, heartbeat every second",
  ),
];

export const CLOCK_PROBLEMS: Term[] = [
  {
    term: "Skew and drift",
    detail:
      "Quartz oscillators run slightly fast or slow and drift with temperature. NTP corrects them against servers over a variable network, so machines typically agree to within milliseconds on a LAN, worse across the internet, and arbitrarily badly when NTP is broken or blocked.",
  },
  {
    term: "Steps backwards",
    detail:
      "When a clock is far off, NTP (or an operator, or a VM resuming) can step it instead of slewing it gradually, so the wall clock can jump backwards and two readings can come out in the wrong order.",
  },
  {
    term: "Leap seconds",
    detail:
      "UTC has occasionally inserted a 61st second (the last on 31 December 2016). Kernels repeat a second, and on 1 January 2017 Cloudflare’s DNS failed when Go code saw time go backwards and computed a negative duration. Google and AWS now smear the leap second across 24 hours instead, so smeared and unsmeared clocks disagree by up to a second during the smear. The CGPM decided in 2022 to stop adding leap seconds by 2035.",
  },
  {
    term: "Wall clock vs monotonic clock",
    detail:
      "A wall clock (System.currentTimeMillis, CLOCK_REALTIME) tells the time of day and can jump. A monotonic clock (System.nanoTime, CLOCK_MONOTONIC, Kotlin’s TimeSource.Monotonic) only moves forward and is right for measuring timeouts, but its value means nothing on another machine.",
  },
];

export const MONOTONIC_KOTLIN = `// Measuring a timeout: monotonic, never the wall clock
val start = TimeSource.Monotonic.markNow()
val reply = peer.ping()
if (start.elapsedNow() > 500.milliseconds) suspect(peer)

// Wrong: an NTP step or leap second can make this negative or huge
val t0 = System.currentTimeMillis()
peer.ping()
val elapsed = System.currentTimeMillis() - t0`;

export const LAMPORT_RULES: Term[] = [
  { term: "Happened-before (→)", detail: "a → b if a comes before b on the same process, or a is the send of a message and b its receipt, or by transitivity through a chain of these." },
  { term: "Concurrent (∥)", detail: "Neither a → b nor b → a: neither event could have influenced the other, whatever the wall clocks say." },
  { term: "IR1", detail: "Each process increments its counter between any two of its events (in practice: before stamping each event)." },
  { term: "IR2", detail: "A message carries the sender’s timestamp; the receiver sets its counter above both its own value and the message’s: max(own, msg) + 1." },
  { term: "Clock condition", detail: "If a → b then C(a) < C(b). The converse does not hold." },
  { term: "Total order", detail: "Order events by (timestamp, process id). Every process computes the same order, consistent with →, which is enough for a distributed mutual-exclusion algorithm (Lamport’s own example) or a replicated log order." },
];

export const VECTOR_KOTLIN = `// A vector clock: one counter per node id
data class VectorClock(val counters: Map<String, Long> = emptyMap()) {
    fun tick(node: String) = VectorClock(counters + (node to (counters[node] ?: 0) + 1))

    fun merge(other: VectorClock) =
        VectorClock((counters.keys + other.counters.keys).associateWith { maxOf(counters[it] ?: 0, other.counters[it] ?: 0) })

    /** -1: this happened before other; 1: after; 0: concurrent (or equal) */
    fun compare(other: VectorClock): Int {
        val keys = counters.keys + other.counters.keys
        val le = keys.all { (counters[it] ?: 0) <= (other.counters[it] ?: 0) }
        val ge = keys.all { (counters[it] ?: 0) >= (other.counters[it] ?: 0) }
        return when { le && !ge -> -1; ge && !le -> 1; else -> 0 }
    }
}

// On receive: clock = clock.merge(msg.clock).tick(self)`;

export const HLC_RULES = `# Hybrid logical clock (Kulkarni et al. 2014): timestamp = (l, c), pt = local physical clock
send or local event:              receive message (l_m, c_m):
  l' = l                            l' = l
  l  = max(l', pt)                  l  = max(l', l_m, pt)
  c  = (l == l') ? c + 1 : 0        c  = if l == l' == l_m: max(c, c_m) + 1
                                         elif l == l':      c + 1
                                         elif l == l_m:     c_m + 1
                                         else:              0`;

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "membership",
    "Design membership / health checking for 10,000 nodes",
    "SWIM-style: random probes, indirect probes through k members, suspicion, updates piggybacked on pings",
    "Constant load per node and detection time independent of n; a central monitor or all-to-all heartbeats don’t scale",
  ),
  row(
    "cassandra",
    "How does Cassandra know a node is down?",
    "Gossip every second spreads heartbeat state; each node runs its own phi accrual detector (threshold 8) on it",
    "Down is a local opinion: no vote. Writes for it are hinted, and the node is used again when its heartbeats return",
  ),
  row(
    "propagate",
    "How long until a config change reaches every node?",
    "Gossip takes O(log n) rounds: about log₂ n + ln n rounds for push with fanout 1, fewer with a bigger fanout or push-pull",
    "1,000 nodes at one round per second: about 18 rounds (18 s) for push with fanout 1, about 5 for push-pull with fanout 3 (the sim’s model, averaged over seeds)",
  ),
  row(
    "gc",
    "A healthy node keeps getting marked dead",
    "GC pauses or overload exceed the timeout. Raise the threshold or add a pause allowance; use suspicion with refutation (SWIM, Lifeguard)",
    "Each false positive causes failover churn: rebalancing, re-replication, a new leader",
  ),
  row(
    "ordering",
    "Two users edit the same item on different replicas. Which wins?",
    "Detect concurrency with version vectors and merge (or keep siblings); LWW only if losing one is acceptable",
    "Timestamps from skewed clocks decide LWW, so a write that happened later can lose",
  ),
  row(
    "clock",
    "Why not order events by timestamp?",
    "Clocks skew, step backwards and smear leap seconds; use Lamport/vector clocks for causality, HLC for timestamps near real time",
    "CockroachDB pairs HLC with a 500 ms maximum offset; Spanner bounds uncertainty with TrueTime",
  ),
];

const FIXED = "Fixed timeout";
const PHI = "Phi accrual";
const SWIM = "SWIM (+ Lifeguard)";
export const FD_OPTIONS = [FIXED, PHI, SWIM];

export const FD_DECIDE: DecisionRow[] = [
  {
    question: "How many nodes watch each other?",
    answers: {
      [FIXED]: "A few: a leader and its followers, or a client and a server",
      [PHI]: "Tens to hundreds, each node judging the peers whose heartbeats it gets",
      [SWIM]: "Hundreds to thousands; load per node must stay constant",
    },
    examples: {
      [FIXED]: "Raft followers starting an election after an election timeout",
      [PHI]: "A 60-node Cassandra cluster",
      [SWIM]: "Consul agents on every machine in a datacenter",
    },
  },
  {
    question: "How variable are heartbeat delays?",
    answers: {
      [FIXED]: "Predictable: a LAN and short GC pauses",
      [PHI]: "Variable, but each peer’s own pattern is learnable",
      [SWIM]: "Variable, and sometimes the observer itself is the slow one",
    },
    examples: {
      [FIXED]: "A ZooKeeper session timeout on a quiet LAN",
      [PHI]: "Akka on EC2, with the threshold raised to 12 as Akka’s docs suggest",
      [SWIM]: "Lifeguard backing off probes on a CPU-starved Nomad client",
    },
  },
  {
    question: "What does a false positive cost?",
    answers: {
      [FIXED]: "Little: retry or re-elect",
      [PHI]: "Some: traffic is routed away until heartbeats return",
      [SWIM]: "A lot: the node is removed from membership for everyone",
    },
    examples: {
      [FIXED]: "An HTTP client timing out and retrying another replica",
      [PHI]: "Cassandra storing hints for a node marked down, then replaying them",
      [SWIM]: "A service dropped from Consul’s catalogue and its traffic shifted",
    },
  },
  {
    question: "Must every node agree on who is alive?",
    answers: {
      [FIXED]: "No: each caller decides for itself",
      [PHI]: "Not strictly: each node has its own view, spread by gossip",
      [SWIM]: "Yes, eventually: suspect / alive / dead updates are disseminated",
    },
    examples: {
      [FIXED]: "A load balancer’s health check removing one backend from its pool",
      [PHI]: "Two Cassandra nodes briefly disagreeing whether a third is up",
      [SWIM]: "Serf membership events triggering a cluster-wide handler",
    },
  },
  {
    question: "How much tuning can you afford?",
    answers: {
      [FIXED]: "One number, re-tuned per environment",
      [PHI]: "A threshold that means a probability, plus a pause allowance",
      [SWIM]: "Protocol period, k and suspicion multiplier; a library’s defaults usually do",
    },
    examples: {
      [FIXED]: "Kafka’s session.timeout.ms for consumers",
      [PHI]: "phi_convict_threshold left at 8 in cassandra.yaml",
      [SWIM]: "memberlist’s DefaultLANConfig vs DefaultWANConfig",
    },
  },
];

const LWW = "Wall-clock LWW";
const LAMPORT = "Lamport clock";
const VECTOR = "Vector clocks";
const HLC = "Hybrid logical clock";
export const ORDER_OPTIONS = [LWW, LAMPORT, VECTOR, HLC];

export const ORDER_DECIDE: DecisionRow[] = [
  {
    question: "Is it acceptable to silently lose one of two concurrent writes?",
    answers: {
      [LWW]: "Yes: the newest value is all that matters",
      [LAMPORT]: "Yes, but the winner must be the same on every replica and respect causality",
      [VECTOR]: "No: concurrent writes must be detected and merged",
      [HLC]: "Not for transactions: the database orders them and retries conflicts",
    },
    examples: {
      [LWW]: "A device’s last-seen time in Cassandra",
      [LAMPORT]: "Operation ids in a CRDT library such as Automerge (counter@actor)",
      [VECTOR]: "Dynamo’s shopping cart merging two concurrent versions",
      [HLC]: "Two transfers on the same CockroachDB row: one is retried",
    },
  },
  {
    question: "Do you need to know whether two events were concurrent?",
    answers: {
      [LWW]: "No",
      [LAMPORT]: "No: it gives an order, not concurrency",
      [VECTOR]: "Yes: that is what it is for",
      [HLC]: "No: it gives an order consistent with causality",
    },
    examples: {
      [LWW]: "Overwriting a cache entry",
      [LAMPORT]: "Lamport’s mutual-exclusion algorithm: everyone agrees who is next",
      [VECTOR]: "Riak returning siblings to the application",
      [HLC]: "MVCC versions in YugabyteDB",
    },
  },
  {
    question: "Must timestamps be close to real time?",
    answers: {
      [LWW]: "Yes, it is real time (and its errors)",
      [LAMPORT]: "No: a bare counter",
      [VECTOR]: "No: counters per node",
      [HLC]: "Yes: within the clock skew of physical time, and still causal",
    },
    examples: {
      [LWW]: "Expiring data with a TTL",
      [LAMPORT]: "Raft terms or Kafka leader epochs: counters that only need to grow",
      [VECTOR]: "Version metadata nobody reads as a time",
      [HLC]: "AS OF SYSTEM TIME reads in CockroachDB",
    },
  },
  {
    question: "How many writers are there?",
    answers: {
      [LWW]: "Any number: one timestamp per value",
      [LAMPORT]: "Any number: one integer",
      [VECTOR]: "Few replica ids: size grows with the number of writers",
      [HLC]: "Any number: the paper fits it in a 64-bit NTP-format timestamp",
    },
    examples: {
      [LWW]: "Millions of IoT devices writing readings",
      [LAMPORT]: "Thousands of collaborative-editor clients",
      [VECTOR]: "A three-replica Riak bucket keyed by vnode, not by client",
      [HLC]: "A 100-node CockroachDB cluster",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "A timeout shorter than a full GC pause",
    consequence: "Healthy nodes are declared dead during every major collection, triggering failovers and rebalancing that make the load worse.",
  },
  {
    mistake: "Treating “suspected” as “dead” for exclusive work",
    consequence: "A paused node wakes up still holding a lock or leadership. Anything exclusive needs a lease and a fencing token, not a failure detector.",
  },
  {
    mistake: "All-to-all heartbeats in a large cluster",
    consequence: "Traffic grows with n², and one slow observer can flag nodes that everyone else can reach.",
  },
  {
    mistake: "Measuring timeouts with the wall clock",
    consequence: "An NTP step or leap second produces negative or huge durations. Use System.nanoTime or TimeSource.Monotonic.",
  },
  {
    mistake: "Last-write-wins on data where every write matters",
    consequence: "Of two concurrent writes one is dropped, and clock skew picks which, even when the dropped one happened later.",
  },
  {
    mistake: "Reading causality from Lamport timestamps",
    consequence: "L(a) < L(b) only says b didn’t happen before a. It can’t distinguish a → b from concurrent; that needs vector clocks.",
  },
  {
    mistake: "Vector clocks keyed by client id",
    consequence: "The vector grows with every client. Key by replica (vnode) id; Dynamo truncated at about 10 entries, and Riak 2.0 moved to dotted version vectors.",
  },
  {
    mistake: "Assuming gossip is instant",
    consequence: "Updates take O(log n) rounds and a bit more to reach the last nodes; code that changes cluster state must wait for agreement (for example, Cassandra schema agreement).",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "In an asynchronous network a slow node and a dead node look the same, so a failure detector can only suspect: every design trades detection time against false positives.",
  "A central monitor is a single point of failure, and all-to-all heartbeats cost O(n²); a fixed timeout is one number that is either too short or too slow.",
  "Phi accrual turns silence into a suspicion level, -log10 of the chance a heartbeat is still coming, from each peer’s own gap history. Cassandra and Akka convict at phi 8.",
  "SWIM probes one random member per period, asks k others before suspecting, lets the suspect refute, and piggybacks membership on its pings: constant load per node. Lifeguard (memberlist, Consul) cuts its false positives sharply.",
  "Gossip spreads an update to everyone in O(log n) rounds; push-pull and a bigger fanout are faster, and anti-entropy backs up rumour mongering.",
  "Wall clocks skew, jump and smear, so timestamp-based last-write-wins silently loses writes. Measure durations with a monotonic clock.",
  "Lamport clocks guarantee a → b implies L(a) < L(b), giving a total order, but can’t reveal concurrency. Vector clocks can, at a cost of one entry per writer.",
  "Hybrid logical clocks keep Lamport’s causality guarantee while staying within clock skew of physical time (CockroachDB, YugabyteDB); TrueTime bounds the uncertainty with hardware instead.",
];
