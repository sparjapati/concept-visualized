import type { DecisionRow } from "@/components/concept/decision-table";

export const OPTIONS = ["Recreate", "Rolling", "Blue-green", "Canary"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "Can the service be down for the length of one start-up?",
    answers: {
      Recreate: "Yes: a short planned outage is acceptable.",
      Rolling: "No, and some spare capacity is available.",
      "Blue-green": "No, and a full second fleet can be paid for briefly.",
      Canary: "No, and the release is risky enough to stage.",
    },
    examples: {
      Recreate: "An internal reporting job redeployed during its nightly maintenance window.",
      Rolling: "A stateless product-catalogue API on Kubernetes with the default 25% / 25%.",
      "Blue-green": "A payment gateway that must switch at a precise moment after a bank cut-over.",
      Canary: "A search ranking change on a high-traffic storefront.",
    },
  },
  {
    question: "Can v1 and v2 run side by side?",
    answers: {
      Recreate: "No: they share state that cannot be read by both, or only one may hold a lock.",
      Rolling: "Yes: APIs, messages and schema are N / N−1 compatible.",
      "Blue-green": "Traffic never mixes, but both fleets still share the database.",
      Canary: "Yes, and for longer than in a rolling update.",
    },
    examples: {
      Recreate: "A single-writer batch consumer that would double-process if two versions ran.",
      Rolling: "A service that only added an optional JSON field and tolerates unknown fields.",
      "Blue-green": "A storefront whose schema change was already expanded in an earlier release.",
      Canary: "A recommendations service whose v2 keeps reading the old event format.",
    },
  },
  {
    question: "How fast must a bad release be undone?",
    answers: {
      Recreate: "Another outage is acceptable while v1 starts again.",
      Rolling: "Minutes are acceptable: an undo is another rolling update.",
      "Blue-green": "Seconds: point the router back while the old fleet is still running.",
      Canary: "Before most users notice: the gate aborts at a small weight.",
    },
    examples: {
      Recreate: "An admin console used by five people who can wait.",
      Rolling: "An internal API whose callers retry.",
      "Blue-green": "A ticketing site during an on-sale event.",
      Canary: "A mobile backend serving millions of sessions an hour.",
    },
  },
  {
    question: "Are there metrics and traffic to judge a small slice?",
    answers: {
      Recreate: "Not needed.",
      Rolling: "Basic health checks and readiness probes are enough to gate progress.",
      "Blue-green": "Smoke tests against the idle fleet before the switch.",
      Canary: "Yes: per-version error rate and latency, with enough requests per interval.",
    },
    examples: {
      Recreate: "A cron worker that has no live traffic to sample.",
      Rolling: "A service with an HTTP readiness endpoint that checks its database connection.",
      "Blue-green": "A team that runs a synthetic checkout against green before switching.",
      Canary: "A gateway exporting Prometheus metrics labelled by version.",
    },
  },
];

export const ROLLING_YAML = `
# Fragment of a Kubernetes Deployment spec (apps/v1)
spec:
  replicas: 8
  minReadySeconds: 10          # default 0: available as soon as ready
  progressDeadlineSeconds: 600 # default 600: then reported as failed, not rolled back
  strategy:
    type: RollingUpdate        # the default; the other type is Recreate
    rollingUpdate:
      maxSurge: 25%            # 8 x 25% = 2 extra pods (rounded up)
      maxUnavailable: 25%      # 8 x 25% = 2 pods may be unavailable (rounded down)
`;

export const CANARY_YAML = `
# Fragment of an Argo Rollouts Rollout spec
strategy:
  canary:
    # With trafficRouting (a mesh or an ingress) the weights are exact;
    # without it Argo approximates them with replica counts.
    analysis:
      templates:
        - templateName: success-rate   # fails the run, and aborts, on a bad measurement
    steps:
      - setWeight: 1
      - pause: { duration: 30s }
      - setWeight: 10
      - pause: { duration: 30s }
      - setWeight: 50
      - pause: { duration: 30s }
`;

export const GATE_KOTLIN = `
data class Window(val requests: Long, val errors: Long, val p99Millis: Double)

enum class Verdict { CONTINUE, WAIT, ABORT }

/** One measurement of the canary's own traffic, compared with fixed limits. */
fun judge(
    canary: Window,
    minRequests: Long = 100,
    maxErrorRate: Double = 0.01,
    maxP99Millis: Double = 500.0,
): Verdict {
    if (canary.requests < minRequests) return Verdict.WAIT // too few requests to judge
    val errorRate = canary.errors.toDouble() / canary.requests
    return if (errorRate > maxErrorRate || canary.p99Millis > maxP99Millis) Verdict.ABORT else Verdict.CONTINUE
}
`;

export const PITFALLS = [
  {
    mistake: "Treating a passing readiness probe as a healthy release",
    consequence: "Readiness only says the pod can take traffic. A v2 that returns wrong answers or 5% errors passes it, and a rolling update carries on to 100%.",
  },
  {
    mistake: "Shipping a breaking schema or message change in one release",
    consequence: "During a rolling or canary rollout, and again during its rollback, v1 and v2 serve together. Whichever one can't read the other's data fails.",
  },
  {
    mistake: "Judging the canary on service-wide averages",
    consequence: "At 1% weight the canary barely moves the aggregate error rate or p99. Compare the canary's own metrics with the stable version's.",
  },
  {
    mistake: "Scaling the old fleet down right after the switch",
    consequence: "The instant rollback that blue-green promises needs the old fleet running. Once it is gone, going back means starting it again.",
  },
  {
    mistake: "Running a rolling update with no spare capacity",
    consequence: "maxUnavailable removes serving pods. If the remaining ones can't carry peak traffic, the rollout itself drops requests.",
  },
  {
    mistake: "Killing pods without draining",
    consequence: "In-flight requests and open connections are cut. Stop routing new requests first, then let current ones finish within the grace period.",
  },
];

export const TAKEAWAYS = [
  "Each strategy fixes the one before it and pays for it: recreate costs downtime, rolling mixes versions, blue-green doubles capacity and exposes everyone at once, canary costs time and needs good metrics.",
  "Rolling, canary and their rollbacks all run v1 and v2 together, so every change must work across N and N−1.",
  "Make schema changes expand → migrate → contract, so the database never blocks a rollback until you choose to drop the old shape.",
  "A canary limits the blast radius only if an automated gate watches the canary's own error rate and latency and aborts by itself.",
  "Feature flags separate deploying code from releasing a feature, so turning a feature off doesn't need a rollback.",
];
