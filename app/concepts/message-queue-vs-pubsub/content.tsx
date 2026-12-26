/** Text and data for the message queue vs pub/sub page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const QUEUE_ANALOGY: AnalogyItem[] = [
  { analogy: "order tickets clipped to a kitchen rail", stands_for: "messages in a queue" },
  { analogy: "whichever cook is free takes the next ticket", stands_for: "competing consumers: each message goes to one" },
  { analogy: "the ticket stays on the spike until the dish goes out", stands_for: "the message is deleted only on ack" },
  { analogy: "a cook collapses mid-dish; after a while the ticket goes back on the rail", stands_for: "visibility timeout, then redelivery" },
  { analogy: "and if they’d already plated half, the dish gets made twice", stands_for: "at-least-once delivery" },
  { analogy: "in a rush, tickets pile up and wait; add cooks to clear them", stands_for: "the queue buffers bursts; scale out consumers" },
];

export const PUBSUB_ANALOGY: AnalogyItem[] = [
  { analogy: "an announcement over the PA system", stands_for: "a published message" },
  { analogy: "everyone in the building hears it", stands_for: "every current subscriber gets a copy" },
  { analogy: "someone in the lift misses it, and nothing is written down", stands_for: "an offline subscriber loses it: no persistence" },
  { analogy: "a newcomer can start listening without the announcer changing anything", stands_for: "publishers don’t know their subscribers" },
];

export const LOG_ANALOGY: AnalogyItem[] = [
  { analogy: "the office minutes book, kept for a while", stands_for: "a retained log" },
  { analogy: "each team reads it with its own bookmark", stands_for: "one offset per consumer group" },
  { analogy: "so every team sees every entry", stands_for: "pub/sub across groups" },
  { analogy: "while members of one team split the pages", stands_for: "a queue within a group" },
  { analogy: "someone back from leave reads on from their bookmark", stands_for: "replay after downtime" },
];

export const SIDE_BY_SIDE: DataTableRow[] = [
  row("who", "Who gets each message", "Exactly one consumer", "Every current subscriber"),
  row("nobody", "If no one’s listening", "It waits until someone consumes it", "It’s lost"),
  row("slow", "If a consumer is slow", "Messages wait; add consumers", "The broker buffers, then drops the subscriber"),
  row("guarantee", "Delivery guarantee", "At-least-once (redelivered until acked)", "At-most-once"),
  row("knows", "Producer knows the consumer?", "Usually: it’s a command for a job type", "No: it announces a fact"),
  row("purpose", "Purpose", "Distribute work", "Broadcast events"),
  row("analogy", "Analogy", "The kitchen ticket rail", "The PA announcement"),
];

export const EVENT_BUS_FLOW = `Publisher → bus → rule: detail-type=OrderPlaced   → Lambda A
                → rule: detail-type=PaymentFailed  → SQS queue
                → rule: catch-all                  → Logging service`;

export const EVENT_BUS: DataTableRow[] = [
  row("who", "Who gets each message", "Every subscriber whose rule matches: a filtered subset of “every subscriber”"),
  row("nobody", "If no one’s listening", "Depends: a managed bus retries and holds it (EventBridge retries for up to 24 hours by default); an in-process bus loses it"),
  row("purpose", "Purpose", "Decouple publishers from reactors, usually with content-based routing to different targets"),
  row("analogy", "Analogy", "A mailroom that reads each letter’s address and routes it to the right department, rather than reading every letter aloud over the PA"),
];

export const SPRING_CODE = `// ApplicationEventPublisher: in-process, pub/sub only, no broker
@Service
class OrderService(private val publisher: ApplicationEventPublisher) {
    fun placeOrder(order: Order) {
        publisher.publishEvent(OrderPlacedEvent(order.id))   // same JVM, same thread by default
    }
}

// JMS: out-of-process, broker-backed, queue OR topic depending on the destination
@Service
class OrderJmsService(private val jmsTemplate: JmsTemplate) {
    fun placeOrder(order: Order) {
        jmsTemplate.convertAndSend("order.queue", order.id)   // held by the broker, survives a restart
    }
}

@Component
class OrderListener {
    @JmsListener(destination = "order.queue")
    fun onOrder(orderId: Long) { /* one of N competing listeners gets each message */ }
}`;

export const SPRING: DataTableRow[] = [
  row("semantics", "Semantics", "Pub/sub only", "Queue or topic, chosen per destination"),
  row("boundary", "Process boundary", "In-process (same JVM)", "Out-of-process (a broker: ActiveMQ, Artemis)"),
  row("durability", "If nobody’s listening", "The event is gone", "Held by the broker until a consumer, or a reconnecting durable subscriber, takes it"),
  row("use", "Typical use", "Decoupling classes inside one app", "Work or notifications across services and instances that must survive a restart"),
];

export const QUEUE = "Lean queue";
export const PUBSUB = "Lean pub/sub";
export const DECIDE_OPTIONS = [QUEUE, PUBSUB];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Should each message be handled once, or by every interested party?",
    answers: { [QUEUE]: "Once, by whichever worker is free", [PUBSUB]: "By every party, each for its own reason" },
    examples: { [QUEUE]: "“Resize this uploaded image”: one worker does it", [PUBSUB]: "“Order placed” → email, analytics and inventory each react" },
  },
  {
    question: "Is it a command or a fact?",
    answers: { [QUEUE]: "A command: the producer knows what job it wants done", [PUBSUB]: "A fact: the producer announces what happened, not who should care" },
    examples: {
      [QUEUE]: "“Send the password-reset email to user 42”",
      [PUBSUB]: "“User 42 changed their address”; a new fraud service subscribes without touching the producer",
    },
  },
  {
    question: "Must a message survive when no consumer is up?",
    answers: { [QUEUE]: "Yes: it waits", [PUBSUB]: "No: only live listeners matter" },
    examples: { [QUEUE]: "Payment-retry jobs queued during a worker deploy", [PUBSUB]: "Live cursor positions in a shared document; a stale one is useless" },
  },
  {
    question: "Must it absorb bursts faster than consumers can go?",
    answers: { [QUEUE]: "Yes: the queue grows, then drains; add workers", [PUBSUB]: "No: each subscriber must keep up or be dropped" },
    examples: { [QUEUE]: "Black Friday orders piling up for fulfilment workers", [PUBSUB]: "Cache-invalidation broadcasts to 20 app servers, each trivially fast" },
  },
  {
    question: "Do late or new consumers need history?",
    answers: { [QUEUE]: "No: once acked, it’s gone", [PUBSUB]: "Then you need durable pub/sub or a log, not basic pub/sub" },
    examples: { [QUEUE]: "Sending emails: nobody re-sends last week’s", [PUBSUB]: "A new analytics service backfilling the last 7 days of orders from Kafka" },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A queue</strong> gives each message to one consumer and keeps it until that consumer acks; <strong>basic pub/sub</strong>{" "}
    gives every current subscriber a copy and keeps nothing.
  </>,
  <>
    <strong>“Consumed once” really means at-least-once:</strong> a consumer that crashes before acking gets its message
    redelivered, so handlers must be idempotent. Poison messages go to a dead-letter queue.
  </>,
  <>
    <strong>A queue absorbs bursts at the cost of latency;</strong> basic pub/sub drops subscribers that are offline or too slow.
  </>,
  <>
    <strong>Queues carry commands to a job type; pub/sub announces facts</strong> to whoever cares, so new consumers don’t change
    the producer.
  </>,
  <>
    <strong>Persistence and one-vs-all delivery are separate properties:</strong> durable subscriptions, SNS → SQS fan-out and
    Kafka consumer groups give you both, which is what most events between services need.
  </>,
  <>
    <strong>An event bus is a component, not a third semantic:</strong> pub/sub with content-based routing, in-process (Spring
    events, no durability) or managed (EventBridge).
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Setting the visibility timeout shorter than the work takes",
    consequence:
      "The message reappears while the first worker is still on it, and a second worker processes it in parallel: duplicates even with no crash. Set the timeout above your slowest processing time, and extend it (SQS ChangeMessageVisibility) for long jobs.",
  },
  {
    mistake: "Consuming from RabbitMQ with no prefetch limit",
    consequence:
      "A prefetch of 0 means unlimited unacknowledged messages, so the broker can push the whole backlog to the first consumer that connects while the others sit idle, and that consumer holds it all in memory. Set basicQos to a small number.",
  },
  {
    mistake: "Having a dead-letter queue nobody watches",
    consequence:
      "Failed messages pile up silently and then expire. On an SQS standard queue a message keeps its original enqueue time when it moves to the DLQ, so with equal retention it can vanish soon after arriving. Alarm on DLQ depth and give the DLQ a longer retention than its source queue.",
  },
  {
    mistake: "Two services sharing one consumer group or one queue",
    consequence:
      "They become competing consumers, so each sees only part of the stream, and nobody notices until a downstream report is short. Give every service its own Kafka group id, or its own queue behind the topic.",
  },
  {
    mistake: "Adding Kafka partitions to a topic keyed for ordering",
    consequence:
      "The default partitioner maps a key by hashing it over the partition count, so after the change new messages for a key can land on a different partition than its earlier ones, and per-key order breaks across the switch. Pick the partition count up front, or migrate to a new topic.",
  },
  {
    mistake: "Putting whole files or large documents in messages",
    consequence:
      "Brokers cap message size, and large messages slow every consumer and every replica. Store the payload in object storage and send its key (the claim-check pattern).",
  },
];
