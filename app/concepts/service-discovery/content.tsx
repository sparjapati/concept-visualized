import type { DecisionRow } from "@/components/concept/decision-table";

export const OPTIONS = ["Client-side","Server-side"];
export const DECISIONS: DecisionRow[] = [
  {
    "question": "Who controls the callers?",
    "answers": {
      "Client-side": "Teams can deploy a common discovery library.",
      "Server-side": "Consumers need one stable interface."
    },
    "examples": {
      "Client-side": "A Java fleet shares one Eureka client configuration.",
      "Server-side": "Mobile clients call an API through a managed gateway."
    }
  },
  {
    "question": "Where should routing policy change?",
    "answers": {
      "Client-side": "Callers need local selection logic.",
      "Server-side": "Operators need a central rollout."
    },
    "examples": {
      "Client-side": "A worker selects a nearby replica using its own timings.",
      "Server-side": "A proxy shifts traffic between two backend versions."
    }
  }
];

export const PITFALLS = [
  {
    "mistake": "Calling the registry for every request",
    "consequence": "An outage in discovery now blocks every call, even to healthy servers."
  },
  {
    "mistake": "Treating lease expiry as instant failover",
    "consequence": "Clients can retain stale snapshots and open connections after a registry change."
  },
  {
    "mistake": "Registering before readiness",
    "consequence": "The new endpoint receives calls while its dependencies are still warming up."
  }
];
export const TAKEAWAYS = [
  "Track actual health, registry membership and cached routes independently.",
  "Choose where discovery runs separately from how updates arrive.",
  "Measure the interval from failure to the last call sent to the dead endpoint."
];
