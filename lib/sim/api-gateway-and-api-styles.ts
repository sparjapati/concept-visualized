/**
 * One mobile screen (an order page) that needs data from four services, fetched three ways:
 * straight from the phone, through a routing gateway, or through a backend-for-frontend that
 * aggregates; and in three API styles (REST, GraphQL, gRPC). Everything here is computed from a
 * small latency and payload model; every number in it is illustrative.
 */

export type Path = "direct" | "gateway" | "bff";
export type Style = "rest" | "graphql" | "grpc";
/** What the request carries: a good token, a bad one, or a client that has used up its quota. */
export type RequestKind = "ok" | "badToken" | "overLimit";
export type ServiceId = "users" | "orders" | "catalog" | "shipping";

export type ApiConfig = { path: Path; style: Style; request: RequestKind };

export const PATHS: readonly Path[] = ["direct", "gateway", "bff"];
export const STYLES: readonly Style[] = ["rest", "graphql", "grpc"];
export const REQUESTS: readonly RequestKind[] = ["ok", "badToken", "overLimit"];
export const SERVICES: readonly ServiceId[] = ["users", "orders", "catalog", "shipping"];

export const SERVICE_NAMES: Record<ServiceId, string> = {
  users: "Users",
  orders: "Orders",
  catalog: "Catalog",
  shipping: "Shipping",
};

/** Illustrative network and processing costs. */
export const NET = {
  /** One round trip between the phone and the region the backend runs in (a mobile network). */
  mobileRttMs: 100,
  /** One round trip between two machines inside the data centre. */
  hopRttMs: 2,
  /** Download speed of the phone: 125 bytes per ms is 1 Mbit/s. */
  mobileBytesPerMs: 125,
  /** The gateway checking the JWT signature and expiry, plus a rate-limit counter. */
  edgeMs: 2,
  /** A service checking the JWT itself when nothing in front of it does. */
  serviceAuthMs: 1,
  /** A GraphQL server parsing and validating the query document before resolving it. */
  graphqlParseMs: 2,
  /** The BFF stitching the results into one response. */
  composeMs: 1,
} as const;

/** Protobuf drops field names and packs numbers as varints; half the JSON size is an illustrative ratio, not a law. */
export const PROTO_RATIO = 0.5;
/** The bytes a JSON envelope (`{"data": …}`) adds to a trimmed GraphQL or BFF response. */
export const ENVELOPE_BYTES = 40;
/** A short application/problem+json body (RFC 9457) for a 401 or 429. */
export const PROBLEM_BYTES = 180;

/** One piece of data the screen needs. `wave` 2 needs the order id from wave 1. */
type Resource = {
  key: string;
  service: ServiceId;
  rest: string;
  fullBytes: number;
  usedBytes: number;
  serviceMs: number;
  wave: 1 | 2;
};

export const ORDER_ID = 42;
export const ITEM_COUNT = 3;

const PRODUCT = { fullBytes: 2200, usedBytes: 150, serviceMs: 15 };

/** What the order screen shows, and what each service's full representation weighs (illustrative). */
export const RESOURCES: readonly Resource[] = [
  { key: "user", service: "users", rest: "GET /users/7", fullBytes: 1600, usedBytes: 120, serviceMs: 20, wave: 1 },
  { key: "order", service: "orders", rest: `GET /orders/${ORDER_ID}`, fullBytes: 1400, usedBytes: 200, serviceMs: 30, wave: 1 },
  ...Array.from({ length: ITEM_COUNT }, (_, i) => ({
    key: `product${i + 1}`,
    service: "catalog" as const,
    rest: `GET /products/${101 + i}`,
    ...PRODUCT,
    wave: 2 as const,
  })),
  { key: "shipping", service: "shipping", rest: `GET /shipments?order=${ORDER_ID}`, fullBytes: 900, usedBytes: 100, serviceMs: 40, wave: 2 },
];

/** Bytes the screen actually renders: the same whichever way the data travels. */
export const USED_BYTES = RESOURCES.reduce((n, r) => n + r.usedBytes, 0);
/** A batched lookup of all three products costs a little more than one product. */
const BATCH_PRODUCTS_MS = 18;

/** One call to a service, as the chosen style shapes it. */
export type Call = {
  key: string;
  service: ServiceId;
  label: string;
  wave: 1 | 2;
  serviceMs: number;
  /** Bytes in the response body. */
  bytes: number;
  /** Bytes of it the screen uses. */
  usedBytes: number;
};

/** Short labels for the sim: a gRPC method is really `/package.Service/Method`. */
const GRPC_METHOD: Record<string, string> = {
  user: "Users.GetUser",
  order: "Orders.GetOrder",
  shipping: "Shipping.GetShipment",
};
const GQL_FIELD: Record<string, string> = {
  user: "user { name }",
  order: "order { status total }",
  shipping: "shipment { eta }",
};

