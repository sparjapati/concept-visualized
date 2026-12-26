import type { DecisionRow } from "@/components/concept/decision-table";

export const TIMELINE = [
  ["0–4 seconds", "All 400/s still go to A and fail.", "200/s reach B. The other 200/s still go to A."],
  ["4–10 seconds", "The router removes A. B needs six more seconds to take over.", "B handles all 400/s."],
  ["From 10 seconds", "B handles all 400/s.", "B continues serving all requests."],
  ["Total lost by 10s", "4,000 requests", "800 requests"],
].map(cells => ({ key: cells[0], cells }));

export const DECISIONS: DecisionRow[] = [
  {
    question: "How much interruption can the operation tolerate?",
    answers: { Single: "A repair window is acceptable.", "Active-passive": "A short promotion gap is acceptable.", "Active-active": "Healthy paths must keep serving during detection." },
    examples: { Single: "A nightly report can restart tomorrow.", "Active-passive": "A publishing tool can pause saves briefly.", "Active-active": "A product catalogue must keep serving visitors during a host failure." },
  },
  {
    question: "Can multiple instances safely perform the same role?",
    answers: { Single: "One owner and manual recovery are sufficient.", "Active-passive": "Only one owner may write at a time.", "Active-active": "Work is stateless or concurrent updates have explicit rules." },
    examples: { Single: "An internal archive runs one compactor.", "Active-passive": "A ledger uses a fenced primary and a replicated standby.", "Active-active": "Stateless image servers read immutable files." },
  },
];

export const PITFALLS = [
  { mistake: "Counting replicas without checking placement", consequence: "One power or network fault can take every copy offline. Inspect the actual placement after a rollout." },
  { mistake: "Promoting a writer just because a probe timed out", consequence: "A partitioned writer may still accept requests. Enforce exclusive ownership at the storage layer before accepting new writes." },
  { mistake: "Sizing the fleet only for normal load", consequence: "The remaining servers can overload as soon as the router sends them the failed server’s traffic." },
  { mistake: "Counting every HTTP 200 as a success", consequence: "An empty catalogue or an incorrect balance can still return 200. Measure the result the user needed." },
];

export const TAKEAWAYS = [
  "Define the user operation, the fault to survive and the acceptable interruption.",
  "Separate replicas across failure domains and check every required dependency.",
  "Budget for detection, routing, promotion and the capacity left after failure.",
  "Rehearse recovery under peak load and verify both successful responses and correct data.",
];
