/** Text and data for the circuit breaker page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const BREAKER_ANALOGY: AnalogyItem[] = [
  { analogy: "The wiring in a house carries current to each appliance", stands_for: "the caller’s calls to one dependency" },
  { analogy: "A faulty heater starts drawing far too much current", stands_for: "the dependency starts failing, or hanging" },
  {
    analogy: "With no breaker the wire overheats, and the fire spreads to rooms that had nothing to do with the heater",
    stands_for: "threads and connections pile up waiting, until the caller fails at everything: a cascading failure",
  },
  {
    analogy: "The breaker for that one circuit trips and cuts it off, and the rest of the house keeps its power",
    stands_for: "the breaker opens for that one dependency; calls to it fail fast while the caller keeps serving everything else",
  },
  { analogy: "You light a torch in that room instead of sitting in the dark", stands_for: "the fallback: a cached or default answer" },
  {
    analogy: "You don’t flip it back on straight away; you wait a while, then flip it once and watch",
    stands_for: "waitDurationInOpenState, then a few trial calls in HALF_OPEN",
  },
  {
    analogy: "If it trips again at once, the heater is still broken; if it holds, you’re back to normal",
    stands_for: "trial calls failing send it back to OPEN; passing closes it",
  },
  {
    analogy: "One difference: a house breaker waits for a person to reset it, while a software breaker tries the trial on its own",
    stands_for: "the automatic HALF_OPEN probe, which is what makes it self-healing",
  },
];

export const STATE_TERMS: Term[] = [
  {
    term: "CLOSED",
    detail:
      "Calls go through and every result is recorded in a sliding window. Once the window holds at least minimumNumberOfCalls, the breaker opens when the failure rate or the slow-call rate is equal to or greater than its threshold.",
  },
  {
    term: "OPEN",
    detail:
      "Every call is rejected at once with CallNotPermittedException, without touching the dependency. After waitDurationInOpenState the next call moves it to HALF_OPEN (or a background thread does, if automaticTransitionFromOpenToHalfOpenEnabled is true; it’s false by default).",
  },
  {
    term: "HALF_OPEN",
    detail:
      "Only permittedNumberOfCallsInHalfOpenState trial calls go through; the rest are rejected until all trials are back. Then the same rates decide: at or over a threshold reopens it (and restarts the wait), under both closes it with a fresh window.",
  },
];

export const SPECIAL_STATES: DataTableRow[] = [
  { key: "disabled", cells: [<code key="c">DISABLED</code>, "Always allows calls", "No metrics; only state-transition events"] },
  { key: "forced", cells: [<code key="c">FORCED_OPEN</code>, "Always rejects calls", "No metrics; only state-transition events"] },
  { key: "metrics", cells: [<code key="c">METRICS_ONLY</code>, "Always allows calls; never opens", "Metrics and events as if CLOSED"] },
];

export const WINDOW_ROWS: DataTableRow[] = [
  {
    key: "holds",
    cells: ["What it holds", "The outcomes of the last N calls, in a circular array", "N buckets, one per epoch second, each holding that second’s totals (not individual calls)"],
  },
  {
    key: "ages",
    cells: ["When an old outcome leaves", "When the (N+1)th call is recorded", "When its second falls out of the last N seconds, even if no calls arrive"],
  },
  {
    key: "minimum",
    cells: [
      "minimumNumberOfCalls",
      "Capped at the window size (minimum 100 with a window of 10 acts as 10)",
      "Not capped: in a quiet window with too few calls it never trips",
    ],
  },
  {
    key: "default",
    cells: ["Default?", <strong key="d">Yes: COUNT_BASED, size 100</strong>, "No; size means seconds"],
  },
];

export const DEFAULT_ROWS: DataTableRow[] = [
  ["failureRateThreshold", "50 (%)", "50%"],
  ["slowCallRateThreshold", "100 (%)", "50%"],
  ["slowCallDurationThreshold", "60 000 ms", "1 s"],
  ["slidingWindowType", "COUNT_BASED", "either"],
  ["slidingWindowSize", "100", "10 calls / 5 s"],
  ["minimumNumberOfCalls", "100", "5"],
  ["waitDurationInOpenState", "60 000 ms", "5 s"],
  ["permittedNumberOfCallsInHalfOpenState", "10", "3"],
  ["maxWaitDurationInHalfOpenState", "0 (wait for every trial, however long)", "0"],
  ["automaticTransitionFromOpenToHalfOpenEnabled", "false (the next call triggers it)", "false"],
  ["recordExceptions / ignoreExceptions", "empty: every exception is a failure, none ignored", "dependency errors only"],
].map(([p, d, s]) => ({ key: p, cells: [<code key="p">{p}</code>, d, s] }));

export const EXCEPTION_ROWS: DataTableRow[] = [
  {
    key: "none",
    cells: ["Neither list set (the default)", "Every exception counts as a failure", "Nothing"],
  },
  {
    key: "record",
    cells: [
      <>
        <code key="c">recordExceptions</code> set
      </>,
      "Listed exceptions (and subclasses) are failures; every other exception counts as a success",
      "Unless it’s also ignored",
    ],
  },
  {
    key: "ignore",
    cells: [
      <>
        <code key="c">ignoreExceptions</code> set
      </>,
      "Listed exceptions count as neither failure nor success: they don’t enter the window at all",
      "Ignore wins if an exception matches both lists",
    ],
  },
];

export const FALLBACK_GOOD: React.ReactNode[] = [
  <>A last-known value: cached prices or exchange rates, marked as possibly stale.</>,
  <>A sensible default: bestsellers instead of personalised recommendations, an empty “related items” strip.</>,
  <>A degraded feature: hide the reviews widget, keep the product page.</>,
  <>For writes, an honest “we’ll do it later”: put the request on a queue and say so, rather than pretend it succeeded.</>,
];

export const FALLBACK_BAD: React.ReactNode[] = [
  <>Calling another remote service that may be failing for the same reason.</>,
  <>Anything slower or heavier than the call it replaces: during an outage it runs for every request.</>,
  <>Faking success on a write (“payment accepted”) when nothing happened.</>,
  <>Swallowing the error with no metric or log, so nobody notices the breaker is open.</>,
];

export const SPRING_ORDER: FlowStep[] = [
  { label: "Retry", detail: "outermost", tone: "side" },
  { label: "CircuitBreaker", tone: "primary" },
  { label: "RateLimiter" },
  { label: "TimeLimiter" },
  { label: "Bulkhead" },
  { label: "your method", detail: "the remote call", tone: "neutral" },
];

export const PARTNERS: Term[] = [
  {
    term: "Retry",
    detail:
      "Repeats a failed call (Resilience4j default: 3 attempts, 500 ms apart, retrying every exception). Fixes blips; makes a long outage worse. Backoff and jitter are their own page.",
  },
  {
    term: "TimeLimiter",
    detail:
      "Puts a deadline on a call (default 1 s, and it cancels the running future). It decorates a Future or CompletionStage; the Spring @TimeLimiter needs a CompletionStage (or reactive) return type. It turns a hang into a TimeoutException the breaker can record.",
  },
  {
    term: "Bulkhead",
    detail:
      "Caps how many calls to one dependency run at once, so it can never take every thread. A breaker reacts to results; a bulkhead caps concurrency before there are any.",
  },
  {
    term: "RateLimiter",
    detail: "Caps calls per period, usually to stay inside a quota. It limits how much you send, not whether the dependency is healthy.",
  },
];

export const MESH_ROWS: DataTableRow[] = [
  {
    key: "lib",
    cells: [
      <strong key="s">In the client (Resilience4j)</strong>,
      "Per dependency (or endpoint), in each caller instance’s memory",
      "Exceptions and durations, with your record/ignore rules",
      "Yes: return a cached or default value in code",
    ],
  },
  {
    key: "cb",
    cells: [
      <strong key="s">Envoy “circuit breaking”</strong>,
      "Per upstream cluster and priority, enforced by each Envoy independently",
      "Nothing about errors: limits on connections, pending requests, requests, active retries, connection pools",
      "No: over the limit, the request just fails",
    ],
  },
  {
    key: "od",
    cells: [
      <strong key="s">Envoy outlier detection</strong>,
      "Per host in a cluster",
      "Consecutive 5xx, consecutive gateway failures, success rate or failure percentage",
      "No: the host is ejected from load balancing and comes back after the ejection time",
    ],
  },
];

export const RETRY = "Retry only";
export const BREAKER = "Breaker only";
export const BOTH = "Retry inside a breaker’s protection";
export const DECIDE_OPTIONS = [RETRY, BREAKER, BOTH];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How long do the failures last?",
    answers: {
      [RETRY]: "Milliseconds to a few seconds: the next attempt will probably work",
      [BREAKER]: "Can last minutes: repeating the call won’t help",
      [BOTH]: "Both happen: short blips and real outages",
    },
    examples: {
      [RETRY]: "A connection reset while a load balancer fails over",
      [BREAKER]: "A recommendations service down for a bad deploy; the product page shows bestsellers",
      [BOTH]: "Checkout calling inventory: retry one reset, stop calling when inventory is down",
    },
  },
  {
    question: "Is the call safe to repeat?",
    answers: {
      [RETRY]: "Must be: idempotent, or made so with a key",
      [BREAKER]: "Doesn’t matter: the breaker never repeats a call",
      [BOTH]: "Must be, for the retry part",
    },
    examples: {
      [RETRY]: "GET /prices/{sku}",
      [BREAKER]: "A charge call with no idempotency key: never retried, but not sent while the processor is down",
      [BOTH]: "A charge sent with an Idempotency-Key header",
    },
  },
  {
    question: "Is there something useful to answer without the dependency?",
    answers: {
      [RETRY]: "Not needed: the caller waits for the real answer",
      [BREAKER]: "Yes: failing fast is only worth it if the fallback is useful",
      [BOTH]: "Yes",
    },
    examples: {
      [RETRY]: "A nightly batch job that can simply try again",
      [BREAKER]: "Exchange rates from the last hour’s cache",
      [BOTH]: "Personalised recommendations falling back to bestsellers",
    },
  },
  {
    question: "Does the caller hold scarce resources while it waits?",
    answers: {
      [RETRY]: "No: async, or very low volume",
      [BREAKER]: "Yes: request threads or pooled connections block on the call",
      [BOTH]: "Yes",
    },
    examples: {
      [RETRY]: "A queue consumer that can back off on its own",
      [BREAKER]: "Tomcat request threads blocked on a slow downstream API",
      [BOTH]: "A web app’s request threads calling a payment gateway",
    },
  },
  {
    question: "Is there enough steady traffic to fill a window?",
    answers: {
      [RETRY]: "No: a few calls an hour won’t give a breaker a meaningful rate",
      [BREAKER]: "Yes: enough calls per window for the rate to mean something",
      [BOTH]: "Yes",
    },
    examples: {
      [RETRY]: "An internal admin tool used a few times a day",
      [BREAKER]: "Hundreds of calls a second to a pricing service",
      [BOTH]: "An API gateway in front of a busy catalogue service",
    },
  },
];

export const COUNT = "Count-based window";
export const TIME = "Time-based window";
export const WINDOW_OPTIONS = [COUNT, TIME];

export const WINDOW_DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is traffic steady, or does it swing a lot over the day?",
    answers: {
      [COUNT]: "Steady: N calls covers a predictable stretch of time",
      [TIME]: "Swings: “the last N seconds” means the same thing at 3 a.m. and at noon",
    },
    examples: {
      [COUNT]: "An internal service at a constant few hundred calls a second",
      [TIME]: "A food-delivery API with a 10× lunchtime peak",
    },
  },
  {
    question: "Should old failures still count after a quiet spell?",
    answers: {
      [COUNT]: "They do: an outcome stays until N newer calls push it out",
      [TIME]: "They don’t: they age out after N seconds, calls or not",
    },
    examples: {
      [COUNT]: "A gateway where the last 100 calls are what matters, however old",
      [TIME]: "A reporting API called in bursts, where this morning’s errors shouldn’t trip it this afternoon",
    },
  },
  {
    question: "What stops a quiet period from tripping it on a couple of calls?",
    answers: {
      [COUNT]: "minimumNumberOfCalls, capped at the window size",
      [TIME]: "minimumNumberOfCalls, which must be set against your quietest traffic",
    },
    examples: {
      [COUNT]: "Window 100, minimum 20: the first 19 calls after a restart can’t trip it",
      [TIME]: "Window 60 s, minimum 30: a night-time minute with 4 calls and 2 errors stays closed",
    },
  },
];

export const KOTLIN_CONFIG = `import io.github.resilience4j.circuitbreaker.CallNotPermittedException
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig.SlidingWindowType
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry
import java.io.IOException
import java.time.Duration
import java.util.concurrent.TimeoutException

val config: CircuitBreakerConfig = CircuitBreakerConfig.custom()
    .slidingWindowType(SlidingWindowType.COUNT_BASED)
    .slidingWindowSize(50)
    .minimumNumberOfCalls(20)
    .failureRateThreshold(50f)
    .slowCallRateThreshold(80f)
    .slowCallDurationThreshold(Duration.ofSeconds(2))
    .waitDurationInOpenState(Duration.ofSeconds(30))
    .permittedNumberOfCallsInHalfOpenState(5)
    // Only these are failures; any other exception now counts as a success...
    .recordExceptions(IOException::class.java, TimeoutException::class.java)
    // ...except this one, which doesn't enter the window at all.
    .ignoreExceptions(InvalidSkuException::class.java)
    .build()

val pricingBreaker = CircuitBreakerRegistry.of(config).circuitBreaker("pricing")

fun priceFor(sku: String): Price =
    try {
        pricingBreaker.executeSupplier { pricingClient.price(sku) }
    } catch (e: CallNotPermittedException) {
        priceCache.lastKnown(sku) ?: Price.UNAVAILABLE // open: fail fast, answer from cache
    }`;

export const SPRING_CODE = `@Service
class PricingService(
    private val pricingClient: PricingClient,
    private val priceCache: PriceCache,
) {
    @CircuitBreaker(name = "pricing", fallbackMethod = "lastKnownPrice")
    fun price(sku: String): Price = pricingClient.price(sku)

    // Same parameters plus one exception parameter. Called for any failure,
    // including CallNotPermittedException while the breaker is open.
    private fun lastKnownPrice(sku: String, e: Exception): Price =
        priceCache.lastKnown(sku) ?: throw e
}`;

export const YAML_FRAGMENT = `resilience4j:
  circuitbreaker:
    instances:
      pricing:
        slidingWindowType: COUNT_BASED
        slidingWindowSize: 50
        minimumNumberOfCalls: 20
        failureRateThreshold: 50
        slowCallRateThreshold: 80
        slowCallDurationThreshold: 2s
        waitDurationInOpenState: 30s
        permittedNumberOfCallsInHalfOpenState: 5
        registerHealthIndicator: true
        recordExceptions:
          - java.io.IOException
          - java.util.concurrent.TimeoutException
        ignoreExceptions:
          - com.example.pricing.InvalidSkuException
  retry:
    instances:
      pricing:
        maxAttempts: 3
        waitDuration: 200ms
        ignoreExceptions:
          # don't retry a call the open breaker already refused
          - io.github.resilience4j.circuitbreaker.CallNotPermittedException`;

export const ORDER_YAML = `resilience4j:
  circuitbreaker:
    circuitBreakerAspectOrder: 1
  retry:
    retryAspectOrder: 2`;

export const DECORATORS_CODE = `// Each with…() wraps what came before, so the last one is the outermost:
// Retry( CircuitBreaker( call ) ), the same order as the Spring default.
val decorated: Supplier<Price> = Decorators.ofSupplier { pricingClient.price(sku) }
    .withCircuitBreaker(pricingBreaker)
    .withRetry(pricingRetry)
    .withFallback(listOf(CallNotPermittedException::class.java)) { priceCache.lastKnown(sku) ?: Price.UNAVAILABLE }
    .decorate()`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Letting Retry retry CallNotPermittedException",
    consequence:
      "Resilience4j’s Retry retries every exception by default, and with the default order it sits outside the breaker. When the breaker is open, each request waits through every retry delay just to be refused again. Add CallNotPermittedException to the retry’s ignoreExceptions.",
  },
  {
    mistake: "Forgetting that each retry attempt is a separate call to the breaker",
    consequence:
      "With Retry outside (the default), one user request with 3 attempts can put 3 failures in the window, so the breaker trips sooner than the request count suggests. Size the thresholds with that in mind, or reorder so the breaker sees one outcome per request.",
  },
  {
    mistake: "Counting client errors as failures",
    consequence:
      "With no lists set, every exception is a failure, including validation errors and 404s caused by bad input. A burst of bad requests then opens the breaker for every user. Ignore them, or record only the exceptions that mean the dependency is unhealthy.",
  },
  {
    mistake: "No timeout under the breaker",
    consequence:
      "The breaker only learns about a call when it finishes. A call that hangs is never recorded and keeps its thread; slow calls only count once they return. Put a client timeout or TimeLimiter underneath.",
  },
  {
    mistake: "One breaker for several dependencies, endpoints or shards",
    consequence:
      "One failing endpoint opens the circuit for the healthy ones too, and a healthy majority can hide one that is down. Use one breaker per dependency, and per endpoint or shard where they fail independently.",
  },
  {
    mistake: "Keeping the defaults on a low-traffic service, or shrinking the minimum to a handful",
    consequence:
      "With minimumNumberOfCalls = 100, a service doing a few calls a minute may never trip. With a minimum of 2, one failure in two calls is 50% and trips it: a false trip that rejects calls for the whole wait.",
  },
  {
    mistake: "A fallback that hides the outage",
    consequence:
      "If the fallback returns plausible data with no metric, nobody notices the breaker has been open for an hour. Log every state change, alert on OPEN, and expose the health indicator.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>Retries and timeouts alone keep calling a dependency that is down</strong>, and every waiting call holds a thread or a
    connection, so one failing dependency can take the caller down with it.
  </>,
  <>
    A circuit breaker watches recent results and, past a threshold, <strong>stops calling and fails fast</strong> with a fallback,
    then lets a few trial calls through to see whether the dependency has recovered.
  </>,
  <>
    In Resilience4j the rules are concrete: a count- or time-based window, a minimum number of calls, failure and slow-call rates
    compared with <code>&gt;=</code>, a wait in OPEN, and a fixed number of trial calls in HALF_OPEN.
  </>,
  <>
    <strong>Slow is a failure mode too:</strong> the slow-call rate trips a breaker on a dependency that answers correctly but too
    late. Its defaults (100%, 60 s) are so loose they rarely fire, so set them.
  </>,
  <>
    The costs are real: rejected calls while it’s open, thresholds to tune, and false trips at low traffic. Decide what counts as a
    failure, and give it a fallback worth having.
  </>,
  <>
    Combine it deliberately: by default Spring runs Retry outside CircuitBreaker outside TimeLimiter and Bulkhead; don’t retry
    CallNotPermittedException.
  </>,
];
