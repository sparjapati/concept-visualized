import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import { estimate, type EstimateInput } from "@/lib/sim/distributed-cache";

const rows = (table: React.ReactNode[][]): DataTableRow[] => table.map((cells, i) => ({ key: String(i), cells }));
const fmt = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits });

export const FUNCTIONAL = [
  "GET key, SET key value with an optional TTL, DELETE key.",
  "Conditional writes: set only if absent, or only if unchanged since my read (compare-and-set).",
  "Keys and values are opaque bytes; values are small (bytes to a few KB), with a hard cap (say 1 MB).",
  "A full node evicts something instead of refusing writes: it is a cache, not the system of record.",
];

export const NON_FUNCTIONAL = [
  "Latency: sub-millisecond at the median and around a millisecond at p99 inside one data centre.",
  "Throughput: around a million reads per second at peak, growing; add nodes to scale.",
  "Availability: losing a node costs some hit ratio for a while, never an outage, and never a flood that takes the database down.",
  "Consistency: eventual. A read may return a value a few milliseconds stale; the database stays the source of truth.",
  "Memory efficiency: per-key overhead matters at hundreds of millions of keys.",
];

export const ESTIMATE_INPUT: EstimateInput = {
  keys: 500e6,
  keyBytes: 50,
  valueBytes: 1000,
  overheadBytes: 70,
  nodeRamGB: 64,
  usableShare: 0.75,
  replicas: 2,
  peakReadQps: 1e6,
  peakWriteQps: 100e3,
};

export const EST = estimate(ESTIMATE_INPUT);

export const ESTIMATES = rows([
  ["Bytes per entry", "50 B key + 1 KB value + ~70 B bookkeeping (illustrative)", `${fmt(EST.bytesPerKey)} B`],
  ["Dataset", "500 M keys × bytes per entry", `${fmt(EST.datasetGB)} GB`],
  ["Usable memory per node", "64 GB RAM × 75% (headroom for fragmentation, buffers, forks)", `${fmt(EST.usableGB)} GB`],
  ["Shards (primaries)", "dataset ÷ usable memory, rounded up", fmt(EST.shards)],
  ["Machines with one replica each", "shards × 2", fmt(EST.totalNodes)],
  ["Peak operations", "1 M reads/s + 100 k writes/s", `${fmt(EST.totalQps / 1e6, 1)} M/s`],
  ["Per shard", "peak ÷ shards (if keys spread evenly)", `${fmt(EST.qpsPerShard / 1000)} k ops/s`],
  ["Network", "peak × (key + value) × 8 bits", `${fmt(EST.networkGbps, 1)} Gbit/s total, ${fmt(EST.networkPerShardGbps, 2)} per shard`],
]);

export const COMMANDS = {
  redis: `SET user:42:profile "{...}" EX 300      # store with a 300 s TTL
GET user:42:profile                      # hit: the value; miss: (nil)
SET lock:report "token-7f3c" NX EX 30    # only if absent: a lease / lock
DEL user:42:profile                      # invalidate after a DB write`,
  cas: `gets user:42:profile
VALUE user:42:profile 0 17 9814
{"name":"Asha"…}
END
cas user:42:profile 0 300 18 9814
{"name":"Asha K"…}
STORED                                   # EXISTS if someone wrote since 9814`,
};

export const NODE_PARTS = rows([
  ["Hash table", "key → entry; O(1) lookup", "Redis grows its dictionary by rehashing incrementally, a few buckets per operation, so a resize never blocks for long"],
  ["Recency (or frequency) data", "which entry to evict", "True LRU is a doubly linked list moved on every hit. Redis instead samples maxmemory-samples keys (default 5) and evicts the best candidate; Memcached keeps an LRU per slab class"],
  ["Expiry", "TTL per key", "Checked lazily on access, plus a background cycle that samples keys with a TTL and deletes the expired ones"],
  ["Memory allocator", "where the bytes live", "Memcached: 1 MB pages cut into fixed-size chunks per slab class, so a 90-byte item uses a 104-byte chunk. Redis: jemalloc, with fragmentation reported in INFO memory"],
]);

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A library keeps popular books on shelves at the front desk instead of fetching them from the basement stacks", stands_for: "the cache in front of the database" },
  { analogy: "The front desk is split into numbered counters and a sign says which counter holds which surname range", stands_for: "nodes, and the client's topology map (ring or slot table)" },
  { analogy: "When a counter is full, the book nobody has asked for longest goes back to the basement", stands_for: "LRU eviction" },
  { analogy: "If the sign is rewritten for one new counter by re-dividing all surnames, almost every reader walks to the wrong counter", stands_for: "hash mod N remapping most keys" },
  { analogy: "A deputy at each counter keeps a photocopy of its shelf", stands_for: "a replica that is promoted when the primary dies" },
  { analogy: "One bestseller gets copies at several counters", stands_for: "splitting a hot key into suffixed copies" },
];

