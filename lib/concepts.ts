/** The site’s tracks: each concept belongs to one, and the home page, roadmap and search group by them. */
export type Track = "system-design" | "java" | "spring-boot" | "general";

export const TRACKS: { id: Track; title: string; blurb: string }[] = [
  { id: "system-design", title: "System design", blurb: "How requests, data and services behave at scale." },
  { id: "java", title: "Java", blurb: "What the JVM does with your code: execution, memory, collections and threads." },
  { id: "spring-boot", title: "Spring Boot", blurb: "What happens between an HTTP request and your database in a Spring Boot app." },
  { id: "general", title: "General", blurb: "Computing ideas that turn up everywhere: formats, randomness, authentication codes, design principles." },
];

export const trackTitle = (t: Track) => TRACKS.find((x) => x.id === t)!.title;

export type ConceptArea =
  | "Networking"
  | "Storage"
  | "Scaling & Partitioning"
  | "Traffic Control"
  | "Caching"
  | "Performance"
  | "Messaging"
  | "Architecture"
  | "Security"
  | "Distributed Transactions"
  | "Distributed Data"
  // Java
  | "JVM Runtime"
  | "Memory & GC"
  | "Collections & Serialization"
  | "Concurrency"
  // Spring Boot
  | "Web Layer"
  | "Data Access"
  // General
  | "Formats & Encodings"
  | "Operating Systems"
  | "Engineering Principles";

export type Concept = {
  slug: string;
  title: string;
  tagline: string;
  area: ConceptArea;
  track: Track;
  /** What the page's main simulation lets you do, in a few words (shown on the home card). */
  tryIt: string;
  related: string[];
};

