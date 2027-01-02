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
      { slug: "dns", why: "Find the server address and see why a DNS change takes time to reach users." },
      { slug: "tcp-vs-udp", why: "Every protocol above it inherits TCP's handshake and head-of-line blocking or UDP's lack of guarantees." },
      { slug: "http-versions", why: "See how the client exchanges requests and responses with the server." },
      { slug: "http-headers", why: "Caching, auth and proxies are mostly headers." },
      { slug: "rest-path-vs-query", why: "Designing the API you’ll scale later." },
      { slug: "forward-reverse-proxy-vpn", why: "Load balancers and CDNs are reverse proxies." },
      { slug: "api-gateway-and-api-styles", why: "One front door for many services, and REST vs GraphQL vs gRPC behind it." },
      { slug: "latency-percentiles", why: "Learn to measure before you scale: every later page talks in p50 and p99." },
      { slug: "observability-and-distributed-tracing", why: "Once a request crosses many services, traces, RED metrics and SLO alerts show where it slowed or failed." },
      { slug: "back-of-envelope-estimation", why: "Turn users into QPS, storage and servers, and nines into downtime, before choosing a design." },
    ],
  },
  {
    track: "system-design",
    title: "Storing data",
    goal: "How databases hold data and survive crashes, before you try to spread it out.",
    steps: [
      { slug: "sql-vs-nosql", why: "The first data decision in any design." },
      { slug: "database-indexing", why: "Why a lookup is fast or slow, and what every index costs a write." },
      { slug: "bloom-filters", why: "A few bits that let a store skip files and caches skip lookups for keys that aren’t there." },
      { slug: "search-inverted-index", why: "Finding documents by word: analysis, the inverted index, BM25 and sharded search." },
      { slug: "proximity-search", why: "Finding what’s nearby: geohashes, quadtrees, S2/H3 and spatial indexes." },
      { slug: "contention-and-locking", why: "Two users, one last seat: isolation levels, and when to lock, version or queue." },
      { slug: "write-ahead-log", why: "Explains durability, crash recovery and replication." },
      { slug: "blobs-and-large-objects", why: "Often removes pressure that looks like a scaling problem." },
      { slug: "distributed-file-systems", why: "How a cluster stores files bigger than any disk, survives constant hardware failure, and trades replication for erasure coding." },
    ],
  },
  {
    track: "system-design",
    title: "Caching",
    goal: "The cheapest way to make reads fast, and the ways it goes wrong.",
    steps: [
      { slug: "caching-fundamentals", why: "Layers, read and write patterns, eviction and invalidation." },
      { slug: "cdn", why: "Caching at the edge, close to users: TTLs, shields and invalidation." },
      { slug: "thundering-herd", why: "The failure mode of a popular cache entry expiring." },
      { slug: "redis-single-threaded", why: "The cache most designs reach for." },
      { slug: "redis-persistence", why: "When a cache must survive a restart." },
      { slug: "fan-out-read-vs-write", why: "Every feed chooses between paying at write time or at read time; the celebrity problem shows why big systems do both." },
    ],
  },
  {
    track: "system-design",
    title: "Spreading and protecting traffic",
    goal: "One server becomes many: putting a balancer in front, and limits around it.",
    steps: [
      { slug: "load-balancing-l4-vs-l7", why: "What a balancer can see decides what it can do." },
      { slug: "protocol-termination", why: "Where HTTP/2 ends, and what the backends see." },
      { slug: "service-discovery", why: "Find the live instances before deciding how to distribute requests." },
      { slug: "health-checks", why: "Balancers and orchestrators route and restart on health checks; a check that asks the wrong question takes healthy instances down." },
      { slug: "load-balancing", why: "Which backend gets each request, and the machinery around the choice." },
      { slug: "horizontal-vertical-auto-scaling", why: "Choose how much capacity to add and how early to start it before traffic peaks." },
      { slug: "autoscaling", why: "Size a worker pool to handle new jobs while clearing a backlog." },
      { slug: "deployment-strategies", why: "Every change reaches users through a rollout; the strategy decides who sees a bad release and how fast you can take it back." },
      { slug: "backpressure-and-load-shedding", why: "Protect a slow consumer when incoming work exceeds its capacity." },
      { slug: "rate-limiters", why: "Capping how fast clients can call you." },
    ],
  },
  {
    track: "system-design",
    title: "Scaling data",
    goal: "When one database isn’t enough: copies, splits, and what you give up.",
    steps: [
      { slug: "database-scaling", why: "Replication scales reads; sharding scales writes. Name the bottleneck first." },
      { slug: "distributed-unique-id-generation", why: "Once shards write independently, how do they avoid assigning the same key?" },
      { slug: "consistent-hashing", why: "Adding a node without moving most of the data." },
      { slug: "cap-theorem", why: "What a replicated system gives up when the network splits." },
      { slug: "consistency-and-quorums", why: "What a read may return after a write, and how N, R and W decide it." },
      { slug: "raft-leader-election", why: "How a cluster agrees on one leader and one log, even when the network splits." },
      { slug: "clock-synchronization", why: "How machines agree on the time, and how far they still disagree." },
      { slug: "gossip-heartbeats-clocks", why: "Noticing failures, spreading news without a coordinator, and ordering events without trusting clocks." },
      { slug: "zookeeper", why: "Who decides the leader and where the shards live." },
      { slug: "distributed-locks", why: "Making one server do the work, and why a lease needs a fencing token." },
    ],
  },
  {
    track: "system-design",
    title: "Services and messaging",
    goal: "Splitting the system into services, and how they talk without waiting on each other.",
    steps: [
      { slug: "monolith-vs-microservices", why: "The decision behind every cross-service problem that follows." },
      { slug: "message-queue-vs-pubsub", why: "How services hand work to each other." },
      { slug: "kafka-delivery-guarantees", why: "The log behind most event pipelines, and what at-least-once and exactly-once really promise." },
      { slug: "batch-vs-stream-processing", why: "Once events flow through logs you compute over them: fresh but possibly incomplete (stream) or complete but late (batch)." },
      { slug: "event-sourcing-cqrs", why: "Storing what happened instead of the current state, separate read models, and streaming database changes." },
      { slug: "real-time-updates", why: "Every way to get news from server to client, and how to choose between them." },
      { slug: "websockets", why: "The two-way channel in depth: handshake, frames and what it takes to run." },
      { slug: "async-transaction-confirmation", why: "Closing the loop with the user." },
      { slug: "scheduler-internals", why: "Timed work in a distributed system." },
    ],
  },
  {
    track: "system-design",
    title: "Consistency across services",
    goal: "Keeping data correct when one operation spans several services and the network can lose anything.",
    steps: [
      { slug: "retries-backoff-jitter", why: "Every call over a network can fail; retry so a blip heals instead of turning into a storm." },
      { slug: "high-availability-and-fault-tolerance", why: "Work out which failures the service can survive and how much traffic the survivors can carry." },
      { slug: "multi-region-architecture", why: "Once one region survives server and zone failures, the next limits are regional outages, distant users and residency rules." },
      { slug: "disaster-recovery-rpo-rto", why: "High availability survives a server or zone; disaster recovery is the plan for when the whole region or the data itself is lost." },
      { slug: "circuit-breaker", why: "When a dependency keeps failing, stop retrying and fail fast until it recovers." },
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
      { slug: "authorization-rbac-abac-acl", why: "After proving who someone is, every request still needs a decision about what they may do." },
    ],
  },
  {
    track: "system-design",
    title: "Case studies",
    goal: "Classic interview designs that put the building blocks together, from requirements and estimates to deep dives.",
    steps: [
      { slug: "design-url-shortener", why: "The classic first case study: one key lookup at huge read scale ties together estimation, ID generation, caching and sharding." },
      { slug: "design-distributed-cache", why: "Consistent hashing, eviction, replication and failure handling in the cache that sits in front of almost every other design." },
      { slug: "design-chat-app", why: "Persistent connections, idempotent sends, per-conversation ordering and fan-out in one system." },
      { slug: "design-photo-sharing", why: "The classic news-feed interview: media pipeline, hybrid fan-out, ranking and stable pagination in one design." },
      { slug: "design-ride-hailing", why: "Proximity search, real-time streams and distributed locks in one system: index moving drivers by cell, search outward, claim one driver per ride." },
      { slug: "design-video-streaming", why: "CDN, blob storage, queues and estimation in the classic read-heavy design, where the player's bitrate choice decides what viewers see." },
      { slug: "design-music-recognition", why: "Inverted indexes, sharding and estimation on a real signal-matching problem: hash pairs of peaks, then vote by time offset." },
      { slug: "design-distributed-logging", why: "Buffering, Kafka, backpressure and inverted indexes in one pipeline, where incident bursts and storage cost drive the design." },
    ],
  },
  {
    track: "java",
    title: "How Java runs",
    goal: "From source file to running process, and where its memory lives and dies.",
    steps: [
      { slug: "java-program-execution", why: "Everything else happens inside this machine." },
      { slug: "java-memory-management", why: "Where every object and variable actually lives." },
      { slug: "garbage-collection", why: "Why memory comes back, and what it costs." },
      { slug: "java-hot-reload", why: "Changing code in a running JVM: what the debugger can swap in, and when only a restart will do." },
    ],
  },
  {
    track: "java",
    title: "Data and its shape",
    goal: "The structures you use every day, and how objects leave the JVM.",
    steps: [
      { slug: "java-hashmap", why: "The most used data structure, and its sharp edges." },
      { slug: "java-serialization", why: "How objects travel and persist." },
    ],
  },
  {
    track: "java",
    title: "Threads",
    goal: "Doing several things at once without corrupting shared state.",
    steps: [
      { slug: "java-multithreading", why: "The whole story first: each way of running work, and the weakness that led to the next." },
      { slug: "java-threads", why: "What a thread is, what it costs, and the states it moves through." },
      { slug: "java-concurrency", why: "The hub for shared state: the three problems, the mutex idea, and a map of the tools." },
      { slug: "java-synchronized", why: "The first fix: how a monitor really works, down to the object header." },
      { slug: "java-locks", why: "What synchronized can’t do: timeouts, fairness, read-write and optimistic locking." },
      { slug: "java-atomics", why: "No lock at all for one variable: compare-and-set, ABA and LongAdder." },
      { slug: "java-memory-model", why: "Why correct-looking threaded code still breaks." },
      { slug: "java-concurrent-collections", why: "Shared maps, lists and queues that stay correct without one big lock." },
      { slug: "java-deadlock", why: "Locks bring a new failure: threads that stop making progress." },
      { slug: "java-thread-coordination", why: "Making threads wait for each other without losing a signal." },
      { slug: "java-thread-pools", why: "Reusing a bounded set of threads, and sizing them for the work." },
      { slug: "java-completable-future", why: "Getting results back without blocking, and chaining what happens next." },
      { slug: "java-fork-join", why: "Splitting CPU-heavy work across cores, and when parallel streams lose." },
      { slug: "java-threadlocal", why: "Not sharing at all: a value per thread, and how it leaks in pools." },
      { slug: "java-virtual-threads", why: "Plain blocking code at the scale of millions, and subtasks that live and die together." },
    ],
  },
  {
    track: "spring-boot",
    title: "Handling a request",
    goal: "What Spring Boot does between the socket and your controller, and around it.",
    steps: [
      { slug: "spring-request-lifecycle", why: "The path every request takes." },
      { slug: "exception-handlers", why: "Every failure the request path can produce ends here." },
      { slug: "tomcat-threading", why: "Where concurrency is decided." },
      { slug: "spring-execution-contexts", why: "Work that runs outside the request." },
    ],
  },
  {
    track: "spring-boot",
    title: "Talking to the database",
    goal: "From a repository method to SQL, safely.",
    steps: [
      { slug: "jpa-hibernate-stack", why: "The stack under every repository call." },
      { slug: "derived-query-methods", why: "Queries from method names, and their limits." },
      { slug: "sql-injection", why: "The classic attack on the data layer." },
    ],
  },
  {
    track: "general",
    title: "Codes and keys",
    goal: "How devices prove who you are without sending a password.",
    steps: [
      { slug: "mfa", why: "Which second factors stop which attacks." },
      { slug: "totp", why: "The second factor most apps use." },
      { slug: "passkeys", why: "Where login is heading." },
      { slug: "dev-random", why: "Every key starts as random bytes." },
    ],
  },
  {
    track: "general",
    title: "Formats and files",
    goal: "How everyday formats are laid out, and tricks the filesystem plays.",
    steps: [
      { slug: "qr-codes", why: "A format you scan every day." },
      { slug: "zip-file-format", why: "Why ZIPs can be read from the end." },
      { slug: "data-cloning-reflinks", why: "Instant copies, explained." },
    ],
  },
  {
    track: "general",
    title: "Design principles",
    goal: "Ideas for keeping code easy to change.",
    steps: [{ slug: "solid-principles", why: "The vocabulary of code reviews." }],
  },
  {
    track: "general",
    title: "Web platform",
    goal: "What browsers can do beyond showing pages.",
    steps: [{ slug: "progressive-web-apps", why: "Websites that install and work offline." }],
  },
  {
    track: "general",
    title: "Positioning",
    goal: "How a device works out where it is.",
    steps: [{ slug: "how-gps-works", why: "Position from satellite timestamps, and why it needs four." }],
  },
];

