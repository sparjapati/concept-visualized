/**
 * Idempotency: a client placing one order through an API that issues idempotency keys, with the
 * response lost, a double-click, or a retry under a fresh key, against four ways a server can
 * handle the key. Also: "set to X" vs "change by X" under redelivery, and message-level vs
 * business-level dedup. Pure: the page steps through the frames these functions return.
 */

export const SERVER_MODES = ["no-key", "exists-process", "delete-after-use", "three-outcomes"] as const;
export type ServerMode = (typeof SERVER_MODES)[number];

export const CLIENT_SCENARIOS = ["lost-response", "double-click", "new-key-retry"] as const;
export type ClientScenario = (typeof CLIENT_SCENARIOS)[number];

export type KeyStatus = "UNUSED" | "CONSUMED";
export type KeyRow = { key: string; status: KeyStatus; response: string | null };
export type Hop = { from: "client" | "server"; label: string; tone?: "lost" | "ok" | "error" };
export type Tone = "success" | "failure";

export type IdemFrame = {
  caption: string;
  hops: Hop[];
  keys: KeyRow[];
  orders: string[];
  /** What the client believes so far. */
  client: string;
  outcome: { tone: Tone; text: string } | null;
};

/** The server's state, and the frames recorded so far. */
class Api {
  keys = new Map<string, KeyRow>();
  orders: string[] = [];
  client = "on the checkout page";
  readonly frames: IdemFrame[] = [];
  private nextKey = 1;

  constructor(readonly mode: ServerMode) {}

  issueKey(): string {
    const key = `k-${this.nextKey++}`;
    this.keys.set(key, { key, status: "UNUSED", response: null });
    return key;
  }

  createOrder(): string {
    const id = `#${this.orders.length + 1}`;
    this.orders.push(id);
    return id;
  }

  record(caption: string, hops: Hop[], outcome: IdemFrame["outcome"] = null) {
    this.frames.push({
      caption,
      hops,
      keys: [...this.keys.values()].map((k) => ({ ...k })),
      orders: [...this.orders],
      client: this.client,
      outcome,
    });
  }

  /**
   * The server's first look at a request: what it will do. For the atomic mode the look and the
   * act are one statement, so this also does the work.
   */
  check(key: string | null): "process" | "discard" | "replay" | "reject" {
    if (this.mode === "no-key") return "process";
    const row = key ? this.keys.get(key) : undefined;
    if (this.mode === "three-outcomes") {
      if (!row) return "reject";
      if (row.status === "CONSUMED") return "replay";
      row.status = "CONSUMED"; // UPDATE keys SET status = 'CONSUMED' WHERE key = ? AND status = 'UNUSED'
      return "process";
    }
    return row ? "process" : "discard";
  }

  /** The work after a "process" decision: one new order, and whatever the mode does with the key. */
  act(key: string | null): string {
    const order = this.createOrder();
    const row = key ? this.keys.get(key) : undefined;
    if (this.mode === "delete-after-use" && key) this.keys.delete(key);
    if (this.mode === "three-outcomes" && row) row.response = order;
    return order;
  }
}

const header = (mode: ServerMode, key: string) => (mode === "no-key" ? "POST /orders" : `POST /orders  Idempotency-Key: ${key}`);

/** The end of every run: how many orders, against the one the user meant to place. */
function verdict(api: Api, extra = ""): IdemFrame["outcome"] {
  const n = api.orders.length;
  return n === 1
    ? { tone: "success", text: `One order, as intended.${extra}` }
    : { tone: "failure", text: `${n} orders for one intent: the customer is charged ${n} times.${extra}` };
}

