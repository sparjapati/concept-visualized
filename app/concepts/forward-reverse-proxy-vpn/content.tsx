/** Text and data for the forward proxy, reverse proxy and VPN page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const ONE_LINE = `Forward proxy  →  acts for the CLIENT.  Hides the client from the server.
Reverse proxy  →  acts for the SERVER.  Hides the server from the client.
VPN            →  acts for the NETWORK. Moves your machine onto another network.`;

export const OFFICE_ANALOGY: AnalogyItem[] = [
  { analogy: "a forward proxy is the company mailroom: you hand it every outgoing letter", stands_for: "outbound requests through the proxy" },
  { analogy: "it posts them with the company’s return address", stands_for: "the server sees the proxy’s IP, not yours" },
  { analogy: "and can refuse to send some", stands_for: "egress filtering" },
  { analogy: "you had to agree to use it", stands_for: "the client is configured to use it" },
  { analogy: "a reverse proxy is the front desk: the public writes to one published address", stands_for: "clients reach one public endpoint" },
  { analogy: "the receptionist decides which internal department handles it", stands_for: "routing to backends" },
  { analogy: "callers never learn the internal extensions", stands_for: "the backends’ topology stays hidden" },
  { analogy: "a VPN is a private tunnel from your home office into the building", stands_for: "an encrypted tunnel and a virtual network interface" },
  { analogy: "so your desk behaves as if it were inside, for every kind of traffic, not just letters", stands_for: "your machine joins the network: all IP traffic" },
];

export const FORWARD_USES: DataTableRow[] = [
  row("egress", <strong key="s">Egress control</strong>, "Allow-list which external hosts staff or servers can reach"),
  row("filter", <strong key="s">Content filtering</strong>, "Block categories of site at the network edge"),
  row("cache", <strong key="s">Caching</strong>, "One copy of a large download served to many clients"),
  row("audit", <strong key="s">Auditing</strong>, "A single log of everything leaving the network"),
  row("anon", <strong key="s">Anonymity, location</strong>, "The destination sees the proxy’s IP and location"),
  row("mirror", <strong key="s">Package mirrors</strong>, "An internal Artifactory or Nexus proxying npm, Maven Central, PyPI"),
];

export const CONNECT_FLOW = `CONNECT api.example.com:443 HTTP/1.1

→ the proxy opens a TCP connection to that host and relays bytes both ways
→ TLS is negotiated end to end between client and origin, THROUGH the proxy`;

export const ENV_CODE = `export HTTP_PROXY=http://proxy.corp.internal:8080
export HTTPS_PROXY=http://proxy.corp.internal:8080
export NO_PROXY=localhost,127.0.0.1,.internal    # the exceptions matter as much as the proxy

# The JVM ignores those: it has its own properties
java -Dhttp.proxyHost=proxy.corp.internal -Dhttp.proxyPort=8080 \\
     -Dhttps.proxyHost=proxy.corp.internal -Dhttps.proxyPort=8080 \\
     -Dhttp.nonProxyHosts='localhost|127.0.0.1|*.internal' -jar app.jar`;

export const KOTLIN_CODE = `// Per-client proxy configuration, when a JVM-wide system property is too blunt.
val httpClient: HttpClient = HttpClient.newBuilder()
    .proxy(ProxySelector.of(InetSocketAddress("proxy.corp.internal", 8080)))
    .connectTimeout(Duration.ofSeconds(10))
    .build()`;

export const REVERSE_USES: DataTableRow[] = [
  row("tls", <strong key="s">TLS termination</strong>, "Certificates live in one place"),
  row("lb", <strong key="s">Load balancing</strong>, "Spread requests over a backend pool"),
  row("route", <strong key="s">Routing</strong>, <>/api to one service, /static to another, by path, host or header</>),
  row("cache", <strong key="s">Caching and compression</strong>, "Serve cached responses; gzip or brotli once at the edge"),
  row("security", <strong key="s">Security</strong>, "WAF, rate limiting, request-size caps, hiding internal topology"),
  row("protocol", <strong key="s">Protocol translation</strong>, "HTTP/2 or HTTP/3 outside, HTTP/1.1 inside"),
];

export const LAYERS = `Proxy  →  Layer 7 (usually). Per application, per protocol.
          Only apps configured to use it are affected.

VPN    →  Layer 3 (IP). Per machine.
          EVERY app, port and protocol (DNS, SSH, database connections)
          without any app knowing.`;

export const VPN_TYPES: DataTableRow[] = [
  row("remote", <strong key="s">Remote access</strong>, "One user’s device joins a corporate network from home"),
  row("site", <strong key="s">Site-to-site</strong>, "Two offices’ networks permanently joined; users notice nothing"),
  row("full", <strong key="s">Full tunnel</strong>, "All traffic goes through the VPN, personal browsing included"),
  row("split", <strong key="s">Split tunnel</strong>, "Only corporate ranges go through it; the rest goes direct"),
];

export const EDGE_ORDER = `              ┌──────────── EDGE (one process, several jobs) ────────────┐
[ Client ]──► │ 1. terminate TLS                                          │
              │ 2. RATE LIMIT    reject early: the cheapest possible no   │ ──► [ Backends ]
              │ 3. route         /api here, /static there                 │
              │ 4. LOAD BALANCE  pick a healthy backend                   │
              └───────────────────────────────────────────────────────────┘`;

export const EDGE_INTERACTIONS: DataTableRow[] = [
  row("ip", "Rate limiting needs the real client IP", <>Which terminating the connection destroyed: recover it from <code>X-Forwarded-For</code>, trusted only from known proxies</>),
  row("shared", "Limit state must be shared", "Two proxy instances each allowing 100/min locally allow 200; distributed limits need shared counters"),
  row("health", "Health checks feed load balancing", "Ejecting a failing backend is a balancing decision made from the proxy’s health data"),
  row("retries", "Retries fight rate limits", "Retrying against another backend multiplies load exactly when the fleet is struggling: use retry budgets"),
  row("sticky", "Sticky sessions constrain balancing", "Affinity, or a WebSocket, pins a client to one backend whatever the algorithm"),
  row("total", "The limiter protects what the balancer can’t", "A balancer spreads load; only a limiter can say “too much in total”"),
];

export const SIDE_BY_SIDE: DataTableRow[] = [
  row("for", "Acts on behalf of", "The client", "The server", "The whole machine"),
  row("config", "Who configures it", "The client", "The server operator", "The client (and the network operator)"),
  row("knows", "Who knows it exists", "The client; the server doesn’t", "The server; the client doesn’t", "Your machine and the gateway; destinations see only the gateway’s IP"),
  row("layer", "Layer", "7 (or 4 via CONNECT)", "7 (or 4)", "3 (IP)"),
  row("scope", "Scope", "Configured apps only", "All traffic to that origin", "Every app on the device"),
  row("hides", "Hides", "The client from the server", "The servers from the client", "Your traffic from the local network"),
  row("examples", "Examples", "Squid, corporate proxies, mitmproxy", "nginx, Envoy, ALB, Cloudflare", "WireGuard, IPsec, OpenVPN"),
  row("meet", "You meet it when", "Your build can’t reach Maven Central", "Every production request you’ve served", "Connecting to a work network"),
];

export const FORWARD = "Forward proxy";
export const REVERSE = "Reverse proxy";
export const VPN = "VPN";
export const WHICH_OPTIONS = [FORWARD, REVERSE, VPN];

export const WHICH_ROWS: DecisionRow[] = [
  {
    question: "Whose behaviour are you controlling?",
    answers: { [FORWARD]: "Outbound clients you own", [REVERSE]: "Inbound traffic to services you own", [VPN]: "A whole device’s network position" },
    examples: {
      [FORWARD]: "Restricting which external APIs production servers may call",
      [REVERSE]: "Terminating TLS and routing /api vs /static",
      [VPN]: "A laptop needing to reach an internal database",
    },
  },
  {
    question: "Must it cover every protocol, not just HTTP?",
    answers: { [FORWARD]: "No", [REVERSE]: "No", [VPN]: "Yes" },
    examples: { [FORWARD]: "Web and API traffic", [REVERSE]: "HTTP(S) services", [VPN]: "SSH, JDBC, SMB and internal DNS all at once" },
  },
  {
    question: "Should the far end see the real client IP?",
    answers: { [FORWARD]: "No: that’s the point", [REVERSE]: "Yes, via X-Forwarded-For", [VPN]: "No: it sees the gateway’s IP" },
    examples: {
      [FORWARD]: "Egress through one auditable IP",
      [REVERSE]: "Logging and rate limiting per user",
      [VPN]: "A remote employee’s requests reaching a SaaS tool from the office’s allow-listed address",
    },
  },
  {
    question: "Are you hiding clients or hiding servers?",
    answers: { [FORWARD]: "Hiding clients", [REVERSE]: "Hiding servers", [VPN]: "Neither: joining networks" },
    examples: { [FORWARD]: "Corporate egress", [REVERSE]: "Not publishing backend addresses", [VPN]: "A branch-office link" },
  },
  {
    question: "Is per-request identity enough, or is network access needed?",
    answers: {
      [FORWARD]: "Neither: it controls where clients go, not who reaches you",
      [REVERSE]: "Per-request identity: prefer an identity-aware proxy",
      [VPN]: "Genuine network-level access",
    },
    examples: {
      [FORWARD]: "Blocking staff laptops from uploading to personal file-sharing sites",
      [REVERSE]: "Internal dashboards behind SSO",
      [VPN]: "Legacy systems with no authentication of their own",
    },
  },
];

export const KEEP = "Keep the VPN";
export const IAP = "Identity-aware proxy";
export const VPN_OPTIONS = [KEEP, IAP];

export const VPN_ROWS: DecisionRow[] = [
  {
    question: "Is the target an HTTP application?",
    answers: { [KEEP]: "No: raw TCP or UDP", [IAP]: "Yes" },
    examples: { [KEEP]: "A database port, an SMB share, a legacy protocol", [IAP]: "An internal admin UI or wiki" },
  },
  {
    question: "Can the app authenticate users itself?",
    answers: { [KEEP]: "No: it assumes a trusted network", [IAP]: "Yes, or the proxy can enforce SSO" },
    examples: { [KEEP]: "An old appliance with no SSO", [IAP]: "Anything behind OIDC" },
  },
  {
    question: "Does the device need to be on the network?",
    answers: { [KEEP]: "Yes", [IAP]: "No: one app at a time is enough" },
    examples: { [KEEP]: "An engineer debugging network equipment", [IAP]: "Day-to-day staff access" },
  },
  {
    question: "Is lateral movement after a compromise a concern?",
    answers: { [KEEP]: "It’s the VPN’s known weakness", [IAP]: "Yes: this is the fix" },
    examples: { [KEEP]: "A flat corporate network", [IAP]: "Per-app authorisation with no network trust" },
  },
];

export const MISTAKES: DataTableRow[] = [
  row("xff", <>Trusting <code>X-Forwarded-For</code> from any source</>, "Trivially spoofed; breaks rate limiting, geo-blocking and audit logs"),
  row("noproxy", <>Forgetting <code>NO_PROXY</code> for internal hosts</>, "Internal calls loop out to the proxy and fail or slow down"),
  row("jvm", <>Assuming the JVM reads <code>HTTP_PROXY</code></>, <>It doesn’t: it needs its own <code>-Dhttp.proxyHost</code> properties</>),
  row("ca", "Interception CA in the OS truststore only", "curl works; the JVM app fails TLS validation"),
  row("https", "Expecting a forward proxy to inspect HTTPS content", "With CONNECT it sees only the hostname and volume, unless it’s a sanctioned MITM"),
  row("anon", "Thinking a VPN makes you anonymous", "It moves trust to the VPN provider; logged-in tracking is unaffected"),
  row("full", "Full-tunnel VPN for everything", "All personal traffic through the corporate gateway: slow, costly, a privacy problem"),
  row("authz", "Treating “on the VPN” as authorisation", "Flat network trust: one compromised laptop reaches everything"),
  row("lb", "Confusing reverse proxy with load balancer", "They’re a position and a function, not competing choices"),
  row("bypass", "Exposing a backend directly as well as via the proxy", "The proxy’s TLS, WAF and rate limits are bypassable through the open port"),
];

export const TAKEAWAYS = [
  <>
    <strong>The question is whose agent it is:</strong> a forward proxy is the client’s, a reverse proxy the server’s.
  </>,
  <>
    <strong>Same software, opposite role:</strong> nginx is both; the topology and configuration decide which.
  </>,
  <>
    <strong>CONNECT means a forward proxy sees hostnames, not content,</strong> unless it intercepts with a trusted corporate CA.
  </>,
  <>
    <strong>A VPN isn’t a proxy:</strong> it works at layer 3, per machine, for every protocol; a proxy is layer 7 and per application.
  </>,
  <>
    <strong>A VPN relocates trust rather than removing it,</strong> and grants network access rather than per-app authorisation.
  </>,
  <>
    <strong>Zero Trust replaces the VPN with an identity-aware reverse proxy,</strong> which is why the three topics converge.
  </>,
  <>
    <strong>Behind any reverse proxy, the client IP is a security decision:</strong> trust X-Forwarded-For only from your own proxies.
  </>,
];
