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
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { BreakerSim } from "@/components/sims/circuit-breaker/breaker-sim";
import { BreakerProvider, ShowMeBreaker } from "@/components/sims/circuit-breaker/store";
import type { BreakerDemo } from "@/components/sims/circuit-breaker/state";
import { WindowCalculator } from "@/components/sims/circuit-breaker/window-calculator";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  BREAKER_ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DECORATORS_CODE,
  DEFAULT_ROWS,
  EXCEPTION_ROWS,
  FALLBACK_BAD,
  FALLBACK_GOOD,
  KOTLIN_CONFIG,
  MESH_ROWS,
  ORDER_YAML,
  PARTNERS,
  PITFALLS,
  SPECIAL_STATES,
  SPRING_CODE,
  SPRING_ORDER,
  STATE_TERMS,
  TAKEAWAYS,
  WINDOW_DECIDE_ROWS,
  WINDOW_OPTIONS,
  WINDOW_ROWS,
  YAML_FRAGMENT,
} from "./content";

const SLUG = "circuit-breaker";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ demo, children }: { demo: BreakerDemo; children: React.ReactNode }) {
  return <ShowMeBreaker action={{ type: "demo", demo }}>{children}</ShowMeBreaker>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function CircuitBreakerPage() {
  return (
    <ConceptPage slug={SLUG}>
      <BreakerProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <BreakerSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What it is">
              <p>
                A <strong>circuit breaker</strong> sits between a caller and one dependency it calls over the network. It watches the
                results of recent calls, and when too many fail or are too slow it <strong>trips</strong>: for a while, calls are
                refused immediately without being sent, and the caller answers with a fallback instead. After a wait it lets a few
                trial calls through; if they work, normal traffic resumes.
              </p>
              <p>
                Martin Fowler’s{" "}
                <a href="https://martinfowler.com/bliki/CircuitBreaker.html" {...ext}>
                  CircuitBreaker
                </a>{" "}
                article (2014) credits Michael Nygard’s book <em>Release It!</em> with popularising the pattern; the book presents it
                as a stability pattern and opens with the household breaker. In the JVM world the usual implementation today is{" "}
                <a href="https://resilience4j.readme.io/docs/circuitbreaker" {...ext}>
                  Resilience4j
                </a>
                , and this page uses its exact rules (version 2.4.0, the latest release).
              </p>
              <Analogy items={BREAKER_ANALOGY} />
            </Section>

            <Section id="before-the-breaker" title="Before the breaker: retries and timeouts alone">
              <p>
                The usual first defence against a flaky dependency is a timeout plus a few{" "}
                <Link href="/concepts/retries-backoff-jitter/" className={link}>
                  retries with backoff
                </Link>
                . That’s the right tool for blips, but it assumes the next attempt will probably work. When a dependency is down or
                badly degraded for minutes, it breaks in two ways:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It keeps sending traffic to something that can’t answer.</strong> Every request still goes out, and
                    retries multiply it, while the dependency is trying to recover.
                  </>,
                  <>
                    <strong>Every waiting call holds the caller’s resources.</strong> A request thread or pooled connection is stuck
                    until the timeout fires. Once they’re all stuck, the caller can’t serve <em>anything</em>, including requests
                    that never needed that dependency: the failure has cascaded one level up.
                  </>,
                ]}
              />
              <p>
                Turn the breaker off in the sim and make the dependency slow: each call holds one of the six threads for 2.5 s, calls
                arrive faster than threads come free, and new requests start failing with no thread to run on.
              </p>
              <Row>
                <Show demo={{ mode: "slow", breakerOn: false }}>Show me: slow dependency, no breaker</Show>
                <Show demo={{ mode: "down", breakerOn: false }}>Down, no breaker</Show>
              </Row>
              <p>
                With the dependency down, nothing runs out here (errors come back in 100 ms), but every call still reaches it and
                fails. Now run both again with the breaker on:
              </p>
              <Row>
                <Show demo={{ mode: "slow", breakerOn: true }}>Show me: slow, with a breaker</Show>
                <Show demo={{ mode: "down", breakerOn: true }}>Down, with a breaker</Show>
              </Row>
              <p>
                After five recorded calls the rate crosses 50% and the breaker opens. From then on calls fail fast (hollow circles):
                they never reach the dependency and hold no thread, and the caller can answer them from a fallback. The dependency
                gets only a few trial calls every five seconds.
              </p>
            </Section>

            <Section id="states" title="The three states">
              <TermList items={STATE_TERMS} />
              <p>Break the dependency, then let it recover while the breaker is open, and watch the trial calls close it:</p>
              <Row>
                <Show demo={{ mode: "down", breakerOn: true, prerunMs: 3 * 1000, thenMode: "healthy" }}>Show me: recovery</Show>
                <Show demo={{ mode: "flaky", breakerOn: true }}>Flaky, under threshold</Show>
              </Row>
              <p>
                The flaky dependency fails one call in three. That 33% stays under the 50% threshold, so the breaker stays closed and
                lets the errors through: a breaker is for a dependency that is mostly failing, not for the odd error (that’s what a
                retry is for).
              </p>
              <SubHeading>Two settings that change the transitions</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <code>automaticTransitionFromOpenToHalfOpenEnabled</code> (default <code>false</code>): with it off, OPEN only
                    becomes HALF_OPEN when a call arrives after the wait, as in the sim. With it on, a background thread moves it on
                    time, even with no traffic.
                  </>,
                  <>
                    <code>maxWaitDurationInHalfOpenState</code> (default <code>0</code>): 0 means HALF_OPEN waits however long the
                    trial calls take. A positive value caps it, after which the breaker goes back to OPEN.
                  </>,
                ]}
              />
              <SubHeading>Three more states, for operators</SubHeading>
              <DataTable columns={["State", "Calls", "Recording"]} rows={SPECIAL_STATES} />
              <p>
                They don’t move on their own: you leave them with an explicit transition or a reset. <code>FORCED_OPEN</code> is the
                manual “stop calling it now” switch; <code>METRICS_ONLY</code> lets you watch what a breaker <em>would</em> do
                before you let it reject anything.
              </p>
            </Section>

            <Section id="slow-calls" title="Slow calls count too">
              <p>
                A dependency doesn’t have to throw to hurt you. One that answers correctly in eight seconds ties up threads just as
                well as one that times out. Resilience4j marks a call as <strong>slow</strong> when it takes longer than{" "}
                <code>slowCallDurationThreshold</code>, and opens when the share of slow calls is at or over{" "}
                <code>slowCallRateThreshold</code>, even if every one of them succeeded. A call that is slow <em>and</em> fails
                counts in both rates.
              </p>
              <Show demo={{ mode: "slow", breakerOn: true }}>Show me: slow but never failing</Show>
              <Callout tone="side">
                The defaults make this almost inert: a call must take over <strong>60 s</strong> to be slow, and{" "}
                <strong>100%</strong> of the window must be slow to trip. If latency matters to you, set both, against your
                dependency’s real percentiles (see{" "}
                <Link href="/concepts/latency-percentiles/" className={link}>
                  latency percentiles
                </Link>
                ).
              </Callout>
            </Section>

            <Section id="windows" title="Count-based vs time-based windows">
              <p>
                The rates are worked out over a sliding window of recent results, and there are two kinds. Both are updated as each
                call is recorded, so a rate check doesn’t rescan history.
              </p>
              <DataTable columns={["", "Count-based (last N calls)", "Time-based (last N seconds)"]} rows={WINDOW_ROWS} />
              <Show demo={{ mode: "down", breakerOn: true, window: "TIME_BASED" }}>Show me: a time-based window</Show>
              <SubHeading>The minimum number of calls</SubHeading>
              <p>
                A rate over two calls means very little. Until the window holds <code>minimumNumberOfCalls</code>, no rate is
                calculated and the breaker can’t open, even if every call so far failed. Fill in a window below and move the minimum:
              </p>
              <WindowCalculator />
              <p>
                With no minimum, one failure in two calls is 50% and opens the breaker: that’s a false trip, and it rejects calls for
                the whole wait. It’s mostly a low-traffic problem: a busy service fills its window in a second, a quiet one may never
                reach the minimum at all.
              </p>
            </Section>

            <Section id="costs" title="What the breaker costs">
              <ProsCons
                prosLabel="What it fixes"
                consLabel="What it costs"
                pros={
                  <BulletList
                    spacing="tight"
                    items={[
                      "Failing calls stop holding threads and connections",
                      "The struggling dependency gets breathing room to recover",
                      "Users get a fast fallback instead of a slow error",
                      "It closes itself once trial calls succeed",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "While open, every call is rejected, including ones that would have worked",
                      "Thresholds, window and wait need tuning per dependency",
                      "False trips at low traffic; no trip at all if the minimum is never reached",
                      "Another state machine to monitor and test",
                    ]}
                  />
                }
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="defaults" title="Resilience4j’s defaults">
            <p>
              Checked against <code>CircuitBreakerConfig</code>’s <code>DEFAULT_</code> constants on GitHub. The sim uses much smaller
              numbers so you can watch it happen; they are illustrative, not recommendations.
            </p>
            <DataTable columns={["Property", "Default", "This page’s sim"]} rows={DEFAULT_ROWS} />
            <p>
              Every rate comparison is “equal or greater”: a 50% failure rate with a 50% threshold opens the breaker. A call exactly
              at the slow-call duration is not slow; it has to be longer.
            </p>
          </Section>

          <Section id="exceptions" title="Which exceptions count as failures">
            <p>
              Not every exception means the dependency is unhealthy. A validation error or a “not found” caused by the caller’s input
              says nothing about the dependency, and counting it lets bad input open the breaker for everyone. Resilience4j decides
              per exception:
            </p>
            <DataTable columns={["Configuration", "What happens", "Exception"]} rows={EXCEPTION_ROWS} />
            <p>
              For finer rules there are predicates: <code>recordException</code> and <code>ignoreException</code> take a function of
              the exception, and <code>recordResult</code> can mark a returned value (say, a response with status 503) as a failure
              without any exception.
            </p>
          </Section>

          <Section id="fallbacks" title="Fallbacks: what to answer instead">
            <p>
              Failing fast only helps if the caller has something useful to do with the failure. When the breaker refuses a call,
              Resilience4j throws <code>CallNotPermittedException</code>; the fallback is whatever you return instead.
            </p>
            <ProsCons prosLabel="Good fallbacks" consLabel="Bad fallbacks" pros={<BulletList spacing="tight" items={FALLBACK_GOOD} />} cons={<BulletList spacing="tight" items={FALLBACK_BAD} />} />
            <p>
              If there’s no honest fallback, failing fast with a clear error is still better than a slow one: the user finds out in
              milliseconds, and no thread was held.
            </p>
          </Section>

          <Section id="where-it-lives" title="Where the breaker lives">
            <p>
              <strong>One breaker per dependency</strong>, and per endpoint or shard where those fail independently. With
              Resilience4j each breaker is an object in the caller’s memory, so every instance of the caller keeps its own state: ten
              replicas trip independently, each on its own traffic.
            </p>
            <p>
              A service mesh can do some of this outside your code, but the names are misleading. In Envoy,{" "}
              <a href="https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/circuit_breaking" {...ext}>
                “circuit breaking”
              </a>{" "}
              is a set of limits (connections, pending requests, requests, active retries, connection pools; enabled by default with
              modest values such as 1024 connections per cluster) and looks at no error rates at all. The part that reacts to errors
              is{" "}
              <a href="https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/outlier" {...ext}>
                outlier detection
              </a>
              , which ejects a misbehaving host from load balancing and brings it back automatically after an ejection time that
              grows each time it is ejected again.
            </p>
            <DataTable columns={["", "Scope", "Reacts to", "Fallback?"]} rows={MESH_ROWS} />
            <p>
              So the mesh behaves like a per-host breaker plus a{" "}
              <Link href="/concepts/load-balancing/" className={link}>
                load balancer
              </Link>{" "}
              that skips the bad host, with no code changes and in any language. It can’t answer with a cached price, though, and it
              can’t tell a validation error from an outage. Many systems use both.
            </p>
          </Section>

          <Section id="combining" title="Combining it with Retry, TimeLimiter and Bulkhead">
            <TermList items={PARTNERS} />
            <SubHeading>The order matters</SubHeading>
            <p>
              The{" "}
              <a href="https://resilience4j.readme.io/docs/getting-started-3" {...ext}>
                Spring Boot starter
              </a>{" "}
              (<code>resilience4j-spring-boot3</code>, and <code>resilience4j-spring-boot4</code> since 2.4.0) applies the
              annotations in a fixed order, outermost first:
            </p>
            <FlowChain steps={SPRING_ORDER} label="Resilience4j's default aspect order, outermost first" />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>TimeLimiter inside the breaker</strong>: a timeout becomes a recorded failure, so a hanging dependency
                  trips it.
                </>,
                <>
                  <strong>Bulkhead innermost</strong>: it caps concurrent calls to the dependency itself.
                </>,
                <>
                  <strong>Retry outermost</strong>: each attempt goes through the breaker and is recorded separately, and once the
                  breaker is open an attempt is refused in microseconds. That’s why Retry must not retry{" "}
                  <code>CallNotPermittedException</code>, as Azure’s guidance also says: retry logic should stop when the breaker
                  says the fault isn’t transient.
                </>,
              ]}
            />
            <p>
              The order is set with <code>retryAspectOrder</code>, <code>circuitBreakerAspectOrder</code>,{" "}
              <code>rateLimiterAspectOrder</code>, <code>timeLimiterAspectOrder</code> and <code>bulkheadAspectOrder</code>. They are
              Spring <code>Ordered</code> values (Retry defaults to <code>LOWEST_PRECEDENCE - 5</code>, CircuitBreaker to{" "}
              <code>- 4</code>, down to Bulkhead at <code>- 1</code>), so the lower number is the outer aspect. The docs’ example
              makes the breaker record only the final outcome, after Retry has finished:
            </p>
            <CodeBlock language="yaml" caption="Fragment: breaker outside Retry" code={ORDER_YAML} />
            <p>
              Without Spring, the functional API makes the order explicit: each <code>with…()</code> wraps what came before.
            </p>
            <CodeBlock language="kotlin" caption="Decorators: the last one added is the outermost" code={DECORATORS_CODE} />
          </Section>

          <Section id="history" title="From Hystrix to Resilience4j">
            <p>
              Netflix’s Hystrix made the pattern mainstream on the JVM. Since November 2018 its{" "}
              <a href="https://github.com/Netflix/Hystrix" {...ext}>
                README
              </a>{" "}
              has said: “Hystrix is no longer in active development, and is currently in maintenance mode.” Version 1.5.18 was the
              final release. Netflix said it would keep Hystrix for existing applications and use “open and active projects like
              resilience4j” for new ones, and recommended others do the same.
            </p>
            <p>
              The limitation it names is worth noting: Netflix’s focus had moved to “more adaptive implementations that react to an
              application’s real time performance rather than pre-configured settings”, such as adaptive concurrency limits. Fixed
              thresholds are exactly the tuning cost above. Resilience4j still uses fixed thresholds, but it’s maintained, modular
              (take only the circuit breaker), built on functional decorators, and has Spring Boot 3 and 4 starters. Resilience4j 2
              requires Java 17.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: retry, breaker, or both">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              Most calls to a busy remote dependency want both: a short, bounded retry for blips, inside a breaker’s protection for
              outages, with a timeout underneath. Use the breaker alone when calls aren’t safe to repeat, and retries alone when
              traffic is too low for a rate to mean anything.
            </Callout>
          </div>
          <SubHeading>Which window?</SubHeading>
          <DecisionTable options={WINDOW_OPTIONS} rows={WINDOW_DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="Code">
            <SubHeading>Plain Resilience4j, in Kotlin</SubHeading>
            <CodeBlock language="kotlin" caption="A configured breaker with a cache fallback" code={KOTLIN_CONFIG} />
            <SubHeading>Spring Boot</SubHeading>
            <p>
              Resilience4j’s Spring Boot 3 guide lists <code>spring-boot-starter-aop</code> and{" "}
              <code>spring-boot-starter-actuator</code> as runtime dependencies next to the starter.
              The fallback method lives in the same class, with the same parameters plus one exception parameter; with several
              fallbacks, the one whose exception type matches most closely wins. Like any Spring proxy, it only applies when the call
              comes from another bean.
            </p>
            <CodeBlock language="kotlin" caption="@CircuitBreaker with a fallback" code={SPRING_CODE} />
            <CodeBlock language="yaml" caption="Fragment of application.yml" code={YAML_FRAGMENT} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </BreakerProvider>
    </ConceptPage>
  );
}
