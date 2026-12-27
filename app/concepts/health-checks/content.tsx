import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A restaurant has three cooks on the line", stands_for: "three pods behind one Service" },
  { analogy: "a new cook spends the first hour setting up their station, and the manager does not judge them until the setup is done", stands_for: "the startup probe, which holds the other checks back" },
  { analogy: "the expediter only hands tickets to cooks who say “ready”, and stops handing them to one who is swamped or waiting for an ingredient", stands_for: "the readiness probe removing a pod from the endpoints" },
  { analogy: "the cook keeps their job and gets tickets again once they say “ready”", stands_for: "readiness failure restarts nothing" },
  { analogy: "the manager sends home a cook who has frozen and stopped answering, and calls in a replacement", stands_for: "the liveness probe killing and restarting the container" },
  { analogy: "if the walk-in fridge breaks and the manager sends every cook home for “not cooking”, the kitchen is empty when the fridge is fixed", stands_for: "a liveness check on a shared dependency restarting every pod at once" },
];

export const PROBE_ROWS: DataTableRow[] = [
  { key: "startup", cells: ["Startup", "Has the app finished starting?", "Kill the container; restart policy and back-off apply", "Only until it first succeeds; liveness and readiness wait for it"] },
  { key: "readiness", cells: ["Readiness", "Should this pod get requests right now?", "Mark the pod not Ready; the EndpointSlice controller removes its IP from matching Services. Nothing restarts", "The container's whole life"] },
  { key: "liveness", cells: ["Liveness", "Is the process stuck beyond recovery?", "Kill the container; restart policy and back-off apply", "The container's whole life, after any startup probe passes"] },
];

export const FIELD_ROWS: DataTableRow[] = [
  { key: "initialDelaySeconds", cells: [<code key="c">initialDelaySeconds</code>, "0", "Wait after the container starts before probing. With a startup probe, liveness and readiness delays start after it passes."] },
  { key: "periodSeconds", cells: [<code key="c">periodSeconds</code>, "10", "How often to probe. Minimum 1."] },
  { key: "timeoutSeconds", cells: [<code key="c">timeoutSeconds</code>, "1", "No answer in this time counts as a failure. Minimum 1."] },
  { key: "failureThreshold", cells: [<code key="c">failureThreshold</code>, "3", "Consecutive failures before acting: restart (liveness, startup) or not Ready (readiness)."] },
  { key: "successThreshold", cells: [<code key="c">successThreshold</code>, "1", "Consecutive successes to count as passing again. Must be 1 for liveness and startup."] },
  { key: "terminationGracePeriodSeconds", cells: [<code key="c">terminationGracePeriodSeconds</code>, "Pod value (30)", "Probe-level override for how long a container killed by a failed liveness or startup probe gets to shut down. Stable since Kubernetes 1.28; not allowed on readiness probes."] },
];

export const MECHANISM_ROWS: DataTableRow[] = [
  { key: "httpGet", cells: [<code key="c">httpGet</code>, "An HTTP GET to the pod's IP, port and path", "Status 200–399"] },
  { key: "tcpSocket", cells: [<code key="c">tcpSocket</code>, "Opens a TCP connection to a port", "The port accepts the connection"] },
  { key: "grpc", cells: [<code key="c">grpc</code>, "Calls the gRPC Health Checking Protocol (stable since 1.27)", "Status SERVING"] },
  { key: "exec", cells: [<code key="c">exec</code>, "Runs a command inside the container", "Exit code 0. Forks processes on every run, which costs node CPU at high pod density"] },
];

export const SHUTDOWN_STEPS: FlowStep[] = [
  { label: "Pod deleted", detail: "rollout, scale-in, drain", tone: "primary" },
  { label: "Endpoint ready = false", detail: "Services stop sending new requests", tone: "side" },
  { label: "preStop hook", detail: "e.g. a short sleep while proxies catch up", tone: "side" },
  { label: "SIGTERM", detail: "app refuses new work, finishes in-flight", tone: "primary" },
  { label: "SIGKILL", detail: "after terminationGracePeriodSeconds (30 s default)", tone: "failure" },
];

export const LB_ROWS: DataTableRow[] = [
  { key: "who", cells: ["Who checks", "The load balancer, from outside the host", "The kubelet, on the pod's node"] },
  { key: "fail", cells: ["What failure does", "Takes the target out of rotation", "Readiness: out of the endpoints. Liveness and startup: restart the container"] },
  { key: "defaults", cells: ["Defaults", "Every 30 s, 5 s timeout, 2 failures to mark unhealthy, 5 successes to mark healthy, success code 200 (instance and IP targets)", "Every 10 s, 1 s timeout, 3 failures, 1 success, status 200–399"] },
  { key: "all", cells: ["When every target fails", "Fails open: routes to all targets as if healthy", "A ClusterIP or NodePort Service has no endpoints and refuses connections"] },
];

