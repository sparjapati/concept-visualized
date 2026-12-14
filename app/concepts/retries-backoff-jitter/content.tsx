/** Text and data for the retries, backoff and jitter page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const RETRY_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A radio phone-in line goes dead for a minute while a hundred listeners are dialling",
    stands_for: "a server outage while many clients have calls in flight",
  },
  {
    analogy: "Everyone hits redial the instant they hear the busy tone",
    stands_for: "immediate retry: the line is jammed and nobody gets through",
  },
  {
    analogy: "Everyone agrees to “try again in exactly one minute”",
    stands_for: "a fixed delay: the whole crowd rings back in the same second",
  },
  {
    analogy: "Everyone waits one minute, then two, then four",
    stands_for: "exponential backoff: fewer tries, but still all at the same moments",
  },
  {
    analogy: "Each caller picks a random moment within their waiting window",
    stands_for: "jitter: the calls trickle in at a rate the switchboard can answer",
  },
  {
    analogy: "The switchboard operator can pick up about one call every couple of seconds",
    stands_for: "the server’s capacity, which never changed: only the timing did",
  },
];

export const CHAIN_CODE = `exponential        sleep = min(cap, base × 2ⁿ)
full jitter        sleep = random(0, min(cap, base × 2ⁿ))
equal jitter       v = min(cap, base × 2ⁿ);  sleep = v/2 + random(0, v/2)
decorrelated       sleep = min(cap, random(base, previousSleep × 3))     (previousSleep starts at base)`;

export const LIMITS_ROWS: DataTableRow[] = [
  {
    key: "aws",
    cells: [
      <strong key="s">AWS SDKs, standard mode</strong>,
      "3 (DynamoDB: 4)",
      "Exponential with full jitter, 20 s cap. Base 50 ms for transient errors, 1,000 ms for throttling (the 2026 retry update)",
      "Retry quota: a 500-token bucket per client",
    ],
  },
  {
    key: "grpc",
    cells: [
      <strong key="s">gRPC (gRFC A6)</strong>,
      "Set per method; must be over 1, values over 5 are treated as 5",
      "initialBackoff × multiplierⁿ⁻¹, capped at maxBackoff, then × random(0.8, 1.2)",
      "Retry throttling per server: maxTokens and tokenRatio",
    ],
  },
  {
    key: "r4j",
    cells: [
      <strong key="s">Resilience4j Retry</strong>,
      "3",
      "A fixed 500 ms wait unless you set an IntervalFunction",
      "None built in: pair it with a CircuitBreaker or RateLimiter",
    ],
  },
  {
    key: "sre",
    cells: [
      <strong key="s">Google SRE book</strong>,
      "3 per request",
      "“Always use randomized exponential backoff”",
      "Retries under 10% of a client’s requests",
    ],
  },
];

export const QUOTA_ROWS: DataTableRow[] = [
  {
    key: "aws",
    cells: [
      <strong key="s">AWS SDK retry quota</strong>,
      "500 tokens per SDK client",
      "A retry after a transient error costs 14 tokens, after throttling 5 (before the 2026 update, 5 for any retry)",
      "A successful retry refunds what it cost; a first-try success adds 1",
      "At 0 tokens the SDK stops retrying and returns the error",
    ],
  },
  {
    key: "grpc",
    cells: [
      <strong key="s">gRPC retry throttling</strong>,
      <>
        <code key="c">maxTokens</code>, up to 1,000 (the docs’ example uses 10)
      </>,
      "Every failed RPC takes 1 token",
      <>
        Every successful RPC adds <code key="c">tokenRatio</code> (example: 0.1)
      </>,
      <>
        Retries stop while the count is at or below <code key="c">maxTokens / 2</code>
      </>,
    ],
  },
];

export const ERROR_ROWS: DataTableRow[] = [
  {
    key: "conn",
    cells: ["Connection refused or reset, DNS failure", <strong key="y">Yes</strong>, "Nothing (or only part) reached the server; the next try may land on a healthy host"],
  },
  {
    key: "timeout",
    cells: [
      "Timeout",
      <strong key="y">Yes, if idempotent</strong>,
      "You don’t know whether the server did the work, so the retry must be safe to repeat",
    ],
  },
  {
    key: "5xx",
    cells: ["500, 502, 503, 504", <strong key="y">Yes</strong>, "Usually a struggling or restarting server; AWS SDKs treat these as transient"],
  },
  {
    key: "429",
    cells: ["429 Too Many Requests, or a throttling error", <strong key="y">Yes, slower</strong>, "The server is asking you to slow down: wait longer and honour Retry-After"],
  },
  {
    key: "4xx",
    cells: [
      "400, 401, 403, 404, 422 and most other 4xx",
      <strong key="n">No</strong>,
      "The request itself is wrong; sending it again gets the same answer",
    ],
  },
  {
    key: "overload",
    cells: [
      "An explicit “overloaded, don’t retry” error",
      <strong key="n">No</strong>,
      "The layer below already retried, or is shedding load on purpose (the SRE book’s fix for layered retries)",
    ],
  },
];

export const RETRY_AFTER_EXAMPLE = `HTTP/1.1 503 Service Unavailable
Retry-After: 120

HTTP/1.1 429 Too Many Requests
Retry-After: Fri, 31 Dec 1999 23:59:59 GMT`;

export const RETRY_AFTER_CODE = `import java.time.Duration
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/** The wait a Retry-After value asks for: delay-seconds or an HTTP-date. Null if it can't be read. */
fun retryAfter(value: String?, now: Instant = Instant.now()): Duration? {
    if (value == null) return null
    value.trim().toLongOrNull()?.let { return Duration.ofSeconds(it.coerceAtLeast(0)) }
    return runCatching { ZonedDateTime.parse(value.trim(), DateTimeFormatter.RFC_1123_DATE_TIME).toInstant() }
        .map { Duration.between(now, it).coerceAtLeast(Duration.ZERO) }
        .getOrNull()
}`;

export const FULL_JITTER_CODE = `import kotlin.coroutines.cancellation.CancellationException
import kotlin.math.pow
import kotlin.random.Random
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.delay

