/** Text and data for the async transaction confirmation page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const RESTAURANT_ANALOGY: AnalogyItem[] = [
  { analogy: "you pay and get a receipt with an order number at once", stands_for: "202 Accepted with an orderId" },
  { analogy: "the kitchen cooks on its own schedule", stands_for: "the downstream payment and fulfilment services" },
  { analogy: "the screen above the counter always shows the truth", stands_for: "the status resource, GET /orders/{id}" },
  { analogy: "glancing up at the screen every minute", stands_for: "polling: reliable, a little late" },
  { analogy: "being told at the counter “wait here, I’ll tell you the moment it’s up”", stands_for: "long polling" },
  { analogy: "a buzzer that vibrates the moment it’s ready", stands_for: "a WebSocket or SSE push" },
  { analogy: "but it buzzed while you were outside, out of range, and won’t buzz again", stands_for: "a result fired while disconnected" },
  { analogy: "so on coming back you check the screen first", stands_for: "subscribe, then fetch" },
  { analogy: "staff calling your name over the speaker, missed if you’re in the bathroom", stands_for: "a push notification: best-effort" },
  { analogy: "the manager checks for receipts nobody has served", stands_for: "reconciling orders stuck in PENDING" },
];

export const SUBMIT_REQUEST = `POST /orders HTTP/1.1
Idempotency-Key: 7f3c9a2e-5b1d-4e8a-9c6f-2d4b8e1a0c37
Content-Type: application/json

{ "items": [ { "sku": "BOOK-1", "qty": 1 } ] }`;

export const SUBMIT_RESPONSE = `HTTP/1.1 202 Accepted
Location: /orders/42
Retry-After: 2
Content-Type: application/json

{ "orderId": 42, "status": "PENDING" }`;

export const RACE_TABLE: DataTableRow[] = [
  row("fetch-first", <strong key="s">Fetch, then subscribe</strong>, "The fetch saw PENDING; the event fired before the subscription existed", <strong key="o">Missed: the spinner waits forever</strong>),
  row("subscribe-first", <strong key="s">Subscribe, then fetch</strong>, "The subscription catches it, or the fetch sees it", "Never missed; possibly seen twice, so apply results by orderId"),
];

export const POLLING = "Polling / long polling";
export const REALTIME = "WebSocket / SSE";
export const PUSH = "Push notification";
export const DECIDE_OPTIONS = [POLLING, REALTIME, PUSH];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How fast must the user see the result?",
    answers: { [POLLING]: "Within a few seconds", [REALTIME]: "Instantly, while they watch", [PUSH]: "Whenever they next look" },
    examples: {
      [POLLING]: "A bank transfer screen that says “processing”",
      [REALTIME]: "A ride-hailing app showing “driver found”",
      [PUSH]: "A food delivery app saying the restaurant accepted the order",
    },
  },
  {
    question: "Will the user stay on the screen?",
    answers: { [POLLING]: "Yes, briefly", [REALTIME]: "Yes, for a while", [PUSH]: "No: they’ll leave the app" },
    examples: { [POLLING]: "A checkout confirmation page", [REALTIME]: "A live auction or a multiplayer lobby", [PUSH]: "An overnight refund that settles hours later" },
  },
  {
    question: "How long does processing usually take?",
    answers: { [POLLING]: "Seconds", [REALTIME]: "Seconds to minutes, with progress", [PUSH]: "Minutes to days" },
    examples: {
      [POLLING]: "A card payment that clears in 2–5 seconds",
      [REALTIME]: "An uploaded document being scanned, with a progress bar",
      [PUSH]: "A KYC check reviewed by a person",
    },
  },
  {
    question: "What infrastructure do you already run?",
    answers: { [POLLING]: "Plain HTTP only", [REALTIME]: "A realtime tier with a pub/sub backplane", [PUSH]: "Device tokens and an APNs/FCM integration" },
    examples: {
      [POLLING]: "A small team’s REST API behind a CDN",
      [REALTIME]: "A chat product that already runs WebSockets",
      [PUSH]: "Any mobile app that already sends notifications",
    },
  },
  {
    question: "What if a message is missed?",
    answers: { [POLLING]: "It can’t be: every request reads the current state", [REALTIME]: "Fetch the status after every (re)connect", [PUSH]: "Reconcile on the next app open" },
    examples: {
      [POLLING]: "Polling a payment status until it changes",
      [REALTIME]: "Reconnecting after a tunnel and fetching the ride’s state",
      [PUSH]: "Opening the app shows the status from GET /orders/42",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>The submit returns 202 Accepted</strong> with an orderId and a status resource; the outcome arrives later, on the
    pipeline’s timeline.
  </>,
  <>
    <strong>GET /orders/{"{id}"} is the source of truth.</strong> Every other channel just says “look now” faster.
  </>,
  <>
    <strong>Polling and long polling can’t miss a result;</strong> WebSockets and SSE can, if it lands while disconnected.
  </>,
  <>
    <strong>Subscribe first, then fetch,</strong> on every connect, reconnect and resume, and apply results idempotently by orderId.
  </>,
  <>
    <strong>Push notifications reach a user who left the app,</strong> but they’re best-effort, so reconcile on the next app open.
  </>,
  <>
    <strong>Make the submit idempotent,</strong> show a first-class pending state with a timeout, and resolve orders stuck in
    PENDING on the server.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Showing “Payment successful” when the 202 arrives",
    consequence:
      "202 only means the order was received. When the payment later fails, the user has already been told it worked. Show “processing” until the status resource says SUCCEEDED.",
  },
  {
    mistake: "Generating a new Idempotency-Key on every retry",
    consequence:
      "A key created inside the HTTP retry loop is different on each attempt, so a submit that timed out after the server accepted it is processed twice. Create the key once per user action and reuse it for every retry of that action.",
  },
  {
    mistake: "Letting the user press Pay again after the spinner times out",
    consequence:
      "The first order is still being processed; a second submit with a fresh key creates a second order and can charge twice. After the client timeout, show the pending order and keep resolving it instead of offering a new submit.",
  },
  {
    mistake: "Applying status updates in the order they arrive",
    consequence:
      "Channels race: a stale PENDING from a slow poll can land after a SUCCEEDED push and flip the screen back to a spinner. Let a status only move forward, and never leave a terminal state once reached.",
  },
  {
    mistake: "Polling at a fixed short interval with no end",
    consequence:
      "Every open screen hammers the status endpoint, and a backlog downstream makes it worse just when the system is slowest. Honour Retry-After, back off the interval, and stop once the order reaches a terminal state or the screen closes.",
  },
  {
    mistake: "Trusting a webhook just because it reached your URL",
    consequence:
      "Anyone who finds the endpoint can post “payment succeeded”. Verify the sender’s signature (payment gateways sign their webhooks), or treat the webhook as a hint and fetch the payment from the provider’s API before acting.",
  },
];
