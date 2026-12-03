import type { Metadata } from "next";
import Link from "next/link";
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
import { AveragingPanel, BucketPanel, CoordinatedOmissionPanel, FanOutPanel } from "@/components/sims/latency-percentiles/panels";
import { PercentileSim } from "@/components/sims/latency-percentiles/percentile-sim";
import { SampleProvider, ShowMeSample } from "@/components/sims/latency-percentiles/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  CAUSES,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DEFINITIONS,
  HOSPITAL_ANALOGY,
  MEAN_TABLE,
  MICROMETER_CONFIG,
  MICROMETER_TIMER,
  MISTAKES,
  MITIGATIONS,
  NOT_AVERAGEABLE,
  PERCENTILE_CODE,
  PROMQL,
  RANKS,
  SLO_BLOCK,
  TAKEAWAYS,
} from "./content";

const SLUG = "latency-percentiles";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ n, tail, children }: { n?: number; tail?: number; children: React.ReactNode }) {
  return <ShowMeSample action={{ type: "set", n, tailShare: tail }}>{children}</ShowMeSample>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function LatencyPercentilesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <SampleProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The average is the number that makes everyone happy and no one correct.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            If you report one latency number and it’s the mean, you have hidden your worst problem behind arithmetic.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PercentileSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What a percentile is">
              <p>
                <strong>pN is the value below which N% of measurements fall.</strong> Sort every request’s latency, then read off
                the value at that position.
              </p>
              <CodeBlock language="text" caption="The usual percentiles" code={DEFINITIONS} />
              <p>
                Read <code>p99 = 800 ms</code> as “99% of requests completed within 800 ms, and 1% took longer”. It says nothing
                about <em>how much</em> longer: that’s what p99.9 and the max are for. The arithmetic is just indexing into a
                sorted list, the nearest-rank method:
              </p>
              <CodeBlock language="kotlin" caption="Nearest rank" code={PERCENTILE_CODE} />
              <p>
                Other definitions interpolate between neighbouring values, which is why two tools can report slightly different
                p99s for the same data. The difference is rarely material; the method being undocumented sometimes is.
              </p>
            </Section>

            <Section id="ranks" title="Working the rank out by hand">
              <p>
                With exactly 100 requests, p99 is the 99th, p95 the 95th, p50 the 50th. But <strong>the rank scales with your
                sample count, not with the percentile’s digits</strong>:
              </p>
              <DataTable columns={["Requests (n)", "p50", "p90", "p95", "p99", "p99.9"]} rows={RANKS} />
              <p>
                At n = 1000, p99 is the <strong>990th</strong> item, not the 99th (the 99th is roughly p10). The sim shows the rank
                each percentile read.
              </p>
              <p>
                <strong>The trap at small n:</strong> with 50 requests, <code>ceil(0.99 × 50) = 50</code>, the last item; with 10,
                also the last. <strong>Below about 100 samples, p99 silently becomes “the slowest request in the window”</strong>: a
                max, which one outlier moves entirely. That’s why a p99 panel over a low-traffic endpoint or a short window swings
                wildly and pages you for noise. p99.9 needs 1000+ samples before it describes more than one request.
              </p>
              <Row>
                <Show n={50}>Show me: 50 requests</Show>
                <Show n={10}>10 requests</Show>
                <Show n={1000}>Back to 1,000</Show>
              </Row>
              <p>
                Real monitoring systems don’t sort anything: holding every latency to sort it is impossible at volume, so they
                accumulate <strong>histogram buckets or sketches</strong> and estimate from those. The sorted list is the mental
                model; aggregation, below, is what runs in production.
              </p>
            </Section>

            <Section id="mean-lies" title="Why we need them: the mean lies">
              <p>Take 1000 real requests: 800 at 20 ms, 180 at 300 ms, and 20 at 8000 ms.</p>
              <DataTable columns={["Metric", "Value", "What it tells you"]} rows={MEAN_TABLE} />
              <Show n={1000} tail={0.02}>
                Show me: these 1000 requests
              </Show>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>No single request took 230 ms.</strong> The mean describes nobody: an average of a fast group and a
                    catastrophic one, landing in the empty gap between them.
                  </>,
                  <>
                    <strong>The mean rose only ~160 ms</strong> (from about 70 ms, had those 20 been fast) when 20 requests took 8
                    full seconds, because it divides that pain across all 1000. Dilution is exactly what you don’t want from a health metric.
                  </>,
                ]}
              />
              <Row>
                <Show tail={0}>Show me: no 8 s requests</Show>
                <Show tail={0.05}>5% of them</Show>
              </Row>
              <p>
                Latency distributions are <strong>right-skewed with a long tail</strong>: bounded below (nothing is faster than the
                work itself) and unbounded above (a retry, a GC pause or a cold cache can add seconds). Mean and standard deviation
                are tools for symmetric distributions; here they’re the wrong instrument.
              </p>
              <Analogy items={HOSPITAL_ANALOGY} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="not-averageable" title="Percentiles are not averageable">
            <p>
              <strong>The most common technical error in latency reporting.</strong> You can’t average percentiles, and you can’t
              take a percentile of percentiles:
            </p>
            <CodeBlock language="text" caption="Averaging p99s" code={NOT_AVERAGEABLE} />
            <AveragingPanel />
            <p>
              A percentile is a <strong>position in a distribution</strong>, and positions don’t add. For a true p99 across servers
              or time windows you need the distribution: merge the histograms, then compute the percentile once. So a “p99” panel
              that averages per-instance p99s is wrong, often badly, and it’s the default in a lot of hand-built dashboards.{" "}
              <strong>Prometheus gets it right</strong> because <code>histogram_quantile()</code> runs over merged bucket counters:
            </p>
            <CodeBlock language="promql" caption="Merge, then take the quantile" code={PROMQL} />
            <p>
              That’s also why Prometheus <strong>histograms</strong> are aggregatable and <strong>summaries</strong> (which compute
              quantiles inside each process) are not.
            </p>
            <SubHeading>Histogram percentiles are approximate</SubHeading>
            <p>
              They’re bounded by your bucket boundaries. With buckets at 100 ms and 250 ms, a p99 anywhere between them is estimated
              by interpolation. If your SLO is 200 ms, you need a bucket edge near 200 ms, or the number you alert on is an artefact
              of the bucket layout:
            </p>
            <BucketPanel />
            <p>
              Sketch structures (HdrHistogram, t-digest, DDSketch) exist to give tight relative error in the tail specifically, and
              are what you want when the tail is the point.
            </p>
          </Section>

          <Section id="tail-amplification" title="Tail amplification: why p99 becomes everyone’s problem">
            <p>“p99 only affects 1% of requests” is the intuition that makes teams ignore the tail. It’s wrong twice over.</p>
            <p>
              <strong>First, per-request fan-out.</strong> One user request needing 100 backend calls, each with a p99 of 1 s: the
              chance all 100 are fast is 0.99<sup>100</sup> ≈ 0.37, so <strong>~63% of user requests hit at least one slow
              backend</strong>. A 1-in-100 backend event became the majority case at the front door; the backend’s p99 is roughly the
              user’s median. This is the central result of Dean and Barroso’s <em>The Tail at Scale</em> (2013).
            </p>
            <FanOutPanel />
            <p>
              <strong>Second, per-user accumulation.</strong> A session making 100 requests has the same ~63% chance of meeting the
              p99 at least once, and over a week essentially every user does. It isn’t 1% of users; it’s 1% of requests, a very
              different population. A query that{" "}
              <Link href="/concepts/database-scaling/#what-sharding-breaks" className={link}>
                scatters across shards
              </Link>{" "}
              is fan-out too, so it inherits all of this.
            </p>
            <DataTable columns={["Approach", "Idea"]} rows={MITIGATIONS} />
          </Section>

          <Section id="causes" title="Where the tail actually comes from">
            <p>
              Percentiles tell you <em>that</em> you have a tail; these are the usual causes, and why each produces a tail rather
              than uniform slowness:
            </p>
            <DataTable columns={["Cause", "Why it produces a tail"]} rows={CAUSES} />
            <Callout emphasis>
              If p50 is flat while p99 climbs, you’re looking at contention or a minority code path, not code that got uniformly
              slower. A rise in <em>both</em> points at something systemic: a bad query plan, a hot dependency, capacity.
            </Callout>
            <p>
              Three of those causes have their own pages: poor balancing is a classic cause of a rising p99 with a flat p50 (
              <Link href="/concepts/load-balancing/" className={link}>
                load balancing
              </Link>
              ), a cache miss is a slower minority path (
              <Link href="/concepts/caching-fundamentals/" className={link}>
                caching
              </Link>
              ), and a stampede turns a brief tail event into a correlated spike across every request (
              <Link href="/concepts/thundering-herd/" className={link}>
                thundering herd
              </Link>
              ).
            </p>
          </Section>

          <Section id="coordinated-omission" title="Coordinated omission: the trap that makes benchmarks lie">
            <p>A load generator sends a request every 10 ms. The server stalls for 1 second. What gets recorded?</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Naively:</strong> one request that took 1000 ms. The 99 that <em>should</em> have been sent during the
                  stall never were, because the generator was blocked waiting.
                </>,
                <>
                  <strong>In reality:</strong> real users would have sent 100 requests in that window, each experiencing part of the
                  stall.
                </>,
              ]}
            />
            <CoordinatedOmissionPanel />
            <p>
              That’s <strong>coordinated omission</strong> (Gil Tene’s term): the measurement pauses in sympathy with the system
              under test, so the worst moments are systematically under-sampled, and it’s specifically the tail that’s understated.
              Measure against the <strong>intended</strong> send schedule, use a tool that corrects for it (<code>wrk2</code>,
              HdrHistogram’s <code>recordValueWithExpectedInterval</code>), and treat any load-test p99 from a blocking, closed-loop
              generator as optimistic.
            </p>
          </Section>

          <Section id="slos" title="SLIs, SLOs and error budgets">
            <p>Percentiles are how latency becomes a target rather than a vibe:</p>
            <CodeBlock language="text" caption="From measurement to contract" code={SLO_BLOCK} />
            <p>
              The error budget is the useful part: a 99% target explicitly <strong>grants</strong> you 1% of requests over budget.
              Chasing 100% is impossible (a retry storm or a bad deploy will happen) and wasteful. When the budget is consumed,
              feature work stops and reliability work starts; when it’s underspent, you’re being too conservative and can ship
              faster.
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Two-part objectives are clearer than one:</strong> “p99 &lt; 300 ms <em>and</em> p99.9 &lt; 2 s” pins both
                  the common tail and the disaster case.
                </>,
                <>
                  <strong>The window matters.</strong> A p99 over 24 hours hides a 10-minute incident that a p99 over 5 minutes
                  surfaces at once. Alert on short windows, report on long ones.
                </>,
              ]}
            />
          </Section>

          <Section id="instrumenting" title="Instrumenting it">
            <p>With Micrometer (the Spring Boot default), publish a histogram so percentiles can be computed correctly server-side:</p>
            <CodeBlock language="kotlin" caption="Histogram buckets with edges near the SLO" code={MICROMETER_CONFIG} />
            <CodeBlock language="kotlin" caption="Timing one operation" code={MICROMETER_TIMER} />
            <p>
              Two rules matter more than the code: <strong>tag by endpoint and status</strong> (a fast 401 mixed in with slow
              searches makes a meaningless aggregate), and <strong>never derive latency from a counter of totals</strong>: you need
              the distribution.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: which percentile should this SLO use?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl space-y-4">
            <Callout emphasis>
              Report p50 and p99 together: the pair tells you the typical experience and the tail, and the gap between them is the
              health signal. If you’re allowed only one number, use p99; if you’re allowed two, never make the second one the mean.
            </Callout>
            <p>
              Don’t over-reach on the percentile either: p99.9 over a window of 500 requests describes half a request. It will swing
              wildly and page you for noise. Match the percentile to your traffic.
            </p>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="common-mistakes" title="Common mistakes">
            <PitfallList items={MISTAKES} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
            <Callout tone="side">
              Under load it’s queue wait, not processing time, that destroys p99, which is why adding threads doesn’t fix it; and
              head-of-line blocking is a protocol-level tail cause that HTTP/2 and HTTP/3 address.
            </Callout>
          </Section>
        </div>
      </SampleProvider>
    </ConceptPage>
  );
}
