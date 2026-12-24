/** Text and data for the Bloom filters page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { BloomDemo } from "@/components/sims/bloom-filters/state";

export const DEMOS = {
  addAndQuery: { m: 64, k: 3, n: 10, then: "query-fresh" },
  sizedForOnePercent: { m: 96, k: 7, n: 10, then: "query-fresh" },
  bigSizedForOnePercent: { m: 256, k: 7, n: 26, then: "query-fresh" },
  tooManyHashes: { m: 64, k: 8, n: 16, then: "query-fresh" },
  rightHashes: { m: 64, k: 3, n: 16, then: "query-fresh" },
  naiveDelete: { m: 64, k: 4, n: 16, then: "delete" },
  fillUntilItBreaks: { m: 64, k: 4, n: 0, then: "fill" },
} satisfies Record<string, BloomDemo>;

export const BLOOM_ANALOGY: AnalogyItem[] = [
  { analogy: "A cloakroom has a long wall of numbered hooks, all empty at opening time", stands_for: "the bit array of m bits, all 0" },
  {
    analogy: "When a guest arrives, three attendants each read the guest’s name, and each uses their own rule to pick one hook and hang a ribbon on it",
    stands_for: "inserting a key: k hash functions each pick one bit and set it to 1",
  },
  {
    analogy: "No coats are kept and no names are written down: only ribbons",
    stands_for: "the filter stores no keys, which is why it is small",
  },
  {
    analogy: "To ask “is Priya here?”, the attendants check Priya’s three hooks; if any hook is bare, Priya never came in",
    stands_for: "a query with any 0 bit: definitely not in the set, no false negatives",
  },
  {
    analogy: "If all three hooks have ribbons, Priya probably came, but the ribbons may have been hung for three other guests",
    stands_for: "all k bits 1: maybe, which is sometimes a false positive",
  },
  {
    analogy: "When a guest leaves you can’t take their ribbons down, because another guest may be relying on the same hook",
    stands_for: "no deletes: a bit can be shared by several keys",
  },
  {
    analogy: "On a busy night nearly every hook has a ribbon and the check says “probably here” about anyone",
    stands_for: "an overfilled filter, whose false-positive rate approaches 100%",
  },
];

export const MEMORY_ROWS: DataTableRow[] = [
  {
    key: "redis-set",
    cells: ["Redis set of IP addresses", "about 40 bytes (320 bits) per item, Redis’s own estimate", "≈ 40 GB", "Yes: exact, deletes, lists members"],
  },
  {
    key: "sorted",
    cells: ["Sorted array of 16-byte keys, no overhead at all", "128 bits per key", "16 GB", "Yes: exact, binary search"],
  },
  { key: "bloom-1", cells: ["Bloom filter, 1% false positives", "9.6 bits per key", "1.2 GB", "No: “maybe”, no deletes, no listing"] },
  { key: "bloom-01", cells: ["Bloom filter, 0.1% false positives", "14.4 bits per key", "1.8 GB", "No: same costs, rarer false positives"] },
];

export const SIZING_ROWS: DataTableRow[] = [
  { key: "10", cells: ["10%", "4.79", "4", "≈ 600 MB"] },
  { key: "1", cells: ["1%", "9.59", "7", "≈ 1.2 GB"] },
  { key: "0.1", cells: ["0.1%", "14.38", "10", "≈ 1.8 GB"] },
  { key: "0.01", cells: ["0.01%", "19.17", "14", "≈ 2.4 GB"] },
];

export const MECHANISM_TERMS: Term[] = [
  {
    term: "Insert",
    detail: "Hash the key k ways to get k positions in an array of m bits, and set those bits to 1. A bit that is already 1 stays 1.",
  },
  {
    term: "Query",
    detail:
      "Hash the key the same k ways and read those bits. If any is 0, the key was never inserted: inserting it would have set that bit. If all are 1, the key is probably in the set.",
  },
  {
    term: "Definitely not",
    detail: "A 0 bit is proof. A Bloom filter never gives a false negative, as long as nothing ever clears a bit.",
  },
  {
    term: "Maybe",
    detail: "All k bits can be 1 because other keys set them. That is a false positive, and the filter can’t tell it from a real hit; only the real lookup can.",
  },
];

export const VARIANT_ROWS: DataTableRow[] = [
  {
    key: "counting",
    cells: [
      <strong key="n">Counting Bloom filter</strong>,
      "No deletes",
      "A small counter per position instead of a bit: insert adds 1, delete subtracts 1, a position counts as set while its counter is above 0",
      "Summary Cache found 4-bit counters enough; Fan et al. (2014) put it at 3–4× the space of a plain filter for the same rate. Deleting a key that was never added corrupts it",
    ],
  },
  {
    key: "scalable",
    cells: [
      <strong key="n">Scalable Bloom filter</strong>,
      "Must know n in advance",
      "When one filter is full, add a bigger one with a tighter error P0·r^i; a query checks them all",
      "The total stays under P0 / (1 − r); queries slow down as filters stack up",
    ],
  },
  {
    key: "cuckoo",
    cells: [
      <strong key="n">Cuckoo filter</strong>,
      "No deletes, and space at low error rates",
      "Stores a short fingerprint of each key in one of two buckets (the other is bucket XOR hash(fingerprint)), moving fingerprints around like cuckoo hashing",
      "Inserts can fail when the table is nearly full; the same key can’t be inserted more than 2b times (b = bucket size); delete only keys that were added",
    ],
  },
  {
    key: "blocked",
    cells: [
      <strong key="n">Blocked (cache-local) Bloom filter</strong>,
      "k cache misses per query on a big filter",
      "The first hash picks one 64-byte block (a CPU cache line); all k bits are set inside it",
      "A slightly higher false-positive rate at the same size: RocksDB measured ≈ 0.95% vs 0.84% at 10 bits per key",
    ],
  },
  {
    key: "partitioned",
    cells: [
      <strong key="n">Partitioned (sliced) Bloom filter</strong>,
      "Hashes of one key can collide with each other",
      "Splits the m bits into k slices of m/k and gives each hash its own slice, so a key always sets exactly k bits",
      "Same asymptotic rate; it’s the building block of scalable Bloom filters",
    ],
  },
  {
    key: "ribbon",
    cells: [
      <strong key="n">Ribbon filter</strong>,
      "Bloom’s ~44% space overhead over the theoretical minimum",
      "Solves a system of linear equations over bits at build time (RocksDB, since 6.15)",
      "About 30% less memory than Bloom for the same rate, at 3–4× the CPU (RocksDB’s figures); built from the whole key set at once",
    ],
  },
];

const EXACT = "Exact set";
const BLOOM = "Bloom filter";
const COUNTING = "Counting Bloom";
const CUCKOO = "Cuckoo filter";
export const DECIDE_OPTIONS = [EXACT, BLOOM, COUNTING, CUCKOO];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is a wrong “yes” ever acceptable?",
    answers: {
      [EXACT]: "No: the answer itself must be right",
      [BLOOM]: "Yes, if a “maybe” only triggers the real (slower) check",
      [COUNTING]: "Yes, same as Bloom",
      [CUCKOO]: "Yes, same as Bloom",
    },
    examples: {
      [EXACT]: "A bank deciding whether an account number exists before moving money",
      [BLOOM]: "An LSM store skipping SSTables that can’t hold a key, then reading the ones that might",
      [COUNTING]: "A cache directory where a stale “maybe” costs one wasted request to a peer cache",
      [CUCKOO]: "A rate-limiter’s “seen this device before?” check that falls back to the database",
    },
  },
  {
    question: "Do keys ever need to be removed?",
    answers: {
      [EXACT]: "Yes, freely",
      [BLOOM]: "No: only adds; rebuild or rotate to forget",
      [COUNTING]: "Yes, but only keys that were really added",
      [CUCKOO]: "Yes, but only keys that were really added",
    },
    examples: {
      [EXACT]: "A shopping cart’s item list",
      [BLOOM]: "An SSTable’s filter: the file is immutable, so its key set never changes",
      [COUNTING]: "Summary Cache: proxies tracking which documents a peer holds as entries come and go",
      [CUCKOO]: "Redis CF.DEL on a filter of active session ids that expire",
    },
  },
  {
    question: "How much memory per key can you afford?",
    answers: {
      [EXACT]: "The key itself plus structure overhead: tens to hundreds of bits",
      [BLOOM]: "≈ 1.44·log2(1/ε) bits: 9.6 for 1%, regardless of key size",
      [COUNTING]: "Roughly 3–4× Bloom (4-bit counters)",
      [CUCKOO]: "≈ (log2(1/ε) + 3) / 0.955 bits; less than Bloom below about 3%",
    },
    examples: {
      [EXACT]: "A few thousand feature-flag user ids in a HashSet",
      [BLOOM]: "Billions of row keys across a Cassandra cluster, held in memory per SSTable",
      [COUNTING]: "A router’s small flow table where deletes matter more than bytes",
      [CUCKOO]: "A 0.1% filter of URLs already crawled, where Bloom would need 14.4 bits per key",
    },
  },
  {
    question: "Do you know how many keys there will be?",
    answers: {
      [EXACT]: "Doesn’t matter: it grows",
      [BLOOM]: "Must, roughly; past it the rate climbs. Use a scalable Bloom filter if not",
      [COUNTING]: "Must, roughly, and counters can overflow",
      [CUCKOO]: "Must: inserts start failing near ~95% full (Redis can add sub-filters)",
    },
    examples: {
      [EXACT]: "An unknown, unbounded set of tags",
      [BLOOM]: "A filter built when an SSTable is written: n is the file’s key count",
      [COUNTING]: "A per-node directory sized for the node’s cache capacity",
      [CUCKOO]: "Redis CF.RESERVE sized for a day’s expected device ids",
    },
  },
  {
    question: "What matters more: insert speed or lookup speed?",
    answers: {
      [EXACT]: "Both are fast in memory; memory is the cost",
      [BLOOM]: "Inserts never fail and cost k bit writes",
      [COUNTING]: "Like Bloom, with counter updates",
      [CUCKOO]: "Lookups read at most two buckets; inserts may move fingerprints around",
    },
    examples: {
      [EXACT]: "An in-process dedupe of a few thousand ids",
      [BLOOM]: "Logging every URL a CDN server sees, millions an hour",
      [COUNTING]: "A network switch updating per-flow state at line rate",
      [CUCKOO]: "A read-heavy blocklist checked on every request, updated rarely",
    },
  },
];

export const REDIS_CODE = `# Redis 8+ (Bloom filters are built in; before 8.0 they needed the RedisBloom module or Redis Stack)
BF.RESERVE usernames 0.001 1000000        # 0.1% false positives, sized for 1 million names
BF.ADD usernames "alice"                  # (integer) 1: newly added
BF.ADD usernames "alice"                  # (integer) 0: may have been added already
BF.EXISTS usernames "alice"               # (integer) 1: maybe
BF.EXISTS usernames "bob"                 # (integer) 0: definitely not
BF.MADD usernames "carol" "dave"
BF.INFO usernames

# A cuckoo filter, when you need deletes
CF.RESERVE sessions 1000000
CF.ADD sessions "s-42"
CF.DEL sessions "s-42"`;

export const KOTLIN_INDEX_CODE = `// Kirsch–Mitzenmacher: k positions from two hashes, g_i = h1 + i·h2 (mod m).
// Adding at full integer width before the mod (as Guava does) avoids short cycles
// when h2 shares a factor with m.
fun positions(h1: Int, h2: Int, k: Int, m: Int): IntArray =
    IntArray(k) { i ->
        val combined = h1.toLong() + i.toLong() * h2.toLong()
        Math.floorMod(combined, m.toLong()).toInt()
    }`;

export const GUAVA_CODE = `import com.google.common.hash.BloomFilter
import com.google.common.hash.Funnels
import java.nio.charset.StandardCharsets

// Sized for 10 million keys at 1%: Guava picks m and k from these two numbers.
// (Leave out the rate and it defaults to 3%.)
val seen: BloomFilter<CharSequence> =
    BloomFilter.create(Funnels.stringFunnel(StandardCharsets.UTF_8), 10_000_000L, 0.01)

fun isUsernameTaken(name: String): Boolean {
    if (!seen.mightContain(name)) return false   // definitely not: skip the database
    return userRepository.existsByUsername(name)  // maybe: ask the source of truth
}

fun register(name: String) {
    userRepository.save(User(name))
    seen.put(name)                                // add after the write succeeds
}`;

export const ROCKSDB_CODE = `import org.rocksdb.BlockBasedTableConfig
import org.rocksdb.BloomFilter
import org.rocksdb.Options
import org.rocksdb.RocksDB

RocksDB.loadLibrary()

// ~10 bits per key: about 1% false positives, one full filter per SST file.
val tableConfig = BlockBasedTableConfig()
    .setFilterPolicy(BloomFilter(10.0))

val options = Options()
    .setCreateIfMissing(true)
    .setTableFormatConfig(tableConfig)

val db: RocksDB = RocksDB.open(options, "/tmp/rocks-demo")`;

export const CQL_CODE = `-- Cassandra: tighter filter for a table read mostly by key.
-- Defaults: 0.01, or 0.1 with LeveledCompactionStrategy.
ALTER TABLE shop.orders WITH bloom_filter_fp_chance = 0.001;

-- Existing SSTables keep their old filter until rewritten:
--   nodetool upgradesstables -a shop orders`;

export const PG_CODE = `CREATE EXTENSION bloom;

CREATE TABLE tbloom AS
  SELECT (random() * 1000000)::int AS i1,
         (random() * 1000000)::int AS i2,
         (random() * 1000000)::int AS i3
  FROM generate_series(1, 1000000);

-- One index for equality on any combination of these columns.
-- 80-bit signature per row; i1 and i2 set 2 bits each, i3 sets 4.
CREATE INDEX bloomidx ON tbloom USING bloom (i1, i2, i3)
  WITH (length = 80, col1 = 2, col2 = 2, col3 = 4);

EXPLAIN ANALYZE SELECT * FROM tbloom WHERE i2 = 898732 AND i3 = 123451;`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Treating “maybe” as “yes”",
    consequence:
      "A Bloom filter only proves absence. Rejecting a username or blocking a card on a “maybe” wrongly refuses some fraction of honest requests. A “maybe” must lead to the real check.",
  },
  {
    mistake: "Sizing for today’s key count",
    consequence:
      "The rate depends on n/m. A filter sized for 1 million keys at 1% (9.6 bits per key, k = 7) is at about 16% with 2 million keys and 68% with 4 million (watch it happen with Fill in the sim). Size for the expected peak, or use a scalable filter.",
  },
  {
    mistake: "Deleting by clearing bits",
    consequence: "Bits are shared between keys, so clearing one key’s bits makes other keys read “definitely not”: false negatives, the one error a Bloom filter promises never to make.",
  },
  {
    mistake: "More hash functions to “be safe”",
    consequence:
      "Past (m/n)·ln 2 each extra hash fills the array faster than it helps, so the rate goes up again, and every lookup costs more. With 4 bits per key, k = 8 is far worse than k = 3.",
  },
  {
    mistake: "Weak or correlated hashes",
    consequence:
      "The formula assumes independent, uniform positions. Using h(key) mod m with a poor hash, or reducing h2 mod m first so it shares a factor with m, clusters bits and raises the real rate above the formula.",
  },
  {
    mistake: "Adding to the filter before the write is durable",
    consequence: "If the write then fails, the filter says “maybe” for a key that isn’t there: harmless, just a false positive. The opposite order (write, crash, never add) gives false negatives, so add after the write and rebuild the filter on recovery.",
  },
  {
    mistake: "Using it for a small set",
    consequence: "For a few thousand keys an exact HashSet costs little memory and gives exact answers. The filter pays off when the exact set doesn’t fit in memory, or has to be sent over the network.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    An <strong>exact set</strong> answers membership perfectly but costs the keys themselves plus overhead; at a billion keys that’s tens of
    gigabytes. A <strong>Bloom filter</strong> answers in about 10 bits per key, whatever the key’s size.
  </>,
  <>
    It is m bits and k hash functions. Insert sets k bits; query reads them. <strong>Any 0 means definitely not; all 1 means maybe.</strong> No
    false negatives, some false positives.
  </>,
  <>
    The false-positive rate is about <strong>(1 − e^(−kn/m))^k</strong>, minimised at k = (m/n)·ln 2. At that optimum,{" "}
    <strong>9.6 bits per key gives 1%</strong>, and each further 4.8 bits per key cuts the rate tenfold.
  </>,
  <>Two good hashes are enough: g_i = h1 + i·h2 (Kirsch–Mitzenmacher) gives k positions with the same asymptotic rate.</>,
  <>
    <strong>No deletes and no resizing</strong>: bits are shared and keys aren’t stored. Rebuild from the source, rotate filters, or use a
    counting, scalable or cuckoo filter, each with its own cost.
  </>,
  <>
    It shines in front of something expensive: LSM stores skip SSTables, CDNs skip caching one-hit wonders, Redis 8 has it built in as{" "}
    <code>BF.*</code>.
  </>,
];
