/** Text and data for the HTTP versions page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const TIMELINE: DataTableRow[] = [
  row("0.9", <strong key="s">HTTP/0.9</strong>, "1991", <><code key="c">GET /page</code> and nothing else: no headers, no status codes</>),
  row("1.0", <strong key="s">HTTP/1.0</strong>, "1996", <>Headers, status codes, methods, but <strong key="b">one request per TCP connection</strong></>),
  row("1.1", <strong key="s">HTTP/1.1</strong>, "1997/1999", <><strong key="b">Reuse the connection</strong> (keep-alive), plus <code key="c">Host</code>, chunked streaming, real caching</>),
  row("2", <strong key="s">HTTP/2</strong>, "2015", <><strong key="b">Many requests at once on one connection</strong> (binary frames + streams)</>),
  row("3", <strong key="s">HTTP/3</strong>, "2022", <>The same idea over <strong key="b">QUIC/UDP</strong>, so packet loss stops stalling everything</>),
];

export const VAN_ANALOGY: AnalogyItem[] = [
  {
    analogy: "HTTP/1.0: a van drives to your house, hands over one parcel and drives back to the depot; for a second parcel it drives out again from scratch",
    stands_for: "a new TCP + TLS handshake per request",
  },
  {
    analogy: "HTTP/1.1: the van waits at your door and makes repeat trips, but still hands over one parcel at a time, in order, so one slow parcel blocks everything behind it",
    stands_for: "a persistent connection with head-of-line blocking",
  },
  { analogy: "so delivery companies send six vans to the same house", stands_for: "six parallel connections per origin" },
  {
    analogy: "HTTP/2: one van, everything cut into small labelled boxes mixed together in the back and sorted on arrival",
    stands_for: "binary frames from many streams multiplexed on one connection",
  },
  {
    analogy: "HTTP/3: the same van, on a road where one crashed box doesn’t stop the whole convoy",
    stands_for: "QUIC streams that are independent at the transport layer",
  },
];

export const H10_FLOW = `TCP handshake → GET /index.html → response → connection CLOSED
TCP handshake → GET /style.css  → response → connection CLOSED
TCP handshake → GET /logo.png   → response → connection CLOSED`;

export const H11_FEATURES: DataTableRow[] = [
  row("keepalive", <><strong key="s">Persistent connections by default</strong> (keep-alive)</>, "One handshake serves many requests; the TCP congestion window stays warm"),
  row("host", <><strong key="s"><code>Host</code> header (mandatory)</strong></>, <><strong key="b">Virtual hosting</strong>: many domains on one IP. This is what let shared hosting and CDNs exist, and slowed IPv4 exhaustion</>),
  row("chunked", <strong key="s">Chunked transfer encoding</strong>, "Stream a response without knowing its length up front (dynamic pages, SSE, streamed exports)"),
  row("caching", <><strong key="s">Real caching</strong>: <code key="a">Cache-Control</code>, <code key="b">ETag</code> + <code key="c">If-None-Match</code>, <code key="d">Last-Modified</code> + <code key="e">If-Modified-Since</code></>, <>Conditional requests → <code key="c">304 Not Modified</code> instead of resending the body</>),
  row("range", <><strong key="s">Range requests</strong> (<code key="a">Range</code>, <code key="b">206 Partial Content</code>)</>, "Resumable downloads, video seeking"),
  row("continue", <strong key="s"><code>100 Continue</code></strong>, "Ask “will you accept this 2 GB upload?” before sending the body"),
  row("methods", <><strong key="s">New methods</strong>: <code key="a">PUT</code>, <code key="b">DELETE</code>, <code key="c">OPTIONS</code>, <code key="d">TRACE</code>, <code key="e">CONNECT</code></>, "REST as we know it, CORS preflights, HTTPS proxying"),
  row("encoding", <><strong key="s"><code>Accept-Encoding</code> / <code>Content-Encoding</code></strong></>, "Negotiated gzip compression"),
];

export const HOL_BLOCK = `GET /a  ──── slow response (2 s) ────>
GET /b       (waits the whole 2 s, even though it was ready to send)`;

export const FRAMES = `Frame(stream 1) Frame(stream 3) Frame(stream 1) Frame(stream 5) Frame(stream 3) …`;

export const SIDE_BY_SIDE: DataTableRow[] = [
  row("wire", "Wire format", "Text", "Text", <strong key="s">Binary frames</strong>),
  row("reuse", "Connection reuse", "No (one request per connection)", <><strong key="s">Yes</strong>, default keep-alive</>, "Yes, and one connection is enough"),
  row("concurrent", "Concurrent requests per connection", "1", "1 (pipelining specified but unusable)", <strong key="s">Many (streams)</strong>),
  row("conns", "Browser connections per origin", "Many, short-lived", "~6", <strong key="s">1</strong>),
  row("hol", "Head-of-line blocking", "Per connection", "Per connection", <>Gone at the HTTP level, <strong key="s">remains at the TCP level</strong></>),
  row("headers", "Header overhead", "Full text every request", "Full text every request", <strong key="s">HPACK compressed</strong>),
  row("host", <><code key="c">Host</code> / virtual hosting</>, "Absent", <strong key="s">Required</strong>, <><code key="c">:authority</code> pseudo-header</>),
  row("stream", "Streaming a response", <>Needs <code key="c">Content-Length</code></>, <strong key="s">Chunked encoding</strong>, "Native, via frames"),
  row("caching", "Caching", <><code key="a">Expires</code>, <code key="b">Pragma</code></>, <><strong key="s"><code>Cache-Control</code>, <code>ETag</code>, conditional requests</strong></>, "Same as 1.1"),
  row("priority", "Prioritisation / flow control", "No", "No", <strong key="s">Yes</strong>),
  row("push", "Server push", "No", "No", "Yes, but removed by browsers"),
  row("tls", "TLS", "Optional", "Optional", <>Required in practice (ALPN <code key="c">h2</code>)</>),
  row("debug", <>Debuggable with <code key="c">tcpdump</code> / telnet</>, "Yes", "Yes", <strong key="s">No (binary; needs h2-aware tools)</strong>),
  row("hacks", "Front-end workarounds needed", "Many", "Sharding, concatenation, sprites, inlining", <strong key="s">None: they become anti-patterns</strong>),
];

export const H11 = "HTTP/1.1";
export const H2 = "HTTP/2";
export const DECIDE_OPTIONS = [H11, H2];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Browser ↔ public internet?",
    answers: { [H11]: "Extra handshakes, six connections and uncompressed headers per user", [H2]: "The default choice" },
    examples: {
      [H11]: "An old site still on 1.1 pays six TLS handshakes per visitor",
      [H2]: "Any Cloudflare- or ALB-fronted site serving a SPA",
    },
  },
  {
    question: "Proxy ↔ app server on a LAN?",
    answers: {
      [H11]: "The default: sub-millisecond RTT, pooled keep-alive, easy to debug",
      [H2]: "Little gain, and it hot-spots one instance behind an L4 balancer",
    },
    examples: {
      [H11]: "NGINX → Spring Boot over HTTP/1.1 with a keepalive pool (the default from NGINX 1.29.7; set proxy_http_version 1.1 before that)",
      [H2]: "Only with per-request L7 balancing (Envoy, Istio)",
    },
  },
  {
    question: "gRPC?",
    answers: { [H11]: "Impossible", [H2]: "Required by the spec" },
    examples: { [H11]: "Not an option: gRPC can’t run over 1.1", [H2]: "Any gRPC service, a mesh sidecar" },
  },
  {
    question: "A lossy mobile or high-latency network?",
    answers: {
      [H11]: "Six connections actually hedge against packet loss",
      [H2]: "Better, until packet loss stalls every stream: prefer HTTP/3",
    },
    examples: { [H11]: "A flaky-3G-first app that never adopted h2", [H2]: "YouTube and Google serving mobile over QUIC" },
  },
  {
    question: "Debugging or scripting a call by hand?",
    answers: { [H11]: "Yes: telnet, curl -v and tcpdump are all readable", [H2]: "Binary frames need h2-aware tooling" },
    examples: {
      [H11]: "Reproducing a webhook payload with raw text over port 80",
      [H2]: "Inspecting gRPC with Wireshark’s HTTP/2 dissector",
    },
  },
  {
    question: "Does a page load 50+ small assets from one origin?",
    answers: { [H11]: "Needs sharding and concatenation hacks", [H2]: "Multiplexing: drop the hacks" },
    examples: {
      [H11]: "A legacy 1.1 site shipping sprite sheets and img1/img2 shards",
      [H2]: "A modern build shipping many small hashed chunks",
    },
  },
];

export const TAKEAWAYS = [
  <>The semantics (<code>GET /users/1</code>, <code>404</code>, headers) are essentially unchanged across versions; what changes is how bytes get onto the connection.</>,
  <>
    <strong>1.0 → 1.1 was about reusing the connection</strong>, plus <code>Host</code> for virtual hosting, chunked streaming, and real
    caching with <code>ETag</code> and <code>Cache-Control</code>.
  </>,
  <>
    <strong>1.1 → 2 was about sharing the connection:</strong> binary frames, multiplexed streams and HPACK, killing both HTTP-level
    head-of-line blocking and the six-connections-per-origin workaround.
  </>,
  <>HTTP/1.1 pipelining was specified but unusable (in-order responses, broken proxies), so browsers used parallel connections instead.</>,
  <>HTTP/2 makes the old front-end optimisations (domain sharding, concatenation, sprites, inlining) counterproductive.</>,
  <>
    <strong>HTTP/2 left TCP-level head-of-line blocking untouched:</strong> one lost packet stalls every stream, which is exactly what
    HTTP/3 over QUIC fixes.
  </>,
  <>
    Practical HTTP/2 details: TLS-only in browsers, lowercase headers, <code>:authority</code> instead of <code>Host</code>, no{" "}
    <code>Connection</code> or <code>Transfer-Encoding</code>, no <code>Upgrade</code> handshake, and it’s mandatory for gRPC.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Keeping domain sharding after moving to HTTP/2",
    consequence:
      "Each extra hostname costs its own DNS lookup, handshake and congestion window, and splits the requests HTTP/2 could have multiplexed on one connection. A browser only reuses a connection for another hostname when the certificate covers it (and most also want the same IP address). Serve assets from one origin.",
  },
  {
    mistake: "Assuming HTTP/2 at the browser means HTTP/2 to the backend",
    consequence:
      "CDNs and load balancers usually terminate HTTP/2 and open their own connections to the origin, often HTTP/1.1 (NGINX’s proxy_pass could only speak 1.0 or 1.1 upstream until proxy_http_version 2 arrived in 1.29.4). That’s fine for web pages and breaks gRPC, which needs HTTP/2 end to end; check what each hop actually speaks.",
  },
  {
    mistake: "Turning on HTTP/3 and blocking UDP 443",
    consequence:
      "Browsers learn about HTTP/3 from an Alt-Svc header or an HTTPS DNS record, try QUIC over UDP, and quietly fall back to TCP when it’s blocked, so a firewall rule can leave you on HTTP/2 without anyone noticing. Open UDP 443 and keep HTTP/2 over TCP as the fallback.",
  },
  {
    mistake: "Accepting 0-RTT early data for any request",
    consequence:
      "Data sent in a resumed connection’s first flight can be replayed by an attacker, so a POST that charges a card might run twice. Let only safe, idempotent requests through in early data; RFC 8470 gives servers 425 Too Early to make the client retry after the handshake.",
  },
  {
    mistake: "Trusting the concurrent-streams limit to bound HTTP/2 load",
    consequence:
      "The Rapid Reset attack (CVE-2023-44487, disclosed in October 2023) opens and immediately cancels streams, so they never count against SETTINGS_MAX_CONCURRENT_STREAMS while the server still does work for each. Run a server version patched for it.",
  },
];
