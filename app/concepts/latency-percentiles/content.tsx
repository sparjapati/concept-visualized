/** Text and data for the latency percentiles page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const DEFINITIONS = `p50   =  50% of requests were faster than this   (the median)
p90   =  90% faster; the slowest 1 in 10 exceed it
p95   =  95% faster; the slowest 1 in 20 exceed it
p99   =  99% faster; the slowest 1 in 100 exceed it
p99.9 =  99.9% faster; the slowest 1 in 1000 exceed it`;

export const PERCENTILE_CODE = `/** pN by nearest rank: the ceil(N% × count)-th value in sorted order. */
fun percentile(latenciesMs: List<Long>, p: Double): Long {
    require(latenciesMs.isNotEmpty())
    val sorted = latenciesMs.sorted()
    val rank = ceil(p / 100.0 * sorted.size).toInt().coerceIn(1, sorted.size)
    return sorted[rank - 1]
}`;

export const RANKS: DataTableRow[] = [
  row("100", "100", "50th", "90th", "95th", <strong key="s">99th</strong>, "100th"),
  row("200", "200", "100th", "180th", "190th", <strong key="s">198th</strong>, "200th"),
  row("1000", "1,000", "500th", "900th", "950th", <strong key="s">990th</strong>, "1000th"),
  row("10000", "10,000", "5000th", "9000th", "9500th", <strong key="s">9900th</strong>, "9991st"),
];

export const MEAN_TABLE: DataTableRow[] = [
  row("mean", <strong key="s">Mean</strong>, <strong key="v">230 ms</strong>, "“A bit mediocre.” Actively misleading"),
  row("p50", <strong key="s">p50</strong>, "20 ms", "The typical user is delighted"),
  row("p90", <strong key="s">p90</strong>, "300 ms", "Acceptable"),
  row("p99", <strong key="s">p99</strong>, "8000 ms", <strong key="b">1 user in 100 waits 8 seconds</strong>),
];

export const HOSPITAL_ANALOGY: AnalogyItem[] = [
  { analogy: "A hospital reports that the average wait is 25 minutes", stands_for: "the mean" },
  { analogy: "That fits a hospital where everyone waits 25 minutes", stands_for: "a tight distribution" },
  {
    analogy: "and equally one where 90% are seen in 5 minutes while a handful wait 6 hours in the corridor",
    stands_for: "a long tail",
  },
  { analogy: "The median says what a typical patient experiences", stands_for: "p50" },
  { analogy: "and the 99th percentile how bad it gets for the unlucky ones", stands_for: "p99" },
  { analogy: "Averaging the 6-hour waits into everyone else’s 5 minutes is how the scandal stays hidden", stands_for: "the mean diluting the tail" },
];

export const NOT_AVERAGEABLE = `Server A p99 = 100 ms  (over 1,000,000 requests)
Server B p99 = 900 ms  (over 10 requests)

(100 + 900) / 2 = 500 ms   ← meaningless. Not the fleet p99, not anything.`;

export const PROMQL = `# Correct: merge the histogram buckets across instances first, then take the quantile.
histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))`;

export const MITIGATIONS: DataTableRow[] = [
  row("fanout", <strong key="s">Reduce fan-out</strong>, "The cheapest fix. Fewer calls, batched calls, or a denormalised read model"),
  row("optional", <strong key="s">Make results optional</strong>, "Return the page without the slow widget; degrade rather than wait"),
  row("hedged", <strong key="s">Hedged requests</strong>, "If a call exceeds p95, send a duplicate to another replica and take the first answer. Costs ~5% extra load to cut the tail dramatically"),
  row("tied", <strong key="s">Tied requests</strong>, "Enqueue on two replicas; whichever starts first cancels the other"),
  row("cause", <strong key="s">Fix the tail’s cause</strong>, "Usually queueing, GC or cold caches"),
];

export const CAUSES: DataTableRow[] = [
  row("queue", <strong key="s">Queueing</strong>, <>Latency explodes non-linearly as utilisation nears 100%. At 80% utilisation, queue wait already dominates service time, which is why <strong key="b">p99 collapses long before CPU saturates</strong></>),
  row("gc", <strong key="s">GC pauses</strong>, <>A stop-the-world pause freezes <em key="e">whatever request is in flight</em>, so a few unlucky requests absorb the whole pause</>),
  row("cache", <strong key="s">Cold caches</strong>, "A cache miss is a different code path with a different cost"),
  row("retries", <strong key="s">Retries and timeouts</strong>, "A retried request costs its own latency plus the timeout that preceded it"),
  row("contention", <strong key="s">Lock and connection-pool contention</strong>, "Most requests get the resource immediately; a few wait behind a slow holder"),
  row("noisy", <strong key="s">Noisy neighbours</strong>, "Shared CPU, network or disk on multi-tenant infrastructure"),
  row("hol", <strong key="s">Head-of-line blocking</strong>, "One large response delays the queued ones: the problem HTTP/2 and HTTP/3 address"),
  row("skew", <strong key="s">Data skew</strong>, "The user with 50,000 orders takes a different amount of work than the one with 3"),
];

export const SLO_BLOCK = `SLI (indicator)  → what you measure:  p99 of request latency
SLO (objective)  → the target:        p99 < 300 ms over 30 days
SLA (agreement)  → the contract:      the same, with money attached
Error budget     → 1% of requests may exceed it; spend it deliberately`;

export const MICROMETER_CONFIG = `@Configuration
class MetricsConfig {

