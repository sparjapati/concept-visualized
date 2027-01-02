/** Text and data for the thundering herd page, kept apart from its layout in page.tsx. */
import Link from "@/components/navigation-link";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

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

const link = "underline underline-offset-4 hover:text-flow-primary";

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
  {
    key: "jitter",
    cells: [
      "Does TTL jitter help?",
      "Yes",
      <><strong key="s">Only across keys:</strong> it stops many keys expiring together, but one hot key still expires all at once</>,
      <strong key="s">No: nothing is synchronised</strong>,
    ],
  },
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
        everything. The whole read volume, not one key’s, lands on the database.{" "}
        <a key="a" href="#stampede-vs-avalanche" className={link}>
          Compared with a stampede below
        </a>
        .
      </>,
      "TTL jitter across keys, staged warm-up, a persistent or replicated cache tier, a concurrency limiter in front of the origin",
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
    cells: [
      <>
        A sharp origin-QPS spike at a <strong key="s">round-number interval</strong> (every 60 s), for <strong key="o">one query shape</strong>,
        while the overall hit rate barely moves
      </>,
      "Cache stampede",
    ],
  },
  {
    key: "avalanche",
    cells: [
      <>
        An origin spike lined up with a <strong key="s">deploy, bulk load, cache restart, flush or failover</strong>, across{" "}
        <strong key="o">many query shapes</strong>, with the hit rate dropping for every key
      </>,
      "Cache avalanche",
    ],
  },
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
    cells: [
      <>Load spikes synchronised to <strong key="s">client retries</strong>, not to your TTLs</>,
      <>
        Retry storm: a thundering herd with no cache involved (see{" "}
        <Link key="l" href="/concepts/retries-backoff-jitter/" className={link}>
          retries, backoff and jitter
        </Link>
        )
      </>,
    ],
  },
];

