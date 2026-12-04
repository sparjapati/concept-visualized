/** Text and data for the reverse proxy protocol termination page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const SHAPE = `Browsers ──HTTPS, HTTP/2 (or 3)──► Reverse proxy ──HTTP/1.1 keep-alive──► App servers`;

export const TWO_CONNECTIONS = `            connection #1                              connection #2
Browser ─────────────────► NGINX (server side | client side) ─────────────────► Spring Boot
          TLS + HTTP/2                                         plaintext HTTP/1.1`;

export const PORT_ANALOGY: AnalogyItem[] = [
  { analogy: "cargo crosses the ocean sealed in containers", stands_for: "TLS encryption" },
  { analogy: "many shipments packed onto one enormous ship", stands_for: "HTTP/2 multiplexing many requests on one connection" },
  { analogy: "expensive to load, efficient across 10,000 km of open sea", stands_for: "the slow, lossy, high-latency public internet" },
  { analogy: "at the port, containers are opened and inspected", stands_for: "the reverse proxy terminates TLS and parses HTTP" },
  { analogy: "the goods go on by ordinary local trucks, one delivery each", stands_for: "plain HTTP/1.1, one request at a time per connection" },
  { analogy: "on short roads, using the same few trucks over and over", stands_for: "a sub-millisecond LAN and the backend keep-alive pool" },
];

export const EDGE_WINS: DataTableRow[] = [
  row("rtt", "High round-trip times (50–300 ms on mobile)", "One connection, one handshake, instead of paying round trips six times over"),
  row("parallel", "A browser firing 30+ requests at once", "Multiplexed streams instead of HTTP/1.1’s six-connection ceiling and queuing"),
  row("headers", "Bulky, repetitive headers on every request", "HPACK header compression, which HTTP/1.1 has no equivalent of"),
  row("loss", "Lossy, congested networks", "Fewer connections, so fewer congestion windows fighting each other"),
  row("idle", "Thousands of mostly idle visitors", "The proxy holds those cheap idle sockets, not your app"),
  row("slow", "Slow clients dribbling bytes (Slowloris)", "The proxy buffers the whole request before talking to the backend"),
  row("tls", "Certificates, ciphers, mTLS, HTTP/3", "One place to configure and rotate, not every app instance"),
];

export const GOTCHAS: DataTableRow[] = [
  row("ip", "The app sees the proxy’s IP as the client", "Rate limits, audit logs and geo-IP all show one address", <>Proxy sets <code>X-Forwarded-For</code>; Spring honours it with <code>server.forward-headers-strategy</code></>),
  row("proto", "The app thinks the request was plain HTTP", <>Redirect loops, <code>http://</code> links in emails, cookies without <code>Secure</code></>, <>Proxy sets <code>X-Forwarded-Proto: https</code>; same setting</>),
  row("http10", <strong key="s">nginx talks HTTP/1.0 upstream by default</strong>, "No backend keep-alive: a new TCP connection per request, quietly", <><code>proxy_http_version 1.1</code>, <code>{`proxy_set_header Connection ""`}</code>, and <code>keepalive</code> in the upstream</>),
  row("spoof", "Trusting forwarded headers from the internet", "A client forges X-Forwarded-For and bypasses IP rules", <>Enable it only behind your own proxy; the <strong>outermost</strong> proxy overwrites the header with <code>$remote_addr</code></>),
  row("limits", "Two layers of timeouts and body limits", "Mysterious 413s and 504s that don’t match the app’s config", <>Align <code>proxy_read_timeout</code> and <code>client_max_body_size</code> with the app</>),
  row("ws", "WebSocket and SSE", "The upgrade fails, or SSE arrives in one lump at the end", <>Forward <code>Upgrade</code>/<code>Connection</code>; turn off <code>proxy_buffering</code> for SSE</>),
  row("h3", "HTTP/3 (QUIC over UDP)", "Tomcat can’t serve it", "Terminate it at the edge; nothing to do in the app"),
];

export const NGINX_CODE = `server {
    listen 443 ssl;
    http2 on;                     # nginx 1.25.1+; older: "listen 443 ssl http2;"

    location / {
        proxy_pass http://app_upstream;
        proxy_http_version 1.1;           # without this: HTTP/1.0, no keep-alive at all
        proxy_set_header Connection "";   # strip the hop-by-hop header so the pool is reused
        proxy_set_header X-Forwarded-For   $remote_addr;   # the edge overwrites: clients can't forge it
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Host              $host;
    }
}

upstream app_upstream {
    server 10.0.1.10:8080;
    server 10.0.1.11:8080;
    keepalive 50;                 # idle keep-alive connections kept per worker
}`;

export const SPRING_CODE = `# Spring Boot behind the proxy
server.forward-headers-strategy=framework   # honour X-Forwarded-* (client IP and scheme)
server.tomcat.threads.max=200               # the concurrency that matters: worker threads
# server.http2.enabled=true                 # only worth it when clients reach the app directly`;

export const TERMINATE = "Terminate at the edge";
export const END_TO_END = "HTTP/2 end to end";
export const DECIDE_OPTIONS = [TERMINATE, END_TO_END];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Is the client a browser on the public internet?",
    answers: { [TERMINATE]: "Yes: this is the default", [END_TO_END]: "Only when there’s no proxy at all" },
    examples: {
      [TERMINATE]: "A Spring Boot API behind nginx or CloudFront serving a React app",
      [END_TO_END]: "A small internal tool served straight from Spring Boot with its own certificate",
    },
  },
  {
    question: "Are you serving gRPC?",
    answers: { [TERMINATE]: "No: gRPC needs HTTP/2 all the way", [END_TO_END]: "Yes: the spec requires it" },
    examples: { [TERMINATE]: "A REST/JSON API with no gRPC services behind it", [END_TO_END]: "Envoy passing gRPC through to a gRPC service" },
  },
  {
    question: "Does the backend hop cross a slow or public network?",
    answers: { [TERMINATE]: "No: LAN, sub-millisecond, multiplexing gains ≈ 0", [END_TO_END]: "Yes: treat it like an edge hop" },
    examples: { [TERMINATE]: "App servers in the same VPC as the balancer", [END_TO_END]: "A cross-region call over the internet" },
  },
  {
    question: "Is the backend balanced per connection (L4)?",
    answers: { [TERMINATE]: "Yes: many short connections spread evenly", [END_TO_END]: "Dangerous: one long connection pins one instance" },
    examples: { [TERMINATE]: "An AWS NLB or DNS round robin in front of app instances", [END_TO_END]: "Only with a per-request L7 balancer such as Envoy or Istio" },
  },
  {
    question: "Do services need long-lived streaming?",
    answers: { [TERMINATE]: "No: ordinary request/response", [END_TO_END]: "Yes: many concurrent streams per connection" },
    examples: { [TERMINATE]: "REST calls between services", [END_TO_END]: "Bidirectional gRPC streams in a service mesh" },
  },
  {
    question: "Who owns TLS certificates and HTTP/3?",
    answers: { [TERMINATE]: "One edge component, rotated centrally", [END_TO_END]: "Every app instance" },
    examples: { [TERMINATE]: "Cloudflare or an ALB with auto-renewed certificates", [END_TO_END]: "Zero-trust mTLS setups where every hop is encrypted and identity-checked" },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A reverse proxy is two independent connections,</strong> so the protocol on each side is an independent choice:
    “termination” is just where a protocol stops.
  </>,
  <>
    <strong>HTTP/2’s wins all address the public internet:</strong> one handshake, multiplexing, header compression, absorbing idle
    and slow clients.
  </>,
  <>
    <strong>On a sub-millisecond LAN with a warm pool, HTTP/1.1 to the backend</strong> is simpler, easier to debug, and balances
    better; HTTP/2 there can hot-spot one instance behind an L4 balancer.
  </>,
  <>
    <strong>Terminating at the edge hides the real client IP and scheme:</strong> forward X-Forwarded-*, turn on
    forward-headers-strategy, and trust them only behind your own proxy.
  </>,
  <>
    <strong>In nginx, forgetting proxy_http_version 1.1</strong> silently disables backend keep-alive.
  </>,
  <>
    <strong>Run HTTP/2 end to end</strong> when the protocol is the requirement (gRPC), the hop isn’t a trusted LAN, or a mesh does
    per-request balancing and mTLS.
  </>,
];
