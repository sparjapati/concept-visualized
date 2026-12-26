# Concepts to be added

Ideas for future pages, one line each. When a page is built and published, remove its line in the same commit.
Format: `- **Title**: what it should explain (suggested track/area, if known)`.

Work from top to bottom in priority order. Entries beginning with “Extend” in the description belong in an existing lesson.

## Core HLD topics
- **Horizontal Scaling, Vertical Scaling and Auto Scaling**: Compare scaling up and out, then simulate reactive and predictive scaling, cooldowns and startup lag.
- **Service Discovery**: Compare client-side and server-side discovery, registry heartbeats and stale endpoints in Eureka and Consul.
- **Backpressure and Load Shedding**: Show how bounded queues, admission control and slow consumers affect throughput and latency.
- **Multi-Region Architecture**: Route traffic across regions and examine replication lag, data locality and regional failover.
- **Disaster Recovery — RPO and RTO**: Choose recovery point and time objectives (RPO and RTO), then compare restores, pilot light, warm standby and failover drills.
- **LSM Trees vs B+ Trees**: Trace reads and writes through pages, memtables, SSTables and compaction to compare amplification.
- **Fan-out on Read vs Write**: Compare timeline assembly, precomputed feeds and hybrid strategies for celebrity accounts.
- **Batch vs Stream Processing**: Compare Spark and Flink workloads using event time, windows, watermarks, late events and checkpoints.
- **Observability and Distributed Tracing**: Follow a request across services with OpenTelemetry, metrics, logs, spans and alerts.
- **Authorization — RBAC vs ABAC vs ACL**: Compare RBAC, ABAC and access control lists using resource permissions and policy evaluation.
- **Distributed File Systems**: Trace chunk placement, metadata lookups, replication and recovery in GFS and HDFS, including when to use erasure coding.
- **TCP vs UDP**: Compare connection setup, ordering, retransmission, congestion control and packet loss.

## System design case studies — beginner
- **URL shortener**: Design short codes, redirect caching, expiry and analytics.
- **Pastebin**: Handle text storage, share links, expiration and popular pastes.
- **Rate limiter service**: Enforce per-tenant quotas across gateways during bursts and store failures.
- **Notification service**: Route email, SMS and push notifications with preferences, retries and deduplication.
- **Distributed cache**: Design key placement, eviction, replication and recovery after node loss.
- **File upload service**: Support resumable multipart uploads, checksums, finalization and abandoned upload cleanup.

## System design case studies — intermediate
- **WhatsApp**: Deliver ordered messages across devices with offline queues, receipts and group chats.
- **Instagram**: Handle photo uploads, image variants, feed generation and CDN delivery.
- **Twitter / X news feed**: Compare push and pull timelines under skewed follower counts.
- **YouTube**: Design video ingestion, transcoding, adaptive playback and edge caching.
- **Dropbox / Google Drive**: Synchronize file versions across devices with chunk deduplication and conflict handling.
- **Uber**: Match nearby drivers using location streams, spatial indexes and trip state.
- **BookMyShow**: Coordinate temporary seat holds, payment timeouts and concurrent bookings.
- **Web crawler**: Schedule a crawl frontier with politeness limits, deduplication and recrawling.
- **Search autocomplete**: Serve ranked prefix suggestions with fresh popularity signals and low latency.
- **Distributed job scheduler**: Assign jobs to workers and recover missed or duplicate executions.

## System design case studies — advanced
- **Google Docs**: Synchronize concurrent edits, cursors, offline changes and document history.
- **Payment system**: Coordinate payment attempts, provider callbacks, retries and reconciliation.
- **Digital wallet**: Maintain a double-entry ledger with holds, transfers and balance checks.
- **Stock exchange**: Sequence orders, match by price and time, and replay market events.
- **Flash sale system**: Control admission and reserve scarce inventory without overselling.
- **Amazon e-commerce platform**: Connect catalog, cart, checkout, inventory, payment and fulfillment.
- **Distributed key-value store**: Design partitioning, replication, consistency settings and replica repair.
- **Metrics monitoring system**: Ingest high-cardinality time series, aggregate queries and evaluate alerts.
- **Real-time leaderboard**: Maintain ranks, ties, top players and seasonal resets across shards.
- **Recommendation system**: Combine offline training, candidate retrieval, online ranking and feedback.

