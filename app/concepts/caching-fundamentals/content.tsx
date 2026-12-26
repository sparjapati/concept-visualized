/** Text and data for the caching fundamentals page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const DRAWER_ANALOGY: AnalogyItem[] = [
  {
    analogy: "The supply room has everything and is always right, but it’s a walk away",
    stands_for: "the database: authoritative and slow",
  },
  {
    analogy: "Your desk drawer holds only the tools you use most, within arm’s reach",
    stands_for: "the cache: small, fast, a copy",
  },
  {
    analogy: "If the tool isn’t in the drawer, you walk to the supply room",
    stands_for: "a cache miss falling through to the database",
  },
  {
    analogy: "and usually bring a copy back to the drawer for next time",
    stands_for: "populating the cache on a miss",
  },
];

export const FRIDGE_ANALOGY: AnalogyItem[] = [
  { analogy: "A fridge has limited shelf space, so to put something new in, something has to come out", stands_for: "a full cache evicting an entry" },
  { analogy: "Throw out whatever nobody has touched for longest", stands_for: "LRU" },
  { analogy: "Throw out what gets eaten least often overall, even if someone had some yesterday", stands_for: "LFU" },
  { analogy: "Throw out whatever went in first, however popular it is", stands_for: "FIFO" },
  { analogy: "Throw out anything past its use-by date, however popular", stands_for: "TTL expiry, which bounds staleness" },
];

export const PATTERN_ROWS: DataTableRow[] = [
  {
    key: "aside",
    cells: [
      <><strong key="s">Cache-aside</strong> (lazy loading)</>,
      "The app checks the cache → miss → reads the database → the app populates the cache",
      "Simplest and most common. The first request for any key is always a slow miss, and concurrent misses on the same key risk a thundering herd",
    ],
  },
  {
    key: "through",
    cells: [
      <strong key="s">Read-through</strong>,
      <>The same idea, but the cache <em key="e">itself</em> owns the database fallback; the app just asks the cache</>,
      <>Centralises the loading logic (e.g. Guava <code key="c">LoadingCache</code>, Spring <code key="d">@Cacheable</code> with a loader)</>,
    ],
  },
  {
    key: "wt",
    cells: [<strong key="s">Write-through</strong>, <>Every write updates the cache <strong key="b">and</strong> the database synchronously before returning</>, "Cache and database never diverge, but every write pays for two systems"],
  },
  {
    key: "wb",
    cells: [
      <><strong key="s">Write-behind</strong> (write-back)</>,
      "The write hits the cache immediately; the database write is deferred and batched",
      "Great write latency, but a crash before the deferred write flushes loses data",
    ],
  },
  {
    key: "wa",
    cells: [
      <strong key="s">Write-around</strong>,
      "Writes go straight to the database, bypassing the cache; the cache only fills on a later read",
      "Avoids filling the cache with data that’s rarely read again soon after it’s written",
    ],
  },
];

export const ASIDE = "Cache-aside";
export const THROUGH = "Read-through";
export const READ_OPTIONS = [ASIDE, THROUGH];

export const READ_ROWS: DecisionRow[] = [
  {
    question: "Where should the loading logic live?",
    answers: { [ASIDE]: "In the app, at each call site", [THROUGH]: "In the cache, in one place" },
    examples: {
      [ASIDE]: "A product catalog service that checks and fills Redis itself",
      [THROUGH]: "Guava LoadingCache, or Spring @Cacheable with a CacheLoader",
    },
  },
  {
    question: "Does populating the cache need extra logic, such as caching only some results or loading from a fallback source?",
    answers: { [ASIDE]: "Yes: the app can do anything between the miss and the put", [THROUGH]: "No: a simple load per key" },
    examples: {
      [ASIDE]: "Caching a price only when the product is in stock",
      [THROUGH]: "Loading a user by id",
    },
  },
];

export const WT = "Write-through";
export const WB = "Write-behind";
export const WA = "Write-around";
export const WRITE_OPTIONS = [WT, WB, WA];

export const WRITE_ROWS: DecisionRow[] = [
  {
    question: "Must the cache and the database never diverge, even briefly?",
    answers: { [WT]: "Yes: both are updated before the write returns", [WB]: "No: the database lags the cache", [WA]: "Only if the key can’t already be cached: a write doesn’t update a cached copy" },
    examples: {
      [WT]: "A wallet or ledger balance shown right after a transaction",
      [WB]: "View counts",
      [WA]: "Audit logs, which nobody has read yet when they’re written",
    },
  },
  {
    question: "Is write throughput critical?",
    answers: { [WT]: "No: every write pays for two systems", [WB]: "Yes: writes return as soon as the cache has them", [WA]: "Writes cost one database write, no cache work" },
    examples: {
      [WT]: "A ledger, where correctness outweighs write speed",
      [WB]: "High-volume metrics",
      [WA]: "Bulk imports",
    },
  },
  {
    question: "Is losing the very latest write on a crash tolerable?",
    answers: { [WT]: "No", [WB]: "Yes: that is the price of its speed", [WA]: "No: the database has every write" },
    examples: {
      [WT]: "A wallet balance",
      [WB]: "A view counter that can be a few views short",
      [WA]: "Audit logs",
    },
  },
  {
    question: "Is written data read again right away?",
    answers: { [WT]: "Yes: it’s already in the cache", [WB]: "Yes: reads see it in the cache at once", [WA]: "Rarely: don’t spend cache space on it" },
    examples: {
      [WT]: "A balance shown on the next screen",
      [WB]: "A counter displayed on the page",
      [WA]: "Bulk imports, audit logs",
    },
  },
];

export const SPRING_ROWS: DataTableRow[] = [
  {
    key: "cacheable",
    cells: [
      <code key="c">@Cacheable</code>,
      "Read-through",
      <>Checks the cache first. On a <strong key="h">hit</strong>, your method body never runs. On a <strong key="m">miss</strong>, it calls your method, then stores the result before returning it.</>,
    ],
  },
  {
    key: "put",
    cells: [
      <code key="c">@CachePut</code>,
      "Write-through",
      <>Always calls your method (e.g. <code key="s">repository.save(...)</code>), then writes the result into the cache synchronously: both writes complete before the call returns.</>,
    ],
  },
  {
    key: "evict",
    cells: [
      <code key="c">@CacheEvict</code>,
      "Explicit invalidation",
      <>Calls your method (typically a delete or update), then removes the entry, or clears the whole region with <code key="a">allEntries=true</code>. It doesn’t repopulate: the next <code key="r">@Cacheable</code> read reloads it lazily.</>,
    ],
  },
];

export const SPRING_OVERVIEW = `@Cacheable(value = "users", key = "#id")       // read-through
fun getUser(id: Long): User = userRepository.findById(id)...

@CachePut(value = "users", key = "#user.id")   // write-through
fun updateUser(user: User): User = userRepository.save(user)

@CacheEvict(value = "users", key = "#id")      // explicit invalidation
fun deleteUser(id: Long) = userRepository.deleteById(id)`;

export const SPRING_SETUP = `@Configuration
@EnableCaching
class CacheConfig {
    @Bean
    fun cacheManager(): CacheManager = ConcurrentMapCacheManager("users")
}`;

export const READ_THROUGH_CODE = `@Service
class UserReadThroughService(private val userRepository: UserRepository) {
    @Cacheable(value = "users", key = "#id")
    fun getUser(id: Long): User =
        userRepository.findById(id).orElseThrow { EntityNotFoundException("User $id not found") }
}`;

export const CACHE_ASIDE_CODE = `@Service
class UserCacheAsideService(
    private val cacheManager: CacheManager,
    private val userRepository: UserRepository
) {
    fun getUser(id: Long): User {
        val cache = cacheManager.getCache("users")!!
        cache.get(id, User::class.java)?.let { return it }          // 1. app checks cache itself

        val user = userRepository.findById(id)                       // 2. app reads DB itself
            .orElseThrow { EntityNotFoundException("User $id not found") }

        cache.put(id, user)                                           // 3. app populates cache itself
        return user
    }
}`;

export const WRITE_THROUGH_CODE = `@Service
class UserWriteThroughService(private val userRepository: UserRepository) {
    @CachePut(value = "users", key = "#user.id")
    fun updateUser(user: User): User = userRepository.save(user)
}`;

export const WRITE_BEHIND_CODE = `@Configuration
@EnableAsync
class AsyncConfig

@Service
class UserWriteBehindService(
    private val cacheManager: CacheManager,
    private val userWriter: UserAsyncWriter                // another bean, so the call goes through the @Async proxy
) {
    fun updateUser(user: User) {
        cacheManager.getCache("users")!!.put(user.id, user)   // 1. cache updated immediately — fast return
        userWriter.persist(user)                               // 2. DB write handed to a background thread
    }
}

@Service
class UserAsyncWriter(private val userRepository: UserRepository) {
    @Async
    fun persist(user: User) {
        userRepository.save(user)                              // 3. actual DB write happens later
    }
}`;

export const WRITE_AROUND_CODE = `@Service
class UserWriteAroundService(private val userRepository: UserRepository) {

    fun bulkImportUsers(users: List<User>) {
        userRepository.saveAll(users)                          // straight to DB, cache untouched
    }

    @Cacheable(value = "users", key = "#id")                   // reads still populate lazily
    fun getUser(id: Long): User =
        userRepository.findById(id).orElseThrow { EntityNotFoundException("User $id not found") }
}`;

export const QUICK_REFERENCE: DataTableRow[] = [
  { key: "aside", cells: ["Cache-aside", <>Manual <code key="c">CacheManager</code> / <code key="g">Cache.get()</code> + <code key="p">.put()</code>: you write the check-then-populate logic</>] },
  { key: "through", cells: ["Read-through", <><code key="c">@Cacheable</code>: the AOP proxy owns check-then-populate</>] },
  { key: "wt", cells: ["Write-through", <><code key="c">@CachePut</code>: always runs the method, then syncs the cache</>] },
  { key: "wb", cells: ["Write-behind", <>Not built in: <code key="a">@Async</code> + a manual <code key="p">Cache.put()</code>, with the database write deferred</>] },
  {
    key: "wa",
    cells: ["Write-around", <>A plain repository call for writes, no cache annotation at all; reads still use <code key="c">@Cacheable</code> or cache-aside</>],
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A cache trades a little staleness and memory for a large latency win:</strong> a smaller, faster copy in front of a slower
    source of truth.
  </>,
  <>Caching happens at every hop, from the browser to the database’s own buffer pool; each hit short-circuits everything below it.</>,
  <>
    Reads: <strong>cache-aside</strong> puts the fallback in the app, <strong>read-through</strong> puts it in the cache. Writes:{" "}
    <strong>write-through</strong> keeps both in lockstep, <strong>write-behind</strong> is fast but can lose writes,{" "}
    <strong>write-around</strong> keeps rarely-read writes out of the cache.
  </>,
  <>
    Spring’s <code>@Cacheable</code> is read-through, <code>@CachePut</code> write-through and <code>@CacheEvict</code> invalidation; there
    is no write-behind, and no eviction until a real provider backs the cache.
  </>,
  <>Eviction decides what goes when the cache is full (LRU, LFU, FIFO); TTL bounds how stale an entry can get.</>,
  <>Invalidation is the hard part: TTL accepts staleness, explicit deletes must happen at every write site, versioned keys sidestep deletion.</>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Calling a @Cacheable method from another method of the same bean",
    consequence:
      "Spring’s caching works through a proxy, and its docs are explicit that self-invocation doesn’t go through it, so the call runs the method every time and nothing is cached. Call it from another bean, or switch to AspectJ mode. The same applies to @CachePut, @CacheEvict and @Async.",
  },
  {
    mistake: "Giving @Cacheable a key that leaves out a parameter",
    consequence:
      "With key = \"#id\" on getProduct(id, locale), the first caller’s locale is cached and served to everyone; leave out a tenant id and one customer sees another’s data. The default key generator uses every parameter; a custom key must too.",
  },
  {
    mistake: "Evicting or updating the cache before the transaction commits",
    consequence:
      "@CacheEvict runs when the method returns, which can be before the surrounding transaction commits. A reader in between misses, loads the old row and caches it again, stale until the TTL; a rollback after @CachePut leaves a value the database never had. Wrap the cache in Spring’s TransactionAwareCacheDecorator (or evict after commit) so the cache changes only once the data has.",
  },
  {
    mistake: "Relying on evict-on-write with no TTL at all",
    consequence:
      "The first write that skips your code (a batch job, a manual SQL fix, another service) leaves the entry stale forever. Keep a TTL as a safety net even when you invalidate explicitly.",
  },
  {
    mistake: "Not caching “not found”, or caching it as long as real data",
    consequence:
      "Requests for ids that don’t exist miss every time and all reach the database, which an attacker can do on purpose. Caching the miss for as long as real data hides a record created a minute later. Cache negative results with a short TTL of their own.",
  },
  {
    mistake: "Modifying an object you got from an in-process cache",
    consequence:
      "In-memory caches such as Caffeine or Spring’s ConcurrentMapCache hand back the same instance by default, so changing it changes the cached copy for every other caller. Cache immutable objects, or copy before modifying.",
  },
];
