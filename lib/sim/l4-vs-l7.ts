/**
 * L4 vs L7 load balancing: the same traffic through a balancer that reads only a connection's
 * addresses (L4) or one that terminates TLS and reads each request (L7). Each scenario is a short
 * run of frames: what the balancer has read so far, where requests land, and how it ends.
 * Also: source-IP vs cookie stickiness for users behind one shared NAT address.
 * Pure: the page steps through `scenarioFrames(layer, scenario)`.
 */
import { hash } from "./hash-ring";

export const LAYERS = ["l4", "l7"] as const;
export type Layer = (typeof LAYERS)[number];

export const SCENARIOS = ["path-routing", "grpc", "backend-dies", "broken-app", "mysql", "end-to-end-tls"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** What the balancer has read of the traffic so far, from least to most. */
export type Visibility = "nothing" | "addresses" | "sni" | "request";

export type Packet = {
  protocol: string;
  /** IP and TCP headers: source and destination address and port (TCP throughout). Every balancer can read these. */
  addresses: string;
  /** The server name from the TLS ClientHello, readable without decrypting; absent without TLS. */
  sni?: string;
  /** The application bytes, summarised a line at a time. */
  payload: string[];
  /** Whether the payload is TLS-encrypted on the wire. */
  encrypted: boolean;
};

/** healthy; broken = the process and its port are up but every request fails; crashed = gone. */
export type Health = "healthy" | "broken" | "crashed";

export type BackendView = {
  name: string;
  pool: string;
  health: Health;
  /** Out of rotation: failed its health check, or not behind this listener at all. */
  excluded?: string;
  /** The latest health check against it, when the scenario runs one. */
  check?: { probe: string; result: string; passed: boolean };
};

export type DeliveryResult = "sent" | "ok" | "error" | "replayed";
export type Delivery = { id: string; label: string; backend: string; result: DeliveryResult };

export type Tone = "success" | "failure" | "side";

export type Frame = {
  caption: string;
  visibility: Visibility;
  /** Where the client's TLS session ends, once that is settled; null before, or without TLS. */
  tlsEndsAt: "balancer" | "backend" | null;
  /** The balancer's latest decision as one line, e.g. "hash(5-tuple) → api-2". */
  decision: string | null;
  backends: BackendView[];
  deliveries: Delivery[];
  outcome: { tone: Tone; text: string } | null;
};

export type ScenarioSpec = { label: string; packet: Packet };

const CLIENT = "203.0.113.7:51544";
const VIP = "198.51.100.1";

export const SCENARIO_SPECS: Record<Scenario, ScenarioSpec> = {
  "path-routing": {
    label: "Route by path",
    packet: {
      protocol: "HTTPS",
      addresses: `${CLIENT} → ${VIP}:443`,
      sni: "shop.example.com",
      payload: ["GET /static/logo.png", "Host: shop.example.com"],
      encrypted: true,
    },
  },
  grpc: {
    label: "gRPC (HTTP/2)",
    packet: {
      protocol: "gRPC over HTTP/2",
      addresses: `${CLIENT} → ${VIP}:443`,
      sni: "orders.example.com",
      payload: ["8 calls on one connection", "POST /orders.Orders/Get × 8"],
      encrypted: true,
    },
  },
  "backend-dies": {
    label: "Backend dies",
    packet: {
      protocol: "HTTPS",
      addresses: `${CLIENT} → ${VIP}:443`,
      sni: "api.example.com",
      payload: ["GET /orders/42", "Host: api.example.com"],
      encrypted: true,
    },
  },
  "broken-app": {
    label: "App broken, port open",
    packet: {
      protocol: "HTTPS",
      addresses: `${CLIENT} → ${VIP}:443`,
      sni: "api.example.com",
      payload: ["GET /orders/42", "Host: api.example.com"],
      encrypted: true,
    },
  },
  mysql: {
    label: "MySQL",
    packet: {
      protocol: "MySQL",
      addresses: `${CLIENT} → ${VIP}:3306`,
      payload: ["server greeting (the server speaks first)", "login, then queries"],
      encrypted: false,
    },
  },
  "end-to-end-tls": {
    label: "End-to-end TLS",
    packet: {
      protocol: "HTTPS with a client certificate (mTLS)",
      addresses: `${CLIENT} → ${VIP}:443`,
      sni: "pay.example.com",
      payload: ["POST /charge", "Host: pay.example.com", "body: card details"],
      encrypted: true,
    },
  },
};

/** The 5-tuple an L4 balancer hashes: the connection's addresses, ports and protocol. */
export function fiveTuple(packet: Packet): string {
  return packet.addresses;
}

/** An L4 pick: the same connection always hashes to the same backend. */
export function hashPick(packet: Packet, backends: string[]): string {
  return backends[hash(fiveTuple(packet)) % backends.length];
}

const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}-${i + 1}`);
const healthy = (pool: string, ns: string[]): BackendView[] => ns.map((name) => ({ name, pool, health: "healthy" }));

/** Builds a scenario's frames one at a time, each starting from the one before. */
function frames(first: Frame, ...changes: Partial<Frame>[]): Frame[] {
  const out = [first];
  for (const change of changes) out.push({ ...out[out.length - 1], ...change });
  return out;
}

function start(caption: string, backends: BackendView[]): Frame {
  return { caption, visibility: "nothing", tlsEndsAt: null, decision: null, backends, deliveries: [], outcome: null };
}

function pathRouting(layer: Layer): Frame[] {
  const spec = SCENARIO_SPECS["path-routing"].packet;
  const api = names("api", 2);
  const intro = "The browser asks for /static/logo.png. Static files live on their own pool; the API pool has none.";
  if (layer === "l4") {
    const pick = hashPick(spec, api);
    const backends: BackendView[] = [
      ...healthy("api", api),
      { name: "static-1", pool: "static", health: "healthy", excluded: "needs its own port or IP" },
    ];
    return frames(
      start(intro, backends),
      {
        caption: "The L4 balancer reads the IP and TCP headers. The request inside is TLS-encrypted bytes it can’t read.",
        visibility: "addresses",
        tlsEndsAt: "backend",
      },
      {
        caption: `It hashes the connection’s 5-tuple and forwards the bytes to ${pick}. It never saw the path, so it couldn’t pick the static pool.`,
        decision: `hash(5-tuple) → ${pick}`,
        deliveries: [{ id: "r1", label: "/static/logo.png", backend: pick, result: "sent" }],
      },
      {
        caption: `${pick} decrypts the request and has no such file.`,
        deliveries: [{ id: "r1", label: "/static/logo.png", backend: pick, result: "error" }],
        outcome: {
          tone: "failure",
          text: "404 from the wrong pool. An L4 listener can’t route by path or host: each service needs its own port or IP.",
        },
      },
    );
  }
  return frames(
    start(intro, [...healthy("api", api), ...healthy("static", ["static-1"])]),
    {
      caption: "The L7 balancer completes the TLS handshake itself, using the site’s certificate and key, and decrypts the request.",
      visibility: "request",
      tlsEndsAt: "balancer",
    },
    {
      caption: "It reads the path and matches the rule path_beg /static/, then forwards the request to static-1, adding X-Forwarded-For.",
      decision: "path_beg /static/ → static-1",
      deliveries: [{ id: "r1", label: "/static/logo.png", backend: "static-1", result: "sent" }],
    },
    {
      caption: "static-1 serves the file.",
      deliveries: [{ id: "r1", label: "/static/logo.png", backend: "static-1", result: "ok" }],
      outcome: { tone: "success", text: "200 OK. Routing by path, host or header needs a balancer that can read the request." },
    },
  );
}

export const GRPC_CALLS = 8;
const GRPC_BACKENDS = names("api", 4);

/** Where each call on one long-lived HTTP/2 connection lands: pinned with it (L4), or spread call by call (L7). */
export function grpcPlacement(layer: Layer): string[] {
  const spec = SCENARIO_SPECS.grpc.packet;
  if (layer === "l4") return Array<string>(GRPC_CALLS).fill(hashPick(spec, GRPC_BACKENDS));
  // Least outstanding requests: with equal backends and calls still open, that's a rotation.
  return Array.from({ length: GRPC_CALLS }, (_, i) => GRPC_BACKENDS[i % GRPC_BACKENDS.length]);
}

function grpc(layer: Layer): Frame[] {
  const placement = grpcPlacement(layer);
  const calls = (upTo: number, result: DeliveryResult): Delivery[] =>
    placement.slice(0, upTo).map((backend, i) => ({ id: `c${i + 1}`, label: `#${i + 1}`, backend, result }));
  const half = GRPC_CALLS / 2;
  const intro = "A gRPC client opens one HTTP/2 connection and keeps it, sending every call down it as a separate stream.";
  if (layer === "l4") {
    const pick = placement[0];
    return frames(
      start(intro, healthy("api", GRPC_BACKENDS)),
      {
        caption: `The L4 balancer sees one new connection, hashes its 5-tuple and pins it to ${pick}.`,
        visibility: "addresses",
        tlsEndsAt: "backend",
        decision: `hash(5-tuple) → ${pick}`,
      },
      {
        caption: `Calls 1–${half} are just more bytes on that connection, so they all go to ${pick}.`,
        deliveries: calls(half, "ok"),
      },
      {
        caption: `So do calls ${half + 1}–${GRPC_CALLS}. The balancer decided once, for the connection, and never again.`,
        deliveries: calls(GRPC_CALLS, "ok"),
        outcome: {
          tone: "failure",
          text: `${pick} runs all ${GRPC_CALLS} calls while three backends idle: L4 balances connections, not requests.`,
        },
      },
    );
  }
  return frames(
    start(intro, healthy("api", GRPC_BACKENDS)),
    {
      caption: "The L7 balancer ends the client’s connection itself and keeps its own connections open to every backend.",
      visibility: "request",
      tlsEndsAt: "balancer",
    },
    {
      caption: `It decides each call separately: calls 1–${half} go to the backend with the fewest calls in flight.`,
      decision: "least request, per call",
      deliveries: calls(half, "ok"),
    },
    {
      caption: `Calls ${half + 1}–${GRPC_CALLS} spread the same way, over the same single client connection.`,
      deliveries: calls(GRPC_CALLS, "ok"),
      outcome: { tone: "success", text: `${GRPC_CALLS / GRPC_BACKENDS.length} calls each. Per-request balancing is what HTTP/2 and gRPC need.` },
    },
  );
}

