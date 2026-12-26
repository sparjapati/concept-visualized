import type { DecisionRow } from "@/components/concept/decision-table";

export const RECORDS = [
  ["A / AAAA", "Which IPv4 or IPv6 addresses serve this name?", "api.example.com → 192.0.2.10 (A)"],
  ["CNAME", "Which other name should I look up?", "www.example.com → edge.example.net"],
  ["NS", "Which servers manage this zone?", "example.com → ns1.example.net"],
  ["MX", "Where should mail go, in what order?", "10 mail.example.com (lower preference first)"],
  ["TXT", "What text did the domain publish?", "A domain ownership verification token"],
  ["SOA", "What are the zone’s administrative settings?", "Serial number and timers used for updates and negative caching"],
].map(cells => ({ key: cells[0], cells }));

export const DECISIONS: DecisionRow[] = [
  {
    question: "How long can the previous destination keep serving?",
    answers: { Short: "Little overlap is possible.", Long: "Old and new endpoints can coexist." },
    examples: { Short: "A regional API preparing to move traffic in minutes.", Long: "A documentation site with two working mirrors for a week." },
  },
  {
    question: "What happens if the authoritative servers become unreachable?",
    answers: { Short: "Frequent refreshes are acceptable with redundant DNS infrastructure.", Long: "Keeping a usable answer cached matters more than quick updates." },
    examples: { Short: "A traffic steering service with independent DNS providers.", Long: "A static download host with a stable address." },
  },
];

export const PITFALLS = [
  { mistake: "Lowering the TTL at cutover", consequence: "Resolvers may still have the original, longer lifetime. Lower it in advance and allow the previous TTL to elapse." },
  { mistake: "Flushing one laptop and declaring the migration complete", consequence: "A shared recursive resolver may still have the previous answer. Compare several resolvers with the authoritative servers." },
  { mistake: "Treating DNS as a per-request load balancer", consequence: "Clients can share cached answers and reuse connections. Use a proxy or load balancer for decisions on individual requests." },
  { mistake: "Deleting a record before creating its replacement", consequence: "A resolver can cache the absence and keep returning it after the replacement appears." },
];

export const TAKEAWAYS = [
  "Delegation lets each zone owner manage its own records. A recursive resolver follows those referrals for the client.",
  "An address and the referrals used to find it expire independently.",
  "A DNS answer can be valid in cache while the destination is already offline.",
  "Plan for health detection, cache expiry and connection lifetimes when designing failover.",
];
