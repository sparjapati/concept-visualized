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
import { ReconnectStorm } from "@/components/sims/websockets/reconnect-storm";
import { ChatProvider, ShowMeChat } from "@/components/sims/websockets/store";
import { TransportSim } from "@/components/sims/websockets/transport-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Transport } from "@/lib/sim/websockets";
import {
  ALTERNATIVES,
  BACKPLANE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  HANDSHAKE_REQUEST,
  HANDSHAKE_RESPONSE,
  LETTERS_ANALOGY,
  MISTAKES,
  NGINX_CODE,
  OPCODES,
  RECONNECT_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "websockets";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ transport, children }: { transport: Transport; children: React.ReactNode }) {
  return <ShowMeChat action={{ type: "set", transport }}>{children}</ShowMeChat>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function WebSocketsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ChatProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“HTTP is a conversation where you may only speak when spoken to.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            A WebSocket is the escape hatch: it spends one HTTP request buying the right to stop speaking HTTP.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TransportSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="The problem it solves">
              <p>
                HTTP is <strong>request/response</strong>: the client asks, the server answers, and the server can never speak first.
                For chat, live prices, notifications or collaborative editing, that’s backwards, and the workarounds hurt:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Polling</strong>, asking every few seconds: mostly empty responses, latency up to the interval, and load
                    that scales with clients × frequency.
                  </>,
                  <>
                    <strong>Long polling</strong>, holding the request open until something happens: better latency, but a fresh
                    request with full headers per message, and connections held hostage.
                  </>,
                ]}
              />
              <p>
                A <strong>WebSocket</strong> replaces both with one persistent, <strong>full-duplex</strong> connection: either side
                may send at any time, with a few bytes of framing instead of a header block. The sim delivers one minute of the same
                chat each way.
              </p>
              <Analogy items={LETTERS_ANALOGY} />
              <Row>
                <Show transport="poll-10">Show me: polling every 10 s</Show>
                <Show transport="poll-2">Show me: polling every 2 s</Show>
                <Show transport="long-poll">Show me: long polling</Show>
              </Row>
            </Section>

            <Section id="handshake" title="The handshake: how HTTP turns into not-HTTP">
              <p>A WebSocket connection starts life as an ordinary HTTP/1.1 GET, and the server agrees with a status you’ll rarely see elsewhere:</p>
              <CodeBlock language="http" caption="Request" code={HANDSHAKE_REQUEST} />
              <CodeBlock language="http" caption="Response" code={HANDSHAKE_RESPONSE} />
              <p>
                After that <code>101</code>, <strong>the connection is no longer HTTP.</strong> The same TCP (and TLS) connection now
                carries WebSocket frames both ways: no more headers, no request/response pairing.
              </p>
              <SubHeading>Why Sec-WebSocket-Accept exists</SubHeading>
              <p>
                The server appends a fixed, public GUID to the client’s <code>Sec-WebSocket-Key</code>, SHA-1 hashes it, and
                base64-encodes the result. That proves the <code>101</code> came from a server that read <em>this</em> handshake and
                understands WebSocket: not a plain HTTP server that ignored <code>Upgrade</code>, and not a cache replaying an old
                response, since the key is random per connection. Browsers also forbid scripts from setting <code>Sec-</code>{" "}
                headers, so a page can’t fake a handshake with <code>fetch</code> or a form. It’s an anti-confusion check, not
                authentication.
              </p>
              <SubHeading>Why client frames are masked</SubHeading>
              <p>
                Every frame a <strong>client</strong> sends is XOR-masked with a random 32-bit key that travels in the frame, so it
                isn’t encryption. It defends <strong>broken transparent proxies</strong>: without it, an attacker could shape a
                payload that a proxy not understanding WebSocket parses as an HTTP request, and poison its cache.
              </p>
            </Section>

            <Section id="frames" title="Frames, not requests">
              <p>After the handshake, data moves as frames with a 2–14 byte header:</p>
              <DataTable columns={["Opcode", "Meaning"]} rows={OPCODES} />
              <p>
                <strong>Idle TCP connections get killed</strong> by load balancers, NAT gateways and proxies after a configured idle
                time (60 seconds by default on an AWS Application Load Balancer and for nginx’s <code>proxy_read_timeout</code>). A periodic ping keeps the connection alive and detects a peer that vanished without closing. Most
                “the WebSocket randomly disconnects after a minute” bugs are a missing heartbeat, or an idle timeout shorter than it.
              </p>
              <Callout tone="side">
                The browser <code>WebSocket</code> API can’t send ping frames. Browsers answer a server’s pings automatically, but
                client code can’t originate one or see the pong. So either the server pings, or the app sends its own small heartbeat
                message both ways, which is also the only way the client notices a dead connection quickly.
              </Callout>
              <p>
                The size difference is the point of the protocol: a short message from the server costs its payload plus a{" "}
                <strong>2-byte</strong> header (6 from the client, which adds the mask). Delivered as an HTTP response, the same
                message carries hundreds of bytes of headers, and so does every empty poll.
              </p>
              <Row>
                <Show transport="websocket">Show me: the same chat over a WebSocket</Show>
              </Row>
            </Section>

            <Section id="infrastructure" title="What this does to your infrastructure">
              <p>
                This is where WebSockets stop being a client-side topic. A connection is long-lived and stateful, and it pins the client
                to <strong>one server instance</strong> for its lifetime:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Deploys disconnect everyone</strong> on the instance being replaced, and they all reconnect at once.
                  </>,
                  <>
                    <strong>Autoscaling is lumpy:</strong> scaling in kills active connections; scaling out gains nothing until clients
                    reconnect.
                  </>,
                  <>
                    <strong>Load balancing changes meaning:</strong> round robin balances <em>connections</em>, which last hours, so it
                    says nothing about message load.{" "}
                    <Link href="/concepts/load-balancing/" className={link}>
                      Load balancing
                    </Link>{" "}
                    covers why least-connections or least-load fits.
                  </>,
                  <>
                    <strong>The proxy must pass the upgrade:</strong> <code>Upgrade</code> and <code>Connection</code> are hop-by-hop
                    headers, so an{" "}
                    <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                      L7 proxy
                    </Link>{" "}
                    drops them unless told otherwise, and its idle timeout must exceed your heartbeat.
                  </>,
                ]}
              />
              <CodeBlock language="nginx" code={NGINX_CODE} />
              <SubHeading>Fan-out needs a backplane</SubHeading>
              <p>
                If user A is connected to instance 1 and user B to instance 2, instance 1 can’t reach B directly. Every instance
                subscribes to a{" "}
                <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                  pub/sub
                </Link>{" "}
                layer (Redis, Kafka, a broker) and delivers to its own connections.
              </p>
              <CodeBlock language="text" code={BACKPLANE} />
              <SubHeading>Reconnects must be spread out</SubHeading>
              <p>
                When an instance goes away, every client on it reconnects at once: a{" "}
                <Link href="/concepts/thundering-herd/" className={link}>
                  thundering herd
                </Link>
                . Exponential backoff alone keeps them in lock-step; <strong>jitter</strong>, a random delay up to the backoff, is what
                spreads them out.
              </p>
              <ReconnectStorm />
              <CodeBlock language="javascript" code={RECONNECT_CODE} />
              <SubHeading>Sizing for connections, not requests</SubHeading>
              <p>
                100,000 idle WebSocket connections cost memory and file descriptors but almost no CPU: a different capacity model from
                requests per second. That’s the classic C10K problem, and why event-loop servers (Netty, Spring WebFlux) suit
                WebSockets far better than thread-per-request ones.
              </p>
            </Section>

            <Section id="security" title="Security">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      Use <code>wss://</code>
                    </strong>
                    , always. <code>ws://</code> is plaintext, and many proxies mangle it anyway.
                  </>,
                  <>
                    <strong>
                      Check <code>Origin</code> yourself.
                    </strong>{" "}
                    The same-origin policy does not apply to WebSockets: any site can open one to your server, and the browser
                    attaches cookies. Cookie auth without an <code>Origin</code> check is <strong>Cross-Site WebSocket Hijacking</strong>
                    : an attacker’s page opens an authenticated socket as your logged-in user.
                  </>,
                  <>
                    <strong>Authenticate at the handshake</strong>, since there’s no per-message auth. A token in the query string
                    leaks into logs; a short-lived ticket fetched over HTTPS and sent as the first frame is cleaner.
                  </>,
                  <>
                    <strong>Validate and rate-limit messages.</strong> A connection authenticated once can send anything, as fast as it
                    likes.
                  </>,
                ]}
              />
            </Section>

            <Section id="alternatives" title="Alternatives: usually the better default">
              <DataTable columns={["Option", "Direction", "Runs over", "Notes"]} rows={ALTERNATIVES} />
              <p>
                <strong>If the client only needs to receive, use SSE.</strong> It’s ordinary HTTP: it passes through every proxy,
                reconnects automatically with <code>Last-Event-ID</code>, and needs no upgrade support. Its one trap: over HTTP/1.1,
                Chrome and Firefox allow only <strong>6 connections per domain</strong>, shared by every tab, so the seventh tab’s stream hangs.
                Serve it over HTTP/2, where streams share one connection.
              </p>
              <Row>
                <Show transport="sse">Show me: SSE</Show>
              </Row>
              <p>
                WebSocket was designed for HTTP/1.1, where a whole connection can be taken over. Over{" "}
                <Link href="/concepts/http-versions/" className={link}>
                  HTTP/2
                </Link>{" "}
                the connection is shared by many streams, so <strong>RFC 8441</strong> upgrades a single stream with Extended CONNECT.
                Support is uneven, and many stacks still negotiate HTTP/1.1 for the WebSocket endpoint.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: which push mechanism?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>Polling until it hurts, SSE if the server just needs to talk, a WebSocket only when the conversation is genuinely two-way.</Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <DataTable columns={["Mistake", "Consequence"]} rows={MISTAKES} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ChatProvider>
    </ConceptPage>
  );
}
