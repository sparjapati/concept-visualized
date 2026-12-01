import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { Takeaways } from "@/components/concept/takeaways";
import { ArrowDown, ArrowUp, ChevronRight, CircleCheck, Cpu, House, Server, X, Zap } from "lucide-react";
import { ProbabilisticDropSim } from "@/components/sims/probabilistic-drop/drop-sim";
import { ControlLoopTimeline } from "@/components/sims/rate-limiters/control-loop-timeline";
import { ControlPlaneTopology } from "@/components/sims/rate-limiters/control-plane-topology";
import { RequestDecision } from "@/components/sims/rate-limiters/request-decision";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { LeakyBucketViz } from "@/components/sims/rate-limiters/leaky-bucket-viz";
import { RateLimiterSim } from "@/components/sims/rate-limiters/rate-limiter-sim";
import { SlidingCounterExample } from "@/components/sims/rate-limiters/sliding-counter-example";
import { SlidingLogSteps } from "@/components/sims/rate-limiters/sliding-log-steps";
import { BURST_SIZE, LIMIT, REFILL_PER_SEC, WINDOW_MS } from "@/components/sims/rate-limiters/state";
import { RateLimiterProvider, ShowMeButton } from "@/components/sims/rate-limiters/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  ADVANTAGES,
  ALGORITHMS,
  ALGORITHM_ROWS,
  ARCHITECTURE_ROWS,
  CONFIGURATOR,
  CONTROL_PLANE_JOBS,
  DATA_PLANE_NEEDS,
  DROP_EXAMPLE,
  FAILURE_BEHAVIOUR,
  FIXED_WINDOW_ANALOGY,
  GOALS,
  HOP_COSTS,
  LIMITATIONS,
  MANUAL_CONFIG,
  METRIC_FLOW,
  PROXY_JOBS,
  REDIS_FLOW,
  REDIS_OPERATIONS,
  SINGLE_POLICY,
  SPIKE_FLOW,
  SUMMARY,
  TOKEN_BUCKET_ANALOGY,
  TOKEN_BUCKET_SYNC,
  TRAD,
  TRADITIONAL_PATH,
  UBER,
  UBER_BACKGROUND,
  UBER_REQUEST_PATH,
  WHY_PROBABILISTIC,
  WITHOUT_HOP,
  WITH_REDIS_HOP,
  ZONE_A_HOSTS,
  ZONE_TOTALS,
} from "./content";

const SLUG = "rate-limiters";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const WINDOW_S = WINDOW_MS / 1000;

