/** Text and data for the monolith vs microservices page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const OFFICE_ANALOGY: AnalogyItem[] = [
  { analogy: "a monolith is one open-plan office sharing one filing cabinet", stands_for: "one process, one database" },
  { analogy: "you shout across the room to ask a colleague", stands_for: "an in-process function call: instant, can’t get lost" },
  { analogy: "rearranging desks means moving the whole office at once", stands_for: "one deploy for everything" },
  { analogy: "when the fire alarm goes off, everybody leaves", stands_for: "one crash takes down every feature" },
  { analogy: "microservices are separate departments, each with its own locked cabinet", stands_for: "each service owns its database" },
  { analogy: "Sales can’t open the Warehouse’s cabinet; it sends a memo and waits", stands_for: "an API call over the network" },
  { analogy: "memos take time, get lost, or sit unanswered while the Warehouse is at lunch", stands_for: "latency, timeouts, partial failure" },
  { analogy: "both sides must agree on the memo’s format", stands_for: "the API contract" },
  { analogy: "a flood in the Warehouse doesn’t close Sales", stands_for: "fault isolation" },
];

export const KITCHEN_ANALOGY: AnalogyItem[] = [
  { analogy: "a small restaurant with three chefs shares one kitchen and one fridge", stands_for: "one small team, one process, one database" },
  { analogy: "walls between their stations would only separate people who talk constantly", stands_for: "premature service boundaries" },
  { analogy: "a big caterer with dozens of stations at wildly different volume gives each its own stall, fridge and staff", stands_for: "many teams, different scaling: a service, database and team each" },
  { analogy: "and now needs an ordering system to make it feel like one meal", stands_for: "APIs, messaging and sagas to coordinate" },
];

export const BOUNDARY_COSTS: DataTableRow[] = [
  row("latency", "Latency", "Nanoseconds", "About 0.5 ms round trip in one data center, plus serialization: roughly 1 ms per call"),
  row("failure", "Failure", "It returns or throws, and you know which", <>It can time out, leaving you not knowing whether the work happened</>),
  row("partial", "Partial failure", "The process is up or down as a whole", "One service can be down, slow, or mid-deploy while the rest run"),
  row("txn", "Transactions", "One database, one ACID transaction", "No shared transaction: sagas, the outbox, eventual consistency"),
  row("joins", "Queries across entities", <>A <code>JOIN</code></>, "Call several APIs and join in code, or keep a copy of the other service’s data"),
  row("refactor", "Moving a boundary", "Move a class; the compiler checks every caller", "Version the API; keep old and new working until every caller has moved"),
  row("debug", "Debugging", "One stack trace, one log", "Distributed tracing across services, correlated logs"),
];

export const MONOLITH = "Lean monolith";
export const MICRO = "Lean microservices";
export const DECIDE_OPTIONS = [MONOLITH, MICRO];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How many teams ship this system?",
    answers: { [MONOLITH]: "One team, roughly under 10–15 engineers", [MICRO]: "Many teams that must ship on independent schedules" },
    examples: {
      [MONOLITH]: "A startup’s 6 engineers building their first product",
      [MICRO]: "Dozens of teams at a large retailer, each owning search, cart, payments or recommendations",
    },
  },
  {
    question: "Do parts have very different scaling needs?",
    answers: { [MONOLITH]: "No: everything scales together", [MICRO]: "Yes: one part needs far more capacity" },
    examples: { [MONOLITH]: "An internal HR tool where every page gets similar, modest traffic", [MICRO]: "Video transcoding needing 50× the compute of the login service" },
  },
  {
    question: "Do most operations need transactions across entities?",
    answers: { [MONOLITH]: "Yes: one database beats sagas", [MICRO]: "No: entities are separate; eventual consistency is fine" },
    examples: {
      [MONOLITH]: "A banking core where a transfer updates accounts, ledger and limits atomically",
      [MICRO]: "A social feed where a like count lagging a second behind is fine",
    },
  },
  {
    question: "Must one part’s failure leave the rest running?",
    answers: { [MONOLITH]: "Less critical", [MICRO]: "Yes: fault isolation matters" },
    examples: { [MONOLITH]: "A back-office tool used by 20 people in office hours", [MICRO]: "A shop where a recommendations outage must not stop checkout" },
  },
  {
    question: "Is the domain still being figured out?",
    answers: { [MONOLITH]: "Yes: early boundaries are expensive to redraw", [MICRO]: "No: subdomain boundaries are stable" },
    examples: {
      [MONOLITH]: "A product still searching for what customers will pay for",
      [MICRO]: "A mature marketplace whose payments, catalogue and shipping have been stable for years",
    },
  },
  {
    question: "Is the tooling in place (CI/CD per service, tracing, central logs, service discovery)?",
    answers: { [MONOLITH]: "Not yet: that overhead can dominate the coding", [MICRO]: "Yes: running many services is already routine" },
    examples: { [MONOLITH]: "A team deploying one app by hand to two VMs", [MICRO]: "A company with a platform team, Kubernetes and tracing on every request" },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A service is an independently deployable process</strong> that owns its data and is reached only over the network; a
    module in a monolith is reached by a function call.
  </>,
  <>
    <strong>The network boundary costs</strong> latency, partial failure, ambiguous timeouts, and the loss of cross-entity
    transactions and joins.
  </>,
  <>
    <strong>Availability compounds</strong> across synchronous calls: five services at 99.9% give a request 99.5%.
  </>,
  <>
    <strong>A monolith’s shared process</strong> means one leak or runaway module takes down everything, and every change ships with
    everyone else’s.
  </>,
  <>
    <strong>A distributed monolith</strong> (shared tables, lock-step deploys, long synchronous chains) pays the network’s costs
    without the independence.
  </>,
  <>
    <strong>Start with a modular monolith; extract services when a specific pain demands it,</strong> with the strangler fig, along
    team lines.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Splitting by technical layer or by table",
    consequence:
      "A “validation service”, a “data service” or one service per entity means every feature changes several services and every page makes a string of calls. Draw boundaries around business capabilities (ordering, payments, shipping) that one team can change end to end.",
  },
  {
    mistake: "Sharing a library of domain models between services",
    consequence:
      "Changing a class in the shared jar forces every service to upgrade and redeploy together, the lockstep you split to escape. Share only stable technical code (logging, auth clients); let each service own its own view of the data it receives.",
  },
  {
    mistake: "Changing an API in place, without a compatibility plan",
    consequence:
      "Renaming a field or making one required breaks callers the moment it deploys, and they deploy on their own schedule. Make changes additive, have consumers ignore fields they don’t know, version real breaks, and catch them with consumer-driven contract tests.",
  },
  {
    mistake: "Retrying at every layer",
    consequence:
      "Three attempts at each of three layers is 27 calls to the bottom service for one user request, arriving exactly when it is struggling: a retry storm. Retry at one layer, with backoff, jitter and a retry budget, and let the others fail fast.",
  },
  {
    mistake: "Going distributed without request tracing",
    consequence:
      "A failed checkout becomes a search through five services’ logs with nothing to join them on. Propagate a trace context (the W3C traceparent header, which OpenTelemetry uses) on every call and message, and log the trace id.",
  },
];
