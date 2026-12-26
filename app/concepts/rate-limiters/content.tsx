/** Text and data for the rate limiters page, kept apart from its layout in page.tsx. */
import {
  Activity,
  Ban,
  Calculator,
  ChartLine,
  Check,
  Cpu,
  Cylinder,
  FileCog,
  Gauge,
  History,
  Inbox,
  Layers,
  Network,
  Percent,
  Radio,
  Scale,
  Server,
  ShieldCheck,
  Split,
  Timer,
  Unplug,
  Upload,
  User,
  Zap,
} from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { FlowStep } from "@/components/viz/flow-chain";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const GOALS = [
  { icon: ShieldCheck, text: "Protect downstream services from overload." },
  { icon: Scale, text: "Ensure fair resource sharing between clients." },
  { icon: Unplug, text: "Prevent cascading failures." },
  { icon: Gauge, text: "Scale to millions of requests per second." },
  { icon: Timer, text: "Minimize the latency added to every request." },
  { icon: Network, text: "Avoid centralized bottlenecks." },
];

export const FIXED_WINDOW_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A doorman lets in at most 100 guests an hour and clicks a hand counter for each one",
    stands_for: "one counter per key, compared against the limit",
  },
  {
    analogy: "On the hour, every hour, he zeroes the counter, however busy the last minute was",
    stands_for: "the counter resets when the window rolls over",
  },
  {
    analogy: "A coach party of 100 arrives at 8:59 and is let in, and another 100 arrive at 9:00 and are let in too",
    stands_for: "a burst of up to twice the limit across a window boundary",
  },
];

export const TOKEN_BUCKET_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A bowl by the club door holds at most 10 wristbands",
    stands_for: "the bucket’s capacity, which is the largest burst allowed",
  },
  {
    analogy: "A member of staff drops in one new wristband every second, but never more than the bowl holds",
    stands_for: "the fixed refill rate, capped at capacity",
  },
  {
    analogy: "Each guest takes one wristband to get in",
    stands_for: "each request consumes one token",
  },
  {
    analogy: "A group of 10 arriving together all walk straight in if the bowl is full",
    stands_for: "a burst up to the bucket size is allowed instantly",
  },
  {
    analogy: "With the bowl empty, the next guest is turned away, or waits by the door for the next wristband",
    stands_for: "the request is rejected (or delayed) until a token refills",
  },
  {
    analogy: "Over a whole night, guests can’t get in faster than wristbands are added",
    stands_for: "the long-term average rate is capped",
  },
];

// ── How to decide ────────────────────────────────────────────────────────────

export const FW = "Fixed window";
export const SWL = "Sliding-window log";
export const SWC = "Sliding-window counter";
export const TB = "Token bucket";
export const LB = "Leaky bucket";
export const ALGORITHMS = [FW, SWL, SWC, TB, LB];

