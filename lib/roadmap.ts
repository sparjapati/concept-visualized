/**
 * The learning order for system design: stages from how a request travels to keeping data
 * consistent across services. A step is either a published concept (by slug; its title and tagline
 * come from the registry) or a topic without a page yet.
 */
export type RoadmapStep =
  | { slug: string; why: string }
  | { upcoming: string; blurb: string; why: string; partly?: { title: string; href: string } };

export type RoadmapStage = { title: string; goal: string; steps: RoadmapStep[] };

export const ROADMAP: RoadmapStage[] = [
  {
    title: "How a request travels",
    goal: "The pieces every later topic sits on: the protocol, its headers, and the boxes in between.",
    steps: [
      { upcoming: "HTTP protocol versions", blurb: "HTTP/1.1, HTTP/2 and HTTP/3, and what each fixed.", why: "Everything else is built on it." },
      { upcoming: "HTTP headers", blurb: "The common request and response headers, grouped by what they do.", why: "Caching, auth and proxies are mostly headers." },
      { upcoming: "REST: path vs query parameters", blurb: "/users/{id} vs /users?userId=…, and when each fits.", why: "Designing the API you’ll scale later." },
      { upcoming: "Forward proxy, reverse proxy and VPN", blurb: "The three kinds of middle-man, separated by whose agent they are.", why: "Load balancers and CDNs are reverse proxies." },
      { slug: "latency-percentiles", why: "Learn to measure before you scale: every later page talks in p50 and p99." },
    ],
  },
  {
    title: "Storing data",
    goal: "How databases hold data and survive crashes, before you try to spread it out.",
    steps: [
      { upcoming: "SQL vs NoSQL", blurb: "A decision checklist for picking one for a given problem.", why: "The first data decision in any design." },
      { upcoming: "MySQL table vs MongoDB document", blurb: "How a row and a document differ, despite both being field → value.", why: "Makes the SQL/NoSQL choice concrete." },
      { upcoming: "Write-ahead log", blurb: "Why a database can’t just write the row and acknowledge.", why: "Explains durability, crash recovery and replication." },
      { upcoming: "BLOBs and large objects", blurb: "What a BLOB is, and why big files belong in object storage.", why: "Often removes pressure that looks like a scaling problem." },
    ],
  },
  {
    title: "Caching",
    goal: "The cheapest way to make reads fast, and the ways it goes wrong.",
    steps: [
      { slug: "caching-fundamentals", why: "Layers, read and write patterns, eviction and invalidation." },
      { slug: "thundering-herd", why: "The failure mode of a popular cache entry expiring." },
      { upcoming: "Redis, single-threaded", blurb: "How Redis works, why INCR is atomic, and uses beyond caching.", why: "The cache most designs reach for." },
      { upcoming: "Redis persistence: RDB vs AOF", blurb: "Snapshots vs an append-only log, and what each loses on a crash.", why: "When a cache must survive a restart." },
    ],
  },
  {
    title: "Spreading and protecting traffic",
    goal: "One server becomes many: putting a balancer in front, and limits around it.",
    steps: [
      { slug: "load-balancing-l4-vs-l7", why: "What a balancer can see decides what it can do." },
      { upcoming: "Reverse proxy and protocol termination", blurb: "Why production terminates TLS and HTTP/2 at the edge.", why: "Where HTTP/2 ends, and what the backends see." },
      { slug: "load-balancing", why: "Which backend gets each request, and the machinery around the choice." },
      { slug: "rate-limiters", why: "Capping how fast clients can call you." },
    ],
  },
  {
    title: "Scaling data",
    goal: "When one database isn’t enough: copies, splits, and what you give up.",
    steps: [
      { slug: "database-scaling", why: "Replication scales reads; sharding scales writes. Name the bottleneck first." },
      { slug: "consistent-hashing", why: "Adding a node without moving most of the data." },
      { slug: "cap-theorem", why: "What a replicated system gives up when the network splits." },
      { upcoming: "ZooKeeper and coordination", blurb: "Leader election, membership and locks for a cluster.", why: "Who decides the leader and where the shards live." },
    ],
  },
  {
    title: "Services and messaging",
    goal: "Splitting the system into services, and how they talk without waiting on each other.",
    steps: [
      { upcoming: "Monolith vs microservices", blurb: "What a “service” really is, and when splitting pays off.", why: "The decision behind every cross-service problem that follows." },
      { upcoming: "Message queue vs pub/sub", blurb: "One consumer per message, or a copy for every subscriber.", why: "How services hand work to each other." },
      { upcoming: "WebSockets", blurb: "Server push, and what polling and long polling cost.", why: "When the server needs to talk first." },
      { upcoming: "Async transaction confirmation", blurb: "How an app learns whether an event-driven order succeeded.", why: "Closing the loop with the user." },
      { upcoming: "Scheduler internals", blurb: "Why schedulers don’t poll every millisecond.", why: "Timed work in a distributed system." },
    ],
  },
  {
    title: "Consistency across services",
    goal: "Keeping data correct when one operation spans several services and the network can lose anything.",
    steps: [
      { slug: "idempotency", why: "Retries are everywhere; make repeats harmless first." },
      { slug: "distributed-transactions", why: "2PC, sagas, the outbox and inbox, and claiming work safely." },
      {
        upcoming: "Outbox and inbox patterns",
        blurb: "Publishing events and consuming them exactly as often as you should.",
        why: "The dual write, solved.",
        partly: { title: "Distributed Transactions, chapters 5–6", href: "/concepts/distributed-transactions/#chapter-5" },
      },
      { slug: "saga-pattern", why: "Local steps with compensations, in depth." },
    ],
  },
  {
    title: "Security",
    goal: "Proving who is calling, for users and for services.",
    steps: [
      { upcoming: "Authentication, from passwords to passkeys", blurb: "Sessions, JWTs, OAuth, OIDC, SAML, MFA, passkeys and service-to-service credentials.", why: "Every system needs it, and most get part of it wrong." },
    ],
  },
];

export const isPublishedStep = (s: RoadmapStep): s is { slug: string; why: string } => "slug" in s;