function lostResponse(mode: ServerMode): IdemFrame[] {
  const api = new Api(mode);
  const key = mode === "no-key" ? "" : api.issueKey();
  api.record(
    mode === "no-key" ? "The user clicks Pay once. This API takes no idempotency key." : `The checkout page loads and the server issues key ${key}, unused.`,
    mode === "no-key" ? [] : [{ from: "server", label: `issue ${key}` }],
  );
  api.check(key || null);
  const first = api.act(key || null);
  api.client = "waiting… (timed out)";
  api.record(`The server creates order ${first} and commits, but the response is lost on the way back.`, [
    { from: "client", label: header(mode, key) },
    { from: "server", label: `201 order ${first}`, tone: "lost" },
  ]);

  const decision = api.check(key || null);
  if (decision === "replay") {
    const stored = api.keys.get(key)!.response!;
    api.client = `got order ${stored}`;
    api.record(
      `The client retries with the same key. The key is CONSUMED, so the server replays the stored response instead of running again.`,
      [
        { from: "client", label: `retry ${header(mode, key)}` },
        { from: "server", label: `201 order ${stored} (replayed)`, tone: "ok" },
      ],
      verdict(api),
    );
    return api.frames;
  }
  if (decision === "process") {
    const second = api.act(key || null);
    api.client = `got order ${second}`;
    api.record(
      mode === "no-key"
        ? "The client retries. Nothing tells the server it has seen this before, so it creates a second order."
        : "The client retries with the same key. It still just “exists”, so the server processes it again.",
      [
        { from: "client", label: `retry ${header(mode, key)}` },
        { from: "server", label: `201 order ${second}`, tone: "ok" },
      ],
      verdict(api, " The client never learns about the first."),
    );
    return api.frames;
  }
  // The key was deleted after use: the retry is discarded, so the client concludes it failed.
  api.client = "thinks the order failed";
  api.record(`The client retries with the same key, but it was deleted after use, so the retry is discarded.`, [
    { from: "client", label: `retry ${header(mode, key)}` },
    { from: "server", label: "rejected: unknown key", tone: "error" },
  ]);
  const fresh = api.issueKey();
  api.check(fresh);
  const second = api.act(fresh);
  api.client = `got order ${second}`;
  api.record(
    `Believing the order failed, the user starts again: a new key ${fresh}, and a genuinely new order.`,
    [
      { from: "server", label: `issue ${fresh}` },
      { from: "client", label: header(mode, fresh) },
      { from: "server", label: `201 order ${second}`, tone: "ok" },
    ],
    verdict(api),
  );
  return api.frames;
}

function doubleClick(mode: ServerMode): IdemFrame[] {
  const api = new Api(mode);
  const key = mode === "no-key" ? "" : api.issueKey();
  api.record(
    mode === "no-key" ? "The user double-clicks Pay. This API takes no idempotency key." : `The checkout page loads with key ${key}. The user double-clicks Pay.`,
    mode === "no-key" ? [] : [{ from: "server", label: `issue ${key}` }],
  );
  const send: Hop[] = [
    { from: "client", label: `click 1: ${header(mode, key)}` },
    { from: "client", label: `click 2: ${header(mode, key)}` },
  ];

  if (mode === "three-outcomes") {
    api.check(key);
    const order = api.act(key);
    api.record(
      `Both requests run the same conditional UPDATE … WHERE status = 'UNUSED'. Click 1 flips the key to CONSUMED and creates order ${order}; click 2’s update waits on the row, then matches nothing.`,
      [...send, { from: "server", label: `click 1: 1 row → order ${order}`, tone: "ok" }],
    );
    api.check(key);
    api.client = `got order ${order}, twice`;
    api.record(
      "Click 2 finds the key CONSUMED and replays the stored response.",
      [{ from: "server", label: `click 2: 0 rows → replay order ${order}`, tone: "ok" }],
      verdict(api, " Only one of two racing requests can win."),
    );
    return api.frames;
  }

  const a = api.check(key || null);
  const b = api.check(key || null);
  api.record(
    mode === "no-key"
      ? "Both requests arrive at once. There is nothing to check."
      : "Both requests check the key before either has acted on it. Both see it exists.",
    [...send, ...(mode === "no-key" ? [] : [{ from: "server" as const, label: `click 1: ${a}; click 2: ${b}` }])],
  );
  const first = api.act(key || null);
  const second = api.act(key || null);
  api.client = `got orders ${first} and ${second}`;
  api.record(
    mode === "delete-after-use"
      ? "Both go on to create an order. Deleting the key afterwards came too late: the check and the act weren’t one step."
      : "Both go on to create an order.",
    [
      { from: "server", label: `201 order ${first}`, tone: "ok" },
      { from: "server", label: `201 order ${second}`, tone: "ok" },
    ],
    verdict(api),
  );
  return api.frames;
}

