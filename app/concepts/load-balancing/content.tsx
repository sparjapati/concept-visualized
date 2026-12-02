/** Text and data for the load balancing page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const SPECTRUM = [
  "global least-connections",
  "P2C",
  "least-conn",
  "weighted RR",
  "round robin",
  "random",
];

export const SUPERMARKET_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A supermarket has ten tills, and a greeter at the door sends each shopper to one",
    stands_for: "the balancer choosing a backend for each request",
  },
  {
    analogy:
      "The round-robin greeter sends each shopper to the next till in order without looking, which is fine until one shopper has three trolleys and the next in that lane waits behind them",
    stands_for: "round robin: no state, ignores queue depth",
  },
  {
    analogy: "The least-connections greeter glances at how many people are queuing at each till and sends you to the shortest",
    stands_for: "least connections: work in progress",
  },
  {
    analogy:
      "The least-response-time greeter watches how fast each till is actually clearing, so avoids the trainee cashier even when their queue looks short",
    stands_for: "least response time: observed latency",
  },
  {
    analogy: "The two-choices greeter checks just two random tills and picks the shorter, almost as good as checking all ten at a fraction of the effort",
    stands_for: "power of two choices: sampled state",
  },
  {
    analogy: "“Surnames A–M always use till 3”: the point isn’t balance, it’s that the same person lands at the same till every time",
    stands_for: "hashing: affinity",
  },
];

export const ROUND_ROBIN_CODE = `class RoundRobin(private val backends: List<Backend>) {
    private val counter = AtomicLong(0)

    // Math.floorMod keeps it correct when the counter eventually overflows to negative.
    fun next(): Backend = backends[Math.floorMod(counter.getAndIncrement(), backends.size.toLong()).toInt()]
}`;

export const WEIGHTS_EXAMPLE = `api-1  weight 4     ← 16-core box
api-2  weight 1     ← 4-core box
api-3  weight 1     ← canary at ~14% of traffic`;

export const LEAST_CONNECTIONS_CODE = `fun leastConnections(backends: List<Backend>): Backend =
    backends.minBy { it.inFlight.get() }        // in-flight count = work in progress, not arrivals`;

export const P2C_CODE = `fun powerOfTwoChoices(backends: List<Backend>): Backend {
    val a = backends.random()
    val b = backends.random()
    return if (a.inFlight.get() <= b.inFlight.get()) a else b
}`;

export const P2C_ROWS: DataTableRow[] = [
  { key: "random", cells: ["Pure random", <code key="c">~log n / log log n</code>] },
  { key: "two", cells: [<strong key="s">Two random choices</strong>, <code key="c">~log log n</code>] },
  { key: "all", cells: ["Checking all n", "optimal"] },
];

export const HASH_VARIANTS: DataTableRow[] = [
  {
    key: "ip",
    cells: [
      "Source-IP / 5-tuple hash",
      "L4 stickiness. Uneven behind corporate NAT/CGNAT, where a whole office shares one IP, and broken by mobile clients changing IP.",
    ],
  },
  {
    key: "ring",
    cells: ["Ring hash (consistent hashing)", "Adding or removing a backend remaps only ~1/N of keys instead of nearly all."],
  },
  { key: "maglev", cells: ["Maglev", "Google’s lookup-table hashing: better balance than a ring plus constant-time lookup."] },
  {
    key: "bounded",
    cells: ["Bounded-load consistent hashing", "Caps any node’s share and spills the overflow onto the next, fixing hashing’s worst weakness."],
  },
];

export const MACHINERY: DataTableRow[] = [
  {
    key: "health",
    cells: [
      "Health checks",
      "Active probes (/health) remove dead backends. Passive/outlier detection ejects backends that are failing or slow while still passing their probe, which is the more common real failure.",
    ],
  },
  {
    key: "slow-start",
    cells: [
      "Slow start / warm-up",
      "Ramps a newly added backend’s share over ~30 s, so a cold JVM isn’t hit at full rate and a restarted node doesn’t get stampeded by least connections.",
    ],
  },
  {
    key: "draining",
    cells: [
      "Connection draining",
      "On shutdown, stop new requests but let in-flight ones finish. This is what makes zero-downtime deploys possible.",
    ],
  },
  {
    key: "circuit",
    cells: [
      "Circuit breaking / max connections",
      "Caps concurrent requests per backend, so an overloaded node sheds load instead of queueing to death.",
    ],
  },
  {
    key: "retries",
    cells: [
      "Retries with a budget",
      "A retry to a different backend rescues a one-off tail event; unbudgeted retries turn a partial outage into a total one.",
    ],
  },
];

export const DEFAULTS: DataTableRow[] = [
  { key: "nginx", cells: ["nginx", "Round robin", "least_conn, ip_hash, hash … consistent, random two least_conn"] },
  { key: "haproxy", cells: ["HAProxy", "Round robin", "leastconn, source, uri, hdr(), random"] },
  { key: "envoy", cells: ["Envoy", <strong key="d">Weighted least request (P2C)</strong>, "Round robin, ring hash, Maglev, random"] },
  { key: "alb", cells: ["AWS ALB", "Round robin", "Least outstanding requests"] },
  { key: "nlb", cells: ["AWS NLB", "5-tuple flow hash", "—"] },
  { key: "grpc", cells: ["gRPC", "pick_first", "round_robin, weighted_round_robin, xDS policies"] },
  { key: "spring", cells: ["Spring Cloud LoadBalancer", "Round robin", "Random, custom"] },
  { key: "linkerd", cells: ["Linkerd", "Peak EWMA", "—"] },
];

// ── How to decide ────────────────────────────────────────────────────────────

export const RR = "Round robin";
export const LC = "Least connections / P2C";
export const HASH = "Hash";
export const DECIDE_OPTIONS = [RR, LC, HASH];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How uniform is request cost?",
    answers: { [RR]: "Very: same handler, same shape", [LC]: "Highly variable", [HASH]: "Irrelevant" },
    examples: {
      [RR]: "A token-validation endpoint doing one Redis lookup",
      [LC]: "A search API where some queries scan far more than others",
      [HASH]: "A cache tier keyed by object ID",
    },
  },
  {
    question: "Are connections long-lived?",
    answers: { [RR]: "No, short HTTP/1.1 requests", [LC]: "Yes: WebSocket, gRPC, HTTP/2", [HASH]: "Either" },
    examples: {
      [RR]: "A REST API behind an L7 proxy",
      [LC]: "A chat service where connections last hours, so per-connection fairness is meaningless",
      [HASH]: "Sharded stateful backends",
    },
  },
  {
    question: "Are backends identical?",
    answers: { [RR]: "Yes", [LC]: "No, or unpredictably degraded", [HASH]: "Either: the key decides, not capacity" },
    examples: {
      [RR]: "An autoscaling group of one instance type",
      [LC]: "A mixed-instance fleet after a partial migration",
      [HASH]: "A cache tier keyed by object ID, whatever the instance sizes",
    },
  },
  {
    question: "Do you need the same key on the same backend?",
    answers: { [RR]: "No", [LC]: "No", [HASH]: "Yes" },
    examples: {
      [RR]: "A stateless API",
      [LC]: "A stateless API",
      [HASH]: "A CDN edge cache, or a stateful game server per match",
    },
  },
  {
    question: "How many independent balancers decide?",
    answers: { [RR]: "Any", [LC]: "Many: prefer P2C", [HASH]: "Any: hashing is consistent by construction" },
    examples: {
      [RR]: "One ingress",
      [LC]: "Sidecars in a mesh, each with a partial view",
      [HASH]: "Client-side sharded routing",
    },
  },
  {
    question: "Is one key hot?",
    answers: {
      [RR]: "Not key-aware, so a hot key’s requests spread like any others",
      [LC]: "Handles it: the busy node stops being chosen",
      [HASH]: "Fails: hashing can’t split one key",
    },
    examples: {
      [RR]: "One big customer’s calls landing on every backend in turn",
      [LC]: "A viral endpoint spread across the fleet",
      [HASH]: "One celebrity’s profile key cooking one cache node; splitting it takes key salting, not a better hash",
    },
  },
];

export const SYMPTOMS: DataTableRow[] = [
  { key: "restart", cells: ["Restarted nodes get hammered and time out", "Slow start"] },
  { key: "deploy", cells: ["Deploys drop in-flight requests", "Connection draining"] },
  { key: "health", cells: ["A node passes /health but returns errors or is very slow", "Outlier detection (passive health)"] },
  { key: "dependency", cells: ["One slow dependency takes the whole fleet down", "Circuit breaking + concurrency caps"] },
  { key: "small", cells: ["A small failure becomes a large one", "Retry budgets"] },
  { key: "az", cells: ["Cross-AZ latency and bandwidth cost", "Zone-aware routing with spill-over"] },
];

export const MISTAKES: Pitfall[] = [
  { mistake: "Round robin with long-lived connections", consequence: "Connections balance, requests don’t. One backend can carry most of the actual work." },
  { mistake: "Round robin with highly variable request cost", consequence: "Slow requests pile onto already-busy nodes." },
  { mistake: "Least connections with no slow start", consequence: "Every restarted node is stampeded because empty looks idle." },
  {
    mistake: "Least connections across many independent balancers",
    consequence: "Each optimises its own view; the aggregate is unbalanced. Use P2C.",
  },
  { mistake: "Trusting stale load data", consequence: "Confidently wrong routing is worse than random." },
  { mistake: "Static weights as a load-adaptation mechanism", consequence: "Weights describe intended capacity, not current health." },
  {
    mistake: "Source-IP hash for session affinity",
    consequence: "Whole offices behind one NAT land on one backend; mobile IPs change mid-session.",
  },
  { mistake: "Expecting hashing to balance load", consequence: "It balances keys. A hot key still cooks one backend." },
  { mistake: "Active health checks only", consequence: "A backend that’s slow-but-alive keeps receiving traffic." },
  { mistake: "Unbudgeted retries", consequence: "A struggling fleet receives multiplied traffic exactly when it can least absorb it." },
  { mistake: "Hard-pinning to the local zone", consequence: "A deliberate hot spot when replica counts per zone are uneven." },
  {
    mistake: "Sticky sessions instead of externalised state",
    consequence: "Lumpy deploys and scale-in, and lost sessions. Externalise the state instead.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>The choice is information vs cost.</strong> Better placement needs backend state; stale state is worse than none.
  </>,
  <>
    <strong>Round robin balances arrivals, least connections balances work in progress.</strong> The second is what you actually
    want whenever request cost varies.
  </>,
  <>
    <strong>Long-lived connections break connection-level balancing entirely.</strong> Balance per request, not per connection.
  </>,
  <>
    <strong>P2C gets almost all the benefit of global knowledge from two random samples</strong>, which is why meshes default to it.
  </>,
  <>
    <strong>Weights are static; load is dynamic.</strong> Use weights for known asymmetry, not adaptation.
  </>,
  <>
    <strong>Hashing is for affinity, not balance</strong>, and it cannot split a hot key.
  </>,
  <>
    <strong>Slow start, draining, outlier detection and retry budgets affect real-world balance more than the algorithm choice does.</strong>
  </>,
];
