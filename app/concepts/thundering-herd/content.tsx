/** Text and data for the thundering herd page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

export const HERD_ANALOGY: AnalogyItem[] = [
  { analogy: "A herd grazes calmly", stands_for: "many concurrent requests, all served from the cache" },
  { analogy: "A single clap of thunder startles them all at the same moment", stands_for: "one trigger: the hot entry expires, or the cache restarts" },
  {
    analogy: "Every animal bolts through the same narrow passage at the same instant",
    stands_for: "every request misses and goes to the database together",
  },
  { analogy: "They trample each other and jam the passage", stands_for: "connection-pool exhaustion, timeouts, retries" },
  {
    analogy: "The passage could easily handle them if they trickled through one at a time; nothing about it changed",
    stands_for: "the database’s capacity is the same: only the timing changed",
  },
];

export const ONE_DISTINCTION = `Thundering herd / cache stampede  →  TEMPORAL CORRELATION
                                     many actors act at the SAME INSTANT

Celebrity / hot key               →  DISTRIBUTIONAL SKEW
                                     one key gets more traffic than one node can serve`;

export const COMPARISON: DataTableRow[] = [
  { key: "cause", cells: ["Root cause", "Many waiters released by one trigger", "A cache miss on one key with many concurrent readers", "One key is disproportionately popular"] },
  { key: "cache", cells: ["Needs a cache?", <strong key="s">No: it’s the general mechanism</strong>, <strong key="s">Yes, by definition</strong>, <strong key="s">No</strong>] },
  { key: "duration", cells: ["Duration", "Transient spike", "Transient spike", <strong key="s">Permanent, until traffic changes</strong>] },
  { key: "for", cells: ["Requests are for", "Whatever they were all waiting on", <><strong key="s">The same value</strong>, redundantly</>, "The same key, legitimately"] },
  { key: "overwhelmed", cells: ["What gets overwhelmed", "Whatever they all rush to", "The origin behind the cache", "The single node or partition that owns the key"] },
  { key: "jitter", cells: ["Does TTL jitter help?", "Yes", "Yes", <strong key="s">No: nothing is synchronised</strong>] },
  {
    key: "single",
    cells: ["Does single-flight help?", "Yes", "Yes", <><strong key="s">Partly:</strong> it collapses duplicate rebuilds, but the key’s steady read volume still lands on one node</>],
  },
  { key: "salting", cells: ["Does key salting help?", "No", "No", <strong key="s">Yes: it’s the actual fix</strong>] },
  { key: "family", cells: ["Fix family", <strong key="s">De-synchronise</strong>, <>De-synchronise + <strong key="s">collapse duplicates</strong></>, <strong key="s">Redistribute or absorb</strong>] },
];

export const BOTH_FIXES = `single-flight lock       →  stops N duplicate rebuilds when it expires   (the stampede)
key salting/replication  →  spreads its steady read volume              (the celebrity)`;

export const FAMILY: DataTableRow[] = [
  {
    key: "avalanche",
    cells: [
      <strong key="s">Cache avalanche</strong>,
      <>
        <strong key="m">Many</strong> keys expire together (a batch warmed with identical TTLs), or the cache node restarts and loses
        everything. The whole read volume, not one key’s, lands on the database.
      </>,
      "TTL jitter across keys, staged warm-up, a concurrency limiter in front of the origin",
    ],
  },
  {
    key: "penetration",
    cells: [
      <strong key="s">Cache penetration</strong>,
      <>
        Requests for keys that <strong key="m">don’t exist</strong>. Every one misses and reaches the database, so the cache gives no
        protection at all, and it’s a cheap attack (request random IDs).
      </>,
      "Cache the negative result with a short TTL; a Bloom filter to reject impossible keys",
    ],
  },
];

export const DIAGNOSIS: DataTableRow[] = [
  {
    key: "stampede",
    cells: [<>A sharp origin-QPS spike at a <strong key="s">round-number interval</strong> (every 60 s), for <strong key="o">one query shape</strong></>, "Cache stampede"],
  },
  { key: "avalanche", cells: [<>An origin spike on <strong key="s">restart or deploy</strong> of the cache tier, across <strong key="o">many query shapes</strong></>, "Cache avalanche"] },
  {
    key: "celebrity",
    cells: [<><strong key="s">Sustained</strong> high load on <strong key="o">one</strong> node or partition while its peers idle, with no spike shape</>, "Celebrity / hot key"],
  },
  {
    key: "penetration",
    cells: [<>A high cache <strong key="s">miss rate</strong> with a <strong key="o">low hit rate that never improves</strong>, on ever-changing keys</>, "Cache penetration"],
  },
  {
    key: "retry",
    cells: [<>Load spikes synchronised to <strong key="s">client retries</strong>, not to your TTLs</>, "Retry storm: a thundering herd with no cache involved"],
  },
];

export const MITIGATION_ROWS: DataTableRow[] = [
  {
    key: "single",
    cells: [
      <strong key="s">Single-flight lock (mutex per key)</strong>,
      "Only one request recomputes the value; the others wait briefly, or get the stale value while it refreshes",
      <>
        Go’s <code key="c">singleflight</code> package; NGINX’s <code key="n">proxy_cache_lock</code>
      </>,
    ],
  },
  {
    key: "swr",
    cells: [
      <strong key="s">Stale-while-revalidate</strong>,
      "Serve everyone the stale value immediately while exactly one background request refreshes it",
      <>
        HTTP <code key="c">Cache-Control: stale-while-revalidate</code>, supported by Cloudflare and Fastly
      </>,
    ],
  },
  {
    key: "jitter",
    cells: [
      <strong key="s">Jittered TTL</strong>,
      <>Add randomness to expiry (<code key="c">60s ± 10s</code>) so keys don’t all expire at the same instant</>,
      "A standard cache-library option (e.g. Redis client-side TTL jitter)",
    ],
  },
  {
    key: "early",
    cells: [
      <strong key="s">Probabilistic early expiration</strong>,
      <>Recompute <em key="e">before</em> the actual expiry, with a probability that rises as expiry nears, so refreshes spread out over time</>,
      "Facebook’s XFetch algorithm",
    ],
  },
  {
    key: "background",
    cells: [<strong key="s">Proactive background refresh</strong>, "A scheduled job refreshes known hot keys before they’d ever expire under load", "Cache-warming jobs for a homepage or trending feed"],
  },
  {
    key: "backoff",
    cells: [<strong key="s">Exponential backoff + jitter (client side)</strong>, "Prevents synchronised retry storms after a transient failure", "The AWS SDK’s default retry policy"],
  },
];

export const SWR = "Stale-while-revalidate";
export const LOCK = "Single-flight lock";
export const WARM = "Warm ahead";
export const JITTER = "Jittered TTL";
export const DECIDE_OPTIONS = [SWR, LOCK, WARM, JITTER];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is briefly-stale data acceptable while the value refreshes?",
    answers: {
      [SWR]: "Required: readers get the old value during the refresh",
      [LOCK]: "Not needed: waiters get the fresh value",
      [WARM]: "Not needed: the key is refreshed before it expires",
      [JITTER]: "Not needed: it only moves the expiry",
    },
    examples: {
      [SWR]: "Trending topics shown a few seconds stale is fine",
      [LOCK]: "A bank account balance",
      [WARM]: "A homepage feed rebuilt by a cache-warming job",
      [JITTER]: "Any cache with per-key TTLs",
    },
  },
  {
    question: "Must the value always be exactly fresh?",
    answers: {
      [SWR]: "No: someone always gets the stale copy",
      [LOCK]: "Yes: others wait and are never served stale, but you still avoid N duplicate database hits",
      [WARM]: "As fresh as its schedule",
      [JITTER]: "No: it doesn’t change freshness",
    },
    examples: {
      [SWR]: "Trending topics",
      [LOCK]: "A bank account balance: staleness unacceptable",
      [WARM]: "A trending feed refreshed every minute",
      [JITTER]: "A product catalog",
    },
  },
  {
    question: "Is the hot key predictable in advance?",
    answers: {
      [SWR]: "Not needed: works for any key",
      [LOCK]: "Not needed: works for any key",
      [WARM]: "Required: the job must know which keys to refresh",
      [JITTER]: "Not needed: applies to every key",
    },
    examples: {
      [SWR]: "Whatever is popular right now at a CDN",
      [LOCK]: "Whatever is popular right now in your own cache",
      [WARM]: "Pre-refreshing a flash-sale product page before the sale starts",
      [JITTER]: "A batch of keys warmed together",
    },
  },
  {
    question: "Do you want a cheap, low-effort default with no code complexity?",
    answers: {
      [SWR]: "Cheap where the cache or CDN supports it",
      [LOCK]: "Some code, and a distributed lock to cover the whole fleet",
      [WARM]: "A scheduled job to own",
      [JITTER]: "Yes: one line on the TTL, spreading expiry automatically",
    },
    examples: {
      [SWR]: "Cache-Control: stale-while-revalidate at Cloudflare or Fastly",
      [LOCK]: "A Redis SETNX mutex around the load step",
      [WARM]: "A cron job refreshing the homepage keys",
      [JITTER]: "Any cache with per-key TTLs",
    },
  },
];

export const SINGLE_FLIGHT_CODE = `function getValue(key):
    value = cache.get(key)
    if value exists: return value

    if not acquireLock(key):              // someone else is already recomputing
        sleep briefly, then retry cache.get(key)   // or: return stale value if allowed
    else:
        try:
            value = computeExpensiveValue(key)
            cache.set(key, value, ttl = 60 + randomJitter())
            return value
        finally:
            releaseLock(key)`;

export const SYNC_CODE = `@Cacheable(value = "users", key = "#id", sync = true)
fun getUser(id: Long): User = userRepository.findById(id).orElseThrow()`;

export const TAKEAWAYS = [
  <>
    <strong>A thundering herd is a timing problem:</strong> many waiters released by one trigger rush the same resource at once. A
    cache stampede is that, applied to one cache entry.
  </>,
  <>
    <strong>A celebrity key is a popularity problem</strong>, and it needs different fixes (key salting, replication). Stampedes are
    spikes; a celebrity is a plateau.
  </>,
  <>
    Fix stampedes by de-synchronising (jittered TTLs, early or background refresh) and collapsing duplicates (single-flight,
    stale-while-revalidate).
  </>,
  <>
    Spring’s <code>@Cacheable(sync = true)</code> collapses the herd within one JVM only; a fleet needs a distributed lock.
  </>,
  <>Client retries need exponential backoff <em>with jitter</em>; backoff alone keeps everyone in lockstep.</>,
];
