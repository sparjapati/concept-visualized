/** Text and data for the HashMap internals page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";

export const HASHMAP_ANALOGY: AnalogyItem[] = [
  { analogy: "a hotel’s wall of numbered mail pigeonholes", stands_for: "the bucket array" },
  { analogy: "the receptionist who looks up your letters", stands_for: "the get method" },
  { analogy: "checking every pigeonhole for your name", stands_for: "a linear scan, O(n)" },
  { analogy: "quick math on your name that gives a hole number", stands_for: "hashCode(), then the spread and the mask" },
  { analogy: "usually one guest, one hole", stands_for: "one entry in a bucket" },
  { analogy: "two guests whose names give the same number, so their letters share a small stack", stands_for: "a collision, and the chain it makes (a tree once it grows past 8)" },
  { analogy: "flipping through the short stack and checking the name on each letter", stands_for: "equals() inside the matching bucket" },
  { analogy: "management building a bigger wall when holes get crowded, and re-sorting the mail", stands_for: "a resize once size passes capacity × 0.75" },
  { analogy: "doubling the wall each time (16 holes, then 32, then 64)", stands_for: "capacity doubling, which keeps it a power of two" },
  { analogy: "asking one yes/no question per stack: “does your number have this extra digit lit up?”", stands_for: "the hash & oldCapacity bit that sends an entry to the lo or hi list" },
];

export const SPREAD_CODE = `// What HashMap does to a key, in Kotlin (the real code is Java)
fun spread(h: Int): Int = h xor (h ushr 16)

fun indexFor(key: String?, tableLength: Int): Int {
    val h = key?.hashCode() ?: 0            // a null key hashes to 0, so it lives in bucket 0
    return (tableLength - 1) and spread(h)  // a bit mask, not a modulo; tableLength is a power of two
}`;

export const SPLIT_CODE = `capacity 16 (mask 0b01111) -> resize to 32 (mask 0b11111)
for each entry in old bucket j: look at the one new bit, hash & 16
  0 -> stays at index j          (the "lo" list)
  1 -> moves to index j + 16     (the "hi" list)
each list keeps the entries' original relative order`;

export const CONTRACT_CODE = `class Sku(val code: String) {
    override fun equals(other: Any?) = other is Sku && other.code == code
    // Without this override, two equal Sku objects usually hash to different buckets
    // and map[Sku("A1")] misses an entry that was put with another Sku("A1").
    override fun hashCode() = code.hashCode()
}`;

export const SIZE_CODE = `// Expecting about 1,000 entries? Ask for the right size up front (Java 19+)
val sized = HashMap.newHashMap<String, Int>(1000)   // 2,048 buckets, no resize on the way

// Before Java 19: capacity = ceil(n / 0.75) buckets
val older = HashMap<String, Int>((1000 / 0.75).toInt() + 1)`;

export const MAP = "HashMap";
export const LINKED = "LinkedHashMap";
export const TREE = "TreeMap";
export const CONCURRENT = "ConcurrentHashMap";
export const DECIDE_OPTIONS = [MAP, LINKED, TREE, CONCURRENT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Do you need a particular iteration order?",
    answers: { [MAP]: "No: any order is fine", [LINKED]: "Yes: insertion (or access) order", [TREE]: "Yes: sorted by key", [CONCURRENT]: "No order guarantee" },
    examples: {
      [MAP]: "Counting word frequencies, where the order of the result doesn’t matter",
      [LINKED]: "An LRU cache, or a JSON response whose fields must keep their order",
      [TREE]: "A leaderboard or price ladder read in sorted key order",
      [CONCURRENT]: "A shared counter table nobody iterates in order",
    },
  },
  {
    question: "Do you need range queries (the next key above X)?",
    answers: { [MAP]: "No: exact lookups only", [LINKED]: "No: exact lookups only", [TREE]: "Yes: subMap, floorKey, ceilingKey", [CONCURRENT]: "No: exact lookups only" },
    examples: {
      [MAP]: "Looking up a user by id",
      [LINKED]: "Looking up a session by token while keeping recency order",
      [TREE]: "Finding every booking between two dates",
      [CONCURRENT]: "Looking up a connection by id from many threads",
    },
  },
  {
    question: "Do several threads write to the map at once?",
    answers: { [MAP]: "No: one thread owns it", [LINKED]: "No: one thread owns it", [TREE]: "No: one thread owns it", [CONCURRENT]: "Yes: safe concurrent reads and writes" },
    examples: {
      [MAP]: "Request-local scratch data, built and discarded by one thread",
      [LINKED]: "A single-threaded LRU inside one worker",
      [TREE]: "A sorted index built once, then read",
      [CONCURRENT]: "A cache or registry hit by many request threads at once",
    },
  },
  {
    question: "How much does the plain lookup speed matter?",
    answers: { [MAP]: "Fastest: O(1) on average", [LINKED]: "Same speed, a little more memory for the order links", [TREE]: "O(log n) per operation", [CONCURRENT]: "O(1) on average, with some concurrency overhead" },
    examples: {
      [MAP]: "A hot lookup table of a million ids",
      [LINKED]: "The same table where you also need to evict the oldest entry",
      [TREE]: "A smaller index where sorted access is worth the extra log n",
      [CONCURRENT]: "A hot table that several threads read and update",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A HashMap turns a key into an array index:</strong> <code>hashCode()</code>, spread with <code>h ^ (h &gt;&gt;&gt; 16)</code>,
    then masked with <code>(n − 1) &amp; hash</code>, which is why the array length is always a power of two.
  </>,
  <>
    <strong>Collisions are normal.</strong> Entries sharing a bucket form a chain checked with <code>equals()</code>; a bin of 8 turns
    into a tree on the 9th entry only when the table has 64 or more buckets, otherwise the map resizes instead.
  </>,
  <>
    <strong>The map doubles once size passes capacity × 0.75,</strong> and doubling lets each entry decide with one bit
    (<code>hash &amp; oldCapacity</code>) whether it stays or moves up by the old capacity.
  </>,
  <>
    <strong>Keys must keep <code>hashCode()</code> and <code>equals()</code> consistent and immutable,</strong> or the entry is
    stored where lookups never look.
  </>,
  <>
    <strong>Size a map up front when you know how many entries it will hold,</strong> and use <code>ConcurrentHashMap</code> when
    threads share one.
  </>,
];
