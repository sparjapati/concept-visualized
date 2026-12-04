/**
 * Monolith vs microservices: one checkout (Order → Inventory → Payment → Notification) run as
 * modules in one process or as separate services over the network, in four situations: a normal
 * day, a slow payment provider, a memory leak in the payment code, and shipping a payment fix.
 * Plus how availability compounds across a chain of synchronous calls. Pure.
 */

export const ARCHS = ["monolith", "microservices"] as const;
export type Arch = (typeof ARCHS)[number];

export const SITUATIONS = ["normal", "payment-slow", "payment-leak", "ship-fix"] as const;
export type Situation = (typeof SITUATIONS)[number];

export const PARTS = ["order", "inventory", "payment", "notify"] as const;
export type Part = (typeof PARTS)[number];

/** Each part’s own work for one checkout, in ms. Payment includes the call to the card provider. */
export const WORK_MS: Record<Part, number> = { order: 5, inventory: 3, payment: 40, notify: 2 };
/** One service-to-service round trip in a data center, serialization included. */
export const HOP_MS = 1;
/** When the card provider is slow, Payment waits this long for it. */
export const SLOW_PROVIDER_MS = 2_000;
/** Order Service’s timeout on its call to Payment Service. */
export const PAYMENT_TIMEOUT_MS = 500;

export type CallStatus = "ok" | "slow" | "timed-out" | "refused" | "down" | "skipped";

export type Call = {
  /** Order calls the other three; Order’s own step has no caller. */
  part: Part;
  kind: "entry" | "in-process" | "network";
  /** Time this step adds to the checkout, network hop included. */
  ms: number;
  status: CallStatus;
};

export type Tone = "success" | "warning" | "failure";
export type Effect = { label: string; text: string; tone: Tone };

export type CheckoutResult = {
  calls: Call[];
  /** Time until the user gets an answer, or null if nothing answers. */
  checkoutMs: number | null;
  /** Milliseconds spent on the network, for the normal case. */
  networkMs: number;
  /** Which parts are redeployed or restarted, highlighted. */
  affected: Part[];
  /** Which parts are down. */
  down: Part[];
  effects: Effect[];
  caption: string;
};

const sum = (calls: Call[]) => calls.reduce((s, c) => s + c.ms, 0);

function chain(arch: Arch, payment: { ms: number; status: CallStatus }, after: "ok" | "skipped"): Call[] {
  const kind = arch === "monolith" ? "in-process" : "network";
  const hop = arch === "monolith" ? 0 : HOP_MS;
  return [
    { part: "order", kind: "entry", ms: WORK_MS.order, status: "ok" },
    { part: "inventory", kind, ms: WORK_MS.inventory + hop, status: "ok" },
    { part: "payment", kind, ms: payment.ms + hop, status: payment.status },
    { part: "notify", kind, ms: after === "ok" ? WORK_MS.notify + hop : 0, status: after },
  ];
}

