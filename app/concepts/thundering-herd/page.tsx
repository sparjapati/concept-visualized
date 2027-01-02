import type { Metadata } from "next";
import Link from "@/components/navigation-link";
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
import { AvalancheSim } from "@/components/sims/thundering-herd/avalanche-sim";
import { AvalancheProvider, ShowMeAvalanche } from "@/components/sims/thundering-herd/avalanche-store";
import { HerdSim } from "@/components/sims/thundering-herd/herd-sim";
import { RetryStorm } from "@/components/sims/thundering-herd/retry-storm";
import { SpikeVsPlateau } from "@/components/sims/thundering-herd/spike-vs-plateau";
import { HerdProvider, ShowMeHerd } from "@/components/sims/thundering-herd/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { ColdFix, ColdScenario, Mitigation } from "@/lib/sim/thundering-herd";
import { conceptMetadata } from "@/lib/metadata";
import {
  BOTH_FIXES,
  COLD_DECIDE_ROWS,
  COLD_OPTIONS,
  COMPARISON,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DIAGNOSIS,
  FAMILY,
  FIX_SCOPE,
  HERD_ANALOGY,
  JITTER_CODE,
  MITIGATION_ROWS,
  ONE_DISTINCTION,
  PITFALLS,
  SINGLE_FLIGHT_CODE,
  STAMPEDE_VS_AVALANCHE,
  SYNC_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "thundering-herd";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ m, children }: { m: Mitigation; children: React.ReactNode }) {
  return <ShowMeHerd action={{ type: "setVariant", variant: m, play: true }}>{children}</ShowMeHerd>;
}

