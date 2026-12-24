/** Text and data for the API gateway and API styles page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

const Bad = ({ children }: { children: React.ReactNode }) => <span className="text-flow-failure">{children}</span>;
const Good = ({ children }: { children: React.ReactNode }) => <span className="text-flow-success">{children}</span>;
const Meh = ({ children }: { children: React.ReactNode }) => <span className="text-flow-side">{children}</span>;

export const FRONT_DESK_ANALOGY: AnalogyItem[] = [
  {
    analogy: "An office building where every visitor walks the corridors and knocks on each department’s door themselves",
    stands_for: "clients calling every microservice directly: they must know the internal layout (service hostnames)",
  },
  {
    analogy: "…and every department checks the visitor’s ID badge and counts their visits on its own clipboard",
    stands_for: "each service re-implementing JWT validation and rate limiting, each with its own rules and bugs",
  },
  {
    analogy: "A front desk in the lobby that checks the badge once and turns away anyone without one or anyone back for the tenth time today",
    stands_for: "the API gateway: authentication and rate limiting at the edge, before any service does work",
  },
  {
    analogy: "The front desk then sends the visitor to the right floor",
    stands_for: "gateway routing: one public address, mapped by path or host to internal services",
  },
  {
    analogy: "Better still, a personal assistant takes your one request (“everything about my order”), visits four departments, and hands you one folder with just the pages you need",
    stands_for: "aggregation by a BFF: one client round trip, fan-out inside the data centre, a response trimmed to the screen",
  },
  {
    analogy: "Separate assistants for walk-in customers and for business partners, because they ask for very different folders",
    stands_for: "one BFF per client experience (mobile, web, partner API), each owned by the team that builds that client",
  },
  {
    analogy: "If the front desk is closed, nobody gets in, however healthy the departments are",
    stands_for: "the gateway as a single point of failure: it must be replicated and scaled like any critical service",
  },
];

export const DIRECT_PROBLEMS: DataTableRow[] = [
  row("trips", "Round trips", "One per service, and sequential when a call needs an id from an earlier one: on a 100 ms mobile link that is the whole latency budget"),
  row("cross", "Cross-cutting code", "Every public service re-implements TLS, CORS, JWT validation, rate limiting and logging, each slightly differently"),
  row("topology", "Exposed topology", "Clients hard-code service hostnames; splitting or merging a service breaks shipped mobile apps you can’t force-update"),
  row("surface", "Attack surface", "Every service is reachable from the internet and needs hardening"),
  row("protocol", "Protocol lock-in", "Services must speak a client-friendly protocol (HTTP/JSON); internal gRPC can’t be exposed to a browser as is"),
];

export const GATEWAY_JOBS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Routing",
    body: "One public host; path, host, header or method rules map each request to an internal service (/api/orders/** → orders). Clients stop knowing the topology.",
  },
  {
    title: "Authentication",
    body: "Validates the JWT (signature against the issuer’s published keys, expiry, audience) once, rejects with 401, and forwards the identity to the service in a header or the token itself.",
  },
  {
    title: "Rate limiting and quotas",
    body: "Per API key, user or IP; answers 429 with Retry-After before a backend connection, thread or query is spent.",
  },
  {
    title: "Aggregation",
    body: "One client request fans out to several services and comes back as one response (the BFF pattern below).",
  },
  {
    title: "Protocol translation",
    body: "JSON over HTTP outside, gRPC inside (Envoy’s gRPC-JSON transcoder, Kong’s grpc-gateway plugin), or gRPC-Web for browsers.",
  },
  {
    title: "TLS, CORS, caching, observability",
    body: "Terminates TLS, answers CORS preflights, caches GET responses, and emits one access log, metric and trace span per request at a single choke point.",
  },
];

export const BFF_STEPS: FlowStep[] = [
  { label: "Phone", detail: "1 request", tone: "neutral" },
  { label: "Gateway", detail: "auth · limit", tone: "side" },
  { label: "Mobile BFF", detail: "fan-out, trim", tone: "primary" },
  { label: "4 services", detail: "2 waves, ~2 ms each", tone: "success" },
];

export const GATEWAY_COSTS: DataTableRow[] = [
  row("hop", "An extra hop", "A few ms per request inside one region; it only pays off when it removes client round trips (aggregation) or repeated work (auth, caching)"),
  row("spof", "A single point of failure", "Run several stateless replicas across zones behind an L4 load balancer; keep shared state (rate-limit counters) in a store that degrades gracefully if it is slow"),
  row("bottleneck", "A shared bottleneck", "Every team’s routes in one config: changes queue behind one team, and one bad route or plugin can break every API. Use config-as-code, per-team route ownership, and canary the gateway itself"),
  row("logic", "Business logic creep", "“Just one transformation” grows into pricing rules in the gateway. Keep it to cross-cutting policy; per-screen composition belongs in a BFF, business rules in services"),
  row("fanout", "Fan-out failure", "An aggregate is as slow as its slowest call and fails when one call fails, unless each call has a timeout, a circuit breaker and a fallback (show the screen without the ETA)"),
  row("timeouts", "Hard timeouts", "Managed gateways cap request time (AWS API Gateway: 29 s default for REST APIs, 30 s fixed for HTTP APIs), so long work must become async (202 + status URL or a webhook)"),
];

export const VS_ROWS: DataTableRow[] = [
  row("job", "Main job", "Hide and protect servers: TLS, compression, static files", "Spread connections or requests over healthy instances", "Policy per API consumer: auth, quotas, keys, aggregation, translation", "Service-to-service traffic: mTLS identity, retries, timeouts, telemetry"),
  row("dir", "Traffic", "North-south (into the system)", "Either", "North-south", "East-west (between services)"),
  row("knows", "Knows about", "Hosts and paths", "Backend health and load", "Consumers, API keys, plans, routes, schemas", "Workload identities and the service graph"),
  row("where", "Where it runs", "At the edge", "In front of each pool", "At the edge, one logical gateway", "A sidecar or per-node proxy next to every service"),
  row("eg", "Typical products", "NGINX, HAProxy", "AWS ALB/NLB, Envoy", "Kong, AWS API Gateway, Apigee, Spring Cloud Gateway", "Istio, Linkerd"),
];

export const PRODUCTS: DataTableRow[] = [
  row(
    "kong",
    "Kong Gateway",
    "Open-source gateway written in Lua on NGINX via OpenResty; behaviour comes from plugins.",
    "jwt, rate-limiting (counters local per node, in the database, or in Redis), CORS and gRPC plugins; declarative config with decK.",
  ),
  row(
    "aws",
    "AWS API Gateway",
    "Managed. Two RESTful products: REST APIs (more features) and HTTP APIs (fewer features, lower price).",
    "Only REST APIs have API keys and usage plans, per-client throttling, request validation, caching, AWS WAF and private endpoints. Integration timeout 50 ms–29 s for REST (raisable for Regional and private APIs, possibly at the cost of account throttle), 30 s fixed for HTTP APIs; 10 MB payloads; 10,000 requests/s per account per Region with a 5,000-request token-bucket burst by default.",
  ),
  row(
    "envoy",
    "Envoy / Envoy Gateway",
    "Envoy is the L7 proxy inside Istio and several other meshes; Envoy Gateway (v1.10) runs it as an API gateway configured through the Kubernetes Gateway API.",
    "JWT, OIDC, API-key and mTLS policies, rate limiting, retries, circuit breaking; Envoy filters for gRPC-Web and gRPC-JSON transcoding.",
  ),
  row(
    "nginx",
    "NGINX",
    "The reverse proxy many gateways are built on, often used as a simple gateway itself.",
    "limit_req rate limiting and routing in open source; JWT validation (auth_jwt) is an NGINX Plus (commercial) module.",
  ),
  row(
    "scg",
    "Spring Cloud Gateway",
    "A gateway you write as a Spring Boot app: Server WebFlux or Server Web MVC variants (5.1 is the current release).",
    "Routes and filters in YAML or code; RequestRateLimiter with a Redis token bucket answers 429 and, by default, denies requests it can’t find a key for.",
  ),
  row(
    "apigee",
    "Apigee / Azure API Management",
    "Full API-management platforms (Google Cloud, Microsoft Azure) for APIs sold or shared with outside developers.",
    "Developer portals, API products and keys, quotas, analytics, monetisation. Azure API Management does no load balancing of its own.",
  ),
];

export const SCG_YAML = `# application.yml (Spring Cloud Gateway 4.3+ / 5.x property names)
spring:
  security:
    oauth2:
      resourceserver:
        jwt:
          issuer-uri: https://auth.example.com/   # keys come from the issuer's published JWKS
  cloud:
    gateway:
      server:
        webflux:
          routes:
            - id: orders
              uri: lb://orders                      # service discovery + client-side load balancing
              predicates:
                - Path=/api/orders/**
              filters:
                - StripPrefix=1                     # /api/orders/42 -> /orders/42
                - name: RequestRateLimiter
                  args:
                    redis-rate-limiter.replenishRate: 10   # tokens added per second
                    redis-rate-limiter.burstCapacity: 20   # bucket size
                    key-resolver: "#{@userKeyResolver}"`;

export const SCG_KOTLIN = `@Configuration
class GatewayConfig {
    // Every route needs a valid JWT; a missing or bad one is answered 401 here, never forwarded.
    @Bean
    fun security(http: ServerHttpSecurity): SecurityWebFilterChain = http {
        authorizeExchange { authorize(anyExchange, authenticated) }
        oauth2ResourceServer { jwt { } }
    }

    // Rate-limit per user (the JWT's subject), not per IP: many phones share a carrier IP.
    @Bean
    fun userKeyResolver() = KeyResolver { exchange ->
        exchange.getPrincipal<Principal>().map { it.name }
    }
}`;

export const KONG_YAML = `# kong.yaml, applied with: deck gateway sync kong.yaml
_format_version: "3.0"
services:
  - name: orders
    url: http://orders.internal:8080
    routes:
      - name: orders
        paths: ["/api/orders"]
plugins:            # global: every route
  - name: jwt       # 401 unless the request carries a JWT signed with a consumer's key
  - name: rate-limiting
    config:
      minute: 100
      policy: local # counters per Kong node; "redis" shares them across nodes`;

export const API_CHAIN: FlowStep[] = [
  { label: "SOAP", detail: "XML envelopes, one URL", tone: "neutral" },
  { label: "REST", detail: "resources + HTTP", tone: "primary" },
  { label: "GraphQL", detail: "client picks fields", tone: "side" },
  { label: "gRPC", detail: "contracts, binary, HTTP/2", tone: "success" },
];

export const SOAP_FRAGMENT = `<!-- Fragment: the body of a POST to the service's single endpoint -->
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">
  <soap:Body>
    <m:GetOrder xmlns:m="https://example.com/orders">
      <m:OrderId>42</m:OrderId>
    </m:GetOrder>
  </soap:Body>
</soap:Envelope>`;

export const REST_HTTP = `GET /orders/42 HTTP/1.1
Host: api.example.com
Authorization: Bearer eyJhbGciOiJSUzI1NiJ9...
Accept: application/json

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: private, max-age=30
ETag: "o42-v7"

{
  "id": 42,
  "status": "SHIPPED",
  "total": { "amount": 5997, "currency": "EUR" },
  "itemIds": [101, 102, 103],
  "billingAddress": { "line1": "1 Main St", "city": "Berlin", "postcode": "10115" },
  "paymentMethod": { "type": "card", "last4": "4242" },
  "createdAt": "2026-12-20T10:15:00Z",
  "updatedAt": "2026-12-22T08:01:00Z"
}`;

export const REST_METHODS: DataTableRow[] = [
  row("get", <code key="c">GET</code>, "Read a representation", <Good key="s">Yes</Good>, <Good key="i">Yes</Good>, <Good key="c2">Yes, by default</Good>),
  row("put", <code key="c">PUT</code>, "Replace the resource at this URL", <Bad key="s">No</Bad>, <Good key="i">Yes</Good>, <Bad key="c2">No</Bad>),
  row("delete", <code key="c">DELETE</code>, "Remove it", <Bad key="s">No</Bad>, <Good key="i">Yes</Good>, <Bad key="c2">No</Bad>),
  row("post", <code key="c">POST</code>, "Create a subordinate resource or run a process", <Bad key="s">No</Bad>, <Bad key="i">No: use an idempotency key</Bad>, <Meh key="c2">Only with explicit freshness and Content-Location; CDNs effectively don’t</Meh>),
  row("patch", <code key="c">PATCH</code>, "Partial update (RFC 5789)", <Bad key="s">No</Bad>, <Meh key="i">Not guaranteed</Meh>, <Bad key="c2">No</Bad>),
];

export const GRAPHQL_SDL = `type Query {
  order(id: ID!): Order
}

type Order {
  id: ID!
  status: OrderStatus!
  total: Money!
  items: [OrderItem!]!
  shipment: Shipment
  customer: User!
}

type OrderItem {
  quantity: Int!
  product: Product!   # resolved by calling the catalog service
}

type Product { id: ID!  name: String!  price: Money!  description: String  images: [String!]! }
type Money { amount: Int!  currency: String! }
type Shipment { eta: String  carrier: String  trackingUrl: String }
type User { id: ID!  name: String!  email: String  addresses: [String!]! }
enum OrderStatus { PLACED  SHIPPED  DELIVERED  CANCELLED }`;

export const GRAPHQL_QUERY = `POST /graphql HTTP/1.1
Host: api.example.com
Content-Type: application/json
Accept: application/graphql-response+json, application/json

{
  "query": "query OrderScreen($id: ID!) { order(id: $id) { status total { amount currency } customer { name } items { quantity product { name price { amount } } } shipment { eta } } }",
  "variables": { "id": "42" }
}`;

export const GRAPHQL_RESPONSE = `{
  "data": {
    "order": {
      "status": "SHIPPED",
      "total": { "amount": 5997, "currency": "EUR" },
      "customer": { "name": "Ada" },
      "items": [
        { "quantity": 1, "product": { "name": "Kettle", "price": { "amount": 2999 } } },
        { "quantity": 2, "product": { "name": "Mug", "price": { "amount": 999 } } },
        { "quantity": 1, "product": { "name": "Tea", "price": { "amount": 1000 } } }
      ],
      "shipment": { "eta": "2026-12-27" }
    }
  }
}`;

export const N_PLUS_ONE_ROWS: DataTableRow[] = [
  row("naive", "Naive resolvers", "1 call for the order, then the product resolver runs once per item: 1 + N calls to the catalog", <Bad key="n">N grows with the data: 50 items, 51 calls</Bad>),
  row("batched", "DataLoader / @BatchMapping", "Product lookups requested in the same tick are collected and sent as one batch call", <Good key="b">1 + 1 calls, whatever N is</Good>),
];

export const BATCH_KOTLIN = `@Controller
class OrderController(private val orders: OrderClient, private val catalog: CatalogClient) {

    @QueryMapping
    fun order(@Argument id: String): Order = orders.get(id)

    // Spring for GraphQL calls this once with every OrderItem in the response,
    // not once per item: the N+1 becomes a single batch call to the catalog.
    @BatchMapping
    fun product(items: List<OrderItem>): Map<OrderItem, Product> {
        val byId = catalog.batchGet(items.map { it.productId }.distinct()).associateBy { it.id }
        return items.associateWith { byId.getValue(it.productId) }
    }
}`;

export const GRAPHQL_COSTS: DataTableRow[] = [
  row("n1", "N+1 resolvers", "Each field resolves independently, so a list of N items can mean N backend calls", "Batch with DataLoader (Spring for GraphQL: @BatchMapping)"),
  row("cache", "HTTP caching", "One URL, usually POST: CDNs and browser caches can’t key on it", "GET for queries plus persisted queries (a hash in the URL); or cache per object in the client and server"),
  row("cost", "Expensive queries", "A client can nest lists inside lists and ask for millions of objects in one request", "Paginate list fields, cap depth and breadth, score query complexity, rate-limit by cost, not by request count"),
  row("errors", "Errors and status", "A response can carry data and an errors array at once; partial success is normal", "Clients must read errors even on 200; monitor resolver errors, not just HTTP status"),
  row("trusted", "Open-ended surface", "Any query the schema allows can arrive, including ones no client ships", "Trusted documents: the server only runs queries registered at build time"),
];

export const PROTO = `syntax = "proto3";

package shop.catalog.v1;

service CatalogService {
  rpc GetProduct(GetProductRequest) returns (Product);
  rpc BatchGetProducts(BatchGetProductsRequest) returns (BatchGetProductsResponse);
  rpc WatchPrice(WatchPriceRequest) returns (stream PriceUpdate);  // server streaming
}

message Product {
  string id = 1;            // the field NUMBER goes on the wire, not the name
  string name = 2;
  int64 price_minor = 3;    // money in minor units (cents), never a float
  repeated string images = 5;
  reserved 4;               // a deleted field: its number must never be reused
}

message GetProductRequest { string id = 1; }
message BatchGetProductsRequest { repeated string ids = 1; }
message BatchGetProductsResponse { repeated Product products = 1; }
message WatchPriceRequest { string id = 1; }
message PriceUpdate { string id = 1; int64 price_minor = 2; }`;

export const GRPC_KOTLIN = `val channel = ManagedChannelBuilder.forTarget("dns:///catalog.internal:443").build()
val catalog = CatalogServiceGrpcKt.CatalogServiceCoroutineStub(channel)

suspend fun productsFor(ids: List<String>): List<Product> =
    catalog
        // No deadline by default: without this, a stuck catalog holds the caller forever.
        .withDeadlineAfter(300, TimeUnit.MILLISECONDS)
        .batchGetProducts(batchGetProductsRequest { this.ids += ids })
        .productsList`;

export const GRPC_KINDS: DataTableRow[] = [
  row("unary", "Unary", "One request, one response", "GetProduct"),
  row("server", "Server streaming", "One request, a stream of responses", "Watch a price, tail a log, stream search results"),
  row("client", "Client streaming", "A stream of requests, one response", "Upload telemetry samples, then get a summary"),
  row("bidi", "Bidirectional", "Both sides stream independently over one HTTP/2 stream", "Chat, live collaboration"),
];

export const GRPC_COSTS: DataTableRow[] = [
  row("browser", "Browsers", "Browser JavaScript can’t drive raw HTTP/2 frames and trailers the way gRPC needs", "gRPC-Web through a proxy (Envoy by default); it supports unary and server streaming only. Or Connect, which serves gRPC, gRPC-Web and its own HTTP/1.1-friendly protocol without a proxy"),
  row("debug", "Debugging", "Binary payloads: curl and the browser’s network tab show bytes", "grpcurl or Postman with server reflection or the .proto files"),
  row("lb", "Load balancing", "One long-lived HTTP/2 connection carries every call, so an L4 balancer pins all of a client’s calls to one server", "Balance per request at L7 (Envoy, a mesh) or client-side"),
  row("caching", "HTTP caching", "Calls are POSTs to /package.Service/Method: no CDN caching", "Cache in the service or client"),
  row("coupling", "Contract discipline", "Clients and servers share generated code from the .proto", "Never renumber or reuse field numbers; add fields, reserve deleted ones; catch breaking changes in CI with buf breaking"),
];

export const PAGINATION_SQL = `-- Offset: page 5,000 of 20. The database still produces and throws away 99,980 rows.
SELECT id, created_at, total FROM orders
WHERE customer_id = 7
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET 99980;

-- Keyset (cursor): continue after the last row the client saw. With an index on
-- (customer_id, created_at, id) this reads 20 index entries, on page 1 or page 5,000.
SELECT id, created_at, total FROM orders
WHERE customer_id = 7
  AND (created_at, id) < ('2026-12-01T09:30:00Z', 88412)
ORDER BY created_at DESC, id DESC
LIMIT 20;`;

export const CURSOR_RESPONSE = `{
  "data": [
    { "id": 88411, "createdAt": "2026-12-01T09:12:44Z", "total": 1999 }
  ],
  "page": {
    "nextCursor": "eyJjIjoiMjAyNi0xMi0wMVQwOToxMjo0NFoiLCJpIjo4ODQxMX0",
    "hasMore": true
  }
}`;

export const PAGINATION_ROWS: DataTableRow[] = [
  row("cost", "Cost of a deep page", <Bad key="o">Grows with the offset: skipped rows are still computed</Bad>, <Good key="k">Constant with a matching index</Good>),
  row("jump", "Jump to page 37", <Good key="o">Yes</Good>, <Bad key="k">No: only next (and previous)</Bad>),
  row("drift", "Rows inserted while paging", <Bad key="o">Duplicates or skips across pages</Bad>, <Good key="k">Stable: the cursor marks a position, not a count</Good>),
  row("order", "Needs", "A unique ORDER BY (otherwise pages are unpredictable)", "A unique, indexed sort key (add id as a tie-breaker)"),
  row("eg", "Use for", "Admin tables with page numbers, small data", "Feeds, timelines, infinite scroll, exports, any public list API"),
];

export const VERSIONING_ROWS: DataTableRow[] = [
  row("path", "URI path", <code key="c">/v2/orders/42</code>, "Obvious, easy to route at the gateway and to cache", "The URL of a resource changes with the version; clients pin a whole API version"),
  row("header", "Header / media type", <code key="c">Accept: application/vnd.example.v2+json</code>, "URLs stay stable; versions per representation", "Invisible in a browser bar, easy to forget; caches need Vary: Accept"),
  row("query", "Query parameter", <code key="c">/orders/42?api-version=2026-12-01</code>, "Easy to add; date versions read well (Azure uses this style)", "Mixes versioning into the cache key and the resource identity"),
  row("evolve", "Evolve, don’t version", "Add fields; mark old ones @deprecated (GraphQL) or reserve their numbers (protobuf)", "No version juggling; clients that ignore unknown fields keep working", "Needs discipline and usage metrics before anything is removed"),
];

export const IDEMPOTENT_POST = `POST /payments HTTP/1.1
Host: api.example.com
Content-Type: application/json
Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"

{ "orderId": 42, "amount": 5997, "currency": "EUR" }`;

export const PROBLEM_HTTP = `HTTP/1.1 429 Too Many Requests
Content-Type: application/problem+json
Retry-After: 30

{
  "type": "https://api.example.com/problems/rate-limited",
  "title": "Too many requests",
  "status": 429,
  "detail": "This API key allows 100 requests per minute; retry after 30 seconds.",
  "instance": "/orders/42"
}`;

export const PROBLEM_MEMBERS: Term[] = [
  { term: "type", detail: "A URI identifying the problem type; the primary thing clients switch on. Absent means about:blank: nothing beyond the status code." },
  { term: "title", detail: "A short human summary of the type; the same for every occurrence (except translation)." },
  { term: "status", detail: "The HTTP status code, repeated for convenience; advisory only." },
  { term: "detail", detail: "A human explanation of this occurrence, written to help the client fix it." },
  { term: "instance", detail: "A URI for this specific occurrence (useful in logs and support tickets)." },
];

const DIRECT = "Direct calls";
const GATEWAY = "One gateway";
const BFF = "Gateway + BFFs";
const MESH = "Service mesh";
export const EDGE_OPTIONS = [DIRECT, GATEWAY, BFF, MESH];

export const EDGE_ROWS: DecisionRow[] = [
  {
    question: "Who calls the services?",
    answers: {
      [DIRECT]: "Only other trusted services, or one internal tool",
      [GATEWAY]: "Outside clients and third parties, through one public API",
      [BFF]: "Several very different first-party clients (mobile, web, TV)",
      [MESH]: "Services calling each other inside the cluster",
    },
    examples: {
      [DIRECT]: "A nightly batch job calling the reporting service it sits next to",
      [GATEWAY]: "A public developer API with keys and per-plan quotas",
      [BFF]: "A retailer’s iOS app and its desktop site, each with its own backend for its screens",
      [MESH]: "Checkout calling payments and inventory with mTLS and retries",
    },
  },
  {
    question: "How many services does one screen touch?",
    answers: {
      [DIRECT]: "One",
      [GATEWAY]: "A few, and the client can afford a round trip each",
      [BFF]: "Several, some depending on others: aggregate server-side",
      [MESH]: "Not about screens: about every internal call",
    },
    examples: {
      [DIRECT]: "A settings page backed by one profile service",
      [GATEWAY]: "A web dashboard on a fast connection loading three widgets independently",
      [BFF]: "An order page needing user, order, items and shipment on a phone",
      [MESH]: "200 services where every hop needs the same timeout and retry policy",
    },
  },
  {
    question: "Where must auth and rate limits be enforced?",
    answers: {
      [DIRECT]: "In each service (fine for one or two)",
      [GATEWAY]: "Once at the edge, per consumer",
      [BFF]: "At the edge; the BFF only shapes data",
      [MESH]: "Between services too: zero trust inside",
    },
    examples: {
      [DIRECT]: "A single Spring Boot API with Spring Security",
      [GATEWAY]: "Rejecting an expired JWT or the 101st call this minute with 401/429 before any backend works",
      [BFF]: "Gateway validates the token; the mobile BFF reads the user id from it",
      [MESH]: "A compliance rule that only billing may call the ledger service",
    },
  },
  {
    question: "Who owns the client-specific logic?",
    answers: {
      [DIRECT]: "Each client team, in the client",
      [GATEWAY]: "A platform team owns policy, not screens",
      [BFF]: "The frontend team owns its BFF and ships it with the app",
      [MESH]: "A platform team, invisibly to app code",
    },
    examples: {
      [DIRECT]: "A small startup with one web app and one backend team",
      [GATEWAY]: "A platform team running Kong for 40 service teams",
      [BFF]: "The Android team changes its BFF the day it changes a screen",
      [MESH]: "An SRE team rolling out Istio policies across namespaces",
    },
  },
  {
    question: "Can you afford one more hop and one more thing to run?",
    answers: {
      [DIRECT]: "No: lowest latency, least to operate",
      [GATEWAY]: "Yes: a few ms and a replicated stateless tier",
      [BFF]: "Yes: one service per client type, some duplication",
      [MESH]: "Yes: a proxy per pod or node and a control plane",
    },
    examples: {
      [DIRECT]: "A latency-critical internal trading call",
      [GATEWAY]: "Most public SaaS APIs",
      [BFF]: "A super-app whose mobile screens change weekly",
      [MESH]: "A large Kubernetes estate that already needs mTLS everywhere",
    },
  },
];

const REST = "REST";
const GQL = "GraphQL";
const GRPC = "gRPC";
export const STYLE_OPTIONS = [REST, GQL, GRPC];

export const STYLE_ROWS: DecisionRow[] = [
  {
    question: "Who are the consumers?",
    answers: {
      [REST]: "Anyone: third parties, scripts, browsers, curl",
      [GQL]: "Your own UIs, many screens with different data needs",
      [GRPC]: "Your own services (and native mobile apps)",
    },
    examples: {
      [REST]: "A payments API that thousands of merchants integrate with",
      [GQL]: "A social app whose feed, profile and search screens each want different slices of the same graph",
      [GRPC]: "An order service calling inventory and pricing 20,000 times a second",
    },
  },
  {
    question: "How much does HTTP caching matter?",
    answers: {
      [REST]: "A lot: GET + Cache-Control + ETag work at every CDN",
      [GQL]: "Less: caching moves into the client or needs persisted GET queries",
      [GRPC]: "Not at the HTTP layer: cache inside services",
    },
    examples: {
      [REST]: "A product catalogue served from a CDN with a 60 s TTL",
      [GQL]: "A dashboard with a normalised client cache (Apollo, Relay)",
      [GRPC]: "A pricing service with an in-process cache in front of its database",
    },
  },
  {
    question: "How varied is the data each client needs?",
    answers: {
      [REST]: "Stable resources; a few shapes",
      [GQL]: "Highly varied, deeply nested, changing every sprint",
      [GRPC]: "Defined per call, tuned for each use case",
    },
    examples: {
      [REST]: "CRUD on invoices",
      [GQL]: "A mobile app that wants a summary card and a web app that wants the full order history",
      [GRPC]: "BatchGetProducts returning exactly what checkout needs",
    },
  },
  {
    question: "Do you need streaming or strict deadlines?",
    answers: {
      [REST]: "No (use SSE or WebSockets alongside if needed)",
      [GQL]: "Subscriptions exist, but transport is up to you",
      [GRPC]: "Yes: four call types and deadlines propagated across hops",
    },
    examples: {
      [REST]: "A webhook-driven integration with a CRM",
      [GQL]: "Live comment counts on a post via a subscription over WebSockets",
      [GRPC]: "A ride-hailing driver location stream between internal services",
    },
  },
  {
    question: "Who has to debug it, and with what?",
    answers: {
      [REST]: "Anyone with curl and a browser",
      [GQL]: "Anyone with GraphiQL and the schema",
      [GRPC]: "Engineers with grpcurl and the .proto files",
    },
    examples: {
      [REST]: "A partner’s support engineer reproducing a bug from a log line",
      [GQL]: "A frontend developer exploring fields with auto-complete",
      [GRPC]: "A backend team with shared protos in a monorepo and buf in CI",
    },
  },
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row("where", "Draw the gateway", "Client → CDN (static) → L4 LB → gateway replicas → services. Say what the gateway does: TLS, JWT check, rate limit, routing"),
  row("agg", "Mobile clients", "Propose a BFF or aggregation endpoint for the main screen, and say why: round trips on a high-latency link"),
  row("style", "Name the style per hop", "Public: REST (or GraphQL for your own UIs); internal: gRPC; async: events or webhooks"),
  row("pagination", "Any list endpoint", "Cursor pagination with a limit; mention OFFSET’s cost"),
  row("writes", "Any POST that moves money", "Idempotency key, stored with the result"),
  row("failure", "Fan-out", "Timeouts (deadlines), circuit breakers, partial responses"),
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Adding a gateway and expecting the mobile app to get faster",
    consequence: "A routing-only gateway keeps every round trip and adds a hop. Only aggregation (one request, server-side fan-out) removes round trips.",
  },
  {
    mistake: "Putting business rules in the gateway",
    consequence: "Every team’s logic ends up in one shared deployable that nobody owns: the gateway becomes the new monolith.",
  },
  {
    mistake: "Services trusting any request because “the gateway checks auth”",
    consequence: "Anything that reaches the network behind the gateway (a misrouted call, a compromised pod) is fully trusted. Forward a verifiable identity and check authorisation in the service.",
  },
  {
    mistake: "Rate-limiting by IP for a mobile app",
    consequence: "Thousands of phones share a carrier NAT address and get throttled together. Limit by API key or user id.",
  },
  {
    mistake: "Running one gateway instance",
    consequence: "Every API goes down with it. Run several replicas across zones behind a load balancer.",
  },
  {
    mistake: "A BFF per client that slowly becomes a general-purpose API",
    consequence: "Other clients start calling it and you are back to one backend serving conflicting needs.",
  },
  {
    mistake: "Exposing GraphQL publicly without cost limits",
    consequence: "One deeply nested query can fan out into millions of resolver calls. Paginate lists, limit depth and complexity, or allow only trusted documents.",
  },
  {
    mistake: "gRPC calls without deadlines",
    consequence: "gRPC sets none by default, so a slow downstream ties up callers until threads or connections run out.",
  },
  {
    mistake: "Offset pagination on a large, growing table",
    consequence: "Deep pages scan and discard every skipped row, and new rows shift items across pages.",
  },
  {
    mistake: "Retrying POSTs without an idempotency key",
    consequence: "A timeout after the server committed becomes a double charge.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "An API gateway is a reverse proxy whose job is policy: routing, JWT checks, rate limits, translation and observability at one front door.",
  "It removes duplicated cross-cutting code and hides topology; it removes round trips only when it aggregates.",
  "One BFF per client experience lets each frontend team shape its own responses; costs: duplication and more services.",
  "The gateway is an extra hop and a single point of failure: replicate it, keep it stateless, and keep business logic out.",
  "REST uses HTTP itself (methods, status codes, caching) but fixes the response shape: over-fetching, and under-fetching that costs round trips.",
  "GraphQL lets the client pick fields from one endpoint; you pay with N+1 (batch it), harder HTTP caching and the need for query cost limits.",
  "gRPC gives typed contracts, compact protobuf over HTTP/2, streaming and deadlines; browsers need gRPC-Web or Connect.",
  "Public list APIs use cursor pagination; money-moving POSTs take an idempotency key; errors use RFC 9457 problem details.",
];
