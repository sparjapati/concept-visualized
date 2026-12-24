/** Text and data for the real-time updates page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const POST_OFFICE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "You phone the sorting office every ten minutes to ask “anything for me?”, and most calls end with “no”",
    stands_for: "short polling: a full request per check, mostly empty answers, and news waits for your next call",
  },
  {
    analogy: "You phone once and the clerk keeps you on hold until a parcel arrives or half an hour passes; then you hang up and phone again",
    stands_for: "long polling: the server holds the request until an event or a timeout, and the client re-asks after every answer",
  },
  {
    analogy: "You stay on the line and the clerk reads out each item the moment it arrives; if the line drops you ring back and say “the last one I heard was number 42”",
    stands_for: "server-sent events: one long HTTP response, and on reconnect the browser sends Last-Event-ID",
  },
  {
    analogy: "You and the clerk swap to walkie-talkies, and either of you can talk at any time",
    stands_for: "a WebSocket: full duplex on one connection, no longer HTTP",
  },
  {
    analogy: "You give the office your home address; it sends a courier to your door, who tries again later if nobody answers, and you check his ID before opening",
    stands_for: "a webhook: the provider POSTs to your public URL, retries on failure, and you verify its signature",
  },
  {
    analogy: "Your phone network buzzes your pocket even when you aren’t on a call",
    stands_for: "mobile push (APNs, FCM): the OS keeps one connection to Apple or Google and wakes your app",
  },
];

export const LONG_POLL_STEPS: FlowStep[] = [
  { label: "Client sends GET", detail: "with the last event it has", tone: "primary" },
  { label: "Server holds it", detail: "no answer yet", tone: "neutral" },
  { label: "Event or timeout", detail: "full response, or an empty one", tone: "success" },
  { label: "Client re-sends at once", detail: "a whole new request", tone: "side" },
];

export const LONG_POLL_ISSUES: Term[] = [
  {
    term: "Header overhead",
    detail: "Every long poll and every answer is a complete HTTP message with a full set of headers. For small, frequent events the headers can outweigh the data.",
  },
  {
    term: "Latency after each answer",
    detail:
      "Once the server answers, no request is waiting until the client’s next one arrives. An event in that gap waits for it: RFC 6202 puts the average near one network transit but the maximum at over three.",
  },
  {
    term: "Held resources",
    detail: "Each waiting client holds a TCP connection and an HTTP request open on the server and on every proxy in between.",
  },
  {
    term: "Timeouts",
    detail: "Proxies and load balancers cut requests that stay silent too long. The RFC reports success with timeouts as high as 120 s, but says 30 s is generally a safer value.",
  },
  {
    term: "Caching",
    detail: "An intermediary may cache a long poll answer and replay it, so requests or responses should carry Cache-Control: no-cache.",
  },
];

export const LONG_POLL_REQUEST = `GET /updates?after=41 HTTP/1.1
Host: example.com
Cache-Control: no-cache

# ... the server says nothing for up to 30 s, then answers with the next event(s):

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: no-cache

[{"id":42,"symbol":"ACME","price":101.25}]`;

export const SSE_RESPONSE = `HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
X-Accel-Buffering: no

retry: 5000

: connected

id: 41
event: price
data: {"symbol":"ACME","price":101.25}

id: 42
event: price
data: {"symbol":"ACME",
data:  "price":101.40}

: ping
`;

export const SSE_FIELDS: DataTableRow[] = [
  row("data", <code key="c">data:</code>, "The payload. Several data: lines in one event are joined with newlines. An event with no data dispatches nothing."),
  row("event", <code key="c">event:</code>, <>The event type; the client listens for it by name. Without it the type is <code>message</code>.</>),
  row("id", <code key="c">id:</code>, <>Sets the last event ID. The browser keeps it and sends it back as the <code>Last-Event-ID</code> request header when it reconnects.</>),
  row("retry", <code key="c">retry:</code>, "Milliseconds to wait before reconnecting; ignored unless it is all ASCII digits. The starting value is up to the browser (“probably in the region of a few seconds”)."),
  row("comment", <code key="c">: anything</code>, "A comment line, ignored by the client. Sent every 15 s or so, it keeps idle proxies from dropping the connection."),
];

export const SSE_CLIENT = `// Browser: one line opens the stream; reconnecting and Last-Event-ID are built in
const source = new EventSource("/prices");                 // the only option is { withCredentials }

source.addEventListener("price", (e) => {                  // events sent with "event: price"
  const { symbol, price } = JSON.parse(e.data);
  console.log(symbol, price, "id", e.lastEventId);
});

source.onmessage = (e) => console.log("unnamed event", e.data);  // events with no event: field

source.onerror = () => {
  if (source.readyState === EventSource.CONNECTING) {
    console.log("dropped; the browser is reconnecting and will send Last-Event-ID");
  } else if (source.readyState === EventSource.CLOSED) {
    console.log("failed for good (not 200, or not text/event-stream): reconnect yourself, with backoff");
  }
};`;

export const SSE_KOTLIN = `// Spring WebFlux: every instance subscribes to Redis and streams to the browsers it holds
@RestController
class PriceStream(private val redis: ReactiveStringRedisTemplate) {

    @GetMapping("/prices", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun prices(): Flux<ServerSentEvent<String>> {
        val events = redis.listenToChannel("prices")
            .map { msg -> ServerSentEvent.builder(msg.message).event("price").build() }
        val heartbeat = Flux.interval(Duration.ofSeconds(15))
            .map { ServerSentEvent.builder<String>().comment("ping").build() }
        return Flux.merge(events, heartbeat)
    }
}`;

export const WEBHOOK_STEPS: FlowStep[] = [
  { label: "Event happens", detail: "payment succeeded", tone: "primary" },
  { label: "Provider POSTs", detail: "signed JSON to your URL", tone: "neutral" },
  { label: "You verify + store", detail: "signature, then dedupe by id", tone: "success" },
  { label: "Return 2xx fast", detail: "process from a queue", tone: "success" },
  { label: "No 2xx?", detail: "the provider retries (or not)", tone: "side" },
];

export const WEBHOOK_PROVIDERS: DataTableRow[] = [
  row("sig", "Signature header", <code key="c">Stripe-Signature: t=…,v1=…</code>, <code key="c">X-Hub-Signature-256: sha256=…</code>),
  row(
    "signed",
    "What is signed",
    <>HMAC-SHA256 of <code>{"<t>.<raw body>"}</code> with the endpoint’s <code>whsec_</code> secret</>,
    "HMAC-SHA256 hex digest of the raw body with your webhook secret",
  ),
  row("replay", "Replay protection", "The timestamp t is inside the signature; the libraries reject anything over 5 minutes old by default", <>Remember <code>X-GitHub-Delivery</code> GUIDs you’ve seen</>),
  row("timeout", "How fast to answer", "Return 2xx quickly, before any slow logic", "2xx within 10 s, or GitHub counts it a failure"),
  row(
    "retries",
    "Retries",
    "Automatic: up to 3 days with exponential backoff in live mode (3 times over a few hours in a sandbox)",
    "None automatic: you redeliver failed deliveries yourself, up to 3 days back",
  ),
  row("dupes", "Duplicates", "Possible: log processed event IDs and skip repeats", <>A redelivery keeps the same <code>X-GitHub-Delivery</code></>),
  row("order", "Ordering", "Not guaranteed; don’t rely on it, fetch the object if you need its latest state", "No ordering promise in the docs"),
];

export const VERIFY_KOTLIN = `import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** GitHub's scheme: "sha256=" + hex(HMAC-SHA256(secret, raw body)). */
fun isValidGitHubSignature(secret: String, rawBody: ByteArray, header: String?): Boolean {
    if (header == null || !header.startsWith("sha256=")) return false
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(secret.toByteArray(), "HmacSHA256")) }
    val expected = "sha256=" + mac.doFinal(rawBody).joinToString("") { "%02x".format(it) }
    // Constant-time comparison: a plain == leaks, through timing, how many characters matched.
    return MessageDigest.isEqual(expected.toByteArray(), header.toByteArray())
}

