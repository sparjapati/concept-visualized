import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { Amplification } from "@/components/sims/retries/amplification";
import { BackoffWindows } from "@/components/sims/retries/backoff-windows";
import { RetryBudget } from "@/components/sims/retries/retry-budget";
import { RetrySim } from "@/components/sims/retries/retry-sim";
import { RetryProvider, ShowMeRetry } from "@/components/sims/retries/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Strategy } from "@/lib/sim/retries";
import {
  CHAIN_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ERROR_ROWS,
  FULL_JITTER_CODE,
  LIMITS_ROWS,
  PITFALLS,
  QUOTA_ROWS,
  RESILIENCE4J_CODE,
  RETRY_AFTER_CODE,
  RETRY_AFTER_EXAMPLE,
  RETRY_ANALOGY,
  TAKEAWAYS,
} from "./content";

const SLUG = "retries-backoff-jitter";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ s, children }: { s: Strategy; children: React.ReactNode }) {
  return <ShowMeRetry action={{ type: "setVariant", variant: s, play: true }}>{children}</ShowMeRetry>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function RetriesBackoffJitterPage() {
  return (
    <ConceptPage slug={SLUG}>
      <RetryProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RetrySim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What a retry is for">
              <p>
                Most failures between services are <strong>transient</strong>: a dropped connection, a pod restarting during a
                deploy, a server briefly over capacity. Sending the same request again a moment later usually works, so clients
                retry. Done carelessly, though, retries turn a short blip into a long outage: every client that failed comes
                back, adding its retries on top of the normal traffic, at exactly the moment the server is weakest.
              </p>
              <p>
                Three questions decide whether retrying helps or hurts: <strong>how long to wait</strong> before each try
                (backoff), <strong>whether clients wait the same time</strong> (jitter), and <strong>how much retrying</strong> is
                allowed in total (attempt limits and retry budgets).
              </p>
              <Analogy items={RETRY_ANALOGY} />
            </Section>

            <Section id="the-chain" title="From no retry to jitter">
              <p>
                The sim gives every strategy the same situation: 100 clients each make one call just as the server goes down
                for 4 seconds. When it comes back it can serve 40 calls a second and rejects the rest with a 503. Each step
                below fixed the step before it, and brought a problem of its own.
              </p>

              <SubHeading>1. No retry</SubHeading>
              <Show s="none">Show me: no retry</Show>
              <p>
                <strong>Its limitation:</strong> every caller sees the error, even though the server is fine again four seconds
                later. A 4-second blip becomes 100 failed requests.
              </p>

              <SubHeading>2. Immediate retry</SubHeading>
              <Show s="immediate">Show me: immediate retry</Show>
              <p>
                Retrying straight away rescues a request that hit one bad connection. Against an outage it’s the worst choice:
                each client fires all 8 attempts in about a second, the server gets 800 calls while it’s down, and every
                client has given up before it recovers. <strong>Its limitation:</strong> no time passes between tries, so the
                retries add load without giving the server time to recover.
              </p>

              <SubHeading>3. Fixed delay</SubHeading>
              <Show s="fixed">Show me: a fixed 1 s delay</Show>
              <p>
                Waiting a second between tries lets the clients outlast the outage. But they all failed together, so they all
                come back together: each wave is all of the remaining clients inside a fraction of a second, the server can
                serve only a few of them, and the rest fail and return in the next wave. Only 32 of 100 get through.{" "}
                <strong>Its limitation:</strong> the delay never grows, so a longer outage burns every attempt, and the waves
                stay just as bunched.
              </p>

              <SubHeading>4. Exponential backoff, with a cap</SubHeading>
              <Show s="exponential">Show me: exponential backoff</Show>
              <p>
                Doubling the wait after each failure (0.5, 1, 2, 4, 8 s) means a client tries often while the problem might be
                a blip and backs off when it isn’t. The <strong>cap</strong> stops the wait growing to minutes; without it the
                tenth retry would wait over four minutes. Fewer calls are wasted during the outage, but look at the client rows
                under the chart: every row has its dots in the same columns.
              </p>
              <Callout emphasis>
                Backoff without jitter keeps clients in lockstep. Everyone doubles from the same starting point, so the retry
                spikes stay synchronised; they just get further apart.
              </Callout>
              <p>
                Here only 24 of 100 clients get through, the last after 24 seconds. <strong>Its limitation:</strong> it changes
                how often clients retry, not whether they retry together.
              </p>

              <SubHeading>5. Jitter: full, equal and decorrelated</SubHeading>
              <p>
                Jitter makes each client wait a <strong>random</strong> part of its backoff, so the waves smear into a flow the
                server can absorb. Marc Brooker’s AWS Architecture Blog post <em>Exponential Backoff And Jitter</em> compares three
                ways to do it; these are the formulas from its simulator code (n counts retries from 0):
              </p>
              <CodeBlock language="text" caption="Capped exponential backoff and three kinds of jitter" code={CHAIN_CODE} />
              <Row>
                <Show s="full-jitter">Show me: full jitter</Show>
                <Show s="equal-jitter">Equal jitter</Show>
                <Show s="decorrelated">Decorrelated jitter</Show>
              </Row>
              <p>
                All three serve all 100 clients. Once the server is back, their load stays at or near its capacity line,
                where fixed delay and plain exponential backoff spiked to over four times it. (Full jitter’s tallest bar comes
                during the outage, while its windows are still short; the “peak after up” figure is the one that matters.) In
                the post’s simulation, with 100 clients contending to update one database row, no-jitter exponential backoff
                was the clear loser on both calls and time. Full and equal jitter made about the same number of calls,
                decorrelated more; equal jitter took the longest; full jitter used the least work but slightly more time than
                decorrelated. This sim’s setup is different, so its numbers differ; the shape, spikes against a spread, is the
                same.
              </p>
              <p>
                <strong>The cost of jitter:</strong> a client may now retry sooner or later than it would have, so a single
                request’s latency is less predictable, and with full jitter an occasional very short wait. Equal jitter exists
                for those who want a guaranteed minimum wait.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="jitter-windows" title="What each kind of jitter does to the wait">
            <BackoffWindows />
            <p>
              Without jitter, the wait for each retry is a single point that every client shares. <strong>Full jitter</strong>{" "}
              spreads it across the whole window, the widest spread and the one the AWS SDKs use.{" "}
              <strong>Equal jitter</strong> keeps the bottom half fixed, so it never waits less than half the backoff, but
              spreads clients over only half the window. <strong>Decorrelated jitter</strong> has no fixed windows: each wait is
              random between the base and three times the previous wait, so its sequence wanders up rather than doubling.
            </p>
          </Section>

          <Section id="limits" title="Max attempts, caps and deadlines">
            <p>
              Every retry policy needs three limits: a <strong>cap</strong> on a single wait, a <strong>maximum number of
              attempts</strong> (most libraries count the first call as attempt 1), and an <strong>overall deadline</strong> so
              retries stop once the caller has given up anyway. Defaults from real libraries:
            </p>
            <DataTable columns={["", "Max attempts (default)", "Backoff", "Bound on total retrying"]} rows={LIMITS_ROWS} />
            <p>
              The AWS SDK row describes the retry behaviour AWS announced in May 2026 as opt-in, which became the default for
              most SDKs and tools on 10 November 2026 (the exact release differs per SDK, so an older pinned SDK version still
              behaves the old way). Before it, base delays varied by SDK, and several SDKs defaulted to legacy mode. Note that
              gRPC jitters by ±20% around the computed backoff rather than from zero, and Resilience4j’s randomised interval
              is ±a factor around it too: both soften lockstep less than full jitter does.
            </p>
          </Section>

          <Section id="retry-budgets" title="Retry budgets and retry quotas">
            <p>
              Attempt limits bound one request. They don’t bound the total: if a dependency is hard down, every request makes
              all its attempts, and a 3-attempt policy triples the load on a service that is already failing. A{" "}
              <strong>retry budget</strong> caps retries as a share of all traffic instead.
            </p>
            <RetryBudget />
            <p>
              The Google SRE book (<em>Handling Overload</em>) uses both: at most three attempts per request, and a per-client
              budget that allows a retry only while retries are under 10% of requests. Without the budget, a failing backend
              sees just under 3× its load; with it, about 1.1×. The <em>Addressing Cascading Failures</em> chapter also suggests
              a server-wide budget, for example only 60 retries a minute per process.
            </p>
            <SubHeading>Token buckets for retries</SubHeading>
            <p>
              The common implementation is a token bucket that only retries spend. While calls succeed it stays full and changes
              nothing; during an outage it empties and the client fails fast instead of piling on.
            </p>
            <DataTable columns={["", "Bucket", "Spent by", "Refilled by", "Stops retrying"]} rows={QUOTA_ROWS} />
            <p>
              The AWS Builders’ Library article <em>Timeouts, retries, and backoff with jitter</em> notes that this was added to
              the AWS SDK in 2016. The same idea sits behind a load balancer’s{" "}
              <Link href="/concepts/load-balancing/#supporting-machinery" className={link}>
                retry budget
              </Link>
              .
            </p>
          </Section>

          <Section id="amplification" title="Retry amplification across layers">
            <p>
              In a call chain, if every layer retries on its own, the attempts <strong>multiply</strong>. The browser retries the
              API gateway, which retries the order service, which retries the database: one user action becomes many database
              calls, all while the database is the thing that’s failing.
            </p>
            <Amplification />
            <p>
              Three layers making 3 attempts each send 3 × 3 × 3 = <strong>27 calls</strong> to the bottom service. The Google
              SRE book’s example is 4 attempts at 3 layers, 64 calls; the AWS Builders’ Library cites 243× for a five-deep stack.
              The fixes: retry at <strong>one layer</strong> (the SRE book: only the layer immediately above the one rejecting),
              and have lower layers return an explicit “overloaded; don’t retry” error so the layers above don’t try again.
            </p>
          </Section>

          <Section id="what-to-retry" title="Which errors are safe to retry">
            <DataTable columns={["Error", "Retry?", "Why"]} rows={ERROR_ROWS} />
            <p>
              The AWS SDKs classify errors the same way: transient (timeouts, connection failures, 500/502/503/504) retried with a
              short base delay, throttling (429 and throttling error codes) retried with a longer one, and everything else
              returned at once. Some 400-class responses can be transient (the AWS SDK docs give a 400 carrying <code>RequestTimeout</code> as an
              example), so
              classify by the error code where the API gives one, not only by status.
            </p>
          </Section>

          <Section id="retry-after" title="Honouring Retry-After">
            <p>
              When the server knows how long to wait, it says so. RFC 9110 defines <code>Retry-After</code>: with a 503 it says
              how long the service is expected to be unavailable, with a 3xx the minimum wait before following the redirect. Its
              value is either a number of seconds or an HTTP date. RFC 6585 lets a 429 Too Many Requests carry it too.
            </p>
            <CodeBlock language="http" caption="Response excerpts: the two Retry-After forms" code={RETRY_AFTER_EXAMPLE} />
            <CodeBlock language="kotlin" caption="Reading a Retry-After value" code={RETRY_AFTER_CODE} />
            <p>
              Use the server’s wait when it’s given, still bounded by your own cap and deadline. The AWS SDKs do this with
              their <code>x-amz-retry-after</code> header, keeping it between the computed backoff and that backoff plus 5 s,
              and don’t add jitter, since the service is expected to have jittered it. gRPC’s equivalent is the{" "}
              <code>grpc-retry-pushback-ms</code> metadata key; a negative or unreadable value means don’t retry at all.
            </p>
          </Section>

          <Section id="idempotency" title="Retries need idempotency">
            <p>
              A timeout doesn’t tell you whether the server did the work. If it did, the retry does it again. RFC 9110 calls a
              method <strong>idempotent</strong> when repeating it has the same intended effect as sending it once: PUT, DELETE
              and the safe methods (GET, HEAD, OPTIONS, TRACE). It says a client should not automatically retry a non-idempotent
              request unless it knows the request is in fact idempotent or that the original was never applied.
            </p>
            <p>
              So a retried POST needs something that makes it idempotent, usually an idempotency key the server uses to return
              the first result instead of doing the work twice. That’s the{" "}
              <Link href="/concepts/idempotency/" className={link}>
                idempotency
              </Link>{" "}
              page.
            </p>
          </Section>

          <Section id="circuit-breaker" title="When to stop retrying: circuit breakers">
            <p>
              Retries are for a brief blip. When a dependency keeps failing, each retry is wasted work that holds a thread and
              adds load to something already down. A{" "}
              <Link href="/concepts/circuit-breaker/" className={link}>
                circuit breaker
              </Link>{" "}
              watches the failure rate, stops calling the dependency altogether (failing fast) once it’s too high, and sends an
              occasional probe until it recovers. Use both: retries inside, a breaker around them.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: retry, wait as told, or stop">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="Code">
            <SubHeading>Backoff with full jitter, by hand</SubHeading>
            <CodeBlock language="kotlin" caption="Capped exponential backoff with full jitter, in a coroutine" code={FULL_JITTER_CODE} />
            <SubHeading>Resilience4j Retry</SubHeading>
            <p>
              Resilience4j’s defaults are 3 attempts and a fixed 500 ms wait: no backoff and no jitter. Set an{" "}
              <code>IntervalFunction</code> to get both. <code>ofExponentialRandomBackoff</code> grows the interval by the
              multiplier, randomises it by ± the randomization factor, then caps it at the max interval.
            </p>
            <CodeBlock language="kotlin" caption="Exponential backoff with ±50% jitter (Resilience4j 2.x)" code={RESILIENCE4J_CODE} />
          </Section>

          <Section id="common-mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </RetryProvider>
    </ConceptPage>
  );
}
