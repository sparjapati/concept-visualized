import type { Metadata } from "next";
import Link from "next/link";
import { Globe, Network, Server, Waypoints } from "lucide-react";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { L4VsL7Sim } from "@/components/sims/l4-vs-l7/l4-vs-l7-sim";
import { StickySessions } from "@/components/sims/l4-vs-l7/sticky-sessions";
import { L47Provider, ShowMeL47 } from "@/components/sims/l4-vs-l7/store";
import { WhatItReads } from "@/components/sims/l4-vs-l7/what-it-reads";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Layer, Scenario } from "@/lib/sim/l4-vs-l7";
import {
  ALGORITHM_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  GOTCHAS,
  HAPROXY_CONFIG,
  LAYER_ROWS,
  SIDE_BY_SIDE,
  SORTING_ANALOGY,
  TAKEAWAYS,
} from "./content";

const SLUG = "load-balancing-l4-vs-l7";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

/** A "show me" button that runs one scenario through one kind of balancer, from the start. */
function Show({ layer, scenario, children }: { layer: Layer; scenario: Scenario; children: React.ReactNode }) {
  return (
    <ShowMeL47 action={{ type: "setVariant", variant: { layer, scenario }, play: true }}>
      {children}
    </ShowMeL47>
  );
}

function Pair({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function L4VsL7Page() {
  return (
    <ConceptPage slug={SLUG}>
      <L47Provider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Everything fails all the time.”</p>
          <p className="mt-1 text-sm">Werner Vogels, CTO, Amazon</p>
          <p className="mt-2 text-sm italic text-pretty">
            A load balancer is the cheapest way to make that true of one instance instead of your whole service.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <L4VsL7Sim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-does" title="What a load balancer actually does">
              <p>
                One server can only do so much, and any single server eventually dies. A <strong>load balancer</strong> sits in
                front of a pool of identical servers and spreads incoming traffic across them, which gives you:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Scale.</strong> 10 servers can serve about 10× the traffic of one, and you add capacity by adding
                    servers rather than buying a bigger one.
                  </>,
                  <>
                    <strong>Availability.</strong> If an instance crashes, the balancer stops sending it traffic and nobody
                    notices.
                  </>,
                  <>
                    <strong>Deployability.</strong> Drain one instance, deploy to it, put it back: no downtime.
                  </>,
                  <>
                    <strong>One stable address.</strong> Clients talk to <code>api.example.com</code>, not to{" "}
                    <code>10.0.1.7</code>.
                  </>,
                ]}
              />
              <p>
                The interesting question is <em>how much of the traffic the balancer understands</em> before it decides where
                to send it. That’s the L4/L7 split.
              </p>
            </Section>

            <Section id="layers" title="The layer names, in one line each">
              <p>The names come from the OSI model: the layer whose information the balancer makes its decisions on.</p>
              <DataTable columns={["", "Layer", "Sees", "Decides using"]} rows={LAYER_ROWS} />
              <Callout emphasis>
                L4 balances connections. L7 balances requests. Almost every practical difference follows from that one
                sentence.
              </Callout>
              <WhatItReads />
              <p>
                The sim sends one client’s traffic through either kind of balancer. The top card shows what the client sent,
                with the parts the balancer has read outlined in blue; below are the balancer and its backends, and where each
                request lands. Pick a balancer and a scenario and press Play, or use the buttons in the sections below.
              </p>
            </Section>

            <Section id="analogy" title="The sorting facility and the receptionist">
              <Analogy items={SORTING_ANALOGY} />
              <p>
                The crucial difference: the sorting facility can route <em>any</em> language; the receptionist only routes
                what they can read.
              </p>
            </Section>

            <Section id="l4" title="L4 load balancing in detail">
              <p>
                The balancer accepts a connection (or just forwards packets) and picks a backend using the connection’s{" "}
                <strong>5-tuple</strong>, <code>(src IP, src port, dst IP, dst port, protocol)</code>. Every packet of that
                connection then goes to the same backend.
              </p>
              <SubHeading>What that gives you</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Protocol-agnostic.</strong> Works for anything over TCP or UDP: MySQL, Redis, SMTP, SSH, MQTT, game
                    traffic, DNS, QUIC.
                  </>,
                  <>
                    <strong>Very high throughput, very low latency.</strong> No parsing, no buffering, often no decryption. Some
                    implementations forward in the kernel (IPVS/LVS) or use <strong>DSR</strong> (direct server return), where
                    responses skip the balancer entirely.
                  </>,
                  <>
                    <strong>TLS passthrough.</strong> The encrypted stream reaches the backend untouched, so end-to-end
                    encryption and <strong>mTLS</strong> are preserved, and the balancer never holds your certificates or
                    private keys.
                  </>,
                  <>
                    <strong>The client IP is often preserved</strong> naturally (with DSR, or an AWS NLB with IP or instance
                    targets).
                  </>,
                ]}
              />
              <Pair>
                <Show layer="l4" scenario="mysql">
                  Show me: L4 in front of MySQL
                </Show>
                <Show layer="l4" scenario="end-to-end-tls">
                  Show me: L4 passing TLS through
                </Show>
              </Pair>
              <SubHeading>What it can’t do</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>Route by URL path or <code>Host</code>: it can’t see them.</>,
                  <>
                    Retry a failed request on another backend. It only knows connections, and by the time something has
                    failed, the bytes are gone.
                  </>,
                  <>
                    Balance HTTP/2 or gRPC properly. They multiplex <em>many</em> requests onto <em>one</em> long-lived
                    connection, so a per-connection decision pins all of that traffic to a single backend: one hot instance,
                    the rest idle.
                  </>,
                  <>Compress, cache, rewrite, authenticate or rate limit per request.</>,
                ]}
              />
              <Pair>
                <Show layer="l4" scenario="path-routing">
                  Show me: L4 can’t route by path
                </Show>
                <Show layer="l4" scenario="backend-dies">
                  L4 when a backend dies
                </Show>
                <Show layer="l4" scenario="grpc">
                  L4 with gRPC
                </Show>
              </Pair>
              <SubHeading>The middle case: SNI-based routing</SubHeading>
              <p>
                The balancer peeks at the server name in the TLS <code>ClientHello</code>, which is sent before encryption
                starts, to pick a backend <em>without decrypting</em> anything. It routes on more than IP and port but still
                doesn’t terminate TLS: the practical trick for “route by hostname, keep end-to-end encryption”. Pick{" "}
                <em>L4 + SNI peek</em> in the panel above to see what it adds.
              </p>
            </Section>

            <Section id="l7" title="L7 load balancing in detail">
              <p>
                The balancer terminates the TCP connection (and usually TLS), parses the HTTP request, decides per{" "}
                <strong>request</strong>, and opens or reuses its own connection to a backend.
              </p>
              <SubHeading>What that unlocks</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Content-based routing.</strong> <code>/api/*</code> to the API pool, <code>/static/*</code> to a
                    cache, <code>Host: admin.example.com</code> to the admin pool, <code>X-Beta: true</code> to canary instances.
                  </>,
                  <>
                    <strong>Per-request balancing.</strong> Fixes exactly the HTTP/2 and gRPC pinning problem L4 has: each
                    request can go to a different backend over the same client connection.
                  </>,
                  <>
                    <strong>Retries, timeouts, circuit breaking, outlier ejection.</strong> A failed idempotent request can be
                    replayed on a healthy backend before the client ever sees an error.
                  </>,
                  <>
                    <strong>Traffic shaping.</strong> Weighted or canary releases (99% v1, 1% v2), blue-green shifts, mirroring
                    traffic to a staging pool.
                  </>,
                  <>
                    <strong>Cookie-based sticky sessions.</strong> A real session-affinity mechanism instead of hoping IP hashing
                    is stable.
                  </>,
                  <>
                    <strong>HTTP-level extras.</strong> TLS, HTTP/2 and HTTP/3 termination, compression, caching, header
                    rewriting, WAF rules, per-user rate limiting, auth checks, request and response logging with status codes
                    and latencies.
                  </>,
                ]}
              />
              <Pair>
                <Show layer="l7" scenario="path-routing">
                  Show me: L7 routes by path
                </Show>
                <Show layer="l7" scenario="backend-dies">
                  L7 retries when a backend dies
                </Show>
                <Show layer="l7" scenario="grpc">
                  L7 with gRPC
                </Show>
              </Pair>
              <SubHeading>What it costs</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>CPU and latency for TLS termination and HTTP parsing; more memory per connection (buffering).</>,
                  <>
                    It must hold your <strong>TLS certificates and keys</strong>: it’s a decryption point, which is both an
                    attack-surface and a compliance consideration.
                  </>,
                  <>
                    It only works for protocols it understands (HTTP/1.1, HTTP/2, gRPC, WebSocket, and in some proxies Redis or
                    Kafka).
                  </>,
                  <>One more stateful, tunable component: timeouts, buffer sizes, retry budgets.</>,
                ]}
              />
              <Pair>
                <Show layer="l7" scenario="mysql">
                  Show me: an HTTP balancer in front of MySQL
                </Show>
                <Show layer="l7" scenario="end-to-end-tls">
                  L7 terminating payment traffic
                </Show>
              </Pair>
            </Section>

            <Section id="health-checks" title="Health checks and draining">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>L4 health check:</strong> “does the TCP port accept a connection?” An app can be deadlocked, out of
                    database connections or throwing 500s on every request, and still pass.
                  </>,
                  <>
                    <strong>L7 health check:</strong> <code>GET /actuator/health</code> and require <code>200</code> (and
                    optionally a body match). It sees real application health, and lets a Spring Boot app report itself down
                    while its port is still open.
                  </>,
                  <>
                    <strong>Passive (outlier) detection</strong> (L7): eject a backend automatically after N consecutive 5xx
                    responses or timeouts, then probe it back in gradually.
                  </>,
                  <>
                    <strong>Connection draining</strong> (deregistration delay): stop sending <em>new</em> work but let
                    in-flight requests finish before the instance goes away. This is what makes a zero-downtime deploy actually
                    zero-downtime.
                  </>,
                ]}
              />
              <Pair>
                <Show layer="l4" scenario="broken-app">
                  Show me: an L4 check passes a broken app
                </Show>
                <Show layer="l7" scenario="broken-app">
                  Same app, L7 check
                </Show>
              </Pair>
            </Section>

            <Section id="side-by-side" title="Side by side">
              <DataTable columns={["", "L4", "L7"]} rows={SIDE_BY_SIDE} />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="algorithms" title="Balancing algorithms, and which layer they fit">
            <p>
              The algorithm is a separate choice from the layer. A summary here; how each one behaves, and the slow start,
              draining and outlier detection that matter more than the choice itself, are on the{" "}
              <Link href="/concepts/load-balancing/" className={link}>
                load balancing algorithms
              </Link>{" "}
              page.
            </p>
            <DataTable columns={["Algorithm", "How it picks", "Notes"]} rows={ALGORITHM_ROWS} />
          </Section>

          <Section id="sticky-sessions" title="Sticky sessions (session affinity)">
            <p>Sending the same user back to the same instance. Both layers can do it, one badly and one well:</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>L4: source-IP hash.</strong> Breaks when many users share one NAT or CGNAT address (a whole office
                  lands on one backend), or when a mobile client’s IP changes mid-session.
                </>,
                <>
                  <strong>L7: a cookie.</strong> The balancer sets its own cookie (<code>AWSALB</code>, HAProxy’s{" "}
                  <code>cookie</code> directive) and routes by it. Precise per user, and it survives IP changes.
                </>,
              ]}
            />
            <StickySessions />
            <p>
              Both are a <strong>workaround for server-side state</strong>. The better fix is usually to make instances
              stateless: keep sessions in a shared store such as Redis, and any instance can serve any request. Sticky
              sessions also make scale-in and deploys lumpy, because you can’t move a user without dropping their state.
            </p>
          </Section>

          <Section id="config" title="The same tool in both modes">
            <p>HAProxy can be either. The mode decides what the rest of the config can refer to:</p>
            <CodeBlock language="haproxy" caption="One L4 listener and one L7 listener" code={HAPROXY_CONFIG} />
          </Section>

          <Section id="layered" title="Usually layered, not either/or">
            <p>Real systems use both, in this order:</p>
            <FlowChain
              label="DNS or anycast, then an L4 balancer, then an L7 proxy fleet, then the app instances"
              steps={[
                { label: "DNS / anycast", detail: "spreads users across regions", icon: Globe },
                { label: "L4 balancer", detail: "fast; absorbs floods", icon: Network, tone: "primary" },
                { label: "L7 proxy fleet", detail: "routing, retries, TLS", icon: Waypoints, tone: "side" },
                { label: "App instances", icon: Server },
              ]}
            />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>DNS or anycast</strong> spreads users across regions: crude, limited by TTLs, and with no health
                  awareness at the client.
                </>,
                <>
                  <strong>L4</strong> takes the raw flood at line rate, survives SYN floods and volumetric DDoS, and spreads
                  connections across a fleet of L7 proxies.
                </>,
                <>
                  <strong>L7</strong> does the smart per-request work: routing, retries, canary, auth, TLS.
                </>,
                <>
                  Kubernetes is exactly this shape: a <code>Service</code> of type <code>LoadBalancer</code> is L4 (kube-proxy
                  or an NLB), and an <strong>Ingress</strong> or <strong>Gateway</strong> controller behind it is L7.
                </>,
              ]}
            />
            <SubHeading>A fourth option: client-side load balancing</SubHeading>
            <p>
              gRPC’s <code>round_robin</code> or <code>xds</code> policies, Spring Cloud LoadBalancer, or a service-mesh
              sidecar: the client itself knows every backend address and picks one. There’s no extra network hop and it
              balances gRPC per request correctly, at the cost of every client needing service-discovery logic.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: L4 or L7?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              The default for a web app or API is L7 (ALB, NGINX, Envoy, Ingress): you almost always want path routing,
              retries, real health checks and correct HTTP/2 balancing. Reach for L4 when the protocol isn’t HTTP, when
              encryption must stay end to end, or when you’re absorbing raw volume in front of an L7 fleet.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="gotchas" title="Gotchas">
            <DataTable columns={["Gotcha", "Symptom", "Fix"]} rows={GOTCHAS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </L47Provider>
    </ConceptPage>
  );
}
