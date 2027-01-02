/** Only the active concept’s three pairs cross the server/client boundary. */
type Pair = [answer: string, prompt: string];
export type Quiz = [Pair, Pair, Pair];

export const quizzes: Record<string, Quiz> = {
  "autoscaling": [
    ["6 workers", "At 10 jobs per minute per worker, how many workers keep up with 60 new jobs per minute?"],
    ["8 workers", "With the same arrivals and throughput, how many workers also clear 40 queued jobs in two minutes?"],
    ["Startup delay", "Why can the requested worker count rise before processing capacity increases?"],
  ],
  "rest-path-vs-query": [
    ["Path parameter", "Which part identifies order 42 in /orders/42?"],
    ["Query parameter", "Where does the filter in /orders?state=open live?"],
    ["Request body", "Where would you send a new order’s JSON document?"],
  ],
  "http-headers": [
    ["Accept", "Which header lists response formats the client can read?"],
    ["Content-Type", "Which header describes the format of the enclosed body?"],
    ["Cache-Control", "Which header can set a freshness lifetime?"],
  ],
  "tcp-vs-udp": [
    ["TCP", "Which transport provides an ordered byte stream?"],
    ["UDP", "Which transport sends independent datagrams without a delivery guarantee?"],
    ["Both", "Which of these transports uses port numbers?"],
  ],
  "http-versions": [
    ["HTTP/1.1", "Which version relies on multiple TCP connections for parallel requests without pipelining?"],
    ["HTTP/2", "Which version multiplexes streams over one TCP connection?"],
    ["HTTP/3", "Which version runs over QUIC?"],
  ],
  "write-ahead-log": [
    ["Log flush", "What must finish before a changed data page can reach durable storage under WAL?"],
    ["Checkpoint", "What periodically limits how far back recovery needs to start?"],
    ["Redo", "What reapplies logged changes during recovery?"],
  ],
  "sql-vs-nosql": [
    ["Relational database", "Which model organizes data around tables and foreign keys?"],
    ["Document database", "Which model stores an order and its nested items as one document?"],
    ["Key-value store", "Which model offers a direct lookup by a single opaque key?"],
  ],
  "distributed-file-systems": [
    ["Metadata service", "Who maps a file name to block locations?"],
    ["Storage node", "Who serves the actual block bytes?"],
    ["Replication", "What keeps extra copies of a block on separate machines?"],
  ],
  "blobs-and-large-objects": [
    ["Object storage", "Where might you keep large videos outside the application database?"],
    ["Signed URL", "What grants temporary direct access to an object?"],
    ["Multipart upload", "What allows a failed part of a large upload to be retried separately?"],
  ],
  "protocol-termination": [
    ["TLS termination", "What lets a proxy read an encrypted HTTP request?"],
    ["TLS passthrough", "What forwards encrypted traffic without decrypting it at the proxy?"],
    ["Re-encryption", "What creates a second secure connection after termination?"],
  ],
  "forward-reverse-proxy-vpn": [
    ["Forward proxy", "What represents clients going out to the internet?"],
    ["Reverse proxy", "What fronts a group of origin servers?"],
    ["VPN", "What creates a tunnel for network traffic between endpoints?"],
  ],
  "redis-persistence": [
    ["RDB", "Which Redis format captures a point-in-time snapshot?"],
    ["AOF", "Which Redis mechanism logs write commands for replay?"],
    ["fsync", "Which operation requests that buffered file writes reach durable storage?"],
  ],
  "redis-single-threaded": [
    ["Event loop", "What dispatches work across many ready connections?"],
    ["Pipelining", "What lets a client send several commands before waiting for replies?"],
    ["Slow command", "What can hold up unrelated clients while the main execution thread is busy?"],
  ],
  "design-url-shortener": [
    ["Short code", "What identifies the destination in a compact link?"],
    ["Redirect response", "What tells a browser to visit the destination?"],
    ["Collision", "What occurs when two different mappings claim the same short code?"],
  ],
  "design-chat-app": [
    ["WebSocket", "What keeps an interactive channel open for an online user?"],
    ["Message history", "What lets an offline user catch up later?"],
    ["Delivery receipt", "What signals that a message reached the recipient’s device?"],
  ],
  "authorization-rbac-abac-acl": [
    ["RBAC", "Which model assigns permissions to job roles?"],
    ["ABAC", "Which model evaluates conditions such as department and time of day?"],
    ["ACL", "What lists allowed principals on an individual resource?"],
  ],
  "design-video-streaming": [
    ["Transcoding", "What produces several quality levels from an upload?"],
    ["Manifest", "What lists available renditions and their locations?"],
    ["Adaptive bitrate playback", "What lets the player switch quality as bandwidth changes?"],
  ],
  "design-music-recognition": [
    ["Spectrogram", "What shows frequency energy over time?"],
    ["Fingerprint", "What compact signature is used to look up audio landmarks?"],
    ["Offset voting", "What checks whether many matches agree on the same time shift?"],
  ],
  "design-photo-sharing": [
    ["Thumbnail", "What smaller version saves bytes in a photo grid?"],
    ["Feed fan-out", "What distributes posts to followers’ feeds?"],
    ["CDN", "What serves popular photos close to viewers?"],
  ],
  "design-distributed-logging": [
    ["Collector", "What gathers application logs before forwarding them?"],
    ["Buffer", "What absorbs bursts while ingestion catches up?"],
    ["Index", "What speeds up searches for events with a given field value?"],
  ],
  "design-distributed-cache": [
    ["Sharding", "What divides keys among cache servers?"],
    ["Replication", "What keeps copies on multiple servers?"],
    ["Eviction", "What removes entries to make space when memory fills?"],
  ],
  "design-ride-hailing": [
    ["Spatial index", "What narrows the search to nearby drivers?"],
    ["ETA", "Which estimate ranks candidates by expected pickup time?"],
    ["Conditional update", "What lets only one rider claim a driver who is still available?"],
  ],
  "authentication": [
    ["Basic authentication", "Which method sends a username and password encoded together on each request?"],
    ["Session cookie", "What can carry an opaque reference to server-side login state?"],
    ["Passkey", "Which credential signs a challenge using a private key?"],
  ],
  "zookeeper": [
    ["Ephemeral node", "Which node disappears when its owning session expires?"],
    ["Sequential node", "Which node gets an ordered suffix when created?"],
    ["Watch", "What notifies a client of a relevant change?"],
  ],
  "consistent-hashing": [
    ["Hash ring", "What places keys and servers in a circular space?"],
    ["Virtual nodes", "What lets one server own multiple positions on the ring?"],
    ["Successor", "Which node owns a key under the first-clockwise rule?"],
  ],
  "distributed-unique-id-generation": [
    ["Timestamp", "Which field provides approximate time ordering in a Snowflake-style ID?"],
    ["Worker ID", "Which field distinguishes generators working in the same millisecond?"],
    ["Sequence", "Which field distinguishes IDs from one worker in the same time tick?"],
  ],
  "database-scaling": [
    ["Read replica", "What can serve queries away from the primary?"],
    ["Sharding", "What distributes different rows across independent database servers?"],
    ["Vertical scaling", "What increases CPU or memory on one database machine?"],
  ],
  "high-availability-and-fault-tolerance": [
    ["Failover", "What switches traffic to a standby after a failure?"],
    ["Redundancy", "What provides spare components before anything breaks?"],
    ["Single point of failure", "What do you call a component whose loss alone takes down the whole service?"],
  ],
  "multi-region-architecture": [
    ["Active-active", "Which layout serves live traffic from multiple regions simultaneously?"],
    ["Active-passive", "Which layout keeps a standby region for failover?"],
    ["Replication lag", "What can cause a second region to return an older value?"],
  ],
  "disaster-recovery-rpo-rto": [
    ["RPO", "Which objective limits tolerable data loss in time?"],
    ["RTO", "Which objective limits how long service restoration may take?"],
    ["Recovery drill", "What tests whether a team can meet both objectives?"],
  ],
  "fan-out-read-vs-write": [
    ["Fan-out on write", "Which approach fills follower inboxes when the author posts?"],
    ["Fan-out on read", "Which approach merges posts when a viewer opens the feed?"],
    ["Hybrid fan-out", "Which approach can handle celebrity posts differently from ordinary posts?"],
  ],
  "deployment-strategies": [
    ["Rolling", "Which deployment replaces instances in batches?"],
    ["Blue-green", "Which deployment switches traffic between two complete environments?"],
    ["Canary", "Which deployment tests a release on a small traffic sample first?"],
  ],
  "horizontal-vertical-auto-scaling": [
    ["Horizontal scaling", "What adds more instances to a fleet?"],
    ["Vertical scaling", "What gives an existing instance more memory?"],
    ["Autoscaling", "What changes capacity automatically in response to a policy?"],
  ],
  "health-checks": [
    ["Startup probe", "What gives slow initialization time before other probes begin?"],
    ["Readiness probe", "What decides whether an instance should receive traffic?"],
    ["Liveness probe", "What can trigger a restart when a running process is stuck?"],
  ],
  "service-discovery": [
    ["Registry", "What maintains the list of available service instances?"],
    ["Heartbeat", "What periodically signals that an instance is still alive?"],
    ["Client-side discovery", "Which approach lets the caller select a destination from a list of instances?"],
  ],
  "load-balancing": [
    ["Round robin", "Which policy rotates through servers in order?"],
    ["Least connections", "Which policy favors the server with the fewest open connections?"],
    ["Weighted routing", "Which policy can give a larger server a preset higher share?"],
  ],
  "load-balancing-l4-vs-l7": [
    ["Layer 4", "Which layer routes by transport information without parsing HTTP?"],
    ["Layer 7", "Which layer can route requests according to their URL path?"],
    ["Both", "Which layers can distribute traffic across multiple servers?"],
  ],
  "backpressure-and-load-shedding": [
    ["Backpressure", "What tells an upstream producer to slow down?"],
    ["Load shedding", "What deliberately rejects excess requests during overload?"],
    ["Bounded queue", "What caps the number of items waiting for service?"],
  ],
  "rate-limiters": [
    ["Fixed window", "Which limiter resets the full counter at a time boundary?"],
    ["Sliding log", "Which limiter tracks timestamps of requests in a moving interval?"],
    ["Token bucket", "Which limiter stores replenished credits that allow short bursts?"],
  ],
  "retries-backoff-jitter": [
    ["Retry", "What sends a request again after a transient failure?"],
    ["Exponential backoff", "What can double the delay after each failure?"],
    ["Jitter", "What randomizes delays so clients avoid retrying together?"],
  ],
  "circuit-breaker": [
    ["Closed", "Which state normally lets requests pass?"],
    ["Open", "Which state immediately blocks calls to a failing dependency?"],
    ["Half-open", "Which state admits limited trial requests to test recovery?"],
  ],
  "caching-fundamentals": [
    ["Cache hit", "What happens when a usable entry is already in the cache?"],
    ["Cache miss", "What happens when the requested key is absent?"],
    ["TTL", "What specifies how long a cached entry may live?"],
  ],
  "thundering-herd": [
    ["Request coalescing", "What combines concurrent misses for one key into a single fetch?"],
    ["TTL jitter", "What spreads expiration times across many keys?"],
    ["Stale-while-revalidate", "What serves an old value during a background refresh?"],
  ],
  "observability-and-distributed-tracing": [
    ["Metric", "Which signal tracks a numerical trend over time?"],
    ["Log", "Which signal records a discrete event with details?"],
    ["Trace", "Which signal links spans across services for a single request?"],
  ],
  "latency-percentiles": [
    ["p50", "Which percentile is the median?"],
    ["p95", "Which percentile marks the cutoff for roughly the slowest five percent?"],
    ["p99", "Which percentile marks the cutoff for roughly the slowest one percent?"],
  ],
  "websockets": [
    ["Opening handshake", "What establishes a WebSocket connection before data frames flow?"],
    ["Ping", "Which control frame can probe whether a peer is responsive?"],
    ["Pong", "Which control frame answers a ping?"],
  ],
  "async-transaction-confirmation": [
    ["Pending", "Which state means the final outcome is still unknown?"],
    ["Webhook", "How can a provider push a later confirmation to your server?"],
    ["Polling", "How can a client repeatedly request the latest transaction status?"],
  ],
  "scheduler-internals": [
    ["Trigger", "What determines when a scheduled job becomes due?"],
    ["Worker", "What runs the job after dispatch?"],
    ["Lease", "What gives one worker temporary ownership of a job?"],
  ],
  "monolith-vs-microservices": [
    ["Monolith", "Which architecture deploys the application as one unit?"],
    ["Microservices", "Which architecture splits capabilities into independently deployed services?"],
    ["Both", "Which architectures can organize code around business domains?"],
  ],
  "message-queue-vs-pubsub": [
    ["Work queue", "Which pattern distributes jobs among competing workers?"],
    ["Publish-subscribe", "Which pattern gives each independent subscription a copy of an event?"],
    ["Acknowledgement", "What tells a broker that a delivery was processed?"],
  ],
  "outbox-inbox": [
    ["Outbox", "What stores an outgoing event alongside a business change in one transaction?"],
    ["Relay", "What forwards stored outgoing events to the broker?"],
    ["Inbox", "What records received message IDs to detect duplicates?"],
  ],
  "saga-pattern": [
    ["Compensation", "What business action offsets an earlier successful step?"],
    ["Orchestration", "Which approach uses a central coordinator to direct steps?"],
    ["Choreography", "Which approach lets services react to one another’s events?"],
  ],
  "distributed-transactions": [
    ["Prepare", "In two-phase commit, when do participants vote on whether they can commit?"],
    ["Commit", "Which decision makes the transaction permanent after all participants agree?"],
    ["Abort", "Which decision follows a participant voting no?"],
  ],
  "idempotency": [
    ["Idempotency key", "What lets a server recognize a retry of the same operation?"],
    ["Stored result", "What can a server replay without repeating the operation?"],
    ["Unique constraint", "What database rule can prevent two records with the same operation ID?"],
  ],
  "cap-theorem": [
    ["Consistency", "Which CAP property requires reads to reflect the latest completed write in a single logical order?"],
    ["Availability", "Which property requires a response from every non-failing node receiving a request?"],
    ["Partition tolerance", "Which property accounts for communication loss between groups of nodes?"],
  ],
  "database-indexing": [
    ["B-tree", "Which ordered structure supports efficient range scans?"],
    ["Hash index", "Which structure uses buckets for equality lookups?"],
    ["Covering index", "What do you call an index containing all the fields a query needs?"],
  ],
  "bloom-filters": [
    ["Definitely absent", "What can a standard Bloom filter conclude if a required bit is zero?"],
    ["Possibly present", "What can it conclude when all required bits are set?"],
    ["False positive", "What is a positive result for an item that was never inserted?"],
  ],
  "search-inverted-index": [
    ["Tokenizer", "What splits text into searchable units?"],
    ["Postings list", "What holds the document IDs for one term?"],
    ["Intersection", "What set operation finds documents containing both terms?"],
  ],
  "contention-and-locking": [
    ["Optimistic locking", "Which approach checks a version when saving a change?"],
    ["Pessimistic locking", "Which approach can lock a row before modifying it?"],
    ["Contention", "What occurs when several operations compete for the same resource?"],
  ],
  "dns": [
    ["Recursive resolver", "Who follows referrals on behalf of a client?"],
    ["Authoritative server", "Who publishes the definitive records for a zone?"],
    ["TTL", "What limits how long a DNS answer may be cached?"],
  ],
  "cdn": [
    ["Edge server", "Who can serve cached files near a visitor?"],
    ["Origin", "Where does the CDN ultimately fetch uncached content?"],
    ["Purge", "Which operation removes cached content before normal expiry?"],
  ],
  "api-gateway-and-api-styles": [
    ["REST", "Which style commonly exposes resources through HTTP methods?"],
    ["GraphQL", "Which query language lets clients select fields from a typed schema?"],
    ["gRPC", "Which RPC framework commonly uses Protocol Buffers for service contracts?"],
  ],
  "consistency-and-quorums": [
    ["N", "In quorum notation, what denotes the replication factor?"],
    ["W", "Which symbol counts the acknowledgements required for a write?"],
    ["R", "Which symbol counts the replica responses required for a read?"],
  ],
  "distributed-locks": [
    ["Lease", "What expires automatically if a lock holder stops renewing?"],
    ["Fencing token", "What increasing number lets a resource reject a stale owner’s writes?"],
    ["Owner token", "What unique value can be checked before releasing a lock?"],
  ],
  "real-time-updates": [
    ["Polling", "What periodically asks for updates even when nothing changed?"],
    ["Server-sent events", "What uses a one-way HTTP event stream to the browser?"],
    ["WebSocket", "What provides a persistent channel for messages in both directions?"],
  ],
  "batch-vs-stream-processing": [
    ["Batch processing", "Which approach runs over a bounded collection of records?"],
    ["Stream processing", "Which approach continuously handles an unbounded event flow?"],
    ["Window", "What groups stream events into intervals for aggregation?"],
  ],
  "kafka-delivery-guarantees": [
    ["At most once", "Which guarantee permits loss but rules out duplicate delivery?"],
    ["At least once", "Which guarantee allows redelivery to avoid missing records?"],
    ["Exactly once", "Which semantics aim for one committed effect per input within the transactional boundary?"],
  ],
  "event-sourcing-cqrs": [
    ["Event sourcing", "Which pattern records state changes as the source of truth?"],
    ["CQRS", "Which pattern separates write and read models?"],
    ["Projection", "What builds a queryable view from events?"],
  ],
  "raft-leader-election": [
    ["Follower", "Which role normally receives heartbeats from a leader?"],
    ["Candidate", "Which role asks other servers for votes?"],
    ["Leader", "Which role sends regular heartbeats after winning an election?"],
  ],
  "proximity-search": [
    ["Geohash", "What encodes a geographic cell as a string with spatial prefixes?"],
    ["Neighbor search", "What avoids missing nearby points across a cell boundary?"],
    ["Distance filter", "What removes candidates outside the requested radius after cell lookup?"],
  ],
  "back-of-envelope-estimation": [
    ["Average requests per second", "What do daily requests divided by 86,400 estimate?"],
    ["Peak requests per second", "What can you estimate by multiplying average traffic by a burst factor?"],
    ["Daily storage growth", "What do daily writes times bytes per write estimate before replication?"],
  ],
  "clock-synchronization": [
    ["Clock offset", "What measures the difference between two clocks at one instant?"],
    ["Clock drift", "What causes clocks running at different rates to diverge?"],
    ["NTP", "Which protocol synchronizes clocks over a network?"],
  ],
  "gossip-heartbeats-clocks": [
    ["Gossip", "Which approach spreads updates through repeated exchanges with selected peers?"],
    ["Heartbeat", "What periodic signal helps peers suspect a failure when it stops?"],
    ["Logical clock", "What tracks event ordering without relying on wall time?"],
  ],
  "java-program-execution": [
    ["javac", "What compiles Java source into class files?"],
    ["Class loader", "What brings class definitions into the JVM?"],
    ["JIT compiler", "What turns frequently executed bytecode into native machine code at runtime?"],
  ],
  "java-hot-reload": [
    ["HotSwap", "What can replace a method body in a running JVM during debugging?"],
    ["Class loader restart", "What can reload application classes by replacing the loader that defined them?"],
    ["Full process restart", "Which approach starts a fresh JVM?"],
  ],
  "java-memory-management": [
    ["Heap", "Where do ordinary Java objects logically live?"],
    ["Thread stack", "What holds a thread’s active method frames?"],
    ["Metaspace", "Where does HotSpot store most class metadata?"],
  ],
  "garbage-collection": [
    ["GC root", "What is a starting point for tracing reachable objects?"],
    ["Marking", "What phase identifies live objects by following references?"],
    ["Compaction", "What moves surviving objects together to reduce fragmentation?"],
  ],
  "java-hashmap": [
    ["hashCode()", "Which method supplies the hash used to select a bucket?"],
    ["equals()", "Which method checks logical equality between distinct keys with the same hash?"],
    ["Resize", "What expands the bucket array after the map grows past its threshold?"],
  ],
  "java-serialization": [
    ["Serializable", "Which marker interface opts a class into Java object serialization?"],
    ["transient", "Which modifier omits a field from default serialization?"],
    ["serialVersionUID", "Which identifier helps check class compatibility during deserialization?"],
  ],
  "java-multithreading": [
    ["Thread", "Which Java class represents a thread of execution?"],
    ["Runnable", "Which interface describes a task with a run method and no return value?"],
    ["ExecutorService", "Which interface supports submitting tasks and managing executor shutdown?"],
  ],
  "java-threads": [
    ["start()", "Which call schedules a new Java thread to execute its task?"],
    ["run()", "Which method contains the task body of a Runnable?"],
    ["join()", "Which call waits for another thread to finish?"],
  ],
  "java-thread-coordination": [
    ["wait()", "Which Object method releases the monitor while waiting for a signal?"],
    ["notify()", "Which method wakes one arbitrary waiter on the monitor?"],
    ["notifyAll()", "Which method wakes every waiter on the monitor?"],
  ],
  "java-thread-pools": [
    ["Core pool size", "Which setting determines the initial worker threshold before tasks normally queue?"],
    ["Work queue", "What holds submitted tasks until workers can take them?"],
    ["Rejection handler", "What handles new tasks when a bounded executor is saturated?"],
  ],
  "java-completable-future": [
    ["thenApply", "Which method transforms a successful result into a plain value?"],
    ["thenCompose", "Which method chains another asynchronous stage without nesting?"],
    ["thenCombine", "Which method merges results from two successful stages?"],
  ],
  "java-fork-join": [
    ["fork()", "Which method schedules a subtask for asynchronous execution?"],
    ["join()", "Which method waits for a subtask and returns its result?"],
    ["Work stealing", "What lets an idle worker take pending tasks from another worker?"],
  ],
  "java-virtual-threads": [
    ["Virtual thread", "Which lightweight thread is scheduled by the JVM onto platform threads?"],
    ["Carrier thread", "What runs a mounted virtual thread on the operating system?"],
    ["Unmounting", "What frees a carrier when a virtual thread parks during supported blocking operations?"],
  ],
  "java-synchronized": [
    ["Instance monitor", "What does a synchronized instance method lock?"],
    ["Class monitor", "What does a static synchronized method lock?"],
    ["Reentrancy", "What allows a thread to enter a monitor it already owns?"],
  ],
  "java-locks": [
    ["lock()", "Which call acquires a lock and waits if necessary without a timeout?"],
    ["tryLock()", "Which no-argument call reports immediately whether acquisition succeeded?"],
    ["unlock()", "Which method should a lock holder call in a finally block to release ownership?"],
  ],
  "java-atomics": [
    ["get()", "Which AtomicInteger method reads the current value without changing it?"],
    ["compareAndSet", "Which operation updates only if the current value matches an expected value?"],
    ["incrementAndGet", "Which operation adds one and returns the new value atomically?"],
  ],
  "java-concurrent-collections": [
    ["ConcurrentHashMap", "Which collection supports concurrent key-based updates such as computeIfAbsent?"],
    ["CopyOnWriteArrayList", "Which list copies its backing array on updates so iterators see a snapshot?"],
    ["BlockingQueue", "Which interface lets a consumer wait in take until an item arrives?"],
  ],
  "java-deadlock": [
    ["Deadlock", "What happens when two threads each wait forever for a lock held by the other?"],
    ["Livelock", "What happens when threads keep reacting to each other without making progress?"],
    ["Starvation", "What happens when one thread is repeatedly denied resources while others advance?"],
  ],
  "java-threadlocal": [
    ["get()", "Which ThreadLocal call retrieves the current thread’s value?"],
    ["set(value)", "Which call assigns a value for the current thread?"],
    ["remove()", "Which call clears the current thread’s entry before a worker is reused?"],
  ],
  "java-concurrency": [
    ["Race condition", "What can make a result depend on the timing of interleaved operations?"],
    ["Mutual exclusion", "What ensures a single thread enters a critical section at a time?"],
    ["Visibility", "What property concerns whether one thread sees another thread’s writes?"],
  ],
  "java-memory-model": [
    ["Happens-before", "Which ordering relation establishes visibility guarantees between actions?"],
    ["volatile", "Which field modifier provides visibility across threads without making increment atomic?"],
    ["synchronized", "Which keyword adds mutual exclusion around a block using a monitor?"],
  ],
  "spring-request-lifecycle": [
    ["DispatcherServlet", "What receives a Spring MVC request and coordinates dispatch?"],
    ["HandlerMapping", "What finds the handler for the incoming route?"],
    ["HttpMessageConverter", "What can turn a response body object into JSON?"],
  ],
  "tomcat-threading": [
    ["Acceptor", "What accepts new connections in a Tomcat NIO connector?"],
    ["Poller", "What monitors sockets for I/O readiness?"],
    ["Worker thread", "What usually runs the synchronous servlet request handler?"],
  ],
  "spring-execution-contexts": [
    ["Request thread", "What normally executes a synchronous controller method?"],
    ["Async executor", "What runs tasks submitted through a configured Spring Async proxy?"],
    ["Scheduler", "What arranges recurring execution at configured times?"],
  ],
  "jpa-hibernate-stack": [
    ["JPA", "Which specification defines Java persistence interfaces and annotations?"],
    ["Hibernate", "Which ORM provider implements the persistence specification?"],
    ["JDBC", "Which standard API lets Java code send SQL through database drivers?"],
  ],
  "derived-query-methods": [
    ["findBy", "Which prefix commonly retrieves matching entities?"],
    ["countBy", "Which prefix returns the number of matching entities?"],
    ["existsBy", "Which prefix checks whether a match exists?"],
  ],
  "sql-injection": [
    ["Bound parameter", "What passes an input value separately from the SQL structure?"],
    ["Allowlist", "What restricts a dynamic sort column to known identifiers?"],
    ["Least privilege", "What limits the database permissions available to the application?"],
  ],
  "mfa": [
    ["Knowledge", "Which factor category includes a password?"],
    ["Possession", "Which factor category includes a hardware security key?"],
    ["Inherence", "Which factor category includes a fingerprint?"],
  ],
  "totp": [
    ["Shared secret", "What long-lived value do the authenticator and verifier both hold?"],
    ["Time step", "What divides time into intervals for generating codes?"],
    ["Validation window", "What controls how many neighboring intervals a verifier accepts?"],
  ],
  "passkeys": [
    ["Private key", "Which key signs a challenge inside an authenticator?"],
    ["Public key", "Which key does the relying party use to verify the signature?"],
    ["Challenge", "What fresh value does the server issue for a sign-in attempt?"],
  ],
  "dev-random": [
    ["Entropy source", "What supplies unpredictable input to the system random generator?"],
    ["Kernel random generator", "What expands internal state into random bytes for applications?"],
    ["getrandom()", "Which Linux system call returns random bytes without opening a device file?"],
  ],
  "qr-codes": [
    ["Finder patterns", "Which large corner markings help a scanner locate a QR code?"],
    ["Timing patterns", "Which alternating markings help determine grid spacing?"],
    ["Error correction", "What lets a scanner recover data despite some damaged modules?"],
  ],
  "zip-file-format": [
    ["Local file header", "What appears immediately before an entry’s file data?"],
    ["Central directory", "What lists entries and the offsets of their local headers?"],
    ["End of central directory", "What record near the end helps a reader find the archive index?"],
  ],
  "data-cloning-reflinks": [
    ["Reflink", "What creates a separate file that initially shares data blocks?"],
    ["Copy-on-write", "What allocates private storage when a shared block changes?"],
    ["Hard link", "What gives the same underlying file a second name?"],
  ],
  "solid-principles": [
    ["Single responsibility", "Which principle asks for one reason for a module to change?"],
    ["Open-closed", "Which principle encourages extension without modifying existing behavior?"],
    ["Dependency inversion", "Which principle tells high-level policy to depend on abstractions?"],
  ],
  "progressive-web-apps": [
    ["Web app manifest", "What describes the installed app’s name, icons and launch URL?"],
    ["Service worker", "What can intercept requests and return an offline response?"],
    ["Cache Storage", "Which browser API stores request and response pairs for later use?"],
  ],
  "how-gps-works": [
    ["Pseudorange", "What distance estimate includes receiver clock error?"],
    ["Fourth satellite", "What extra observation normally lets a 3D receiver solve for its clock bias?"],
    ["Satellite geometry", "What explains why widely spread satellites can improve positioning accuracy?"],
  ],
  "exception-handlers": [
    ["@ExceptionHandler", "Which annotation maps a method to particular exceptions?"],
    ["@RestControllerAdvice", "Which annotation shares response-body exception handlers across controllers?"],
    ["ResponseEntity", "Which return type can explicitly set the status, headers and response body?"],
  ],
};
