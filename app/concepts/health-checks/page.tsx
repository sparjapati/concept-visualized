import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { HealthProvider, HealthSim, ShowHealth } from "@/components/sims/health-checks/health-sim";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  FIELD_ROWS,
  K8S_YAML,
  KOTLIN_INDICATOR,
  LB_ROWS,
  MECHANISM_ROWS,
  PITFALLS,
  PROBE_ROWS,
  SHUTDOWN_STEPS,
  SPRING_YAML,
  TAKEAWAYS,
} from "./content";

const SLUG = "health-checks";
export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function HealthChecksPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HealthProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HealthSim />
            </StickySim>
          </div>
          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="Up is not the same as able to serve">
              <p>
                A process can be running and still useless: a JVM spends its first minute loading classes and warming caches, a
                pool of request threads can deadlock while the process stays alive, and an overloaded instance answers seconds
                late. A platform that only knows “the process exists” keeps sending requests to all of them.
              </p>
              <p>
                A <strong>health check</strong> is a small request the platform makes on a schedule to ask an instance how it is
                doing. Kubernetes calls them <strong>probes</strong>: the kubelet on each node runs them against every container
                and acts on the answers. There are three, because there are three different questions and three different
                actions. Getting them mixed up turns a small fault into an outage.
              </p>
              <p>
                The sim has three pods behind a Service, each able to answer 40 requests a second, sharing 60 requests a second
                (illustrative numbers). Pick an event, choose what each probe checks, and play it. In this first run B is replaced at 30 s and has
                no readiness probe, so the Service sends it a third of the traffic while the app is still starting:
              </p>
              <ShowHealth preset="noReadiness">Show me: a warming pod without readiness</ShowHealth>
              <p>
                B fails 20 requests a second for 15 seconds, 300 in all, though A and C had room for them. Turn readiness to Local
                and the same rollout fails nothing: B stays out of the endpoints until its first probe passes.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="three-probes" title="Three probes, three actions">
              <DataTable columns={["Probe", "Question", "On failure", "Runs"]} rows={PROBE_ROWS} caption="The three Kubernetes probes" />
              <p>
                The important column is the third. Readiness failure is cheap and reversible: the pod keeps running, keeps being
                probed, and gets traffic again as soon as a probe passes. Liveness and startup failure kill the container. The
                container then restarts under the pod&apos;s restart policy with an exponential back-off: 10 s, 20 s, 40 s …
                capped at 300 s, reset once a container has run for 10 minutes. While it waits, kubectl shows{" "}
                <code>CrashLoopBackOff</code>. The sim restarts the first time at once and then follows that sequence. Newer clusters can lower the defaults with the
                alpha <code>ReduceDefaultCrashLoopBackOffDecay</code> feature gate (1 s start, 60 s cap) or a per-node{" "}
                <code>maxContainerRestartPeriod</code>.
              </p>
              <SubHeading>Timing fields and defaults</SubHeading>
              <DataTable columns={["Field", "Default", "Meaning"]} rows={FIELD_ROWS} caption="Probe timing fields" />
              <p>
                So with defaults a probe acts after three failed attempts ten seconds apart: roughly 20–30 s after a fault,
                depending on where in the period it starts. A container with no probe of a given kind counts as passing it.
              </p>
              <SubHeading>Check mechanisms</SubHeading>
              <DataTable columns={["Type", "What it does", "Passes when"]} rows={MECHANISM_ROWS} caption="Probe mechanisms" />
            </Section>

            <Section id="startup" title="Slow starters: from liveness delays to the startup probe">
              <p>
                Startup probes arrived in Kubernetes 1.16 (alpha) and became stable in 1.20. Before them, a liveness probe started checking soon after the
                container started, so an app that needed longer to come up was killed before it ever answered. Pick a 60 s JVM,
                turn the startup probe off and replace B:
              </p>
              <ShowHealth preset="crashLoop">Show me: liveness kills a slow starter</ShowHealth>
              <p>
                Liveness fails at 30, 40 and 50 s because nothing is listening yet, and the kubelet kills B. The new container is
                killed at 71 s, then at 102 s after a 10 s back-off, then at 143 s after 20 s, and now waits 40 s. B never serves.
                A and C absorb its share here, but the fleet has lost a third of its capacity.
              </p>
              <p>
                The workaround was to stretch the liveness numbers. Set <strong>Delay</strong> to 60 s and B survives, but that
                is a guess: a start on a busy node that takes 70 s is killed in a loop again, and stretching{" "}
                <code>failureThreshold</code> instead would make every later deadlock take that long to catch.
              </p>
              <ShowHealth preset="startupProbe">Show me: the same start with a startup probe</ShowHealth>
              <p>
                A startup probe runs the same check with its own, generous limit. The Kubernetes docs example is{" "}
                <code>failureThreshold: 30</code> with <code>periodSeconds: 10</code>, which gives 300 s to start. Liveness and
                readiness do not run until it passes once, here at 90 s, and since 1.19 a container that has not started cannot be Ready. Then liveness keeps its quick defaults. The cost is
                one more probe to configure, and a container that hangs during startup is only killed when the startup budget
                runs out.
              </p>
            </Section>

            <Section id="liveness-vs-readiness" title="One health endpoint for both jobs">
              <p>
                The other common predecessor is a single <code>/health</code> endpoint that checks everything, the database
                included, wired into both probes. Readiness wants exactly that: “can I serve?”. Liveness turns the same answer
                into a restart. The sim opens in this state. Play the database slowdown:
              </p>
              <ShowHealth preset="cascade">Show me: deep liveness during a database slowdown</ShowHealth>
              <p>
                The database answers in 3 s, longer than the 1 s timeout. Every pod&apos;s liveness probe fails three times and
                the kubelet kills A at 50 s, B at 53 s and C at 56 s. The database recovers at 70 s, but every pod is restarting
                a 60 s JVM. Requests keep failing until 113 s, and 4,920 fail in all, against 2,400 if the probes had ignored
                the database. No pod was broken. Restarting them fixed nothing.
              </p>
              <p>
                Split the jobs: liveness checks only the process (Local) and readiness may check the database (Deep).
              </p>
              <ShowHealth preset="dbReadiness">Show me: the dependency check in readiness only</ShowHealth>
              <p>
                Now every pod leaves the endpoints by 56 s and none restarts. Each returns at its first readiness probe after the
                database recovers, at 70, 73 and 76 s. In this model that does not save requests: they fail either way while the
                database is slow, and A alone is briefly over capacity when it returns first. What it changes is that callers
                get a fast refusal instead of a slow error, and recovery takes seconds instead of a warm-up.
              </p>
              <Callout tone="side">
                Spring Boot&apos;s docs make the same call: liveness “should not depend on health checks for external systems”,
                and putting a dependency <em>shared by all instances</em> into readiness is a judgement call, since it takes
                every instance out of service at once. Spring Boot adds no external checks to either group by default.
              </Callout>
            </Section>

            <Section id="deadlock" title="What liveness is for: stuck processes">
              <p>
                Liveness earns its place when a process is alive but cannot make progress and will not crash on its own. Pick
                Deadlock B with readiness on and liveness off:
              </p>
              <Row>
                <ShowHealth preset="deadlockReadiness">Show me: readiness only</ShowHealth>
                <ShowHealth preset="deadlockLiveness">With liveness</ShowHealth>
              </Row>
              <p>
                Readiness pulls B out of the endpoints at 53 s after 460 failed requests, and then B sits there for good: running,
                unready, a third of the capacity gone. With a local liveness check the kubelet kills B at the same moment and the
                new container is back in the endpoints at 114 s. The same check does not fail during the database slowdown,
                because the process can still answer for itself.
              </p>
            </Section>

            <Section id="overload" title="Probes under load">
              <p>
                A probe is a request like any other, so an overloaded pod answers it late. In the sim a pod that was over its
                40 requests a second answers probes 2 s late (an illustrative figure). With the default 1 s timeout, a spike to
                150 requests a second goes like this:
              </p>
              <Row>
                <ShowHealth preset="spikeCascade">Show me: a spike with 1 s timeouts</ShowHealth>
                <ShowHealth preset="spikeTolerant">With 5 s timeouts</ShowHealth>
              </Row>
              <p>
                B is killed at 53 s, which pushes 75 requests a second onto A and C; C goes at 56 s and A at 60 s. For 54
                seconds nothing is ready and 5,540 requests fail. With a 5 s timeout, or a failure threshold of 6, no pod
                restarts and only the 30 requests a second above total capacity fail: 1,200. The AWS Builders&apos; Library
                calls this the downward spiral, and says servers should answer health checks ahead of regular work when
                overloaded.
              </p>
            </Section>

            <Section id="shallow-vs-deep" title="Shallow, local and dependency checks">
              <p>
                Amazon&apos;s{" "}
                <a href="https://aws.amazon.com/builders-library/implementing-health-checks/" {...ext}>
                  Implementing health checks
                </a>{" "}
                sorts checks by depth. A <strong>liveness check</strong> (their term, close to a shallow check) confirms the port
                is open or a basic request returns 200. A <strong>local health check</strong> tests resources the server does not
                share with its peers, such as a writable disk or a helper process, so it rarely fails on many servers at once. A{" "}
                <strong>dependency health check</strong> tests the server&apos;s ability to reach adjacent systems. It catches
                local problems like an expired credential, but it also fails when the dependency itself is down, on every server
                together.
              </p>
              <p>
                That is why the deep check belongs in the probe whose action is cheap, and why even there you need a plan for
                every instance failing at once. Load balancers often provide one: an AWS Application Load Balancer whose targets
                all fail in every enabled Availability Zone <strong>fails open</strong> and routes to all of them anyway; the
                Network Load Balancer and Route 53 behave similarly. A Kubernetes ClusterIP Service does not: with no ready
                endpoints it has nowhere to send a connection.
              </p>
            </Section>
          </div>
        </div>
      </HealthProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="graceful-shutdown" title="Readiness on the way out: graceful shutdown">
          <p>
            Deleting a pod (a rollout, a scale-in, a node drain) is the planned version of a failure. Kubernetes marks its
            endpoints as terminating with <code>ready: false</code> at the same time as the kubelet starts shutting it down, so
            no readiness probe is needed for this. The kubelet runs any <code>preStop</code> hook, then sends SIGTERM, and after{" "}
            <code>terminationGracePeriodSeconds</code> (30 s by default) sends SIGKILL. A preStop hook still running at the
            deadline gets a one-off 2 s extension.
          </p>
          <FlowChain steps={SHUTDOWN_STEPS} label="Graceful shutdown of a pod" />
          <p>
            Endpoint changes take a moment to reach every proxy, so an app that exits the instant it gets SIGTERM drops the
            requests still on their way. A short preStop sleep covers that gap. Spring Boot&apos;s graceful shutdown is on by
            default in current versions: on shutdown its readiness state moves to <code>REFUSING_TRAFFIC</code>, the web server
            stops accepting new requests and in-flight ones finish within{" "}
            <code>spring.lifecycle.timeout-per-shutdown-phase</code>. Keep the preStop sleep plus that timeout inside the grace
            period.
          </p>
        </Section>

        <Section id="load-balancers" title="Load balancer health checks and orchestrator probes">
          <p>
            Health checks are older than Kubernetes. A load balancer probes each target and removes the ones that fail, and{" "}
            <ConceptLink slug="service-discovery" className={link}>service discovery</ConceptLink> registries such as Consul can
            return only instances whose checks pass. That is the readiness half. A load balancer cannot restart anything; the
            liveness half belongs to whatever runs the process.
          </p>
          <DataTable columns={["", "AWS ALB target group", "Kubernetes probe"]} rows={LB_ROWS} caption="Load balancer health checks compared with Kubernetes probes" />
          <p>
            Running both is normal: a load balancer in front of a cluster checks nodes or pod IPs, and the kubelet probes the
            containers. Point the load balancer at the same readiness endpoint so both agree on what “able to serve” means, and
            see <ConceptLink slug="load-balancing" className={link}>load balancing</ConceptLink> for how the healthy targets then
            share the traffic.
          </p>
        </Section>

        <Section id="spring-boot" title="Probes for a Spring Boot service" collapsible>
          <p>
            Spring Boot 2.3 added availability states: <code>LivenessState</code> (<code>CORRECT</code> or{" "}
            <code>BROKEN</code>) and <code>ReadinessState</code> (<code>ACCEPTING_TRAFFIC</code> or{" "}
            <code>REFUSING_TRAFFIC</code>), exposed by Actuator as the health groups{" "}
            <code>/actuator/health/liveness</code> and <code>/actuator/health/readiness</code>. The app is live once the
            context has refreshed and ready once the application and command-line runners have run, so startup work belongs in
            those runners. Add your own local checks to the readiness group only.
          </p>
          <CodeBlock language="kotlin" caption="A local readiness check" code={KOTLIN_INDICATOR} />
          <CodeBlock language="yaml" caption="Actuator probe groups (fragment)" code={SPRING_YAML} />
          <p>
            The extra paths matter when Actuator runs on a separate management port: a probe there can pass while the main
            server cannot accept connections, so the docs recommend exposing the groups on the main port too. In
            Kubernetes:
          </p>
          <CodeBlock language="yaml" caption="Probes and shutdown (fragment)" code={K8S_YAML} />
          <p>
            JVM start time is the usual reason for the startup probe; see{" "}
            <ConceptLink slug="java-program-execution" className={link}>how a Java program runs</ConceptLink> for where it goes.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide what each probe checks">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="related" title="How it fits with the rest">
          <p>
            Probes are one layer of <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>high availability</ConceptLink>:
            they remove and replace bad instances, but only if there are spare ones. A failing shared dependency is better handled
            by the caller with a <ConceptLink slug="circuit-breaker" className={link}>circuit breaker</ConceptLink> than by every
            pod declaring itself dead. And an autoscaler that adds pods during a spike only helps if{" "}
            <ConceptLink slug="horizontal-vertical-auto-scaling" className={link}>new pods</ConceptLink> pass readiness quickly
            and existing ones are not being restarted by liveness at the same time.
          </p>
          <p>
            Sources: Kubernetes{" "}
            <a href="https://kubernetes.io/docs/concepts/workloads/pods/probes/" {...ext}>probes</a>,{" "}
            <a href="https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/" {...ext}>configuring probes</a>,{" "}
            <a href="https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/" {...ext}>pod lifecycle</a> and{" "}
            <a href="https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/" {...ext}>pod termination</a>; Spring Boot{" "}
            <a href="https://docs.spring.io/spring-boot/reference/actuator/endpoints.html#actuator.endpoints.kubernetes-probes" {...ext}>Kubernetes probes</a>{" "}
            and <a href="https://docs.spring.io/spring-boot/reference/features/spring-application.html#features.spring-application.application-availability" {...ext}>application availability</a>; AWS{" "}
            <a href="https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html" {...ext}>target group health checks</a>.
          </p>
        </Section>
        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>
        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>
      </div>
    </ConceptPage>
  );
}
