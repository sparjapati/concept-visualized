import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { ProsCons } from "@/components/concept/pros-cons";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { DedupLevels } from "@/components/sims/idempotency/dedup-levels";
import { OrderApiSim } from "@/components/sims/idempotency/order-api-sim";
import { ReplayCancel } from "@/components/sims/idempotency/replay-cancel";
import { IdemProvider, ShowMeIdem } from "@/components/sims/idempotency/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { ATOMIC_INSERT_ROWS, CHECK_THEN_INSERT_ROWS } from "@/app/concepts/distributed-transactions/content";
import type { ClientScenario, ServerMode } from "@/lib/sim/idempotency";
import { conceptMetadata } from "@/lib/metadata";
import {
  ATOMIC_SQL,
  CONSUME_SQL,
  DEDUP_OPTIONS,
  DEDUP_ROWS,
  ELEVATOR_ANALOGY,
  IDS,
  KEY_OPTIONS,
  KEY_ROWS,
  LEVELS,
  MECHANISMS,
  PITFALLS,
  RACE_SQL,
  TAKEAWAYS,
  WRISTBAND_ANALOGY,
} from "./content";

const SLUG = "idempotency";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ mode, scenario, children }: { mode: ServerMode; scenario: ClientScenario; children: React.ReactNode }) {
  return <ShowMeIdem action={{ type: "setVariant", variant: { mode, scenario }, play: true }}>{children}</ShowMeIdem>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function IdempotencyPage() {
  return (
    <ConceptPage slug={SLUG}>
      <IdemProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Insanity is doing the same thing over and over again and expecting different results.”</p>
          <p className="mt-1 text-sm">Widely misattributed to Albert Einstein</p>
          <p className="mt-2 text-sm italic text-pretty">
            Idempotency is the sane inverse: do the same thing over and over and expect exactly the same result.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <OrderApiSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What it means">
              <p>
                An operation is <strong>idempotent</strong> if doing it once and doing it many times, with the same input, leave
                the system in exactly the same end state. Repeating it doesn’t pile up extra side effects.
              </p>
              <Analogy items={ELEVATOR_ANALOGY} />
            </Section>

            <Section id="where-it-shows-up" title="Where it shows up">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>HTTP methods.</strong> <code>PUT</code> and <code>DELETE</code> are idempotent by convention:{" "}
                    <code>PUT /users/5 {"{name: \"Alex\"}"}</code> once or five times leaves user 5 named Alex.{" "}
                    <code>POST /orders</code> is not: three calls create three orders. That’s why retrying a <code>POST</code>{" "}
                    is dangerous: the client can’t tell whether the first one succeeded before the connection dropped.
                  </>,
                  <>
                    <strong>Idempotency keys</strong> are the standard fix: a unique key per logical operation, sent in a
                    header (<code>Idempotency-Key: …</code>). The server remembers the keys it has processed and, on a repeat,
                    returns the original result instead of running again.
                  </>,
                  <>
                    <strong>Message processing.</strong> Brokers usually guarantee only at-least-once delivery, so the same
                    event can be processed twice. A “release reserved stock” handler must not release twice for one event, or
                    inventory drifts upward with every duplicate, which is why{" "}
                    <Link href="/concepts/saga-pattern/#idempotency" className={link}>
                      saga compensations
                    </Link>{" "}
                    need this property.
                  </>,
                ]}
              />
              <p>
                The sim follows one click on Pay through an order API that issues an idempotency key when the checkout page
                loads. Pick how the server handles the key and what goes wrong, then press Play, or use the buttons below.
              </p>
              <Show mode="no-key" scenario="lost-response">
                Show me: a retried POST with no key
              </Show>
            </Section>

            <Section id="keys" title="Client-generated vs server-issued keys, and a common bug">
              <p>
                Keys are usually generated by the <strong>client</strong>: a random UUID, no round trip needed. That’s what Stripe
                and most payment APIs do. The alternative is a <strong>server-issued</strong> key: the client asks for one first
                (say when the “add order” page loads), and attaches it to the real request. It costs a round trip, but the server
                can refuse any key it never issued, and the key can carry server-side context such as a reserved slot.
              </p>
              <p>
                Either way, the server’s check needs <strong>three outcomes, not two</strong>:
              </p>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  <strong>Key exists, unused</strong> → process the request, then atomically mark the key consumed and store the
                  response (the new order ID) against it.
                </li>
                <li>
                  <strong>Key exists, already consumed</strong> → don’t reprocess: return the <em>same stored response</em> as
                  the first time.
                </li>
                <li>
                  <strong>Key doesn’t exist or has expired</strong> → reject.
                </li>
              </ol>
              <Row>
                <Show mode="three-outcomes" scenario="lost-response">
                  Show me: three outcomes, lost response
                </Show>
              </Row>
              <p>
                The bug is “if it exists, process; otherwise discard”. The order succeeds, the response is lost, and the client
                resubmits with the same key. If the key still just “exists”, the server processes it again: a second order.
              </p>
              <Row>
                <Show mode="exists-process" scenario="lost-response">
                  Show me: exists → process
                </Show>
              </Row>
              <p>
                Deleting the key right after use is no better. The retry finds no key and is discarded, so the client thinks
                the order <em>failed</em>, starts again with a new key, and creates a genuinely duplicate order: the opposite of
                the goal. Storing the result against the consumed key and replaying it is what closes the loop.
              </p>
              <Row>
                <Show mode="delete-after-use" scenario="lost-response">
                  Show me: delete after use
                </Show>
              </Row>
              <p>
                The check-flip-store sequence must also be atomic against two near-simultaneous requests, such as a
                double-click. A conditional update lets only one of them win:
              </p>
              <CodeBlock language="sql" caption="Consuming a key" code={CONSUME_SQL} />
              <Row>
                <Show mode="exists-process" scenario="double-click">
                  Show me: a double-click, check then act
                </Show>
                <Show mode="three-outcomes" scenario="double-click">
                  Same, with the conditional update
                </Show>
              </Row>
              <p>
                And whatever the server does, a retry must reuse the <em>same</em> key. A retry under a new key is a new
                operation.
              </p>
              <Show mode="three-outcomes" scenario="new-key-retry">
                Show me: a retry with a fresh key
              </Show>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="how-to" title="How to make an operation idempotent">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Prefer “set to X” over “change by X”.</strong> <code>status = CANCELLED</code> twice gives the same result;{" "}
                  <code>stock -= 1</code> twice for one event double-decrements. <code>SET</code> is naturally idempotent;{" "}
                  <code>INCR</code>/<code>DECR</code> are not.
                </>,
                <>
                  <strong>Track a unique ID for each logical operation</strong> (an idempotency key, a message ID) and skip
                  processing if it was already handled.
                </>,
                <>
                  <strong>Guard mutations with a state check</strong> (“only cancel if not already cancelled”) instead of
                  applying the change unconditionally every time the handler runs.
                </>,
              ]}
            />
            <ReplayCancel />
            <SubHeading>The concrete mechanisms</SubHeading>
            <DataTable columns={["Mechanism", "How it works"]} rows={MECHANISMS} />
            <Analogy items={WRISTBAND_ANALOGY} />
          </Section>

          <Section id="at-least-once" title="Why distributed systems settle for at-least-once">
            <p>Every hop between services has to choose what happens when it’s unsure whether a message got through:</p>
            <ProsCons
              prosLabel="At-most-once: send once, never retry"
              consLabel="At-least-once: retry until acknowledged"
              pros="Nothing is ever duplicated, but anything lost stays lost. Fine for metrics, not for payments."
              cons="Nothing is lost, but anything whose acknowledgement was lost is sent again."
            />
            <p>
              For business data, losing a message is worse than seeing it twice, so Kafka consumers, outbox publishers, HTTP
              clients with retries and saga orchestrators all default to at-least-once.{" "}
              <strong>Duplicates are part of normal operation, and idempotency is how the receiver absorbs them.</strong> The same
              operation arrives twice in three ways:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>A lost response after a successful commit.</strong> The work is done, but the caller can’t know, so it
                  retries. That’s the sim’s “lost response” run.
                </>,
                <>
                  <strong>A duplicate message.</strong> A Kafka consumer processes <code>PaymentCompleted</code> event{" "}
                  <code>e-77</code> and commits its transaction, then crashes before committing the offset. On restart Kafka
                  delivers <code>e-77</code> again: the same message, with the same event ID.
                </>,
                <>
                  <strong>A duplicate business operation.</strong> The same intent arrives as two <em>different</em> messages: a
                  double-click on Pay, a buggy producer re-emitting <code>OrderPlaced</code> with a fresh event ID, or an outbox
                  row re-published after a manual re-drive. The event IDs differ; the order is the same.
                </>,
              ]}
            />
          </Section>

          <Section id="message-vs-business" title="Message-level vs business-level idempotency">
            <DataTable columns={["", "Message-level", "Business-level"]} rows={LEVELS} />
            <p>
              <strong>Why the event ID alone isn’t enough.</strong> If Payment Service dedups only on event ID, a producer that
              emits <code>OrderPlaced</code> for order 42 twice, as <code>e-77</code> and <code>e-91</code>, gets both through
              the inbox, and the customer is charged twice. The fix is to make the <em>business</em> operation unique:{" "}
              <code>UNIQUE (order_id)</code> on <code>payments</code>, or <code>UNIQUE (order_id, attempt_no)</code> if retried
              payments after a decline are legitimate.
            </p>
            <DedupLevels />
            <p>
              The inbox stays useful as a cheap first filter and for operations with no natural key, but{" "}
              <strong>the business constraint is the real guarantee</strong>. The identifiers in a checkout, and what each one
              protects:
            </p>
            <DataTable columns={["ID", "Generated by", "Uniquely identifies", "Use it to dedup"]} rows={IDS} />
            <p>
              Generating the payment ID <em>before</em> the call matters: if Payment Service generated it, a retry after a lost
              response couldn’t refer to the payment it may already have created.
            </p>
          </Section>

          <Section id="race" title="The check-then-insert race">
            <p>The intuitive implementation is a race:</p>
            <CodeBlock language="sql" caption="Check, then insert" code={RACE_SQL} />
            <p>
              Under the default <code>READ COMMITTED</code> isolation neither transaction can see the other’s uncommitted insert,
              so both checks pass. Adding application-level locking around it just moves the problem. Let{" "}
              <strong>one atomic statement backed by a unique constraint</strong> decide:
            </p>
            <CodeBlock language="sql" caption="The constraint decides" code={ATOMIC_SQL} />
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Check, then insert: both requests charge</p>
                <DataTable caption="Check, then insert: both requests charge" columns={["t", "Request A", "Request B"]} rows={CHECK_THEN_INSERT_ROWS} />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Atomic insert: the constraint decides</p>
                <DataTable caption="Atomic insert: the constraint decides" columns={["t", "Request A", "Request B"]} rows={ATOMIC_INSERT_ROWS} />
              </div>
            </div>
            <p>
              When A and B race, PostgreSQL makes B’s insert <strong>wait</strong> on A’s uncommitted conflicting row. If A
              commits, B’s insert becomes a no-op; if A rolls back, B’s proceeds. Exactly one wins, with no gap between the check
              and the write. Prefer <code>ON CONFLICT DO NOTHING</code> to catching a unique-violation exception: in PostgreSQL an
              error aborts the whole surrounding transaction unless it’s wrapped in a savepoint.
            </p>
          </Section>

          <Section id="retries" title="Idempotency, retries and compensation">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Retries are only safe if the retried operation is idempotent.</strong> Retry with the <em>same</em>{" "}
                  key every time; a retry that generates a new key is a new operation.
                </>,
                <>
                  <strong>Compensations are retried too</strong>, so they need their own idempotency: one refund per{" "}
                  <code>payment_id</code>, and release only <code>WHERE status = &apos;RESERVED&apos;</code>, as the{" "}
                  <Link href="/concepts/saga-pattern/#idempotency" className={link}>
                    saga page
                  </Link>{" "}
                  shows.
                </>,
                <>
                  <strong>Forward and compensating actions must agree on identity.</strong> The refund references the original{" "}
                  <code>payment_id</code>, so a duplicate refund can be recognised, and a refund can’t be issued for a payment
                  that never happened.
                </>,
              ]}
            />
          </Section>

          <Section id="exactly-once" title="Why exactly-once across independent systems is so hard">
            <p>
              To process a message exactly once, a consumer would have to <strong>apply the effect</strong> and{" "}
              <strong>acknowledge the message</strong> as one atomic step. Those are writes to two systems, its database and the
              broker’s offset log, and without a transaction spanning both (2PC, which Kafka doesn’t offer with external
              databases) there’s always a gap. Ack first and crash: the effect is lost. Apply first and crash: the message is
              redelivered. The same holds for any HTTP call whose response can be lost.
            </p>
            <p>What is achievable is narrower:</p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Exactly-once within one system.</strong> Kafka transactions make “consume from topic A, produce to topic
                  B, commit the offset” atomic, as long as everything stays inside Kafka.
                </>,
                <>
                  <strong>Effectively-once across systems.</strong> At-least-once delivery plus idempotent receivers (inbox and
                  business constraints): the message may arrive several times, but the <em>effect</em> happens once.
                </>,
              ]}
            />
            <FlowChain
              label="Effectively-once"
              steps={[
                { label: "At-least-once delivery", detail: "never lost, maybe twice", tone: "primary" },
                { label: "Idempotent receivers", detail: "a repeat changes nothing", tone: "primary" },
                { label: "Effectively-once", tone: "success" },
              ]}
            />
            <p>
              The{" "}
              <Link href="/concepts/distributed-transactions/" className={link}>
                distributed transactions
              </Link>{" "}
              page shows how this fits with sagas, the{" "}
              <Link href="/concepts/distributed-transactions/#inbox" className={link}>
                transactional inbox
              </Link>{" "}
              and outbox, and{" "}
              <Link href="/concepts/distributed-transactions/#fencing-tokens" className={link}>
                fencing tokens
              </Link>
              , and why an idempotent receiver is the last line of defence even with leases.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Client-generated or server-issued keys?</SubHeading>
          <DecisionTable options={KEY_OPTIONS} rows={KEY_ROWS} />
          <SubHeading>Deduplicate by event ID or by business key?</SubHeading>
          <DecisionTable options={DEDUP_OPTIONS} rows={DEDUP_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Usually both: the inbox as a cheap filter for redelivered messages, and a unique constraint on the business key
              as the guarantee.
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
                  Crash recovery replays a write-ahead log that may already be partly applied, so replay must be idempotent;
                  databases get that from a per-page log sequence number.
                </>,
                <>
                  Fencing tokens are the same concern: a paused lock holder must not be able to apply a stale write when it
                  wakes up.
                </>,
                <>
                  Over HTTP, <code>Idempotency-Key</code> and the conditional headers (<code>If-Match</code>) give you
                  optimistic concurrency.
                </>,
                <>
                  An L7 load balancer can only{" "}
                  <Link href="/concepts/load-balancing-l4-vs-l7/#l7" className={link}>
                    retry a request on another backend
                  </Link>{" "}
                  safely when the request is idempotent.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </IdemProvider>
    </ConceptPage>
  );
}