function backendDies(layer: Layer): Frame[] {
  const api = names("api", 3);
  const spec = SCENARIO_SPECS["backend-dies"].packet;
  const pick = layer === "l4" ? hashPick(spec, api) : "api-2";
  const other = api.find((n) => n !== pick)!;
  const crashed = (b: BackendView[]) => b.map((x) => (x.name === pick ? { ...x, health: "crashed" as const } : x));
  const intro = "A client fetches an order. Partway through, the backend handling it crashes.";
  if (layer === "l4") {
    return frames(
      start(intro, healthy("api", api)),
      {
        caption: `The L4 balancer hashes the connection to ${pick} and forwards the encrypted bytes.`,
        visibility: "addresses",
        tlsEndsAt: "backend",
        decision: `hash(5-tuple) → ${pick}`,
        deliveries: [{ id: "r1", label: "GET /orders/42", backend: pick, result: "sent" }],
      },
      {
        caption: `${pick} crashes mid-request. Its connection drops, and the bytes it was sent are gone with it.`,
        backends: crashed(healthy("api", api)),
        deliveries: [{ id: "r1", label: "GET /orders/42", backend: pick, result: "error" }],
        outcome: {
          tone: "failure",
          text: "The client gets a connection reset. L4 only knows connections, so it has no request to replay elsewhere.",
        },
      },
    );
  }
  return frames(
    start(intro, healthy("api", api)),
    {
      caption: `The L7 balancer decrypts the request, sees GET /orders/42, and sends it to ${pick} over its own connection.`,
      visibility: "request",
      tlsEndsAt: "balancer",
      decision: `round robin → ${pick}`,
      deliveries: [{ id: "r1", label: "GET /orders/42", backend: pick, result: "sent" }],
    },
    {
      caption: `${pick} crashes mid-request. The balancer still holds the whole request, and a GET is idempotent.`,
      backends: crashed(healthy("api", api)),
      deliveries: [{ id: "r1", label: "GET /orders/42", backend: pick, result: "error" }],
    },
    {
      caption: `retry-on conn-failure: it replays the request on ${other}, before the client sees anything.`,
      decision: `retry → ${other}`,
      deliveries: [
        { id: "r1", label: "GET /orders/42", backend: pick, result: "replayed" },
        { id: "r1-retry", label: "GET /orders/42", backend: other, result: "ok" },
      ],
      outcome: {
        tone: "success",
        text: "The client gets 200 OK, a little late. Replaying is only safe because GET is idempotent.",
      },
    },
  );
}