/** Runs [block], retrying retryable failures with capped exponential backoff and full jitter. */
suspend fun <T> withRetries(
    maxAttempts: Int = 3,
    base: Duration = 100.milliseconds,
    cap: Duration = 10.seconds,
    isRetryable: (Exception) -> Boolean,
    block: suspend () -> T,
): T {
    var attempt = 1
    while (true) {
        try {
            return block()
        } catch (e: Exception) {
            if (e is CancellationException) throw e      // never swallow coroutine cancellation
            if (attempt >= maxAttempts || !isRetryable(e)) throw e
            val ceiling = minOf(cap, base * 2.0.pow(attempt - 1))
            delay(Random.nextLong(ceiling.inWholeMilliseconds + 1))   // full jitter: 0..ceiling
            attempt++
        }
    }
}`;

export const RESILIENCE4J_CODE = `import io.github.resilience4j.core.IntervalFunction
import io.github.resilience4j.retry.Retry
import io.github.resilience4j.retry.RetryConfig
import java.io.IOException
import java.time.Duration
import java.util.concurrent.TimeoutException

val config: RetryConfig = RetryConfig.custom<Any>()
    .maxAttempts(4)                                   // the first call plus 3 retries
    .intervalFunction(
        IntervalFunction.ofExponentialRandomBackoff(
            Duration.ofMillis(200),                   // initial interval
            2.0,                                      // multiplier
            0.5,                                      // randomization factor: ±50%
            Duration.ofSeconds(5),                    // max interval
        ),
    )
    .retryExceptions(IOException::class.java, TimeoutException::class.java)
    .ignoreExceptions(IllegalArgumentException::class.java)
    .build()

