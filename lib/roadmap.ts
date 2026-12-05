/**
 * The learning order, per track: stages that build on each other. A step is either a published
 * concept (by slug; its title and tagline come from the registry) or a topic without a page yet.
 */
import type { Track } from "@/lib/concepts";

export type RoadmapStep =
  | { slug: string; why: string }
  | { upcoming: string; blurb: string; why: string; partly?: { title: string; href: string } };

export type RoadmapStage = { track: Track; title: string; goal: string; steps: RoadmapStep[] };

export const ROADMAP: RoadmapStage[] = [
  {
    track: "system-design",
    title: "How a request travels",
    goal: "The pieces every later topic sits on: the protocol, its headers, and the boxes in between.",
    steps: [
      { slug: "http-versions", why: "Everything else is built on it." },
      { slug: "http-headers", why: "Caching, auth and proxies are mostly headers." },
      { slug: "rest-path-vs-query", why: "Designing the API you’ll scale later." },
      { slug: "forward-reverse-proxy-vpn", why: "Load balancers and CDNs are reverse proxies." },
      { slug: "latency-percentiles", why: "Learn to measure before you scale: every later page talks in p50 and p99." },
    ],
  },
  {
    track: "system-design",
    title: "Storing data",
    goal: "How databases hold data and survive crashes, before you try to spread it out.",
    steps: [
      { slug: "sql-vs-nosql", why: "The first data decision in any design." },
      { slug: "write-ahead-log", why: "Explains durability, crash recovery and replication." },
      { slug: "blobs-and-large-objects", why: "Often removes pressure that looks like a scaling problem." },
    ],
  },
  {
    track: "system-design",
    title: "Caching",
    goal: "The cheapest way to make reads fast, and the ways it goes wrong.",
    steps: [
      { slug: "caching-fundamentals", why: "Layers, read and write patterns, eviction and invalidation." },
      { slug: "thundering-herd", why: "The failure mode of a popular cache entry expiring." },
      { slug: "redis-single-threaded", why: "The cache most designs reach for." },
      { slug: "redis-persistence", why: "When a cache must survive a restart." },
    ],
  },
  {
    track: "system-design",
    title: "Spreading and protecting traffic",
    goal: "One server becomes many: putting a balancer in front, and limits around it.",
    steps: [
      { slug: "load-balancing-l4-vs-l7", why: "What a balancer can see decides what it can do." },
      { slug: "protocol-termination", why: "Where HTTP/2 ends, and what the backends see." },
      { slug: "load-balancing", why: "Which backend gets each request, and the machinery around the choice." },
      { slug: "rate-limiters", why: "Capping how fast clients can call you." },
    ],
  },
  {
    track: "system-design",
    title: "Scaling data",
    goal: "When one database isn’t enough: copies, splits, and what you give up.",
    steps: [
      { slug: "database-scaling", why: "Replication scales reads; sharding scales writes. Name the bottleneck first." },
      { slug: "consistent-hashing", why: "Adding a node without moving most of the data." },
      { slug: "cap-theorem", why: "What a replicated system gives up when the network splits." },
      { slug: "zookeeper", why: "Who decides the leader and where the shards live." },
    ],
  },
  {
    track: "system-design",
    title: "Services and messaging",
    goal: "Splitting the system into services, and how they talk without waiting on each other.",
    steps: [
      { slug: "monolith-vs-microservices", why: "The decision behind every cross-service problem that follows." },
      { slug: "message-queue-vs-pubsub", why: "How services hand work to each other." },
      { slug: "websockets", why: "When the server needs to talk first." },
      { slug: "async-transaction-confirmation", why: "Closing the loop with the user." },
      { slug: "scheduler-internals", why: "Timed work in a distributed system." },
    ],
  },
  {
    track: "system-design",
    title: "Consistency across services",
    goal: "Keeping data correct when one operation spans several services and the network can lose anything.",
    steps: [
      { slug: "idempotency", why: "Retries are everywhere; make repeats harmless first." },
      { slug: "distributed-transactions", why: "2PC, sagas, the outbox and inbox, and claiming work safely." },
      { slug: "outbox-inbox", why: "The dual write, solved." },
      { slug: "saga-pattern", why: "Local steps with compensations, in depth." },
    ],
  },
  {
    track: "system-design",
    title: "Security",
    goal: "Proving who is calling, for users and for services.",
    steps: [
      { slug: "authentication", why: "Every system needs it, and most get part of it wrong." },
    ],
  },
  {
    track: "java",
    title: "How Java runs",
    goal: "From source file to running process, and where its memory lives and dies.",
    steps: [
      { upcoming: "How a Java program runs", blurb: "javac, bytecode, class loading, the interpreter and the JIT.", why: "Everything else happens inside this machine." },
      { upcoming: "Java memory management", blurb: "Stack, heap, metaspace, and what each holds.", why: "Where every object and variable actually lives." },
      { upcoming: "Garbage collection", blurb: "Tracing collectors vs manual memory management, generations and pauses.", why: "Why memory comes back, and what it costs." },
    ],
  },
  {
    track: "java",
    title: "Data and its shape",
    goal: "The structures you use every day, and how objects leave the JVM.",
    steps: [
      { upcoming: "HashMap internals", blurb: "Buckets, hashing, collisions, treeification and resizing.", why: "The most used data structure, and its sharp edges." },
      { upcoming: "Java serialization", blurb: "Turning objects into bytes, and why it’s a security risk.", why: "How objects travel and persist." },
    ],
  },
  {
    track: "java",
    title: "Threads",
    goal: "Doing several things at once without corrupting shared state.",
    steps: [
      { upcoming: "Java concurrency", blurb: "Threads, locks, executors and the classic races.", why: "The tools for running work in parallel." },
      { upcoming: "The Java memory model", blurb: "Happens-before, visibility and reordering.", why: "Why correct-looking threaded code still breaks." },
    ],
  },
  {
    track: "spring-boot",
    title: "Handling a request",
    goal: "What Spring Boot does between the socket and your controller, and around it.",
    steps: [
      { upcoming: "The Spring request lifecycle", blurb: "Filters, DispatcherServlet, interceptors, controllers and exception handling.", why: "The path every request takes." },
      { upcoming: "Tomcat connections and threads", blurb: "Keep-alive, the poller and worker threads, and why idle connections are cheap.", why: "Where concurrency is decided." },
      { upcoming: "Spring execution contexts", blurb: "@Async, @Scheduled, events and transaction hooks, and how exceptions escape them.", why: "Work that runs outside the request." },
    ],
  },
  {
    track: "spring-boot",
    title: "Talking to the database",
    goal: "From a repository method to SQL, safely.",
    steps: [
      { upcoming: "JPA, Hibernate and Spring Data", blurb: "Which layer does what, from repository to JDBC.", why: "The stack under every repository call." },
      { upcoming: "Derived query methods", blurb: "How findByEmailAndStatus becomes SQL.", why: "Queries from method names, and their limits." },
      { upcoming: "SQL injection protection", blurb: "Bound parameters, what JPA protects and what it doesn’t.", why: "The classic attack on the data layer." },
    ],
  },
  {
    track: "general",
    title: "Codes and keys",
    goal: "How devices prove who you are without sending a password.",
    steps: [
      { upcoming: "TOTP", blurb: "Six-digit codes from a shared secret and the clock.", why: "The second factor most apps use." },
      { upcoming: "Passkeys", blurb: "Key pairs bound to one site, unlocked by your fingerprint.", why: "Where login is heading." },
      { upcoming: "Randomness and /dev/random", blurb: "Entropy, the kernel CSPRNG, and early-boot pitfalls.", why: "Every key starts as random bytes." },
    ],
  },
  {
    track: "general",
    title: "Formats and files",
    goal: "How everyday formats are laid out, and tricks the filesystem plays.",
    steps: [
      { upcoming: "QR codes", blurb: "Finder patterns, modules, masking and error correction.", why: "A format you scan every day." },
      { upcoming: "The ZIP file format", blurb: "Local headers, the central directory and compression.", why: "Why ZIPs can be read from the end." },
      { upcoming: "Data cloning and reflinks", blurb: "Copy-on-write clones that copy nothing until you write.", why: "Instant copies, explained." },
    ],
  },
  {
    track: "general",
    title: "Design principles",
    goal: "Ideas for keeping code easy to change.",
    steps: [{ upcoming: "SOLID principles", blurb: "Five principles as one idea: isolating change.", why: "The vocabulary of code reviews." }],
  },
];

export const isPublishedStep = (s: RoadmapStep): s is { slug: string; why: string } => "slug" in s;