function Cold({ s, f, children }: { s: ColdScenario; f: ColdFix; children: React.ReactNode }) {
  return <ShowMeAvalanche action={{ type: "setVariant", variant: { scenario: s, fix: f }, play: true }}>{children}</ShowMeAvalanche>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ThunderingHerdPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HerdProvider>
        <AvalancheProvider>
          <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
            <p className="text-pretty">
              “Men, it has been well said, think in herds; it will be seen that they go mad in herds, while they only recover their
              senses slowly, and one by one.”
            </p>
            <p className="mt-1 text-sm">
              Charles Mackay, <em>Extraordinary Popular Delusions and the Madness of Crowds</em>
            </p>
          </blockquote>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
            <div className="lg:order-2">
              <StickySim>
                <HerdSim />
              </StickySim>
            </div>

            <div className="space-y-14 lg:order-1">
              <Section id="what-it-is" title="What it is">
                <p>
                  The <strong>thundering herd problem</strong> happens when a shared resource that many concurrent requests depend
                  on, most commonly a cache entry, becomes unavailable all at once (it expires, or the cache restarts), and{" "}
                  <em>every</em> waiting request rushes to regenerate it <strong>simultaneously</strong>, overwhelming the backend
                  the cache was there to protect.
                </p>
                <p>
                  When the shared resource is a cache entry, it’s usually called a <strong>cache stampede</strong> (or{" "}
                  <em>dogpile</em>): a strict subset of thundering herd, and the form you’ll meet most often. It’s a failure mode of
                  the ordinary patterns on the{" "}
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    caching fundamentals
                  </Link>{" "}
                  page.
                </p>
                <p>
                  The term comes from operating systems and networking: many processes blocked on the same event (e.g. all{" "}
                  <code>accept()</code>-ing on one socket) are all woken when it fires, though only one can make progress; the rest
                  burn CPU for nothing. The caching version is the same shape, with a database instead of a socket.
                </p>
                <Analogy items={HERD_ANALOGY} />
              </Section>

              <Section id="scenario" title="The concrete scenario">
                <ol className="list-decimal space-y-2 pl-5">
                  <li>A hot cache key, a celebrity’s profile or a homepage feed, has a 60-second TTL.</li>
                  <li>Traffic is high (a viral moment, a flash sale). At the second the TTL expires, thousands of requests arrive.</li>
                  <li>
                    <strong>All of them miss at the same instant</strong> and go straight to the database (or an expensive
                    computation, or a third-party API) to regenerate the same value, redundantly, thousands of times over.
                  </li>
                  <li>
                    The database, sized only for occasional cache refills, gets thousands of <em>identical</em> queries at once:
                    connection-pool exhaustion, rising latency, timeouts, and retries that pile on more load, until the system can
                    cascade into a full outage. It’s effectively a self-inflicted DDoS.
                  </li>
                </ol>
                <p>
                  The sim runs a small version: eight hot keys warmed together, so they expire together, in front of a database
                  that can finish 20 queries a second. The chart shows queries per second reaching the database, and the requests
                  that gave up waiting.
                </p>
                <Show m="none">Show me: the keys expire with no mitigation</Show>
                <p>
                  Each expiry sends a burst of over three times what the database can do. Most of those queries fetch a value
                  another query is already fetching, and the requests stuck behind them in the queue give up.
                </p>
              </Section>

              <Section id="mitigations" title="Mitigation techniques">
                <DataTable columns={["Technique", "What it does", "Real-life example"]} rows={MITIGATION_ROWS} />
                <SubHeading>Collapse the duplicates</SubHeading>
                <Row>
                  <Show m="distributed-lock">Show me: a single-flight lock</Show>
                  <Show m="stale-while-revalidate">Stale-while-revalidate</Show>
                </Row>
                <p>
                  Both send one query per key per expiry. The lock makes the other readers wait about a second for the fresh value;
                  stale-while-revalidate answers them at once with the old one.
                </p>
                <SubHeading>De-synchronise the expiries</SubHeading>
                <Row>
                  <Show m="jittered-ttl">Show me: jittered TTL</Show>
                  <Show m="early-expiry">Probabilistic early expiry</Show>
                  <Show m="background-refresh">Background refresh</Show>
                </Row>
                <p>
                  Jitter keeps every miss but spreads them over a few seconds: the peak falls from 64 to under 40 queries a second,
                  still over the line, but brief enough for the queue to drain before anyone gives up. Early expiry and background
                  refresh reload each key before it expires, so readers hardly ever miss at all.
                </p>
              </Section>

              <Section id="spring" title="Does Spring’s @Cacheable protect against this?" collapsible>
                <p>
                  Not by default. Plain <code>@Cacheable</code> has no per-key locking: on expiry, every concurrent caller misses
                  independently and calls the underlying method, and therefore the database, at the same instant.
                </p>
                <p>
                  Spring does offer an opt-in single-flight lock. <code>sync = true</code> switches to the cache’s{" "}
                  <code>get(key, Callable)</code>, which blocks concurrent callers for the <em>same key</em> on whichever thread got
                  there first:
                </p>
                <CodeBlock language="kotlin" caption="Single-flight within one JVM" code={SYNC_CODE} />
                <p>
                  <strong>The catch: it’s scoped to one JVM.</strong> Replicas don’t coordinate, so a fleet of 5 replicas can still
                  send up to 5 concurrent database calls for the same key. It also can’t be combined with multiple cache names or
                  with <code>unless</code> (only <code>condition</code> is allowed). Removing the herd fleet-wide needs a real
                  distributed lock, such as a Redis <code>SETNX</code> mutex around the load step.
                </p>
                <Row>
                  <Show m="sync-per-jvm">Show me: sync = true on 4 instances</Show>
                  <Show m="distributed-lock">Same, with a distributed lock</Show>
                </Row>
                <p>
                  With four instances, <code>sync = true</code> sends four queries per key instead of one: 32 at each expiry rather
                  than 8, still over what the database can do in a second.
                </p>
              </Section>
            </div>
          </div>

          <div className="max-w-3xl space-y-14">
            <Section id="where-else" title="Where else it shows up">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Retry storms:</strong> a transient failure makes every client retry after the same fixed backoff, so they
                    all hit the server again in sync.
                  </>,
                  <>
                    <strong>Distributed cron:</strong> many servers scheduled for the same wall-clock time, all hitting a shared
                    resource together.
                  </>,
                  <>
                    <strong>DNS TTL expiry:</strong> many clients re-resolving the same record at once when it expires.
                  </>,
                  <>
                    <strong>Rehashing a cache tier:</strong> adding a server to <code>hash mod N</code> routing remaps most keys at
                    once (about 80% going from 4 servers to 5), a herd triggered by adding capacity. That’s what{" "}
                    <Link href="/concepts/consistent-hashing/" className={link}>
                      consistent hashing
                    </Link>{" "}
                    avoids.
                  </>,
                ]}
              />
              <RetryStorm />
              <p>
                Exponential backoff alone spreads the waves further apart, but every client still retries at the same instant. Only
                jitter breaks the lockstep. As a backstop once a storm is already under way, the server can shed load with a{" "}
                <Link href="/concepts/rate-limiters/" className={link}>
                  rate limiter
                </Link>
                , and a balancer’s retries need a{" "}
                <Link href="/concepts/load-balancing/#supporting-machinery" className={link}>
                  retry budget
                </Link>{" "}
                so a partial failure doesn’t become a fleet-wide one.
              </p>
            </Section>

            <Section id="herd-stampede-celebrity" title="Thundering herd vs cache stampede vs celebrity">
              <p>
                These three get used interchangeably, and they are <strong>not the same problem</strong>. Diagnose the wrong one and
                you apply a fix that cannot work.
              </p>
              <SubHeading>The one distinction that matters</SubHeading>
              <CodeBlock language="text" caption="Timing vs popularity" code={ONE_DISTINCTION} />
              <p>
                The first is a problem of <strong>timing</strong>; the second is a problem of <strong>popularity</strong>. They need
                entirely different fixes.
              </p>
              <DataTable columns={["", "Thundering herd", "Cache stampede", "Celebrity / hot key"]} rows={COMPARISON} />
              <p>
                <strong>Relationship:</strong> a cache stampede is a thundering herd applied to a cache entry, a strict subset. The
                celebrity problem is a different phenomenon that happens to share the symptom “one thing is overloaded”.
              </p>

              <SubHeading>Why they’re confused: they compound</SubHeading>
              <p>
                A celebrity key is by definition the key with the <strong>most concurrent readers</strong>, so it’s also the key
                whose expiry produces the largest stampede. The celebrity problem raises the amplitude of any stampede on that key,
                which is why the scenario above uses a celebrity’s profile, and why in practice you often need both fixes on the
                same key:
              </p>
              <CodeBlock language="text" caption="Both fixes, one key" code={BOTH_FIXES} />
              <p>
                Fixing only the stampede leaves one node melting under normal traffic. Fixing only the skew leaves every salted
                bucket stampeding on its own expiry.
              </p>

              <SubHeading>Two more in the same family</SubHeading>
              <DataTable columns={["Problem", "What happens", "Fix"]} rows={FAMILY} />
              <p>
                A <strong>stampede</strong> is one key with many rebuilders; an <strong>avalanche</strong> is many keys, or the whole
                cache, gone at once. Jitter <em>across keys</em> helps an avalanche, while single-flight <em>per key</em> fixes a
                stampede. The main sim’s eight keys warmed together are a small avalanche of stampedes, which is why both kinds of
                fix help there. The two are compared in full{" "}
                <a href="#stampede-vs-avalanche" className={link}>
                  below
                </a>
                .
              </p>

              <SubHeading>Diagnosing it from the metrics</SubHeading>
              <DataTable columns={["What you observe", "Most likely"]} rows={DIAGNOSIS} />
              <SpikeVsPlateau />
              <Callout emphasis>
                Stampedes and avalanches are spikes; a celebrity is a plateau. A sawtooth in origin load aligned to your TTL is the
                former; one node permanently hotter than its peers is the latter.
              </Callout>
            </Section>
          </div>

          <Section id="stampede-vs-avalanche" title="Cache stampede vs cache avalanche">
            <div className="max-w-3xl space-y-4">
              <p>
                Both end with the database doing the cache’s job, but they start differently, and most fixes aim at only one of them.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Cache stampede:</strong> <em>one</em> hot key expires (or is deleted on a write) while many requests are
                    reading it, and every one that misses rebuilds the same value. The database sees one query, many times over, for
                    about as long as one rebuild takes.
                  </>,
                  <>
                    <strong>Cache avalanche:</strong> <em>many</em> keys go cold at once. Either they expire together, because a batch
                    was warmed or bulk-loaded with identical TTLs, or the cache tier itself goes away: a restart with nothing
                    persisted, a flush, a failover to a cold replica, or an eviction storm after the cache’s memory is cut. The
                    whole read volume lands on the database, across every query shape, until every key has been refilled.
                  </>,
                ]}
              />
              <SubHeading>Side by side</SubHeading>
              <DataTable columns={["", "Cache stampede", "Cache avalanche"]} rows={STAMPEDE_VS_AVALANCHE} />

              <SubHeading>See the difference</SubHeading>
              <p>
                The sim below has 60 keys, one of them hot, in front of a database that finishes 20 queries a second. The strip under
                the chart shows every key: one red cell is a stampede, a red strip is an avalanche.
              </p>
              <Row>
                <Cold s="stampede" f="none">
                  Show me: a stampede
                </Cold>
                <Cold s="batch-ttl" f="none">
                  An avalanche: same TTL
                </Cold>
                <Cold s="restart" f="none">
                  An avalanche: cache restart
                </Cold>
              </Row>
              <p>
                The stampede sends 20 identical queries in half a second, twice what the database can do, and drains. The avalanche
                sends every key’s query at once, eight times what it can do, and keeps missing while its queue is backed up: hundreds
                of requests give up.
              </p>
              <div className="max-w-md">
                <AvalancheSim />
              </div>
              <Row>
                <Cold s="stampede" f="single-flight">
                  Single-flight on the stampede
                </Cold>
                <Cold s="restart" f="single-flight">
                  Single-flight on the avalanche
                </Cold>
              </Row>
              <p>
                Single-flight turns the stampede into one query. On the avalanche it removes the duplicates but still sends one query
                per key, 60 inside a second, so the last keys’ readers still give up.
              </p>
              <Row>
                <Cold s="batch-ttl" f="ttl-jitter">
                  Jitter on the same-TTL batch
                </Cold>
                <Cold s="restart" f="ttl-jitter">
                  Jitter on a restart
                </Cold>
                <Cold s="stampede" f="ttl-jitter">
                  Jitter on one hot key
                </Cold>
              </Row>
              <p>
                Jitter spreads the batch’s expiries over ten seconds, and nobody gives up. It changes nothing for a restart, where
                every key is already gone, or for one hot key, whose single expiry just moves.
              </p>
              <Row>
                <Cold s="batch-ttl" f="serve-stale">
                  Serve stale on the batch
                </Cold>
                <Cold s="restart" f="serve-stale">
                  Serve stale on a restart
                </Cold>
                <Cold s="restart" f="warm-replica">
                  A warm replica on a restart
                </Cold>
              </Row>
              <p>
                Serving stale keeps every reader answered when keys merely expire, but a restarted cache has no old values to serve. A
                warm replica is the opposite: it absorbs the restart completely, and does nothing for keys that expire, because it
                expires them too.
              </p>

              <SubHeading>Which fix targets which problem, and why</SubHeading>
              <DataTable columns={["Fix", "Stampede", "Avalanche", "Why it works where it does"]} rows={FIX_SCOPE} />
              <p>
                The rule of thumb: fixes that act <strong>per key</strong> (single-flight, stale-while-revalidate, early refresh)
                address the stampede; fixes that act <strong>across keys or on the tier</strong> (jitter, warm-up, persistence and
                replication) address the avalanche. A limiter in front of the database helps with both as a backstop, and pairs with
                clients that{" "}
                <Link href="/concepts/retries-backoff-jitter/" className={link}>
                  retry with backoff and jitter
                </Link>{" "}
                rather than all at once.
              </p>
              <CodeBlock language="kotlin" caption="Jitter where the batch is written" code={JITTER_CODE} />
              <p>
                For a lost cache, the tier has to keep its data. Redis reloads its RDB snapshot or AOF log on restart (see{" "}
                <Link href="/concepts/redis-persistence/" className={link}>
                  Redis persistence
                </Link>
                ), and a promoted replica already holds the keys. Two caveats from the Redis docs: replicas don’t expire keys on their
                own but delete them when the primary sends a <code>DEL</code>, so a replica can’t save you from keys that expire
                together; and a primary with persistence off that restarts automatically comes back empty, and its replicas then
                resync to the empty dataset, an avalanche caused by the HA setup itself.
              </p>
              <p>
                Facebook’s memcache paper (NSDI 2013) shows both families at scale: <strong>leases</strong> let only the first client
                that misses a key fetch it from the database while others wait briefly and retry the cache, which is single-flight
                for stampedes; a new, <strong>cold cluster is warmed from a warm cluster</strong> rather than from the database; and
                a small pool of idle <strong>gutter</strong> servers takes over a failed memcache server’s traffic, so one lost node
                doesn’t become an avalanche on the database.
              </p>

              <SubHeading>How to tell which one you have</SubHeading>
            </div>
            <DecisionTable options={COLD_OPTIONS} rows={COLD_DECIDE_ROWS} />
            <div className="max-w-3xl space-y-4">
              <SubHeading>A note on the names</SubHeading>
              <p>
                These names are conventions, not standards. The three-way split of cache failures is especially common in
                Chinese-language engineering writing: <span lang="zh">缓存击穿</span> (“cache breakdown”: one hot key expiring under
                heavy concurrency, what this page calls a stampede), <span lang="zh">缓存雪崩</span> (“cache avalanche”: many keys
                expiring in the same window, or the Redis service going down) and <span lang="zh">缓存穿透</span> (“cache
                penetration”: requests for data in neither the cache nor the database). English-language writing more often uses
                “cache stampede”, “dogpile” or “thundering herd” for any of them. When someone says “avalanche” or “stampede”, check
                whether they mean one key or many before choosing a fix.
              </p>
            </div>
          </Section>

          <Section id="how-to-decide" title="How to decide which mitigation">
            <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
            <div className="max-w-3xl">
              <Callout>
                If the storm comes from your <em>clients’</em> retries rather than your own cache, none of these help: the fix is
                exponential backoff with jitter on the client, and rate limiting on the server as a backstop (API clients retrying
                after a 429 or 503).
              </Callout>
            </div>
          </Section>

          <div className="max-w-3xl space-y-14">
            <Section id="code" title="Code shape: a single-flight lock" collapsible>
              <CodeBlock language="pseudocode" caption="Single-flight with a jittered TTL" code={SINGLE_FLIGHT_CODE} />
              <p>
                A cache like Redis being hit with duplicate concurrent queries is itself a bottleneck worth avoiding, and the
                resulting latency spike is exactly what a tail percentile catches and an average hides.
              </p>
            </Section>

            <Section id="mistakes" title="Common mistakes">
              <PitfallList items={PITFALLS} />
            </Section>

            <Section id="key-takeaways" title="Key takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </AvalancheProvider>
      </HerdProvider>
    </ConceptPage>
  );
}
