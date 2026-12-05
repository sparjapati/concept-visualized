/** Text and data for the Tomcat threading page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const STACK_CODE = `Browser
  |
TCP            <- reliable byte stream between two machines
  |
TLS            <- encryption on top of that stream
  |
HTTP/1.1 or HTTP/2   <- request/response semantics
  |
Tomcat         <- watches sockets, reads bytes, parses HTTP, runs the servlet
  |
Spring Boot    <- your controllers, services, repositories`;

export const HANDSHAKE_CODE = `First request on a new connection:
  TCP handshake (SYN / SYN-ACK / ACK)
    -> TLS handshake (certificate, key exchange)
      -> GET /summary

Every later request on that same connection:
  GET /list
  GET /profile        (no handshake at all)`;

export const STREAMS_CODE = `TCP connection
 |- Stream 1  -> GET /summary
 |- Stream 3  -> GET /list
 |- Stream 5  -> GET /profile
 \`- Stream 7  -> GET /notifications

Frames on the wire, interleaved:
  Frame(stream 1) Frame(stream 3) Frame(stream 1) Frame(stream 5) Frame(stream 3) ...`;

export const CALL_CENTRE: AnalogyItem[] = [
  { analogy: "phone lines: you can have 10,000 installed", stands_for: "TCP connections (sockets)" },
  { analogy: "the switchboard light panel: a light comes on only when someone speaks, nobody stares at each line", stands_for: "epoll, which reports only the ready sockets" },
  {
    analogy: "the receptionist watching the panel, who only transfers a lit line to a free agent",
    stands_for: "the poller thread: it notices readiness and hands the socket over, nothing more",
  },
  {
    analogy: "the agents: each picks up, listens to what the caller says, does the work and hangs up; there are far fewer than lines",
    stands_for: "worker threads, which read and parse the request and run your code",
  },
  { analogy: "10,000 installed lines don't need 10,000 agents, only enough for the ones with someone talking", stands_for: "idle connections cost no worker" },
];

export const TRAFFIC: AnalogyItem[] = [
  { analogy: "a single-lane road where a slow truck holds up everyone behind it", stands_for: "HTTP/1.1 head-of-line blocking on one connection" },
  { analogy: "building six parallel roads to get around it", stands_for: "browsers opening about six connections per host" },
  { analogy: "one road with lane markings and numbered packages", stands_for: "HTTP/2: one connection carrying many streams of tagged frames" },
  { analogy: "sorting the packages at the destination", stands_for: "demultiplexing frames back into per-stream buffers" },
];

export const EPOLL_CODE = `for (s in allSockets) { if (s.hasData()) read(s) }   // NOT what happens

// Instead: register interest once, then block
epoll_wait()   // consumes zero CPU while nothing is happening
               // returns only the sockets that are ready`;

export const POLLER_CODE = `// Poller thread: readiness only
epoll_wait() -> socket #57 is readable -> wrap it in a SocketProcessor
             -> submit it to the worker pool -> back to epoll_wait()

// Worker thread: reading, parsing and your code
read bytes -> parse HTTP (or HTTP/2 frames) -> build HttpServletRequest
           -> DispatcherServlet -> Controller -> Service -> Repository -> response`;

export const CONFIG_CODE = `server.tomcat.threads.max=100       # worker threads, NOT poller threads
server.tomcat.max-connections=10000 # sockets Tomcat will keep open
server.tomcat.accept-count=100      # OS-level backlog once max-connections is hit`;

export const VIRTUAL_CODE = `// Platform workers: a fixed pool, a queue when it is busy
val workers = ThreadPoolExecutor(10, 200, ...)        // threads.min-spare .. threads.max

// Virtual threads: one cheap thread per request, no pool to exhaust
val perRequest = Executors.newVirtualThreadPerTaskExecutor()`;

export const PROXY_CODE = `Browser --HTTPS/HTTP2--> NGINX --HTTP/1.1 keep-alive--> Spring Boot

10,000 browser connections  ->  NGINX  ->  ~50 pooled backend connections  ->  Spring Boot`;

export const FLOW_CODE = `Client
 -> TCP -> TLS -> HTTP/2 frames
 -> network card -> Linux kernel -> socket receive buffer
 -> epoll marks socket ready
 -> poller thread sees the socket is ready and submits it to the worker pool
 -> worker thread reads the frames, reassembles the stream, builds HttpServletRequest
 -> DispatcherServlet -> Controller -> Service -> Repository
 -> response written back through the socket
 -> socket handed back to a poller, worker thread returned to pool
 -> connection stays open (keep-alive)`;

export const ROLES_COLUMNS = ["Role", "Count", "Job"];
export const ROLES: DataTableRow[] = [
  {
    key: "acceptor",
    cells: ["Acceptor", "1 per connector", <>Calls <code key="a">accept()</code>: turns an incoming connection into a socket and registers it with a poller.</>],
  },
  {
    key: "poller",
    cells: [
      "Poller threads",
      "A handful (1 or 2 by default, depending on Tomcat version and CPU count)",
      <>
        Watch <em>thousands</em> of registered sockets via <code>epoll</code>. They do <strong>no</strong> reading or parsing: they notice which sockets
        are ready and hand them to the worker pool.
      </>,
    ],
  },
  {
    key: "worker",
    cells: [
      "Worker threads",
      <>
        <code key="w">server.tomcat.threads.max</code> (default 200)
      </>,
      <>Read the ready socket&apos;s bytes, parse HTTP, then run the servlet: DispatcherServlet, controller, service, repository.</>,
    ],
  },
];

export const DEFAULTS_COLUMNS = ["Property", "Default", "What it bounds"];
export const DEFAULTS: DataTableRow[] = [
  {
    key: "threads",
    cells: [
      <code key="t">server.tomcat.threads.max</code>,
      "200",
      <>
        Worker threads: concurrent application work. The pool starts at <code>threads.min-spare</code> (10) and grows toward the max.
      </>,
    ],
  },
  {
    key: "conns",
    cells: [
      <code key="c">server.tomcat.max-connections</code>,
      "8192",
      <>
        Sockets Tomcat keeps open (accepted and watched by pollers). Past it, the acceptor stops calling <code>accept()</code>.
      </>,
    ],
  },
  {
    key: "accept",
    cells: [
      <code key="a">server.tomcat.accept-count</code>,
      "100",
      <>
        The OS backlog (<code>listen()</code> queue) of connections waiting to be accepted once <code>max-connections</code> is reached. When it is
        full too, new connections are refused or time out.
      </>,
    ],
  },
];

export const LIMITS_COLUMNS = ["Resource", "Bounded by"];
export const LIMITS: DataTableRow[] = [
  {
    key: "conn",
    cells: [
      "Connections (sockets)",
      <>
        OS file descriptor limit (<code>ulimit -n</code>), kernel memory, <code>server.tomcat.max-connections</code>
      </>,
    ],
  },
  {
    key: "work",
    cells: [
      "Concurrent application work",
      <>
        <code>server.tomcat.threads.max</code> (platform threads), or the next scarce resource such as the database pool (virtual threads)
      </>,
    ],
  },
];

export const VOCAB_COLUMNS = ["Term", "What it actually is"];
export const VOCAB: DataTableRow[] = [
  { key: "tcp", cells: ["TCP connection", "A reliable byte-stream channel between client and server."] },
  { key: "socket", cells: ["Socket", "The endpoint representing one end of that connection: one TCP connection is one socket per side."] },
  { key: "stream", cells: ["Stream (HTTP/2)", "One logical request/response inside a connection; many per connection."] },
  { key: "frame", cells: ["Frame (HTTP/2)", "The smallest unit on the wire; many frames make one request or response."] },
  { key: "poller", cells: ["Poller thread", "Watches sockets with epoll and hands ready ones to the worker pool. No reading, no parsing, no business logic."] },
  { key: "worker", cells: ["Worker thread", "Reads and parses the request, then runs Spring MVC and your application code."] },
];

export const MISCONCEPTIONS: Pitfall[] = [
  { mistake: "One socket owns one thread", consequence: "One poller thread manages thousands of sockets via epoll." },
  { mistake: "An idle connection occupies a Spring thread", consequence: "Idle connections consume socket resources only." },
  { mistake: "HTTP/2 creates one thread per stream", consequence: "A worker demultiplexes the frames and each complete request runs as one pool task; idle streams hold no thread." },
  { mistake: "The poller reads and parses requests", consequence: "The poller only reports readiness; the worker reads and parses." },
  { mistake: "More connections require more threads", consequence: "Connections and worker threads are independent resources." },
  { mistake: "Every HTTPS request does a TLS handshake", consequence: "Handshakes happen per connection, and connections are reused." },
  { mistake: "Raising threads.max fixes overload", consequence: "It mostly shifts the bottleneck to CPU or the database and adds context switching." },
];

export const H1 = "HTTP/1.1";
export const H2 = "HTTP/2";
export const HTTP_OPTIONS = [H1, H2];
export const HTTP_ROWS: DecisionRow[] = [
  {
    question: "Does one page issue many small requests to the same host?",
    answers: { [H1]: "Poor fit: head-of-line blocking and a 6-connection ceiling", [H2]: "Strong fit: multiplexed over one connection" },
    examples: {
      [H1]: "A legacy internal admin page loading 80 icons over HTTP/1.1 is visibly slow to finish",
      [H2]: "A modern SPA dashboard firing 30 parallel API calls on load",
    },
  },
  {
    question: "Is this a server-to-server call with low concurrency per peer?",
    answers: { [H1]: "Fine: a plain keep-alive pool is simpler to reason about and debug", [H2]: "Little benefit, extra complexity" },
    examples: {
      [H1]: "A backend service calling a payment gateway a few times per second through a connection pool",
      [H2]: "A low-traffic internal call where nothing gains from multiplexing",
    },
  },
  {
    question: "Do you need to read the traffic with basic tooling (curl, tcpdump, proxies)?",
    answers: { [H1]: "Yes: plaintext and line-based", [H2]: "Harder: binary framing needs HTTP/2-aware tooling" },
    examples: {
      [H1]: "Debugging a webhook by tcpdump-ing the raw HTTP/1.1 request",
      [H2]: "Inspecting gRPC traffic requires Wireshark's HTTP/2 dissector",
    },
  },
  {
    question: "Is the client a browser over the public internet?",
    answers: { [H1]: "Extra handshakes and connections per user", [H2]: "Yes: one connection, one handshake, header compression" },
    examples: {
      [H1]: "An older site on HTTP/1.1 pays several TLS handshakes per visitor",
      [H2]: "Google and Cloudflare-fronted sites serve browsers over HTTP/2 and HTTP/3",
    },
  },
  {
    question: "Is there a reverse proxy or load balancer in front?",
    answers: { [H1]: "The proxy speaks HTTP/1.1 to the app", [H2]: "Terminate HTTP/2 at the proxy, not at the app" },
    examples: {
      [H1]: "NGINX proxies HTTP/1.1 keep-alive to Spring Boot, the default production setup",
      [H2]: "The same NGINX serves HTTP/2 to the browsers in front of it",
    },
  },
  {
    question: "Are you using gRPC?",
    answers: { [H1]: "Not supported", [H2]: "Required: gRPC is defined on top of HTTP/2" },
    examples: { [H1]: "A plain REST API that does not use gRPC", [H2]: "Any gRPC service, by specification" },
  },
];

export const PLATFORM = "Platform thread pool";
export const VIRTUAL = "Virtual threads";
export const THREAD_OPTIONS = [PLATFORM, VIRTUAL];
export const THREAD_ROWS: DecisionRow[] = [
  {
    question: "Do requests mostly wait on I/O (database, other services)?",
    answers: { [PLATFORM]: "Works, but needs a big pool to keep waiting requests from queueing", [VIRTUAL]: "Strong fit: waiting costs almost nothing" },
    examples: {
      [PLATFORM]: "A report endpoint spending 900 ms of a 1 s request on a slow join: 200 workers cap it near 200 req/s",
      [VIRTUAL]: "An aggregator calling four downstream services per request, thousands in flight",
    },
  },
  {
    question: "Are requests mostly CPU-bound?",
    answers: { [PLATFORM]: "Fine: a pool near the core count is the right bound", [VIRTUAL]: "No gain: the cores are the limit" },
    examples: {
      [PLATFORM]: "Image resizing or PDF rendering on an 8-core box",
      [VIRTUAL]: "The same resizing service sees no speed-up from virtual threads",
    },
  },
  {
    question: "Do you need a hard cap on concurrent work for protection?",
    answers: { [PLATFORM]: "Yes: threads.max is a built-in bulkhead", [VIRTUAL]: "Add an explicit limit yourself (semaphore, bounded DB pool)" },
    examples: {
      [PLATFORM]: "A small service sharing a fragile legacy database that must never see more than about 50 concurrent callers",
      [VIRTUAL]: "A service where the HikariCP pool size is deliberately the cap",
    },
  },
  {
    question: "Is the code full of synchronized blocks or native drivers on JDK 21 to 23?",
    answers: { [PLATFORM]: "Safe and well understood", [VIRTUAL]: "Check for pinning first (JDK 24 removes the synchronized case)" },
    examples: {
      [PLATFORM]: "A legacy app with native drivers that pin their carrier thread",
      [VIRTUAL]: "A greenfield service on JDK 24 with modern drivers",
    },
  },
  {
    question: "Are you blocked by threads.max while CPU and the database sit idle?",
    answers: { [PLATFORM]: "Raise the pool if the downstream can take it", [VIRTUAL]: "The natural fix: concurrency stops being capped" },
    examples: {
      [PLATFORM]: "CPU at 20%, database at 30%, requests queueing: raise threads.max first",
      [VIRTUAL]: "The same service after switching on spring.threads.virtual.enabled",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>TCP and TLS handshakes are paid once per connection,</strong> not per request: keep-alive reuses the connection.
  </>,
  <>
    <strong>HTTP/2 multiplexes</strong> many independent streams over one TCP connection using interleaved frames, removing HTTP/1.1&apos;s head-of-line
    blocking and the six-connections-per-host workaround.
  </>,
  <>
    <strong>Sockets don&apos;t own threads.</strong> A few poller threads watch thousands of sockets via <code>epoll</code>, which returns only the ready ones;
    the worker that picks a ready socket up does the reading and parsing.
  </>,
  <>
    <strong>A worker is taken only when a socket has data,</strong> and returned, with the socket handed back to a poller, as soon as the response is written.
  </>,
  <>
    <strong>Idle connections cost file descriptors and buffers, never workers.</strong>
  </>,
  <>
    <strong>Overload shows up as latency, not errors:</strong> the worker queue is unbounded, so most response time becomes queue wait. Refusals come only from
    the connection limits (<code>max-connections</code> 8192, then <code>accept-count</code> 100).
  </>,
  <>
    <strong>Virtual threads</strong> (Boot 3.2+, JDK 21+) remove the worker pool as the limit; the bottleneck moves to the database pool or another downstream.
  </>,
  <>
    <strong>A reverse proxy</strong> absorbs connection management (TLS, HTTP/2, idle clients) and fans thousands of client connections into a small reused
    backend pool.
  </>,
];