export const BROKEN_APP_REQUESTS = 6;

/** Which backend each request goes to: round robin over whatever is in rotation. */
export function brokenAppPlacement(layer: Layer): string[] {
  const api = names("api", 3);
  const rotation = layer === "l4" ? api : api.filter((n) => n !== "api-2");
  return Array.from({ length: BROKEN_APP_REQUESTS }, (_, i) => rotation[i % rotation.length]);
}

function brokenApp(layer: Layer): Frame[] {
  const api = names("api", 3);
  const base = healthy("api", api).map((b) => (b.name === "api-2" ? { ...b, health: "broken" as const } : b));
  const l4 = layer === "l4";
  const checked = base.map((b) => ({
    ...b,
    check: l4
      ? { probe: "TCP connect :8080", result: "port open", passed: true }
      : b.health === "broken"
        ? { probe: "GET /actuator/health", result: "503 DOWN", passed: false }
        : { probe: "GET /actuator/health", result: "200 UP", passed: true },
    excluded: !l4 && b.health === "broken" ? "failed health check" : undefined,
  }));
  const placement = brokenAppPlacement(layer);
  const deliveries: Delivery[] = placement.map((backend, i) => ({
    id: `r${i + 1}`,
    label: `#${i + 1}`,
    backend,
    result: backend === "api-2" ? "error" : "ok",
  }));
  const failed = deliveries.filter((d) => d.result === "error").length;
  return frames(
    start("api-2 has run out of database connections. Its process is up and its port is open, but every request returns 500.", base),
    l4
      ? {
          caption: "The L4 balancer’s health check opens a TCP connection to each backend. api-2 accepts it, so it passes.",
          backends: checked,
        }
      : {
          caption: "The L7 balancer’s health check calls GET /actuator/health. api-2’s app reports itself DOWN, so it is taken out of rotation.",
          backends: checked,
        },
    {
      caption: `${BROKEN_APP_REQUESTS} requests arrive and are spread round robin over the backends in rotation.`,
      visibility: l4 ? "addresses" : "request",
      tlsEndsAt: l4 ? "backend" : "balancer",
      decision: l4 ? "round robin over api-1, api-2, api-3" : "round robin over api-1, api-3",
      deliveries,
      outcome: l4
        ? { tone: "failure", text: `${failed} of ${BROKEN_APP_REQUESTS} requests fail. “Port open” says nothing about whether the app works.` }
        : { tone: "success", text: `${failed} of ${BROKEN_APP_REQUESTS} fail. An HTTP health check sees the app’s own view of its health.` },
    },
  );
}

