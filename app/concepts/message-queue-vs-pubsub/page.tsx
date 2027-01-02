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
import { BurstAbsorber } from "@/components/sims/message-queue/burst-absorber";
import { DeliverySim } from "@/components/sims/message-queue/delivery-sim";
import { DeliveryProvider, ShowMeDelivery } from "@/components/sims/message-queue/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Mode } from "@/lib/sim/message-queue-vs-pubsub";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  EVENT_BUS,
  EVENT_BUS_FLOW,
  LOG_ANALOGY,
  PITFALLS,
  PUBSUB_ANALOGY,
  QUEUE_ANALOGY,
  SIDE_BY_SIDE,
  SPRING,
  SPRING_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "message-queue-vs-pubsub";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  return <ShowMeDelivery action={{ type: "setVariant", variant: mode, play: true }}>{children}</ShowMeDelivery>;
}

export default function MessageQueuePage() {
  return (
    <ConceptPage slug={SLUG}>
      <DeliveryProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Smart endpoints and dumb pipes.”</p>
          <p className="mt-1 text-sm">James Lewis and Martin Fowler, Microservices</p>
          <p className="mt-2 text-sm italic text-pretty">
            The pipe’s only job is delivery, so the one decision that matters about it is the delivery rule: does each message go to
            one consumer, or to every one?
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <DeliverySim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="core" title="The core difference">
              <p>
                Both let one part of a system notify another without a direct call. The difference is what happens to a message after
                it’s sent: does it go to <strong>one</strong> consumer or to <strong>every</strong> one, and does the receiver have to
                be listening at that exact moment?
              </p>
              <p>
                The sim sends the same six orders three ways, one per tick: through a queue with three workers, through a basic pub/sub
                channel with three subscribers, and through a retained log read by two consumer groups. Something goes wrong in each.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show mode="queue">Show me: a queue</Show>
                <Show mode="pubsub">Show me: pub/sub</Show>
              </div>
            </Section>

            <Section id="queue" title="Message queue: once, by one consumer">
              <p>
                A queue holds messages until someone processes them. Each message goes to <strong>one</strong> consumer, and it’s
                removed once that consumer <strong>acknowledges</strong> it. Several workers on one queue are{" "}
                <strong>competing consumers</strong>: that’s how work is spread across them.
              </p>
              <Analogy items={QUEUE_ANALOGY} />
              <SubHeading>What “consumed once” really means</SubHeading>
              <p>Taking a message and acknowledging it are separate steps, and the gap between them is where the subtleties live:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1. Receive:</strong> the broker hides the message from other consumers but doesn’t delete it (SQS: the{" "}
                    <em>visibility timeout</em>, 30 s by default; RabbitMQ: <em>unacked</em> on that consumer’s channel).
                  </>,
                  <>
                    <strong>2. Work, then ack:</strong> only now is the message deleted.
                  </>,
                  <>
                    <strong>3. Crash before the ack:</strong> the broker redelivers it to another consumer (SQS when the timeout
                    expires, RabbitMQ when the channel or connection closes).
                  </>,
                ]}
              />
              <p>
                So a queue promises <strong>at-least-once</strong>, not exactly-once. A worker that charged a card and crashed before
                acking will see its message handed to someone else, who charges it again unless the handler is{" "}
                <Link href="/concepts/idempotency/" className={link}>
                  idempotent
                </Link>
                . Acking <em>before</em> the work gives <strong>at-most-once</strong> instead: a crash after the ack loses the message.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show mode="queue">Show me: a crash before the ack</Show>
              </div>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Poison messages:</strong> a message that crashes every consumer would be redelivered forever, so brokers
                    count deliveries and move it to a <strong>dead-letter queue</strong> after N tries (SQS{" "}
                    <code>maxReceiveCount</code>, RabbitMQ dead-letter exchanges).
                  </>,
                  <>
                    <strong>Ordering:</strong> one queue is FIFO, but competing consumers and redeliveries mean messages are{" "}
                    <em>processed</em> out of order, as #2 is in the sim. Where order matters per entity, use ordered groups (SQS FIFO
                    message groups, Kafka partition keys).
                  </>,
                ]}
              />
            </Section>

            <Section id="burst" title="The queue as a shock absorber">
              <p>
                Because messages wait, a queue decouples the producer’s rate from the consumers’ (<strong>load leveling</strong>). A
                burst faster than the workers can go doesn’t fail: the queue grows, then drains. The price is latency, so queue depth
                and the age of the oldest message are what you autoscale and alert on.
              </p>
              <BurstAbsorber />
            </Section>

            <Section id="pubsub" title="Pub/sub: broadcast, not stored">
              <p>
                A publisher sends a message to a channel, and <strong>every subscriber listening at that moment</strong> gets a copy.
                The publisher doesn’t know who’s listening, so adding a fourth subscriber changes nothing on its side. “User logged
                in” can drive an analytics logger, a live notification and a cache invalidation, each independently.
              </p>
              <Analogy items={PUBSUB_ANALOGY} />
              <p>
                In basic pub/sub (Redis <code>PUBLISH</code>/<code>SUBSCRIBE</code>, a non-durable JMS topic), a subscriber that
                wasn’t listening misses the message for good. A stock ticker is fine with that; a dashboard opening five seconds late
                just shows the next price.
              </p>
              <div className="flex flex-wrap gap-2">
                <Show mode="pubsub">Show me: a subscriber offline</Show>
              </div>
              <SubHeading>Slow subscribers lose messages too</SubHeading>
              <p>
                With no queue to absorb a slow subscriber, the broker must buffer for it or give up. Redis buffers each subscriber’s
                undelivered messages and <strong>disconnects</strong> one whose buffer passes{" "}
                <code>client-output-buffer-limit pubsub</code> (default <code>32mb 8mb 60</code>: over 32 MB at once, or over 8 MB
                for 60 seconds). It reconnects having silently missed everything in between, so “lost if not listening” also means
                “lost if listening too slowly”.
              </p>
            </Section>

            <Section id="both" title="Getting both: durable subscriptions, fan-out and logs">
              <p>
                “Queue vs pub/sub” is really two separate properties: <strong>persistence</strong> (does a message wait for a
                consumer?) and <strong>one-vs-all delivery</strong>. Most events between services want persistence and broadcast.
                Three common ways to get both:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Durable subscriptions:</strong> the broker keeps a backlog per subscriber. JMS durable topic subscribers;
                    Google Cloud Pub/Sub, where every subscription stores its own copy until acked (7 days by default).
                  </>,
                  <>
                    <strong>Fan-out to queues:</strong> a topic whose subscribers are queues, one per service: AWS{" "}
                    <strong>SNS → SQS</strong>, or a RabbitMQ fanout exchange bound to several queues. Every service gets every
                    message, and inside each service, workers compete on its queue.
                  </>,
                  <>
                    <strong>A log with consumer groups</strong> (Kafka, Redis Streams): messages are appended and kept (Kafka: 7 days
                    by default) rather than deleted. Each group tracks its own offset, so every group gets every message; inside a
                    group, each partition is read by one consumer at a time. A new group can replay history, and a group that was down
                    resumes from its offset. Parallelism in a group is capped by the partition count.
                  </>,
                ]}
              />
              <Analogy items={LOG_ANALOGY} />
              <div className="flex flex-wrap gap-2">
                <Show mode="log">Show me: a log with two groups</Show>
              </div>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="side-by-side" title="Side by side">
            <DataTable columns={["", "Message queue", "Pub/sub (basic)"]} rows={SIDE_BY_SIDE} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: queue or pub/sub?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              When every service must get every message and nothing may be lost, you want both properties: one queue per service
              behind a topic (SNS → SQS), or one consumer group per service on a log (Kafka). That’s the default shape for events
              between microservices.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="event-bus" title="Where an event bus fits">
            <p>
              An “event bus” isn’t a third delivery semantic. It’s a <strong>component</strong> that routes events from publishers to
              subscribers, almost always with pub/sub semantics. What varies is scope and routing:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>In-process:</strong> inside one application, with no network hop. Spring’s{" "}
                  <code>ApplicationEventPublisher</code> + <code>@EventListener</code> and Guava’s <code>EventBus</code>: any number of
                  listeners in the same JVM react, and nothing is kept if none is listening.
                </>,
                <>
                  <strong>Distributed:</strong> a managed service doing the same across services (AWS EventBridge, Azure Event Grid,
                  Google Eventarc), adding <strong>rule-based routing</strong> on event content. That routing is what separates an
                  event bus from a flat pub/sub channel, where every subscriber gets everything.
                </>,
              ]}
            />
            <CodeBlock language="text" caption="A distributed event bus" code={EVENT_BUS_FLOW} />
            <DataTable columns={["", "Event bus"]} rows={EVENT_BUS} />
          </Section>

          <Section id="spring" title="Spring Boot: ApplicationEventPublisher vs JMS" collapsible>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>
                    <code>ApplicationEventPublisher</code>
                  </strong>{" "}
                  is Spring’s in-process event bus: <code>publishEvent</code> calls every matching <code>@EventListener</code>{" "}
                  synchronously, on the same thread, in the same transaction, by default. No broker, no queue: with no listener, or
                  mid-restart, the event is gone.
                </>,
                <>
                  <strong>JMS</strong> talks to a real broker (ActiveMQ, Artemis) and supports both semantics as destination types: a{" "}
                  <code>Queue</code> gives each message to one of the competing <code>@JmsListener</code>s; a <code>Topic</code> gives
                  every subscriber a copy, and a durable subscription keeps messages for one that’s offline.
                </>,
              ]}
            />
            <CodeBlock language="kotlin" code={SPRING_CODE} />
            <DataTable columns={["", "ApplicationEventPublisher", "JMS"]} rows={SPRING} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/idempotency/" className={link}>
                    Idempotency
                  </Link>
                  : making the redelivered message harmless.
                </>,
                <>
                  <Link href="/concepts/distributed-transactions/" className={link}>
                    Distributed transactions
                  </Link>
                  : the outbox gets a message into the broker atomically with your database change, and the inbox deduplicates
                  what at-least-once delivery sends twice.
                </>,
                <>
                  <Link href="/concepts/redis-single-threaded/" className={link}>
                    Redis
                  </Link>
                  : offers both shapes, a list as a queue (<code>LPUSH</code>/<code>BRPOP</code>) and <code>PUBLISH</code>/
                  <code>SUBSCRIBE</code> as basic pub/sub.
                </>,
                <>
                  <Link href="/concepts/saga-pattern/" className={link}>
                    Sagas
                  </Link>
                  : choreographed sagas are services reacting to each other’s events over exactly these channels.
                </>,
                <>
                  <Link href="/concepts/websockets/" className={link}>
                    WebSockets
                  </Link>
                  : a cluster of WebSocket servers uses pub/sub as its backplane to reach users connected elsewhere.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </DeliveryProvider>
    </ConceptPage>
  );
}