/**
 * The calls one style needs. REST is one resource per URL, so three items mean three product
 * calls; GraphQL and gRPC fetch the three products in one call (a list field, a batch method).
 * GraphQL returns only the fields asked for; REST and gRPC return the whole representation.
 */
export function callsFor(style: Style): Call[] {
  if (style === "rest") {
    return RESOURCES.map((r) => ({
      key: r.key,
      service: r.service,
      label: r.rest,
      wave: r.wave,
      serviceMs: r.serviceMs,
      bytes: r.fullBytes,
      usedBytes: r.usedBytes,
    }));
  }
  const single = RESOURCES.filter((r) => r.service !== "catalog");
  const products: Call = {
    key: "products",
    service: "catalog",
    label: style === "graphql" ? "products(ids) { name price }" : "Catalog.BatchGetProducts",
    wave: 2,
    serviceMs: BATCH_PRODUCTS_MS,
    bytes:
      style === "graphql"
        ? ITEM_COUNT * PRODUCT.usedBytes + ENVELOPE_BYTES
        : Math.round(ITEM_COUNT * PRODUCT.fullBytes * PROTO_RATIO),
    usedBytes: ITEM_COUNT * PRODUCT.usedBytes,
  };
  const calls = single.map(
    (r): Call => ({
      key: r.key,
      service: r.service,
      label: style === "graphql" ? GQL_FIELD[r.key] : GRPC_METHOD[r.key],
      wave: r.wave,
      serviceMs: r.serviceMs,
      bytes: style === "graphql" ? r.usedBytes + ENVELOPE_BYTES : Math.round(r.fullBytes * PROTO_RATIO),
      usedBytes: r.usedBytes,
    }),
  );
  // Keep the screen's order: user, order, products, shipping.
  return [calls[0], calls[1], products, calls[2]];
}

export type SegmentKind =
  /** Bytes on the mobile network (half a round trip, plus download time on the way back). */
  | "net"
  /** The gateway's JWT and rate-limit checks. */
  | "edge"
  /** A service checking the JWT itself. */
  | "auth"
  /** A data-centre hop between the gateway or BFF and a service. */
  | "hop"
  /** GraphQL parse and validate. */
  | "parse"
  /** The service doing the work. */
  | "service"
  /** The BFF waiting for its fan-out. */
  | "wait"
  /** The BFF composing one response. */
  | "compose"
  /** A rejection travelling back. */
  | "reject";

export type Segment = { kind: SegmentKind; start: number; end: number };

export type Row = {
  key: string;
  label: string;
  /** Who issued it: the phone, or the BFF on the phone's behalf. */
  caller: "client" | "bff";
  /** The service it ends at, or null for the phone's single call to the BFF. */
  service: ServiceId | null;
  wave: 1 | 2;
  start: number;
  end: number;
  segments: Segment[];
  status: 200 | 401 | 429;
  /** Whether the request reached a service at all. */
  reachedService: boolean;
};

export type RejectedAt = "edge" | "service" | null;