export const ALGORITHM_ROWS: DecisionRow[] = [
  {
    question: "Can the downstream take a burst from one client?",
    answers: {
      [FW]: "Yes, even up to twice the limit across a window boundary",
      [SWL]: "Only up to the limit, in any window, with no boundary burst",
      [SWC]: "Up to about the limit; the boundary burst is smoothed out",
      [TB]: "Yes, a controlled burst up to the bucket size, then the average rate",
      [LB]: "No: it needs a smooth, constant rate with no burst at all",
    },
    examples: {
      [FW]: "An internal reporting API capped at 1,000 calls an hour, where a brief double burst is harmless",
      [SWL]: "Login attempts: at most 5 per account in any 15 minutes, with no way to squeeze in 10",
      [SWC]: "A public API allowing each key 100 requests a minute",
      [TB]: "A mobile app that fires several calls at once when a screen opens, then goes quiet",
      [LB]: "Forwarding SMS to a carrier that accepts a fixed number of messages a second",
    },
  },
  {
    question: "How exact must the limit be?",
    answers: {
      [FW]: "Loose is fine",
      [SWL]: "Exact",
      [SWC]: "Close is enough; slight drift in edge cases is acceptable",
      [TB]: "The long-term average must hold; short bursts above it are fine",
      [LB]: "The output rate must be exactly constant",
    },
    examples: {
      [FW]: "A free tier’s 10,000 calls a day",
      [SWL]: "OTP verification: 3 tries per phone number in any 10 minutes",
      [SWC]: "Per-IP limits at an API gateway",
      [TB]: "Per-customer API throttling with a burst allowance, as Stripe and AWS API Gateway use",
      [LB]: "Feeding a legacy system that processes a fixed number of transactions a second",
    },
  },
  {
    question: "How much state per key can you afford at your request volume?",
    answers: {
      [FW]: "One counter per key, whatever the volume",
      [SWL]: "One timestamp per request in the window, so memory grows with volume",
      [SWC]: "Two counters per key: fixed-window memory cost",
      [TB]: "A token count per key, plus when it last refilled",
      [LB]: "A queue of waiting requests per key, up to the bucket size",
    },
    examples: {
      [FW]: "Millions of API keys, each a single counter in Redis",
      [SWL]: "A handful of password-reset attempts per account",
      [SWC]: "High-traffic API keys where a timestamp per request would be too much memory",
      [TB]: "Per-user limits in an API gateway",
      [LB]: "One queue per tenant in front of a shared worker",
    },
  },
  {
    question: "Can an accepted request wait, or must it be answered now?",
    answers: {
      [FW]: "Answered now: allowed or rejected immediately",
      [SWL]: "Answered now",
      [SWC]: "Answered now",
      [TB]: "Usually answered now; it can instead be delayed until a token refills",
      [LB]: "It can wait: as a real queue, accepted requests pick up latency",
    },
    examples: {
      [FW]: "A search endpoint returning HTTP 429 Too Many Requests",
      [SWL]: "Rejecting a sixth login attempt outright",
      [SWC]: "An API gateway returning 429 with a Retry-After header",
      [TB]: "A client SDK that waits for a token rather than failing the call",
      [LB]: "A webhook dispatcher that queues a burst and delivers it at a steady pace",
    },
  },
  {
    question: "How simple must it be to build?",
    answers: {
      [FW]: "Simplest: one counter that resets",
      [SWL]: "Simple logic, but the stored log grows",
      [SWC]: "A little arithmetic over two counters",
      [TB]: "Refill arithmetic on every request",
      [LB]: "A queue and something draining it at a fixed rate",
    },
    examples: {
      [FW]: "A first limiter built in an afternoon on a Redis counter that expires with the window",
      [SWL]: "A sorted set of timestamps per key",
      [SWC]: "Two counters per key with a weighted sum",
      [TB]: "An in-process limiter inside one service instance",
      [LB]: "A worker that takes one job off a bounded queue every 100 ms",
    },
  },
];

// ── Problems with Redis-based rate limiting ──────────────────────────────────

export const REDIS_FLOW: FlowStep[] = [
  { label: "Client", icon: User },
  { label: "Redis", detail: "increment + check", icon: Cylinder, tone: "side" },
  { label: "Decision", detail: "allow / reject", icon: Split, tone: "primary" },
  { label: "Service", icon: Server, tone: "success" },
];

export const WITH_REDIS_HOP: FlowStep[] = [
  { label: "Client", icon: User },
  { label: "Redis", icon: Cylinder, tone: "side" },
  { label: "Service", icon: Server },
];

export const WITHOUT_HOP: FlowStep[] = [
  { label: "Client", icon: User },
  { label: "Service", icon: Server },
];

export const HOP_COSTS = ["Request latency", "Network traffic", "CPU usage"];

export const REDIS_OPERATIONS = ["Sharding", "Replication", "Failover", "Monitoring", "Capacity planning", "Scaling"];

// ── Uber's control-plane design ──────────────────────────────────────────────

export const DATA_PLANE_NEEDS = ["Extremely fast", "No remote dependency", "No Redis", "No centralized coordination"];

export const CONTROL_PLANE_JOBS = ["Collecting traffic metrics", "Computing rate limits", "Distributing updated policies"];

export const PROXY_JOBS = ["Count requests.", "Apply the current rate limiting policy.", "Report traffic statistics periodically."];

export const ZONE_A_HOSTS = [
  { name: "Host A", rps: 120 },
  { name: "Host B", rps: 180 },
  { name: "Host C", rps: 100 },
];

export const ZONE_TOTALS = [
  { name: "Zone A", rps: 400 },
  { name: "Zone B", rps: 700 },
  { name: "Zone C", rps: 300 },
];

export const DROP_EXAMPLE: FlowStep[] = [
  { label: "Incoming", detail: "100 requests", icon: Inbox },
  { label: "Reject 17", icon: Ban, tone: "failure" },
  { label: "Allow 83", icon: Check, tone: "success" },
];