function newKeyRetry(mode: ServerMode): IdemFrame[] {
  const api = new Api(mode);
  const key = mode === "no-key" ? "" : api.issueKey();
  api.record(
    mode === "no-key" ? "The user clicks Pay once. This API takes no idempotency key." : `The checkout page loads with key ${key}.`,
    mode === "no-key" ? [] : [{ from: "server", label: `issue ${key}` }],
  );
  api.check(key || null);
  const first = api.act(key || null);
  api.client = "waiting… (timed out)";
  api.record(`The server creates order ${first}, but the response is lost.`, [
    { from: "client", label: header(mode, key) },
    { from: "server", label: `201 order ${first}`, tone: "lost" },
  ]);
  const fresh = mode === "no-key" ? "" : api.issueKey();
  api.check(fresh || null);
  const second = api.act(fresh || null);
  api.client = `got order ${second}`;
  api.record(
    mode === "no-key"
      ? "The client retries; with no key, it’s a new request."
      : `The client’s retry logic fetches a fresh key ${fresh} instead of reusing ${key}. To the server it’s a new operation.`,
    [
      ...(mode === "no-key" ? [] : [{ from: "server" as const, label: `issue ${fresh}` }]),
      { from: "client", label: `retry ${header(mode, fresh)}` },
      { from: "server", label: `201 order ${second}`, tone: "ok" },
    ],
    verdict(api, mode === "no-key" ? "" : " However the server handles keys, a retry must reuse the same key."),
  );
  return api.frames;
}

const BUILDERS: Record<ClientScenario, (mode: ServerMode) => IdemFrame[]> = {
  "lost-response": lostResponse,
  "double-click": doubleClick,
  "new-key-retry": newKeyRetry,
};

/** Every frame of one scenario against one server; frame 0 is the setup. */
export function idempotencyFrames(mode: ServerMode, scenario: ClientScenario): IdemFrame[] {
  return BUILDERS[scenario](mode);
}

// ——— "Set to X" vs "change by X" ———

export type ReplayState = {
  /** status = 'CANCELLED': an absolute write. */
  status: string;
  /** stock = stock + 1 on every "release" delivery: a delta. */
  stock: number;
  /** Refunds fired by a blind overwrite that also refunds every time it runs. */
  blindRefunds: number;
  /** Refunds fired by UPDATE … WHERE status = 'PENDING', which only matches once. */
  guardedRefunds: number;
};

/** The same "cancel order 42" event delivered `times` times (stock started at 9 with one unit reserved). */
export function replayCancel(times: number): ReplayState {
  let status = "PENDING";
  let stock = 9;
  let blindRefunds = 0;
  let guardedRefunds = 0;
  let guardedStatus = "PENDING";
  for (let i = 0; i < times; i++) {
    status = "CANCELLED";
    stock += 1;
    blindRefunds += 1;
    if (guardedStatus === "PENDING") {
      guardedStatus = "CANCELLED";
      guardedRefunds += 1;
    }
  }
  return { status, stock, blindRefunds, guardedRefunds };
}

// ——— Message-level vs business-level dedup ———

export const DEDUP_MODES = ["event-id", "business-key", "both"] as const;
export type DedupMode = (typeof DEDUP_MODES)[number];

export type ChargeMessage = { eventId: string; orderId: string; note: string };

/** One order arriving three times: once, redelivered, and re-emitted by a buggy producer under a fresh ID. */
export const CHARGE_MESSAGES: ChargeMessage[] = [
  { eventId: "e-77", orderId: "42", note: "OrderPlaced" },
  { eventId: "e-77", orderId: "42", note: "redelivered after a crash" },
  { eventId: "e-91", orderId: "42", note: "re-emitted with a fresh event ID" },
];

export type DedupResult = { message: ChargeMessage; outcome: "charged" | "skipped by inbox" | "blocked by UNIQUE (order_id)" };

/** What Payment Service does with each message, deduplicating by event ID, by order ID, or both. */
export function dedupCharges(mode: DedupMode): DedupResult[] {
  const seenEvents = new Set<string>();
  const charged = new Set<string>();
  return CHARGE_MESSAGES.map((message) => {
    if (mode !== "business-key") {
      if (seenEvents.has(message.eventId)) return { message, outcome: "skipped by inbox" };
      seenEvents.add(message.eventId);
    }
    if (mode !== "event-id" && charged.has(message.orderId)) return { message, outcome: "blocked by UNIQUE (order_id)" };
    charged.add(message.orderId);
    return { message, outcome: "charged" };
  });
}
