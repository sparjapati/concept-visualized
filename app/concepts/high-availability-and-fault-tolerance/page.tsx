import { Analogy } from "@/components/concept/analogy";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { AvailabilityProvider, AvailabilitySim, BudgetSim, ShowAvailability } from "@/components/sims/availability/availability-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { DECISIONS, PITFALLS, TAKEAWAYS, TIMELINE } from "./content";

const slug = "high-availability-and-fault-tolerance";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function AvailabilityPage() {
  return (
    <ConceptPage slug={slug}>
      <AvailabilityProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><AvailabilitySim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="availability" title="What does a customer see when a server fails?">
              <p>
                A shop gets 400 product requests a second. Two servers split them evenly. One loses power.
                The other can handle all 400, yet 200 customers a second initially see errors. Why?
                The router still sends half the requests to the dead server until its health checks catch up.
              </p>
              <ShowAvailability action={{ preset: "failure" }}>Show me the first second</ShowAvailability>
              <p>
                Move time to 4 seconds. The service is back at full throughput, but 800 attempts have already failed.
                The lab counts each attempt once, with no queues or retries. Changing a setting replays the incident
                from the start with that configuration.
              </p>
              <p>
                <strong>High availability</strong> describes how often users get acceptable service over a period.
                <strong> Fault tolerance</strong> describes which faults a design can absorb while still meeting a
                stated requirement. This shop can keep some traffic flowing through a server crash.
                It fails a stricter requirement that every request succeed during that crash.
              </p>
              <Analogy items={[
                { analogy: "Two checkout lanes serve shoppers", stands_for: "active-active servers" },
                { analogy: "A supervisor notices a broken till and redirects the queue", stands_for: "failure detection and rerouting" },
                { analogy: "Both tills need the same payment terminal", stands_for: "shared dependency" },
              ]} />
            </Section>

            <Section id="failover" title="What changes when B is on standby?">
              <p>
                With a single server, detection tells you the service is down. Recovery still needs a replacement.
                In <strong>active-passive</strong> mode, B is ready to take over after promotion.
                In <strong>active-active</strong> mode, B already handles live requests.
              </p>
              <ShowAvailability action={{ preset: "standby" }}>Show me the promotion gap</ShowAvailability>
              <p>
                Compare both modes at 400 requests per second with server A down. These illustrative timings include
                routing changes in the detection interval. Actual timings depend on probe frequency, thresholds and readiness.
              </p>
              <DataTable columns={["Elapsed", "Active-passive", "Active-active"]} rows={TIMELINE} />
              <p>
                A <ConceptLink slug="load-balancing" className={link}>load balancer</ConceptLink> can redirect new requests
                once it removes A. With <ConceptLink slug="dns" className={link}>DNS failover</ConceptLink>, some clients
                keep the previous address until their cache expires. Existing connections may need to reconnect in either case.
              </p>
            </Section>

            <Section id="domains" title="Which failures can reach both replicas?">
              <p>
                A failure domain is a group of resources that one incident can disable together.
                Two processes on one machine survive a process crash differently from a machine failure.
                Two machines in one zone can share power or network infrastructure.
              </p>
              <ShowAvailability action={{ preset: "zone" }}>Lose both servers in zone 1</ShowAvailability>
              <p>
                Select <strong>Place B in zone 2</strong>. The same zone outage now leaves a working path.
                Next, break the database. Both application servers are healthy, but every product request needs that one database.
                It is a single point of failure.
              </p>
              <ShowAvailability action={{ preset: "database" }}>Fail the shared database</ShowAvailability>
              <p>
                Trace every required hop, including the router, identity service and storage. The lab assumes a working router
                and treats database failure separately from zone loss. Real deployments also share software releases,
                configuration and credentials. One bad rollout can cross zone boundaries.
              </p>
            </Section>

            <Section id="capacity" title="Can the survivor carry peak traffic?">
              <p>
                Raise demand to 800 requests per second. Normally each server handles 400 of its 500 slots.
                After a zone failure the survivor lacks capacity for 300 requests every second, even after routing settles.
              </p>
              <ShowAvailability action={{ preset: "peak" }}>Send peak traffic to one survivor</ShowAvailability>
              <p>
                Turn on <strong>Skip recommendations under load</strong>. In this example, omitting an expensive optional
                feature raises capacity to 800. Orange counts reduced responses. The product details still load.
                A missing payment confirmation cannot safely be treated the same way.
              </p>
              <p>
                For identical servers with capacity C and peak demand D, surviving one server loss needs at least
                <strong> ceil(D / C) + 1</strong> servers under ideal balancing. Here that means three servers.
                For a whole zone loss, subtract the largest zone’s capacity instead. Leave extra room for uneven traffic
                and slow requests. See <a className={link} href="https://docs.aws.amazon.com/wellarchitected/2023-04-10/framework/rel_withstand_component_failures_static_stability.html">AWS on static stability</a>.
              </p>
            </Section>
          </div>
        </div>
      </AvailabilityProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="budget" title="How much does a partial outage cost?">
          <p>
            For a request-based service level objective, divide good requests by eligible requests.
            Define “good” before the incident. A product response might need the correct price and stock status
            within 300 ms while recommendations are optional.
          </p>
          <p>
            At 99.99% the allowed failure share is 0.01%. With steady traffic over 30 days, that equals
            259.2 seconds of total outage. Losing half the traffic for ten minutes costs 300 equivalent seconds.
            The service stayed online throughout and still exceeded its budget.
          </p>
          <BudgetSim />
          <p>
            If traffic varies, count actual failed requests over the full window. A minute at peak can cost more
            than an hour overnight. Compare the <a className={link} href="https://sre.google/sre-book/availability-table/">Google SRE availability table</a>.
          </p>
        </Section>
        <Section id="state" title="Why database failover needs another check">
          <p>
            A missed heartbeat could mean the primary crashed or that the standby lost its network path to it.
            Promoting a second writer while the first still accepts writes can produce conflicting histories.
            Use an ownership protocol that prevents the previous writer from making further changes, for example
            a fencing token checked by storage.
          </p>
          <p>
            With asynchronous <ConceptLink slug="database-scaling" className={link}>replication</ConceptLink>,
            the new primary may also lack acknowledged writes. Decide how much data loss the operation can tolerate.
            A backup provides a recovery path when corruption reaches every replica.
          </p>
        </Section>
        <Section id="recovery" title="How to rehearse recovery">
          <ol className="list-decimal space-y-3 pl-5">
            <li>Choose a user operation and record its success rate, latency and correctness under representative peak load.</li>
            <li>In an isolated test environment, remove one instance, then a whole zone. Measure time to detection, time to full throughput and total failed requests.</li>
            <li>Slow a dependency. Check that bounded <ConceptLink slug="retries-backoff-jitter" className={link}>retries</ConceptLink> and a <ConceptLink slug="circuit-breaker" className={link}>circuit breaker</ConceptLink> protect the remaining capacity.</li>
            <li>Restore the failed node, verify its state and warm its caches before gradually reintroducing traffic. Check for duplicate or missing writes.</li>
          </ol>
          <p>For more on reduced responses and overload, see <a className={link} href="https://sre.google/sre-book/handling-overload/">Google SRE on handling overload</a>.</p>
        </Section>
      </div>
      <Section id="how-to-decide" title="How to choose a redundancy strategy">
        <DecisionTable options={["Single", "Active-passive", "Active-active"]} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