/** Strengths and weaknesses side by side: one line each for an algorithm, or lists. */
function ProsCons({
  pros,
  cons,
  prosLabel = "Pros",
  consLabel = "Cons",
}: {
  pros: React.ReactNode;
  cons: React.ReactNode;
  prosLabel?: string;
  consLabel?: string;
}) {
  return (
    <dl className="grid gap-3 text-sm leading-6 sm:grid-cols-2">
      <div className="rounded-xl border border-l-4 border-l-flow-success p-3">
        <dt className="font-medium text-flow-success">{prosLabel}</dt>
        <dd className="text-muted-foreground">{pros}</dd>
      </div>
      <div className="rounded-xl border border-l-4 border-l-flow-failure p-3">
        <dt className="font-medium text-flow-failure">{consLabel}</dt>
        <dd className="text-muted-foreground">{cons}</dd>
      </div>
    </dl>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** Rates reported from below, added up into the one number passed on upward. */
function RateSum({ rows, total }: { rows: { name: string; rps: number }[]; total: string }) {
  const sum = rows.reduce((acc, r) => acc + r.rps, 0);
  return (
    <dl className="max-w-sm rounded-xl border p-3 font-mono text-sm">
      {rows.map((r) => (
        <div key={r.name} className="flex justify-between gap-4 py-0.5">
          <dt className="text-muted-foreground">{r.name}</dt>
          <dd className="tabular-nums">{r.rps.toLocaleString("en-US")} RPS</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t pt-1.5 font-semibold">
        <dt>{total}</dt>
        <dd className="tabular-nums text-flow-primary">{sum.toLocaleString("en-US")} RPS</dd>
      </div>
    </dl>
  );
}

export default function RateLimitersPage() {
  return (
    <ConceptPage slug={SLUG}>
      <RateLimiterProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “Nature does not hurry, yet everything is accomplished.” <span className="text-sm">(Lao Tzu)</span>
          </p>
          <p className="mt-2 text-sm italic text-pretty">A fair description of what a token bucket does to a traffic spike.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RateLimiterSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="overview" title="Deciding, for every request">
              <p>
                A rate limiter decides, request by request, whether a client is still within its allowance. Traditional
                distributed rate limiters often hand that decision to a <strong>centralized datastore</strong> such as
                Redis, consulted for every incoming request. It’s simple to implement, but at very high request volumes
                it adds latency, infrastructure complexity and scalability problems.
              </p>
              <p>
                Uber designed a different architecture: <strong>rate limiting decisions are made locally</strong>, while{" "}
                <strong>global rate limiting policies are computed asynchronously</strong> by a centralized control
                plane. To see why, this page starts with the standard algorithms most rate limiters are built on, then
                the problems a Redis check on every request runs into, and then{" "}
                <a href="#high-level-architecture" className="underline underline-offset-4 hover:text-flow-primary">
                  Uber’s design
                </a>
                .
              </p>
            </Section>

            <Section id="goals" title="What a rate limiter is for">
              <p>The rate limiter should:</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {GOALS.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-2.5 rounded-lg border p-3 text-sm leading-6">
                    <Icon aria-hidden className="mt-1 size-4 shrink-0 text-flow-primary" />
                    {text}
                  </li>
                ))}
              </ul>
              <Callout tone="side">
                Rate limiting is one of the backstops used to survive a <strong>thundering herd</strong> (or cache
                stampede) once a request storm is already underway: it caps concurrent load rather than preventing the
                storm itself. And the limiter’s own state, its tokens and counters, is itself commonly kept in a cache
                like Redis.
              </Callout>
            </Section>

            <Section id="algorithms" title="Five common algorithms">
              <p>
                Most rate limiters are built on one of five standard algorithms. Each makes a different trade-off
                between <strong>accuracy</strong>, <strong>memory cost</strong> and <strong>burst tolerance</strong>.
              </p>
              <p>
                The sim runs three of them side by side on the same requests. Every lane allows the same long-term rate
                of {LIMIT} requests per {WINDOW_S} seconds; each dot is one request, green if that lane allowed it and
                red if it rejected it.
              </p>
            </Section>

            <Section id="fixed-window" title="1. Fixed window counter">
              <p>
                Time is divided into fixed-size windows, say 1 minute. <strong>A single counter</strong> tracks the
                requests in the current window, and resets to zero when the window rolls over.
              </p>
              <CodeBlock
                language="text"
                caption="Limit: 100 per minute"
                code={`
Window: 00:00 - 01:00   Counter: 87 / 100
Window: 01:00 - 02:00   Counter: 0 / 100 (reset)`}
              />
              <p>
                The catch is the <strong>burst at window boundaries</strong>. A client can send 100 requests in the
                last second of one window and another 100 in the first second of the next: 200 requests in about 2
                seconds, even though the configured limit is 100 per minute. The windows don’t overlap, so neither
                counter ever sees more than 100.
              </p>
              <ShowMeButton action={{ type: "demo", demo: "boundary" }}>
                Show me: {LIMIT} just before a boundary, {LIMIT} just after
              </ShowMeButton>
              <p>
                In the sim, the fixed-window lane lets all {2 * LIMIT} through in a fraction of a second, double its
                limit. The dashed lines are its window boundaries.
              </p>
              <ProsCons
                pros="Trivial to implement: one counter per key."
                cons="Allows a burst of up to twice the limit at window boundaries."
              />
              <Analogy items={FIXED_WINDOW_ANALOGY} />
            </Section>

            <Section id="sliding-window-log" title="2. Sliding window log">
              <p>
                Instead of a counter, <strong>log every request’s timestamp</strong>, rejected ones included. On each new
                request, discard the timestamps older than <code>now − window size</code>, then compare how many are
                left with the limit. The window slides with the clock, so there are no boundaries to game.
              </p>
              <SlidingLogSteps />
              <ProsCons
                pros="Fully accurate: no window-boundary burst."
                cons="Memory grows with request volume, since every request’s timestamp has to be kept for the length of the window."
              />
            </Section>

            <Section id="sliding-window-counter" title="3. Sliding window counter">
              <p>
                A hybrid of the two. Keep fixed-window counters, but instead of storing every timestamp,{" "}
                <strong>weight the previous window’s count by how much of it still overlaps the sliding view</strong>{" "}
                (one window long, ending now). Say the previous window counted 80, the current one 20, and 30% of the
                previous window still overlaps:
              </p>
              <SlidingCounterExample />
              <p>
                In the sim, the sliding lane’s readout is exactly this sum, <code>current + previous × weight</code>,
                and the shaded band is its sliding view. Run the boundary burst again: where the fixed window let{" "}
                {2 * LIMIT} through, the sliding counter still counts the requests just before the boundary at nearly
                full weight, and lets through only {LIMIT + 1}. That one extra is the approximation at work.
              </p>
              <ShowMeButton action={{ type: "demo", demo: "boundary" }}>Show me: the boundary burst again</ShowMeButton>
              <ProsCons
                pros="A close approximation of the sliding log’s accuracy, at fixed-window-like memory cost."
                cons="An approximation, not exact: it can drift slightly in edge cases."
              />
            </Section>

            <Section id="token-bucket" title="4. Token bucket">
              <p>
                A bucket holds up to N tokens, the <strong>burst capacity</strong>, and refills at a fixed rate. Each
                request takes one token; if the bucket is empty, the request is rejected (or delayed).
              </p>
              <CodeBlock
                language="text"
                caption="Capacity 10, refill 1 token/sec"
                code={`
Burst of 10 requests: allowed instantly (bucket had 10 tokens)
11th request:         rejected until a token refills`}
              />
              <p>
                The sim’s bucket holds {LIMIT} tokens and refills {REFILL_PER_SEC} a second. A burst of {BURST_SIZE}{" "}
                from a full bucket gets {LIMIT} through at once; the rest are rejected.
              </p>
              <ShowMeButton action={{ type: "demo", demo: "burst" }}>Show me: a burst of {BURST_SIZE}</ShowMeButton>
              <p>
                A steady stream above the refill rate first drains the bucket, then gets through at the refill rate
                and no faster. Under the refill rate, everything gets through.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "demo", demo: { stream: 5 } }}>Show me: a steady 5 requests/s</ShowMeButton>
                <ShowMeButton action={{ type: "demo", demo: { stream: 2 } }}>Show me: a steady 2 requests/s</ShowMeButton>
              </div>
              <ProsCons
                pros="Allows controlled bursts up to the bucket size while capping the long-term average rate. Widely used, e.g. by Stripe and AWS API Gateway."
                cons={
                  <>
                    In a distributed setting, every node needs the same up-to-date token count and refill rate: exactly
                    the synchronization problem{" "}
                    <a href="#why-not-token-bucket" className="underline underline-offset-4 hover:text-flow-primary">
                      Uber’s control-plane design
                    </a>{" "}
                    is built to avoid.
                  </>
                }
              />
              <Analogy items={TOKEN_BUCKET_ANALOGY} />
            </Section>

            <Section id="leaky-bucket" title="5. Leaky bucket">
              <p>
                Conceptually similar to the token bucket, but framed as a <strong>queue</strong>: requests enter a
                bucket that leaks, meaning it passes them on for processing, at a <strong>constant</strong> rate. If the
                bucket is full, new requests are dropped. However bursty the input, the output is evenly spaced.
              </p>
              <LeakyBucketViz />
              <ProsCons
                pros="Guarantees a smooth, constant output rate: useful when the downstream system can’t tolerate any burst at all."
                cons="Unlike a token bucket, it gives no burst allowance by design, and implementing it as an actual queue (rather than just dropping) adds latency to accepted requests."
              />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <h3 className="pt-2 text-lg font-semibold">Which algorithm for which limit?</h3>
          <DecisionTable options={ALGORITHMS} rows={ALGORITHM_ROWS} />
          <Callout tone="side">
            <strong>All five are per-key algorithms.</strong> Each answers “how much quota does <em>this one client</em>{" "}
            have left?”, per user, per IP or per API key. Uber’s control-plane design doesn’t track per-client quota with
            any of them: it computes one global “drop X% of everything” policy from aggregate traffic versus capacity
            and applies it{" "}
            <a href="#probabilistic-dropping" className="underline underline-offset-4 hover:text-flow-primary">
              probabilistically
            </a>
            , trading exact per-client fairness for near-zero synchronization cost at
            massive scale.
          </Callout>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="redis-problems" title="Problems with Redis-based rate limiting">
            <p>The typical distributed rate limiter puts a shared Redis in front of the service:</p>
            <FlowChain label="Typical Redis-based rate limiting" steps={REDIS_FLOW} />
            <p>For every request, it:</p>
            <ol className="list-decimal space-y-1 pl-5 marker:text-flow-primary">
              <li>Increments a counter in Redis.</li>
              <li>Checks whether the limit is exceeded.</li>
              <li>Returns allow or reject.</li>
            </ol>
            <p>That works, and it has three drawbacks.</p>

            <h3 className="pt-2 text-lg font-semibold">1. An additional network hop</h3>
            <p>Every request has to talk to Redis before it reaches the application.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-medium tracking-wide text-flow-failure uppercase">With the Redis check</p>
                <FlowChain label="Client to Redis to Service" steps={WITH_REDIS_HOP} />
              </div>
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-medium tracking-wide text-flow-success uppercase">Instead of</p>
                <FlowChain label="Client to Service" steps={WITHOUT_HOP} />
              </div>
            </div>
            <p>
              The extra hop increases{" "}
              {HOP_COSTS.map((c, i) => (
                <span key={c}>
                  {i > 0 && (i === HOP_COSTS.length - 1 ? " and " : ", ")}
                  <strong>{c.toLowerCase()}</strong>
                </span>
              ))}
              .
            </p>

            <h3 className="pt-2 text-lg font-semibold">2. Redis becomes the bottleneck</h3>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-xl border p-4 text-center">
              <div>
                <p className="text-2xl font-semibold tabular-nums">500 million</p>
                <p className="text-sm text-muted-foreground">requests/sec into the system</p>
              </div>
              <span aria-hidden className="text-muted-foreground">
                →
              </span>
              <div>
                <p className="text-2xl font-semibold tabular-nums text-flow-failure">500 million</p>
                <p className="text-sm text-muted-foreground">counter updates/sec in Redis</p>
              </div>
            </div>
            <p>Every request is a counter update, so the rate limiter itself becomes the scalability bottleneck.</p>

            <h3 className="pt-2 text-lg font-semibold">3. Operational complexity</h3>
            <p>Operating Redis clusters requires:</p>
            <ul className="flex flex-wrap gap-2">
              {REDIS_OPERATIONS.map((op) => (
                <li key={op} className="rounded-full border px-3 py-1 text-sm">
                  {op}
                </li>
              ))}
            </ul>
            <p>Instead of solving application problems, engineers spend their time maintaining Redis infrastructure.</p>
          </Section>

          <Section id="high-level-architecture" title="Uber’s design: a data plane and a control plane">
            <p>
              Uber’s answer is to split the rate limiter in two, so that the part every request touches does as little
              as possible:
            </p>
            <InfoCardGrid>
              <InfoCard title="Data plane" icon={Zap}>
                <p>Serves requests. It must be:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {DATA_PLANE_NEEDS.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </InfoCard>
              <InfoCard title="Control plane" icon={Cpu}>
                <p>Works in the background. It is responsible for:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {CONTROL_PLANE_JOBS.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </InfoCard>
            </InfoCardGrid>
          </Section>

          <Section id="architecture" title="Architecture">
            <p>
              Four layers, bottom to top: <strong>applications</strong>, the <strong>service mesh clients (proxies)</strong>{" "}
              next to them, an <strong>aggregator per zone</strong>, and one <strong>controller</strong> that holds the
              global rate limits. Switch between the two paths:
            </p>
            <ControlPlaneTopology />
            <ul className="space-y-1.5">
              <li className="flex gap-2">
                <ArrowUp aria-hidden className="mt-1.5 size-4 shrink-0 text-flow-primary" />
                <span>
                  Only <strong>aggregated metrics</strong> travel upward.
                </span>
              </li>
              <li className="flex gap-2">
                <ArrowDown aria-hidden className="mt-1.5 size-4 shrink-0 text-flow-side" />
                <span>
                  <strong>Rate limit policies</strong> travel downward.
                </span>
              </li>
              <li className="flex gap-2">
                <House aria-hidden className="mt-1.5 size-4 shrink-0 text-flow-success" />
                <span>
                  <strong>Individual requests never leave the local machine</strong> to be rate limited.
                </span>
              </li>
            </ul>
          </Section>

          <Section id="components" title="The three components">
            <h3 className="pt-2 text-lg font-semibold">1. Service mesh client (proxy)</h3>
            <p>Every request passes through the service mesh. The proxy on each host has three jobs:</p>
            <ol className="list-decimal space-y-1 pl-5 marker:text-flow-primary">
              {PROXY_JOBS.map((j) => (
                <li key={j}>{j}</li>
              ))}
            </ol>
            <p>
              Say the pricing service calls the maps service at 100 requests/sec. The proxy doesn’t report each call; it
              periodically reports one number, <code>100 requests/sec</code>, to its zone aggregator. No per-request
              communication is required.
            </p>
            <FlowChain
              label="The pricing service calls the maps service at 100 requests per second"
              steps={[
                { label: "Pricing service", icon: Server },
                { label: "Maps service", detail: "100 requests/sec", icon: Server, tone: "primary" },
              ]}
            />

            <h3 className="pt-2 text-lg font-semibold">2. Zone aggregator</h3>
            <p>Each zone’s aggregator adds up the metrics from all of the zone’s hosts and forwards the total to the controller:</p>
            <RateSum rows={ZONE_A_HOSTS} total="Zone total" />

            <h3 className="pt-2 text-lg font-semibold">3. Global controller</h3>
            <p>
              The controller receives the traffic from every zone, adds it up, and from the configured limits computes
              the throttling policy needed:
            </p>
            <RateSum rows={ZONE_TOTALS} total="Total traffic" />
          </Section>

          <Section id="why-local-decisions" title="Why local decisions?">
            <p>
              Each proxy only observes its own traffic. Take 100 proxies, each receiving 10 requests/sec:
            </p>
            <div className="rounded-xl border p-4">
              <div aria-hidden className="grid grid-cols-20 gap-1">
                {Array.from({ length: 100 }, (_, i) => (
                  <span key={i} className="aspect-square rounded-[3px] bg-flow-primary/70" />
                ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                100 proxies × 10 requests/sec each = <strong className="text-foreground">1,000 requests/sec</strong>{" "}
                globally. Every square sees only its own 10.
              </p>
            </div>
            <p>
              No single proxy knows the global request rate. So the work is split: <strong>metrics are aggregated
              globally</strong>, and <strong>decisions are distributed back</strong> to the proxies.
            </p>
          </Section>

          <Section id="rate-limiting-policy" title="The policy is a drop percentage">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Instead of sending</p>
                <p className="font-mono text-sm line-through decoration-flow-failure/70">Allow only 100 requests/sec</p>
              </div>
              <div className="space-y-2 rounded-xl border border-flow-side/50 bg-flow-side/5 p-3">
                <p className="text-xs font-medium tracking-wide text-flow-side uppercase">The controller sends</p>
                <p className="font-mono text-sm">Drop 15% of requests</p>
              </div>
            </div>
            <p>
              Every proxy applies this policy <strong>independently</strong>.
            </p>
          </Section>

          <Section id="probabilistic-dropping" title="Probabilistic dropping">
            <p>The controller turns global traffic and capacity into a drop ratio:</p>
            <CodeBlock
              language="text"
              caption="Worked example"
              code={`
Capacity          1000 RPS
Incoming traffic  1200 RPS
Excess traffic     200 RPS

Required drop ratio = 200 / 1200 = 16.7%`}
            />
            <p>
              It sends <code>Drop Ratio = 16.7%</code>, and every proxy randomly rejects approximately 16.7% of its
              requests:
            </p>
            <FlowChain label="Of 100 incoming requests, 17 are rejected and 83 allowed" steps={DROP_EXAMPLE} />
            <p>
              Any one proxy in any one second is a little off, but across thousands of proxies the average converges
              very closely to the desired global rate. Move the sliders, then run more seconds and watch the average
              settle on the capacity:
            </p>
            <ProbabilisticDropSim />
          </Section>

          <Section id="why-probabilistic-dropping" title="Why probabilistic dropping?">
            <ul className="grid gap-2 sm:grid-cols-2">
              {WHY_PROBABILISTIC.map((text) => (
                <li key={text} className="flex items-start gap-2.5 rounded-lg border p-3 text-sm leading-6">
                  <CircleCheck aria-hidden className="mt-1 size-4 shrink-0 text-flow-success" />
                  {text}
                </li>
              ))}
            </ul>
            <p>Each request is processed independently.</p>
          </Section>

          <Section id="why-not-token-bucket" title="Why not a token bucket?">
            <p>
              A distributed token bucket needs every proxy to maintain the <strong>correct token refill rate</strong>.
              Whenever capacity changes:
            </p>
            <ul className="space-y-1.5">
              {TOKEN_BUCKET_SYNC.map((t) => (
                <li key={t} className="flex gap-2">
                  <X aria-hidden className="mt-1.5 size-4 shrink-0 text-flow-failure" />
                  {t}
                </li>
              ))}
            </ul>
            <p>Uber simplified the design by using a single policy instead of synchronizing token buckets:</p>
            <FlowChain label="A single policy: a drop percentage" steps={SINGLE_POLICY} />
          </Section>

          <Section id="request-flow" title="Request flow">
            <p>
              On the request path, the proxy reads the drop percentage it already holds, draws a random number, and
              rejects the request if the number is below the percentage. Step through it, or send more requests:
            </p>
            <RequestDecision />
            <p>
              The decision takes <strong>constant time, O(1)</strong>, and needs <strong>no network communication</strong>.
            </p>
          </Section>

          <Section id="metric-collection-flow" title="Metric collection flow">
            <p>Off the request path, metrics travel up and policies travel back down:</p>
            <FlowChain label="Metric collection flow" steps={METRIC_FLOW} />
            <p>
              Only metrics and policies are exchanged. <strong>Requests never take part in this communication</strong>.
              The “Metrics and policy” view of the architecture diagram above steps through the same loop.
            </p>
          </Section>

          <Section id="traffic-spikes" title="Handling traffic spikes">
            <p>
              Metrics are collected periodically, approximately <strong>every second</strong>. So when traffic jumps,
              the news has to make the whole round trip before anything changes:
            </p>
            <FlowChain label="How a traffic spike reaches the policy" steps={SPIKE_FLOW} />
            <p>
              The response to sudden traffic changes is <strong>not instantaneous</strong>: a small amount of excess
              traffic may pass before the updated policy has propagated.
            </p>
            <ControlLoopTimeline scenario="spike" />
            <p>
              That trade-off significantly reduces the system’s complexity while keeping its scalability excellent.
            </p>
          </Section>

          <Section id="failure-handling" title="Failure handling">
            <p>If the controller becomes unavailable:</p>
            <ul className="space-y-1.5">
              {FAILURE_BEHAVIOUR.map((t) => (
                <li key={t} className="flex gap-2">
                  <ChevronRight aria-hidden className="mt-1.5 size-4 shrink-0 text-flow-primary" />
                  {t}
                </li>
              ))}
            </ul>
            <ControlLoopTimeline scenario="controllerDown" />
            <Callout emphasis>
              Failing open keeps the rate limiter from becoming a single point of failure.
            </Callout>
          </Section>

          <Section id="automatic-configuration" title="Automatic configuration">
            <p>Initially, rate limits were configured by hand, per caller and target:</p>
            <CodeBlock language="yaml" caption="A manually configured limit" code={MANUAL_CONFIG} />
            <p>
              As systems evolve, manual configuration becomes difficult to maintain. So Uber introduced an{" "}
              <strong>automated configurator</strong> that:
            </p>
            <FlowChain label="What the automated configurator does" steps={CONFIGURATOR} />
            <p>This minimizes manual tuning.</p>
          </Section>

          <Section id="advantages-and-limitations" title="Advantages and limitations">
            <ProsCons
              prosLabel="Advantages"
              consLabel="Limitations"
              pros={<BulletList items={ADVANTAGES} />}
              cons={<BulletList items={LIMITATIONS} />}
            />
          </Section>
        </div>

        <Section id="comparison" title="Traditional Redis limiter or Uber’s architecture?">
          <p className="max-w-3xl">
            Side by side: a per-request lookup in Redis against a local decision with a control plane behind it. Ask
            these questions of your own system:
          </p>
          <DecisionTable options={[TRAD, UBER]} rows={ARCHITECTURE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="key-design-principle" title="Key design principle">
            <Callout emphasis>
              Separate the <strong>request path</strong> from the <strong>decision-making process</strong>.
            </Callout>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-medium tracking-wide text-flow-failure uppercase">Traditional approach</p>
                <FlowChain label="Traditional approach: request, Redis, decision, application" steps={TRADITIONAL_PATH} />
                <p className="text-sm text-muted-foreground">Every request depends on a centralized component.</p>
              </div>
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-medium tracking-wide text-flow-success uppercase">Uber’s approach</p>
                <FlowChain label="Uber’s approach: request, local decision, application" steps={UBER_REQUEST_PATH} />
                <p className="pt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">In the background</p>
                <FlowChain label="Uber’s background loop" steps={UBER_BACKGROUND} />
              </div>
            </div>
            <p>
              Requests stay fast because all the expensive computation happens <strong>asynchronously in the control
              plane</strong>.
            </p>
          </Section>

          <Section id="summary" title="Summary">
            <Takeaways items={SUMMARY} />
            <Callout tone="side">
              In practice, rate limiting usually runs at the <strong>reverse proxy</strong>, and depends on trusting the{" "}
              <code>X-Forwarded-For</code> header only when it comes from known proxies.
            </Callout>
          </Section>
        </div>
      </RateLimiterProvider>
    </ConceptPage>
  );
}
