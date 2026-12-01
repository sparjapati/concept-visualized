import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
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
  ALGORITHMS,
  ALGORITHM_ROWS,
  FIXED_WINDOW_ANALOGY,
  GOALS,
  HOP_COSTS,
  REDIS_FLOW,
  REDIS_OPERATIONS,
  TOKEN_BUCKET_ANALOGY,
  WITHOUT_HOP,
  WITH_REDIS_HOP,
} from "./content";

const SLUG = "rate-limiters";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const WINDOW_S = WINDOW_MS / 1000;

/** A one-line strength and weakness of an algorithm. */
function ProsCons({ pros, cons }: { pros: React.ReactNode; cons: React.ReactNode }) {
  return (
    <dl className="grid gap-3 text-sm leading-6 sm:grid-cols-2">
      <div className="rounded-xl border border-l-4 border-l-flow-success p-3">
        <dt className="font-medium text-flow-success">Pros</dt>
        <dd className="text-muted-foreground">{pros}</dd>
      </div>
      <div className="rounded-xl border border-l-4 border-l-flow-failure p-3">
        <dt className="font-medium text-flow-failure">Cons</dt>
        <dd className="text-muted-foreground">{cons}</dd>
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
                the problems a Redis check on every request runs into.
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
                cons="In a distributed setting, every node needs the same up-to-date token count and refill rate: exactly the synchronization problem Uber’s control-plane design is built to avoid."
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
            and applies it probabilistically, trading exact per-client fairness for near-zero synchronization cost at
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
        </div>
      </RateLimiterProvider>
    </ConceptPage>
  );
}