export const isPublishedStep = (s: RoadmapStep): s is { slug: string; why: string } => "slug" in s;

export type RoadmapPosition = {
  track: Track;
  /** 1-based step number in the track's roadmap, counting topics that have no page yet (as the roadmap page does). */
  step: number;
  total: number;
  /** The nearest published concept before and after this one in the track's order. */
  previous: string | null;
  next: string | null;
};

/** Where a published concept sits in its track's learning order, or null if the roadmap doesn't list it. */
export function roadmapPosition(slug: string, published: ReadonlySet<string>): RoadmapPosition | null {
  const stage = ROADMAP.find((s) => s.steps.some((step) => isPublishedStep(step) && step.slug === slug));
  if (!stage) return null;
  const steps = ROADMAP.filter((s) => s.track === stage.track).flatMap((s) => s.steps);
  const index = steps.findIndex((step) => isPublishedStep(step) && step.slug === slug);
  const live = (step: RoadmapStep) => isPublishedStep(step) && published.has(step.slug);
  const before = steps.slice(0, index).filter(live).at(-1);
  const after = steps.slice(index + 1).find(live);
  return {
    track: stage.track,
    step: index + 1,
    total: steps.length,
    previous: before && isPublishedStep(before) ? before.slug : null,
    next: after && isPublishedStep(after) ? after.slug : null,
  };
}