export const CONCEPTS: Concept[] = [
  {
    slug: "rest-path-vs-query",
    title: "REST: Path vs Query Parameters",
    tagline: "/users/42 or /users?userId=42: identity in the path, filters in the query, and what caches and gateways make of each.",
    area: "Networking",
    track: "system-design",
    tryIt: "Build the same request with the value in the path or the query, and see the route, the 404 vs empty list, and the cache key.",
    related: ["caching-fundamentals", "rate-limiters", "forward-reverse-proxy-vpn"],
  },
  {
    slug: "http-headers",
    title: "HTTP Headers",
    tagline: "The labels on every request and response, and how caching, auth, CORS and proxies are mostly headers.",
    area: "Networking",
    track: "system-design",
    tryIt: "Follow six real exchanges hop by hop, and see which headers each hop adds, strips or acts on.",
    related: ["caching-fundamentals", "forward-reverse-proxy-vpn", "protocol-termination"],
  },
  {
    slug: "http-versions",
    title: "HTTP/1.0 vs 1.1 vs 2 vs 3",
    tagline: "Same requests, different wire: how each HTTP version gets more bytes onto fewer connections.",
    area: "Networking",
    track: "system-design",
    tryIt: "Load the same page over HTTP/1.0, 1.1, 2 and 3, then drop one packet and see which streams stall.",
    related: ["load-balancing-l4-vs-l7", "latency-percentiles", "caching-fundamentals"],
  },
  {
    slug: "write-ahead-log",
    title: "Write-Ahead Log",
    tagline: "Log first, apply later: how a database commits with one sequential write and survives a crash.",
    area: "Storage",
    track: "system-design",
    tryIt: "Commit a transfer with and without a log, cut the power, and watch recovery replay the log.",
    related: ["database-scaling", "idempotency", "redis-persistence"],
  },
  {
    slug: "sql-vs-nosql",
    title: "SQL vs NoSQL",
    tagline: "Tables or documents: the same data in two shapes, and which operations each shape makes cheap.",
    area: "Storage",
    track: "system-design",
    tryIt: "Run a profile page, a new field, an order and a report against the same data as tables and as documents.",
    related: ["database-scaling", "cap-theorem", "write-ahead-log"],
  },
  {
    slug: "blobs-and-large-objects",
    title: "BLOBs and Large Objects",
    tagline: "What a BLOB is, what big ones cost the database, and why large files belong in object storage.",
    area: "Storage",
    track: "system-design",
    tryIt: "List, upload, serve and back up the same photos as BLOBs and as object-storage keys, and watch where the bytes go.",
    related: ["sql-vs-nosql", "write-ahead-log", "caching-fundamentals"],
  },
  {
    slug: "protocol-termination",
    title: "Reverse Proxy Protocol Termination",
    tagline: "Why production speaks TLS and HTTP/2 to browsers but plain HTTP/1.1 to the app servers behind the proxy.",
    area: "Networking",
    track: "system-design",
    tryIt: "Pick the protocol on each side of the proxy, and watch connections, handshakes and the load on three app instances.",
    related: ["forward-reverse-proxy-vpn", "load-balancing-l4-vs-l7", "http-versions"],
  },
  {
    slug: "forward-reverse-proxy-vpn",
    title: "Forward Proxy, Reverse Proxy and VPN",
    tagline: "Three middle-men that look alike in a diagram, told apart by whose agent they are and which layer they work at.",
    area: "Networking",
    track: "system-design",
    tryIt: "Send one HTTPS request direct, through a proxy, a VPN or a reverse proxy, and see who can read your IP, the site and the content.",
    related: ["load-balancing-l4-vs-l7", "load-balancing", "rate-limiters"],
  },
  {
    slug: "redis-persistence",
    title: "Redis Persistence: RDB vs AOF",
    tagline: "Snapshots or a log of every write: how much Redis loses when it crashes, and what it costs to lose less.",
    area: "Caching",
    track: "system-design",
    tryIt: "Crash Redis at any moment under RDB, AOF and hybrid, and see which acknowledged writes come back.",
    related: ["write-ahead-log", "redis-single-threaded", "caching-fundamentals"],
  },
  {
    slug: "redis-single-threaded",
    title: "Redis: Single-Threaded",
    tagline: "One thread runs every command: why INCR never loses an update, why GET then SET can, and why one KEYS * stalls everyone.",
    area: "Caching",
    track: "system-design",
    tryIt: "Race two clients on one counter with GET + SET, INCR, WATCH and Lua, then run KEYS * and watch every GET wait.",
    related: ["redis-persistence", "rate-limiters", "caching-fundamentals"],
  },
  {
    slug: "authentication",
    title: "Authentication, from Passwords to Passkeys",
    tagline: "How proving who you are evolved, from Basic auth and sessions to JWTs, OAuth and passkeys, each step shrinking what a thief gets.",
    area: "Security",
    track: "system-design",
    tryIt: "Attack six ways of logging in with a sniffer, a breach, a phishing site and a late logout, and see what the thief keeps.",
    related: ["http-headers", "forward-reverse-proxy-vpn", "rate-limiters"],
  },
  {
    slug: "zookeeper",
    title: "ZooKeeper and Coordination",
    tagline: "Getting several machines to agree on one small fact: leader election, membership and locks, and why a lock needs a fencing token.",
    area: "Distributed Data",
    track: "system-design",
    tryIt: "Kill the leader, freeze it in a GC pause, and split the ensemble, and watch who is allowed to write.",
    related: ["cap-theorem", "database-scaling", "consistent-hashing"],
  },
  {
    slug: "consistent-hashing",
    title: "Consistent Hashing",
    tagline: "Add or remove a node and only a small slice of keys moves.",
    area: "Scaling & Partitioning",
    track: "system-design",
    tryIt: "Add or remove a server and watch which keys move, then add virtual nodes to even out the arcs.",
    related: ["cap-theorem", "load-balancing", "database-scaling"],
  },
  {
    slug: "database-scaling",
    title: "Replication, Partitioning and Sharding",
    tagline: "Replication scales reads; sharding scales writes and storage. Name the bottleneck first.",
    area: "Scaling & Partitioning",
    track: "system-design",
    tryIt: "Watch replication lag break read-your-writes and lose writes on failover, then pick a shard key for an order service.",
    related: ["consistent-hashing", "cap-theorem", "caching-fundamentals", "saga-pattern", "write-ahead-log"],
  },
  {
    slug: "load-balancing",
    title: "Load Balancing Algorithms",
    tagline: "Spreading traffic evenly is easy; spreading work evenly is the hard part.",
    area: "Traffic Control",
    track: "system-design",
    tryIt: "Pick an algorithm, then slow a node, fail one or mix in slow requests, and watch the queues and p99.",
    related: ["consistent-hashing", "load-balancing-l4-vs-l7", "thundering-herd", "latency-percentiles"],
  },
  {
    slug: "load-balancing-l4-vs-l7",
    title: "L4 vs L7 Load Balancing",
    tagline: "L4 balances connections; L7 balances requests. Everything else follows.",
    area: "Traffic Control",
    track: "system-design",
    tryIt: "Send the same traffic through an L4 and an L7 balancer: route by path, spread gRPC calls, survive a crash, carry MySQL.",
    related: ["load-balancing", "http-versions"],
  },
  {
    slug: "rate-limiters",
    title: "Rate Limiters",
    tagline: "Cap how fast clients can call you, and see what each algorithm lets through.",
    area: "Traffic Control",
    track: "system-design",
    tryIt: "Fire a burst or hit the window boundary and compare what three limiters let through.",
    related: [],
  },
  {
    slug: "caching-fundamentals",
    title: "Caching Fundamentals",
    tagline: "A small, fast copy in front of a slow source of truth, and the hard part: keeping it right.",
    area: "Caching",
    track: "system-design",
    tryIt: "Step one key through cache-aside, read-through, write-through, write-behind and write-around, then crash write-behind.",
    related: ["thundering-herd", "consistent-hashing", "rate-limiters", "latency-percentiles"],
  },
  {
    slug: "thundering-herd",
    title: "Thundering Herd",
    tagline: "Everyone misses the cache at the same instant, and the database takes the whole herd.",
    area: "Caching",
    track: "system-design",
    tryIt: "Expire hot keys under load and compare locks, stale-while-revalidate, jitter and early refresh by what reaches the database.",
    related: ["caching-fundamentals", "load-balancing", "rate-limiters", "consistent-hashing"],
  },
  {
    slug: "latency-percentiles",
    title: "Latency Percentiles",
    tagline: "The mean hides your worst problem; p50 and p99 together show it.",
    area: "Performance",
    track: "system-design",
    tryIt: "Grow the slow tail and shrink the sample, and watch the mean, p50 and p99 move, and p99 turn into the max.",
    related: ["load-balancing", "caching-fundamentals", "thundering-herd", "database-scaling"],
  },
  {
    slug: "websockets",
    title: "WebSockets",
    tagline: "Server push over one long-lived connection: the Upgrade handshake, what polling costs instead, and what held-open connections do to your infrastructure.",
    area: "Networking",
    track: "system-design",
    tryIt: "Deliver the same minute of chat by polling, long polling, SSE and a WebSocket, and count requests, header bytes and delay.",
    related: ["message-queue-vs-pubsub", "load-balancing", "thundering-herd"],
  },
  {
    slug: "async-transaction-confirmation",
    title: "Async Transaction Confirmation",
    tagline: "The submit gets a 202 and an order id; how the app learns the outcome later, and the race that leaves a spinner forever.",
    area: "Messaging",
    track: "system-design",
    tryIt: "Wait for a payment result by polling, long polling, WebSocket or push, while the user stays, leaves, or loses signal.",
    related: ["outbox-inbox", "websockets", "idempotency"],
  },
  {
    slug: "scheduler-internals",
    title: "Scheduler Internals",
    tagline: "Why schedulers sleep until the next deadline instead of polling, and when millions of timers call for a timer wheel.",
    area: "Performance",
    track: "system-design",
    tryIt: "Run 10 to a million timers by polling, a min-heap and a timer wheel, and count wake-ups, work and lateness.",
    related: ["zookeeper", "thundering-herd", "websockets"],
  },
  {
    slug: "monolith-vs-microservices",
    title: "Monolith vs Microservices",
    tagline: "What a “service” really is, what the network boundary costs, and when splitting a monolith pays off.",
    area: "Architecture",
    track: "system-design",
    tryIt: "Run one checkout as a monolith and as services, through a slow provider, a memory leak and a one-line fix.",
    related: ["saga-pattern", "outbox-inbox", "message-queue-vs-pubsub"],
  },
  {
    slug: "message-queue-vs-pubsub",
    title: "Message Queue vs Pub/Sub",
    tagline: "One consumer per message, or a copy for every subscriber: and what each does when a consumer crashes, goes offline or falls behind.",
    area: "Messaging",
    track: "system-design",
    tryIt: "Send six orders through a queue, a pub/sub channel and a log, and watch a crash, an outage and a catch-up.",
    related: ["idempotency", "distributed-transactions", "saga-pattern"],
  },
  {
    slug: "outbox-inbox",
    title: "Outbox and Inbox Patterns",
    tagline: "Saving a change and publishing its event with no transaction between them: never lost with an outbox, never applied twice with an inbox.",
    area: "Distributed Transactions",
    track: "system-design",
    tryIt: "Save an order and tell Inventory four ways, and watch a phantom event, a lost one, a duplicate, and exactly one effect.",
    related: ["distributed-transactions", "idempotency", "message-queue-vs-pubsub"],
  },
  {
    slug: "saga-pattern",
    title: "Saga Pattern",
    tagline: "A distributed transaction as local steps with compensations on failure.",
    area: "Distributed Transactions",
    track: "system-design",
    tryIt: "Fail a checkout step and watch compensations undo the earlier ones, orchestrated or choreographed.",
    related: ["distributed-transactions", "idempotency", "cap-theorem"],
  },
  {
    slug: "distributed-transactions",
    title: "Distributed Transactions",
    tagline: "Make several services agree on one outcome, and cope when they can’t.",
    area: "Distributed Transactions",
    track: "system-design",
    tryIt:
      "Run a two-phase commit, then crash a participant (abort or recovery) or the coordinator (prepared databases block on their locks).",
    related: ["saga-pattern", "idempotency", "cap-theorem"],
  },
  {
    slug: "idempotency",
    title: "Idempotency",
    tagline: "Do it once or do it five times: the same end state, and the customer charged once.",
    area: "Distributed Transactions",
    track: "system-design",
    tryIt: "Lose a response, double-click Pay or retry with a new key, against four ways a server can handle idempotency keys.",
    related: ["distributed-transactions", "saga-pattern", "load-balancing-l4-vs-l7"],
  },
  {
    slug: "cap-theorem",
    title: "CAP Theorem",
    tagline: "During a network partition, choose consistency or availability.",
    area: "Distributed Data",
    track: "system-design",
    tryIt: "Split the cluster and write on the minority side: CP refuses the write, AP accepts it and the sides diverge.",
    related: ["saga-pattern", "consistent-hashing"],
  },
  // Java and Spring Boot pages: placeholder text until each page is built (not in PUBLISHED yet).
  {
    slug: "java-program-execution",
    title: "How a Java Program Runs",
    tagline: "From source to bytecode, class loading, the interpreter and the C1/C2 JIT, and what happens when its assumptions break.",
    area: "JVM Runtime",
    track: "java",
    tryIt: "Call one method up to 100,000 times and watch it climb from the interpreter to C1 to C2, then load a second implementation to force a deopt.",
    related: ["java-memory-management", "java-concurrency", "spring-execution-contexts"],
  },
  {
    slug: "java-memory-management",
    title: "Java Memory Management",
    tagline: "Stack frames, the heap, metaspace and the string pool: what lives where, and why recursion and leaks fail differently.",
    area: "Memory & GC",
    track: "java",
    tryIt: "Step small programs to watch frames push and pop, objects land on the heap and become garbage, then trigger StackOverflowError and OutOfMemoryError.",
    related: ["java-program-execution", "garbage-collection", "java-concurrency"],
  },
  {
    slug: "garbage-collection",
    title: "Garbage Collection",
    tagline: "How the JVM finds and frees dead objects, why collectors move them, and what pauses cost.",
    area: "Memory & GC",
    track: "java",
    tryIt: "Reclaim the same object graph by hand, by reference counting and by tracing from the GC roots, and watch use-after-free, leaks and cycles appear.",
    related: ["java-memory-management", "latency-percentiles", "java-program-execution"],
  },
  {
    slug: "java-hashmap",
    title: "HashMap Internals",
    tagline: "How a key becomes a bucket: hashing, collisions, resizing and treeification.",
    area: "Collections & Serialization",
    track: "java",
    tryIt: "Put keys, including same-hashCode ones, and watch the real bucket indices, collision chains, the lo/hi split on resize, and a bin turning into a tree.",
    related: ["consistent-hashing", "java-concurrency", "java-serialization"],
  },
  {
    slug: "java-serialization",
    title: "Java Serialization",
    tagline: "Turning an object graph into bytes and back, and why that is both brittle and dangerous.",
    area: "Collections & Serialization",
    track: "java",
    tryIt: "Write two linked users to a real byte stream, change the class, and read it back in Java serialization or JSON to see what survives, what throws, and how a filter stops a gadget chain.",
    related: ["java-hashmap", "sql-injection", "http-headers"],
  },
  {
    slug: "java-concurrency",
    title: "Java Concurrency",
    tagline: "From synchronized to virtual threads: what each tool guarantees, what it costs, and what it replaced.",
    area: "Concurrency",
    track: "java",
    tryIt: "Play the scheduler for two threads running count++ and watch the update get lost, then switch to synchronized, AtomicInteger or tryLock and see all possible schedules recomputed.",
    related: ["java-memory-model", "redis-single-threaded", "scheduler-internals"],
  },
  {
    slug: "java-memory-model",
    title: "The Java Memory Model",
    tagline: "Why threads can see stale or reordered writes, and the happens-before rules that rule it out.",
    area: "Concurrency",
    track: "java",
    tryIt: "Pick a flag-and-data, store-buffering, object-publication or start/join test, change how its fields are declared, and see every outcome the model allows plus the happens-before edges.",
    related: ["java-concurrency", "java-memory-management"],
  },
  {
    slug: "spring-request-lifecycle",
    title: "The Spring Request Lifecycle",
    tagline: "How a request passes filters, Spring Security, DispatcherServlet, interceptors and your controller, and who handles it when something throws.",
    area: "Web Layer",
    track: "spring-boot",
    tryIt: "Inject a failure at any layer and step through the request to see which hooks run, who answers (security filter, @ControllerAdvice or the container’s /error page) and what status you get.",
    related: ["tomcat-threading", "spring-execution-contexts", "authentication"],
  },
  {
    slug: "tomcat-threading",
    title: "Tomcat Connections and Threads",
    tagline: "Keep-alive, the acceptor, poller and worker threads, and why idle connections are cheap but slow requests are not.",
    area: "Web Layer",
    track: "spring-boot",
    tryIt: "Set the arrival rate, request duration, pool size and hung requests, or flip on virtual threads, and watch workers fill and requests queue.",
    related: ["spring-request-lifecycle", "latency-percentiles", "redis-single-threaded"],
  },
  {
    slug: "spring-execution-contexts",
    title: "Spring Execution Contexts",
    tagline: "Which thread runs your code, whether it joins the transaction, and where the exception goes, for @Async, @Scheduled, events and transaction hooks.",
    area: "Web Layer",
    track: "spring-boot",
    tryIt: "Run one failing job from nine Spring contexts and watch its thread, its transaction, whether the order rolls back, and where the exception lands.",
    related: ["spring-request-lifecycle", "java-concurrency", "outbox-inbox"],
  },
  {
    slug: "jpa-hibernate-stack",
    title: "JPA, Hibernate and Spring Data",
    tagline: "Which layer does what, from repository to JDBC: the persistence context, dirty checking, flushing and the connection pool.",
    area: "Data Access",
    track: "spring-boot",
    tryIt: "Trace one repository call down the stack, toggling @Transactional, open-in-view, the persistence context and the fetch plan to see which SQL runs and when a connection is held.",
    related: ["derived-query-methods", "spring-execution-contexts", "caching-fundamentals"],
  },
  {
    slug: "derived-query-methods",
    title: "Derived Query Methods",
    tagline: "How findByEmailAndStatus becomes SQL: the grammar Spring Data parses, the startup check, and when to switch to @Query.",
    area: "Data Access",
    track: "spring-boot",
    tryIt: "Type or pick a repository method name and watch Spring Data split it into verb, properties and operators, then emit the JPQL and SQL, or fail at startup on an unknown property.",
    related: ["jpa-hibernate-stack", "sql-injection"],
  },
  {
    slug: "sql-injection",
    title: "SQL Injection Protection",
    tagline: "Bound parameters keep input as data; string-built queries, identifiers and LIKE wildcards are where Spring Boot will not save you.",
    area: "Data Access",
    track: "spring-boot",
    tryIt: "Type a login and watch which characters the database parses as SQL under concatenation, PreparedStatement, JPQL and derived queries, then break the three cases binding does not cover.",
    related: ["derived-query-methods", "authentication", "rest-path-vs-query"],
  },
];

