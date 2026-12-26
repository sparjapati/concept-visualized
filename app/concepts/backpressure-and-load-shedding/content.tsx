import type { DecisionRow } from "@/components/concept/decision-table";

export const OPTIONS = ["Backpressure","Load shedding"];
export const DECISIONS: DecisionRow[] = [
  {
    "question": "Can the source wait?",
    "answers": {
      "Backpressure": "It can pause and resume safely.",
      "Load shedding": "Waiting would exhaust resources or miss a deadline."
    },
    "examples": {
      "Backpressure": "An importer reads the next file block only after workers request it.",
      "Load shedding": "A search API rejects excess requests before running expensive queries."
    }
  },
  {
    "question": "What happens to excess demand?",
    "answers": {
      "Backpressure": "Retained input can be processed later.",
      "Load shedding": "The caller needs an immediate outcome."
    },
    "examples": {
      "Backpressure": "A log consumer leaves records on a durable stream.",
      "Load shedding": "A video service skips generating optional live previews under load."
    }
  }
];

export const PITFALLS = [
  {
    "mistake": "Measuring only queue depth",
    "consequence": "A bounded queue can stay flat while rejections rise. Track rejected and completed work too."
  },
  {
    "mistake": "Assuming a paused source has infinite storage",
    "consequence": "The backlog can fill upstream storage or exceed retention."
  },
  {
    "mistake": "Retrying every rejection immediately",
    "consequence": "Retries add traffic exactly when spare capacity is lowest."
  }
];
export const TAKEAWAYS = [
  "Excess work must wait, be rejected or be removed from demand.",
  "Backpressure depends on a producer that can respond to capacity signals.",
  "Bound waiting by the time callers can afford and measure useful completions."
];
