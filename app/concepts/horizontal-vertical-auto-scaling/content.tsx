import type { DecisionRow } from "@/components/concept/decision-table";

export const OPTIONS = ["Scale up", "Scale out"];
export const DECISIONS: DecisionRow[] = [
  {
    question: "Can the work run independently?",
    answers: { "Scale up": "One process needs more local resources.", "Scale out": "Requests or partitions can run concurrently." },
    examples: { "Scale up": "An in-memory graph must fit in a single process.", "Scale out": "Image workers resize unrelated uploads." },
  },
  {
    question: "What must survive a host failure?",
    answers: { "Scale up": "Restarting the job is acceptable, or failover is provided separately.", "Scale out": "Other instances must keep handling requests." },
    examples: { "Scale up": "A nightly import resumes from its checkpoint.", "Scale out": "A checkout API spreads traffic across zones." },
  },
  {
    question: "Where is the next bottleneck?",
    answers: { "Scale up": "A larger machine can relieve a measured resource limit.", "Scale out": "Each new host adds independently usable capacity." },
    examples: { "Scale up": "More memory keeps a database’s hot pages in cache.", "Scale out": "New render workers each bring their own GPU." },
  },
];

export const SIGNALS = [
  ["CPU-bound API", "CPU utilization or in-flight work", "Average CPU can conceal one saturated worker."],
  ["Queue consumers", "Backlog per ready worker and age of oldest job", "Total queue depth ignores the fleet already draining it."],
  ["Web requests", "Offered requests per ready instance", "Successful throughput stops rising when the service saturates."],
  ["Database-bound API", "Connection waits and database utilization", "More application replicas may open even more connections."],
].map(cells => ({ key: cells[0], cells }));

export const PITFALLS = [
  { mistake: "Counting starting instances as ready", consequence: "A process that still needs to connect, load its model or warm its cache cannot yet carry its advertised share." },
  { mistake: "Scaling on latency alone", consequence: "Slow storage can make every replica slow. Adding replicas can make the storage queue longer." },
  { mistake: "Removing a busy instance immediately", consequence: "In-flight requests fail. Stop assigning new work and let existing requests drain before termination." },
  { mistake: "Treating a forecast as a guarantee", consequence: "A promotion can start early. Keep a reactive policy and protect the service when demand exceeds capacity." },
];

export const TAKEAWAYS = [
  "Measure the resource that limits completed work before choosing a scaling direction.",
  "Scaling up changes one host. Scaling out changes the number of independent workers.",
  "Reactive capacity arrives after demand. Predictable peaks give you time to start workers in advance.",
  "Compare missed requests with instance time, including time spent warming up or waiting through a lull.",
];