export function runCheckout(arch: Arch, situation: Situation): CheckoutResult {
  const mono = arch === "monolith";
  const networkMs = mono ? 0 : 3 * HOP_MS;
  switch (situation) {
    case "normal": {
      const calls = chain(arch, { ms: WORK_MS.payment, status: "ok" }, "ok");
      return {
        calls,
        checkoutMs: sum(calls),
        networkMs,
        affected: [],
        down: [],
        effects: [
          { label: "Checkout", text: `${sum(calls)} ms`, tone: "success" },
          { label: "Rest of the site", text: "Fine", tone: "success" },
          { label: "Network on the path", text: mono ? "None: function calls" : `${networkMs} ms over 3 calls`, tone: "success" },
        ],
        caption: mono
          ? "Order calls Inventory, Payment and Notification as ordinary functions in one process: nanoseconds each, one database, one transaction if needed."
          : `The same calls cross the network: about ${HOP_MS} ms each, three times. Small on a good day, but every arrow can now time out, fail, or half-succeed.`,
      };
    }
    case "payment-slow": {
      if (mono) {
        const calls = chain(arch, { ms: SLOW_PROVIDER_MS, status: "slow" }, "ok");
        return {
          calls,
          checkoutMs: sum(calls),
          networkMs,
          affected: ["payment"],
          down: [],
          effects: [
            { label: "Checkout", text: `${(sum(calls) / 1000).toFixed(1)} s`, tone: "warning" },
            { label: "Rest of the site", text: "Slows down too", tone: "failure" },
            { label: "Why", text: "One shared thread pool", tone: "warning" },
          ],
          caption:
            "The card provider takes 2 s. Every checkout holds a thread from the one shared pool while it waits, so under load the pool runs dry and product pages, search and login queue behind it. A separate pool for payment calls (a bulkhead) prevents this inside a monolith too.",
        };
      }
      const calls = chain(arch, { ms: PAYMENT_TIMEOUT_MS, status: "timed-out" }, "skipped");
      return {
        calls,
        checkoutMs: sum(calls),
        networkMs,
        affected: ["payment"],
        down: [],
        effects: [
          { label: "Checkout", text: `Fails fast at ${sum(calls)} ms`, tone: "warning" },
          { label: "Rest of the site", text: "Fine", tone: "success" },
          { label: "Why", text: `A ${PAYMENT_TIMEOUT_MS} ms timeout`, tone: "success" },
        ],
        caption: `Payment Service’s threads fill up waiting on the provider, but Order Service gives up after ${PAYMENT_TIMEOUT_MS} ms and tells the user to retry. Without that timeout, Order’s threads would pile up too and the slowness would spread service by service.`,
      };
    }
    case "payment-leak": {
      if (mono) {
        return {
          calls: PARTS.map((part) => ({ part, kind: part === "order" ? "entry" : "in-process", ms: 0, status: "down" })),
          checkoutMs: null,
          networkMs,
          affected: [],
          down: [...PARTS],
          effects: [
            { label: "Checkout", text: "Down", tone: "failure" },
            { label: "Rest of the site", text: "Down", tone: "failure" },
            { label: "Blast radius", text: "Everything", tone: "failure" },
          ],
          caption:
            "A memory leak in the payment code fills the one shared heap. The process is killed for running out of memory, and every feature goes with it until it restarts, and again when the leak refills the heap. (An ordinary exception would only have failed one request.)",
        };
      }
      const calls = chain(arch, { ms: 0, status: "refused" }, "skipped");
      return {
        calls,
        checkoutMs: sum(calls),
        networkMs,
        affected: [],
        down: ["payment"],
        effects: [
          { label: "Checkout", text: "Fails, or queues for later", tone: "warning" },
          { label: "Rest of the site", text: "Fine", tone: "success" },
          { label: "Blast radius", text: "Payment only", tone: "success" },
        ],
        caption:
          "Payment Service’s pods run out of memory and restart in a loop. Calls to it are refused at once, so checkout fails fast (or takes the order and charges later from a queue), while browsing, search and carts carry on.",
      };
    }
    case "ship-fix": {
      const calls = chain(arch, { ms: WORK_MS.payment, status: "ok" }, "ok");
      return {
        calls,
        checkoutMs: sum(calls),
        networkMs,
        affected: mono ? [...PARTS] : ["payment"],
        down: [],
        effects: mono
          ? [
              { label: "What ships", text: "The whole app", tone: "warning" },
              { label: "Also ships", text: "Every team’s merged changes", tone: "warning" },
              { label: "Test before release", text: "Everything", tone: "warning" },
            ]
          : [
              { label: "What ships", text: "Payment Service alone", tone: "success" },
              { label: "Also ships", text: "Nothing else", tone: "success" },
              { label: "Condition", text: "Its API stays compatible", tone: "warning" },
            ],
        caption: mono
          ? "A one-line payment fix means rebuilding, retesting and redeploying the entire application, on the release train shared with every other team and with whatever they merged this week."
          : "The payment team deploys its own service, on its own schedule. That holds only while the API stays compatible: change the contract and every caller must move first, or both versions must run side by side.",
      };
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Availability compounding
 * --------------------------------------------------------------------------------------------- */

export const AVAILABILITIES = [0.99, 0.999, 0.9999] as const;
export const MAX_CHAIN = 10;
export const MONTH_MINUTES = 30 * 24 * 60;

export type ChainResult = { availability: number; downtimeMinutes: number; singleDowntimeMinutes: number };

/** A request that needs every one of `services` synchronously, each up `each` of the time (failures independent). */
export function chainAvailability(services: number, each: number): ChainResult {
  const availability = each ** services;
  return {
    availability,
    downtimeMinutes: (1 - availability) * MONTH_MINUTES,
    singleDowntimeMinutes: (1 - each) * MONTH_MINUTES,
  };
}

export function formatMinutes(m: number): string {
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 24 ? `${+h.toFixed(1)} h` : `${+(h / 24).toFixed(1)} days`;
}