export const DECIDE_OPTIONS = ["Startup probe", "Readiness probe", "Liveness probe"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What should the check ask?",
    answers: {
      "Startup probe": "Has initialisation finished? Use the same endpoint as liveness.",
      "Readiness probe": "Can this instance answer a real request well right now?",
      "Liveness probe": "Is the process able to make progress at all?",
    },
    examples: {
      "Startup probe": "A Spring Boot service that loads a 2 GB cache passes once the context has refreshed.",
      "Readiness probe": "A search pod stays unready until its index is loaded and while it is shedding overload.",
      "Liveness probe": "An in-process endpoint that a deadlocked request pool cannot answer.",
    },
  },
  {
    question: "Should it call the database or another shared dependency?",
    answers: {
      "Startup probe": "No. It runs the liveness check, so the same rule applies.",
      "Readiness probe": "Only a dependency this pod can fail at on its own, or a shared one you are willing to lose every pod to.",
      "Liveness probe": "Never. A shared outage would restart the whole fleet.",
    },
    examples: {
      "Startup probe": "A pod is not killed during warm-up because the database is having a slow minute.",
      "Readiness probe": "A pod with an expired credential for its own replica goes unready; peers keep serving.",
      "Liveness probe": "A payments API keeps its pods running through a database failover and recovers the moment it ends.",
    },
  },
  {
    question: "How tolerant should the numbers be?",
    answers: {
      "Startup probe": "failureThreshold × periodSeconds longer than the slowest start you expect.",
      "Readiness probe": "Quick to react: it only moves traffic, so a false alarm is cheap.",
      "Liveness probe": "Slow to react: higher failureThreshold than readiness, so a pod is unready for a while before it is killed.",
    },
    examples: {
      "Startup probe": "failureThreshold 30, periodSeconds 10 gives a cold node 300 s.",
      "Readiness probe": "periodSeconds 5, failureThreshold 3 pulls a stuck pod in about 15 s.",
      "Liveness probe": "failureThreshold 6 keeps a traffic spike from turning into a restart storm.",
    },
  },
  {
    question: "Do you need it at all?",
    answers: {
      "Startup probe": "Only when starting can take longer than initialDelaySeconds + failureThreshold × periodSeconds of liveness.",
      "Readiness probe": "Almost always for anything behind a Service: without it a pod gets traffic as soon as its container starts.",
      "Liveness probe": "Only for failures the process cannot detect itself. If it can crash on its own, restartPolicy already restarts it.",
    },
    examples: {
      "Startup probe": "A Go binary that serves in 200 ms does not need one; a JVM that warms for a minute does.",
      "Readiness probe": "A batch worker reading a queue has no Service and needs none.",
      "Liveness probe": "A Node.js process that exits on an unhandled error is restarted without any probe.",
    },
  },
];

export const KOTLIN_INDICATOR = `
// Spring Boot 4: org.springframework.boot.health.contributor.*
// (Spring Boot 3: org.springframework.boot.actuate.health.*)
@Component("searchIndex")
class SearchIndexHealth(private val index: SearchIndex) : HealthIndicator {
    override fun health(): Health =
        if (index.isLoaded()) Health.up().build()
        else Health.outOfService().withDetail("reason", "index loading").build()
}`;

export const SPRING_YAML = `
# application.yaml (fragment)
management:
  endpoint:
    health:
      probes:
        add-additional-paths: true     # /livez and /readyz on the main port
      group:
        readiness:
          include: "readinessState,searchIndex"   # local checks only
        # liveness keeps only livenessState: no database, no other services`;

export const K8S_YAML = `
# Fragment of a Deployment's pod template (spec.template.spec)
terminationGracePeriodSeconds: 30
containers:
  - name: catalogue
    image: example/catalogue:1.4.2
    startupProbe:
      httpGet: { path: /livez, port: 8080 }
      periodSeconds: 10
      failureThreshold: 30          # up to 300 s to start
    livenessProbe:
      httpGet: { path: /livez, port: 8080 }
      periodSeconds: 10
      timeoutSeconds: 1
      failureThreshold: 6           # tolerant: a restart is expensive
    readinessProbe:
      httpGet: { path: /readyz, port: 8080 }
      periodSeconds: 5
      failureThreshold: 3
    lifecycle:
      preStop:
        exec: { command: ["sleep", "5"] }`;

export const PITFALLS: Pitfall[] = [
  { mistake: "Checking the database in the liveness probe", consequence: "A slow or failing shared database fails every pod's liveness at once; the kubelet restarts the fleet and the outage outlasts the database problem by a full warm-up." },
  { mistake: "Covering a slow start with liveness numbers", consequence: "A large initialDelaySeconds or failureThreshold is a fixed guess: a cold start that runs longer is killed in a loop, and the loose numbers also delay catching a real deadlock. Use a startup probe." },
  { mistake: "Using one /health endpoint for everything", consequence: "Whatever makes it fail (a dependency, overload) now triggers restarts as well as traffic removal. Split liveness and readiness." },
  { mistake: "A 1 s timeout on a probe that queues behind real requests", consequence: "Under a traffic spike the probes time out, pods go unready or restart, the rest get more load and fail too: a downward spiral." },
  { mistake: "No readiness probe", consequence: "A pod joins the endpoints the moment its container starts and fails requests until the app has warmed up." },
  { mistake: "Expecting “all unready” to look like a 503", consequence: "A ClusterIP Service with no ready endpoints refuses connections; an AWS load balancer with no healthy targets fails open and sends traffic to all of them. Know which one you have." },
  { mistake: "Exiting on SIGTERM straight away", consequence: "Proxies and other nodes learn about the endpoint change a moment later, so requests arriving in that window are dropped. Drain, and use preStop when you need the delay." },
];

export const TAKEAWAYS = [
  "A running process is not a serving process: startup asks “started?”, readiness “send traffic?”, liveness “restart me?”.",
  "Readiness only moves traffic; liveness and startup kill the container. Keep the killing checks local and cheap.",
  "Never put a shared dependency in liveness: every pod fails together and restarts together.",
  "Use a startup probe for slow starters instead of stretching liveness numbers.",
  "Make liveness slower to trigger than readiness, and give probes enough timeout to survive load.",
  "When every instance fails its check, load balancers may fail open and Services refuse connections: design for that case.",
];
