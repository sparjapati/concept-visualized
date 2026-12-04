/**
 * WebSockets: one minute of the same chat delivered five ways (polling every 10 s or 2 s, long
 * polling, server-sent events, a WebSocket), counting HTTP requests, bytes spent on headers and
 * framing, and how late each message arrives. Plus 10,000 clients reconnecting after a deploy,
 * with and without backoff and jitter. Pure: the page reads what these functions return.
 */

export const TRANSPORTS = ["poll-10", "poll-2", "long-poll", "sse", "websocket"] as const;
export type Transport = (typeof TRANSPORTS)[number];

export const WINDOW_SECONDS = 60;
/** When the server has a new chat message for this client, and when this client sends one. */
export const INCOMING = [3, 3.4, 17, 31, 31.04, 48];
export const OUTGOING = [10, 40];
export const PAYLOAD_BYTES = 60;

/** Typical HTTP/1.1 request and response headers, cookies included. */
export const REQUEST_HEADER_BYTES = 400;
export const RESPONSE_HEADER_BYTES = 250;
export const HTTP_EXCHANGE_BYTES = REQUEST_HEADER_BYTES + RESPONSE_HEADER_BYTES;
/** WebSocket frame headers for a short message: 2 bytes from the server, 6 from the client (the mask). */
export const WS_SERVER_FRAME_BYTES = 2;
export const WS_CLIENT_FRAME_BYTES = 6;
/** "data: " and the blank line that ends an SSE event. */
export const SSE_EVENT_BYTES = 8;
/** Round trip between client and server, in seconds. */
export const RTT = 0.1;
/** A long-poll request the server holds this long with nothing to say is answered empty. */
export const LONG_POLL_TIMEOUT = 30;

export type Exchange = {
  /** When the client sent the request or frame. */
  at: number;
  kind: "poll" | "hold" | "open" | "post" | "frame";
  /** Whether it carried at least one message. */
  carried: boolean;
};

export type Delivery = { arrivedAt: number; deliveredAt: number; direction: "in" | "out" };

