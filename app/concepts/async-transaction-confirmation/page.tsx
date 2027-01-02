import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ConfirmSim } from "@/components/sims/async-confirmation/confirm-sim";
import { ReconnectRace } from "@/components/sims/async-confirmation/reconnect-race";
import { ConfirmProvider, ShowMeConfirm } from "@/components/sims/async-confirmation/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Channel, Situation } from "@/lib/sim/async-confirmation";
import { conceptMetadata } from "@/lib/metadata";
import { DECIDE_OPTIONS, DECIDE_ROWS, PITFALLS, RACE_TABLE, RESTAURANT_ANALOGY, SUBMIT_REQUEST, SUBMIT_RESPONSE, TAKEAWAYS } from "./content";

const SLUG = "async-transaction-confirmation";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ channel, situation, children }: { channel: Channel; situation: Situation; children: React.ReactNode }) {
  return <ShowMeConfirm action={{ type: "set", channel, situation }}>{children}</ShowMeConfirm>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function AsyncConfirmationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ConfirmProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“A watched pot never boils.”</p>
          <p className="mt-1 text-sm">Proverb</p>
          <p className="mt-2 text-sm italic text-pretty">
            Polling is watching the pot; most of this page is about getting the kitchen to call you instead, without trusting the call
            so much that a missed one leaves you waiting forever.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ConfirmSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="core-issue" title="The submit only gets a receipt">
              <p>In an event-driven backend, placing an order isn’t processed end to end while the app waits:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1.</strong> The app calls <code>POST /orders</code>.
                  </>,
                  <>
                    <strong>2.</strong> The order service validates it, inserts the order as <code>PENDING</code> and an{" "}
                    <code>OrderPlaced</code> event into its{" "}
                    <Link href="/concepts/outbox-inbox/" className={link}>
                      outbox
                    </Link>{" "}
                    in one transaction, and returns at once with the <code>orderId</code>.
                  </>,
                  <>
                    <strong>3.</strong> A payment service picks up the event later, calls the payment gateway, and publishes{" "}
                    <code>PaymentSucceeded</code> or <code>PaymentFailed</code>.
                  </>,
                  <>
                    <strong>4.</strong> The order service consumes that and updates the order’s status.
                  </>,
                ]}
              />
              <p>
                The request only ever got an acknowledgement; the outcome is decided downstream, on its own timeline. That’s the trade of
                an event-driven design: scalability and resilience, in exchange for the caller no longer getting the result back. If a
                later step fails after an earlier one committed, the{" "}
                <Link href="/concepts/saga-pattern/" className={link}>
                  saga pattern
                </Link>{" "}
                keeps the backend consistent.
              </p>
              <SubHeading>The HTTP shape of “accepted, not done”</SubHeading>
              <CodeBlock language="http" caption="Request" code={SUBMIT_REQUEST} />
              <CodeBlock language="http" caption="Response" code={SUBMIT_RESPONSE} />
              <p>
                <code>202 Accepted</code> means “received, not finished”, and <code>Location</code> points at a status resource:{" "}
                <code>GET /orders/42</code> returns <code>PENDING</code>, <code>SUCCEEDED</code> or <code>FAILED</code>. The{" "}
                <code>Idempotency-Key</code> matters because the submit itself can time out, and a retry without one can charge twice (
                <Link href="/concepts/idempotency/" className={link}>
                  idempotency
                </Link>
                ).
              </p>
              <Callout emphasis>The status resource is the source of truth. Every faster channel just tells the app when to look.</Callout>
            </Section>

            <Section id="channels" title="How the spinner resolves">
              <Analogy items={RESTAURANT_ANALOGY} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Polling:</strong> <code>GET /orders/42</code> every couple of seconds (honouring <code>Retry-After</code>)
                    until the status changes. Late by up to the interval and wasteful, but self-healing: every request reads the current
                    state, so nothing can be missed.
                  </>,
                  <>
                    <strong>Long polling:</strong> the server holds the request until the status changes. Near-instant and still
                    self-healing, since a fresh request after a disconnect reads the current state.
                  </>,
                  <>
                    <strong>WebSocket or SSE:</strong> a notification service pushes the result down an open connection the instant it’s
                    decided. Fastest, but it only carries events that happen <em>while connected</em> (see{" "}
                    <Link href="/concepts/websockets/" className={link}>
                      WebSockets
                    </Link>
                    ).
                  </>,
                  <>
                    <strong>Push notification</strong> (APNs/FCM): reaches a user who has left the app, which nothing else can. But it’s{" "}
                    <strong>best-effort</strong>: late, collapsed, dropped when the device is offline too long, or switched off by the
                    user.
                  </>,
                  <>
                    <strong>Webhooks:</strong> the same for a server client, the way payment gateways tell <em>you</em>. Senders retry,
                    so the receiver must be idempotent and still reconcile against the sender’s status API.
                  </>,
                ]}
              />
              <Row>
                <Show channel="poll" situation="foreground">
                  Show me: polling
                </Show>
                <Show channel="long-poll" situation="foreground">
                  Show me: long polling
                </Show>
                <Show channel="websocket" situation="foreground">
                  Show me: a WebSocket
                </Show>
              </Row>
              <p>Now let the user leave the app, or lose signal, while the payment is processed:</p>
              <Row>
                <Show channel="websocket" situation="backgrounded">
                  Show me: WebSocket, user leaves
                </Show>
                <Show channel="websocket" situation="reconnect">
                  Show me: WebSocket, tunnel
                </Show>
                <Show channel="push" situation="backgrounded">
                  Show me: push, user leaves
                </Show>
              </Row>
            </Section>

            <Section id="race" title="The race that leaves a spinner forever">
              <p>A subscription only delivers what happens after it starts; a fetch only shows what happened before. Done in the wrong order on reconnect, there’s a gap:</p>
              <DataTable columns={["On (re)connect", "If the result lands in between", "Outcome"]} rows={RACE_TABLE} />
              <ReconnectRace />
              <Callout emphasis>
                Subscribe first, then fetch: on first connect, after every reconnect, and whenever the app returns to the foreground.
              </Callout>
              <Row>
                <Show channel="combined" situation="reconnect">
                  Show me: subscribe then fetch, tunnel
                </Show>
                <Show channel="combined" situation="backgrounded">
                  Show me: the combination, user leaves
                </Show>
              </Row>
            </Section>

            <Section id="pending" title="Pending is a first-class state">
              <p>
                There’s no upper bound on how long the pipeline takes, so a good app doesn’t spin forever. After a client-side timeout,
                say 15 seconds, it switches to “still processing, we’ll notify you”, lets the user leave, and resolves the order whenever
                any channel reports back. The <code>orderId</code> is the correlation key, so a result from any channel lands on the right
                order, and one seen twice changes nothing.
              </p>
              <p>
                On the server, <strong>an order must not stay PENDING forever</strong> either: a reconciliation job finds orders pending
                too long and asks the payment provider what actually happened (the call may have timed out after the charge went
                through), then completes or fails them.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide which channel">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              For a mobile checkout: a WebSocket or SSE while the screen is open, a push notification once the user leaves, and a status
              fetch on every reconnect and resume, with polling as the fallback. The status resource underneath is what makes it correct.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/outbox-inbox/" className={link}>
                    Outbox and inbox
                  </Link>
                  : what makes “commit now, finish the rest shortly after” safe rather than lossy.
                </>,
                <>
                  <Link href="/concepts/websockets/" className={link}>
                    WebSockets
                  </Link>
                  : the connection, heartbeat and reconnect mechanics behind the realtime channel.
                </>,
                <>
                  <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                    Message queue vs pub/sub
                  </Link>
                  : how the result travels between services before it reaches the app.
                </>,
                <>
                  <Link href="/concepts/monolith-vs-microservices/" className={link}>
                    Monolith vs microservices
                  </Link>
                  : why the result doesn’t just come back as a function’s return value.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ConfirmProvider>
    </ConceptPage>
  );
}
