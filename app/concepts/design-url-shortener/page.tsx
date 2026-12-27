import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { CodesProvider, CodesSim, ShowCodes } from "@/components/sims/url-shortener/codes-sim";
import { RedirectProvider, RedirectSim, ShowRedirect } from "@/components/sims/url-shortener/redirect-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY,
  ANALYTICS_PATH,
  API_ERRORS,
  ASSUMPTIONS,
  BOTTLENECKS,
  CLARIFY,
  CLICK_TABLE,
  CREATE_REQUEST,
  CREATE_RESPONSE,
  DECISIONS,
  ESTIMATES,
  FOLLOW_UPS,
  FUNCTIONAL,
  KOTLIN_BASE62,
  NON_FUNCTIONAL,
  PITFALLS,
  READ_PATH,
  REDIRECT_RESPONSE,
  STRATEGIES,
  TAKEAWAYS,
  URL_TABLE,
  WRITE_PATH,
} from "./content";

const slug = "design-url-shortener";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function UrlShortenerPage() {
  return (
    <ConceptPage slug={slug}>
      <CodesProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><CodesSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="requirements" title="Requirements">
              <p>
                The interviewer says &ldquo;design a URL shortener like TinyURL.&rdquo; Before drawing boxes, pin down what it must do
                and how well. A few questions change the design:
              </p>
              <BulletList spacing="relaxed" items={CLARIFY} />
              <SubHeading>Functional</SubHeading>
              <BulletList spacing="relaxed" items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList spacing="relaxed" items={NON_FUNCTIONAL} />
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                Rough numbers decide where the effort goes. The assumptions are illustrative; in an interview, state them
                and let the interviewer adjust. The method is in{" "}
                <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink>.
              </p>
              <DataTable columns={["Assumption", "Value", "Why"]} rows={ASSUMPTIONS} />
              <DataTable columns={["Quantity", "Working", "What it tells you"]} rows={ESTIMATES} />
              <p>
                Six characters are enough to <em>number</em> six billion links, but random codes would then find a taken
                code about once in nine inserts. Load roughly that many links into six random characters, then move k to 7.
              </p>
              <ShowCodes action={{ type: "set", strategy: "random", k: 6, logN: 9.8 }}>Show me 6.3B links in 6 random characters</ShowCodes>
            </Section>

            <Section id="api" title="API">
              <p>Two endpoints carry the product: one creates a link, one follows it.</p>
              <CodeBlock language="HTTP" caption="Create a short link" code={CREATE_REQUEST} />
              <CodeBlock language="HTTP" caption="Response" code={CREATE_RESPONSE} />
              <CodeBlock language="HTTP" caption="Follow a short link" code={REDIRECT_RESPONSE} />
              <p>
                The redirect sends the destination in the <code>Location</code> header. Whether that response is a 301 or a 302
                decides whether browsers come back to you on the next click; the{" "}
                <a href="#redirects" className={link}>redirect deep dive</a> below measures the difference.
              </p>
              <DataTable columns={["Status", "When"]} rows={API_ERRORS} />
            </Section>

            <Section id="data-model" title="Data model">
              <p>
                Every redirect is a lookup by one key with no joins, which suits a key-value store as well as a sharded
                relational table (see <ConceptLink slug="sql-vs-nosql" className={link}>SQL vs NoSQL</ConceptLink>).
                Pick whichever your team runs well; the access pattern is what matters.
              </p>
              <SubHeading>urls</SubHeading>
              <DataTable columns={["Column", "Type", "Notes"]} rows={URL_TABLE} />
              <SubHeading>daily_clicks</SubHeading>
              <DataTable columns={["Column", "Type", "Notes"]} rows={CLICK_TABLE} />
            </Section>

            <Section id="high-level-design" title="High-level design">
              <Analogy items={ANALOGY} />
              <SubHeading>Write path</SubHeading>
              <FlowChain label="Write path" steps={WRITE_PATH} />
              <SubHeading>Read path</SubHeading>
              <FlowChain label="Read path" steps={READ_PATH} />
              <SubHeading>Analytics path</SubHeading>
              <FlowChain label="Analytics path" steps={ANALYTICS_PATH} />
              <p>
                The redirect service is stateless, so it scales by adding replicas behind a load balancer. The interesting
                choices are how codes are generated, how the read path stays fast, and how clicks are counted without
                slowing redirects.
              </p>
            </Section>

            <Section id="hash-codes" title="Deep dive: codes from a hash">
              <p>
                Hash the long URL with SHA-256 (MD5 works the same way), keep the first
                64 bits, reduce them modulo 62<sup>k</sup> and write the result in base62. The same URL always gives the
                same code, so duplicates dedupe themselves.
              </p>
              <p>
                Truncation throws away almost all of the digest, so different URLs <em>will</em> land on the same code.
                Insert with a uniqueness check. If the code is taken by the same URL, return it; if by a different URL, append a salt (<code>#1</code>, <code>#2</code>…) and hash again.
                With 3.2 million links in four characters the table is 21% full: about one insert in five retries, and
                the expected number of tries is N / (N − n) ≈ 1.27.
              </p>
              <ShowCodes action={{ type: "set", strategy: "hash", k: 4, logN: 6.5 }}>Show me hashing into a crowded space</ShowCodes>
            </Section>

            <Section id="counter-codes" title="Deep dive: a global counter">
              <p>
                Hashing needs a check on every insert. A counter avoids clashes altogether: every new link takes the next
                integer and writes it in base62. Ids 1,000,000,000 and 1,000,000,001 become <code>15FTGg</code> and{" "}
                <code>15FTGh</code>. No code repeats, and the space can fill completely.
              </p>
              <CodeBlock language="Kotlin" caption="Base62 encode and decode" code={KOTLIN_BASE62} />
              <p>
                The costs: codes are guessable (see the next code in the sim), and one counter sits in the path of every
                write, as a contention point and a single point of failure. A database sequence or a Redis{" "}
                <code>INCR</code> holds up for a while, but it is still one place.
              </p>
              <ShowCodes action={{ type: "set", strategy: "counter", k: 6, logN: 9 }}>Show me sequential codes</ShowCodes>
            </Section>

            <Section id="range-codes" title="Deep dive: leasing ID ranges">
              <p>
                The counter&apos;s problem is a coordinator call per write. Leasing fixes it: each app server asks a
                coordinator (a database row, ZooKeeper, etcd) for a block, say IDs 1,000,000,000–1,000,000,999, then spends
                it locally with no further calls. Three servers making 3,000 codes call the coordinator three times.
              </p>
              <p>
                What it costs: a server that restarts loses the unused part of its block, because nobody knows which IDs it
                handed out. Press Restart on a server mid-block and watch the wasted count. In a 3.5-trillion-code space
                that waste is noise. The same design, with Snowflake-style alternatives, is in{" "}
                <ConceptLink slug="distributed-unique-id-generation" className={link}>distributed unique ID generation</ConceptLink>.
              </p>
              <ShowCodes action={{ type: "set", strategy: "range", k: 6, logN: 9 }}>Show me range leases</ShowCodes>
            </Section>

            <Section id="random-codes" title="Deep dive: random codes and the birthday bound">
              <p>
                Random codes need no coordinator and are unguessable when drawn from a secure random source. Like hashes,
                they can clash. Two numbers matter, and they differ enormously:
              </p>
              <BulletList spacing="relaxed" items={[
                <>The chance that <strong>the next</strong> insert clashes is n / N, the fraction already taken.</>,
                <>The chance that <strong>some pair</strong> among n codes clashes, if you never check, is about 1 − e<sup>−n²/2N</sup> (the birthday bound).</>,
              ]} />
              <p>
                With seven characters (3.5 trillion codes) and 2.5 million links, the next insert clashes with probability
                0.00007%, yet the chance of at least one repeat among them is 59%. Skipping the check is not an option;
                retrying is cheap.
              </p>
              <ShowCodes action={{ type: "set", strategy: "random", k: 7, logN: 6.4 }}>Show me the birthday bound</ShowCodes>
            </Section>
          </div>
        </div>
      </CodesProvider>

      <RedirectProvider>
        <div className="max-w-3xl space-y-6">
          <Section id="redirects" title="Deep dive: 301 or 302, and the read path cache">
            <p>
              RFC 9110 defines <strong>301 Moved Permanently</strong> as &ldquo;future references to this resource ought to
              use one of the enclosed URIs&rdquo; and makes it heuristically cacheable: unless explicit cache controls say
              otherwise, a cache (including the browser&apos;s) may reuse it.{" "}
              <strong>302 Found</strong> says the target is temporary and that the client &ldquo;ought to continue to use the
              target URI for future requests&rdquo;; it is not heuristically cacheable. See{" "}
              <a className={link} href="https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.2">RFC 9110 §15.4.2–15.4.3</a>{" "}
              and the <ConceptLink slug="http-headers" className={link}>HTTP headers</ConceptLink> page for Cache-Control.
            </p>
            <RedirectSim />
            <p>
              With a 302, every click reaches the service: exact counts, full load. A plain 301 lets browsers follow the
              stored redirect on repeat clicks, so the service carries less load and the counter misses those clicks; it
              also means a changed destination won&apos;t reach browsers that cached the old one. How long a browser keeps
              a 301 without explicit headers is up to the browser. Sending <code>Cache-Control: no-store</code> (or a short{" "}
              <code>max-age</code>) with the 301 takes back that control.
            </p>
            <div className="flex flex-wrap gap-2">
              <ShowRedirect action={{ status: "301" }}>Show me a cached 301</ShowRedirect>
              <ShowRedirect action={{ status: "302", cachedPct: 0.1 }}>Show me a tiny cache</ShowRedirect>
            </div>
            <p>
              The requests that do arrive mostly ask for a few popular links. Under a Zipf popularity with s = 1
              (illustrative), caching the top 1% of 100,000 links answers about 62% of lookups and the top 10% about 81%.
              Use cache-aside with a TTL, and put a <ConceptLink slug="cdn" className={link}>CDN</ConceptLink> in front for
              viral links if its logs can feed analytics. Patterns and eviction are in{" "}
              <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink>.
            </p>
          </Section>
        </div>
      </RedirectProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="storage" title="Deep dive: storing billions of links">
          <p>
            Three terabytes fits on a handful of nodes, but read traffic and availability call for replicas, and growth
            calls for shards. Shard by a hash of the code, not by the code&apos;s range: counter and range codes are
            sequential, so range sharding would send every new link (and the freshest, most-clicked ones) to the last
            shard. <ConceptLink slug="consistent-hashing" className={link}>Consistent hashing</ConceptLink> keeps moves small
            when shards are added; replicas and sharding are in{" "}
            <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink>.
          </p>
          <Callout tone="side">
            A link created a moment ago may not be on a replica yet. On a miss right after creation, retry against the
            primary before answering 404.
          </Callout>
        </Section>

        <Section id="aliases" title="Deep dive: custom aliases">
          <p>
            A custom alias is a code the user picks. Validate it (allowed characters, length, reserved words such as{" "}
            <code>api</code> or <code>admin</code>), then insert under the same uniqueness constraint as generated codes and
            return 409 if it is taken. To skip a database read for most free aliases, keep a{" "}
            <ConceptLink slug="bloom-filters" className={link}>Bloom filter</ConceptLink> of taken codes: &ldquo;not
            present&rdquo; is certain, &ldquo;maybe present&rdquo; still needs the real lookup.
          </p>
        </Section>

        <Section id="expiry" title="Deep dive: expiry">
          <p>
            Store <code>expires_at</code> and check it on every redirect, answering 410 Gone once it has passed. Cap a
            cached entry&apos;s TTL at the time the link has left, or the cache keeps redirecting after expiry. Remove rows
            lazily when read and with a periodic sweep. Recycling an expired code is tempting when the space is small, but
            copies of the old link live on in inboxes and on posters; with seven characters there is no need to.
          </p>
        </Section>

        <Section id="analytics" title="Deep dive: click analytics">
          <p>
            At about 3,900 redirects a second, a database write per click would double the write load and couple redirect
            latency to the analytics store. Instead, the redirect service emits an event (code, time, referrer, country)
            to a log or queue and returns immediately; an aggregator rolls events into per-day counts. See{" "}
            <ConceptLink slug="message-queue-vs-pubsub" className={link}>message queue vs pub/sub</ConceptLink> and{" "}
            <ConceptLink slug="batch-vs-stream-processing" className={link}>batch vs stream processing</ConceptLink>. Counts
            then lag by seconds to minutes, which the requirements allowed.
          </p>
        </Section>

        <Section id="abuse" title="Deep dive: abuse">
          <p>
            Short links hide their destination, which makes them attractive for spam and phishing.{" "}
            <ConceptLink slug="rate-limiters" className={link}>Rate-limit</ConceptLink> link creation per account and IP,
            reject dangerous schemes, check destinations against malware and phishing lists, and be able to disable a code
            quickly. Random codes also stop anyone from enumerating private links.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to choose a code-generation strategy">
        <DecisionTable options={STRATEGIES} rows={DECISIONS} />
        <p className="max-w-3xl">
          A common interview answer: leased ranges for generated codes (unique, no per-write coordination), encoded in
          base62 with seven characters, plus random or hashed codes where links must be unguessable or deduplicated.
        </p>
      </Section>

      <Section id="bottlenecks" title="Bottlenecks and trade-offs">
        <DataTable columns={["Bottleneck", "Mitigation", "What it costs"]} rows={BOTTLENECKS} />
      </Section>

      <Section id="follow-ups" title="Follow-up questions interviewers ask">
        <DataTable columns={["Question", "A good answer"]} rows={FOLLOW_UPS} />
        <p className="max-w-3xl">
          For the multi-region answer in depth, see{" "}
          <ConceptLink slug="multi-region-architecture" className={link}>multi-region architecture</ConceptLink>.
        </p>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