export const BOTTLENECKS = rows([
  ["Hot key", "One key's traffic all lands on one node, whatever the placement", "Client near-cache with a short TTL; suffixed copies across nodes; replicate that key to every node"],
  ["Node loss without replicas", "Its keys are gone and every request for them goes to the database at once", "Replica per shard; gutter pool; leases so one client refills each key; database load shedding"],
  ["Resharding", "Moved keys are misses; moving slots copies data while serving traffic", "Consistent hashing or slots so only about 1/N moves; add capacity before the peak, a node at a time"],
  ["Big values", "A 5 MB value occupies the network and, on single-threaded Redis, the event loop", "Cap value size; compress; split into chunks; store blobs elsewhere and cache a pointer"],
  ["Connection count", "Thousands of app servers × every cache node", "A proxy (mcrouter, twemproxy, Envoy) or a per-host sidecar that pools connections"],
  ["Memory overhead and fragmentation", "Small values make per-key overhead a large fraction of RAM", "Pack small fields into hashes; pick the right slab sizes; watch fragmentation and keep headroom"],
]);

export const DECIDE_OPTIONS = ["hash(key) mod N", "Consistent hashing + vnodes", "Hash slots (fixed table)"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "Will the number of nodes change while the cache is in use?",
    answers: {
      "hash(key) mod N": "No: N is fixed for the life of the deployment.",
      "Consistent hashing + vnodes": "Yes, often, and nobody coordinates it: each client computes the ring.",
      "Hash slots (fixed table)": "Yes, and an operator or controller decides which slots move and when.",
    },
    examples: {
      "hash(key) mod N": "A batch job that shards a lookup table over 8 fixed in-memory workers for one run.",
      "Consistent hashing + vnodes": "A Memcached fleet behind a twemproxy pool with ketama distribution, where hosts are replaced weekly.",
      "Hash slots (fixed table)": "Redis Cluster: an operator runs a reshard to move 3,000 slots to a new node during off-peak hours.",
    },
  },
  {
    question: "How much of the cache can you afford to lose to a topology change?",
    answers: {
      "hash(key) mod N": "Most of it: going from N to N+1 nodes moves about N/(N+1) of keys.",
      "Consistent hashing + vnodes": "About 1/N: only the keys whose arc changed owner.",
      "Hash slots (fixed table)": "Exactly the slots you move, and you choose them.",
    },
    examples: {
      "hash(key) mod N": "A dev environment where a cold cache only costs a slower first minute.",
      "Consistent hashing + vnodes": "A session cache where losing a fifth of sessions to re-login is acceptable, losing four fifths is not.",
      "Hash slots (fixed table)": "A product catalogue cache warmed by moving slots one at a time while watching the database.",
    },
  },
  {
    question: "Who keeps the map from key to node?",
    answers: {
      "hash(key) mod N": "Every client, from a configured server list.",
      "Consistent hashing + vnodes": "Every client (or proxy), from the member list; all must agree on hash function and vnode labels.",
      "Hash slots (fixed table)": "The servers, gossiped among themselves; clients cache the table and fix it from MOVED redirects.",
    },
    examples: {
      "hash(key) mod N": "A PHP app with a hard-coded list of 3 cache hosts.",
      "Consistent hashing + vnodes": "Facebook's web servers hashing keys over hundreds of memcached servers in a cluster.",
      "Hash slots (fixed table)": "A cluster-aware Redis client that loads the slot table (CLUSTER SHARDS) at start-up and refreshes it on MOVED.",
    },
  },
  {
    question: "Do some operations need several keys on the same node?",
    answers: {
      "hash(key) mod N": "Only by hashing a shared part of the key yourself.",
      "Consistent hashing + vnodes": "Same: hash a shared prefix, otherwise keys scatter.",
      "Hash slots (fixed table)": "Yes: hash tags such as {user42} put keys on one slot, so multi-key commands work.",
    },
    examples: {
      "hash(key) mod N": "Not needed: a cache of rendered page fragments, each fetched on its own.",
      "Consistent hashing + vnodes": "A feed cache that hashes on user id so a user's items co-locate.",
      "Hash slots (fixed table)": "A cart stored as {cart:42}:items and {cart:42}:totals updated in one MULTI.",
    },
  },
];