## Architecture and production reliability
- **Synchronous vs asynchronous communication**: Compare blocking and non-blocking execution, request-response, callbacks and queued work.
- **Stateless vs stateful architecture**: Compare sticky sessions, externalized state and instance replacement.
- **Timeouts and deadline propagation**: Allocate request budgets across dependencies and cancel unnecessary downstream work.
- **Cascading failures**: Simulate retry storms, resource exhaustion and failure propagation across dependencies.
- **Bulkhead pattern**: Isolate worker pools, connections and tenant capacity to contain failures.
- **Graceful degradation**: Prioritize critical traffic and choose fallbacks when dependencies fail.
- **Health checks**: Distinguish startup, readiness and liveness probes and show how misconfiguration amplifies outages.
- **Capacity planning**: Extend Back-of-the-envelope Estimation with growth forecasts, peak demand, saturation and spare capacity.
- **SLIs, SLOs, SLAs and error budgets**: Extend Back-of-the-envelope Estimation with burn-rate alerts and release decisions.
- **Deployment strategies**: Compare rolling, blue-green and canary releases, rollback and mixed-version compatibility.
- **Event-driven architecture**: Compare event notifications, event-carried state, choreography and orchestration.
- **Distributed task scheduling**: Extend Scheduler Internals with worker leases, coordination, retries and missed runs.
- **API versioning**: Extend API Gateway and API Styles with compatibility rules, consumer migration and deprecation.
- **Schema evolution**: Compare Avro and Protobuf changes, schema registries and reader/writer compatibility.
- **Service mesh**: Trace sidecar traffic, control and data planes, mTLS and routing policies.
- **Backend for frontend (BFF)**: Extend API Gateway and API Styles with client-specific aggregation and partial responses.
- **Domain-driven design**: Use bounded contexts, aggregates and invariants to choose service boundaries.
- **Strangler fig pattern**: Migrate a monolith incrementally using request routing, data ownership changes and rollback.
- **Serverless architecture**: Compare cold starts, concurrency limits, execution duration and cost under bursty traffic.
- **Feature flags**: Design gradual rollout, stable cohorts, experiments and kill switches.
- **Chaos engineering**: Define steady state, inject bounded failures and verify recovery.
- **Cost optimization**: Model compute, storage, bandwidth and cost per successful request.
- **Data integrity and reconciliation**: Detect divergence using audit trails and design repeatable repair jobs.

## Data modeling and storage
- **Data modeling for scale**: Choose normalization, denormalization and access-pattern-driven schemas.
- **Hot keys and hot partitions**: Extend Database Scaling with skew detection, salting, adaptive partitioning and celebrity traffic.
- **Database connection pooling**: Size pools, handle exhaustion and timeouts, and compare application pools with PgBouncer.
- **Database migration**: Coordinate online schema changes, dual writes, backfills, validation and cutover.
- **Multi-tenancy**: Compare shared tables, separate schemas and per-tenant databases for isolation and cost.
- **OLTP vs OLAP**: Compare transactional and analytical access patterns, row stores and column stores.
- **Time-series databases**: Design time partitions, compression, retention and downsampling.
- **Data archival and retention**: Move data through hot, warm and cold storage using TTLs and lifecycle rules.
- **Data warehouses vs data lakes**: Compare ETL, ELT, lakehouses and schema enforcement.
- **Graph databases**: Model relationships and explore traversal costs and graph partitioning.
- **Vector databases**: Compare embedding similarity, approximate nearest-neighbor search and HNSW recall trade-offs.

## Networking and security
- **TLS handshake and mTLS**: Extend Protocol Termination with certificates, trust chains, mutual authentication and session resumption.
- **OAuth 2.0 vs OpenID Connect**: Extend Authentication with authorization code flows, PKCE, access tokens, ID tokens and refresh tokens.
- **Sessions vs JWTs**: Extend Authentication with revocation, expiry, token storage and scaling trade-offs.
- **DDoS protection and web application firewalls**: Compare edge filtering, traffic absorption and origin isolation.
- **Encryption at rest vs in transit**: Explain envelope encryption, key management and rotation across services and storage.
- **NAT and private networking**: Trace packets through public and private subnets, address translation and NAT gateways.
- **Anycast vs unicast**: Extend CDN with global routing, route changes and regional outages.
- **OSI vs TCP/IP**: Follow encapsulation and decapsulation across layers on a request journey.
- **Zero trust architecture**: Apply service identity, least privilege and continuous policy checks.

## Distributed algorithms and data structures
- **CRDTs**: Extend CAP Theorem with mergeable counters, sets and concurrent edits.
- **Vector clocks**: Extend Gossip, Heartbeats and Logical Clocks with concurrent version detection and reconciliation.
- **Merkle trees**: Locate divergent replica ranges and synchronize only changed data.
- **HyperLogLog**: Estimate unique visitors and explore memory, mergeability and error.
- **Count-Min Sketch**: Estimate event frequencies under collisions and limited memory.
- **Top-K and heavy hitters**: Track trending hashtags or products using exact and approximate approaches.
- **Erasure coding**: Compare storage overhead, reconstruction cost and failure tolerance with replication.
- **Operational transformation**: Transform concurrent document edits and compare convergence with CRDTs.
- **Rendezvous hashing**: Extend Consistent Hashing with node scoring and key movement during membership changes.
- **Reservoir sampling**: Select an unbiased fixed-size sample from a stream of unknown length.
- **Leaky bucket vs token bucket**: Extend Rate Limiters with a side-by-side burst and traffic-shaping simulation.
- **Geohash vs quadtree vs S2**: Extend Proximity Search with boundary cases, cell resolution and query costs.
