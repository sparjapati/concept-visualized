/** Text and data for the idempotency page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ELEVATOR_ANALOGY: AnalogyItem[] = [
  { analogy: "You press the elevator call button once and an elevator is summoned", stands_for: "the operation’s effect" },
  {
    analogy: "Pressing it five more times while you wait doesn’t summon five elevators: one is already coming",
    stands_for: "repeats change nothing: idempotent",
  },
  {
    analogy: "Hitting Submit again on a payment form charges your card again each time",
    stands_for: "a non-idempotent operation, the bug this prevents",
  },
  { analogy: "Flipping a light switch to ON five times leaves it ON", stands_for: "“set to X”: idempotent" },
  {
    analogy: "Toggling it five times leaves it ON or OFF depending on the count",
    stands_for: "“change by X”: the result depends on how many times it ran",
  },
];

export const WRISTBAND_ANALOGY: AnalogyItem[] = [
  { analogy: "At check-in, the hotel desk gives you a wristband stamped with a unique code", stands_for: "the idempotency key" },
  { analogy: "You come back to the desk later and show the same wristband", stands_for: "a retry carrying the same key" },
  { analogy: "Staff look the code up and see “already checked in”", stands_for: "the dedup lookup" },
  {
    analogy: "and wave you through, without a second reservation or a second charge",
    stands_for: "returning the original result instead of re-running",
  },
];

export const MECHANISMS: DataTableRow[] = [
  {
    key: "keys",
    cells: [
      <strong key="s">Idempotency keys + a dedup store</strong>,
      <>
        The client sends a unique key per logical attempt; the server keeps <code key="c">idempotency_key → result</code>. Found:
        return the stored result. Not found: run, store, return. Lookup, execute and store must be atomic, usually via a unique
        constraint on the key column.
      </>,
    ],
  },
  {
    key: "set",
    cells: [
      <strong key="s">“Set to X”, not “change by X”</strong>,
      <>
        Write the target end state, not a delta. <code key="a">SET status = &apos;CANCELLED&apos;</code> is naturally idempotent;{" "}
        <code key="b">SET stock = stock - 1</code> corrupts the count on replay.
      </>,
    ],
  },
  {
    key: "unique",
    cells: [
      <strong key="s">Unique constraints</strong>,
      <>
        A unique constraint on the operation’s natural key (<code key="c">order_id</code>, or the idempotency key itself). A
        duplicate insert fails, and the app treats that as “already done” and returns the existing row.
      </>,
    ],
  },
  {
    key: "conditional",
    cells: [
      <strong key="s">Conditional writes</strong>,
      <>
        <code key="c">UPDATE orders SET status = &apos;CANCELLED&apos; WHERE status = &apos;PENDING&apos;</code> affects zero rows if
        it’s already cancelled: a safe no-op, instead of a blind overwrite that fires side effects (a second refund) every time.
      </>,
    ],
  },
  {
    key: "inbox",
    cells: [
      <strong key="s">Consumer-side dedup (inbox)</strong>,
      "For at-least-once delivery, the consumer records the message IDs it has processed and skips any it has seen. The mirror image of the producer’s outbox.",
    ],
  },
];

export const LEVELS: DataTableRow[] = [
  { key: "q", cells: ["Question it answers", <>“Have I processed <strong key="s">this message</strong> before?”</>, <>“Has <strong key="s">this business effect</strong> already happened?”</>] },
  { key: "key", cells: ["Key", <>Event ID / message ID (<code key="c">e-77</code>)</>, <>Natural business key: order ID, payment ID, <code key="c">(order_id, attempt)</code></>] },
  { key: "mech", cells: ["Mechanism", "Inbox table keyed by event ID", "Unique constraint on the business table; conditional state transitions"] },
  { key: "catches", cells: ["Catches", "Redelivery of the same message", "Different messages meaning the same thing, and redelivery as well"] },
];

export const IDS: DataTableRow[] = [
  { key: "event", cells: [<strong key="s">Event ID</strong>, "The producer (outbox row ID)", "One message", "Redelivery of that message (inbox)"] },
  { key: "order", cells: [<strong key="s">Order ID</strong>, "Order Service", "One order", "“One active saga per order”, “one shipment per order”"] },
  {
    key: "payment",
    cells: [
      <strong key="s">Payment ID</strong>,
      <>
        Order Service or the orchestrator, <em key="e">before</em> calling Payment
      </>,
      "One payment attempt",
      "Charges and refunds. Pass it to the gateway as its idempotency key",
    ],
  },
  { key: "idem", cells: [<strong key="s">Idempotency key</strong>, "The client, per logical request", "One user intent", "HTTP retries and double-clicks at the API edge"] },
];

export const CONSUME_SQL = `UPDATE idempotency_keys
   SET status = 'CONSUMED'
 WHERE key = 'k-1' AND status = 'UNUSED';
-- 1 row  → this request won: create the order, store its response against k-1
-- 0 rows → CONSUMED already: return the stored response;  key missing: reject`;

export const RACE_SQL = `-- Transaction A and B, concurrently, both for order 42
SELECT 1 FROM payments WHERE order_id = 42;          -- A: not found      B: not found
INSERT INTO payments (order_id, …) VALUES (42, …);   -- A: inserts        B: inserts → two payments`;

export const ATOMIC_SQL = `ALTER TABLE payments ADD CONSTRAINT uq_payments_order UNIQUE (order_id);

INSERT INTO payments (payment_id, order_id, amount, status)
VALUES ('p-42', 42, 999, 'PENDING')
ON CONFLICT (order_id) DO NOTHING
RETURNING payment_id;     -- a row back → we own it, proceed;  no row → already exists, load and return it`;

export const CLIENT = "Client-generated key";
export const SERVER = "Server-issued key";
export const KEY_OPTIONS = [CLIENT, SERVER];

export const KEY_ROWS: DecisionRow[] = [
  {
    question: "Can you afford an extra round trip before the real request?",
    answers: { [CLIENT]: "No round trip needed: the client makes a random UUID", [SERVER]: "Yes: the client asks for a key first" },
    examples: { [CLIENT]: "A mobile app calling Stripe’s API", [SERVER]: "The “add order” page fetching a key when it loads" },
  },
  {
    question: "Must the server refuse keys it never issued?",
    answers: { [CLIENT]: "No: any new key is a new operation", [SERVER]: "Yes: an unknown key is rejected" },
    examples: { [CLIENT]: "Most payment APIs", [SERVER]: "A checkout that only accepts keys from its own pages" },
  },
  {
    question: "Should the key carry server-side context?",
    answers: { [CLIENT]: "No: it’s just a random value", [SERVER]: "Yes: it can stand for a reserved slot or a session" },
    examples: { [CLIENT]: "A one-off charge request", [SERVER]: "A key tied to a reserved delivery slot" },
  },
];

export const MESSAGE = "Message-level (event ID)";
export const BUSINESS = "Business-level (natural key)";
export const DEDUP_OPTIONS = [MESSAGE, BUSINESS];

export const DEDUP_ROWS: DecisionRow[] = [
  {
    question: "Can the same message be delivered twice?",
    answers: { [MESSAGE]: "Yes: the inbox catches it cheaply", [BUSINESS]: "Also caught: the constraint fires" },
    examples: {
      [MESSAGE]: "A Kafka consumer that crashed before committing its offset",
      [BUSINESS]: "The same redelivery, hitting UNIQUE (order_id)",
    },
  },
  {
    question: "Can the same intent arrive as different messages?",
    answers: { [MESSAGE]: "Misses it: every event ID is new", [BUSINESS]: "Catches it: the real guarantee" },
    examples: {
      [MESSAGE]: "A buggy producer re-emitting OrderPlaced as e-91",
      [BUSINESS]: "payments has UNIQUE (order_id), so the second charge fails",
    },
  },
  {
    question: "Does the operation have a natural business key?",
    answers: { [MESSAGE]: "Not needed: works for any message", [BUSINESS]: "Required" },
    examples: {
      [MESSAGE]: "An audit event with no natural key",
      [BUSINESS]: "One payment per order, or UNIQUE (order_id, attempt_no) if retried payments after a decline are legitimate",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Idempotent means once and many times leave the same end state.</strong> Prefer “set to X” to “change by X”, and
    guard mutations with a state check.
  </>,
  <>
    Distributed systems choose <strong>at-least-once</strong> delivery, so duplicates are normal operation: a lost response, a
    redelivered message, or the same intent sent twice.
  </>,
  <>
    An idempotency-key check needs <strong>three outcomes</strong>: unused → process, consume and store the response; consumed →
    replay that response; missing → reject. Retry with the <em>same</em> key.
  </>,
  <>
    Dedup by event ID is a cheap first filter; a <strong>unique constraint on the business key</strong> is the real guarantee.
  </>,
  <>
    Check-then-insert is a race. Let <strong>one atomic statement backed by a unique constraint</strong> decide (
    <code>INSERT … ON CONFLICT DO NOTHING</code>).
  </>,
  <>Exactly-once across systems isn’t available; at-least-once delivery plus idempotent receivers gives effectively-once.</>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Accepting the same key with a different request body",
    consequence:
      "A client bug reuses a key for a second, different payment, and the server replays the first payment’s response: the second one silently never happens. Store a hash of the request with the key and reject a mismatch; Stripe compares the parameters and errors if they differ.",
  },
  {
    mistake: "Scoping keys globally instead of per client",
    consequence:
      "Two customers who happen to send the same key collide, and one can be handed the other’s stored response, a data leak as well as a lost operation. Make the key unique per account: UNIQUE (account_id, idempotency_key).",
  },
  {
    mistake: "Expiring keys sooner than clients retry",
    consequence:
      "A phone that queued the request offline retries hours later, finds no key, and the operation runs again. Keep keys at least as long as your longest retry window; Stripe keeps them for at least 24 hours.",
  },
  {
    mistake: "Saving a response for a request that never started",
    consequence:
      "If a validation error or a lost race with a concurrent request is stored against the key, the client can never succeed with it, even after fixing the input. Save the outcome only once processing has begun, as Stripe does, and let earlier rejections be retried.",
  },
  {
    mistake: "Stopping the key at your own service boundary",
    consequence:
      "Your endpoint dedups, but the payment gateway or email provider it calls doesn’t, so a crash between your call and your commit charges or emails twice on retry. Pass a key derived from your operation (the payment id) to every downstream call that accepts one.",
  },
  {
    mistake: "Writing a PUT that adds or increments",
    consequence:
      "PUT is defined as idempotent (RFC 9110), so clients, proxies and load balancers may retry it automatically; a PUT /cart/items that appends an item adds it twice. Make PUT replace state, and use POST with a key for anything that accumulates.",
  },
];