export const KOTLIN_RING = `import java.security.MessageDigest
import java.util.TreeMap

class CacheRing(nodes: List<String>, private val vnodes: Int = 100) {
    private val ring = TreeMap<Long, String>()

    init { nodes.forEach(::add) }

    fun add(node: String) = repeat(vnodes) { ring[hash("$node#$it")] = node }
    fun remove(node: String) = repeat(vnodes) { ring.remove(hash("$node#$it")) }

    /** First vnode clockwise from the key's hash, wrapping past the top. */
    fun nodeFor(key: String): String =
        (ring.ceilingEntry(hash(key)) ?: ring.firstEntry()).value

    /** First 4 bytes of MD5 as an unsigned 32-bit number. Every client must use the same function. */
    private fun hash(s: String): Long {
        val d = MessageDigest.getInstance("MD5").digest(s.toByteArray())
        return (0..3).fold(0L) { acc, i -> acc or ((d[i].toLong() and 0xFF) shl (8 * i)) }
    }
}`;

export const KOTLIN_LRU = `class Lru<K, V>(private val capacity: Int) :
    LinkedHashMap<K, V>(16, 0.75f, /* accessOrder = */ true) {
    // get() moves an entry to the end; the eldest is the least recently used
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<K, V>) = size > capacity
}`;

export const PITFALLS: Pitfall[] = [
  { mistake: "Routing with hash(key) mod N", consequence: "Adding or losing one node remaps most keys, so the hit ratio collapses and the database takes the whole read load." },
  { mistake: "Leaving Redis on its default maxmemory-policy as a cache", consequence: "The default is noeviction: once maxmemory is reached, writes fail with an error instead of evicting. Set allkeys-lru or allkeys-lfu." },
  { mistake: "One vnode per server on a ring", consequence: "Arc sizes vary a lot, so one node owns far more keys than another; use around 100 or more vnodes per node." },
  { mistake: "Treating replicated cache writes as durable", consequence: "Redis replicates asynchronously: a primary can acknowledge a write and die before the replica has it." },
  { mistake: "Rehashing a dead node's keys onto the survivors without protection", consequence: "Its hottest key can overload the next node and cascade (the reason Facebook added the Gutter pool)." },
  { mistake: "Same TTL on every key written at the same time", consequence: "They all expire together and the misses arrive as one wave. Add jitter to TTLs." },
  { mistake: "Using a hash tag to place hot-key copies", consequence: "{k0}#1 and {k0}#2 hash only k0, so every copy lands on the same slot and node." },
  { mistake: "Storing multi-megabyte values", consequence: "They saturate the network and, on single-threaded Redis, block every other client while being written out." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A distributed cache is a placement function plus a bounded hash table per node: get both right and the rest is failure handling.",
  "hash(key) mod N moves about N/(N+1) of keys on a change; consistent hashing and hash slots move about 1/N.",
  "Vnodes even out key share, but load follows popularity: a hot key overloads one node whatever the placement.",
  "Losing a node is a miss storm on the database. Replicas, a gutter pool and leases keep it bounded.",
  "Replication in caches is asynchronous: it buys availability and hit ratio, not durability.",
  "Expiry is lazy plus sampled; eviction is approximated LRU or LFU. Set an eviction policy explicitly.",
];
