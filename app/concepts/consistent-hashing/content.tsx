/** Text and data for the consistent hashing page, kept apart from its layout in page.tsx. */
import { ArrowLeftRight, Flame, Network, ServerCrash } from "lucide-react";
import type { CheckMatrixOption, CheckMatrixRow } from "@/components/concept/check-matrix";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

export const REQUIREMENT_OPTIONS: CheckMatrixOption[] = [
  { key: "modN", label: <code>mod N</code> },
  { key: "ring", label: "Ring" },
];

export const REQUIREMENTS: CheckMatrixRow[] = [
  {
    label: "Minimal disruption",
    detail: "Adding or removing one node moves as few keys as possible.",
    note: "Why: so scaling is a non-event.",
    values: { modN: false, ring: true },
  },
  {
    label: "No central directory",
    detail: "Any client can compute the owner alone.",
    note: "Why: so routing needs no extra lookup or shared state on the hot path.",
    values: { modN: true, ring: true },
  },
  {
    label: "Deterministic",
    detail: "Every client agrees on the owner.",
    note: "Why: otherwise client A writes user:8471 to N3 while client B reads it from N5 and finds nothing: a permanent cache miss, or two divergent copies of a row.",
    values: { modN: true, ring: true },
  },
  {
    label: "Balanced",
    detail: "Nodes get roughly equal shares.",
    note: "Why: otherwise one node is the bottleneck.",
    values: { modN: true, ring: true },
  },
];

export const LOOKUP_CODE = `
class ConsistentHashRing(
    private val vnodesPerNode: Int = 160,
    private val hash: (String) -> Long = ::murmur3_64,   // NOT String.hashCode()
) {
    private val ring = TreeMap<Long, String>()           // ring position -> physical node id

    fun addNode(nodeId: String) {
        repeat(vnodesPerNode) { i -> ring[hash("$nodeId#$i")] = nodeId }
    }

    fun removeNode(nodeId: String) {
        repeat(vnodesPerNode) { i -> ring.remove(hash("$nodeId#$i")) }
    }

    /** First token clockwise from the key; falling back to the first entry IS the wrap-around. */
    fun nodeFor(key: String): String? {
        if (ring.isEmpty()) return null
        val position = hash(key)
        return (ring.ceilingEntry(position) ?: ring.firstEntry()).value
    }
}`;

export const PREFERENCE_CODE = `
/** The R nodes that should hold this key: owner first, then successors clockwise. */
fun preferenceList(key: String, replicas: Int): List<String> {
    val distinct = LinkedHashSet<String>()
    val position = hash(key)

    // tailMap gives us "clockwise from here"; appending ring.values covers the wrap-around.
    for (nodeId in ring.tailMap(position, true).values + ring.values) {
        distinct.add(nodeId)   // a Set skips further vnodes of a machine already chosen
        if (distinct.size == replicas) break
    }
    return distinct.toList()
}`;

export const LIMITS = [
  {
    icon: Flame,
    title: "It balances keys, not load",
    body: "If one key is requested a million times a second, all million go to one node. The celebrity hot-key problem is untouched. Fixes are separate: key salting, or bounded-load consistent hashing, which caps a node’s share and spills overflow to the next node clockwise.",
  },
  {
    icon: ServerCrash,
    title: "It doesn’t make failure domains safe",
    body: "Three replicas chosen by walking clockwise can easily all sit in one rack or one availability zone. Real implementations make the walk rack- and AZ-aware, skipping candidates in a failure domain they already used.",
  },
  {
    icon: ArrowLeftRight,
    title: "It doesn’t give you range queries",
    body: "Keys are scattered by hash, so “all keys between X and Y” is meaningless on the ring.",
  },
  {
    icon: Network,
    title: "It isn’t free of coordination",
    body: "Every client still needs an accurate node list. Consistent hashing removes the per-key directory, not the need for membership (gossip, ZooKeeper, etcd).",
  },
];

