/**
 * The dual write and its fixes: order #42 saved and announced to Inventory four ways, step by
 * step. Publish then commit (a phantom event), commit then publish (a lost event), an outbox alone
 * (a duplicate applied twice), and an outbox with an inbox (one effect). Plus a Kafka consumer
 * crashing at any step, with the offset committed before or after the database. Pure.
 * The full outbox → Kafka → inbox pipeline with claims and leases lives in `outbox-inbox.ts`.
 */

export const RUNS = ["publish-first", "commit-first", "outbox", "outbox-inbox"] as const;
export type Run = (typeof RUNS)[number];

export type Actor = "service" | "relay" | "consumer";
export type OutboxStatus = "pending" | "published";

export type DwFrame = {
  actor?: Actor;
  /** The statement or call this step runs. */
  statement?: string;
  /** The order row: committed, or written in a transaction not yet committed. */
  order: "none" | "uncommitted" | "committed" | "rolled-back";
  outbox: { id: string; status: OutboxStatus }[] | null;
  /** Messages on the topic, in order; a duplicate appears twice. */
  topic: string[];
  /** Stock Inventory has reserved for order #42 (it should end at 1). */
  reserved: number;
  /** Message ids Inventory has recorded, if it keeps an inbox. */
  inbox: string[] | null;
  down: Actor[];
  caption: string;
  outcome?: { tone: "success" | "failure"; text: string };
};

export const EVENT = "evt-1";

const base: DwFrame = { order: "none", outbox: null, topic: [], reserved: 0, inbox: null, down: [], caption: "" };

/** Each step changes a few fields of the one before it. */
function build(start: Partial<DwFrame>, steps: Partial<DwFrame>[]): DwFrame[] {
  const frames: DwFrame[] = [{ ...base, ...start }];
  for (const s of steps) {
    const prev = frames[frames.length - 1];
    frames.push({ ...prev, actor: undefined, statement: undefined, outcome: undefined, ...s });
  }
  return frames;
}

const START = "Order #42 comes in. The service must save it and tell Inventory, which reserves the stock.";

const placed: Partial<DwFrame>[] = [
  {
    actor: "service",
    statement: "BEGIN;\nINSERT INTO orders (id) VALUES (42);\nINSERT INTO outbox (id, type) VALUES ('evt-1', 'OrderPlaced');\nCOMMIT;",
    order: "committed",
    outbox: [{ id: EVENT, status: "pending" }],
    caption: "The order and its event commit in one transaction, in one database: both rows or neither. There is no second write to get wrong.",
  },
  {
    actor: "relay",
    statement: "SELECT … FROM outbox WHERE status = 'PENDING' FOR UPDATE SKIP LOCKED;\nbroker.publish(evt-1)   -- ack received",
    topic: [EVENT],
    caption: "Later, the relay finds the pending row and publishes it. The broker acknowledges.",
  },
  {
    actor: "relay",
    down: ["relay"],
    caption: "The relay crashes before it marks the row PUBLISHED. The row still says PENDING, although the event is already out.",
  },
];

const republished: Partial<DwFrame>[] = [
  {
    actor: "relay",
    statement: "broker.publish(evt-1)   -- again\nUPDATE outbox SET status = 'PUBLISHED' WHERE id = 'evt-1';",
    down: [],
    outbox: [{ id: EVENT, status: "published" }],
    topic: [EVENT, EVENT],
    caption: "The relay restarts, sees evt-1 still PENDING and publishes it again. Unavoidable: marking first and publishing second would lose events instead.",
  },
];