    @Bean
    fun latencyHistogramCustomizer(): MeterFilter = object : MeterFilter {
        override fun configure(id: Meter.Id, config: DistributionStatisticConfig) =
            if (id.name.startsWith("http.server.requests")) {
                DistributionStatisticConfig.builder()
                    // Export buckets so a backend can merge across instances.
                    .percentilesHistogram(true)
                    // Bucket edges near the SLO, or the reported p99 is a bucketing artefact.
                    .serviceLevelObjectives(0.05, 0.1, 0.2, 0.3, 0.5, 1.0, 2.0, 5.0)
                    .build()
                    .merge(config)
            } else {
                config
            }
    }
}`;

export const MICROMETER_TIMER = `// Timing a specific operation.
private val timer = Timer.builder("order.placement")
    .publishPercentileHistogram()      // aggregatable buckets, not per-instance quantiles
    .register(registry)

fun placeOrder(order: Order): Order = timer.recordCallable { orderService.place(order) }!!`;

export const P50 = "p50";
export const P95 = "p90 / p95";
export const P99 = "p99 / p99.9";
export const DECIDE_OPTIONS = [P50, P95, P99];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What are you trying to learn?",
    answers: { [P50]: "Whether the typical experience changed", [P95]: "Whether most users are fine", [P99]: "Whether anyone is having a terrible time" },
    examples: {
      [P50]: "Comparing two algorithm versions in a benchmark",
      [P95]: "An internal admin tool’s page-load target",
      [P99]: "A checkout API where a stall loses the sale",
    },
  },
  {
    question: "How much fan-out sits behind one user action?",
    answers: { [P50]: "None: it’s a single call", [P95]: "A handful", [P99]: "Large" },
    examples: {
      [P50]: "A cache lookup",
      [P95]: "3–5 service calls per page",
      [P99]: "A search page assembling 50+ backend results: the backend must target p99.9 for the page to hit p99",
    },
  },
  {
    question: "How many requests does one user make per session?",
    answers: { [P50]: "One or two", [P95]: "A dozen", [P99]: "Dozens or hundreds" },
    examples: {
      [P50]: "A webhook receiver",
      [P95]: "A form-based back-office app",
      [P99]: "A chat or mapping app where every user meets the tail",
    },
  },
  {
    question: "What’s the cost of one slow request?",
    answers: { [P50]: "Negligible", [P95]: "Annoyance", [P99]: "Lost revenue, a timeout cascade, or a paged engineer" },
    examples: { [P50]: "An internal batch trigger", [P95]: "An analytics dashboard", [P99]: "A payment authorisation" },
  },
  {
    question: "Do you have the traffic to measure it?",
    answers: {
      [P50]: "Any volume",
      [P95]: "Thousands a day",
      [P99]: "High volume: p99.9 needs ≥ ~10k requests in the window to mean anything",
    },
    examples: { [P50]: "100 requests a day", [P95]: "A mid-size API", [P99]: "A high-traffic public API" },
  },
];

export const MISTAKES: Pitfall[] = [
  { mistake: "Reporting the mean", consequence: "A catastrophic tail is diluted into an acceptable-looking number." },
  { mistake: "Averaging per-instance p99s", consequence: "Arithmetically meaningless; typically understates the real p99." },
  { mistake: "Using a Prometheus summary, then trying to aggregate it", consequence: "Quantiles computed per process can’t be merged across instances." },
  { mistake: "Buckets not aligned with the SLO", consequence: "Your alerting threshold measures bucket layout, not latency." },
  { mistake: "Assuming p99 affects 1% of users", consequence: "It affects 1% of requests; with fan-out or repeat visits, that’s most users." },
  { mistake: "Load-testing with a closed-loop generator", consequence: "Coordinated omission makes the tail look far better than it is." },
  { mistake: "Measuring server-side only", consequence: "Excludes DNS, TLS, queueing at the load balancer and the client’s network: the user’s latency is larger than yours." },
  { mistake: "Alerting on a 24-hour percentile", consequence: "A serious 10-minute incident never crosses the threshold." },
  { mistake: "Chasing 100% of requests under target", consequence: "Impossible and wasteful; that’s what an error budget is for." },
  { mistake: "Mixing endpoints in one aggregate", consequence: "Health checks and static assets drag the distribution left and hide real regressions." },
];

export const TAKEAWAYS = [
  <>
    <strong>pN is the value N% of requests came in under.</strong> p99 = 800 ms means 1 in 100 took longer, and says nothing about how
    much longer.
  </>,
  <>
    <strong>The mean is the wrong tool</strong> for a right-skewed distribution: it can sit in a gap where no request landed.
  </>,
  <>
    <strong>Percentiles can’t be averaged.</strong> Merge histograms, then compute once.
  </>,
  <>
    <strong>Approximation is bucket-bound:</strong> put a bucket edge near your SLO.
  </>,
  <>
    <strong>Tail amplification is the real argument for caring:</strong> 100 calls at p99 = 1 s means ~63% of user requests are slow.
  </>,
  <>
    <strong>A flat p50 with a rising p99 means contention or a minority path</strong>, not uniformly slower code.
  </>,
  <>
    <strong>Coordinated omission makes benchmark tails optimistic.</strong> Fix the measurement before trusting the number.
  </>,
  <>
    <strong>Report p50 and p99 together</strong>, size the percentile to your traffic, and spend the error budget deliberately.
  </>,
];