export const ALTERNATIVES = [
  {
    name: "Fixed partition count",
    how: "Hash into a large fixed number of logical partitions (say 1024); map partitions → nodes separately.",
    strengths:
      "Dead simple, the key → partition mapping never changes, rebalancing moves whole partitions, and the partition count is an explicit capacity decision.",
    weaknesses: "Partition count is fixed at creation; a poor fit if membership churns constantly.",
  },
  {
    name: "Rendezvous (HRW) hashing",
    how: "Compute hash(key, node) for every node and pick the highest.",
    strengths: "Simpler than a ring, no vnodes needed, trivially supports weights, minimal disruption by construction.",
    weaknesses: "O(N) per lookup: fine for tens of nodes, not thousands.",
  },
  {
    name: "Jump consistent hash",
    how: "A short numeric loop mapping a key to a bucket in 0…N−1.",
    strengths: "Zero memory, very fast, near-perfect balance.",
    weaknesses:
      "Buckets must be numbered contiguously and you can only add or remove at the end: you cannot remove an arbitrary node.",
  },
  {
    name: "Maglev hashing",
    how: "Build a lookup table that is both very even and minimally disruptive.",
    strengths: "Constant-time lookup, excellent balance.",
    weaknesses: "More complex; the table must be rebuilt on every membership change.",
  },
];

export const USED_BY: Term[] = [
  { term: "Cassandra / ScyllaDB", detail: "Token ring with vnodes; preference list for replicas" },
  { term: "DynamoDB / Riak", detail: "Dynamo-derived ring, preference lists, hinted handoff" },
  { term: "memcached clients (ketama)", detail: "Client-side ring so a dead server invalidates only its share" },
  { term: "Envoy / nginx / HAProxy", detail: "ring_hash and maglev upstream policies for session affinity" },
  { term: "CDNs", detail: "Choosing which edge cache holds an object" },
  { term: "Service meshes", detail: "Sticky routing to a backend instance" },
];

export const CH = "Consistent hashing";
export const FP = "Fixed partitions";
export const RJ = "Rendezvous / jump";

export const STRATEGY_ROWS = [
  {
    question: "How often does membership change?",
    answers: { [CH]: "Constantly and unpredictably", [FP]: "Rarely and deliberately", [RJ]: "Occasionally, at the tail" },
    examples: {
      [CH]: "Autoscaled cache tier; instances replaced hourly",
      [FP]: "A 6-node Postgres or Elasticsearch cluster resized quarterly",
      [RJ]: "A worker pool numbered 0…N−1 that scales in and out",
    },
  },
  {
    question: "Do you need to remove an arbitrary node?",
    answers: { [CH]: "Yes", [FP]: "Yes", [RJ]: "Jump: no, tail only" },
    examples: {
      [CH]: "An AZ fails and takes 3 of 12 cache nodes",
      [FP]: "Any database node can die",
      [RJ]: "Shrinking a numbered worker fleet",
    },
  },
  {
    question: "How many nodes?",
    answers: { [CH]: "Any", [FP]: "Any", [RJ]: "Rendezvous: tens (it’s O(N))" },
    examples: { [CH]: "500 edge caches", [FP]: "Tens", [RJ]: "20 backends behind a proxy" },
  },
  {
    question: "Do nodes have different capacity?",
    answers: {
      [CH]: "Yes, via token counts",
      [FP]: "Awkward: you’d assign uneven partition counts",
      [RJ]: "Rendezvous: yes, weights are trivial",
    },
    examples: {
      [CH]: "Mixed instance types after a migration",
      [FP]: "Uniform fleet",
      [RJ]: "Canary node taking 5%",
    },
  },
  {
    question: "Is the cost of a remap a cache miss or a data move?",
    answers: {
      [CH]: "A cache miss",
      [FP]: "A data move, so you want whole partitions, planned",
      [RJ]: "Either",
    },
    examples: { [CH]: "CDN object placement", [FP]: "Sharded database", [RJ]: "Stateless routing" },
  },
];

export const LOW = "Low (8–32)";
export const HIGH = "High (128–256)";

