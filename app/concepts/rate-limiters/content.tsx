/** Text and data for the rate limiters page, kept apart from its layout in page.tsx. */
import { Cylinder, Gauge, Network, Scale, ShieldCheck, Timer, Unplug, User, Server, Split } from "lucide-react";
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { FlowStep } from "@/components/viz/flow-chain";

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
