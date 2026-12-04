/** Text and data for the HTTP headers page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });
const c = (s: string) => <code key={s}>{s}</code>;

export const PARCEL_ANALOGY: AnalogyItem[] = [
  { analogy: "the contents of the box are what you wanted, but every handler acts only on the labels outside", stands_for: "the body and the headers" },
  { analogy: "the delivery address tells the depot which building it’s for", stands_for: "Host" },
  { analogy: "“fragile, keep upright” and “contains: books, in French”", stands_for: "Content-Type, Content-Encoding, Content-Language" },
  { analogy: "“use by 1 July” tells a warehouse how long it may keep a copy", stands_for: "Cache-Control: max-age, Expires" },
  { analogy: "a serial number lets you ask “has this changed since v7?” instead of shipping it again", stands_for: "ETag and a conditional request answered 304" },
  { analogy: "stickers only for one van, which each depot peels off and replaces", stands_for: "hop-by-hop headers such as Connection" },
  { analogy: "“received at depot X”, only as honest as whoever stuck it on", stands_for: "X-Forwarded-For and Via, trustworthy only from your own proxies" },
];

export const ROUTING: DataTableRow[] = [
  row("host", c("Host"), "Which virtual host you want. Mandatory in HTTP/1.1: it’s what lets one IP serve a thousand sites. Becomes :authority in HTTP/2"),
  row("ua", c("User-Agent"), "The client software, historically a mess of compatibility lies (Mozilla/5.0 on everything)"),
  row("referer", c("Referer"), <>The page that linked here. Misspelled in the original spec and never fixed; the response-side {c("Referrer-Policy")} spells it correctly</>),
  row("origin", c("Origin"), "Scheme, host and port of the calling page. Sent on CORS requests and on non-GET requests: the basis of CORS and a useful CSRF signal"),
];

export const NEGOTIATION_REQUEST = `GET / HTTP/1.1
Host: www.example.com
Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8
Accept-Encoding: gzip, deflate, br, zstd
Accept-Language: en-GB,en;q=0.9,hi;q=0.8`;

export const BODY: DataTableRow[] = [
  row("ct", c("Content-Type"), <>The body’s media type: {c("application/json")}, form data, multipart. May carry {c("; charset=utf-8")}</>),
  row("cl", c("Content-Length"), "Exact body size in bytes"),
  row("te", c("Transfer-Encoding: chunked"), "Body sent in self-delimiting chunks when the length isn’t known up front"),
  row("expect", c("Expect: 100-continue"), "“Will you accept this 2 GB upload?”: lets the server refuse before the body is sent"),
];

export const AUTH: DataTableRow[] = [
  row("authz", c("Authorization"), <>{c("Bearer <jwt>")} or {c("Basic …")}, set by the client code. Cross-origin it isn’t a “safelisted” header, so it triggers a CORS preflight</>),
  row("cookie", c("Cookie"), "Every matching cookie, attached automatically by the browser (subject to SameSite): precisely why CSRF exists"),
  row("proxy-authz", c("Proxy-Authorization"), "Credentials for the proxy, not the origin. Hop-by-hop"),
];

export const CONDITIONAL: DataTableRow[] = [
  row("inm", c('If-None-Match: "abc123"'), "Send it only if the ETag differs; 304 Not Modified if not"),
  row("ims", c("If-Modified-Since"), "The same by timestamp (1-second resolution, so weaker)"),
  row("im", c('If-Match: "abc123"'), "Apply this write only if the resource is still at this version; 412 otherwise. Optimistic concurrency over HTTP"),
  row("ius", c("If-Unmodified-Since"), "The timestamp equivalent of If-Match"),
  row("range", c("Range: bytes=1000-"), "A partial fetch, answered 206: resumable downloads and video seeking"),
  row("nc", c("Cache-Control: no-cache"), "Request side: revalidate before using a cached copy"),
];

export const IF_MATCH_GET = `GET /orders/42 HTTP/1.1
Host: api.example.com`;

export const IF_MATCH_PUT = `PUT /orders/42 HTTP/1.1
Host: api.example.com
If-Match: "v7"
Content-Type: application/json

{ "status": "SHIPPED" }`;

export const HOP_BY_HOP: DataTableRow[] = [
  row("conn", c("Connection: keep-alive / close"), "Whether to reuse the TCP connection"),
  row("upgrade", <>{c("Connection: Upgrade")} + {c("Upgrade: websocket")}</>, "Request a protocol switch on this connection"),
  row("ka", c("Keep-Alive: timeout=5, max=1000"), "Reuse hints"),
  row("te", c("TE, Trailer"), "Transfer-encoding negotiation and trailing headers"),
];

export const FORWARDED: DataTableRow[] = [
  row("xff", c("X-Forwarded-For"), "The original client IP, then each proxy: client, proxy1, proxy2"),
  row("xfp", c("X-Forwarded-Proto"), "https: how the client connected, before TLS was terminated at the edge"),
  row("xfh", c("X-Forwarded-Host"), "The Host the client originally asked for"),
  row("fwd", c("Forwarded"), <>The standard replacement (RFC 7239): {c("for=1.2.3.4;proto=https;host=example.com")}</>),
];

export const SPRING_PROPS = `# Honour X-Forwarded-* so request.scheme/host/remoteAddr reflect the client, not the proxy.
# Only enable when something trusted is definitely in front.
server.forward-headers-strategy=framework`;

export const TRACING: DataTableRow[] = [
  row("tp", c("traceparent"), "W3C Trace Context: 00-<trace-id>-<span-id>-<flags>. The standard OpenTelemetry understands"),
  row("ts", c("tracestate"), "Vendor-specific trace data"),
  row("rid", c("X-Request-ID"), "An ad-hoc correlation id, minted at the edge and logged everywhere"),
  row("idem", c("Idempotency-Key"), "A client-generated key so a retried request isn’t applied twice"),
];

export const FETCH_METADATA = `Sec-Fetch-Site: same-origin      # same-origin | same-site | cross-site | none
Sec-Fetch-Mode: cors             # navigate | cors | no-cors | same-origin
Sec-Fetch-Dest: empty            # document | image | script | empty ...`;

export const CACHING_RESPONSE: DataTableRow[] = [
  row("cc", c("Cache-Control"), <>The authority on cacheability: {c("no-store")} (never), {c("no-cache")} (store but revalidate), {c("private")} (browser only), {c("s-maxage")} (shared caches only)</>),
  row("etag", c('ETag: "abc123"'), <>A version identifier; {c('W/"abc"')} marks a weak one (equivalent, not byte-identical)</>),
  row("lm", c("Last-Modified"), "The timestamp counterpart"),
  row("vary", c("Vary: Accept-Encoding"), "Which request headers changed this response, so caches key on them too"),
  row("age", c("Age"), "Seconds the response has sat in a cache"),
];

export const CONTENT_RESPONSE: DataTableRow[] = [
  row("ce", c("Content-Encoding: gzip"), "How the body was compressed"),
  row("cd", c('Content-Disposition: attachment; filename="report.pdf"'), "Download rather than render"),
  row("loc", c("Location"), "The target of a 3xx redirect, or the URL of what a 201 Created just made"),
  row("ra", c("Retry-After: 120"), "Seconds (or a date) to wait: pair it with 429 and 503"),
];

export const SET_COOKIE = `Set-Cookie: session=abc; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600`;

export const COOKIE_ATTRS: DataTableRow[] = [
  row("httponly", c("HttpOnly"), "JavaScript can’t read it: the main XSS mitigation for session cookies"),
  row("secure", c("Secure"), "Sent over HTTPS only"),
  row("samesite", c("SameSite"), "Lax, Strict, or None (needs Secure): the built-in CSRF defence. Chrome treats a missing SameSite as Lax; Firefox and Safari don’t, so set it"),
  row("scope", <>{c("Domain")} / {c("Path")}</>, "Scope"),
  row("life", <>{c("Max-Age")} / {c("Expires")}</>, "Lifetime; omit both for a session cookie"),
];

export const CORS: DataTableRow[] = [
  row("acao", c("Access-Control-Allow-Origin"), <>Which origin may read the response. {c("*")} can’t be combined with credentials</>),
  row("acam", c("Access-Control-Allow-Methods / -Headers"), "The answers to a preflight OPTIONS"),
  row("acac", c("Access-Control-Allow-Credentials: true"), "Permit cookies and auth on cross-origin requests"),
  row("acma", c("Access-Control-Max-Age"), "How long the browser may cache a preflight result"),
];

export const SECURITY: DataTableRow[] = [
  row("hsts", c("Strict-Transport-Security"), "Downgrade and SSL-strip attacks: the browser refuses plain HTTP from then on"),
  row("csp", c("Content-Security-Policy"), "XSS, by restricting where scripts and styles may load from"),
  row("nosniff", c("X-Content-Type-Options: nosniff"), "Browsers guessing a different content type than you declared"),
  row("frame", <>{c("X-Frame-Options")} / CSP {c("frame-ancestors")}</>, "Clickjacking"),
  row("referrer", c("Referrer-Policy"), "Leaking URLs, and their query strings, to third parties"),
  row("perm", c("Permissions-Policy"), "Access to camera, microphone, geolocation"),
];

export const RATE_LIMIT = `X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 43
Retry-After: 43`;

export const SPRING_CODE = `@GetMapping("/orders/{id}")
fun getOrder(
    @PathVariable id: String,
    @RequestHeader(HttpHeaders.IF_NONE_MATCH) ifNoneMatch: String?,   // nullable: the header may be absent
    @RequestHeader("X-Request-ID") requestId: String?,
): ResponseEntity<Order> {
    val order = orderService.find(id)
    val etag = "\\"\${order.version}\\""

    // Conditional GET: skip serialising the body when the client's copy is current.
    if (etag == ifNoneMatch) return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).build()

    return ResponseEntity.ok()
        .eTag(etag)
        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
        .body(order)
}`;

export const LONG = "public, max-age=1y, immutable";
export const NO_CACHE = "no-cache + ETag";
export const PRIVATE = "private or no-store";
export const CC_OPTIONS = [LONG, NO_CACHE, PRIVATE];

export const CC_ROWS: DecisionRow[] = [
  {
    question: "Can the content change while its URL stays the same?",
    answers: { [LONG]: "No: a new version gets a new URL", [NO_CACHE]: "Yes, and readers must see it at once", [PRIVATE]: "Yes" },
    examples: { [LONG]: "app.3f9a1c.js, with the content hash in the name", [NO_CACHE]: "A news homepage or an order-status API", [PRIVATE]: "A logged-in user’s dashboard" },
  },
  {
    question: "Is the response the same for every user?",
    answers: { [LONG]: "Yes", [NO_CACHE]: "Yes, or per user with private added", [PRIVATE]: "No: it’s personal" },
    examples: { [LONG]: "A product image served from a CDN", [NO_CACHE]: "A public price list that changes several times a day", [PRIVATE]: "/account with the user’s name and address" },
  },
  {
    question: "May any cache keep a copy at all?",
    answers: { [LONG]: "Yes: browsers and CDNs, for a year", [NO_CACHE]: "Yes, but only to revalidate it", [PRIVATE]: "private: the browser only; no-store: nobody" },
    examples: { [LONG]: "Fonts and versioned bundles", [NO_CACHE]: "A JSON feed polled every minute", [PRIVATE]: "A bank statement or a one-time download link" },
  },
];

export const ETAG = "ETag";
export const LAST_MODIFIED = "Last-Modified";
export const VALIDATOR_ROWS: DecisionRow[] = [
  {
    question: "Can the resource change more than once a second?",
    answers: { [ETAG]: "Yes", [LAST_MODIFIED]: "No" },
    examples: { [ETAG]: "A frequently edited document", [LAST_MODIFIED]: "A nightly-generated report" },
  },
  {
    question: "Do you already have a cheap version identifier?",
    answers: { [ETAG]: "Yes", [LAST_MODIFIED]: "No, but there’s an updatedAt" },
    examples: { [ETAG]: "A JPA @Version column or a row hash", [LAST_MODIFIED]: "A CMS page" },
  },
  {
    question: "Do you need optimistic concurrency on writes?",
    answers: { [ETAG]: "Yes: If-Match is the mechanism", [LAST_MODIFIED]: "No" },
    examples: { [ETAG]: "Preventing lost updates on PUT", [LAST_MODIFIED]: "Read-only content" },
  },
];

export const COOKIE = "Cookie";
export const BEARER = "Authorization: Bearer";
export const AUTH_ROWS: DecisionRow[] = [
  {
    question: "Is the client a browser on your own domain?",
    answers: { [COOKIE]: "Yes", [BEARER]: "Not necessarily" },
    examples: { [COOKIE]: "A server-rendered app or a same-site SPA", [BEARER]: "A mobile app or a service-to-service call" },
  },
  {
    question: "Should the browser attach it automatically?",
    answers: { [COOKIE]: "Yes, which is also what enables CSRF", [BEARER]: "No: explicit is safer cross-origin" },
    examples: { [COOKIE]: "Session cookies with SameSite=Lax", [BEARER]: "A public API" },
  },
  {
    question: "Is it cross-origin?",
    answers: { [COOKIE]: "Painful: SameSite=None; Secure plus CORS credentials", [BEARER]: "Straightforward" },
    examples: { [COOKIE]: "A separately hosted SPA", [BEARER]: "Any third-party API" },
  },
];

export const XFF = "X-Forwarded-*";
export const FWD = "Forwarded";
export const FORWARDED_ROWS: DecisionRow[] = [
  {
    question: "What does your existing infrastructure emit?",
    answers: { [XFF]: "These: near-universal", [FWD]: "Only if you control the whole chain" },
    examples: { [XFF]: "ALB, nginx and Cloudflare defaults", [FWD]: "A greenfield internal mesh" },
  },
  {
    question: "Do you need protocol and host as well as IP?",
    answers: { [XFF]: "Three separate headers", [FWD]: "One structured header" },
    examples: {
      [XFF]: "An nginx edge setting X-Forwarded-For, -Proto and -Host for a Spring Boot app",
      [FWD]: "An Envoy mesh where every hop appends for=…;proto=https;host=…",
    },
  },
];

export const MISTAKES: DataTableRow[] = [
  row("xff", "Trusting X-Forwarded-For from any source", "Forgeable client IP: broken rate limiting, geo-blocking and audit trails"),
  row("xfp", "Forgetting X-Forwarded-Proto behind a TLS-terminating proxy", "The app generates http:// redirects: redirect loops"),
  row("vary", "Omitting Vary: Accept-Encoding", "A cache serves a compressed body to a client that can’t decode it"),
  row("public", "Marking a cookie-authenticated page public (or omitting private)", "A CDN serves one user’s page to another: a real data leak"),
  row("smuggling", "Accepting both Content-Length and Transfer-Encoding", "HTTP request smuggling"),
  row("httponly", "A session cookie without HttpOnly", "One XSS becomes full session theft"),
  row("star", "Access-Control-Allow-Origin: * with credentials", "Browsers reject it; forcing it open is a serious hole"),
  row("cors", "Treating CORS as server-side security", "It restricts browsers; curl ignores it"),
  row("jwt", "Giant JWTs in cookies", "431 or 400 once a gateway adds its own headers"),
  row("x", "Inventing new X- headers", "Deprecated by RFC 6648"),
  row("case", "Capitalised header names in HTTP/2 code", "A protocol error: they must be lowercase"),
  row("hop", "Forwarding hop-by-hop headers through a proxy", "Breaks connection handling and keep-alive"),
];

export const TAKEAWAYS = [
  <>
    <strong>Headers carry the cross-cutting concerns</strong> (caching, auth, tracing, CORS, compression), which is why one wrong header
    looks like a bug in several systems at once.
  </>,
  <>
    <strong>Host is what makes virtual hosting work,</strong> and became :authority in HTTP/2.
  </>,
  <>
    <strong>ETag with If-None-Match saves bandwidth; If-Match gives you optimistic concurrency</strong> with no locking.
  </>,
  <>
    <strong>Vary and private are the most commonly forgotten,</strong> and their failure mode is serving the wrong variant, or the
    wrong user’s content.
  </>,
  <>
    <strong>Forwarded headers are hints, not facts:</strong> trust them only from your own proxies.
  </>,
  <>
    <strong>Hop-by-hop headers stop at each proxy,</strong> and HTTP/2 and 3 forbid them.
  </>,
  <>
    <strong>Cookie attributes are the security story</strong> (HttpOnly, Secure, SameSite), and <strong>CORS is a browser policy,</strong>{" "}
    not access control.
  </>,
];