export const VNODE_ROWS = [
  {
    question: "Is topology gossiped between many nodes?",
    answers: { [LOW]: "Yes: keep the ring small", [HIGH]: "No, the ring is client-side only" },
    examples: {
      [LOW]: "A large Cassandra cluster where token exchange costs bandwidth",
      [HIGH]: "A memcached client library (ketama’s 160)",
    },
  },
  {
    question: "Does rebalancing stream data per range?",
    answers: {
      [LOW]: "Yes: fewer, larger ranges stream more efficiently",
      [HIGH]: "No, it’s stateless routing",
    },
    examples: { [LOW]: "Cassandra 4.0’s default of 16", [HIGH]: "A load balancer’s ring" },
  },
  {
    question: "How few physical nodes are there?",
    answers: { [LOW]: "Many nodes already average out", [HIGH]: "Few nodes need more tokens to look even" },
    examples: { [LOW]: "A 60-node cluster", [HIGH]: "A 3-node cache tier" },
  },
];

export const MISTAKES: Pitfall[] = [
  {
    mistake: "Using String.hashCode() as the ring hash",
    consequence:
      "Poorly distributed and only stable for String on the JVM. Use murmur3, xxHash or MD5 so nodes and languages agree forever.",
  },
  {
    mistake: "One token per physical node",
    consequence: "Wildly uneven arcs, and a dead node dumps its whole load on one successor.",
  },
  {
    mistake: "Forgetting the wrap-around case",
    consequence: "Keys past the last token get no owner: the classic first-implementation bug.",
  },
  {
    mistake: "Building a preference list without deduplicating physical nodes",
    consequence: "“3 replicas” that are three virtual nodes on one machine.",
  },
  {
    mistake: "Ignoring racks and AZs when walking clockwise",
    consequence: "All replicas in one failure domain; one rack loss means data loss.",
  },
  {
    mistake: "Expecting it to fix hot keys",
    consequence: "It balances keys, not request volume. A celebrity key still cooks one node.",
  },
  {
    mistake: "Hashing the wrong thing",
    consequence:
      "Hashing a full URL when you meant the object ID puts ?utm_source= variants on different nodes and multiplies your cache footprint.",
  },
  {
    mistake: "Nodes disagreeing on the ring",
    consequence: "Two clients with different node lists write the same key to different nodes. Membership needs its own source of truth.",
  },
  {
    mistake: "Reaching for it when a fixed partition count is simpler",
    consequence: "Extra complexity with no benefit if your cluster changes size twice a year.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>mod N is the problem.</strong> Adding one node to four remaps ~80% of keys, worst exactly when you’re
    scaling up.
  </>,
  <>
    <strong>The ring rule is one sentence:</strong> hash keys and nodes into the same circular space; a key belongs to
    the first node clockwise.
  </>,
  <>
    <strong>Adding or removing a node moves only ~1/N of keys</strong>, and only from one neighbour.
  </>,
  <>
    <strong>Virtual nodes are not optional.</strong> They fix uneven arcs, spread a failed node’s load across all
    survivors, and let unequal machines take unequal shares.
  </>,
  <>
    <strong>It balances keys, not load</strong>: hot keys, failure domains and membership all need separate solutions.
  </>,
  <>
    <strong>Replication is a clockwise walk</strong> to the next R <em>distinct physical</em> nodes.
  </>,
  <>
    <strong>For databases, a fixed partition count is usually the better choice.</strong> Consistent hashing pays off
    when membership churns constantly: caches, proxies, meshes.
  </>,
];

export const CONNECTIONS: Term[] = [
  {
    term: "Database sharding",
    detail: "Consistent hashing is one of the sharding techniques, and fixed partition counts often beat it for databases.",
  },
  { term: "Distributed caches", detail: "The cache tier is consistent hashing’s most natural home." },
  {
    term: "Thundering herd",
    detail: "What a mass cache remap causes downstream, and why mod N rehashing is dangerous rather than merely wasteful.",
  },
  { term: "Redis Cluster", detail: "Its fixed 16384 hash slots are a deliberate alternative to a hash ring." },
  {
    term: "A hash map",
    detail: "The single-machine version of the same problem: buckets, a hash function, and what a resize costs.",
  },
  {
    term: "ZooKeeper and coordination",
    detail: "The ring removes the per-key directory but still needs an agreed node list; this is where that agreement usually lives.",
  },
  {
    term: "Load balancing",
    detail: "Ring-hash and Maglev are load-balancing policies, alongside round robin, least-connections and power-of-two-choices.",
  },
];