export type ApiResult = {
  config: ApiConfig;
  rows: Row[];
  totalMs: number;
  status: 200 | 401 | 429;
  rejectedAt: RejectedAt;
  /** Requests the phone sent over the mobile network. */
  clientRequests: number;
  /** Sequential rounds of those requests (a round can't start before the one it depends on returns). */
  clientWaves: number;
  /** Response bytes over the mobile network. */
  mobileBytes: number;
  /** Of those, the bytes the screen renders (0 when rejected). */
  usedBytes: number;
  /** Response bytes between the BFF and the services (0 unless the path is bff). */
  internalBytes: number;
  /** Requests that reached a service. */
  backendCalls: number;
  /** How many times a JWT was verified, and by whom. */
  tokenChecks: number;
  tokenCheckedBy: "services" | "gateway";
  /** False when the client is over its limit and nothing shared enforced it. */
  limitEnforced: boolean;
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const download = (bytes: number) => bytes / NET.mobileBytesPerMs;

/** Builds the segments of one call from a list of [kind, duration] steps starting at `start`. */
function lay(start: number, steps: [SegmentKind, number][]): { segments: Segment[]; end: number } {
  let t = start;
  const segments: Segment[] = [];
  for (const [kind, ms] of steps) {
    if (ms <= 0) continue;
    segments.push({ kind, start: round1(t), end: round1(t + ms) });
    t += ms;
  }
  return { segments, end: round1(t) };
}

/** The phone calling each service itself, or through a routing-only gateway. */
function clientFanOut(config: ApiConfig, calls: Call[]): ApiResult {
  const { path, style, request } = config;
  const viaGateway = path === "gateway";
  const parseMs = style === "graphql" ? NET.graphqlParseMs : 0;
  const halfRtt = NET.mobileRttMs / 2;
  const halfHop = NET.hopRttMs / 2;
  const rejectStatus = request === "badToken" ? 401 : 429;
  // Each service checks the token itself on the direct path, but there is no shared limiter there.
  const rejects = viaGateway ? request !== "ok" : request === "badToken";

  const rows: Row[] = [];
  const layCall = (c: Call, start: number): Row => {
    if (rejects) {
      const steps: [SegmentKind, number][] = viaGateway
        ? [["net", halfRtt], ["edge", NET.edgeMs], ["reject", halfRtt + download(PROBLEM_BYTES)]]
        : [["net", halfRtt], ["auth", NET.serviceAuthMs], ["reject", halfRtt + download(PROBLEM_BYTES)]];
      const { segments, end } = lay(start, steps);
      return { key: c.key, label: c.label, caller: "client", service: c.service, wave: c.wave, start, end, segments, status: rejectStatus, reachedService: !viaGateway };
    }
    const steps: [SegmentKind, number][] = viaGateway
      ? [["net", halfRtt], ["edge", NET.edgeMs], ["hop", halfHop], ["parse", parseMs], ["service", c.serviceMs], ["hop", halfHop], ["net", halfRtt + download(c.bytes)]]
      : [["net", halfRtt], ["auth", NET.serviceAuthMs], ["parse", parseMs], ["service", c.serviceMs], ["net", halfRtt + download(c.bytes)]];
    const { segments, end } = lay(start, steps);
    return { key: c.key, label: c.label, caller: "client", service: c.service, wave: c.wave, start, end, segments, status: 200, reachedService: true };
  };

  const wave1 = calls.filter((c) => c.wave === 1).map((c) => layCall(c, 0));
  rows.push(...wave1);
  if (!rejects) {
    // Wave 2 needs the order id, so it starts when the order response has arrived.
    const orderRow = wave1.find((r) => r.service === "orders");
    const start = orderRow ? orderRow.end : 0;
    rows.push(...calls.filter((c) => c.wave === 2).map((c) => layCall(c, start)));
  }

  const sent = rows.length;
  const mobileBytes = rejects ? sent * PROBLEM_BYTES : calls.reduce((n, c) => n + c.bytes, 0);
  return {
    config,
    rows,
    totalMs: Math.max(...rows.map((r) => r.end)),
    status: rejects ? rejectStatus : 200,
    rejectedAt: rejects ? (viaGateway ? "edge" : "service") : null,
    clientRequests: sent,
    clientWaves: rejects ? 1 : 2,
    mobileBytes,
    usedBytes: rejects ? 0 : USED_BYTES,
    internalBytes: 0,
    backendCalls: rows.filter((r) => r.reachedService).length,
    tokenChecks: sent,
    tokenCheckedBy: viaGateway ? "gateway" : "services",
    limitEnforced: request !== "overLimit" || viaGateway,
  };
}

/** The phone makes one call; the BFF checks it, fans out in two waves, and returns one trimmed response. */
function bffAggregate(config: ApiConfig, calls: Call[]): ApiResult {
  const { style, request } = config;
  const halfRtt = NET.mobileRttMs / 2;
  const halfHop = NET.hopRttMs / 2;
  const parseMs = style === "graphql" ? NET.graphqlParseMs : 0;
  const responseBytes = USED_BYTES + ENVELOPE_BYTES;

  if (request !== "ok") {
    const status = request === "badToken" ? 401 : 429;
    const { segments, end } = lay(0, [["net", halfRtt], ["edge", NET.edgeMs], ["reject", halfRtt + download(PROBLEM_BYTES)]]);
    return {
      config,
      rows: [{ key: "screen", label: `GET /screens/order/${ORDER_ID}`, caller: "client", service: null, wave: 1, start: 0, end, segments, status, reachedService: false }],
      totalMs: end,
      status,
      rejectedAt: "edge",
      clientRequests: 1,
      clientWaves: 1,
      mobileBytes: PROBLEM_BYTES,
      usedBytes: 0,
      internalBytes: 0,
      backendCalls: 0,
      tokenChecks: 1,
      tokenCheckedBy: "gateway",
      limitEnforced: true,
    };
  }

  const fanOutStart = halfRtt + NET.edgeMs;
  const layInternal = (c: Call, start: number): Row => {
    const { segments, end } = lay(start, [["hop", halfHop], ["parse", parseMs], ["service", c.serviceMs], ["hop", halfHop]]);
    return { key: c.key, label: c.label, caller: "bff", service: c.service, wave: c.wave, start, end, segments, status: 200, reachedService: true };
  };
  const wave1 = calls.filter((c) => c.wave === 1).map((c) => layInternal(c, fanOutStart));
  const orderEnd = wave1.find((r) => r.service === "orders")?.end ?? fanOutStart;
  const wave2 = calls.filter((c) => c.wave === 2).map((c) => layInternal(c, orderEnd));
  const fanOutEnd = Math.max(...[...wave1, ...wave2].map((r) => r.end));

  const { segments, end } = lay(0, [
    ["net", halfRtt],
    ["edge", NET.edgeMs],
    ["wait", fanOutEnd - fanOutStart],
    ["compose", NET.composeMs],
    ["net", halfRtt + download(responseBytes)],
  ]);
  const clientRow: Row = { key: "screen", label: `GET /screens/order/${ORDER_ID}`, caller: "client", service: null, wave: 1, start: 0, end, segments, status: 200, reachedService: false };
  const internal = [...wave1, ...wave2];
  return {
    config,
    rows: [clientRow, ...internal],
    totalMs: end,
    status: 200,
    rejectedAt: null,
    clientRequests: 1,
    clientWaves: 1,
    mobileBytes: responseBytes,
    usedBytes: USED_BYTES,
    internalBytes: calls.reduce((n, c) => n + c.bytes, 0),
    backendCalls: internal.length,
    tokenChecks: 1,
    tokenCheckedBy: "gateway",
    limitEnforced: true,
  };
}

/** Lays out every call of one configuration on a shared timeline. */
export function simulate(config: ApiConfig): ApiResult {
  const calls = callsFor(config.style);
  return config.path === "bff" ? bffAggregate(config, calls) : clientFanOut(config, calls);
}

/** Every configuration the sim can show. */
export function allConfigs(): ApiConfig[] {
  return PATHS.flatMap((path) => STYLES.flatMap((style) => REQUESTS.map((request) => ({ path, style, request }))));
}

/** A fixed time axis wide enough for the slowest configuration, so bars compare across settings. */
export const AXIS_MS = Math.ceil(Math.max(...allConfigs().map((c) => simulate(c).totalMs)) / 50) * 50;

/** The most bytes any configuration sends to the phone, for a shared bytes bar. */
export const MAX_MOBILE_BYTES = Math.max(...allConfigs().map((c) => simulate(c).mobileBytes));

/** Share of the mobile bytes the screen didn't use. */
export function overFetchShare(r: ApiResult): number {
  if (r.mobileBytes === 0 || r.usedBytes === 0) return 0;
  return 1 - r.usedBytes / r.mobileBytes;
}

/** How far a segment is drawn at time `t`: 0 before it starts, 1 once it has ended. */
export function segmentProgress(s: Segment, t: number): number {
  if (t <= s.start) return 0;
  if (t >= s.end || s.end === s.start) return 1;
  return (t - s.start) / (s.end - s.start);
}

export type Tone = "neutral" | "success" | "failure" | "side";

/** One sentence on what this configuration shows, for the sim's caption. */
export function explain(r: ApiResult): { tone: Tone; text: string } {
  const { path, style, request } = r.config;
  const ms = Math.round(r.totalMs);
  if (r.rejectedAt === "edge") {
    const why = request === "badToken" ? "401: the JWT signature doesn’t verify" : "429: this client has used its quota";
    return {
      tone: "success",
      text: `Rejected at the gateway (${why}) after ${ms} ms. No service saw the request; one place checked it.`,
    };
  }
  if (r.rejectedAt === "service") {
    return {
      tone: "side",
      text: `Each service checked the token and sent 401, so ${r.backendCalls} services worked on a request nobody should serve. One forgotten check lets it through.`,
    };
  }
  if (path === "direct" && request === "overLimit") {
    return {
      tone: "failure",
      text: `Over its limit, yet all ${r.backendCalls} calls reached a service: nothing shared counts this client’s calls. Each service would need its own limiter.`,
    };
  }
  if (path === "bff") {
    const inner =
      style === "rest"
        ? "The per-item REST calls happen inside the data centre (~2 ms each)."
        : style === "graphql"
          ? "GraphQL inside: each service returns only the fields asked for."
          : "gRPC inside: half the bytes, the same round trips.";
    return { tone: "success", text: `One phone round trip: ${ms} ms, ${r.mobileBytes} bytes, nearly all shown. ${inner}` };
  }
  const where = path === "gateway" ? "A routing gateway keeps the round trips: " : "";
  const styleNote =
    style === "rest"
      ? `REST returns whole resources and one URL per product, so ${r.clientRequests} requests in ${r.clientWaves} waves`
      : style === "graphql"
        ? `GraphQL trims the bytes, but the phone still waits for ${r.clientWaves} waves of calls`
        : `gRPC halves the bytes (illustrative) and batches products, still ${r.clientWaves} waves`;
  return { tone: path === "gateway" ? "side" : "neutral", text: `${where}${styleNote}; ${ms} ms.` };
}