export const MITIGATION_ROWS: DataTableRow[] = [
  {
    key: "single",
    cells: [
      <strong key="s">Single-flight lock (mutex per key)</strong>,
      "Only one request recomputes the value; the others wait briefly, or get the stale value while it refreshes",
      <>
        Go’s <code key="c">singleflight</code> package; NGINX’s <code key="n">proxy_cache_lock</code>; leases in Facebook’s memcache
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
      "A random offset wherever the TTL is set, e.g. a Redis SET … EX of 3600 s ± 300 s",
    ],
  },
  {
    key: "early",
    cells: [
      <strong key="s">Probabilistic early expiration</strong>,
      <>Recompute <em key="e">before</em> the actual expiry, with a probability that rises as expiry nears, so refreshes spread out over time</>,
      "XFetch (Vattani, Chierichetti and Lowenstein, VLDB 2015)",
    ],
  },
  {
    key: "background",
    cells: [<strong key="s">Proactive background refresh</strong>, "A scheduled job refreshes known hot keys before they’d ever expire under load", "Cache-warming jobs for a homepage or trending feed"],
  },
  {
    key: "backoff",
    cells: [
      <strong key="s">Exponential backoff + jitter (client side)</strong>,
      <>
        Prevents synchronised retry storms after a transient failure (
        <Link key="l" href="/concepts/retries-backoff-jitter/" className={link}>
          retries, backoff and jitter
        </Link>
        )
      </>,
      "The AWS SDK’s default retry policy",
    ],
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
    Fix stampedes by collapsing duplicates (single-flight, stale-while-revalidate) and refreshing before expiry (probabilistic
    early or background refresh). Jittered TTLs de-synchronise <em>many</em> keys; they can’t help one.
  </>,
  <>
    Spring’s <code>@Cacheable(sync = true)</code> collapses the herd within one JVM only; a fleet needs a distributed lock.
  </>,
  <>
    <strong>A stampede is one hot key; an avalanche is many keys or the whole cache.</strong> Single-flight and stale-while-revalidate
    fix the first; jitter across keys, warm-up and a persistent or replicated cache tier fix the second. A limiter in front of the
    database is the backstop for both.
  </>,
  <>Client retries need exponential backoff <em>with jitter</em>; backoff alone keeps everyone in lockstep.</>,
];

// ——— Stampede vs avalanche ———

export const STAMPEDE_VS_AVALANCHE: DataTableRow[] = [
  {
    key: "trigger",
    cells: [
      "Trigger",
      <>
        <strong key="s">One hot key</strong> expires, or is deleted on a write
      </>,
      <>
        <strong key="s">Many keys</strong> expire together (a batch warmed or bulk-loaded with one TTL), or the cache tier goes away: a
        restart with nothing persisted, a flush, a failover to a cold node, a memory cut that evicts most keys
      </>,
    ],
  },
  {
    key: "radius",
    cells: ["Blast radius", "That one key’s share of traffic, for about one rebuild time", "The whole read volume, until every key is refilled"],
  },
  {
    key: "shapes",
    cells: [
      "Query shapes at the database",
      <>
        <strong key="s">One</strong>: the same query, many times over
      </>,
      <>
        <strong key="s">Many</strong>: one per key, plus duplicates of each
      </>,
    ],
  },
  {
    key: "metrics",
    cells: [
      "How it shows in the metrics",
      "A spike for one query shape, recurring at that key’s TTL; the overall hit rate barely moves",
      "The hit rate drops for every key at once; database load jumps across many query shapes, lined up with a deploy, a bulk load, a cache restart or a config change",
    ],
  },
  {
    key: "duration",
    cells: [
      "Duration",
      "Short: one rebuild, plus whatever queue it built",
      "Longer: every key must be refilled, and an overloaded database refills them slowly, so timed-out readers miss again",
    ],
  },
  {
    key: "fixes",
    cells: [
      "Fixes aimed at it",
      "Single-flight per key, stale-while-revalidate, probabilistic early refresh, background refresh of the hot key",
      "TTL jitter across keys (for keys expiring together); staged warm-up, a persistent or replicated cache tier (for a lost cache); a concurrency limiter in front of the database (for both)",
    ],
  },
  {
    key: "not",
    cells: [
      "Fixes that miss it",
      "TTL jitter: one key has one expiry, wherever it lands. A cache replica: it loses the key when the primary does",
      "Single-flight alone: still one query per distinct key, all at once. Serving stale after a restart: nothing is left to serve",
    ],
  },
];

export const FIX_SCOPE: DataTableRow[] = [
  {
    key: "single",
    cells: [
      <strong key="s">Single-flight / per-key lock</strong>,
      <>
        <strong key="s">Yes</strong>: N rebuilders become one
      </>,
      <>
        <strong key="s">Partly</strong>: N per key becomes one per key, but every distinct key still queries at once. In the sim that is
        60 queries inside a second, against a database that finishes 20 a second
      </>,
      "It removes duplicate misses for the same key. An avalanche’s problem is how many different keys miss.",
    ],
  },
  {
    key: "swr",
    cells: [
      <strong key="s">Stale-while-revalidate</strong>,
      <strong key="s">Yes</strong>,
      <>
        <strong key="s">Keys expiring together</strong>: yes, readers keep the old values, though the refreshes still arrive together.{" "}
        <strong key="n">Lost cache</strong>: no
      </>,
      <>
        It needs the old value to still be in the cache. Caffeine’s <code key="c">refreshAfterWrite</code> works this way: the old value is
        returned while one asynchronous reload runs.
      </>,
    ],
  },
  {
    key: "early",
    cells: [
      <strong key="s">Probabilistic early refresh</strong>,
      <strong key="s">Yes</strong>,
      <>
        <strong key="s">Keys expiring together</strong>: partly, busy keys refresh early at random times; rarely read keys can still expire
        together. <strong key="n">Lost cache</strong>: no
      </>,
      <>
        Each read refreshes early with a probability that rises as expiry nears (XFetch: when{" "}
        <code key="c">now − δ·β·ln(rand) ≥ expiry</code>), so on a busy key one reader refreshes before anyone misses.
      </>,
    ],
  },
  {
    key: "jitter",
    cells: [
      <strong key="s">TTL jitter</strong>,
      <>
        <strong key="s">No</strong>: one key has one expiry, wherever it lands
      </>,
      <>
        <strong key="s">Keys expiring together</strong>: yes, it’s the fix. <strong key="n">Lost cache</strong>: no, nothing is left to
        expire
      </>,
      "It de-correlates expiries across keys. It doesn’t change how many readers rebuild one key, or refill an empty cache.",
    ],
  },
  {
    key: "warm",
    cells: [
      <strong key="s">Staged warm-up / pre-warming</strong>,
      "Only for a hot key you can name in advance (refresh it before it expires)",
      <>
        <strong key="s">Yes</strong>: fill the cache before, or while, it takes traffic, and from a warm peer rather than the database
        where you can
      </>,
      "It turns one cold start into a controlled, rate-limited load instead of every reader’s miss.",
    ],
  },
  {
    key: "ha",
    cells: [
      <strong key="s">Persistent or replicated cache tier</strong>,
      <strong key="s">No</strong>,
      <>
        <strong key="s">Lost cache</strong>: yes. <strong key="n">Keys expiring together</strong>: no, a Redis replica deletes a key when
        its primary expires it
      </>,
      "It keeps the data through a restart or a node failure. It replicates expiries too, so it can’t de-synchronise them.",
    ],
  },
  {
    key: "limit",
    cells: [
      <strong key="s">Concurrency limiter / load shedding</strong>,
      "A backstop",
      "A backstop: the misses still happen, but the database survives them",
      "It caps queries in flight so the database stays healthy and refills keep completing; the excess fails fast or gets a fallback. It doesn’t reduce the misses.",
    ],
  },
];

export const STAMPEDE = "Cache stampede";
export const AVALANCHE = "Cache avalanche";
export const COLD_OPTIONS = [STAMPEDE, AVALANCHE];

export const COLD_DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How many different queries are hitting the database?",
    answers: {
      [STAMPEDE]: "One query shape, repeated",
      [AVALANCHE]: "Many query shapes at once, one per key",
    },
    examples: {
      [STAMPEDE]: "The same like-count query for one celebrity post, thousands of times over",
      [AVALANCHE]: "Every product-page query in a catalog that was bulk-warmed at deploy",
    },
  },
  {
    question: "What lines up with the spike?",
    answers: {
      [STAMPEDE]: "That key’s TTL, recurring for as long as the key stays hot",
      [AVALANCHE]: "A one-off event: a deploy or bulk load, a cache restart, a flush, a failover, a memory change",
    },
    examples: {
      [STAMPEDE]: "A viral post’s cached counter with a 60 s TTL: database load spikes every minute",
      [AVALANCHE]: "A Redis primary with persistence off restarts empty, and its replicas resync and empty too",
    },
  },
  {
    question: "What does the overall cache hit rate do?",
    answers: {
      [STAMPEDE]: "Barely moves: one key out of many",
      [AVALANCHE]: "Drops for every key at once",
    },
    examples: {
      [STAMPEDE]: "The dashboard looks normal except one query’s rate and latency",
      [AVALANCHE]: "The hit rate falls to near zero right after a cache node is replaced with a cold one",
    },
  },
  {
    question: "Which fix do you reach for first?",
    answers: {
      [STAMPEDE]: "Single-flight or stale-while-revalidate on that key; jitter won’t help",
      [AVALANCHE]: "Jitter if keys expired together; warm-up and a persistent or replicated tier if the cache was lost; a limiter in front of the database either way",
    },
    examples: {
      [STAMPEDE]: "@Cacheable(sync = true) on the counter loader per JVM, or a Redis lock across the fleet",
      [AVALANCHE]: "Catalog TTLs of 1 h ± 5 min after the deploy warm; a Redis replica with persistence on",
    },
  },
];