export const WHY_PROBABILISTIC = [
  "No synchronization between proxies.",
  "No distributed counters.",
  "No global locks.",
  "Extremely scalable.",
  "Constant-time decision for every request.",
];

export const TOKEN_BUCKET_SYNC = [
  "Token refill rates must be synchronized.",
  "Configuration must be pushed continuously.",
  "Distributed coordination becomes more complicated.",
];

export const SINGLE_POLICY: FlowStep[] = [
  { label: "Single policy", icon: Radio, tone: "side" },
  { label: "Drop percentage", icon: Percent, tone: "primary" },
];

export const METRIC_FLOW: FlowStep[] = [
  { label: "Proxy", icon: Network },
  { label: "Traffic statistics", icon: Activity, tone: "primary" },
  { label: "Zone aggregator", icon: Layers, tone: "primary" },
  { label: "Global controller", icon: Cpu, tone: "primary" },
  { label: "Updated drop ratio", icon: Percent, tone: "side" },
  { label: "Zone aggregator", icon: Layers, tone: "side" },
  { label: "Proxy", icon: Network, tone: "side" },
];

export const SPIKE_FLOW: FlowStep[] = [
  { label: "Traffic spike", icon: Zap, tone: "failure" },
  { label: "Proxy", icon: Network },
  { label: "Aggregator", icon: Layers },
  { label: "Controller", icon: Cpu },
  { label: "Updated policy", icon: Percent, tone: "side" },
  { label: "Proxies", icon: Network, tone: "side" },
];

export const FAILURE_BEHAVIOUR = [
  "Existing policies continue to be used.",
  "No new policies are distributed.",
  "The system fails open instead of blocking all traffic.",
];

export const MANUAL_CONFIG = `
caller: pricing-service
target: maps-service
limit: 5000 RPS`;

export const CONFIGURATOR: FlowStep[] = [
  { label: "Collect historical traffic", icon: History },
  { label: "Analyze usage patterns", icon: ChartLine },
  { label: "Compute safe rate limits", icon: Calculator },
  { label: "Generate updated configurations", icon: FileCog },
  { label: "Push them to controllers", icon: Upload, tone: "side" },
];

export const ADVANTAGES = [
  "No Redis dependency in the request path.",
  "Extremely low request latency.",
  "Horizontally scalable.",
  "No centralized request bottleneck.",
  "Simple local decision making.",
  "Global visibility through aggregated metrics.",
  "Automatic policy updates.",
  "Easy integration with service mesh proxies.",
];

export const LIMITATIONS = [
  "Decisions are eventually consistent.",
  "Sudden spikes are handled with a small delay.",
  "Accuracy depends on metric reporting frequency.",
  "Random dropping may reject some otherwise acceptable requests.",
  "Requires a control plane infrastructure.",
];

export const TRADITIONAL_PATH: FlowStep[] = [
  { label: "Request", icon: User },
  { label: "Redis", icon: Cylinder, tone: "side" },
  { label: "Decision", icon: Split },
  { label: "Application", icon: Server },
];

export const UBER_REQUEST_PATH: FlowStep[] = [
  { label: "Request", icon: User },
  { label: "Local decision", icon: Split, tone: "success" },
  { label: "Application", icon: Server },
];

export const UBER_BACKGROUND: FlowStep[] = [
  { label: "Collect metrics", icon: Activity, tone: "primary" },
  { label: "Global controller", icon: Cpu, tone: "primary" },
  { label: "Compute policy", icon: Calculator, tone: "primary" },
  { label: "Distribute policy", icon: Upload, tone: "side" },
];

export const TRAD = "Traditional Redis limiter";
export const UBER = "Uber’s architecture";

