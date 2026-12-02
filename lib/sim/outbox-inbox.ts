/**
 * The outbox → Kafka → inbox pipeline for one order, as events applied to a pure state:
 *
 * - Order Service writes order 42 and its `OrderPlaced` outbox row (event `e-77`) in one local
 *   transaction.
 * - A publisher claims the outbox row (PROCESSING, claimed_by, lease), produces to Kafka outside
 *   any DB transaction, and marks PUBLISHED only after the ack, and only if it still holds the claim.
 * - Inventory Service inserts `e-77` into its inbox (`ON CONFLICT DO NOTHING`) and reserves stock in
 *   the same transaction, then commits the Kafka offset. A redelivery conflicts and is skipped.
 *
 * `outboxScenario(name)` scripts each failure case as a list of frames. Pure.
 */

export const EVENT_ID = "e-77";
/** Stock one OrderPlaced reserves (2 × SKU-1). */
export const RESERVE_QTY = 2;

export type OutboxStatus = "none" | "PENDING" | "PROCESSING" | "PUBLISHED";

export type PipelineState = {
  order: "none" | "PENDING";
  outbox: { status: OutboxStatus; claimedBy: string | null };
  publisherDown: boolean;
  /** Each publish of e-77 to Kafka. */
  kafka: string[];
  /** Deliveries of e-77 to the consumer so far. */
  deliveries: number;
  /** Deliveries whose offset the consumer has committed. */
  offsetCommitted: number;
  inbox: string[];
  /** Rows the latest inbox insert added: 1 = new event, 0 = duplicate, null = none yet. */
  lastInboxInsert: number | null;
  /** Units of SKU-1 reserved. */
  reserved: number;
};

export type PipelineEvent =
  | { type: "placeOrder" }
  | { type: "claim"; by: string }
  | { type: "produce" }
  | { type: "markPublished"; by: string }
  | { type: "crashPublisher" }
  | { type: "leaseExpires" }
  | { type: "consume"; outcome: "commit" | "crash" }
  | { type: "commitOffset"; outcome: "ok" | "fail" };

export function initialPipeline(): PipelineState {
  return {
    order: "none",
    outbox: { status: "none", claimedBy: null },
    publisherDown: false,
    kafka: [],
    deliveries: 0,
    offsetCommitted: 0,
    inbox: [],
    lastInboxInsert: null,
    reserved: 0,
  };
}

export function apply(s: PipelineState, e: PipelineEvent): PipelineState {
  switch (e.type) {
    case "placeOrder":
      return { ...s, order: "PENDING", outbox: { status: "PENDING", claimedBy: null } };
    case "claim":
      return { ...s, outbox: { status: "PROCESSING", claimedBy: e.by } };
    case "produce":
      return { ...s, kafka: [...s.kafka, EVENT_ID] };
    case "markPublished":
      // WHERE id = … AND claimed_by = me: a publisher that lost the claim updates 0 rows.
      return s.outbox.claimedBy === e.by ? { ...s, outbox: { ...s.outbox, status: "PUBLISHED" } } : s;
    case "crashPublisher":
      return { ...s, publisherDown: true };
    case "leaseExpires":
      return s;
    case "consume": {
      const deliveries = s.deliveries + 1;
      // One transaction: inbox insert + stock update. A crash before COMMIT persists neither.
      if (e.outcome === "crash") return { ...s, deliveries, lastInboxInsert: null };
      const duplicate = s.inbox.includes(EVENT_ID);
      return duplicate
        ? { ...s, deliveries, lastInboxInsert: 0 }
        : { ...s, deliveries, inbox: [...s.inbox, EVENT_ID], lastInboxInsert: 1, reserved: s.reserved + RESERVE_QTY };
    }
    case "commitOffset":
      return e.outcome === "ok" ? { ...s, offsetCommitted: s.deliveries } : s;
  }
}

export type OutboxScenario = "happy" | "relay-crash" | "offset-fail" | "consumer-crash";
export const OUTBOX_SCENARIOS: readonly OutboxScenario[] = ["happy", "relay-crash", "offset-fail", "consumer-crash"];

export type Lane = "order" | "publisher" | "kafka" | "inventory";
export type FrameTone = "primary" | "success" | "failure" | "side";

export type PipelineFrame = {
  state: PipelineState;
  event: PipelineEvent | null;
  lane: Lane | null;
  tone: FrameTone;
  caption: string;
};

type Beat = { event: PipelineEvent; lane: Lane; tone: FrameTone; caption: string };

