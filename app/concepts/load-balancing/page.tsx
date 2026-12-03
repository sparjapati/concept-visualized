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
import { ConnectionBalance } from "@/components/sims/load-balancing/connection-balance";
import { LoadBalancerSim } from "@/components/sims/load-balancing/load-balancer-sim";
import { RemapOnRemoval } from "@/components/sims/load-balancing/remap-on-removal";
import { RestartRamp } from "@/components/sims/load-balancing/restart-ramp";
import { RetryBudget } from "@/components/sims/load-balancing/retry-budget";
import { StaleData } from "@/components/sims/load-balancing/stale-data";
import { LoadBalancerProvider, ShowMeButton } from "@/components/sims/load-balancing/store";
import { TwoChoices } from "@/components/sims/load-balancing/two-choices";
import { ZoneRouting } from "@/components/sims/load-balancing/zone-routing";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DEFAULTS,
  HASH_VARIANTS,
  LEAST_CONNECTIONS_CODE,
  MACHINERY,
  MISTAKES,
  P2C_CODE,
  P2C_ROWS,
  ROUND_ROBIN_CODE,
  SPECTRUM,
  SUPERMARKET_ANALOGY,
  SYMPTOMS,
  TAKEAWAYS,
  WEIGHTS_EXAMPLE,
} from "./content";

const SLUG = "load-balancing";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

/** The whole design space as one axis: more backend state on the left, none on the right. */
function Spectrum() {
  return (
    <figure className="rounded-xl border p-4">
      <div className="flex justify-between gap-3 text-xs font-medium">
        <span className="text-flow-success">← Better decisions (need backend state)</span>
        <span className="text-right text-flow-primary">Cheaper decisions (need nothing) →</span>
      </div>
      <div aria-hidden className="mt-2 h-1.5 rounded-full bg-gradient-to-r from-flow-success to-flow-primary" />
      {/* one column per algorithm under the bar from sm up; on a phone the names wrap as a row */}
      <ol
        aria-label="Algorithms from most information to least"
        className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 font-mono text-[11px] leading-4 sm:grid"
        style={{ gridTemplateColumns: `repeat(${SPECTRUM.length}, auto)` }}
      >
        {SPECTRUM.map((s, i) => (
          <li key={s} className={i === 0 ? "text-left" : i === SPECTRUM.length - 1 ? "text-right" : "text-center"}>
            {/* non-breaking hyphens: "least-conn" wraps between words, never at its hyphen */}
            {s.replaceAll("-", "\u2011")}
          </li>
        ))}
      </ol>
    </figure>
  );
}

