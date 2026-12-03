import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { HerdSim } from "@/components/sims/thundering-herd/herd-sim";
import { RetryStorm } from "@/components/sims/thundering-herd/retry-storm";
import { SpikeVsPlateau } from "@/components/sims/thundering-herd/spike-vs-plateau";
import { HerdProvider, ShowMeHerd } from "@/components/sims/thundering-herd/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Mitigation } from "@/lib/sim/thundering-herd";
import {
  BOTH_FIXES,
  COMPARISON,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DIAGNOSIS,
  FAMILY,
  HERD_ANALOGY,
  MITIGATION_ROWS,
  ONE_DISTINCTION,
  SINGLE_FLIGHT_CODE,
  SYNC_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "thundering-herd";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ m, children }: { m: Mitigation; children: React.ReactNode }) {
  return <ShowMeHerd action={{ type: "setVariant", variant: m, play: true }}>{children}</ShowMeHerd>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ThunderingHerdPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HerdProvider>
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

            <Section id="spring" title="Does Spring’s @Cacheable protect against this?">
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
              Note the difference between a <strong>stampede</strong> (one key, many rebuilders) and an{" "}
              <strong>avalanche</strong> (many keys, ordinary traffic with no cache in the way). Both are transient and both are
              fixed by de-synchronising, but jitter <em>across keys</em> fixes an avalanche, while single-flight <em>per key</em>{" "}
              fixes a stampede. The sim’s eight keys warmed together are a small avalanche of stampedes, which is why both kinds
              of fix help there.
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
          <Section id="code" title="Code shape: a single-flight lock">
            <CodeBlock language="pseudocode" caption="Single-flight with a jittered TTL" code={SINGLE_FLIGHT_CODE} />
            <p>
              A cache like Redis being hit with duplicate concurrent queries is itself a bottleneck worth avoiding, and the
              resulting latency spike is exactly what a tail percentile catches and an average hides.
            </p>
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </HerdProvider>
    </ConceptPage>
  );
}
