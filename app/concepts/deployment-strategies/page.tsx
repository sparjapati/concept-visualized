import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { DeploymentSim, ExpandContract, MixedVersionCurve } from "@/components/sims/deployment/deployment-sim";
import { DeploymentProvider, ShowDeployment } from "@/components/sims/deployment/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import type { RollingKey, Variant } from "@/lib/sim/deployment";
import { CANARY_YAML, DECISIONS, GATE_KOTLIN, OPTIONS, PITFALLS, ROLLING_YAML, TAKEAWAYS } from "./content";

const slug = "deployment-strategies";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

const show = ({ rolling = "25-25", ...v }: Omit<Variant, "rolling"> & { rolling?: RollingKey }) => ({ type: "setVariant" as const, variant: { ...v, rolling }, play: true });

export default function DeploymentStrategiesPage() {
  return (
    <ConceptPage slug={slug}>
      <DeploymentProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><DeploymentSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="Replacing v1 while users keep arriving">
              <p>
                Eight instances sit behind a <ConceptLink slug="load-balancing" className={link}>load balancer</ConceptLink> and
                serve 900 requests per second. You have built v2. Every instance must end up running it, but each new one needs
                20 seconds to start and pass its readiness check. And v2 might be broken.
              </p>
              <p>
                A deployment strategy decides three things: which instances are replaced when, how much traffic each version gets
                along the way, and how you get back to v1 if v2 is bad. The lab computes what each choice costs: requests dropped for
                lack of capacity, requests that hit the bug, extra instances you pay for, and how long the rollout and the rollback take.
              </p>
              <Analogy
                intro="A restaurant changes a recipe during service."
                items={[
                  { analogy: "Close the restaurant, retrain every cook, reopen", stands_for: "recreate: downtime" },
                  { analogy: "Retrain cooks one or two at a time while the kitchen keeps cooking", stands_for: "rolling update: old and new recipe served together" },
                  { analogy: "Staff a second kitchen with the new recipe and redirect waiters in one go", stands_for: "blue-green: a router switch, double the staff" },
                  { analogy: "Serve the new dish to one table in a hundred and watch the complaints", stands_for: "canary: a small traffic weight and an analysis gate" },
                  { analogy: "Waiters finish the plates already in their hands before the old kitchen closes", stands_for: "connection draining" },
                ]}
              />
            </Section>

            <Section id="recreate" title="Recreate: simple, with downtime">
              <p>
                The simplest way is to stop everything and start v2. Kubernetes calls this the <code>Recreate</code> strategy:
                all existing pods are killed before new ones are created. Nothing ever runs two versions at once, which is why
                it is still used when two versions must never coexist, such as a single-writer consumer.
              </p>
              <ShowDeployment action={show({ strategy: "recreate", release: "good" })}>Show me a recreate</ShowDeployment>
              <p>
                The cost is plain on the traffic bar: for the 20 seconds the new pods take to start, nothing serves, and 18,000 requests
                are dropped. If v2 turns out bad, going back is a second outage of the same length.
              </p>
            </Section>

            <Section id="rolling" title="Rolling update: no downtime, but mixed versions">
              <p>
                <strong>Limitation it fixes:</strong> recreate&apos;s outage. A rolling update replaces instances a few at a time, so some
                are always serving. It is the Kubernetes default. Two numbers bound it:
              </p>
              <BulletList spacing="relaxed" items={[
                <><code>maxSurge</code>: how many pods above the desired count may exist (default 25%, rounded up: 2 of 8).</>,
                <><code>maxUnavailable</code>: how many of the desired pods may be unavailable (default 25%, rounded down: 2 of 8). They can&apos;t both be 0.</>,
              ]} />
              <p>
                Only <em>ready</em> pods count as available, so the controller waits for readiness before removing more old pods.
                A new version that never becomes ready stalls the rollout with old pods still serving. After{" "}
                <code>progressDeadlineSeconds</code> (default 600) Kubernetes reports it as failed, but it does not roll back on its own.
              </p>
              <ShowDeployment action={show({ strategy: "rolling", release: "good" })}>Show me the default rolling update</ShowDeployment>
              <p>
                The default needs 2 extra instances and finishes at 60 seconds with nothing dropped. Try <strong>0 / 50%</strong>: no extra
                instances, but only 4 pods serve at times, and 13,500 requests are dropped because the remaining pods can&apos;t carry
                the load. <strong>1 / 0</strong> is the gentlest, one extra pod, but takes 160 seconds.
              </p>
              <p>
                <strong>What it costs:</strong> while it runs, v1 and v2 both serve, so every user may hit either. A readiness probe
                does not notice a v2 that returns errors, so the rollout carries on.
              </p>
              <ShowDeployment action={show({ strategy: "rolling", release: "errors" })}>Ship a buggy v2 with a rolling update</ShowDeployment>
              <p>
                A service-wide alert fires at 30 seconds. The lab gives the on-call engineer 30 seconds to decide, and{" "}
                <code>kubectl rollout undo</code> starts at 60 seconds. An undo is just another rolling update back to the old template,
                with the same limits, so v2 keeps serving until 110 seconds. 5,400 requests fail.
              </p>
            </Section>

            <Section id="blue-green" title="Blue-green: instant switch, double the fleet">
              <p>
                <strong>Limitation it fixes:</strong> the rolling update&apos;s mixed versions and slow rollback. Blue-green runs a complete
                second fleet (green) next to the live one (blue), checks it while it gets no users, then points the router at green
                in one step. Rolling back is pointing it back at blue, as long as blue is still running.
              </p>
              <ShowDeployment action={show({ strategy: "blue-green", release: "errors" })}>Switch to a buggy green</ShowDeployment>
              <p>
                Traffic never mixes: v2 gets 0%, then 100%. Rollback takes no time at all at 60 seconds. But every user was on v2 from
                the switch, so 3,600 requests failed, as many as with recreate. And the fleet briefly doubled: +8 instances,
                640 extra instance-seconds with the old fleet kept for 60 seconds.
              </p>
              <p>
                Keeping blue is what makes the fast rollback possible. Argo Rollouts scales the old ReplicaSet down after{" "}
                <code>scaleDownDelaySeconds</code>, 30 seconds by default, mainly so every node has picked up the new routing first.
                If you want a longer safety net, keep blue longer and pay for it.
              </p>
            </Section>

            <Section id="canary" title="Canary: a small slice and a gate">
              <p>
                <strong>Limitation it fixes:</strong> blue-green exposes every user at once. A canary sends a small share of traffic
                to v2, compares its metrics, and only then increases the share. The name comes from the canaries miners carried to
                detect gas before it harmed people.
              </p>
              <ShowDeployment action={show({ strategy: "canary", release: "good" })}>Walk a good canary to 100%</ShowDeployment>
              <p>
                The lab walks 1% → 10% → 50% → 100%, with 30 seconds of analysis at each weight. Now make v2 buggy:
              </p>
              <ShowDeployment action={show({ strategy: "canary", release: "errors" })}>Ship the buggy v2 as a canary</ShowDeployment>
              <p>
                At 1%, the canary&apos;s own error rate is 10%, above the 1% limit. The gate aborts by itself, the weight goes back to 0
                and the canary pod is removed. 9 requests failed, against 3,600 for blue-green. That is the blast radius argument:
                damage is bounded by the weight and the time to the first failed measurement.
              </p>
              <p>
                The gate must look at the canary, not the whole service. Try the latency regression:
              </p>
              <ShowDeployment action={show({ strategy: "canary", release: "slow" })}>Hide a slow v2 in 1% of traffic</ShowDeployment>
              <p>
                With 1% of requests slow, the service-wide p99 doesn&apos;t move (see{" "}
                <ConceptLink slug="latency-percentiles" className={link}>latency percentiles</ConceptLink>), but the canary&apos;s own p99
                is 900ms and the gate aborts. The Google SRE workbook makes the same point with errors: a 20% error rate on a 5% canary
                is only 1% overall, easy to lose in noise.
              </p>
              <p>
                <strong>What it costs:</strong> time (150 seconds here against 20 for blue-green), per-version metrics, and enough traffic
                for a 1% slice to say anything. In Argo Rollouts a failed analysis aborts the rollout and sets the canary weight back to
                zero; <code>failureLimit</code> defaults to 0, so one failed measurement is enough. By default the stable ReplicaSet stays
                at full size during the update, which is why abort is instant and why the final promotion briefly doubles the fleet.
              </p>
            </Section>
          </div>
        </div>

        <div className="mt-14 max-w-3xl space-y-14">
          <Section id="mixed-versions" title="Two versions at once: N and N−1 compatibility">
            <p>
              Rolling and canary rollouts, and their rollbacks, all run v1 and v2 side by side. If v2 writes something v1 can&apos;t read,
              a user whose requests land on different versions breaks. With a share <em>p</em> of traffic on v2, that happens to
              2 × <em>p</em> × (1 − <em>p</em>) of two-request sessions: zero before and after, worst at 50%.
            </p>
            <MixedVersionCurve />
            <ShowDeployment action={show({ strategy: "rolling", release: "incompatible" })}>Roll out an incompatible v2</ShowDeployment>
            <p>
              The lab&apos;s rolling update loses 21,000 requests, and 13,000 of them come <em>after</em> the alert: the rollback mixes the
              versions again. With 0 / 50% the mix lasts a single tick and 3,000 requests fail without the two-tick alert ever firing.
              Recreate and blue-green lose none, because traffic never mixes. They still share one database, though.
            </p>
            <p>The usual rules for staying compatible across one version:</p>
            <BulletList spacing="relaxed" items={[
                <><strong>APIs:</strong> add optional fields, never rename or remove one in the same release that stops sending it. Readers ignore fields they don&apos;t know.</>,
                <><strong>Messages and events:</strong> consumers on v1 may read events produced by v2 and the reverse, and queued messages outlive the rollout. Version the format and accept both.</>,
                <><strong>Caches and sessions:</strong> a serialized object written by v2 may be read by v1. Change its shape the same way.</>,
                <><strong>Calls between services:</strong> deploy the side that accepts the new shape first, then the side that sends it. <ConceptLink slug="service-discovery" className={link}>Service discovery</ConceptLink> will route callers to both versions while a rollout runs.</>,
              ]} />
          </Section>

          <Section id="schema" title="Database changes: expand, migrate, contract">
            <p>
              Code can be rolled back. A database migration that dropped or renamed a column can&apos;t: v1 would come back to a schema it
              doesn&apos;t understand. Expand and contract, which Martin Fowler calls parallel change, splits one breaking change into steps
              that each keep v1 and v2 working.
            </p>
            <ExpandContract />
            <p>
              Until the contract step, rolling back is just redeploying v1. The contract is shipped separately, once you are sure no v1
              instance and no rollback will need the old shape. For blue-green this is the only way to keep its instant rollback:
              both fleets share one database, so the schema must work for both colours at the moment of the switch.
            </p>
          </Section>

          <Section id="rollback" title="Rollback or roll forward?">
            <p>
              Rolling back means returning to the last good version; rolling forward means shipping a fix as a new version. Rollback
              is the default when the cause isn&apos;t yet known, because v1 is a version that already worked. Roll forward wins when going
              back is worse: the release ran a contract migration, wrote data only v2 understands, or the fix is a one-line change
              that goes through the same pipeline faster than a careful rollback.
            </p>
            <p>
              Either way the rollback path has the same mechanics as the rollout: a rolling undo mixes versions again, a recreate undo
              is another outage, a blue-green undo needs the old fleet still running.
            </p>
            <Callout>
              Feature flags take a step further. The code ships turned off (deploy), and the feature is turned on for some users later
              (release). Turning a flag off undoes the feature in seconds without redeploying, and a flag can stage users the way a
              canary stages traffic. Old flags must be removed, or the combinations become untestable.
            </Callout>
          </Section>

          <Section id="draining" title="Removing an instance without cutting requests">
            <p>
              Every strategy removes instances. If one is killed while it holds requests, they fail even with a perfect v2. Graceful
              removal has two parts: stop new traffic, then let existing work finish. In Kubernetes a pod being deleted is taken out
              of the Service&apos;s endpoints, gets <code>SIGTERM</code>, and is killed after <code>terminationGracePeriodSeconds</code>{" "}
              (30 by default). The application should stop accepting new work, finish in-flight requests and close keep-alive
              connections within that window. Cloud load balancers have the same idea under names like connection draining or
              deregistration delay.
            </p>
            <p>
              Endpoint updates take a moment to reach every node, so a short <code>preStop</code> sleep is a common way to keep serving
              until they do. The same lag is why Argo Rollouts waits before scaling the old blue-green fleet down. For failover
              between instances in general, see <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>high
              availability and fault tolerance</ConceptLink>.
            </p>
          </Section>
        </div>
      </DeploymentProvider>

      <Section id="how-to-decide" title="How to decide which strategy to use">
        <p className="max-w-3xl">
          Ask these questions about the service and the release. A team often uses more than one: rolling updates for routine
          releases, a canary for risky ones, recreate for the one component that must never run twice.
        </p>
        <DecisionTable options={OPTIONS} rows={DECISIONS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="config" title="What it looks like in configuration" collapsible>
          <CodeBlock language="yaml" caption="Rolling update limits (fragment)" code={ROLLING_YAML} />
          <CodeBlock language="yaml" caption="Canary steps with background analysis (fragment)" code={CANARY_YAML} />
          <p>
            A gate decides one measurement at a time. Tools such as Flagger and Argo Rollouts query a metrics provider every interval
            and compare against limits like these; better gates compare the canary with the stable version over the same period
            instead of fixed numbers.
          </p>
          <CodeBlock language="kotlin" caption="A minimal canary gate" code={GATE_KOTLIN} />
          <p>
            Capacity for the surge or the second fleet must exist when the rollout starts; see{" "}
            <ConceptLink slug="horizontal-vertical-auto-scaling" className={link}>scaling</ConceptLink>. A bad v2 that calls other
            services can also hurt them; a <ConceptLink slug="circuit-breaker" className={link}>circuit breaker</ConceptLink> limits
            that damage while the rollback runs.
          </p>
        </Section>
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
