import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Cloud, Database, HardDrive, Monitor, Server, Waypoints } from "lucide-react";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CacheSim } from "@/components/sims/caching/cache-sim";
import { Eviction } from "@/components/sims/caching/eviction";
import { InvalidationTimeline } from "@/components/sims/caching/invalidation-timeline";
import { CachingProvider, ShowMeCaching } from "@/components/sims/caching/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Pattern } from "@/lib/sim/caching";
import { conceptMetadata } from "@/lib/metadata";
import {
  CACHE_ASIDE_CODE,
  DRAWER_ANALOGY,
  FRIDGE_ANALOGY,
  PATTERN_ROWS,
  PITFALLS,
  QUICK_REFERENCE,
  READ_OPTIONS,
  READ_ROWS,
  READ_THROUGH_CODE,
  SPRING_OVERVIEW,
  SPRING_ROWS,
  SPRING_SETUP,
  TAKEAWAYS,
  WRITE_AROUND_CODE,
  WRITE_BEHIND_CODE,
  WRITE_OPTIONS,
  WRITE_ROWS,
  WRITE_THROUGH_CODE,
} from "./content";

const SLUG = "caching-fundamentals";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ pattern, children }: { pattern: Pattern; children: React.ReactNode }) {
  return <ShowMeCaching action={{ type: "setVariant", variant: pattern, play: true }}>{children}</ShowMeCaching>;
}