export function dwFrames(run: Run): DwFrame[] {
  switch (run) {
    case "publish-first":
      return build({ caption: START }, [
        {
          actor: "service",
          statement: "BEGIN;\nINSERT INTO orders (id) VALUES (42);",
          order: "uncommitted",
          caption: "Inside @Transactional, the service inserts the order. Nothing is committed yet.",
        },
        {
          actor: "service",
          statement: 'kafkaTemplate.send("orders", OrderPlaced(42))',
          topic: [EVENT],
          caption: "It publishes the event, still inside the method. The broker isn’t part of the database transaction: the message is out now.",
        },
        {
          actor: "consumer",
          statement: "UPDATE stock SET reserved = reserved + 1;",
          reserved: 1,
          caption: "Inventory consumes it at once and reserves the stock.",
        },
        {
          actor: "service",
          statement: "COMMIT;   -- fails: a constraint check throws\nROLLBACK;",
          order: "rolled-back",
          caption: "Back in the service, the commit fails and the transaction rolls back. The order never existed.",
          outcome: { tone: "failure", text: "Phantom event: stock reserved for an order that doesn’t exist." },
        },
      ]);
    case "commit-first":
      return build({ caption: START }, [
        {
          actor: "service",
          statement: "BEGIN;\nINSERT INTO orders (id) VALUES (42);\nCOMMIT;",
          order: "committed",
          caption: "This time the service commits first, then plans to publish.",
        },
        {
          actor: "service",
          down: ["service"],
          caption: "The process dies (a deploy, an out-of-memory kill) in the gap between the commit and the publish.",
        },
        {
          actor: "service",
          down: [],
          caption: "It restarts, but nothing records that an event was owed. No retry will ever send it.",
          outcome: { tone: "failure", text: "Lost event: order #42 exists, and Inventory never hears of it." },
        },
      ]);
    case "outbox":
      return build({ caption: START, outbox: [] }, [
        ...placed,
        {
          actor: "consumer",
          statement: "UPDATE stock SET reserved = reserved + 1;",
          reserved: 1,
          caption: "Inventory consumes evt-1 and reserves the stock.",
        },
        ...republished,
        {
          actor: "consumer",
          statement: "UPDATE stock SET reserved = reserved + 1;",
          reserved: 2,
          caption: "Inventory consumes the second copy and reserves again: it has no way to tell it’s a repeat.",
          outcome: { tone: "failure", text: "Applied twice: the outbox guarantees at-least-once, not once." },
        },
      ]);
    case "outbox-inbox":
      return build({ caption: START, outbox: [], inbox: [] }, [
        ...placed,
        {
          actor: "consumer",
          statement: "BEGIN;\nINSERT INTO inbox (id) VALUES ('evt-1') ON CONFLICT DO NOTHING;  -- 1 row\nUPDATE stock SET reserved = reserved + 1;\nCOMMIT;",
          reserved: 1,
          inbox: [EVENT],
          caption: "Inventory records evt-1 in its inbox and reserves the stock in one transaction: both or neither.",
        },
        ...republished,
        {
          actor: "consumer",
          statement: "BEGIN;\nINSERT INTO inbox (id) VALUES ('evt-1') ON CONFLICT DO NOTHING;  -- 0 rows\nCOMMIT;   -- skip the work, commit the offset",
          caption: "The second copy hits the inbox’s primary key: zero rows inserted, so the work is skipped.",
          outcome: { tone: "success", text: "Delivered twice, applied once: effectively-once, with no distributed transaction." },
        },
      ]);
  }
}

/* ------------------------------------------------------------------------------------------------
 * A Kafka consumer crashing mid-message
 * --------------------------------------------------------------------------------------------- */

export const CONSUMER_STEPS = ["receive", "begin", "inbox", "work", "commit", "offset"] as const;
export type ConsumerStep = (typeof CONSUMER_STEPS)[number];

/** Crash right after this step; "none" runs to the end. */
export const CRASH_POINTS = ["receive", "inbox", "work", "commit", "none"] as const;
export type CrashPoint = (typeof CRASH_POINTS)[number];

export type ConsumerSetup = {
  crashAfter: CrashPoint;
  /** Auto-commit, or a manual commit placed too early: the offset goes before the database. */
  offsetFirst: boolean;
  inbox: boolean;
};

export type ConsumerOutcome = {
  /** The steps in the order this consumer runs them, and which ran before the crash. */
  sequence: { step: ConsumerStep; ran: boolean }[];
  dbCommitted: boolean;
  offsetCommitted: boolean;
  redelivered: boolean;
  /** How many times the business change ends up applied, after any redelivery. */
  applied: number;
  verdict: "once" | "lost" | "twice";
};

export function consumerCrash(setup: ConsumerSetup): ConsumerOutcome {
  const order: ConsumerStep[] = setup.offsetFirst
    ? ["receive", "offset", "begin", "inbox", "work", "commit"]
    : ["receive", "begin", "inbox", "work", "commit", "offset"];
  const steps = setup.inbox ? order : order.filter((s) => s !== "inbox");
  // A crash "after the inbox insert" with no inbox step means right after BEGIN.
  const crashAt = setup.crashAfter === "inbox" && !setup.inbox ? "begin" : setup.crashAfter;
  const cut = crashAt === "none" ? steps.length : steps.indexOf(crashAt) + 1;
  const ran = new Set(steps.slice(0, cut));
  const dbCommitted = ran.has("commit");
  const offsetCommitted = ran.has("offset");
  const redelivered = !offsetCommitted;
  // A redelivery reruns the whole handler; the inbox turns a rerun of already-committed work into a skip.
  const applied = (dbCommitted ? 1 : 0) + (redelivered && !(dbCommitted && setup.inbox) ? 1 : 0);
  return {
    sequence: steps.map((step) => ({ step, ran: ran.has(step) })),
    dbCommitted,
    offsetCommitted,
    redelivered,
    applied,
    verdict: applied === 0 ? "lost" : applied === 1 ? "once" : "twice",
  };
}
