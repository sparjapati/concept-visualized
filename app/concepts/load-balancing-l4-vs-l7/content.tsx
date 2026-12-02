/** Text and data for the L4 vs L7 load balancing page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

export const LAYER_ROWS: DataTableRow[] = [
  {
    key: "l4",
    cells: [
      <strong key="n">L4</strong>,
      "Transport (TCP/UDP)",
      "Source and destination IP and port; the bytes inside are opaque",
      "The connection’s 5-tuple, nothing about the content",
    ],
  },
  {
    key: "l7",
    cells: [
      <strong key="n">L7</strong>,
      "Application (HTTP, gRPC, WebSocket)",
      "The full parsed request: method, path, host, headers, cookies, body",
      <>
        URL path, <code>Host</code>, headers, cookies, JWT claims: anything in the request
      </>,
    ],
  },
];

export const SORTING_ANALOGY: AnalogyItem[] = [
  {
    analogy: "A postal sorting facility reads only the address on the outside of a sealed envelope and throws it onto the right truck",
    stands_for: "L4: routes on IP and port, payload unread",
  },
  {
    analogy: "It has no idea whether the envelope holds an invoice or a birthday card, and it doesn’t need to, so it is very fast and handles any kind of letter",
    stands_for: "protocol-agnostic, high throughput",
  },
  {
    analogy: "A receptionist in a lobby opens your request, reads “I’m here about billing” and sends you to the right floor",
    stands_for: "L7: terminates, parses, routes by content",
  },
  {
    analogy: "If billing is closed, they send you to the duty desk instead",
    stands_for: "retrying on another backend",
  },
  {
    analogy: "They stamp your form on the way through",
    stands_for: "adding a header",
  },
  {
    analogy: "They keep a copy of a common answer to hand straight out",
    stands_for: "caching",
  },
  {
    analogy: "Slower per visitor, and they can only route what is written in a language they read; the sorting facility routes any language",
    stands_for: "L7 costs CPU and only works for protocols it understands",
  },
];

export const SIDE_BY_SIDE: DataTableRow[] = [
  { key: "balances", cells: ["Balances", "Connections / flows", "Individual requests"] },
  { key: "sees", cells: ["Sees", "IP + port (opaque payload)", "Method, path, host, headers, cookies, body"] },
  { key: "tls", cells: ["TLS", "Passthrough (or SNI peek)", "Usually terminated at the balancer"] },
  { key: "works", cells: ["Works with", "Any TCP/UDP protocol", "HTTP/1.1, HTTP/2, gRPC, WebSocket…"] },
  { key: "speed", cells: ["Throughput / latency", "Highest / lowest", "Lower / higher (parsing + TLS)"] },
  { key: "h2", cells: ["HTTP/2 & gRPC balancing", "Poor (pins a connection to one backend)", "Correct (per request)"] },
  { key: "retries", cells: ["Retries on failure", "No", "Yes"] },
  { key: "routing", cells: ["Path/host routing, canary, rewrite, cache, WAF", "No", "Yes"] },
  {
    key: "health",
    cells: ["Health checks", "TCP connect / port open", <><code key="c">GET /actuator/health</code>, expected status/body</>],
  },
  { key: "sticky", cells: ["Sticky sessions", "Source-IP hash (fragile behind NAT)", "Cookie-based (reliable)"] },
  { key: "ip", cells: ["Client IP", "Often preserved natively", <>Needs <code key="c">X-Forwarded-For</code></>] },
  { key: "keys", cells: ["Sees your cert keys", "No", "Yes"] },
  {
    key: "examples",
    cells: [
      "Examples",
      <>
        AWS NLB, GCP TCP/UDP LB, HAProxy <code>mode tcp</code>, NGINX <code>stream{"{}"}</code>, IPVS/LVS, kube-proxy (Service)
      </>,
      <>
        AWS ALB, HAProxy <code>mode http</code>, NGINX <code>http{"{}"}</code>, Envoy, Traefik, Istio sidecars, Cloudflare, k8s
        Ingress/Gateway API
      </>,
    ],
  },
];

export const ALGORITHM_ROWS: DataTableRow[] = [
  { key: "rr", cells: ["Round robin", "Next backend in rotation", "Fine when requests and servers are uniform; L4 and L7"] },
  { key: "wrr", cells: ["Weighted round robin", "Rotation biased by capacity", "Mixed instance sizes, or canary weights (L7)"] },
  {
    key: "lc",
    cells: ["Least connections", "Fewest active connections", "Better with long-lived or uneven-duration requests; L4 and L7"],
  },
  {
    key: "lr",
    cells: ["Least request / least outstanding", <>Fewest in-flight <em key="e">requests</em></>, "L7 only: the per-request analogue of least connections"],
  },
  { key: "ewma", cells: ["Least response time / EWMA", "Fastest recent latency", "L7; steers away from a struggling instance on its own"] },
  { key: "p2c", cells: ["Power of two choices (P2C)", "Sample 2 backends, pick the better", "Near-optimal without global state; Envoy/Finagle default"] },
  { key: "iphash", cells: ["IP hash / 5-tuple hash", "Hash of client IP or flow", "L4 stickiness; uneven behind corporate NAT/CGNAT"] },
  {
    key: "ring",
    cells: [
      "Consistent hashing (ring hash, Maglev)",
      "Hash of a key (IP, session, cache key) onto a ring",
      "Keeps most keys on the same backend when the pool changes: for cache locality and sharded state",
    ],
  },
];

export const HAPROXY_CONFIG = `# L4 — opaque TCP: works for MySQL, Redis, SMTP... but can't see requests
frontend db_in
    bind :3306
    mode tcp
    default_backend db_pool

backend db_pool
    mode tcp
    balance leastconn
    option tcp-check                       # health = "port accepts a connection"
    server db1 10.0.2.10:3306 check
    server db2 10.0.2.11:3306 check

# L7 — parsed HTTP: route by path, retry, real health checks, cookie stickiness
frontend web_in
    bind :443 ssl crt /etc/ssl/site.pem    # TLS terminates here
    mode http
    use_backend static_pool if { path_beg /static/ }
    default_backend api_pool

backend api_pool
    mode http
    balance leastconn
    option httpchk GET /actuator/health    # health = "the app says it's healthy"
    http-request set-header X-Forwarded-Proto https
    retry-on 5xx conn-failure              # replay on another backend
    cookie SRV insert indirect nocache     # cookie-based stickiness
    server app1 10.0.1.10:8080 check cookie a1
    server app2 10.0.1.11:8080 check cookie a2`;

export const L4 = "L4";
export const L7 = "L7";
export const DECIDE_OPTIONS = [L4, L7];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the traffic HTTP-like (HTTP, gRPC, WebSocket)?",
    answers: { [L4]: "No: it’s some other TCP/UDP protocol", [L7]: "Yes" },
    examples: {
      [L4]: "Balancing MySQL read replicas, a Redis proxy, or SMTP relays",
      [L7]: "A REST API behind an ALB or NGINX",
    },
  },
  {
    question: "Do you need to route by URL path, host, or header?",
    answers: { [L4]: "Can’t: the payload is opaque", [L7]: "Yes" },
    examples: {
      [L4]: "A single-purpose service on its own port, with nothing to tell apart",
      [L7]: "/api/* → API pool, /static/* → cache, admin.example.com → admin pool",
    },
  },
  {
    question: "Is it gRPC or HTTP/2 between the balancer and the backends?",
    answers: { [L4]: "Broken: one connection pins all its streams to one instance", [L7]: "Required: balances per request" },
    examples: {
      [L4]: "Doesn’t apply: L4 can’t balance these streams",
      [L7]: "Envoy/Istio in front of gRPC services",
    },
  },
  {
    question: "Must the payload stay encrypted end to end (mTLS, regulatory)?",
    answers: { [L4]: "Yes: passthrough; the balancer never holds keys", [L7]: "No: the balancer terminates TLS and holds the certs" },
    examples: {
      [L4]: "A payments service where only the app may decrypt; SNI routing if you need hostname routing",
      [L7]: "A standard public web app terminating TLS at Cloudflare or an ALB",
    },
  },
  {
    question: "Do you need retries, canary releases, or per-user rate limiting?",
    answers: { [L4]: "No: there’s no request to work with", [L7]: "Yes" },
    examples: {
      [L4]: "Doesn’t apply: L4 has no request to retry or route",
      [L7]: "Shipping v2 to 1% of traffic; retrying a failed idempotent GET on another pod",
    },
  },
  {
    question: "Is absolute throughput or latency the priority (millions of packets/s, UDP, DDoS absorption)?",
    answers: { [L4]: "Yes: kernel-level forwarding, DSR", [L7]: "Costs CPU per request" },
    examples: {
      [L4]: "A game server fleet or DNS cluster on UDP; an NLB fronting an L7 fleet",
      [L7]: "Doesn’t apply: raw volume is L4’s job",
    },
  },
  {
    question: "Do you need health checks that reflect app health, not just an open port?",
    answers: { [L4]: "Weak: TCP connect only", [L7]: "Yes: HTTP checks" },
    examples: {
      [L4]: "A simple TCP daemon where “port open” really does mean healthy",
      [L7]: "A Spring Boot app reporting DOWN from /actuator/health while its port is still open",
    },
  },
  {
    question: "Do you need precise session affinity?",
    answers: { [L4]: "Fragile: source-IP hash", [L7]: "Yes: cookie-based" },
    examples: {
      [L4]: "An internal tool where every user has a distinct IP",
      [L7]: "A legacy stateful app that keeps sessions in server memory",
    },
  },
];

export const GOTCHAS: DataTableRow[] = [
  {
    key: "xff",
    cells: [
      "L7 hides the client IP",
      "Rate limits, geo-IP and audit logs all show the balancer’s IP",
      <>
        <code key="c">X-Forwarded-For</code> plus <code key="s">server.forward-headers-strategy</code> in the app; never trust the
        header from the open internet
      </>,
    ],
  },
  {
    key: "proxy",
    cells: [
      "L4 hides it too, in NAT mode",
      "The same, but there’s no HTTP header to carry it",
      <>
        <strong key="p">PROXY protocol</strong> (v1/v2): a small preamble carrying the real client address, understood by
        HAProxy, NGINX and Envoy
      </>,
    ],
  },
  {
    key: "timeouts",
    cells: [
      "Idle timeouts mismatched across layers",
      "Long requests dropped at random, WebSocket disconnects",
      <>
        Make the app’s timeout the <em key="e">shortest</em>; set the balancer’s read and idle timeouts above it
      </>,
    ],
  },
  { key: "drain", cells: ["No connection draining on deploy", "502s during every rolling deploy", "Deregistration delay plus graceful shutdown in the app"] },
  {
    key: "check",
    cells: [
      "Health check too aggressive or too lenient",
      "Flapping instances, or traffic sent to a dead app",
      "Tune interval and threshold; use a real readiness endpoint that checks dependencies",
    ],
  },
  {
    key: "sticky",
    cells: ["Sticky sessions plus autoscaling", "Sessions lost on scale-in; uneven load", "Externalise session state; treat stickiness as a temporary crutch"],
  },
  {
    key: "h2",
    cells: ["L4 + HTTP/2 to backends", "One instance at 100% CPU, others idle", "Put an L7 proxy in the path, or use client-side/per-request balancing"],
  },
  {
    key: "all",
    cells: [
      "All instances fail health checks at once",
      "A total outage instead of degraded service",
      "Fail-open modes (“if all are unhealthy, use all”) and jittered checks",
    ],
  },
];

export const TAKEAWAYS = [
  <>
    <strong>L4 balances connections</strong> using IP and port and never looks inside; <strong>L7 balances requests</strong> after
    parsing (and usually decrypting) them. Every other difference follows from that.
  </>,
  <>
    L4 is protocol-agnostic, fastest, and keeps traffic encrypted end to end, but can’t route by path, can’t retry, and pins HTTP/2
    and gRPC traffic to one backend.
  </>,
  <>
    L7 unlocks path/host routing, retries, canary releases, caching, WAF, cookie stickiness and correct per-request balancing, at the
    cost of CPU, latency, and holding your TLS keys.
  </>,
  <>
    Pick the algorithm to match the traffic: round robin for uniform requests, least connections or least request for uneven ones,
    consistent hashing when a key should keep landing on the same backend.
  </>,
  <>
    L7 health checks (<code>/actuator/health</code>) tell you the app is alive; L4 checks only tell you a port is open.
  </>,
  <>Sticky sessions are a workaround for server-side state; externalising session state is the real fix.</>,
  <>
    Production stacks usually chain them: DNS/anycast → L4 → L7 → app instances, which is exactly what a Kubernetes{" "}
    <code>Service</code> + <code>Ingress</code> is.
  </>,
];