export default function CachingFundamentalsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <CachingProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“There are only two hard things in Computer Science: cache invalidation and naming things.”</p>
          <p className="mt-1 text-sm">Phil Karlton</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CacheSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What a cache actually is">
              <p>
                A cache is a smaller, faster store sitting in front of a slower, authoritative <strong>source of truth</strong>,
                holding copies of frequently-accessed data so most requests never reach the slow source. It trades a little
                staleness and memory for a large latency win.
              </p>
              <Analogy items={DRAWER_ANALOGY} />
              <p>
                The sim follows one key, <code>user:5</code>, through a cache and a database. Each step lists the hops it makes,
                outlines in blue what changed, and counts the trips to each store. Pick a pattern and press Play, or use the
                buttons below.
              </p>
            </Section>

            <Section id="layers" title="Where caching sits: client to database">
              <p>Caching isn’t one thing in one place. It exists at every hop of a request’s path:</p>
              <FlowChain
                label="Caching layers from the client to the database"
                steps={[
                  { label: "Browser", detail: "Cache-Control, ETag, local storage", icon: Monitor },
                  { label: "CDN / edge", detail: "Cloudflare, Fastly, CloudFront", icon: Cloud },
                  { label: "Reverse proxy", detail: "NGINX, Varnish", icon: Waypoints },
                  { label: "In-memory", detail: "Caffeine, Guava: one instance", icon: Server, tone: "primary" },
                  { label: "Distributed", detail: "Redis, Memcached: shared", icon: HardDrive, tone: "primary" },
                  { label: "DB buffer pool", detail: "e.g. InnoDB’s", icon: Database },
                ]}
              />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Client/browser cache:</strong> <code>Cache-Control</code> and <code>ETag</code> HTTP headers, local
                    storage.
                  </>,
                  <>
                    <strong>CDN / edge cache:</strong> Cloudflare, Fastly, CloudFront, geographically close to the user.
                  </>,
                  <>
                    <strong>Reverse proxy cache:</strong> NGINX or Varnish, in front of the app servers.
                  </>,
                  <>
                    <strong>Application / in-memory cache:</strong> Caffeine or Guava, local to <em>one</em> server instance.
                  </>,
                  <>
                    <strong>Distributed cache:</strong> Redis or Memcached, shared by every app instance.
                  </>,
                  <>
                    <strong>The database’s own buffer pool:</strong> e.g. MySQL’s InnoDB buffer pool keeps pages in its own
                    memory.
                  </>,
                ]}
              />
              <p>
                Each layer that hits (returns data without going further) short-circuits everything below it. Closer to the
                client is faster but smaller and more likely stale; closer to the database is slower but more authoritative.
              </p>
            </Section>

            <Section id="patterns" title="The core patterns: how reads and writes flow">
              <DataTable columns={["Pattern", "How it works", "Trade-off"]} rows={PATTERN_ROWS} />
              <SubHeading>Reads</SubHeading>
              <p>
                <strong>Cache-aside</strong> and <strong>read-through</strong> make the same trips. What differs is who does the
                work on a miss: the app, or the cache.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show pattern="cache-aside">Show me: cache-aside</Show>
                <Show pattern="read-through">Show me: read-through</Show>
              </div>
              <p>
                A burst of concurrent misses on the same hot key all fall through to the database at once: the{" "}
                <Link href="/concepts/thundering-herd/" className={link}>
                  thundering herd
                </Link>
                , or cache stampede.
              </p>
              <SubHeading>Writes</SubHeading>
              <div className="flex flex-wrap gap-2">
                <Show pattern="write-through">Show me: write-through</Show>
                <Show pattern="write-behind">Show me: write-behind, then a crash</Show>
                <Show pattern="write-around">Show me: write-around</Show>
              </div>
              <p>
                Write-through keeps both stores identical at every step. Write-behind returns after one cache write, and the
                sim’s last step shows what that costs: the app was told <code>v3</code> was saved, and it never reached the
                database.
              </p>
            </Section>

            <Section id="spring" title="Which pattern does Spring’s caching use?" collapsible>
              <p>
                Spring’s <code>org.springframework.cache</code> abstraction doesn’t pick one pattern. It’s a generic AOP proxy
                wrapped around your method, and the pattern you get depends on which annotation you put where.
              </p>
              <DataTable columns={["Annotation", "Pattern", "How the proxy behaves"]} rows={SPRING_ROWS} />
              <CodeBlock language="kotlin" caption="The three annotations" code={SPRING_OVERVIEW} />
              <p>
                Being read-through, <code>@Cacheable</code> has no built-in protection against a thundering herd on expiry
                unless you opt into <code>sync = true</code>, and that only collapses the herd within a single JVM, not across
                replicas.
              </p>
              <p>
                The most common real-world combination is <code>@Cacheable</code> on reads plus <code>@CacheEvict</code> on
                writes: read-through reads, with writes that invalidate rather than repopulate, closer to cache-aside’s write
                behaviour. That is what the read-through run shows. <code>@CachePut</code> is used instead when you already have
                the fresh value in hand and want to skip the evict-then-reload round trip.
              </p>
              <p>Two things it doesn’t give you out of the box:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>No write-behind.</strong> There’s no built-in deferred-write pattern; you build it yourself (e.g.{" "}
                    <code>@Async</code> + <code>@CachePut</code>, or a provider-specific write-behind cache).
                  </>,
                  <>
                    <strong>No eviction policy by default.</strong> The default <code>ConcurrentMapCacheManager</code> never
                    expires or evicts anything; entries live until explicitly <code>@CacheEvict</code>ed. LRU, LFU and TTL only
                    appear once a real provider (Caffeine, EhCache, Redis) backs the <code>CacheManager</code>.
                  </>,
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="spring-implementations" title="Each pattern in Spring" collapsible>
            <p>Shared setup for every example below:</p>
            <CodeBlock language="kotlin" caption="Setup" code={SPRING_SETUP} />

            <SubHeading>Read-through: @Cacheable</SubHeading>
            <CodeBlock language="kotlin" caption="Read-through" code={READ_THROUGH_CODE} />
            <p>The caller never manages the cache: the AOP proxy owns the check-then-load-then-populate sequence.</p>

            <SubHeading>Cache-aside: the manual Cache API</SubHeading>
            <p>
              Spring has no annotation for this, because <code>@Cacheable</code> already gives you the transparent version. To
              make the <em>app</em> own the check-then-populate logic instead of the proxy, go through{" "}
              <code>CacheManager</code> directly:
            </p>
            <CodeBlock language="kotlin" caption="Cache-aside" code={CACHE_ASIDE_CODE} />
            <p>
              For a simple case it behaves almost exactly like <code>@Cacheable</code>. The difference shows when populating needs
              extra logic that doesn’t fit an annotation, such as caching only under some condition, or loading from a fallback
              source on a miss.
            </p>

            <SubHeading>Write-through: @CachePut</SubHeading>
            <CodeBlock language="kotlin" caption="Write-through" code={WRITE_THROUGH_CODE} />
            <p>Every call updates the database (inside the method) and the cache (via the annotation) before returning.</p>

            <SubHeading>Write-behind: not built in, hand-rolled with @Async</SubHeading>
            <CodeBlock language="kotlin" caption="Write-behind" code={WRITE_BEHIND_CODE} />
            <p>
              If the process crashes between steps 1 and 3, that write is lost. Spring gives you no protection here: you’re
              building the risk yourself.
            </p>

            <SubHeading>Write-around: bypass the cache on write</SubHeading>
            <CodeBlock language="kotlin" caption="Write-around" code={WRITE_AROUND_CODE} />

            <SubHeading>Quick reference</SubHeading>
            <DataTable columns={["Pattern", "Spring mechanism"]} rows={QUICK_REFERENCE} />
          </Section>

          <Section id="eviction" title="Eviction: what goes when the cache is full">
            <Analogy items={FRIDGE_ANALOGY} />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>LRU (least recently used):</strong> evict what hasn’t been touched for the longest time.
                </>,
                <>
                  <strong>LFU (least frequently used):</strong> evict what’s used least often <em>overall</em>, even if it was
                  touched once recently.
                </>,
                <>
                  <strong>FIFO:</strong> evict whatever was inserted longest ago, regardless of use.
                </>,
                <>
                  <strong>TTL expiry:</strong> evict on a fixed time budget regardless of use, which bounds staleness. Usually
                  combined with LRU or LFU rather than used alone.
                </>,
              ]}
            />
            <Eviction />
            <p>
              On these reads FIFO throws out A at the first chance, though A was just read; LRU keeps it until the scan of E, F
              and G pushes it out; LFU keeps it throughout, because it has been used more than anything else.
            </p>
          </Section>

          <Section id="invalidation" title="Invalidation: the actually hard part">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>TTL expiry:</strong> the simplest; accept staleness up to the TTL window.
                </>,
                <>
                  <strong>Explicit, event-driven invalidation:</strong> on every write to the source, also delete or update the
                  matching cache entry. Precise, but you must remember to do it at every write site.
                </>,
                <>
                  <strong>Versioned keys:</strong> change the key itself when the data changes (<code>user:5:v3</code>,{" "}
                  <code>app.a1b2c3.js</code>), so old entries just go stale and unreferenced rather than needing deletion.
                  Standard for CDN and static-asset caching.
                </>,
                <>
                  <strong>Write-through</strong> sidesteps invalidation entirely by keeping cache and database in lockstep on
                  every write.
                </>,
              ]}
            />
            <InvalidationTimeline />
            <p>
              TTL serves the old version until the entry expires. Deleting on write, or moving to a new key, costs one miss per
              change but never serves stale data. Write-through never misses after the first read.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which pattern">
          <SubHeading>Reads: cache-aside or read-through?</SubHeading>
          <DecisionTable options={READ_OPTIONS} rows={READ_ROWS} />
          <SubHeading>Writes: through, behind or around?</SubHeading>
          <DecisionTable options={WRITE_OPTIONS} rows={WRITE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  Hibernate’s first-level (session) and second-level caches are a specific case of the application-level layer
                  above: the same ideas of eviction, staleness and invalidation, scoped to entity objects.
                </>,
                <>A hot key expiring under heavy concurrent traffic is exactly the thundering herd, or cache stampede.</>,
                <>
                  Redis and Memcached are the most common distributed caches;{" "}
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    Redis runs every command on one thread
                  </Link>
                  , which is what makes its commands atomic. A cache that must also survive a restart needs{" "}
                  <Link href="/concepts/redis-persistence/" className={link}>
                    persistence
                  </Link>
                  , as Redis offers.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>{" "}
                  often keep their counters and tokens in a cache like Redis.
                </>,
                <>Caching is an early step in scaling a database, and usually the cheapest way to avoid ever needing to shard.</>,
                <>
                  A distributed cache tier decides which node holds each key with{" "}
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    consistent hashing
                  </Link>
                  , because naive <code>hash mod serverCount</code> routing empties most of the cache whenever a server is
                  added.
                </>,
                <>A cache miss is a slower minority path, which is exactly what shows up as a rising p99 while p50 stays flat.</>,
                <>
                  <code>Cache-Control</code>, <code>ETag</code>, <code>If-None-Match</code> and the <code>Vary</code> header
                  decide whether an HTTP cache serves the right variant.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
            <Callout tone="side">A database query walks into a bar. The bartender says, “Cash only.”</Callout>
          </Section>
        </div>
      </CachingProvider>
    </ConceptPage>
  );
}