fun main() {
    // GitHub's documented test values
    val ok = isValidGitHubSignature(
        secret = "It's a Secret to Everybody",
        rawBody = "Hello, World!".toByteArray(),
        header = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17",
    )
    println(ok) // true
}`;

export const RECEIVER_KOTLIN = `@RestController
class GitHubWebhook(
    private val inbox: InboxRepository,           // table with a unique key on delivery_id
    private val queue: JobQueue,
    @Value("\\\${github.webhook-secret}") private val secret: String,
) {
    @PostMapping("/webhooks/github")
    fun receive(
        @RequestHeader("X-GitHub-Delivery") deliveryId: String,
        @RequestHeader("X-Hub-Signature-256", required = false) signature: String?,
        @RequestBody rawBody: ByteArray,          // the raw bytes: re-serialised JSON won't match
    ): ResponseEntity<Unit> {
        if (!isValidGitHubSignature(secret, rawBody, signature)) return ResponseEntity.status(401).build()
        if (!inbox.insertIfAbsent(deliveryId)) return ResponseEntity.ok().build()   // seen it: a redelivery
        queue.enqueue(deliveryId, rawBody)       // do the slow work later
        return ResponseEntity.accepted().build() // well inside GitHub's 10 s
    }
}`;

export const FAN_OUT = `           publish "prices"          subscribed: every instance
[ price service ] ──────▶ [ Redis pub/sub ] ──┬──▶ instance 1 ── SSE ──▶ browsers A, B
                                              ├──▶ instance 2 ── SSE ──▶ browser C
                                              └──▶ instance 3 ── WS  ──▶ app D

