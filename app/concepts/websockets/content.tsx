/** Text and data for the WebSockets page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const LETTERS_ANALOGY: AnalogyItem[] = [
  { analogy: "formal correspondence: you post a letter, you get a reply, and the office can’t write to you unprompted", stands_for: "HTTP request/response" },
  { analogy: "posting “anything for me?” every five minutes", stands_for: "polling: wasteful and always slightly stale" },
  { analogy: "using that channel once to ask for a phone line to be installed", stands_for: "the Upgrade handshake over HTTP" },
  { analogy: "the operator confirms, and you stop writing letters and just talk, either side whenever it likes", stands_for: "101 Switching Protocols, then full duplex: no more HTTP" },
  { analogy: "the confirmation code the operator reads back proves they’re a real operator, not an answering machine repeating you", stands_for: "Sec-WebSocket-Accept" },
];

export const HANDSHAKE_REQUEST = `GET /chat HTTP/1.1
Host: example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://example.com`;

export const HANDSHAKE_RESPONSE = `HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=`;

export const OPCODES: DataTableRow[] = [
  row("0", <code key="c">0x0</code>, "Continuation of a fragmented message"),
  row("1", <code key="c">0x1</code>, "Text frame (UTF-8)"),
  row("2", <code key="c">0x2</code>, "Binary frame"),
  row("8", <code key="c">0x8</code>, "Close"),
  row("9", <code key="c">0x9 / 0xA</code>, <strong key="s">Ping / Pong: heartbeats</strong>),
];

export const NGINX_CODE = `# nginx: forward the upgrade, and don't cut quiet connections after the default 60 s
location /chat {
    proxy_pass http://chat_backend;
    proxy_http_version 1.1;                    # Upgrade only exists in HTTP/1.1
    proxy_set_header Upgrade $http_upgrade;    # hop-by-hop: must be forwarded explicitly
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;                  # longer than the heartbeat interval
}`;

export const BACKPLANE = `            ┌── instance 1 ── [ user A ]
[ Redis ] ──┤
  pub/sub   └── instance 2 ── [ user B ]

  A's message → instance 1 → publish → both instances → deliver to their own connections`;

export const RECONNECT_CODE = `// Browser client: exponential backoff with "full jitter", reset once a connection succeeds
let attempt = 0;
function connect() {
  const ws = new WebSocket("wss://example.com/chat");
  ws.onopen = () => { attempt = 0; };
  ws.onclose = () => {
    const cap = Math.min(30_000, 1_000 * 2 ** attempt++);   // 1 s, 2 s, 4 s … up to 30 s
    setTimeout(connect, Math.random() * cap);               // anywhere in [0, cap)
  };
}
connect();`;

export const ALTERNATIVES: DataTableRow[] = [
  row("poll", <strong key="s">Polling</strong>, "Client pulls", "HTTP", "Fine for slow-changing data. Genuinely underrated"),
  row("sse", <strong key="s">Server-Sent Events</strong>, "Server → client only", "Plain HTTP", "Auto-reconnect built in, works through any proxy, trivially simple"),
  row("ws", <strong key="s">WebSocket</strong>, "Both ways", "Its own protocol after the upgrade", "Most capable, most infrastructure cost"),
  row("h2", <strong key="s">HTTP/2 or /3 streaming</strong>, "Server → client", "HTTP/2+", "gRPC server streaming"),
];

export const POLLING = "Polling";
export const SSE = "SSE";
export const WEBSOCKET = "WebSocket";
export const DECIDE_OPTIONS = [POLLING, SSE, WEBSOCKET];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How often does the data change?",
    answers: { [POLLING]: "Slowly, predictably", [SSE]: "Frequently, one way", [WEBSOCKET]: "Constantly, both ways" },
    examples: { [POLLING]: "An order status checked every 30 s", [SSE]: "A live deployment log or a price ticker", [WEBSOCKET]: "A chat room or a collaborative document" },
  },
  {
    question: "Does the client need to send frequently?",
    answers: { [POLLING]: "No", [SSE]: "No: this is the deciding question", [WEBSOCKET]: "Yes" },
    examples: { [POLLING]: "A status page that only reads", [SSE]: "Dashboard updates", [WEBSOCKET]: "Typing indicators, live cursors" },
  },
  {
    question: "How much latency is acceptable?",
    answers: { [POLLING]: "Seconds", [SSE]: "Sub-second", [WEBSOCKET]: "Milliseconds" },
    examples: { [POLLING]: "Background sync", [SSE]: "Notifications", [WEBSOCKET]: "Multiplayer gameplay" },
  },
  {
    question: "Must it traverse awkward proxies?",
    answers: { [POLLING]: "Trivially", [SSE]: "Yes: it’s plain HTTP", [WEBSOCKET]: "Needs upgrade support and raised timeouts" },
    examples: { [POLLING]: "Any corporate network", [SSE]: "Enterprise environments", [WEBSOCKET]: "Networks you control" },
  },
  {
    question: "Can you run stateful, long-lived connections?",
    answers: { [POLLING]: "No state needed", [SSE]: "Minimal", [WEBSOCKET]: "A pub/sub backplane so any instance can reach any user’s connection; stickiness only matters on reconnect" },
    examples: { [POLLING]: "Serverless functions", [SSE]: "Mostly fine on an ordinary web tier", [WEBSOCKET]: "A dedicated realtime tier" },
  },
];

export const MISTAKES: DataTableRow[] = [
  row("heartbeat", "No ping/pong heartbeat", "Connections silently dropped by LB and NAT idle timeouts"),
  row("timeout", "LB idle timeout shorter than the heartbeat interval", "The same, but harder to diagnose"),
  row("browser-ping", "Browser client relying on protocol pings", "It can’t send them; add an app-level heartbeat message"),
  row("origin", <>Not validating <code>Origin</code></>, "Cross-Site WebSocket Hijacking: the same-origin policy won’t save you"),
  row("rr", "Round robin over WebSocket connections", "Balances connections, not load; one instance ends up carrying the traffic"),
  row("backplane", "No pub/sub backplane", "Messages only reach users on the same instance"),
  row("jitter", "No reconnect backoff and jitter", "Every client reconnects at once after a deploy: a thundering herd"),
  row("one-way", "WebSocket for server → client only", "SSE would have been simpler, proxy-friendly and auto-reconnecting"),
  row("threads", "Thread-per-connection server", "Falls over at a few thousand connections; use an event-loop stack"),
  row("proxy", "Assuming the reverse proxy passes upgrades", <><code>400</code>/<code>426</code> at the handshake until <code>Upgrade</code>/<code>Connection</code> are forwarded</>),
  row("token", "Auth token in the WebSocket URL", "Leaks into access logs and referrers"),
];

export const TAKEAWAYS = [
  <>
    <strong>The handshake is HTTP; everything after 101 Switching Protocols is not.</strong>
  </>,
  <>
    <strong>
      <code>Connection: Upgrade</code> + <code>Upgrade: websocket</code>
    </strong>{" "}
    request the switch; both are hop-by-hop, so every proxy in the path must be configured to pass them.
  </>,
  <>
    <strong>Sec-WebSocket-Accept proves the server understands the protocol,</strong> not that anyone is authenticated. Client
    frames are masked to protect broken proxies, not for confidentiality.
  </>,
  <>
    <strong>Heartbeats are mandatory in practice:</strong> idle connections get culled by infrastructure, and browsers need an
    app-level heartbeat because they can’t send pings.
  </>,
  <>
    <strong>A WebSocket pins a client to one instance,</strong> which breaks stateless deploys, autoscaling and round-robin
    balancing.
  </>,
  <>
    <strong>Cross-instance delivery needs a pub/sub backplane,</strong> and reconnects after a deploy need backoff with jitter.
  </>,
  <>
    <strong>The same-origin policy does not apply:</strong> validate <code>Origin</code> yourself.
  </>,
  <>
    <strong>If the flow is one-way, use SSE.</strong> A WebSocket earns its cost only when both sides talk.
  </>,
];