export const ARCHITECTURE_ROWS: DecisionRow[] = [
  {
    question: "Can every request afford a round trip to a shared store?",
    answers: {
      [TRAD]: "Yes: a per-request Redis lookup",
      [UBER]: "No: a local decision, with no network call",
    },
    examples: {
      [TRAD]: "A B2B API limiting each customer to 100 requests a minute, where a Redis round trip is small next to the request itself",
      [UBER]: "A pricing service calling a maps service inside a large service mesh, on a tight latency budget",
    },
  },
  {
    question: "How much latency can the limiter add?",
    answers: {
      [TRAD]: "Some: high latency, from the extra hop",
      [UBER]: "Almost none: very low latency",
    },
    examples: {
      [TRAD]: "A report-export endpoint that takes seconds anyway",
      [UBER]: "One user action that fans out into dozens of internal calls, each of which would pay the limiter’s cost again",
    },
  },
  {
    question: "Can one shared component absorb an update for every request?",
    answers: {
      [TRAD]: "It must: every request updates Redis, so Redis is the bottleneck",
      [UBER]: "It can’t: only aggregated metrics are shared, so there is no centralized bottleneck",
    },
    examples: {
      [TRAD]: "A few thousand requests a second, which one Redis cluster handles comfortably",
      [UBER]: "500 million requests a second, which would mean 500 million Redis counter updates a second",
    },
  },
  {
    question: "Must the count be exact at every moment?",
    answers: {
      [TRAD]: "Yes: strongly consistent counters",
      [UBER]: "No: eventually consistent metrics are enough",
    },
    examples: {
      [TRAD]: "A paid plan that must block at exactly 10,000 calls a day",
      [UBER]: "Shedding excess load to protect a downstream service, where running a little over for a second is fine",
    },
  },
  {
    question: "What infrastructure are you prepared to run?",
    answers: {
      [TRAD]: "Redis clusters, with their operational overhead",
      [UBER]: "A lightweight data plane, plus a control plane behind it",
    },
    examples: {
      [TRAD]: "A small team that already operates Redis for caching",
      [UBER]: "A company that already runs a service mesh proxy on every host",
    },
  },
  {
    question: "How far must it scale?",
    answers: {
      [TRAD]: "Only so far: it is difficult to scale",
      [UBER]: "Hyperscale: it is designed for it",
    },
    examples: {
      [TRAD]: "One product’s public API",
      [UBER]: "Every service-to-service call across a company’s zones, at hundreds of millions of requests a second",
    },
  },
];

export const SUMMARY: React.ReactNode[] = [
  <>
    Uber’s distributed rate limiter replaces <strong>centralized request coordination</strong> with a{" "}
    <strong>control-plane architecture</strong>.
  </>,
  <>
    Instead of querying Redis for every request, each proxy makes a <strong>local decision</strong> using the latest
    policy the controller distributed.
  </>,
  <>
    Traffic statistics are <strong>periodically aggregated</strong> to compute new global policies, which are then
    propagated back to the proxies.
  </>,
  <>
    That cuts request latency, removes centralized bottlenecks, and scales to{" "}
    <strong>hundreds of millions of requests per second</strong> while still enforcing global rate limits.
  </>,
  <>
    The price: decisions are <strong>eventually consistent</strong>, so a sudden spike is reined in after a small delay.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Running INCR and EXPIRE as two separate Redis calls",
    consequence:
      "If the process dies between them, the counter has no expiry and the client stays blocked for good; a GET-then-SET check is worse, letting concurrent requests all read the same count. Run both in one Lua script, or create the key with its expiry first (SET key 0 EX 60 NX) and then INCR, which keeps the expiry.",
  },
  {
    mistake: "Keying limits on an IP taken from X-Forwarded-For",
    consequence:
      "Any client can write that header, so an attacker rotates fake IPs and never hits the limit. Read it only from proxies you run, take the address your own proxy appended, and prefer an API key or user id where there is one: a whole office or mobile carrier can share one IP.",
  },
  {
    mistake: "Keeping limits in each instance’s memory",
    consequence:
      "With 10 instances behind a load balancer, a limit of 100/min is really about 1,000/min, and it changes every time autoscaling adds or removes one. Divide the limit by the instance count deliberately, or use a shared store or a control plane like Uber’s.",
  },
  {
    mistake: "Rejecting with 429 and no Retry-After",
    consequence:
      "Clients that don’t know when to come back retry immediately, often in a tight loop, so the limiter spends its capacity rejecting the same callers. Send Retry-After (RFC 6585 allows it on 429) and document the limit headers you return.",
  },
  {
    mistake: "Not deciding what happens when the limiter’s store is down",
    consequence:
      "By default the Redis call throws and every request fails: the protection becomes the outage. Choose per endpoint: fail open with a local fallback limit for ordinary API traffic, fail closed where abuse is the bigger risk, such as login attempts.",
  },
  {
    mistake: "Counting requests when their cost varies wildly",
    consequence:
      "One report export can cost as much as a thousand cheap reads, so a count-based limit either blocks normal use or lets expensive calls through. Charge each request a cost in tokens, as GitHub’s GraphQL API does with points.",
  },
];