val retry: Retry = Retry.of("inventory", config)
val stock: Int = Retry.decorateSupplier(retry) { inventoryClient.stockFor(sku) }.get()`;

export const NO_RETRY = "Don’t retry";
export const BACKOFF = "Backoff + jitter";
export const SERVER_SAYS = "Wait as told (Retry-After)";
export const BREAKER = "Stop calling (circuit breaker)";
export const DECIDE_OPTIONS = [NO_RETRY, BACKOFF, SERVER_SAYS, BREAKER];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the operation safe to repeat?",
    answers: {
      [NO_RETRY]: "No, and it has no idempotency key: a retry could do it twice",
      [BACKOFF]: "Yes: a read, a PUT, or a write carrying an idempotency key",
      [SERVER_SAYS]: "Yes: the server rejected it before doing any work",
      [BREAKER]: "Doesn’t matter: no call is sent while the breaker is open",
    },
    examples: {
      [NO_RETRY]: "A legacy payment endpoint with no idempotency key: on a timeout, check the payment status instead",
      [BACKOFF]: "Fetching a product page, or charging a card with Stripe’s Idempotency-Key header",
      [SERVER_SAYS]: "A 429 from GitHub’s API before the request was processed",
      [BREAKER]: "A recommendations service that has failed every call for a minute",
    },
  },
  {
    question: "Is the failure likely to clear in seconds?",
    answers: {
      [NO_RETRY]: "No: it’s permanent, so a retry gets the same answer",
      [BACKOFF]: "Yes: a blip, a restart, a lost connection",
      [SERVER_SAYS]: "The server knows, and says when",
      [BREAKER]: "No: it keeps failing, so stop paying for each try",
    },
    examples: {
      [NO_RETRY]: "A 404 for a deleted order, a 400 for a malformed body",
      [BACKOFF]: "A 503 while a pod restarts during a rolling deploy",
      [SERVER_SAYS]: "A 503 with Retry-After: 120 during planned maintenance",
      [BREAKER]: "A payment provider in a regional outage for 20 minutes",
    },
  },
  {
    question: "Are many clients likely to fail at the same moment?",
    answers: {
      [NO_RETRY]: "Retrying would only add to the pile",
      [BACKOFF]: "Yes: jitter is what keeps their retries apart",
      [SERVER_SAYS]: "The server can spread them by giving each a different wait",
      [BREAKER]: "Yes: open breakers take the whole fleet’s load off the dependency",
    },
    examples: {
      [NO_RETRY]: "A batch job that can simply run again tomorrow",
      [BACKOFF]: "Thousands of mobile apps reconnecting after a network drop",
      [SERVER_SAYS]: "An API gateway handing out Retry-After to rate-limited tenants",
      [BREAKER]: "Every instance of a checkout service calling a dead tax service",
    },
  },
  {
    question: "Is someone waiting on the answer?",
    answers: {
      [NO_RETRY]: "Yes, and a fast, clear error helps them more than a slow one",
      [BACKOFF]: "Retry within the caller’s deadline: a few short tries",
      [SERVER_SAYS]: "Only if the wait fits the deadline; otherwise fail now",
      [BREAKER]: "Yes: fail fast or serve a fallback instead of waiting",
    },
    examples: {
      [NO_RETRY]: "A search box: show “try again” rather than spin for 30 s",
      [BACKOFF]: "A page render calling a profile service, 2 retries inside 300 ms",
      [SERVER_SAYS]: "A background sync that can wait the 2 minutes it’s told",
      [BREAKER]: "A product page hiding “customers also bought” while that service is down",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Retrying without any delay",
    consequence: "Every attempt is spent inside the outage, and the client multiplies its own load at the worst moment.",
  },
  {
    mistake: "Exponential backoff with no jitter",
    consequence: "The waits grow, but every client still retries at the same instants, so each wave is a spike over capacity.",
  },
  {
    mistake: "No cap on the backoff or on the attempts",
    consequence: "Waits grow into minutes, or a client retries forever and holds threads, connections and memory the whole time.",
  },
  {
    mistake: "Retrying at every layer of the stack",
    consequence: "The attempts multiply: three layers of three attempts send 27 calls to the bottom service for one user request.",
  },
  {
    mistake: "Retrying 4xx errors",
    consequence: "A bad request stays bad; the retry adds load and delays the real error the caller needs to see.",
  },
  {
    mistake: "Retrying a non-idempotent call",
    consequence: "A timeout hides whether the first call worked, so the retry can charge a card or send an email twice.",
  },
  {
    mistake: "Ignoring Retry-After",
    consequence: "The client comes back early, gets throttled again, and may be blocked for longer.",
  },
  {
    mistake: "A retry loop with no overall deadline",
    consequence: "The caller has already timed out and moved on while the retries carry on, doing work nobody will read.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Retry only what can succeed and is safe to repeat:</strong> transient errors (connection failures, timeouts, 5xx, 429) on
    idempotent operations. Never plain 4xx.
  </>,
  <>
    <strong>Each step fixed the last one’s flaw:</strong> immediate retry floods the server, a fixed delay comes back in one wave,
    exponential backoff spaces the waves but keeps them synchronised, and jitter spreads them out.
  </>,
  <>
    <strong>Use capped exponential backoff with jitter</strong>, full jitter as the default (it’s what the AWS SDKs use), and cap
    both the wait and the number of attempts.
  </>,
  <>
    <strong>Bound the total:</strong> a retry budget or token bucket stops retries when most calls fail, and retrying at one layer
    only stops amplification.
  </>,
  <>
    <strong>Honour Retry-After</strong>, and hand a dependency that keeps failing to a circuit breaker rather than retrying it.
  </>,
];
