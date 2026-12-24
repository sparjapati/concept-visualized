/**
 * Real-time updates: a pure model of how one server's events reach clients with five techniques,
 * short polling, long polling (RFC 6202), server-sent events (WHATWG HTML), WebSockets (RFC 6455)
 * and webhooks, over one fixed run. Each technique's real rules decide when a request goes out,
 * when the server answers, and which events that answer carries, so the request count, empty
 * responses, per-event latency, overhead bytes and connections held open are all computed from
 * the schedule. Deterministic: no randomness; the run is built once and read at any time `now`.
 *
 * Header and payload sizes are illustrative (they vary with cookies, auth and HTTP version); the
 * framing sizes are real: SSE's `id:`/`data:` lines are counted byte by byte, and a WebSocket
 * frame from the server carrying under 126 bytes has a 2-byte header.
 */

export type Technique = "short-poll" | "long-poll" | "sse" | "websocket" | "webhook";
export type Pattern = "steady" | "bursty" | "rare";

export const TECHNIQUES: readonly Technique[] = ["short-poll", "long-poll", "sse", "websocket", "webhook"];
export const PATTERNS: readonly Pattern[] = ["steady", "bursty", "rare"];

export type RtConfig = {
  technique: Technique;
  pattern: Pattern;
  /** Short polling: time between one poll and the next. */
  pollIntervalMs: number;
  /** Long polling: how long the server holds a request with nothing to say before answering empty. */
  longPollTimeoutMs: number;
  /** How many clients (or, for webhooks, receiving endpoints) are subscribed. */
  clients: number;
};

/** The length of one run of the sim. */
export const RUN_MS = 2 * 60 * 1000;
/** Illustrative one-way network delay between a client and the server. */
export const ONE_WAY_MS = 50;
/**
 * The idle timeout of the proxy in front of the server: nginx's `proxy_read_timeout` and an AWS
 * ALB's connection idle timeout both default to 60 s. A held request that says nothing for this
 * long is cut by the proxy, which answers 504 Gateway Timeout.
 */
export const PROXY_IDLE_TIMEOUT_MS = 60 * 1000;
/** The WHATWG spec suggests a comment line "every 15 seconds or so" to keep legacy proxies from dropping the stream. */
export const SSE_HEARTBEAT_MS = 15 * 1000;
/** Illustrative: how often the server pings each WebSocket. */
export const WS_PING_MS = 30 * 1000;

export const POLL_INTERVALS_MS = [1000, 5 * 1000, 15 * 1000] as const;
export const LONG_POLL_TIMEOUTS_MS = [10 * 1000, 30 * 1000, 90 * 1000] as const;
export const CLIENT_COUNTS = [1, 10, 1000] as const;

/** Illustrative sizes in bytes. */
export const BYTES = {
  /** An HTTP/1.1 GET with typical browser headers and a cookie. */
  requestHeaders: 500,
  /** An HTTP response's status line and headers. */
  responseHeaders: 200,
  /** One event's JSON body. */
  payload: 100,
  /** The WebSocket upgrade GET: the usual headers plus Upgrade, Connection, Sec-WebSocket-Key/Version. */
  wsUpgradeRequest: 600,
  /** The 101 Switching Protocols response. */
  wsUpgradeResponse: 130,
  /** A webhook POST's headers, including a signature header. */
  webhookRequestHeaders: 600,
  /** The receiver's 2xx answer. */
  webhookResponse: 150,
} as const;

/** The SSE comment line the server sends as a heartbeat: ": ping" plus a blank line. */
export const SSE_HEARTBEAT_LINE = ": ping\n\n";

/**
 * Bytes an SSE event adds around its payload: `id: <n>\n`, `data: ` before the payload, and the
 * `\n` ending the data line plus the blank line that dispatches the event.
 */
export function sseFramingBytes(id: number): number {
  return `id: ${id}\n`.length + "data: ".length + "\n\n".length;
}

/** RFC 6455 §5.2: payloads up to 125 bytes fit the 7-bit length, up to 65535 use 16 more bits, else 64. */
export function wsFrameHeaderBytes(payloadBytes: number, fromClient: boolean): number {
  const base = payloadBytes <= 125 ? 2 : payloadBytes <= 0xffff ? 4 : 10;
  return base + (fromClient ? 4 : 0);
}

/** A server ping with no payload (2 bytes) plus the client's masked pong (2 + 4-byte mask). */
export const WS_PING_PONG_BYTES = wsFrameHeaderBytes(0, false) + wsFrameHeaderBytes(0, true);

const BURST_STARTS_S = [6, 25, 31, 58, 90, 104];
const BURST_SIZE = 6;
const BURST_GAP_MS = 40;
const STEADY_EVERY_MS = 2 * 1000;
/** Rare events, with one quiet gap longer than the proxy's idle timeout (9 s → 74 s). */
const RARE_AT_S = [9, 74, 101];