function mysql(layer: Layer): Frame[] {
  const db = names("db", 2);
  const intro = "An app connects to a pool of MySQL read replicas through the balancer on port 3306.";
  if (layer === "l4") {
    return frames(
      start(intro, healthy("replicas", db)),
      {
        caption: "The L4 balancer (HAProxy mode tcp) accepts the connection and picks the replica with the fewest connections.",
        visibility: "addresses",
        decision: "leastconn → db-1",
      },
      {
        caption: "From then on it copies bytes both ways: the server’s greeting, the login, the queries. It never needs to understand any of them.",
        deliveries: [{ id: "q", label: "SELECT …", backend: "db-1", result: "ok" }],
        outcome: { tone: "success", text: "Works. L4 balances any protocol over TCP or UDP because it never reads the payload." },
      },
    );
  }
  return frames(
    start(intro, healthy("replicas", db)),
    {
      caption: "The L7 balancer (HAProxy mode http) accepts the connection and waits for an HTTP request line to route on.",
      visibility: "addresses",
      decision: "waiting for an HTTP request…",
    },
    {
      caption: "But in MySQL the server speaks first: the client is waiting for a greeting. Each side waits for the other.",
      outcome: {
        tone: "failure",
        text: "The connection times out. An HTTP balancer only routes protocols it can parse; MySQL needs mode tcp.",
      },
    },
  );
}

