import type { Metadata } from "next";
import Link from "next/link";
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
import { TermList } from "@/components/concept/term-list";
import { EstimationSim } from "@/components/sims/back-of-envelope-estimation/estimation-sim";
import { EstimationProvider, ShowMeEstimation } from "@/components/sims/back-of-envelope-estimation/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  INTERVIEW_ROWS,
  INTERVIEW_STEPS,
  LATENCY_ROWS,
  LITTLE_ROWS,
  METHOD_ROWS,
  METHOD_STEPS,
  MOVING_ANALOGY,
  NINES_ROWS,
  PHOTO_WORKED,
  PITFALLS,
  POOL_KOTLIN,
  POWERS_ROWS,
  RTT_FORMULA,
  SERIES_PARALLEL,
  SIZE_ROWS,
  SLX_TERMS,
  TAKEAWAYS,
  TIME_ROWS,
  URL_WORKED,
} from "./content";

const SLUG = "back-of-envelope-estimation";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <Link href={`/concepts/${slug}/`} className={link}>
      {children}
    </Link>
  );
}

export default function BackOfEnvelopeEstimationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <EstimationProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <EstimationSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="Why estimate at all">
              <p>
                In a system design interview, and in a real design review, the first question about any design is “will it fit?”. Fit
                on one machine? One database? One region? The answer decides whether you need read replicas, a cache, sharding, blob
                storage or a CDN, and you can usually get it from a few multiplications on the back of an envelope.
              </p>
              <p>
                The goal is the <strong>order of magnitude</strong>, not the number. 1,157 writes a second and 1,000 writes a second lead to
                the same design; 1,000 and 100,000 don’t. So you round every input to one significant figure, say each assumption out loud
                so it can be corrected, and sanity-check the result against something you know (“that’s about one tweet per user per
                day, plausible”).
              </p>
              <Analogy items={MOVING_ANALOGY} />
              <p>
                Jeff Dean’s 2009 keynote shows the idea in one slide: how long does a page of 30 image thumbnails take, if each is read
                from disk? Read them one after another and it is 30 seeks × 10 ms + 30 × 256 KB ÷ 30 MB/s ≈ <strong>560 ms</strong>. Issue the
                reads in parallel and it is one seek plus one read ≈ <strong>18 ms</strong> (he adds: more like 30–60 ms once variance is
                counted). Two lines of arithmetic pick the design before anyone writes code.
              </p>
              <p>
                The calculator beside this text does the whole routine: move the inputs and every derived number, with its rough
                arithmetic, updates, ending in a verdict.
              </p>
            </Section>

            <Section id="numbers" title="Numbers to know">
              <SubHeading>Latency: the orders of magnitude</SubHeading>
              <p>
                The famous list is Jeff Dean’s “Numbers Everyone Should Know” (Google, LADIS 2009 keynote), built on Peter Norvig’s table in
                “Teach Yourself Programming in Ten Years”. It dates from spinning disks and 1 Gbit/s networks, so Colin Scott’s interactive
                version extrapolates each number by year from published trends; its 2020 setting is shown below. Treat both as
                orders of magnitude: what matters is that each row is roughly 10–1,000× the one before.
              </p>
              <DataTable
                caption="Latency numbers: Dean 2009, Scott's 2020 model, and today"
                columns={["Operation", "Dean, 2009", "Scott’s model, 2020", "Today (order of magnitude)"]}
                rows={LATENCY_ROWS}
              />
              <p>
                The spinning disk is the row that drove the most design. A 10 ms seek means one drive does about 100 random reads a
                second, so designs of that era batched, cached and laid data out sequentially at all costs. Flash removed the moving arm:
                an NVMe SSD answers a random read in tens of microseconds (Micron’s PCIe 5.0 9550 rates 60 µs typical at queue depth 1)
                and serves millions of them a second across its queues. Random reads stopped being forbidden; what flash costs in
                return is price per terabyte and write endurance. DRAM latency, by contrast, has hardly changed in 20 years (~100 ns),
                and the cross-continent round trip can’t: it is bounded by physics.
              </p>
              <CodeBlock language="text" caption="The speed of light sets a floor on round trips" code={RTT_FORMULA} />
              <Callout tone="side">
                The vendor figures here are for a PCIe 5.0 datacenter drive (Micron 9550: ~14 GB/s sequential read, up to 3.3 million
                random 4 KB reads a second). PCIe 6.0 drives such as Micron’s 9650 roughly double sequential throughput (rated 28 GB/s).
                A cloud volume adds a network hop: block storage attached over the network is slower per I/O than a local NVMe drive,
                so check your provider’s numbers.
              </Callout>
              <SubHeading>Powers of two and data sizes</SubHeading>
              <p>
                Treat 2¹⁰ = 1,024 as 10³. The error is 2.4% at KB and grows to about 10% at TB and 13% at PB: irrelevant next to the
                uncertainty in your inputs. The calculator uses decimal units (1 KB = 1,000 bytes), as disk and network vendors do.
              </p>
              <DataTable columns={["Power", "Exact", "Treat as", "Unit", "Feels like"]} rows={POWERS_ROWS} />
              <SubHeading>Time and rates</SubHeading>
              <DataTable columns={["", "Exact", "Rule of thumb"]} rows={TIME_ROWS} />
              <SubHeading>Typical sizes (illustrative assumptions)</SubHeading>
              <p>These are starting points to state and adjust, not facts about any product:</p>
              <DataTable columns={["Thing", "Size", "Why"]} rows={SIZE_ROWS} />
            </Section>

            <Section id="method" title="The method, step by step">
              <FlowChain label="Traffic, from users to servers" steps={METHOD_STEPS} />
              <DataTable columns={["Quantity", "How", "Example (URL shortener)"]} rows={METHOD_ROWS} />
              <p>
                Two habits keep it honest. Work with <strong>peaks</strong>, not averages: a consumer app’s traffic follows the day, and a
                system sized for the mean is overloaded every evening. And count <strong>copies</strong>: three replicas triple storage,
                and indexes and overhead add more on top of raw bytes.
              </p>
              <p>
                The 80/20 cache rule says roughly 20% of items take 80% of reads, so caching 20% of a day’s read volume catches most hits.
                It overestimates, since the same popular item is read many times; it is an upper bound to check against RAM, not a
                precise size.
              </p>
              <Row>
                <ShowMeEstimation action={{ type: "demo", tab: "estimate", preset: "small" }}>Show me: a small app</ShowMeEstimation>
                <ShowMeEstimation action={{ type: "demo", tab: "estimate", preset: "chat" }}>Show me: a write-heavy chat app</ShowMeEstimation>
              </Row>
              <p>
                The small app (10k users) runs at 35 reads a second at peak and stores 91 GB in five years: one Postgres primary with a
                standby, done. The chat app is the opposite: 2 billion messages a day is 46k writes a second at peak, which no single
                primary takes, so writes must be partitioned (by conversation id, see{" "}
                <P slug="consistent-hashing">consistent hashing</P>).
              </p>
            </Section>

            <Section id="url-shortener" title="Worked example 1: a URL shortener">
              <Row>
                <ShowMeEstimation action={{ type: "demo", tab: "estimate", preset: "url" }}>Show me: URL shortener</ShowMeEstimation>
              </Row>
              <CodeBlock language="text" caption="URL shortener, rounded the interview way" code={URL_WORKED} />
              <p>
                <strong>Decision.</strong> The traffic is modest: 2.3k writes a second fits one primary, and the 23k reads a second are
                ten times what the primary should serve, but the hot links fit a 100 GB cache in RAM, so a cache in front of the database
                (see <P slug="caching-fundamentals">caching fundamentals</P>) takes most of them. Bandwidth is negligible. What breaks
                one machine is the <strong>data</strong>: 180 TB per copy over ten years. So shard by the short code (a hash spreads
                keys evenly; each lookup touches one shard), or pick a key-value store that partitions for you (see{" "}
                <P slug="sql-vs-nosql">SQL vs NoSQL</P> and <P slug="database-scaling">database scaling</P>). And seven base-62 characters
                cover the key space with room to spare.
              </p>
            </Section>

            <Section id="photo-feed" title="Worked example 2: a photo-sharing feed">
              <Row>
                <ShowMeEstimation action={{ type: "demo", tab: "estimate", preset: "photo" }}>Show me: photo feed</ShowMeEstimation>
              </Row>
              <CodeBlock language="text" caption="Photo feed, rounded (all inputs illustrative)" code={PHOTO_WORKED} />
              <p>
                <strong>Decision.</strong> Photos never go in the database: 10 TB a day goes to object storage, and the database holds a
                1 KB metadata row per photo (see <P slug="blobs-and-large-objects">blobs and large objects</P>). Even the metadata
                reaches 36 TB per copy in five years, so it is sharded (by user id or photo id). The read side is dominated by
                bytes: 280 Gbit/s at peak is far beyond what origin servers should push, and the “hot 20%” is 200 TB, not something you
                hold in Redis. Both point at a <P slug="cdn">CDN</P>: edge caches near users serve the popular photos, and only misses
                reach the origin. Upload writes stay low (700 a second), so the write path is simple: a presigned upload to the object
                store, then a metadata insert.
              </p>
            </Section>

            <Section id="availability" title="Availability in nines">
              <p>
                Availability is the fraction of time (or of requests) a service works. Each extra nine is ten times less downtime. The
                table is computed for a 365.25-day year; Google’s SRE book uses 365 days, so it gives 52.56 minutes for 99.99%.
              </p>
              <DataTable caption="Allowed downtime per availability" columns={["Availability", "Per year", "Per month", "Per week", "Per day"]} rows={NINES_ROWS} />
              <p>
                The SRE book prefers the request-based form for distributed services: availability = successful requests ÷ all
                requests over a window. At 99.99% a day, a service handling 2.5 million requests can fail 250 of them.
              </p>
              <SubHeading>SLI, SLO, SLA and the error budget</SubHeading>
              <TermList items={SLX_TERMS} />
              <p>
                Cloud SLAs are SLAs in exactly this sense. Google Compute Engine, for example, commits to 99.9% monthly uptime for a
                single instance and 99.99% for instances spread across two or more zones, with service credits when it misses. Note the
                gap: redundancy across zones is what buys the fourth nine.
              </p>
              <SubHeading>Series multiply, parallel adds nines</SubHeading>
              <p>
                A request that must pass through a load balancer, an app server, a cache and a database is up only when all four are.
                Availabilities multiply, so the chain is always <strong>worse than its weakest link</strong>. Redundant copies work the
                other way: the group is down only when every copy is down, so the unavailabilities multiply.
              </p>
              <CodeBlock language="text" caption="The two formulas" code={SERIES_PARALLEL} />
              <Row>
                <ShowMeEstimation action={{ type: "demo", tab: "availability", chainPreset: "stack" }}>Show me: four components in series</ShowMeEstimation>
                <ShowMeEstimation action={{ type: "demo", tab: "availability", chainPreset: "redundant" }}>Show me: with redundant copies</ShowMeEstimation>
              </Row>
              <p>
                Four components at 99.9–99.99% in series give about 99.69%: over a day of downtime a year. Run three app servers and two
                each of cache and database, and the copies’ groups reach six to nine nines on paper; the single load balancer, at 99.99%,
                now sets the result at about 53 minutes a year. Redundancy moved the weakest link.
              </p>
              <SubHeading>Correlated failures break the maths</SubHeading>
              <p>
                The parallel formula assumes the copies fail <strong>independently</strong> and that failover is instant. Real failures are
                often shared: both replicas in one zone that loses power, one bad config or deploy pushed to every copy, a shared
                dependency (DNS, an identity provider), the same bug hit by the same input. Reliability engineering models this with a{" "}
                <strong>beta factor</strong>: a share β of each copy’s failures hits all copies at once.
              </p>
              <Row>
                <ShowMeEstimation action={{ type: "demo", tab: "availability", chainPreset: "redundant", beta: 0.1 }}>
                  Show me: 10% common-cause failures
                </ShowMeEstimation>
              </Row>
              <p>
                With β = 10%, the redundant stack drops from ~53 minutes to about 3.5 hours of downtime a year, and adding a fifth copy
                barely helps: the shared failures don’t care how many copies there are. That is why redundancy is spread across zones
                and regions, deploys are staged, and failover is tested. For tail latency rather than uptime, see{" "}
                <P slug="latency-percentiles">latency percentiles</P>: a request that fans out to many servers is as slow as the
                slowest one, the same “chain gets worse” effect.
              </p>
            </Section>

            <Section id="littles-law" title="Little’s law: from QPS to concurrency">
              <p>
                John Little proved in 1961 that for any stable system, the average number of items in it equals the arrival rate times
                the average time each spends inside: <strong>L = λW</strong>. It holds regardless of the arrival pattern or service-time
                distribution, as long as the system is stable (on average, arrivals don’t outpace departures) and you use long-run
                averages. That generality is what makes it useful on the back of an envelope.
              </p>
              <DataTable columns={["Question", "λ × W", "L"]} rows={LITTLE_ROWS} />
              <p>
                It is how you size thread pools and connection pools (see <P slug="tomcat-threading">Tomcat threading</P> and{" "}
                <P slug="java-thread-pools">Java thread pools</P>) and how you notice trouble: if latency doubles at the same QPS, the
                number of requests in flight doubles too, and a fixed pool runs out. The calculator’s last line applies it to peak QPS.
              </p>
              <CodeBlock language="kotlin" caption="Little’s law for a connection pool" code={POOL_KOTLIN} />
            </Section>

            <Section id="in-interviews" title="In the interview">
              <FlowChain label="A five-minute estimate" steps={INTERVIEW_STEPS} />
              <p>
                Ask which numbers matter before computing them: an interviewer usually wants traffic and storage, sometimes bandwidth.
                Write the assumptions on the board, round aggressively, and finish each number with what it implies.
              </p>
              <DataTable columns={["Problem", "What the estimate shows", "What it implies"]} rows={INTERVIEW_ROWS} />
              <p>
                For location-based designs (ride hailing, “restaurants near me”), the estimate also sizes the geo index; see{" "}
                <ConceptLink slug="proximity-search" className={link}>
                  proximity search
                </ConceptLink>
                . For a write-heavy pipeline, the per-second figures size the log or queue (see{" "}
                <P slug="kafka-delivery-guarantees">Kafka delivery guarantees</P>), and for request routing, the server count feeds{" "}
                <P slug="load-balancing">load balancing</P>.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <p className="max-w-3xl">
            The estimate ends in a choice. The thresholds below are rules of thumb that move with hardware and workload; measure your own.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Start with one box and a standby. Add a cache and read replicas when reads outgrow it, shard when writes or data do, and
              move large objects to blob storage behind a CDN as soon as they appear. Let the estimate tell you which limit you hit
              first.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <P slug="latency-percentiles">Latency percentiles</P>: averages hide the tail; fan-out makes the tail matter.
                </>,
                <>
                  <P slug="caching-fundamentals">Caching fundamentals</P> and <P slug="cdn">CDN</P>: what to do when reads or egress
                  outgrow the origin.
                </>,
                <>
                  <P slug="database-scaling">Database scaling</P>, <P slug="consistent-hashing">consistent hashing</P> and{" "}
                  <P slug="sql-vs-nosql">SQL vs NoSQL</P>: replicas, sharding and stores that shard for you.
                </>,
                <>
                  <P slug="blobs-and-large-objects">Blobs and large objects</P>: why photos and videos live outside the database.
                </>,
                <>
                  <P slug="load-balancing">Load balancing</P>: spreading the peak QPS over the servers you counted.
                </>,
                <>
                  <P slug="tomcat-threading">Tomcat threading</P> and <P slug="java-thread-pools">Java thread pools</P>: Little’s law in
                  practice.
                </>,
                <>
                  <P slug="kafka-delivery-guarantees">Kafka delivery guarantees</P>: sizing a write-heavy pipeline.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="dean" href="https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf" {...ext}>
                  Jeff Dean, Designs, Lessons and Advice from Building Large Distributed Systems (LADIS 2009 keynote): “Numbers Everyone
                  Should Know” and the thumbnail estimate
                </a>,
                <a key="norvig" href="https://norvig.com/21-days.html" {...ext}>
                  Peter Norvig, Teach Yourself Programming in Ten Years (approximate timings table)
                </a>,
                <a key="scott" href="https://colin-scott.github.io/personal_website/research/interactive_latency.html" {...ext}>
                  Colin Scott, Latency Numbers Every Programmer Should Know (interactive, extrapolated by year)
                </a>,
                <a key="micron" href="https://in.micron.com/content/dam/micron/global/public/products/data-sheet/ssd/9550-nvme-ssd-tech-prod-spec.pdf" {...ext}>
                  Micron 9550 NVMe SSD (PCIe 5.0) technical product specification: 14,000 MB/s sequential read, up to 3,300K random read
                  IOPS, 60 µs typical 4 KB read latency at queue depth 1
                </a>,
                <a key="m9650" href="https://www.storagereview.com/review/micron-9650-pro-first-look" {...ext}>
                  StorageReview, Micron 9650 PRO first look (PCIe 6.0, rated 28,000 MB/s sequential read)
                </a>,
                <a key="risk" href="https://sre.google/sre-book/embracing-risk/" {...ext}>
                  Google SRE book, Embracing Risk (time- and request-based availability, error budgets)
                </a>,
                <a key="slo" href="https://sre.google/sre-book/service-level-objectives/" {...ext}>
                  Google SRE book, Service Level Objectives (SLI, SLO, SLA definitions)
                </a>,
                <a key="gce" href="https://cloud.google.com/compute/sla" {...ext}>
                  Google Compute Engine SLA (99.9% single instance, 99.99% across zones, credits)
                </a>,
                <a key="little" href="https://doi.org/10.1287/opre.9.3.383" {...ext}>
                  J. D. C. Little (1961), A Proof for the Queuing Formula: L = λW, Operations Research 9(3), 383–387
                </a>,
                <a key="little50" href="https://people.cs.umass.edu/~emery/classes/cmpsci691st/readings/OS/Littles-Law-50-Years-Later.pdf" {...ext}>
                  J. D. C. Little (2011), Little’s Law as Viewed on Its 50th Anniversary
                </a>,
                <a key="fibre" href="https://arxiv.org/abs/2106.07737" {...ext}>
                  Chaudhry and Yanikomeroglu, Optical Wireless Satellite Networks versus Optical Fiber Terrestrial Networks: The Latency
                  Perspective (fibre refractive index ≈ 1.47)
                </a>,
              ]}
            />
          </Section>
        </div>
      </EstimationProvider>
    </ConceptPage>
  );
}
