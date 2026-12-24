import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { ShowMeUpdates, UpdatesProvider } from "@/components/sims/real-time-updates/store";
import { TabLimit } from "@/components/sims/real-time-updates/tab-limit";
import { UpdatesSim } from "@/components/sims/real-time-updates/updates-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { RtConfig } from "@/lib/sim/real-time-updates";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  FAN_OUT,
  INTERVIEW_ROWS,
  LONG_POLL_ISSUES,
  LONG_POLL_REQUEST,
  LONG_POLL_STEPS,
  PITFALLS,
  POST_OFFICE_ANALOGY,
  RECEIVER_KOTLIN,
  ROUTING_ROWS,
  SSE_CLIENT,
  SSE_FIELDS,
  SSE_KOTLIN,
  SSE_RESPONSE,
  TAKEAWAYS,
  TIMEOUT_ROWS,
  VERIFY_KOTLIN,
  WEBHOOK_PROVIDERS,
  WEBHOOK_STEPS,
} from "./content";

const SLUG = "real-time-updates";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ patch, children }: { patch: Partial<RtConfig>; children: React.ReactNode }) {
  return <ShowMeUpdates action={{ type: "demo", patch }}>{children}</ShowMeUpdates>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function RealTimeUpdatesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <UpdatesProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <UpdatesSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: the server can’t speak first">
              <p>
                HTTP is request/response: the client asks, the server answers, and then the server has no way to reach the client
                until it asks again. Chat messages, prices, scores, “your build finished”, “your ride is here”: all of them start on
                the server, at a moment the client can’t predict.
              </p>
              <p>
                There are five standard ways around it, and each one exists because of a limitation in the one before:{" "}
                <strong>short polling</strong>, <strong>long polling</strong>, <strong>server-sent events</strong>,{" "}
                <strong>WebSockets</strong>, plus <strong>webhooks</strong> when the receiver is another server, and{" "}
                <strong>mobile push</strong> when it’s a phone whose app isn’t running. The sim runs the same two minutes of server
                events through each technique and counts what it costs.
              </p>
              <Analogy items={POST_OFFICE_ANALOGY} />
            </Section>

            <Section id="short-polling" title="Short polling: ask on a timer">
              <p>
                The client sends an ordinary request every few seconds: “anything since event 41?”. The server answers at once,
                with whatever it has, often nothing. It needs nothing special anywhere: any server, any proxy, any client, and the
                server keeps no state between requests.
              </p>
              <Row>
                <Show patch={{ technique: "short-poll", pattern: "steady", pollIntervalMs: 5 * 1000 }}>Show me: poll every 5 s</Show>
                <Show patch={{ technique: "short-poll", pattern: "rare", pollIntervalMs: 1000 }}>Rare events, poll every 1 s</Show>
              </Row>
              <p>Two limitations, and they pull against each other:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Latency is the interval.</strong> An event waits for the next poll: on average half the interval, at
                    worst all of it. With a 5 s poll the steady run averages about 2 s.
                  </>,
                  <>
                    <strong>Cost doesn’t depend on events.</strong> The load is clients ÷ interval requests per second whether or not
                    anything happened: 10,000 clients polling every second is 10,000 requests a second, each with full headers. With
                    rare events and a 1 s poll, 117 of 120 answers are empty.
                  </>,
                ]}
              />
              <p>Shortening the interval buys latency with load. What you want is a request that waits for the event.</p>
            </Section>

            <Section id="long-polling" title="Long polling: hold the request until there’s news">
              <p>
                Long polling, described in{" "}
                <a href="https://www.rfc-editor.org/rfc/rfc6202" {...ext}>
                  RFC 6202
                </a>
                , keeps the request but changes when the server answers: it holds the request open until an event happens or a
                timeout passes, then sends a complete response. The client sends the next request as soon as it gets one.
              </p>
              <FlowChain steps={LONG_POLL_STEPS} label="One long poll cycle" />
              <CodeBlock language="http" caption="One long poll" code={LONG_POLL_REQUEST} />
              <p>
                With steady events every event now arrives one network transit after it’s published, and empty answers only come
                when nothing happens for a whole timeout.
              </p>
              <Row>
                <Show patch={{ technique: "long-poll", pattern: "steady" }}>Show me: steady events</Show>
                <Show patch={{ technique: "long-poll", pattern: "bursty" }}>A burst</Show>
              </Row>
              <p>
                In a burst you can see the gap: after the server answers the first event, the next ones are published before the
                client’s new request arrives, so they wait for it and come back batched. The RFC lists what this costs:
              </p>
              <TermList items={LONG_POLL_ISSUES} />
              <p>
                The timeout matters most. In the rare run there’s a 65 s quiet gap. With a 30 s timeout the server answers empty
                and the client re-asks; with 90 s, the proxy in front (60 s idle timeout, the default for nginx and AWS ALB) cuts the
                held request first and the client gets a 504.
              </p>
              <Row>
                <Show patch={{ technique: "long-poll", pattern: "rare", longPollTimeoutMs: 30 * 1000 }}>Rare, 30 s timeout</Show>
                <Show patch={{ technique: "long-poll", pattern: "rare", longPollTimeoutMs: 90 * 1000 }}>Rare, 90 s timeout</Show>
              </Row>
              <p>
                What’s left to fix is that every event still pays for a whole request and response. The next step keeps one response
                open and writes many events into it.
              </p>
            </Section>

            <Section id="sse" title="Server-sent events: one response that never ends">
              <p>
                <a href="https://html.spec.whatwg.org/multipage/server-sent-events.html" {...ext}>
                  Server-sent events
                </a>{" "}
                (SSE), part of the WHATWG HTML standard, standardise what RFC 6202 calls HTTP streaming. The browser’s{" "}
                <code>EventSource</code> sends one GET; the server answers <code>200</code> with{" "}
                <code>Content-Type: text/event-stream</code> and never finishes the response. Each event is a few text lines ended by
                a blank line, always UTF-8.
              </p>
              <CodeBlock language="http" caption="A complete event-stream response" code={SSE_RESPONSE} />
              <DataTable columns={["Line", "What it does"]} rows={SSE_FIELDS} />
              <SubHeading>Reconnecting is built in</SubHeading>
              <p>
                When the connection drops, the browser waits the reconnection time (the last <code>retry:</code>, or its own default
                of a few seconds; the spec lets it back off exponentially after failures) and sends the GET again with a{" "}
                <code>Last-Event-ID</code> header holding the last <code>id:</code> it saw. A server that can replay from that ID
                loses nothing. It stops for good if the response isn’t <code>200</code> or isn’t <code>text/event-stream</code>, and
                a server tells it to stop reconnecting with <code>204 No Content</code>.
              </p>
              <CodeBlock language="javascript" caption="The browser side" code={SSE_CLIENT} />
              <Row>
                <Show patch={{ technique: "sse", pattern: "bursty" }}>Show me: the burst over SSE</Show>
                <Show patch={{ technique: "sse", pattern: "steady", clients: 1000 }}>1,000 clients</Show>
              </Row>
              <p>
                The headers are paid once; after that each event costs about 15 bytes of <code>id:</code>/<code>data:</code>{" "}
                framing, and every event arrives one transit after it’s published. The price moves to the server: one open
                connection per client, all the time.
              </p>
              <SubHeading>The six-connection trap, and HTTP/2</SubHeading>
              <p>
                Over HTTP/1.1, each open stream occupies a whole TCP connection, and browsers cap connections per domain. MDN
                notes Chrome and Firefox allow <strong>6</strong>, shared across all tabs, and both marked raising it “Won’t fix”.
                Open a seventh tab and its stream hangs, and so does every other request to the site.
              </p>
              <TabLimit />
              <p>
                <Link href="/concepts/http-versions/" className={link}>
                  HTTP/2
                </Link>{" "}
                multiplexes many streams over one connection, so each <code>EventSource</code> is just a stream. The server sets the
                cap with <code>SETTINGS_MAX_CONCURRENT_STREAMS</code>; RFC 9113 leaves it unlimited until set and recommends no less
                than 100.
              </p>
              <SubHeading>What SSE can’t do</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>It’s one-way.</strong> The client sends with ordinary requests (a POST for each chat message), each with
                    full headers.
                  </>,
                  <>
                    <strong>Text only</strong>, UTF-8; binary data must be encoded (base64), which grows it by a third.
                  </>,
                  <>
                    <strong>No custom headers from <code>EventSource</code>:</strong> its only option is <code>withCredentials</code>
                    , so auth rides on cookies or the URL, or you use <code>fetch</code> with a streaming reader instead.
                  </>,
                  <>
                    <strong>Buffering proxies break it.</strong> nginx buffers proxied responses by default; send{" "}
                    <code>X-Accel-Buffering: no</code> or turn <code>proxy_buffering</code> off, or events arrive in clumps.
                  </>,
                ]}
              />
            </Section>

            <Section id="websockets" title="WebSockets: when the client talks too">
              <p>
                When the client also sends often (chat, games, live cursors), SSE’s one-way stream means a separate HTTP request per
                client message. A{" "}
                <Link href="/concepts/websockets/" className={link}>
                  WebSocket
                </Link>{" "}
                turns one HTTP/1.1 request into a full-duplex connection (<code>101 Switching Protocols</code>, then frames with a
                2–14 byte header), so both sides send whenever they like. The WebSockets page covers the handshake, frames and
                masking.
              </p>
              <Show patch={{ technique: "websocket", pattern: "steady" }}>Show me: the same events over a WebSocket</Show>
              <p>
                For server-to-client news the sim shows no latency difference from SSE; the gain is the client’s direction and
                binary frames. What it costs:
              </p>
              <ProsCons
                prosLabel="What it adds over SSE"
                consLabel="What it costs"
                pros={<BulletList spacing="tight" items={["Client-to-server messages on the same connection", "Binary frames", "Tiny per-message framing both ways"]} />}
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "No built-in reconnect or Last-Event-ID: you write resume yourself",
                      "Not HTTP after the upgrade: proxies must pass Upgrade and allow long idle times",
                      "A stateful tier to deploy, balance and drain",
                    ]}
                  />
                }
              />
            </Section>

            <Section id="webhooks" title="Webhooks: push to another server">
              <p>
                All of the above assume the client keeps a connection to you. When the receiver is another company’s server (your
                shop hearing from Stripe that a payment succeeded, your bot hearing from GitHub about a push), nobody should hold a
                connection open for days. Instead the receiver registers a public HTTPS URL, and the provider POSTs each event to it.
              </p>
              <FlowChain steps={WEBHOOK_STEPS} label="A webhook delivery" />
              <Show patch={{ technique: "webhook", pattern: "steady", clients: 10 }}>Show me: 10 endpoints</Show>
              <p>
                Nothing is held open, but each event is a whole request per endpoint, and the receiver must be reachable from the
                internet, so it’s server-to-server only. The details differ by provider, and they’re what an interview asks about:
              </p>
              <DataTable columns={["", "Stripe", "GitHub"]} rows={WEBHOOK_PROVIDERS} />
              <SubHeading>The receiver’s four rules</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Verify the signature over the raw body</strong>, with a constant-time comparison. Anyone can POST to a
                    public URL; only the provider knows the secret.
                  </>,
                  <>
                    <strong>Reject old timestamps</strong> where the scheme signs one (Stripe’s 5-minute default), so a captured
                    request can’t be replayed later.
                  </>,
                  <>
                    <strong>Be idempotent.</strong> Retries and redeliveries mean the same event can arrive twice: record the event or
                    delivery ID with a unique key and skip repeats (see{" "}
                    <Link href="/concepts/idempotency/" className={link}>
                      idempotency
                    </Link>
                    ).
                  </>,
                  <>
                    <strong>Answer 2xx fast, work later.</strong> Store the event, return, and process it from a{" "}
                    <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                      queue
                    </Link>
                    . A slow handler times out, counts as a failure, and gets retried.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="Checking GitHub’s X-Hub-Signature-256" code={VERIFY_KOTLIN} />
              <CodeBlock language="kotlin" caption="A receiver: verify, dedupe, enqueue, answer" code={RECEIVER_KOTLIN} />
              <p>
                On the sending side, retries should back off with jitter (see{" "}
                <Link href="/concepts/retries-backoff-jitter/" className={link}>
                  retries, backoff and jitter
                </Link>
                ) so a receiver coming back from an outage isn’t flattened by every queued delivery at once.
              </p>
            </Section>

            <Section id="mobile-push" title="Mobile push: when the app isn’t running">
              <p>
                A phone app in the background can’t keep its own socket: the OS suspends it to save battery. So the OS keeps{" "}
                <strong>one</strong> connection, to Apple Push Notification service (APNs) or Firebase Cloud Messaging (FCM), and your
                server sends to that service with the device’s token; it delivers and wakes the app.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Small payloads:</strong> 4 KB (4096 bytes) on both for a regular notification.
                  </>,
                  <>
                    <strong>Best effort:</strong> FCM stores an undeliverable message for up to 28 days (its time-to-live), and a
                    collapsible message is replaced by a newer one with the same key. Treat a push as “something changed, come and
                    look”, and fetch the data from your API.
                  </>,
                ]}
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="scaling" title="Scaling the server side">
            <p>
              Long polling, SSE and WebSockets all turn the problem from requests per second into <strong>open connections</strong>.
              An idle connection costs memory and a file descriptor but almost no CPU, so an event-loop server (Netty, Spring
              WebFlux, Node) holds far more of them than a thread-per-request one. Then come four problems.
            </p>
            <SubHeading>1. Fan-out: the event is on one instance, the user on another</SubHeading>
            <p>
              The service that produces an event doesn’t know which instance holds the user’s connection. The usual answer is a{" "}
              <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                pub/sub
              </Link>{" "}
              layer every connection-holding instance subscribes to:
            </p>
            <CodeBlock language="text" code={FAN_OUT} />
            <DataTable columns={["Approach", "How", "Trade-off"]} rows={ROUTING_ROWS} />
            <p>
              <a href="https://redis.io/docs/latest/develop/pubsub/" {...ext}>
                Redis pub/sub
              </a>{" "}
              is the common choice, and its docs are blunt: delivery is <strong>at-most-once</strong>; a subscriber that’s
              disconnected or slow loses the message for good. Channels ignore database numbers (prefix them per environment), and
              since Redis 7.0 sharded pub/sub (<code>SSUBSCRIBE</code>/<code>SPUBLISH</code>) keeps a cluster from copying every
              message to every node. For resume, keep events in a durable log (a table, Redis Streams, or{" "}
              <ConceptLink slug="kafka-delivery-guarantees" className={link}>
                Kafka
              </ConceptLink>
              ) and replay from the client’s <code>Last-Event-ID</code>.
            </p>
            <CodeBlock language="kotlin" caption="An SSE endpoint fed by Redis, with a 15 s heartbeat" code={SSE_KOTLIN} />
            <SubHeading>2. Idle timeouts and heartbeats</SubHeading>
            <p>
              Every proxy, load balancer and NAT between client and server drops connections that stay silent too long, usually
              without telling either end:
            </p>
            <DataTable columns={["Component", "Setting", "Default", "Note"]} rows={TIMEOUT_ROWS} />
            <p>
              So send something more often than the shortest timeout in the path: an SSE comment line (the spec suggests every 15 s
              or so) or a WebSocket ping. It also lets each side notice a dead peer. Where the load balancer terminates TLS or HTTP/2
              (see{" "}
              <Link href="/concepts/protocol-termination/" className={link}>
                protocol termination
              </Link>
              ), its timeouts are the ones that count, not your server’s.
            </p>
            <SubHeading>3. Load balancing long-lived connections</SubHeading>
            <p>
              Round robin balances new connections, but these last hours: after a scale-out the new instance sits idle while the old
              ones keep theirs. Prefer least-connections (see{" "}
              <Link href="/concepts/load-balancing/" className={link}>
                load balancing
              </Link>
              ), and on a gateway in front of many services, make sure it streams rather than buffers (see{" "}
              <ConceptLink slug="api-gateway-and-api-styles" className={link}>
                API gateways
              </ConceptLink>
              ).
            </p>
            <SubHeading>4. Reconnect storms</SubHeading>
            <p>
              A deploy or crash drops every connection on an instance at once, and all those clients reconnect at once: a{" "}
              <Link href="/concepts/thundering-herd/" className={link}>
                thundering herd
              </Link>{" "}
              of handshakes, auth checks and replays. Add random jitter to the client’s reconnect delay (SSE’s <code>retry:</code>{" "}
              is fixed, so a server can hand each client a slightly different value), drain instances gradually during deploys, and
              cap how fast an instance accepts new connections.
            </p>
            <Callout tone="side">
              Headers count too:{" "}
              <Link href="/concepts/http-headers/" className={link}>
                HTTP headers
              </Link>{" "}
              (cookies especially) are what make each poll or webhook expensive. HTTP/2’s header compression (HPACK) shrinks repeats
              on one connection, so the sim’s per-request figures are closer to HTTP/1.1’s.
            </Callout>
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Polling while it’s cheap enough, SSE when the server talks to browsers, a WebSocket only when the client talks back,
              webhooks between servers, and APNs/FCM to reach a phone. Whatever you pick, clients resume from an ID.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </UpdatesProvider>
    </ConceptPage>
  );
}