function endToEndTls(layer: Layer): Frame[] {
  const pay = names("pay", 2);
  const spec = SCENARIO_SPECS["end-to-end-tls"].packet;
  const intro = "A payments client sends card details over TLS and proves who it is with a client certificate (mTLS). Only the payments app should ever decrypt them.";
  if (layer === "l4") {
    const pick = hashPick(spec, pay);
    return frames(
      start(intro, healthy("payments", pay)),
      {
        caption: "The L4 balancer peeks at the unencrypted TLS ClientHello: its server name (SNI) is pay.example.com, so it picks the payments pool.",
        visibility: "sni",
        decision: `SNI pay.example.com → payments, hash → ${pick}`,
      },
      {
        caption: `It passes the TLS stream through untouched. ${pick} completes the handshake, checks the client certificate and decrypts the request.`,
        tlsEndsAt: "backend",
        deliveries: [{ id: "r1", label: "POST /charge", backend: pick, result: "ok" }],
        outcome: {
          tone: "success",
          text: "Encrypted end to end. The balancer routed by hostname but never held a key or saw the card details.",
        },
      },
    );
  }
  return frames(
    start(intro, healthy("payments", pay)),
    {
      caption: "The L7 balancer terminates TLS: it holds pay.example.com’s certificate and private key, and it checks the client certificate itself.",
      visibility: "request",
      tlsEndsAt: "balancer",
    },
    {
      caption: "It reads the decrypted request, card details included, then re-encrypts it to pay-1. pay-1 sees the balancer’s connection, not the client’s certificate.",
      decision: "Host pay.example.com → pay-1",
      deliveries: [{ id: "r1", label: "POST /charge", backend: "pay-1", result: "ok" }],
      outcome: {
        tone: "side",
        text: "It works, but the balancer is now a decryption point: it holds your private key and sees card data in plaintext.",
      },
    },
  );
}

const BUILDERS: Record<Scenario, (layer: Layer) => Frame[]> = {
  "path-routing": pathRouting,
  grpc,
  "backend-dies": backendDies,
  "broken-app": brokenApp,
  mysql,
  "end-to-end-tls": endToEndTls,
};

/** Every frame of one scenario through one kind of balancer; frame 0 is the setup. */
export function scenarioFrames(layer: Layer, scenario: Scenario): Frame[] {
  return BUILDERS[scenario](layer);
}

/** Sticky sessions: source-IP hash or a balancer-set cookie, for users who may share one public IP. */
export type StickyMode = "source-ip" | "cookie";

export type StickyUser = { id: string; ip: string; group: "office" | "home" | "mobile" };

/** One office of users behind a single NAT address, some home users, and one phone that changes network. */
export const OFFICE_USERS = 24;
export const OFFICE_IP = "198.51.100.20";
export const STICKY_BACKENDS = names("app", 4);
/** The phone's address on Wi-Fi, and after it switches to mobile data mid-session. */
export const MOBILE_IPS = ["192.0.2.77", "203.0.113.140"] as const;

export const STICKY_USERS: StickyUser[] = [
  ...Array.from({ length: OFFICE_USERS }, (_, i): StickyUser => ({ id: `office-${i + 1}`, ip: OFFICE_IP, group: "office" })),
  ...Array.from({ length: 7 }, (_, i): StickyUser => ({ id: `home-${i + 1}`, ip: `192.0.2.${10 + i * 7}`, group: "home" })),
  { id: "phone", ip: MOBILE_IPS[0], group: "mobile" },
];

const ipPick = (ip: string) => STICKY_BACKENDS[hash(ip) % STICKY_BACKENDS.length];

/**
 * Where each user's session lives. Source-IP hash maps an address to a backend, so everyone behind
 * one address shares a backend; a cookie is set per user on the first visit (here, in rotation).
 */
export function stickyAssignment(mode: StickyMode): Record<string, string> {
  return Object.fromEntries(
    STICKY_USERS.map((u, i) => [u.id, mode === "source-ip" ? ipPick(u.ip) : STICKY_BACKENDS[i % STICKY_BACKENDS.length]]),
  );
}

/** Users per backend, in STICKY_BACKENDS order. */
export function stickyCounts(mode: StickyMode): number[] {
  const assignment = stickyAssignment(mode);
  return STICKY_BACKENDS.map((b) => STICKY_USERS.filter((u) => assignment[u.id] === b).length);
}

/** Where the phone's requests go before and after its address changes. The cookie travels with it. */
export function phoneAfterSwitch(mode: StickyMode): { before: string; after: string } {
  const before = stickyAssignment(mode).phone;
  return { before, after: mode === "source-ip" ? ipPick(MOBILE_IPS[1]) : before };
}