export type TransportResult = {
  exchanges: Exchange[];
  deliveries: Delivery[];
  httpRequests: number;
  /** Bytes spent on headers and framing, not on messages. */
  overheadBytes: number;
  payloadBytes: number;
  /** Seconds from the server having a message to the client having it. */
  avgDelay: number;
  maxDelay: number;
  /** Connections held open between messages. */
  heldOpen: boolean;
  caption: string;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

function summarise(
  exchanges: Exchange[],
  deliveries: Delivery[],
  overheadBytes: number,
  heldOpen: boolean,
  caption: string,
): TransportResult {
  const incoming = deliveries.filter((d) => d.direction === "in").map((d) => d.deliveredAt - d.arrivedAt);
  return {
    exchanges,
    deliveries,
    httpRequests: exchanges.filter((e) => e.kind !== "frame").length,
    overheadBytes,
    payloadBytes: (INCOMING.length + OUTGOING.length) * PAYLOAD_BYTES,
    avgDelay: round(incoming.reduce((s, d) => s + d, 0) / incoming.length),
    maxDelay: round(Math.max(...incoming)),
    heldOpen,
    caption,
  };
}

/** Each outgoing chat message as its own POST: what every HTTP-based transport does for client → server. */
function posts(): { exchanges: Exchange[]; deliveries: Delivery[]; bytes: number } {
  return {
    exchanges: OUTGOING.map((at) => ({ at, kind: "post", carried: true })),
    deliveries: OUTGOING.map((at) => ({ arrivedAt: at, deliveredAt: round(at + RTT / 2), direction: "out" })),
    bytes: OUTGOING.length * HTTP_EXCHANGE_BYTES,
  };
}

function polling(interval: number): TransportResult {
  const exchanges: Exchange[] = [];
  const deliveries: Delivery[] = [];
  let last = 0;
  for (let t = interval; t <= WINDOW_SECONDS; t += interval) {
    // The server sees the poll half a round trip after it was sent.
    const seen = t + RTT / 2;
    const batch = INCOMING.filter((m) => m > last && m <= seen);
    exchanges.push({ at: t, kind: "poll", carried: batch.length > 0 });
    for (const m of batch) deliveries.push({ arrivedAt: m, deliveredAt: round(t + RTT), direction: "in" });
    last = seen;
  }
  const p = posts();
  const polls = exchanges.length;
  const empty = exchanges.filter((e) => !e.carried).length;
  return summarise(
    [...exchanges, ...p.exchanges].sort((a, b) => a.at - b.at),
    [...deliveries, ...p.deliveries],
    polls * HTTP_EXCHANGE_BYTES + p.bytes,
    false,
    `${polls} polls, ${empty} of them empty, each paying full headers. A message waits for the next poll: up to ${interval} s late. Poll faster and the delay shrinks, but requests and empty responses multiply.`,
  );
}

function longPolling(): TransportResult {
  const exchanges: Exchange[] = [];
  const deliveries: Delivery[] = [];
  let sent = 0;
  const pending = [...INCOMING];
  while (sent < WINDOW_SECONDS) {
    exchanges.push({ at: sent, kind: "hold", carried: false });
    const held = sent + RTT / 2;
    const ready = pending.filter((m) => m <= held);
    const next = pending.find((m) => m > held);
    let answeredAt: number;
    let batch: number[];
    if (ready.length > 0) [answeredAt, batch] = [held, ready];
    else if (next !== undefined && next - held < LONG_POLL_TIMEOUT) [answeredAt, batch] = [next, [next]];
    else [answeredAt, batch] = [held + LONG_POLL_TIMEOUT, []];
    if (answeredAt > WINDOW_SECONDS) break;
    exchanges[exchanges.length - 1].carried = batch.length > 0;
    for (const m of batch) {
      deliveries.push({ arrivedAt: m, deliveredAt: round(answeredAt + RTT / 2), direction: "in" });
      pending.splice(pending.indexOf(m), 1);
    }
    // The client re-requests as soon as the response lands.
    sent = round(answeredAt + RTT / 2);
  }
  const p = posts();
  const holds = exchanges.length;
  return summarise(
    [...exchanges, ...p.exchanges].sort((a, b) => a.at - b.at),
    [...deliveries, ...p.deliveries],
    holds * HTTP_EXCHANGE_BYTES + p.bytes,
    true,
    `The server holds each request until it has something, so messages arrive almost at once. But every response costs a new request with full headers (${holds} here), and the message at 31.04 s, landing while the next request was still in flight, waited for it.`,
  );
}

function sse(): TransportResult {
  const p = posts();
  return summarise(
    [{ at: 0, kind: "open" as const, carried: false }, ...INCOMING.map((at) => ({ at, kind: "frame" as const, carried: true })), ...p.exchanges].sort((a, b) => a.at - b.at),
    [...INCOMING.map((m) => ({ arrivedAt: m, deliveredAt: round(m + RTT / 2), direction: "in" as const })), ...p.deliveries],
    HTTP_EXCHANGE_BYTES + INCOMING.length * SSE_EVENT_BYTES + p.bytes,
    true,
    `One long-lived response streams every message as it happens, ${SSE_EVENT_BYTES} bytes of framing each. It’s one-way: the ${OUTGOING.length} messages this client sends are separate POSTs, with full headers.`,
  );
}

function websocket(): TransportResult {
  return summarise(
    [
      { at: 0, kind: "open" as const, carried: false },
      ...INCOMING.map((at) => ({ at, kind: "frame" as const, carried: true })),
      ...OUTGOING.map((at) => ({ at, kind: "frame" as const, carried: true })),
    ].sort((a, b) => a.at - b.at),
    [
      ...INCOMING.map((m) => ({ arrivedAt: m, deliveredAt: round(m + RTT / 2), direction: "in" as const })),
      ...OUTGOING.map((m) => ({ arrivedAt: m, deliveredAt: round(m + RTT / 2), direction: "out" as const })),
    ],
    HTTP_EXCHANGE_BYTES + INCOMING.length * WS_SERVER_FRAME_BYTES + OUTGOING.length * WS_CLIENT_FRAME_BYTES,
    true,
    `One HTTP request to upgrade, then frames both ways on the same connection: ${WS_SERVER_FRAME_BYTES} bytes of header from the server, ${WS_CLIENT_FRAME_BYTES} from the client. The cost moves to the infrastructure: a connection held open for as long as the chat is.`,
  );
}

export function runTransport(t: Transport): TransportResult {
  switch (t) {
    case "poll-10":
      return polling(10);
    case "poll-2":
      return polling(2);
    case "long-poll":
      return longPolling();
    case "sse":
      return sse();
    case "websocket":
      return websocket();
  }
}

/* ------------------------------------------------------------------------------------------------
 * Reconnecting after a deploy
 * --------------------------------------------------------------------------------------------- */

export const STRATEGIES = ["immediate", "backoff", "jitter"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const CLIENTS = 10_000;
/** Handshakes (TLS + auth) the remaining instances can complete per second. */
export const HANDSHAKES_PER_SEC = 2_000;
export const BUCKET_SECONDS = 0.1;
export const RECONNECT_HORIZON = 30;
/** Backoff starts at 1 s and doubles to at most 30 s. */
export const BACKOFF_BASE = 1;
export const BACKOFF_CAP = 30;

export type ReconnectResult = {
  /** Handshake attempts and successful connects per 100 ms bucket. */
  attempts: number[];
  connected: number[];
  /** Attempts the servers turned away. */
  turnedAway: number;
  /** Seconds until every client is back, or null if not within the horizon. */
  allBackAt: number | null;
  /** Clients connected at the end of the horizon. */
  backByEnd: number;
  peakAttemptsPerSec: number;
};

/** A small seeded generator, so the jittered run is the same every time. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function reconnect(strategy: Strategy): ReconnectResult {
  const buckets = Math.round(RECONNECT_HORIZON / BUCKET_SECONDS);
  const perBucket = HANDSHAKES_PER_SEC * BUCKET_SECONDS;
  const random = mulberry32(42);
  const delay = (attempt: number) => {
    if (strategy === "immediate") return BUCKET_SECONDS;
    const cap = Math.min(BACKOFF_CAP, BACKOFF_BASE * 2 ** attempt);
    return strategy === "backoff" ? cap : random() * cap;
  };
  // Without jitter, every client notices the drop and dials at once; with it, even the first try is spread over a second.
  const queue: { at: number; attempt: number }[] = Array.from({ length: CLIENTS }, () => ({
    at: strategy === "jitter" ? random() * BACKOFF_BASE : 0,
    attempt: 0,
  }));
  const attempts = new Array<number>(buckets).fill(0);
  const connected = new Array<number>(buckets).fill(0);
  let turnedAway = 0;
  let back = 0;
  let allBackAt: number | null = null;
  for (let b = 0; b < buckets; b++) {
    const end = (b + 1) * BUCKET_SECONDS;
    const now = queue.filter((c) => c.at < end - 1e-9);
    const later = queue.filter((c) => c.at >= end - 1e-9);
    attempts[b] = now.length;
    const accepted = Math.min(now.length, perBucket);
    connected[b] = accepted;
    back += accepted;
    const rejected = now.slice(accepted);
    turnedAway += rejected.length;
    queue.length = 0;
    queue.push(...later, ...rejected.map((c) => ({ at: end + delay(c.attempt), attempt: c.attempt + 1 })));
    if (back === CLIENTS && allBackAt === null) allBackAt = Math.round(end * 10) / 10;
  }
  return {
    attempts,
    connected,
    turnedAway,
    allBackAt,
    backByEnd: back,
    peakAttemptsPerSec: Math.max(...attempts) / BUCKET_SECONDS,
  };
}