const PLACE: Beat = {
  event: { type: "placeOrder" },
  lane: "order",
  tone: "success",
  caption:
    "Order Service: BEGIN; INSERT order 42 (PENDING); INSERT outbox row OrderPlaced e-77 (PENDING); COMMIT. Both rows, or neither. Then it returns 202 to the client.",
};
const claim = (by: string, caption?: string): Beat => ({
  event: { type: "claim", by },
  lane: "publisher",
  tone: "primary",
  caption:
    caption ??
    `${by} (every 500 ms): a short claim transaction, SELECT … FOR UPDATE SKIP LOCKED, then UPDATE status = PROCESSING, claimed_by, lease_until, and COMMIT.`,
});
const produce = (by: string, caption?: string): Beat => ({
  event: { type: "produce" },
  lane: "kafka",
  tone: "primary",
  caption: caption ?? `${by}: produce(key = orderId 42, OrderPlaced e-77), outside any DB transaction. The broker acks (acks=all).`,
});
const mark = (by: string): Beat => ({
  event: { type: "markPublished", by },
  lane: "publisher",
  tone: "success",
  caption: `${by}: only after the ack, UPDATE status = PUBLISHED WHERE id = … AND claimed_by = ${by}.`,
});
const CONSUME: Beat = {
  event: { type: "consume", outcome: "commit" },
  lane: "inventory",
  tone: "success",
  caption: "Inventory: BEGIN; INSERT INTO inbox e-77 … ON CONFLICT DO NOTHING → 1 row, so reserve 2 × SKU-1; COMMIT.",
};
const SKIP: Beat = {
  event: { type: "consume", outcome: "commit" },
  lane: "inventory",
  tone: "success",
  caption: "Inventory: the inbox insert of e-77 conflicts → 0 rows → a duplicate: skip the work, just ack. Stock is untouched.",
};
const OFFSET: Beat = {
  event: { type: "commitOffset", outcome: "ok" },
  lane: "inventory",
  tone: "success",
  caption: "Inventory: only now, commit the Kafka offset.",
};

const SCRIPTS: Record<OutboxScenario, Beat[]> = {
  happy: [PLACE, claim("publisher-1"), produce("publisher-1"), mark("publisher-1"), CONSUME, OFFSET],
  "relay-crash": [
    PLACE,
    claim("publisher-1"),
    produce("publisher-1"),
    {
      event: { type: "crashPublisher" },
      lane: "publisher",
      tone: "failure",
      caption: "publisher-1 crashes after the Kafka ack, before its PUBLISHED update. The outbox row stays PROCESSING.",
    },
    {
      event: { type: "leaseExpires" },
      lane: "publisher",
      tone: "side",
      caption: "Its lease_until passes. The row is now an expired claim, eligible for anyone to re-claim.",
    },
    claim("publisher-2", "publisher-2 re-claims the expired row: PROCESSING, claimed_by publisher-2, a new lease."),
    produce("publisher-2", "publisher-2 publishes e-77 again: a duplicate on Kafka. At-least-once, never lost."),
    mark("publisher-2"),
    CONSUME,
    OFFSET,
    { ...SKIP, caption: "Inventory receives e-77 a second time. The inbox insert conflicts → 0 rows → skip the work, just ack." },
    OFFSET,
  ],
  "offset-fail": [
    PLACE,
    claim("publisher-1"),
    produce("publisher-1"),
    mark("publisher-1"),
    CONSUME,
    {
      event: { type: "commitOffset", outcome: "fail" },
      lane: "inventory",
      tone: "failure",
      caption: "Inventory’s COMMIT succeeded, but the Kafka offset commit fails. Kafka will redeliver e-77.",
    },
    { ...SKIP, caption: "Kafka redelivers e-77. The inbox insert conflicts → 0 rows → skipped. The stock isn’t reserved twice." },
    OFFSET,
  ],
  "consumer-crash": [
    PLACE,
    claim("publisher-1"),
    produce("publisher-1"),
    mark("publisher-1"),
    {
      event: { type: "consume", outcome: "crash" },
      lane: "inventory",
      tone: "failure",
      caption: "Inventory: BEGIN; inbox insert; reserve stock; then it crashes before COMMIT. Nothing persisted, offset not committed.",
    },
    { ...CONSUME, caption: "Kafka redelivers e-77. The inbox has no record of it, so it is processed for real: 1 row, reserve, COMMIT." },
    OFFSET,
  ],
};

export function outboxScenario(name: OutboxScenario): PipelineFrame[] {
  const frames: PipelineFrame[] = [
    {
      state: initialPipeline(),
      event: null,
      lane: null,
      tone: "primary",
      caption: "A customer places order 42. Press Play or Next.",
    },
  ];
  for (const beat of SCRIPTS[name]) {
    const prev = frames[frames.length - 1].state;
    frames.push({ ...beat, state: apply(prev, beat.event) });
  }
  return frames;
}
