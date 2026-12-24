import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { ApiSim } from "@/components/sims/api-gateway-and-api-styles/api-sim";
import { ApiProvider, ShowMeApi } from "@/components/sims/api-gateway-and-api-styles/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { ApiConfig } from "@/lib/sim/api-gateway-and-api-styles";
import {
  API_CHAIN,
  BATCH_KOTLIN,
  BFF_STEPS,
  CURSOR_RESPONSE,
  DIRECT_PROBLEMS,
  EDGE_OPTIONS,
  EDGE_ROWS,
  FRONT_DESK_ANALOGY,
  GATEWAY_COSTS,
  GATEWAY_JOBS,
  GRAPHQL_COSTS,
  GRAPHQL_QUERY,
  GRAPHQL_RESPONSE,
  GRAPHQL_SDL,
  GRPC_COSTS,
  GRPC_KINDS,
  GRPC_KOTLIN,
  IDEMPOTENT_POST,
  INTERVIEW_ROWS,
  KONG_YAML,
  N_PLUS_ONE_ROWS,
  PAGINATION_ROWS,
  PAGINATION_SQL,
  PITFALLS,
  PROBLEM_HTTP,
  PROBLEM_MEMBERS,
  PRODUCTS,
  PROTO,
  REST_HTTP,
  REST_METHODS,
  SCG_KOTLIN,
  SCG_YAML,
  SOAP_FRAGMENT,
  STYLE_OPTIONS,
  STYLE_ROWS,
  TAKEAWAYS,
  VERSIONING_ROWS,
  VS_ROWS,
} from "./content";

const SLUG = "api-gateway-and-api-styles";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;
const AWS = "https://docs.aws.amazon.com/apigateway/latest/developerguide";
const AZ = "https://learn.microsoft.com/en-us/azure/architecture";

function Show({ patch, children }: { patch: Partial<ApiConfig>; children: React.ReactNode }) {
  return <ShowMeApi action={{ type: "demo", patch }}>{children}</ShowMeApi>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <Link href={`/concepts/${slug}/`} className={link}>
      {children}
    </Link>
  );
}

export default function ApiGatewayAndApiStylesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ApiProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ApiSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="one-screen" title="One screen, four services">
              <p>
                A shop’s mobile app opens an order page. It shows the customer’s name (the <strong>Users</strong> service), the order’s status
                and total (<strong>Orders</strong>), the three items with names and prices (<strong>Catalog</strong>) and a delivery date (
                <strong>Shipping</strong>). After a split into microservices (see{" "}
                <P slug="monolith-vs-microservices">monolith vs microservices</P>) the obvious first design is for the app to call each service
                itself. The items and the shipment need the order’s id, so the calls come in two <strong>waves</strong>: user and order
                together, then products and shipment once the order has arrived.
              </p>
              <p>On a phone, that design has five problems:</p>
              <DataTable columns={["Problem", "What it costs"]} rows={DIRECT_PROBLEMS} />
              <p>
                The sim opens on exactly this: REST calls straight from the phone over an illustrative 100 ms mobile link. Two waves mean at
                least two full round trips before the screen can render, six requests in total, and about 10 KB downloaded to show under 1 KB.
                Now switch the request to a bad token, or to a client that is over its rate limit.
              </p>
              <Row>
                <Show patch={{}}>Show me: direct REST calls</Show>
                <Show patch={{ request: "badToken" }}>Show me: a bad token, no gateway</Show>
                <Show patch={{ request: "overLimit" }}>Show me: over the limit, no gateway</Show>
              </Row>
              <p>
                With a bad token each service has to notice on its own (and any that forgets lets it through). An over-limit client simply
                gets served: no single place counts its calls across services.
              </p>
            </Section>

            <Section id="gateway" title="The API gateway: one front door">
              <p>
                An <strong>API gateway</strong> is a reverse proxy (see{" "}
                <P slug="forward-reverse-proxy-vpn">forward and reverse proxies</P>) that every external request passes through, whose main job
                is <em>policy</em>. Microsoft’s architecture guide names its three patterns: <strong>gateway routing</strong> (one endpoint,
                layer-7 routes to services), <strong>gateway offloading</strong> (cross-cutting concerns in one place) and{" "}
                <strong>gateway aggregation</strong> (one client request, many service calls, one response).
              </p>
              <InfoCardGrid>
                {GATEWAY_JOBS.map((j) => (
                  <InfoCard key={j.title} title={j.title}>
                    {j.body}
                  </InfoCard>
                ))}
              </InfoCardGrid>
              <Analogy items={FRONT_DESK_ANALOGY} />
              <p>
                Put a routing gateway in front and send the same bad token: it is rejected at the edge with a <code>401</code> and no service
                ever sees it. The over-limit client gets a <code>429</code> there too (how the counting works is on{" "}
                <P slug="rate-limiters">rate limiters</P>; how JWTs are verified is on <P slug="authentication">authentication</P>).
              </p>
              <Row>
                <Show patch={{ path: "gateway", request: "badToken" }}>Show me: bad token at the gateway</Show>
                <Show patch={{ path: "gateway", request: "overLimit" }}>Show me: 429 at the edge</Show>
                <Show patch={{ path: "gateway" }}>Show me: a routing gateway, valid token</Show>
              </Row>
              <Callout tone="side">
                With a valid token, a routing-only gateway is slightly <em>slower</em> than direct calls: every call still crosses the mobile
                network, and each now adds a gateway check and a data-centre hop. A gateway removes duplicated code and hides the topology; it
                removes round trips only when it aggregates.
              </Callout>
              <SubHeading>What it looks like in config</SubHeading>
              <p>Two common gateways, the same policy: every route needs a valid JWT, and each user gets a request budget.</p>
              <CodeBlock language="yaml" caption="Spring Cloud Gateway: a route with a Redis token-bucket limiter" code={SCG_YAML} />
              <CodeBlock language="kotlin" caption="Spring Cloud Gateway: JWT validation and a per-user limiter key" code={SCG_KOTLIN} />
              <CodeBlock language="yaml" caption="Kong Gateway: the same policy as declarative config (decK)" code={KONG_YAML} />
            </Section>

            <Section id="bff" title="Backend for frontend: aggregation per client">
              <p>
                To remove round trips the gateway layer has to <strong>aggregate</strong>: the phone sends one request, and something next to the
                services makes the calls, where a round trip costs about 2 ms instead of 100. The first instinct is to put those aggregations in
                the shared gateway. That breaks down once there are several clients: the mobile app wants a small summary, the web app wants
                full history and the partner API wants stable, versioned resources. One shared layer collects every client’s special cases,
                every change needs every team’s agreement, and it turns into a monolith.
              </p>
              <p>
                <strong>Backends for Frontends</strong> (BFF, a pattern popularised by Sam Newman) gives each client experience its own small backend,
                owned by the team that builds that client. The mobile BFF exposes one endpoint per screen, fans out to services, and returns
                exactly what the screen renders. Cross-cutting policy (auth, rate limits) stays in the gateway in front of the BFFs.
              </p>
              <FlowChain label="A request through a gateway and a mobile BFF" steps={BFF_STEPS} />
              <Row>
                <Show patch={{ path: "bff" }}>Show me: the mobile BFF</Show>
                <Show patch={{ path: "bff", request: "badToken" }}>Show me: bad token in front of the BFF</Show>
              </Row>
              <p>
                In the sim the phone now makes one request; the BFF still makes six REST calls and still waits for two waves, but inside the data
                centre. The screen is ready in about 184 ms instead of 290, and the phone downloads 0.9 KB instead of 10.5 KB.
              </p>
              <p>
                <strong>What a BFF costs.</strong> One more service per client type to build, deploy and monitor; duplicated fan-out code across
                BFFs (Microsoft’s guide calls duplication a probable outcome); and an extra hop. It doesn’t pay off when there is only one client,
                or when every client asks for the same data. A GraphQL layer with client-chosen fields is the common alternative: one flexible
                endpoint instead of one backend per client.
              </p>
            </Section>

            <Section id="gateway-costs" title="What the gateway costs">
              <DataTable columns={["Cost", "What to do about it"]} rows={GATEWAY_COSTS} />
              <p>
                Fan-out resilience is its own topic: see <P slug="circuit-breaker">circuit breakers</P>,{" "}
                <P slug="retries-backoff-jitter">retries with backoff</P> and <P slug="latency-percentiles">latency percentiles</P> (a
                fan-out to five services is slower than its slowest one, so tail latency dominates).
              </p>
            </Section>

            <Section id="gateway-vs" title="Gateway vs reverse proxy vs load balancer vs service mesh">
              <p>
                They overlap, and one product (Envoy, NGINX) can play several roles. What separates them is the job and the traffic they
                handle. The details of proxies and balancers live on their own pages:{" "}
                <P slug="forward-reverse-proxy-vpn">reverse proxies</P>, <P slug="load-balancing">load balancing algorithms</P> and{" "}
                <P slug="load-balancing-l4-vs-l7">L4 vs L7 load balancing</P>.
              </p>
              <DataTable columns={["", "Reverse proxy", "Load balancer", "API gateway", "Service mesh"]} rows={VS_ROWS} />
              <p>
                A typical stack layers them: a <P slug="cdn">CDN</P> for static assets and TLS near users, an L4 balancer in front of several
                gateway replicas, the gateway for north-south policy, and a mesh (or plain client libraries) for east-west calls. Microsoft’s
                guide notes that a mesh’s own ingress gateway can serve as the API gateway, but usually has weaker WAF, request transformation
                and API productisation than a dedicated one.
              </p>
            </Section>

            <Section id="products" title="Real gateways">
              <DataTable columns={["Product", "What it is", "Worth knowing"]} rows={PRODUCTS} />
              <p>
                AWS’s own advice: choose REST APIs if you need API keys, per-client throttling, request validation, AWS WAF or private endpoints;
                otherwise HTTP APIs. The 29-second integration timeout is the one people hit in interviews and production: anything slower must
                become asynchronous.
              </p>
            </Section>

            <Section id="api-styles" title="API styles: SOAP to REST to GraphQL to gRPC">
              <p>
                Behind the gateway, every hop still needs a style. Each one in this chain was a reaction to what the previous one did badly:
              </p>
              <FlowChain label="The succession of API styles" steps={API_CHAIN} />
              <SubHeading>SOAP: contracts, but HTTP used as a pipe</SubHeading>
              <p>
                SOAP (W3C, version 1.2 in 2003) wraps every call in an XML envelope, described by a WSDL contract, and usually POSTs it to one
                endpoint. It brought typed contracts and a family of WS-* standards for security and transactions. Its limitation: it ignored
                what HTTP already offered. Every call is a POST to the same URL, so caches, status codes and methods carry no meaning, and
                verbose XML plus heavy tooling made simple calls expensive to write and to send.
              </p>
              <CodeBlock language="xml" caption="SOAP 1.2 envelope (fragment)" code={SOAP_FRAGMENT} />
            </Section>

            <Section id="rest" title="REST: resources and HTTP semantics">
              <p>
                REST, as Roy Fielding defined it in his 2000 dissertation, is a set of constraints: client-server, stateless, cacheable, a{" "}
                <strong>uniform interface</strong>, a layered system, and optional code-on-demand. In practice that means resources named by URLs
                (<P slug="rest-path-vs-query">path vs query parameters</P> covers how to name them), standard methods with defined meaning, status
                codes, and caching through headers (<P slug="http-headers">HTTP headers</P>). Because the meaning is in HTTP itself, every proxy,
                CDN and gateway in between understands it.
              </p>
              <DataTable columns={["Method", "Meaning", "Safe", "Idempotent", "Cacheable"]} rows={REST_METHODS} />
              <CodeBlock language="http" caption="A REST call: one resource, its full representation" code={REST_HTTP} />
              <p>
                <strong>Its limitation.</strong> Fielding himself named the trade-off: a uniform interface degrades efficiency because data moves
                in a standard form rather than one fitted to each application. The server decides the shape of each resource, so:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Over-fetching:</strong> the order screen needs status and total; it gets the billing address, payment method and
                    timestamps too.
                  </>,
                  <>
                    <strong>Under-fetching:</strong> the order holds <code>itemIds</code>, so the client makes one more call per product: more
                    requests, and a second wave of round trips.
                  </>,
                ]}
              />
              <Row>
                <Show patch={{ style: "rest" }}>Show me: REST from the phone</Show>
              </Row>
              <p>
                REST APIs patch this with sparse fieldsets (<code>?fields=status,total</code>), embedding (<code>?include=items</code>) or batch
                endpoints, each designed one endpoint at a time.
              </p>
            </Section>

            <Section id="graphql" title="GraphQL: the client chooses the fields">
              <p>
                GraphQL (built at Facebook in 2012, open-sourced in 2015, now specified by the GraphQL Foundation in dated editions; the latest is
                September 2026) replaces many fixed endpoints with one <strong>typed schema</strong> and one endpoint. The client sends a query
                naming exactly the fields it wants, nested as deep as the schema allows, and gets back JSON of the same shape. Over- and
                under-fetching disappear in one move.
              </p>
              <CodeBlock language="graphql" caption="The schema: types and how they connect" code={GRAPHQL_SDL} />
              <CodeBlock language="http" caption="One request for the whole order screen" code={GRAPHQL_QUERY} />
              <CodeBlock language="json" caption="The response: the shape of the query, nothing else" code={GRAPHQL_RESPONSE} />
              <Row>
                <Show patch={{ style: "graphql" }}>Show me: GraphQL from the phone</Show>
                <Show patch={{ path: "bff", style: "graphql" }}>Show me: GraphQL behind the BFF</Show>
              </Row>
              <p>
                In the sim, GraphQL straight from the phone (each service with its own endpoint) trims the bytes from 10.5 KB to about 1 KB but
                still needs two waves; the round trips go away only when one GraphQL server sits next to the services and resolves the whole
                query, which is exactly the BFF position. That is why GraphQL is so often used <em>as</em> the BFF.
              </p>
              <SubHeading>What GraphQL costs</SubHeading>
              <DataTable columns={["Cost", "Why", "The fix"]} rows={GRAPHQL_COSTS} />
              <SubHeading>The N+1 problem and batching</SubHeading>
              <DataTable columns={["", "Calls for an order with N items", "Result"]} rows={N_PLUS_ONE_ROWS} />
              <CodeBlock language="kotlin" caption="Spring for GraphQL: one batch call for every item’s product" code={BATCH_KOTLIN} />
            </Section>

            <Section id="grpc" title="gRPC: contracts and binary over HTTP/2">
              <p>
                GraphQL and REST are text over HTTP, aimed at clients. Between services, the costs are different: thousands of calls a second,
                JSON parsing CPU, no compile-time contract, and nothing that stops a slow call from waiting forever. gRPC (from Google, open-sourced
                in 2015) answers those: a <code>.proto</code> file defines services and messages, code generators produce typed clients and
                servers in each language, messages travel as compact <strong>protobuf</strong> binary (field numbers and varints, no field
                names), and calls ride HTTP/2 streams, many at once on one connection (<P slug="http-versions">HTTP versions</P> explains the
                multiplexing).
              </p>
              <CodeBlock language="protobuf" caption="The contract: a catalog service" code={PROTO} />
              <DataTable columns={["Kind", "Shape", "Example"]} rows={GRPC_KINDS} />
              <p>
                <strong>Deadlines.</strong> gRPC sets no deadline by default, and its docs say to always set one. When a server calls onward, Java
                and Go propagate the remaining time automatically, sent as a timeout so clock skew between machines doesn’t matter. A call that
                runs out ends with <code>DEADLINE_EXCEEDED</code>.
              </p>
              <CodeBlock language="kotlin" caption="grpc-kotlin: a batch call with a deadline" code={GRPC_KOTLIN} />
              <Row>
                <Show patch={{ path: "bff", style: "grpc" }}>Show me: gRPC behind the BFF</Show>
                <Show patch={{ style: "grpc" }}>Show me: gRPC from the phone</Show>
              </Row>
              <p>
                In the sim gRPC halves the bytes (an illustrative ratio) and batches products, but over the mobile network it still needs two
                waves, and behind a BFF it ties with REST on time: on a 2 ms internal link the win is CPU and bandwidth, which this model doesn’t
                time, not round trips.
              </p>
              <SubHeading>What gRPC costs</SubHeading>
              <DataTable columns={["Cost", "Why", "The fix"]} rows={GRPC_COSTS} />
            </Section>

            <Section id="async" title="Async APIs: when the answer comes later">
              <p>
                All three styles above are request-response. When the work takes longer than a gateway timeout, or the server has news the client
                didn’t ask for, the API becomes asynchronous: return <code>202 Accepted</code> with a status URL to poll, call the client back
                with a <strong>webhook</strong>, or push over SSE or WebSockets. <P slug="real-time-updates">Real-time updates</P> compares those,
                and <P slug="kafka-delivery-guarantees">Kafka</P> covers event streams between services.
              </p>
            </Section>
          </div>
        </div>

        <div className="mt-14 max-w-3xl space-y-14">
          <Section id="pagination" title="Pagination: offset vs cursor">
            <p>
              Any endpoint that returns a list needs a page size limit and a way to get the next page. <strong>Offset</strong> pagination (
              <code>?page=5000</code> → <code>LIMIT 20 OFFSET 99980</code>) is easy and lets users jump to a page number, but PostgreSQL’s docs
              put its cost plainly: “The rows skipped by an OFFSET clause still have to be computed inside the server; therefore a large OFFSET
              might be inefficient.” They also warn that without an <code>ORDER BY</code> that gives a unique order, different pages can come
              from different plans and overlap.
            </p>
            <p>
              <strong>Cursor</strong> (keyset) pagination fixes both: the client sends back an opaque cursor encoding the last row it saw, and the
              query continues from there using an index (see <P slug="database-indexing">database indexing</P>). The price is that you can only
              go to the next page, not to page 37.
            </p>
            <CodeBlock language="sql" caption="Offset vs keyset on the same table" code={PAGINATION_SQL} />
            <CodeBlock language="json" caption="A cursor-paginated response (fragment of a list API)" code={CURSOR_RESPONSE} />
            <DataTable columns={["", "Offset", "Cursor / keyset"]} rows={PAGINATION_ROWS} />
          </Section>

          <Section id="versioning" title="Versioning">
            <p>
              Clients you don’t control (mobile apps that users never update, partners) keep calling old shapes for years, so breaking changes
              need a version. The gateway is the natural place to route versions to different backends.
            </p>
            <DataTable columns={["Strategy", "Looks like", "Strengths", "Weaknesses"]} rows={VERSIONING_ROWS} />
            <p>
              Whichever you pick, most changes shouldn’t need a version: adding an optional field is safe if clients ignore unknown fields;
              renaming, removing or changing a field’s type is not.
            </p>
          </Section>

          <Section id="idempotency-keys" title="Idempotency keys for POST">
            <p>
              <code>GET</code>, <code>PUT</code> and <code>DELETE</code> are idempotent by definition; <code>POST</code> is not, so a client
              that times out and retries a payment can be charged twice. The fix is an <strong>idempotency key</strong>: the client generates a
              random key per operation and sends it in a header; the server stores the first result under that key and replays it for retries.
              The <code>Idempotency-Key</code> header is being standardised by the IETF (still an Internet-Draft, revision 09 as of November
              2026); Stripe has used it for years, keeps keys for at least 24 hours, and rejects a reused key sent with different parameters.
              The full story is on <P slug="idempotency">idempotency</P>.
            </p>
            <CodeBlock language="http" caption="A retry-safe POST" code={IDEMPOTENT_POST} />
          </Section>

          <Section id="errors" title="Error format: problem details (RFC 9457)">
            <p>
              Ad-hoc error bodies (<code>{"{ \"error\": \"oops\" }"}</code>) force every client to special-case every API. RFC 9457 (July
              2023, replacing RFC 7807) defines one JSON shape, served as <code>application/problem+json</code>, that gateways and services can
              share. Extra members are allowed (the RFC’s own example adds a <code>balance</code>).
            </p>
            <CodeBlock language="http" caption="A 429 from the gateway as problem details" code={PROBLEM_HTTP} />
            <TermList items={PROBLEM_MEMBERS} />
            <p>
              gRPC has its own status codes (<code>UNAVAILABLE</code>, <code>DEADLINE_EXCEEDED</code>, <code>RESOURCE_EXHAUSTED</code>…) in
              trailers, and GraphQL returns an <code>errors</code> array next to <code>data</code>; a gateway that translates protocols has to map
              between them.
            </p>
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Moment", "What to say"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide" className="mt-14">
          <SubHeading>Direct calls, a gateway, BFFs or a service mesh?</SubHeading>
          <DecisionTable options={EDGE_OPTIONS} rows={EDGE_ROWS} />
          <SubHeading>REST, GraphQL or gRPC?</SubHeading>
          <DecisionTable options={STYLE_OPTIONS} rows={STYLE_ROWS} />
          <Callout>
            Mixing is normal: REST or GraphQL at the edge for clients, gRPC between services, events for anything that can happen later. The
            gateway (or BFF) is where the styles meet.
          </Callout>
        </Section>

        <div className="mt-14 max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <P slug="forward-reverse-proxy-vpn">Forward and reverse proxies</P>: the gateway is a reverse proxy with policy.
                </>,
                <>
                  <P slug="load-balancing">Load balancing</P> and <P slug="load-balancing-l4-vs-l7">L4 vs L7</P>: what sits in front of and behind
                  the gateway.
                </>,
                <>
                  <P slug="rate-limiters">Rate limiters</P>: the algorithms behind the gateway’s 429.
                </>,
                <>
                  <P slug="authentication">Authentication</P>: what the gateway verifies in a JWT.
                </>,
                <>
                  <P slug="rest-path-vs-query">REST path vs query</P>, <P slug="http-headers">HTTP headers</P> and{" "}
                  <P slug="http-versions">HTTP versions</P>: the HTTP that REST and gRPC are built on.
                </>,
                <>
                  <P slug="monolith-vs-microservices">Monolith vs microservices</P>: why there are four services to call in the first place.
                </>,
                <>
                  <P slug="idempotency">Idempotency</P>, <P slug="circuit-breaker">circuit breakers</P> and <P slug="cdn">CDNs</P>: making the
                  calls behind the gateway safe and fast.
                </>,
                <>
                  <P slug="real-time-updates">Real-time updates</P>: APIs where the server speaks first.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              items={[
                <a key="az-gw" href={`${AZ}/microservices/design/gateway`} {...ext}>
                  Azure Architecture Center: API gateways (routing, aggregation, offloading; problems with direct calls)
                </a>,
                <a key="az-bff" href={`${AZ}/patterns/backends-for-frontends`} {...ext}>
                  Azure Architecture Center: Backends for Frontends pattern
                </a>,
                <a key="newman" href="https://samnewman.io/patterns/architectural/bff/" {...ext}>
                  Sam Newman: Backends For Frontends
                </a>,
                <a key="aws-vs" href={`${AWS}/http-api-vs-rest.html`} {...ext}>
                  AWS API Gateway: choose between REST APIs and HTTP APIs
                </a>,
                <a key="aws-rest" href={`${AWS}/api-gateway-execution-service-limits-table.html`} {...ext}>
                  AWS API Gateway: quotas for REST APIs (integration timeout, payload, caching TTL)
                </a>,
                <a key="aws-http" href={`${AWS}/http-api-quotas.html`} {...ext}>
                  AWS API Gateway: quotas for HTTP APIs
                </a>,
                <a key="aws-acct" href={`${AWS}/limits.html`} {...ext}>
                  AWS API Gateway: account-level throttle quotas
                </a>,
                <a key="kong-rl" href="https://developer.konghq.com/plugins/rate-limiting/" {...ext}>
                  Kong Gateway: Rate Limiting plugin
                </a>,
                <a key="kong" href="https://github.com/Kong/kong" {...ext}>
                  Kong Gateway source and overview
                </a>,
                <a key="envoy-gw" href="https://gateway.envoyproxy.io/" {...ext}>
                  Envoy Gateway documentation (v1.10)
                </a>,
                <a key="scg" href="https://docs.spring.io/spring-cloud-gateway/reference/" {...ext}>
                  Spring Cloud Gateway reference (5.1)
                </a>,
                <a
                  key="scg-rl"
                  href="https://docs.spring.io/spring-cloud-gateway/reference/spring-cloud-gateway-server-webflux/gatewayfilter-factories/requestratelimiter-factory.html"
                  {...ext}
                >
                  Spring Cloud Gateway: RequestRateLimiter filter
                </a>,
                <a key="fielding" href="https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm" {...ext}>
                  Roy Fielding (2000), chapter 5: Representational State Transfer
                </a>,
                <a key="rfc9110" href="https://www.rfc-editor.org/rfc/rfc9110.html#name-method-definitions" {...ext}>
                  RFC 9110: HTTP Semantics, method definitions (safe, idempotent, cacheable)
                </a>,
                <a key="spec" href="https://spec.graphql.org/" {...ext}>
                  GraphQL specification editions
                </a>,
                <a key="gql-perf" href="https://graphql.org/learn/performance/" {...ext}>
                  graphql.org: Performance (N+1, DataLoader, GET caching, persisted queries, demand control)
                </a>,
                <a key="grpc-core" href="https://grpc.io/docs/what-is-grpc/core-concepts/" {...ext}>
                  grpc.io: core concepts (four kinds of RPC, deadlines, cancellation, metadata)
                </a>,
                <a key="grpc-dl" href="https://grpc.io/docs/guides/deadlines/" {...ext}>
                  grpc.io: deadlines (no default, propagation)
                </a>,
                <a key="grpc-web" href="https://github.com/grpc/grpc-web" {...ext}>
                  gRPC-Web (supported RPC modes, proxies)
                </a>,
                <a key="connect" href="https://connectrpc.com/docs/introduction" {...ext}>
                  Connect RPC introduction
                </a>,
                <a key="proto" href="https://protobuf.dev/programming-guides/encoding/" {...ext}>
                  Protocol Buffers: encoding (field numbers, varints)
                </a>,
                <a key="pg" href="https://www.postgresql.org/docs/current/queries-limit.html" {...ext}>
                  PostgreSQL 19 docs: LIMIT and OFFSET
                </a>,
                <a key="idem" href="https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/" {...ext}>
                  IETF draft: The Idempotency-Key HTTP Header Field (revision 09)
                </a>,
                <a key="stripe" href="https://docs.stripe.com/api/idempotent_requests" {...ext}>
                  Stripe API: idempotent requests
                </a>,
                <a key="rfc9457" href="https://www.rfc-editor.org/rfc/rfc9457.html" {...ext}>
                  RFC 9457: Problem Details for HTTP APIs
                </a>,
              ]}
            />
          </Section>
        </div>
      </ApiProvider>
    </ConceptPage>
  );
}
