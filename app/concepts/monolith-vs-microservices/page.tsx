import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { AvailabilityChain } from "@/components/sims/monolith/availability-chain";
import { CheckoutSim } from "@/components/sims/monolith/checkout-sim";
import { CheckoutProvider, ShowMeCheckout } from "@/components/sims/monolith/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Arch, Situation } from "@/lib/sim/monolith-vs-microservices";
import { conceptMetadata } from "@/lib/metadata";
import { BOUNDARY_COSTS, DECIDE_OPTIONS, DECIDE_ROWS, KITCHEN_ANALOGY, OFFICE_ANALOGY, PITFALLS, TAKEAWAYS } from "./content";

const SLUG = "monolith-vs-microservices";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ arch, situation, children }: { arch: Arch; situation: Situation; children: React.ReactNode }) {
  return <ShowMeCheckout action={{ type: "set", arch, situation }}>{children}</ShowMeCheckout>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function MonolithPage() {
  return (
    <ConceptPage slug={SLUG}>
      <CheckoutProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“If you can’t build a well-structured monolith, what makes you think microservices are the answer?”</p>
          <p className="mt-1 text-sm">Simon Brown</p>
          <p className="mt-2 text-sm italic text-pretty">
            Splitting a program into services doesn’t remove its complexity; it moves the complexity onto the network, where every call
            can be slow, fail, or half-succeed.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CheckoutSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-a-service-is" title="What “service” means">
              <p>
                When a design says “Order Service” or “Payment Service”, it means a separate running process with its own codebase, its
                own database and its own deploys, that others reach <strong>only over the network</strong> (HTTP, gRPC or a message
                broker), never by calling its functions in memory. Not necessarily a separate machine, but an independent deployable
                unit.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>In a monolith,</strong> OrderService and PaymentService are modules in one running program, sharing its
                    memory and its database. A call between them is an ordinary function call, and if the process crashes, everything goes
                    down together.
                  </>,
                  <>
                    <strong>In microservices,</strong> each is its own process (usually a container), started, scaled and redeployed on
                    its own. Each owns its database, and everyone else goes through its API. A “service” is usually several identical
                    copies behind a{" "}
                    <Link href="/concepts/load-balancing-l4-vs-l7/" className={link}>
                      load balancer
                    </Link>
                    .
                  </>,
                ]}
              />
              <Analogy items={OFFICE_ANALOGY} />
              <p>The sim runs one checkout, Order calling Inventory, Payment and Notify, both ways.</p>
              <Row>
                <Show arch="monolith" situation="normal">
                  Show me: a monolith checkout
                </Show>
                <Show arch="microservices" situation="normal">
                  Show me: the same as services
                </Show>
              </Row>
            </Section>

            <Section id="network-costs" title="What the network boundary costs">
              <p>Every arrow between two services is a network call, and network calls behave nothing like function calls:</p>
              <DataTable columns={["", "Function call (monolith)", "Network call (microservices)"]} rows={BOUNDARY_COSTS} />
              <p>
                The ambiguous timeout is why{" "}
                <Link href="/concepts/idempotency/" className={link}>
                  idempotency
                </Link>{" "}
                matters, and the lost transaction is why{" "}
                <Link href="/concepts/saga-pattern/" className={link}>
                  sagas
                </Link>{" "}
                and the{" "}
                <Link href="/concepts/outbox-inbox/" className={link}>
                  outbox
                </Link>{" "}
                exist.
              </p>
              <SubHeading>Availability compounds</SubHeading>
              <p>
                A request that synchronously needs five services, each up 99.9% of the time (about 43 minutes down a month), succeeds
                only 0.999⁵ ≈ <strong>99.5%</strong> of the time: about 3.6 hours a month. Latency tails compound the same way: the more
                services a request touches, the likelier one is having a{" "}
                <Link href="/concepts/latency-percentiles/" className={link}>
                  slow moment
                </Link>
                .
              </p>
              <AvailabilityChain />
              <p>
                The defences: a <strong>timeout on every call</strong>, retries with backoff and jitter on idempotent calls only,{" "}
                <strong>circuit breakers</strong> that fail fast instead of piling up waiting threads, and making calls{" "}
                <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                  asynchronous
                </Link>{" "}
                where the user doesn’t need to wait.
              </p>
              <Row>
                <Show arch="monolith" situation="payment-slow">
                  Show me: slow provider, monolith
                </Show>
                <Show arch="microservices" situation="payment-slow">
                  Show me: slow provider, services
                </Show>
              </Row>
            </Section>

            <Section id="shared-process" title="What a shared process costs instead">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>One module’s leak or runaway loop takes down every feature,</strong> because they share one heap and one CPU.
                    An ordinary exception does not: it fails only that request.
                  </>,
                  <>
                    <strong>One slow dependency can exhaust the shared thread pool,</strong> so unrelated pages slow down too, unless
                    calls to it get their own pool (a bulkhead).
                  </>,
                  <>
                    <strong>Every change ships with everyone else’s:</strong> a one-line payment fix means rebuilding, retesting and
                    redeploying the whole application on the shared release train.
                  </>,
                ]}
              />
              <Row>
                <Show arch="monolith" situation="payment-leak">
                  Show me: a leak in a monolith
                </Show>
                <Show arch="microservices" situation="payment-leak">
                  Show me: a leak in one service
                </Show>
                <Show arch="monolith" situation="ship-fix">
                  Show me: shipping a fix
                </Show>
              </Row>
            </Section>

            <Section id="distributed-monolith" title="The distributed monolith: the worst of both">
              <p>
                Splitting the code without splitting the coupling produces a <strong>distributed monolith</strong>: services that must
                deploy together because a change in one breaks the others, services that read each other’s tables directly, or long
                chains of synchronous calls where every service must be up for anything to work. You pay every network cost above and
                get none of the independence.
              </p>
              <Callout emphasis>The test of a real boundary: can this service be changed, deployed and scaled without coordinating with any other team?</Callout>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: monolith or microservices?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="earn-them" title="You earn microservices; you don’t start with them">
            <p>
              Most teams are better off starting with a <strong>modular monolith</strong>: one process and one database, but code in
              well-bounded modules that talk through each other’s public interface, never reaching into another module’s classes or
              tables. ArchUnit tests or Spring Modulith can fail the build when one module touches another’s internals, so the
              boundaries stay real.
            </p>
            <p>
              Extract a module into a service when a specific pain demands it: it must scale far beyond the rest, its team’s deploys keep
              colliding with everyone else’s, or its failures keep taking down unrelated features. A clean module boundary makes that
              cheap; boundaries drawn before the domain is understood harden into separate databases and cost more than they save.
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>Segment</strong> (“Goodbye Microservices”, 2018) merged over a hundred per-destination services back into one.
                </>,
                <>
                  <strong>Amazon Prime Video</strong> (2023) moved a video-quality monitoring system from distributed serverless parts
                  into a single process and cut its infrastructure cost by over 90%.
                </>,
                <>
                  <strong>Shopify</strong> runs one of the largest Rails codebases as a deliberately modular monolith, and{" "}
                  <strong>Basecamp</strong> has always been a monolith by choice (“The Majestic Monolith”).
                </>,
              ]}
            />
            <Analogy items={KITCHEN_ANALOGY} />
            <SubHeading>Extracting a service: the strangler fig</SubHeading>
            <p>
              Don’t rewrite. Put a routing layer in front, build the new service for one slice of functionality, route that slice to it,
              and repeat until the old code for that area can be deleted. The data is the hard part: the new service needs its own copy
              of the data it owns, kept in sync during the move, often through the outbox or change data capture.
            </p>
            <SubHeading>Conway’s law</SubHeading>
            <p>
              Organisations design systems that mirror their own communication structure. Service boundaries that don’t match team
              boundaries force constant cross-team coordination, the very thing microservices were meant to remove, which is why team
              structure tops the checklist.
            </p>
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  The{" "}
                  <Link href="/concepts/saga-pattern/" className={link}>
                    saga pattern
                  </Link>
                  : why “create order, reserve stock, charge payment” can’t be one transaction once the steps live in separate services.
                </>,
                <>
                  <Link href="/concepts/outbox-inbox/" className={link}>
                    Outbox and inbox
                  </Link>
                  : publishing a service’s events reliably alongside its own database change.
                </>,
                <>
                  <Link href="/concepts/message-queue-vs-pubsub/" className={link}>
                    Message queue vs pub/sub
                  </Link>
                  : taking calls off the synchronous path.
                </>,
                <>
                  <Link href="/concepts/distributed-transactions/" className={link}>
                    Distributed transactions
                  </Link>
                  : what consistency is still possible across services.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </CheckoutProvider>
    </ConceptPage>
  );
}
