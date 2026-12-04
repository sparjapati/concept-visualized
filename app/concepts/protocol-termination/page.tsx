import type { Metadata } from "next";
import Link from "next/link";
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
import { ForwardedHeaders } from "@/components/sims/protocol-termination/forwarded-headers";
import { ShowMeTermination, TerminationProvider } from "@/components/sims/protocol-termination/store";
import { TerminationSim } from "@/components/sims/protocol-termination/termination-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Backend, Edge } from "@/lib/sim/protocol-termination";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EDGE_WINS,
  GOTCHAS,
  NGINX_CODE,
  PORT_ANALOGY,
  SHAPE,
  SPRING_CODE,
  TAKEAWAYS,
  TWO_CONNECTIONS,
} from "./content";

const SLUG = "protocol-termination";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ edge, backend, children }: { edge: Edge; backend: Backend; children: React.ReactNode }) {
  return <ShowMeTermination action={{ type: "set", edge, backend }}>{children}</ShowMeTermination>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ProtocolTerminationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TerminationProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “All problems in computer science can be solved by another level of indirection, except for the problem of too many levels of
            indirection.”
          </p>
          <p className="mt-1 text-sm">David Wheeler (the second half is usually credited to Kevlin Henney)</p>
          <p className="mt-2 text-sm italic text-pretty">A reverse proxy is that extra level, and it earns its keep by absorbing TLS, HTTP/2 and idle clients.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TerminationSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="shape" title="The standard shape">
              <CodeBlock language="text" code={SHAPE} />
              <p>
                The edge speaks the fanciest protocol the internet offers; the app server speaks the boring one. It looks like a
                downgrade, and it is, deliberately.
              </p>
              <SubHeading>“Termination” means two connections, not one pipe</SubHeading>
              <p>
                A reverse proxy isn’t a pipe that forwards bytes. It’s <strong>a server on one side and a client on the other</strong>:
              </p>
              <CodeBlock language="text" code={TWO_CONNECTIONS} />
              <p>
                The proxy completes the TLS handshake itself, decrypts, and parses HTTP. Then it makes its <strong>own, unrelated</strong>{" "}
                request to the backend, on its own connection, with its own protocol version, keep-alive and timeouts. So the protocol on
                each side is a separate decision, and “TLS termination” or “HTTP/2 termination” just names the hop where that protocol
                stops.
              </p>
              <Analogy items={PORT_ANALOGY} />
            </Section>

            <Section id="edge" title="Why HTTP/2 and TLS belong at the edge">
              <p>The public internet leg is where HTTP/2’s features pay off:</p>
              <DataTable columns={["Edge condition", "What HTTP/2 (and the proxy) do about it"]} rows={EDGE_WINS} />
              <Row>
                <Show edge="h1" backend="keepalive">
                  Show me: HTTP/1.1 at the edge
                </Show>
                <Show edge="h2" backend="keepalive">
                  Show me: HTTP/2 at the edge
                </Show>
              </Row>
              <p>
                See{" "}
                <Link href="/concepts/http-versions/" className={link}>
                  HTTP versions
                </Link>{" "}
                for what each version changed.
              </p>
            </Section>

            <Section id="backend" title="Why HTTP/1.1 is fine, often better, to the backend">
              <p>The backend hop is a short, fast, trusted link between two machines you own:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Latency is sub-millisecond,</strong> so the queuing HTTP/2 removes barely exists.
                  </>,
                  <>
                    <strong>A connection pool already solves reuse:</strong> the proxy keeps a few warm HTTP/1.1 connections per backend, so
                    there’s no handshake per request either way.
                  </>,
                  <>
                    <strong>HTTP/2 to the backend can break load balancing.</strong> It puts every request on one long-lived connection, so a
                    connection-level (
                    <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                      L4
                    </Link>
                    ) balancer pins all of that traffic to one instance. A per-request L7 proxy avoids it, but plain TCP balancers and naive
                    meshes don’t.
                  </>,
                  <>
                    <strong>TCP head-of-line blocking gets worse</strong> when everything shares one connection: one lost packet stalls
                    every stream on it.
                  </>,
                  <>
                    <strong>It’s easier to debug:</strong> <code>curl -v</code>, <code>tcpdump</code> and access logs read plain HTTP/1.1.
                  </>,
                  <>
                    <strong>Fewer moving parts in the app:</strong> no keystore, certificate rotation, cipher config or ALPN in each
                    instance.
                  </>,
                ]}
              />
              <Row>
                <Show edge="h2" backend="h2">
                  Show me: HTTP/2 to an L4 balancer
                </Show>
                <Show edge="h2" backend="http10">
                  Show me: nginx’s HTTP/1.0 default
                </Show>
              </Row>
              <Callout emphasis>HTTP/2’s advantages are about surviving a slow, hostile, high-concurrency network. Your data-centre LAN is none of those things.</Callout>
              <p>
                The connection counts on the two sides are unrelated, and that’s the point: 10,000 browser connections become a few dozen
                pooled ones. Tomcat’s worker threads get clean, complete, already-buffered requests, and turning on{" "}
                <code>server.http2.enabled</code> behind such a proxy buys nothing, because the browser isn’t what your app talks to.
              </p>
            </Section>

            <Section id="gotchas" title="Gotchas that bite">
              <p>Terminating at the edge means the app no longer sees the real client or the real scheme:</p>
              <DataTable columns={["Gotcha", "Symptom", "Fix"]} rows={GOTCHAS} />
              <ForwardedHeaders />
              <SubHeading>Config shape</SubHeading>
              <CodeBlock language="nginx" code={NGINX_CODE} />
              <CodeBlock language="properties" code={SPRING_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: terminate at the edge, or HTTP/2 end to end?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default: terminate TLS and HTTP/2 (and HTTP/3) at the edge, HTTP/1.1 with keep-alive to the app. Break it when the payload is
              HTTP/2 (gRPC), the hop isn’t a trusted LAN, or a mesh already gives you per-request balancing and mTLS.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                    Forward proxy, reverse proxy and VPN
                  </Link>
                  : what a reverse proxy is, and whose agent it is.
                </>,
                <>
                  <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                    L4 vs L7 load balancing
                  </Link>
                  : why a connection-level balancer can’t spread one HTTP/2 connection’s requests.
                </>,
                <>
                  <Link href="/concepts/http-versions/" className={link}>
                    HTTP versions
                  </Link>
                  : what HTTP/1.1, 2 and 3 each changed.
                </>,
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching
                  </Link>{" "}
                  and the{" "}
                  <Link href="/concepts/thundering-herd/" className={link}>
                    thundering herd
                  </Link>
                  : the same proxy is also a cache, with <code>proxy_cache_lock</code> as its single-flight guard.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </TerminationProvider>
    </ConceptPage>
  );
}