/** Slugs whose interactive page is live; each page task adds its slug. */
export const PUBLISHED: Set<string> = new Set([
  "sql-injection",
  "java-serialization",
  "java-memory-model",
  "java-concurrency",
  "java-hashmap",
  "garbage-collection",
  "derived-query-methods",
  "jpa-hibernate-stack",
  "java-memory-management",
  "java-program-execution",
  "tomcat-threading",
  "spring-request-lifecycle",
  "spring-execution-contexts",
  "authentication",
  "http-headers",
  "scheduler-internals",
  "rest-path-vs-query",
  "zookeeper",
  "protocol-termination",
  "forward-reverse-proxy-vpn",
  "async-transaction-confirmation",
  "monolith-vs-microservices",
  "outbox-inbox",
  "websockets",
  "message-queue-vs-pubsub",
  "blobs-and-large-objects",
  "consistent-hashing",
  "rate-limiters",
  "saga-pattern",
  "cap-theorem",
  "distributed-transactions",
  "load-balancing",
  "load-balancing-l4-vs-l7",
  "caching-fundamentals",
  "thundering-herd",
  "idempotency",
  "database-scaling",
  "latency-percentiles",
  "http-versions",
  "write-ahead-log",
  "redis-persistence",
  "redis-single-threaded",
  "sql-vs-nosql",
]);

export function getConcept(slug: string): Concept {
  const concept = CONCEPTS.find((c) => c.slug === slug);
  if (!concept) throw new Error(`unknown concept slug: ${slug}`);
  return concept;
}