export default function LoadBalancingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <LoadBalancerProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Any load balancer can spread traffic evenly. The hard part is spreading <em>work</em> evenly.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            Requests are not interchangeable, servers are not identical, and the balancer knows less than it thinks. Every
            algorithm here is a different bet about which of those three matters most.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <LoadBalancerSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-decides" title="What the algorithm actually decides">
              <p>
                For each incoming request or connection: <strong>which backend gets it?</strong> That single choice
                determines whether your fleet’s capacity is usable, or whether one node queues while its neighbours idle.
                This page is about <em>how</em> the balancer picks a backend, not where it sits in the network.
              </p>
              <p>The whole design space is one trade-off:</p>
              <Spectrum />
              <p>
                More information means better placement, but more state to gather, share and keep fresh. And{" "}
                <strong>stale state can be worse than no state</strong>, because it moves traffic confidently in the wrong
                direction.
              </p>
              <StaleData />
              <p>
                With live counts, least connections fills the gaps evenly. Decide the same burst on a snapshot and it sends{" "}
                <em>every</em> request to whichever backend looked emptiest when the snapshot was taken; random and P2C
                spread it even on the same stale data.
              </p>
              <Analogy items={SUPERMARKET_ANALOGY} />
              <p>
                The sim puts one balancer in front of four backends, each running two requests at a time (a box per
                worker, filling as the request progresses) and queueing the rest (grey dots). A request is about 400 ms
                of work, and a slow one, such as a report, about 5 s. The fleets give one backend 4× the workers (the big
                box), make one do everything at quarter speed (a noisy neighbour or GC storm), or make one pass its health
                check but fail every request at once. Pick an algorithm, a fleet and a request mix, then press Play; the
                buttons in each section below set it up for you.
              </p>
            </Section>

            <Section id="round-robin" title="1. Round robin">
              <p>Cycle through backends in order.</p>
              <CodeBlock language="kotlin" caption="Round robin" code={ROUND_ROBIN_CODE} />
              <p>
                <strong>Assumes:</strong> every request costs about the same, and every backend has about the same capacity.
              </p>
              <p>
                <strong>When it’s fine:</strong> stateless HTTP APIs with uniform, short handlers on identical instances.
                Genuinely the right default for a lot of services.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "round-robin" } }}>
                Show me: round robin, uniform requests, identical backends
              </ShowMeButton>
              <SubHeading>Where it breaks</SubHeading>
              <p>
                <strong>Variable request cost.</strong> A backend handed a slow report is still busy when its turn comes
                round again. Round robin counts <em>arrivals</em>, not <em>work in progress</em>, so it keeps feeding a
                saturated node while others idle.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", settings: { algorithm: "round-robin", mix: "some-slow" } }}>
                  Show me: round robin with some slow requests
                </ShowMeButton>
                <ShowMeButton action={{ type: "preset", settings: { algorithm: "least-connections", mix: "some-slow" } }}>
                  Same requests, least connections
                </ShowMeButton>
              </div>
              <p>
                Give each a minute or two. Round robin’s shares stay at exactly 25% each while queues build up behind the
                slow reports, and its p99 climbs; least connections’ shares drift as it steers round the busy backends, and
                its queues stay shorter.
              </p>
              <p>
                <strong>Long-lived connections.</strong> With WebSockets, gRPC streams or HTTP/2, “next connection” is
                balanced but connections persist for hours, so <em>connection</em> fairness says nothing about{" "}
                <em>request</em> fairness. HTTP/2 carries all of a client’s requests over one long-lived connection, which is
                why it forces per-request balancing at L7. This is the single most common load-balancing failure in modern
                stacks.
              </p>
              <ConnectionBalance />
              <p>
                <strong>Heterogeneous backends.</strong> A 4-core and a 16-core instance receive identical shares.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "round-robin", fleet: "big-box", ratePerSec: 12 } }}>
                Show me: round robin with one 4× bigger box
              </ShowMeButton>
              <p>
                <strong>Restarts.</strong> A just-started JVM with a cold JIT and empty caches gets a full share immediately
                (see{" "}
                <a href="#slow-start" className={link}>
                  slow start
                </a>{" "}
                below).
              </p>
            </Section>

            <Section id="weighted-round-robin" title="2. Weighted round robin">
              <p>Same rotation, biased by a configured weight.</p>
              <CodeBlock language="text" caption="Weights" code={WEIGHTS_EXAMPLE} />
              <p>
                <strong>Use it for:</strong> mixed instance sizes, and canary/blue-green traffic shifting.
              </p>
              <ShowMeButton
                action={{ type: "preset", settings: { algorithm: "weighted-round-robin", fleet: "big-box", ratePerSec: 12 } }}
              >
                Show me: the big box at weight 4
              </ShowMeButton>
              <p>
                The big box now takes 4 of every 7 requests, interleaved rather than four in a row, and the busiest
                readout drops back towards 1×.
              </p>
              <p>
                <strong>The catch:</strong> weights are <strong>static config describing a dynamic world</strong>. They
                encode what you believed about capacity at deploy time, and don’t notice a node that’s now slow because of
                a noisy neighbour or a GC storm. Weights are for deliberate, known asymmetry, not for adapting to load.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "weighted-round-robin", fleet: "slow-node" } }}>
                Show me: api-2 turns slow; its weight still says 1
              </ShowMeButton>
            </Section>

            <Section id="random" title="3. Random">
              <p>Pick uniformly at random.</p>
              <p>
                Better than its reputation: it needs no state, no shared counter and no coordination between multiple
                balancers, and with enough requests it converges to an even <em>count</em>. It’s the honest baseline.
              </p>
              <p>
                Its flaw is variance. With <code>n</code> requests into <code>n</code> backends, the busiest backend ends
                up with about <code>log n / log log n</code> requests rather than 1. Some node gets unlucky repeatedly, and
                you feel it in the tail latency.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "random", mix: "some-slow" } }}>
                Show me: random, with some slow requests
              </ShowMeButton>
            </Section>

            <Section id="least-connections" title="4. Least connections (least outstanding requests)">
              <p>Send to the backend with the fewest in-flight requests.</p>
              <CodeBlock language="kotlin" caption="Least connections" code={LEAST_CONNECTIONS_CODE} />
              <p>
                <strong>Why it’s the best general-purpose default:</strong> in-flight count is a <em>live measurement of
                busyness</em>, so it self-corrects for everything static config can’t predict: variable request cost, a
                slow node, a cold cache, a noisy neighbour. A backend stuck on slow work simply stops being chosen until it
                drains, with no configuration at all.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "least-connections", fleet: "slow-node" } }}>
                Show me: least connections routes round the slow node
              </ShowMeButton>
              <p>
                <strong>Weighted least connections</strong> divides in-flight count by weight, combining capacity knowledge
                with live load. A good default when instances genuinely differ.
              </p>
              <ShowMeButton
                action={{ type: "preset", settings: { algorithm: "least-connections", fleet: "big-box", ratePerSec: 12 } }}
              >
                Show me: weighted least connections with the big box
              </ShowMeButton>
              <SubHeading>Watch out for</SubHeading>
              <p>
                <strong>The empty-node stampede.</strong> A backend that just started (or just recovered) has zero
                in-flight requests and looks maximally attractive, so it receives traffic precisely when it’s least ready.
                Mitigate it with{" "}
                <a href="#slow-start" className={link}>
                  slow start
                </a>
                .
              </p>
              <p>
                <strong>Multiple balancers each seeing only their own connections.</strong> Four balancers each pick
                “their” least-loaded backend independently, and nothing guarantees the aggregate is balanced: each acts on
                a partial view, like the stale snapshot above. This is what makes P2C attractive.
              </p>
              <p>
                <strong>A hung backend can look idle</strong> if requests are failing fast rather than queueing. It holds
                nothing in flight, so least connections keeps choosing it. Pair it with outlier detection.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton
                  action={{ type: "preset", settings: { algorithm: "least-connections", fleet: "failing", ratePerSec: 10 } }}
                >
                  Show me: api-3 fails fast
                </ShowMeButton>
                <ShowMeButton
                  action={{
                    type: "preset",
                    settings: { algorithm: "least-connections", fleet: "failing", ratePerSec: 10, outlierDetection: true },
                  }}
                >
                  Same, with outlier detection
                </ShowMeButton>
              </div>
              <p>
                Without outlier detection, about half of all requests land on the failing node, twice round robin’s
                quarter. With it, three errors in a row eject api-3 for 10 s, and the errors drop to a trickle each time
                it’s let back in.
              </p>
            </Section>

            <Section id="least-response-time" title="5. Least response time / peak EWMA">
              <p>
                Choose using observed latency, not just count: usually an <strong>exponentially weighted moving average
                </strong> (EWMA) of recent response times, sometimes multiplied by in-flight count.
              </p>
              <p>
                <strong>Why it’s stronger:</strong> two backends with 5 in-flight requests each are not equivalent if one
                averages 10 ms and the other 400 ms. Latency captures <em>how well the backend is actually doing</em>,
                which count alone misses.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "least-time", fleet: "slow-node" } }}>
                Show me: peak EWMA with the slow node
              </ShowMeButton>
              <p>
                <strong>Why it’s not the automatic default:</strong> it’s a feedback loop, and feedback loops oscillate. A
                backend that looks fast attracts traffic, becomes slow, is avoided, becomes fast, attracts traffic again.
                Implementations damp this with decay windows and by weighting in-flight count alongside latency.
                Finagle’s and Linkerd’s <em>peak EWMA</em> is the well-known version: the sim’s takes the latest response
                time at once if it’s higher (the peak), and decays towards it if lower, and multiplies by in-flight count.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "least-time", mix: "some-slow" } }}>
                Show me: peak EWMA with some slow requests
              </ShowMeButton>
              <p>
                With mixed request costs, one slow report makes its backend look slow, so traffic swings away from it and
                piles onto the others; least connections, which only counts, ends up with the better tail here.
              </p>
            </Section>

            <Section id="power-of-two-choices" title="6. Power of two choices (P2C)">
              <p>
                Sample <strong>two</strong> backends at random; send to whichever has fewer in-flight requests.
              </p>
              <CodeBlock language="kotlin" caption="Power of two choices" code={P2C_CODE} />
              <p>
                This looks like a cheap hack and is actually a striking theoretical result (Azar et al., 1994; popularised
                by Mitzenmacher):
              </p>
              <DataTable columns={["Strategy", "Busiest backend ends up with"]} rows={P2C_ROWS} />
              <TwoChoices />
              <p>
                Going from one sample to two is an <strong>exponential</strong> improvement in the worst case. Going from
                two to three is a marginal one. Almost all the benefit of global knowledge arrives with the second sample.
              </p>
              <p>
                <strong>Why that matters practically:</strong> it needs no shared state and no global view, so it works
                when many balancers or many clients each decide independently, exactly the regime where least connections
                misbehaves. It’s the default in <strong>Envoy</strong> and Finagle, and the standard choice for service
                meshes and client-side balancing.
              </p>
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "p2c", mix: "some-slow" } }}>
                Show me: P2C with some slow requests
              </ShowMeButton>
              <p>The last-decision line names the two backends it sampled and their in-flight counts.</p>
            </Section>

            <Section id="hash-based" title="7. Hash-based: IP hash, ring hash, Maglev">
              <p>Pick the backend by hashing something about the request: client IP, a header, a cookie, a URL path.</p>
              <p>
                <strong>The purpose is affinity, not balance.</strong> You accept unevenness in exchange for “the same key
                always goes to the same backend”, which buys you:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Cache locality.</strong> A CDN or cache tier where each key lands on one node keeps hit rates
                    high; spreading a key over 10 nodes multiplies your cache footprint by 10.
                  </>,
                  <>
                    <strong>Session stickiness</strong> for a stateful app.
                  </>,
                ]}
              />
              <ShowMeButton action={{ type: "preset", settings: { algorithm: "ring-hash" } }}>
                Show me: ring hash on 20 clients
              </ShowMeButton>
              <p>
                Each of the sim’s 20 clients always lands on the same backend, and the shares come out uneven, because
                they follow which keys hash where, not how busy anyone is.
              </p>
              <DataTable columns={["Variant", "Notes"]} rows={HASH_VARIANTS} />
              <RemapOnRemoval />
              <p>
                <strong>The weakness to remember:</strong> hashing balances <em>keys</em>, not <em>load</em>. One hot key
                still lands on one backend, and no hash function can split it.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton action={{ type: "preset", settings: { algorithm: "ring-hash", mix: "hot-client", ratePerSec: 8 } }}>
                  Show me: one client sends half the traffic
                </ShowMeButton>
                <ShowMeButton
                  action={{ type: "preset", settings: { algorithm: "least-connections", mix: "hot-client", ratePerSec: 8 } }}
                >
                  Same traffic, least connections
                </ShowMeButton>
              </div>
              <p>
                Ring hash sends the hot client’s half of the traffic to one backend, whose queue grows without end while
                the others idle; least connections spreads it across all four. Splitting one hot key takes something other
                than a better hash, such as key salting.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="locality" title="8. Locality- and priority-aware routing">
            <p>
              Orthogonal to all of the above, and it usually matters more than the algorithm choice:{" "}
              <strong>prefer backends in the caller’s own zone</strong>, falling back to other zones only when local
              capacity is unhealthy or insufficient.
            </p>
            <p>
              Two reasons, both concrete: a cross-AZ round trip adds ~1–2 ms to <em>every</em> request, and cross-AZ
              traffic is <strong>billed</strong>. Envoy calls this zone-aware routing; Kubernetes exposes it as
              topology-aware hints.
            </p>
            <p>
              The trap is over-restricting: if the local zone has 2 of 10 replicas and takes 50% of the traffic, you’ve
              built a hot spot on purpose. Locality preference needs a capacity-aware spill-over rule, not a hard pin.
            </p>
            <ZoneRouting />
          </Section>

          <Section id="supporting-machinery" title="The supporting machinery (as important as the algorithm)">
            <p>An algorithm alone doesn’t give you good balancing:</p>
            <DataTable columns={["Mechanism", "What it does"]} rows={MACHINERY} />
            <p>
              Outlier detection catches more than errors. The sim also ejects a backend whose response times run far above
              its peers’, even though it never fails a request:
            </p>
            <ShowMeButton
              action={{ type: "preset", settings: { algorithm: "round-robin", fleet: "slow-node", outlierDetection: true } }}
            >
              Show me: round robin with the slow node, outlier detection on
            </ShowMeButton>

            <SubHeading>
              <span id="slow-start" className="scroll-mt-20">
                Slow start
              </span>
            </SubHeading>
            <p>
              A just-restarted backend is cold, and with least connections it’s also empty, so it looks idle. Without
              slow start it gets traffic from its very first second, while it still runs at a fraction of its speed, so
              those requests are the slowest in the fleet. With slow start its weight ramps up over ~30 s instead:
            </p>
            <RestartRamp />

            <SubHeading>Retry budgets deserve emphasis</SubHeading>
            <p>
              Retrying on failure is how a load balancer papers over a bad backend, and also how a struggling fleet gets 3×
              its normal traffic at its worst moment. Cap retries as a percentage of total traffic, never as a fixed
              per-request count alone.
            </p>
            <RetryBudget />
          </Section>

          <Section id="real-world-defaults" title="Real-world defaults">
            <DataTable columns={["System", "Default", "Also available"]} rows={DEFAULTS} />
            <p>
              Notice the split: <strong>general-purpose proxies default to round robin</strong> (safe, predictable, no
              state), while <strong>service meshes default to P2C</strong> (they expect variable request cost and many
              independent deciders).
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Which algorithm for this traffic?</SubHeading>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl space-y-4">
            <SubHeading>Which extra mechanism do I need?</SubHeading>
            <DataTable columns={["Symptom", "Mechanism"]} rows={SYMPTOMS} />
            <Callout emphasis>
              Round robin for uniform short requests; least connections or P2C for anything with variable cost or
              long-lived connections; hashing only when you need affinity. And pair whichever you choose with slow start,
              draining and outlier detection, which affect real-world balance more than the algorithm does.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="common-mistakes" title="Common mistakes">
            <PitfallList items={MISTAKES} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
            <Callout tone="side">
              To tell whether balancing is actually working, watch the percentiles: bad balancing shows up as a rising p99
              with a flat p50. And an unbudgeted retry storm is one way a struggling fleet becomes a{" "}
              <Link href="/concepts/thundering-herd/" className={link}>
                thundering herd
              </Link>
              .
            </Callout>
          </Section>
        </div>
      </LoadBalancerProvider>
    </ConceptPage>
  );
}