/** When the server publishes, over one run. Sorted ascending. */
export function eventTimes(pattern: Pattern): number[] {
  switch (pattern) {
    case "steady": {
      const out: number[] = [];
      for (let t = 1000; t < RUN_MS; t += STEADY_EVERY_MS) out.push(t);
      return out;
    }
    case "bursty":
      return BURST_STARTS_S.flatMap((s) => Array.from({ length: BURST_SIZE }, (_, i) => s * 1000 + i * BURST_GAP_MS));
    case "rare":
      return RARE_AT_S.map((s) => s * 1000);
  }
}

/** How many entries of a sorted array are <= t. */
export function countUpTo(sorted: readonly number[], t: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export type ResponseKind = "data" | "empty" | "proxy-timeout";

/** One HTTP exchange (or, for SSE and WebSockets, the request that opened the stream). */
export type LaneRequest = { sentAt: number; respondedAt: number; receivedAt: number; kind: ResponseKind; events: number };
export type LaneDelivery = { publishedAt: number; receivedAt: number };
/** A span during which the server holds this client's request or stream open. */
export type HeldSpan = { from: number; to: number };

export type Lane = { requests: LaneRequest[]; held: HeldSpan[]; deliveries: LaneDelivery[] };

/** How many clients' timelines the trace keeps in detail for drawing. */
export const LANE_COUNT = 3;

/** A whole run, flattened into sorted arrays so any moment can be read with binary searches. */
export type Trace = {
  config: RtConfig;
  events: number[];
  requestTimes: number[];
  emptyTimes: number[];
  proxyTimeoutTimes: number[];
  deliveryTimes: number[];
  /** Running sum and max of latency over deliveries sorted by `deliveryTimes`. */
  latencySum: number[];
  latencyMax: number[];
  byteTimes: number[];
  overheadSum: number[];
  payloadSum: number[];
  /** Times at which the number of held-open requests/streams changes, and the count right after. */
  heldTimes: number[];
  heldCount: number[];
  lanes: Lane[];
};

type Raw = {
  requests: number[];
  empties: number[];
  proxy: number[];
  deliveries: { t: number; latency: number }[];
  bytes: { t: number; overhead: number; payload: number }[];
  held: { t: number; delta: number }[];
};

/** Where client `i` of `n` starts, spread over `spreadMs` so the clients aren't in lock-step. */
export const clientPhase = (i: number, n: number, spreadMs: number) => (n <= 1 ? 0 : Math.floor((i * spreadMs) / n));

function shortPoll(cfg: RtConfig, events: number[], phase: number, raw: Raw, lane: Lane | null) {
  let delivered = 0;
  for (let sent = phase; sent < RUN_MS; sent += cfg.pollIntervalMs) {
    const atServer = sent + ONE_WAY_MS;
    const received = atServer + ONE_WAY_MS;
    const upTo = countUpTo(events, atServer);
    const fresh = events.slice(delivered, upTo);
    delivered = upTo;
    raw.requests.push(sent);
    raw.bytes.push({ t: received, overhead: BYTES.requestHeaders + BYTES.responseHeaders, payload: fresh.length * BYTES.payload });
    if (fresh.length === 0) raw.empties.push(received);
    for (const e of fresh) raw.deliveries.push({ t: received, latency: received - e });
    if (lane) {
      lane.requests.push({ sentAt: sent, respondedAt: atServer, receivedAt: received, kind: fresh.length ? "data" : "empty", events: fresh.length });
      for (const e of fresh) lane.deliveries.push({ publishedAt: e, receivedAt: received });
    }
  }
}

function longPoll(cfg: RtConfig, events: number[], phase: number, raw: Raw, lane: Lane | null) {
  let delivered = 0;
  let sent = phase;
  while (sent < RUN_MS) {
    const atServer = sent + ONE_WAY_MS;
    let respondedAt: number;
    let kind: ResponseKind;
    const waiting = countUpTo(events, atServer) - delivered;
    if (waiting > 0) {
      // Events arrived while no request was waiting: answer at once, batching them.
      respondedAt = atServer;
      kind = "data";
    } else {
      const next = events[delivered];
      const deadline = atServer + cfg.longPollTimeoutMs;
      const proxyCut = atServer + PROXY_IDLE_TIMEOUT_MS;
      if (next !== undefined && next <= Math.min(deadline, proxyCut)) {
        respondedAt = next;
        kind = "data";
      } else if (deadline < proxyCut) {
        respondedAt = deadline;
        kind = "empty";
      } else {
        respondedAt = proxyCut;
        kind = "proxy-timeout";
      }
    }
    const upTo = kind === "data" ? countUpTo(events, respondedAt) : delivered;
    const fresh = events.slice(delivered, upTo);
    delivered = upTo;
    const received = respondedAt + ONE_WAY_MS;

    raw.requests.push(sent);
    raw.held.push({ t: atServer, delta: 1 }, { t: respondedAt, delta: -1 });
    raw.bytes.push({ t: received, overhead: BYTES.requestHeaders + BYTES.responseHeaders, payload: fresh.length * BYTES.payload });
    if (kind === "empty") raw.empties.push(received);
    if (kind === "proxy-timeout") {
      raw.empties.push(received);
      raw.proxy.push(received);
    }
    for (const e of fresh) raw.deliveries.push({ t: received, latency: received - e });
    if (lane) {
      lane.requests.push({ sentAt: sent, respondedAt, receivedAt: received, kind, events: fresh.length });
      lane.held.push({ from: atServer, to: respondedAt });
      for (const e of fresh) lane.deliveries.push({ publishedAt: e, receivedAt: received });
    }
    // RFC 6202 §2.1: the client typically sends the next long poll as soon as the response arrives.
    sent = received;
  }
}

/** SSE and WebSockets: one request opens a stream, then each event is pushed as it happens. */
function stream(cfg: RtConfig, events: number[], phase: number, raw: Raw, lane: Lane | null) {
  const ws = cfg.technique === "websocket";
  const atServer = phase + ONE_WAY_MS;
  const open = atServer + ONE_WAY_MS;
  raw.requests.push(phase);
  raw.held.push({ t: atServer, delta: 1 });
  raw.bytes.push({
    t: open,
    overhead: ws ? BYTES.wsUpgradeRequest + BYTES.wsUpgradeResponse : BYTES.requestHeaders + BYTES.responseHeaders,
    payload: 0,
  });
  if (lane) {
    lane.requests.push({ sentAt: phase, respondedAt: atServer, receivedAt: open, kind: "data", events: 0 });
    lane.held.push({ from: atServer, to: RUN_MS });
  }
  events.forEach((e, i) => {
    const sentAt = Math.max(e, atServer);
    const received = sentAt + ONE_WAY_MS;
    const overhead = ws ? wsFrameHeaderBytes(BYTES.payload, false) : sseFramingBytes(i + 1);
    raw.bytes.push({ t: received, overhead, payload: BYTES.payload });
    raw.deliveries.push({ t: received, latency: received - e });
    lane?.deliveries.push({ publishedAt: e, receivedAt: received });
  });
  const every = ws ? WS_PING_MS : SSE_HEARTBEAT_MS;
  const beat = ws ? WS_PING_PONG_BYTES : SSE_HEARTBEAT_LINE.length;
  for (let t = atServer + every; t < RUN_MS; t += every) raw.bytes.push({ t: t + ONE_WAY_MS, overhead: beat, payload: 0 });
}

/** Webhooks: the server POSTs each event to every registered endpoint as it happens. */
function webhook(events: number[], raw: Raw, lane: Lane | null) {
  for (const e of events) {
    const received = e + ONE_WAY_MS;
    raw.requests.push(e);
    raw.bytes.push({ t: received + ONE_WAY_MS, overhead: BYTES.webhookRequestHeaders + BYTES.webhookResponse, payload: BYTES.payload });
    raw.deliveries.push({ t: received, latency: received - e });
    if (lane) {
      lane.requests.push({ sentAt: e, respondedAt: received, receivedAt: received + ONE_WAY_MS, kind: "data", events: 1 });
      lane.deliveries.push({ publishedAt: e, receivedAt: received });
    }
  }
}

const sortNum = (a: number[]) => a.sort((x, y) => x - y);

/** Simulates one run for every client and flattens it into a Trace. */
export function buildTrace(cfg: RtConfig): Trace {
  const events = eventTimes(cfg.pattern);
  const raw: Raw = { requests: [], empties: [], proxy: [], deliveries: [], bytes: [], held: [] };
  const lanes: Lane[] = [];
  const n = Math.max(1, Math.floor(cfg.clients));
  for (let i = 0; i < n; i++) {
    const lane: Lane | null = i < LANE_COUNT ? { requests: [], held: [], deliveries: [] } : null;
    switch (cfg.technique) {
      case "short-poll":
        shortPoll(cfg, events, clientPhase(i, n, cfg.pollIntervalMs), raw, lane);
        break;
      case "long-poll":
        longPoll(cfg, events, clientPhase(i, n, 1000), raw, lane);
        break;
      case "sse":
      case "websocket":
        stream(cfg, events, clientPhase(i, n, 1000), raw, lane);
        break;
      case "webhook":
        webhook(events, raw, lane);
        break;
    }
    if (lane) lanes.push(lane);
  }

  raw.deliveries.sort((a, b) => a.t - b.t);
  const latencySum: number[] = [];
  const latencyMax: number[] = [];
  let sum = 0;
  let max = 0;
  for (const d of raw.deliveries) {
    sum += d.latency;
    max = Math.max(max, d.latency);
    latencySum.push(sum);
    latencyMax.push(max);
  }

  raw.bytes.sort((a, b) => a.t - b.t);
  const overheadSum: number[] = [];
  const payloadSum: number[] = [];
  let o = 0;
  let p = 0;
  for (const b of raw.bytes) {
    o += b.overhead;
    p += b.payload;
    overheadSum.push(o);
    payloadSum.push(p);
  }

  // At the same instant a release goes before an acquire, so a request answered and re-sent at
  // one moment never counts twice.
  raw.held.sort((a, b) => a.t - b.t || a.delta - b.delta);
  const heldCount: number[] = [];
  let h = 0;
  for (const c of raw.held) {
    h += c.delta;
    heldCount.push(h);
  }

  return {
    config: cfg,
    events,
    requestTimes: sortNum(raw.requests),
    emptyTimes: sortNum(raw.empties),
    proxyTimeoutTimes: sortNum(raw.proxy),
    deliveryTimes: raw.deliveries.map((d) => d.t),
    latencySum,
    latencyMax,
    byteTimes: raw.bytes.map((b) => b.t),
    overheadSum,
    payloadSum,
    heldTimes: raw.held.map((c) => c.t),
    heldCount,
    lanes,
  };
}

export type RtStats = {
  published: number;
  requests: number;
  empty: number;
  proxyTimeouts: number;
  delivered: number;
  avgLatencyMs: number | null;
  maxLatencyMs: number | null;
  overheadBytes: number;
  payloadBytes: number;
  heldOpen: number;
};

const at = (arr: readonly number[], n: number) => (n > 0 ? arr[n - 1] : 0);

/** Everything that has happened by `now`. */
export function statsAt(trace: Trace, now: number): RtStats {
  const delivered = countUpTo(trace.deliveryTimes, now);
  const bytes = countUpTo(trace.byteTimes, now);
  return {
    published: countUpTo(trace.events, now),
    requests: countUpTo(trace.requestTimes, now),
    empty: countUpTo(trace.emptyTimes, now),
    proxyTimeouts: countUpTo(trace.proxyTimeoutTimes, now),
    delivered,
    avgLatencyMs: delivered ? at(trace.latencySum, delivered) / delivered : null,
    maxLatencyMs: delivered ? at(trace.latencyMax, delivered) : null,
    overheadBytes: at(trace.overheadSum, bytes),
    payloadBytes: at(trace.payloadSum, bytes),
    heldOpen: at(trace.heldCount, countUpTo(trace.heldTimes, now)),
  };
}

// ---------------------------------------------------------------------------------------------
// The HTTP/1.1 per-domain connection limit, for SSE in several tabs.

/** Chrome and Firefox allow 6 HTTP/1.1 connections per browser and domain, shared by every tab (MDN, EventSource). */
export const HTTP1_CONNECTIONS_PER_DOMAIN = 6;
/** RFC 9113 §6.5.2: SETTINGS_MAX_CONCURRENT_STREAMS starts unlimited; it recommends not less than 100. */
export const H2_RECOMMENDED_MIN_STREAMS = 100;

export type TabProtocol = "http1" | "http2";

export type TabOutcome = {
  /** Tabs whose EventSource has a stream. */
  streaming: number;
  /** Tabs whose EventSource is queued behind the limit and gets nothing. */
  stalled: number;
  /** TCP connections the browser has open to the domain for these streams. */
  connections: number;
  /** Whether another request to the domain (a fetch, an image) still has a free slot. */
  otherRequestsBlocked: boolean;
};

/** What `tabs` tabs, each with one EventSource to the same domain, get over HTTP/1.1 or HTTP/2. */
export function sseTabs(tabs: number, protocol: TabProtocol, maxStreams = H2_RECOMMENDED_MIN_STREAMS): TabOutcome {
  const n = Math.max(0, Math.floor(tabs));
  if (protocol === "http1") {
    const streaming = Math.min(n, HTTP1_CONNECTIONS_PER_DOMAIN);
    return { streaming, stalled: n - streaming, connections: streaming, otherRequestsBlocked: n >= HTTP1_CONNECTIONS_PER_DOMAIN };
  }
  const streaming = Math.min(n, maxStreams);
  return { streaming, stalled: n - streaming, connections: n > 0 ? 1 : 0, otherRequestsBlocked: n >= maxStreams };
}