Each instance writes only to the connections it holds; none needs to know where a user is.`;

export const ROUTING_ROWS: DataTableRow[] = [
  row(
    "broadcast",
    <strong key="s">Broadcast through pub/sub</strong>,
    "Every instance subscribes to the channels its clients care about and writes to its own connections",
    "Simple, no lookup; each message reaches every subscribed instance even if only one holds the user",
  ),
  row(
    "registry",
    <strong key="s">Connection registry</strong>,
    "A shared map (e.g. in Redis) of user → instance; the sender looks up the instance and sends to it directly",
    "Targeted delivery for one-to-one messages; the map must be cleaned up when connections die",
  ),
  row(
    "sticky",
    <strong key="s">Sticky sessions</strong>,
    "The load balancer pins a client to one instance (cookie or IP hash)",
    "Needed when one session spans several HTTP requests that must reach the same instance (e.g. Socket.IO’s long-polling transport); it routes, it doesn’t fan out",
  ),
];

export const TIMEOUT_ROWS: DataTableRow[] = [
  row("alb", "AWS Application Load Balancer", "Connection idle timeout", "60 s (1–4000 s)", "HTTP/2 PING frames don’t reset it; data does"),
  row("nginx", "nginx (proxy)", <code key="c">proxy_read_timeout</code>, "60 s", "Between two reads, not the whole response"),
  row("nginx-buf", "nginx (proxy)", <code key="c">proxy_buffering</code>, "on", <>Holds SSE events back; turn it off or send <code>X-Accel-Buffering: no</code></>),
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("chat", "Chat, multiplayer, collaborative editing", "WebSocket", "Both sides send often; low latency both ways"),
  row("feed", "Live scores, comments, prices, notifications in a web app", "SSE", "Server-to-client only; plain HTTP; built-in resume"),
  row("ai", "Streaming an LLM’s answer token by token", "SSE", "One request, one streamed response"),
  row("status", "Order status, a report being generated", "Short or long polling", "Changes rarely; simplest; works anywhere"),
  row("pay", "Payment succeeded, a push to a repository", "Webhook", "The receiver is another company’s server"),
  row("mobile", "“Your ride is here” while the app is closed", "APNs / FCM push", "Only the OS can wake a backgrounded app"),
];

const SHORT = "Short polling";
const LONG = "Long polling";
const SSE = "SSE";
const WS = "WebSocket";
const HOOK = "Webhook";
export const DECIDE_OPTIONS = [SHORT, LONG, SSE, WS, HOOK];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Who needs to send, and to whom?",
    answers: {
      [SHORT]: "Client pulls from server",
      [LONG]: "Client pulls; server answers when ready",
      [SSE]: "Server pushes to a browser; client sends by ordinary requests",
      [WS]: "Both sides send, often",
      [HOOK]: "One server pushes to another company’s server",
    },
    examples: {
      [SHORT]: "A dashboard refreshing a summary tile",
      [LONG]: "A legacy chat widget behind a strict corporate proxy",
      [SSE]: "A news site’s live blog",
      [WS]: "A chat app with typing indicators",
      [HOOK]: "Stripe telling your shop a payment succeeded",
    },
  },
  {
    question: "How often do events happen?",
    answers: {
      [SHORT]: "Rarely, or on a predictable schedule",
      [LONG]: "Irregularly, not in fast bursts",
      [SSE]: "Often, server to client",
      [WS]: "Constantly, both ways",
      [HOOK]: "Per business event, any rate",
    },
    examples: {
      [SHORT]: "A nightly report: “is it ready yet?” every 30 s",
      [LONG]: "A build status that flips every few minutes",
      [SSE]: "A stock ticker",
      [WS]: "Cursor positions in a shared whiteboard",
      [HOOK]: "Each push to a GitHub repository",
    },
  },
  {
    question: "What latency is acceptable?",
    answers: {
      [SHORT]: "Up to the poll interval",
      [LONG]: "About one transit; up to three in bursts",
      [SSE]: "One transit",
      [WS]: "One transit, either way",
      [HOOK]: "Seconds; minutes or hours if retried",
    },
    examples: {
      [SHORT]: "Email checking for new mail every minute",
      [LONG]: "Notifications in an older web app",
      [SSE]: "Live sports scores",
      [WS]: "An online multiplayer game",
      [HOOK]: "Updating an order to paid in your database",
    },
  },
  {
    question: "What is the receiver?",
    answers: {
      [SHORT]: "Anything that can make HTTP requests",
      [LONG]: "Anything that can make HTTP requests",
      [SSE]: "A browser (EventSource) or any HTTP client",
      [WS]: "A browser, mobile app or service",
      [HOOK]: "A server with a public HTTPS URL",
    },
    examples: {
      [SHORT]: "A cron script checking a job API",
      [LONG]: "An IoT device that can only make outbound HTTP",
      [SSE]: "A web page showing deployment logs",
      [WS]: "A trading app’s order book",
      [HOOK]: "Your Slack bot receiving events from GitHub",
    },
  },
  {
    question: "What can your infrastructure handle?",
    answers: {
      [SHORT]: "Stateless servers, serverless, any proxy",
      [LONG]: "Held requests; timeouts under the proxy’s",
      [SSE]: "Long-lived HTTP responses; HTTP/2 for many tabs; no proxy buffering",
      [WS]: "Upgrade support, long idle timeouts, a stateful tier",
      [HOOK]: "Outbound HTTP plus a retry queue on the sender; an always-on endpoint on the receiver",
    },
    examples: {
      [SHORT]: "A function on AWS Lambda behind API Gateway",
      [LONG]: "An old app server behind a proxy you can’t change",
      [SSE]: "A Spring WebFlux service behind nginx with buffering off",
      [WS]: "A dedicated realtime cluster with a Redis backplane",
      [HOOK]: "An internal service notifying partner systems",
    },
  },
  {
    question: "What happens to events missed while disconnected?",
    answers: {
      [SHORT]: "The next poll asks “since X” and gets them",
      [LONG]: "The next request asks “since X” and gets them",
      [SSE]: "Built in: Last-Event-ID on reconnect, if the server can replay",
      [WS]: "Nothing built in: design your own resume",
      [HOOK]: "The sender retries (Stripe) or you redeliver (GitHub); dedupe either way",
    },
    examples: {
      [SHORT]: "A mail client syncing since the last message ID",
      [LONG]: "A chat client re-asking with its last message ID",
      [SSE]: "A live feed catching up after a train tunnel",
      [WS]: "A chat app sending “last seen 1042” on reconnect",
      [HOOK]: "A shop that receives payment_intent.succeeded twice and fulfils once",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  { mistake: "Polling every second “to feel real-time”", consequence: "Load grows with clients ÷ interval whether or not anything changed; most answers are empty" },
  { mistake: "A long-poll timeout longer than the proxy’s idle timeout", consequence: "The proxy cuts held requests with 504s; keep it under (30 s is the RFC’s safer value)" },
  { mistake: "A WebSocket for server-to-client-only updates", consequence: "Extra infrastructure and a hand-written resume, where SSE would reconnect with Last-Event-ID by itself" },
  { mistake: "SSE over HTTP/1.1 with several tabs open", consequence: "The browser’s 6 connections per domain fill up; further tabs and even ordinary requests hang. Serve it over HTTP/2" },
  { mistake: "SSE behind a buffering proxy", consequence: "Events arrive in clumps or only when the buffer fills; turn buffering off (nginx: X-Accel-Buffering: no)" },
  { mistake: "No heartbeat on an idle stream", consequence: "Load balancers and NATs drop the connection silently after their idle timeout" },
  { mistake: "Clients reconnecting at once after a deploy", consequence: "A thundering herd of handshakes; add jitter to the reconnect delay and drain instances gradually" },
  { mistake: "Each instance only delivering what it produced", consequence: "Users on other instances never hear about it; fan out through pub/sub or route with a connection registry" },
  { mistake: "Treating Redis pub/sub as reliable delivery", consequence: "It’s at-most-once: a subscriber that blips loses messages; replay from a durable log (a database, Redis Streams, Kafka)" },
  { mistake: "Verifying a webhook signature over re-serialised JSON", consequence: "The bytes differ and valid deliveries fail; sign-check the raw body" },
  { mistake: "Comparing signatures with ==", consequence: "Timing leaks; both Stripe and GitHub say to use a constant-time comparison" },
  { mistake: "Doing the slow work before answering a webhook", consequence: "The sender times out, marks it failed, and retries: duplicates. Store, return 2xx, process from a queue" },
  { mistake: "Assuming webhooks arrive once and in order", consequence: "Neither is promised; dedupe by event or delivery ID and fetch current state when order matters" },
  { mistake: "Putting data in a mobile push", consequence: "Payloads are capped (4 KB on APNs and FCM) and delivery isn’t guaranteed; send a hint and let the app fetch" },
];

export const TAKEAWAYS = [
  <>
    <strong>HTTP lets only the client speak first.</strong> Every technique here is a way around that, each fixing the previous one’s
    limitation and adding a cost.
  </>,
  <>
    <strong>Short polling</strong> costs requests whether or not anything happened, and its latency is the interval.{" "}
    <strong>Long polling</strong> fixes latency but pays full headers per event, holds a request per client, and fights proxy
    timeouts.
  </>,
  <>
    <strong>SSE</strong> is one long HTTP response: server-to-client only, text, with reconnect and <code>Last-Event-ID</code> built
    in. Use it over HTTP/2, or six tabs exhaust the browser’s connections to your domain.
  </>,
  <>
    <strong>WebSockets</strong> earn their extra infrastructure when the client sends often too.
  </>,
  <>
    <strong>Webhooks</strong> push server to server: verify the HMAC over the raw body, answer 2xx fast, dedupe by ID, and don’t rely
    on order.
  </>,
  <>
    <strong>At scale it’s a connections problem:</strong> fan out through pub/sub, heartbeat under every idle timeout, and spread
    reconnects with jitter.
  </>,
  <>
    <strong>Push is a hint, the store is the truth:</strong> any of these can drop an event, so clients resume from an ID against a
    durable source.
  </>,
];