export const JITTER_CODE = `// A batch warmed together expires together. Spread it: 1 h ± 5 min instead of exactly 1 h.
val ttl = Duration.ofSeconds(60 * 60 + Random.nextLong(-5 * 60L, 5 * 60L + 1))
redisTemplate.opsForValue().set("product:$id", product, ttl)`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Taking the single-flight lock without an expiry",
    consequence:
      "If the request holding it crashes or hangs, the lock is never released and every later reader waits or misses for good. Acquire it with an expiry longer than a normal rebuild (Redis SET key token NX PX 10000), and release it only if the token is still yours.",
  },
  {
    mistake: "Letting waiters spin on the lock",
    consequence:
      "Thousands of readers re-checking the cache or the lock in a tight loop move the herd from the database onto Redis. Wait with backoff for a bounded time, then serve the stale value or fail fast.",
  },
  {
    mistake: "Deleting a hot key on every write",
    consequence:
      "Each update opens an empty slot that every concurrent reader misses at once: a stampede triggered by writes instead of expiry. For hot keys, write the new value into the cache, or mark it stale and let one request refresh it.",
  },
  {
    mistake: "Not deciding what readers get when the rebuild fails",
    consequence:
      "If the database query errors, the lock is released, the next reader tries again, and the struggling database takes a query per reader anyway. Serve the stale value on error (HTTP has stale-if-error, RFC 5861) or cache the failure for a few seconds.",
  },
  {
    mistake: "Restarting every instance at once with in-process caches",
    consequence:
      "Each instance comes back with an empty local cache, so a whole-fleet deploy is a cache avalanche on the database. Roll restarts a few instances at a time, and warm the hottest keys before an instance reports ready.",
  },
];
