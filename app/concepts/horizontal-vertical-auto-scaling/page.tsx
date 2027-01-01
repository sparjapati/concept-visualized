import { Analogy } from "@/components/concept/analogy";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { FleetSim, ScalingProvider, ScalingSim, ShowScaling } from "@/components/sims/scaling/scaling-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { defaults } from "@/lib/sim/scaling";
import { DECISIONS, OPTIONS, SIGNALS, PITFALLS, TAKEAWAYS } from "./content";

const slug = "horizontal-vertical-auto-scaling";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function ScalingPage() {
  return (
    <ConceptPage slug={slug}>
      <ScalingProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><ScalingSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="spike" title="Why did 10,000 requests fail after we added servers?">
              <p>
                A ticket sale opens at 40 seconds. Traffic jumps from 300 to 900 requests per second.
                Two servers can each handle 200. The autoscaler immediately orders four more, but they take
                20 seconds to start. For that entire interval the service falls short by 500 requests per second.
              </p>
              <ShowScaling action={{ ...defaults, index: 4 }}>Show me the first surge</ShowScaling>
              <p>
                Move the slider to 60 seconds. Six servers are ready, the red bars disappear and capacity reaches
                1,200 requests per second. The earlier failures still count. Choose a startup time of zero to isolate
                the cost of waiting for new capacity.
              </p>
              <Analogy items={[
                { analogy: "A checkout lane gets a faster scanner", stands_for: "vertical scaling" },
                { analogy: "The shop opens more lanes", stands_for: "horizontal scaling" },
                { analogy: "A manager opens lanes when queues grow", stands_for: "reactive autoscaling" },
                { analogy: "Cashiers need time to sign in before serving anyone", stands_for: "startup lag" },
              ]} />
            </Section>
            <Section id="controller" title="How many instances should start?">
              <p>
                The lab targets 150 requests per second on each server, leaving 25% of its 200/s capacity free.
                At 900/s, divide 900 by 150 and round up to get six. The controller subtracts both ready and starting
                instances before ordering more. Otherwise it could order the same four again at the next check.
              </p>
              <p className="rounded-lg bg-muted p-4 font-mono text-sm">target = clamp(ceil(demand / 150), 2, 8)</p>
              <p>
                Every bar covers ten seconds. The controller sees incoming demand at the start of each bar.
                Green slots are ready, orange slots are starting. The black or white dash shows usable capacity.
                Try <strong>Fixed</strong> to keep two servers throughout, then compare total failures and instance-seconds.
                One server provisioned for ten seconds costs ten instance-seconds in this model.
              </p>
              <p>
                The real <a className={link} href="https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/">Kubernetes Horizontal Pod Autoscaler</a>{" "}
                uses a ratio of measured to desired metrics. Readiness, missing samples and stabilization affect its decisions.
                This lab uses a simplified request-rate controller.
              </p>
            </Section>
            <Section id="prediction" title="Can we start before the sale?" collapsible>
              <p>
                A scheduled rule can prepare for a known launch. Predictive scaling learns recurring patterns from past demand.
                The lab supplies an illustrative forecast and looks ahead by one startup interval.
                At 20 seconds it already sees the expected peak at 40 seconds.
              </p>
              <ShowScaling action={{ ...defaults, policy: "predictive", index: 2 }}>Start four servers early</ShowScaling>
              <p>
                Now add the unexpected spike. Demand reaches 1,500/s at 60 seconds. Six servers cover only 1,200/s.
                The reactive part orders two more, but by the time they arrive the surprise is over.
                A forecast helps with recurring load. For unpredictable spikes, keep some spare capacity and bound the work you accept.
              </p>
              <ShowScaling action={{ ...defaults, policy: "predictive", surprise: true, index: 6 }}>Miss the forecast</ShowScaling>
              <p>See <a className={link} href="https://docs.aws.amazon.com/autoscaling/ec2/userguide/predictive-scaling-policy-overview.html">EC2 predictive scaling</a> for an example of forecasting from historical demand.</p>
            </Section>
            <Section id="cooldown" title="Should we shrink during a 20-second lull?">
              <p>
                Traffic dips at 80 seconds and rises again at 100. With no scale-in delay the reactive controller
                removes four instances, then spends 20 seconds replacing them. This costs another 10,000 requests.
                Change the delay to 30 seconds and compare the whole-run totals.
              </p>
              <ShowScaling action={{ ...defaults, hold: 0, index: 10 }}>Recreate the second outage</ShowScaling>
              <p>
                The lab waits for continuously low demand before shrinking. It still allows immediate expansion.
                Providers use different controls for warmup, stabilization and cooldown.
                For example, <a className={link} href="https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-scaling-cooldowns.html">EC2 simple scaling cooldowns</a>{" "}
                can pause further scaling actions while a previous change takes effect.
              </p>
            </Section>
            <Section id="bottleneck" title="When adding servers stops helping">
              <p>
                Give the database a ceiling of 600 requests per second. At 900/s, even six warm application servers
                leave 300 requests per second unserved. More workers can add connection pressure to an already busy database.
                Check query cost, caching and <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink> before raising the fleet maximum.
              </p>
              <ShowScaling action={{ ...defaults, policy: "predictive", limit: 600, index: 5 }}>Expose the storage ceiling</ShowScaling>
            </Section>
          </div>
        </div>
      </ScalingProvider>
      <div className="max-w-3xl space-y-14">
        <Section id="directions" title="One larger host or four smaller ones?">
          <p>
            Vertical scaling adds CPU, memory or I/O capacity to one machine. It can keep a large working set local,
            but the largest available host sets a ceiling and resizing may require a restart.
            Horizontal scaling adds machines. It needs a way to divide work and keep state accessible across workers.
            Autoscaling automates capacity changes along either dimension.
          </p>
          <FleetSim />
          <p>
            Compare one host with four units against four hosts with one unit each. Both reach 800/s under ideal conditions.
            Take host 1 offline. The first fleet loses everything, the second retains 600/s.
            A <ConceptLink slug="load-balancing" className={link}>load balancer</ConceptLink> must actually redirect that work.
            The fleet calculator shows steady capacity after rerouting. The{" "}
            <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>failover lab</ConceptLink> covers the transition.
          </p>
          <p>
            A single-threaded task may gain nothing from extra cores. A session kept only in one process can break
            when the next request reaches another host. Move session state to a shared store or design requests
            that carry the state they need, then measure the new dependency.
          </p>
        </Section>
        <Section id="metrics" title="Which signal should drive scaling?">
          <DataTable columns={["Workload", "Start with", "Watch for"]} rows={SIGNALS} />
          <p>Replay production-shaped bursts in a test environment. Measure startup through readiness, check tail latency and verify that removing a worker drains its active work.</p>
        </Section>
      </div>
      <Section id="how-to-decide" title="How to decide whether to scale up or out">
        <DecisionTable options={OPTIONS} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
