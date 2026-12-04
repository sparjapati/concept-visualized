/**
 * Reverse proxy protocol termination: 1,000 browsers each load a page of 30 requests through a
 * reverse proxy, which sits in front of an L4 (connection-level) balancer and three app instances.
 * The edge speaks HTTP/1.1 or HTTP/2; the backend hop is pooled HTTP/1.1 keep-alive, nginx’s
 * default HTTP/1.0 (a connection per request), or HTTP/2. Counts connections and handshakes on each
 * side and how the requests spread over the instances. Plus what the app sees with and without
 * forwarded-header handling. Pure.
 */

export const EDGES = ["h1", "h2"] as const;
export type Edge = (typeof EDGES)[number];

export const BACKENDS = ["keepalive", "http10", "h2"] as const;
export type Backend = (typeof BACKENDS)[number];

export const BROWSERS = 1_000;
export const REQUESTS_PER_PAGE = 30;
export const REQUESTS = BROWSERS * REQUESTS_PER_PAGE;
/** Browsers open at most this many HTTP/1.1 connections to one host. */
export const H1_CONNECTIONS_PER_HOST = 6;
/** Warm HTTP/1.1 connections the proxy keeps to the backends. */
export const POOL = 48;
/** With HTTP/2 to the backend, each proxy worker keeps one multiplexed connection. */
export const PROXY_WORKERS = 4;
export const INSTANCES = 3;
/** A mobile round trip, and the round trips a new TCP + TLS 1.3 connection costs before the first request. */
export const EDGE_RTT_MS = 100;
export const HANDSHAKE_RTTS = 2;

export type TerminationResult = {
  edgeConnections: number;
  /** Connection setups at the edge, and the round-trip time they cost all browsers together. */
  edgeHandshakes: number;
  edgeSetupSeconds: number;
  /** TCP connections the proxy opens to the backends while serving the whole load. */
  backendConnections: number;
  /** Requests each app instance ends up serving. */
  perInstance: number[];
  /** The busiest instance’s share of all requests. */
  hottestShare: number;
  caption: string;
};

/** An L4 balancer assigns each new connection to the next instance; every request on it goes there too. */
function spread(connections: number): number[] {
  const conns = new Array<number>(INSTANCES).fill(0);
  for (let c = 0; c < connections; c++) conns[c % INSTANCES]++;
  return conns.map((n) => Math.round((n / connections) * REQUESTS));
}

const EDGE_TEXT: Record<Edge, string> = {
  h1: `HTTP/1.1 at the edge: each browser opens up to ${H1_CONNECTIONS_PER_HOST} connections and pays a handshake on each, and requests queue behind each other on them.`,
  h2: "HTTP/2 at the edge: one connection per browser, all 30 requests multiplexed on it, headers compressed.",
};

const BACKEND_TEXT: Record<Backend, string> = {
  keepalive: `Behind it, a pool of ${POOL} warm HTTP/1.1 connections is reused for all ${REQUESTS.toLocaleString("en-IN")} requests, and the L4 balancer spreads those connections evenly.`,
  http10: `Behind it, nginx’s default proxy_http_version is 1.0: a brand-new TCP connection for every one of the ${REQUESTS.toLocaleString("en-IN")} requests, quietly.`,
  h2: `Behind it, HTTP/2 puts everything on ${PROXY_WORKERS} long-lived connections. The L4 balancer pins each connection, and all its requests, to one instance, so one instance takes half the load.`,
};

export function terminate(edge: Edge, backend: Backend): TerminationResult {
  const edgeConnections = edge === "h1" ? BROWSERS * H1_CONNECTIONS_PER_HOST : BROWSERS;
  const backendConnections = backend === "keepalive" ? POOL : backend === "http10" ? REQUESTS : PROXY_WORKERS;
  const perInstance = spread(backendConnections);
  return {
    edgeConnections,
    edgeHandshakes: edgeConnections,
    edgeSetupSeconds: (edgeConnections * HANDSHAKE_RTTS * EDGE_RTT_MS) / 1000,
    backendConnections,
    perInstance,
    hottestShare: Math.max(...perInstance) / REQUESTS,
    caption: `${EDGE_TEXT[edge]} ${BACKEND_TEXT[backend]}`,
  };
}

/* ------------------------------------------------------------------------------------------------
 * What the app sees behind the proxy
 * --------------------------------------------------------------------------------------------- */

export const STRATEGIES = ["none", "framework"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const PROXY_ADDRESS = "10.0.0.5";
export const CLIENT_ADDRESS = "203.0.113.7";

export type AppView = { label: string; value: string; ok: boolean }[];

export function appView(strategy: Strategy): AppView {
  const honoured = strategy === "framework";
  return [
    { label: "Client IP", value: honoured ? CLIENT_ADDRESS : `${PROXY_ADDRESS} (the proxy, for everyone)`, ok: honoured },
    { label: "Scheme", value: honoured ? "https" : "http", ok: honoured },
    {
      label: "Redirect to login",
      value: honoured ? "https://shop.example.com/login" : "http://shop.example.com/login: the edge bounces it back to https, forever",
      ok: honoured,
    },
    { label: "Session cookie", value: honoured ? "Secure" : "missing Secure: the app thinks it’s on http", ok: honoured },
    { label: "Rate limit bucket", value: honoured ? "one per client" : "one shared by every user", ok: honoured },
  ];
}
