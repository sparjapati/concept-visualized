/**
 * Deployment strategies lab: a fleet of FLEET instances behind a load balancer serves steady
 * traffic while v2 replaces v1 by one of four strategies. Time moves in ticks of TICK_S seconds.
 * The rolling update follows the Kubernetes Deployment rules (maxSurge rounds up, maxUnavailable
 * rounds down, never both zero; only ready pods count as available). The canary follows the Argo
 * Rollouts defaults (stable kept at full size, a failed analysis sets the weight back to zero).
 * Every size, rate and delay below is illustrative.
 */
export type Strategy = "recreate" | "rolling" | "blue-green" | "canary";
export type Release = "good" | "errors" | "slow" | "incompatible";
export type Version = 1 | 2;
export type Pod = { version: Version; readyAt: number };

export const FLEET = 8;
export const TICK_S = 10;
/** Image pull, start-up and passing the readiness probe. */
export const STARTUP_TICKS = 2;
export const HORIZON = 24;
export const DEMAND = 900;
export const POD_CAPACITY = 150;
/** Analysed canary weights; promotion to 100% follows the last one. */
export const CANARY_STEPS = [1, 10, 50];
export const ANALYSIS_TICKS = 3;
/** How long the old fleet is kept after the switch (Argo Rollouts' scaleDownDelaySeconds defaults to 30 s). */
export const KEEP_OLD_TICKS = 6;
/** Service-wide alert: unhealthy for this many ticks in a row. */
export const ALERT_TICKS = 2;
/** Time for the on-call engineer to decide and start the rollback after the alert. */
export const RESPOND_TICKS = 3;
export const ERROR_LIMIT = 0.01;
export const P99_LIMIT_MS = 500;
export const V2_ERROR_RATE = 0.1;
export const FAST_P99_MS = 120;
export const SLOW_P99_MS = 900;

export const ROLLING_OPTIONS = {
  "25-25": { label: "25% / 25%", ...rollingLimits(0.25, 0.25, FLEET) },
  "1-0": { label: "1 / 0", surge: 1, unavailable: 0 },
  "0-50": { label: "0 / 50%", ...rollingLimits(0, 0.5, FLEET) },
} as const;
export type RollingKey = keyof typeof ROLLING_OPTIONS;
export type Variant = { strategy: Strategy; release: Release; rolling: RollingKey };
export const DEFAULT_VARIANT: Variant = { strategy: "rolling", release: "good", rolling: "25-25" };

export const STRATEGY_LABEL: Record<Strategy, string> = {
  recreate: "Recreate",
  rolling: "Rolling",
  "blue-green": "Blue-green",
  canary: "Canary",
};
export const RELEASE_LABEL: Record<Release, string> = {
  good: "Good",
  errors: "Errors",
  slow: "Slow",
  incompatible: "Incompatible",
};

/** Kubernetes turns percentages into pod counts: maxSurge rounds up, maxUnavailable rounds down. */
export function rollingLimits(surgePct: number, unavailablePct: number, replicas: number) {
  return { surge: Math.ceil(surgePct * replicas), unavailable: Math.floor(unavailablePct * replicas) };
}

/**
 * Share of requests that fail when v1 and v2 can't read each other's data: a user's second
 * request lands on the other version with probability 2p(1 − p).
 */
export function mixedFailureRate(p: number) {
  return 2 * p * (1 - p);
}

const isReady = (pod: Pod, tick: number) => pod.readyAt <= tick;

/**
 * One Deployment-controller reconcile, repeated until nothing changes: scale the target version up
 * while the pod count stays within replicas + surge, and remove other-version pods (unready
 * first) while ready pods stay at or above replicas − unavailable. Half of each batch of new pods
 * passes readiness one tick later than the other half.
 */
export function reconcileRolling(
  current: Pod[],
  target: Version,
  limits: { surge: number; unavailable: number },
  tick: number,
): Pod[] {
  let pods = [...current];
  for (let changed = true; changed; ) {
    changed = false;
    const add = Math.min(FLEET - pods.filter((p) => p.version === target).length, FLEET + limits.surge - pods.length);
    // Pods in one batch don't pass readiness together: every second one is a tick slower.
    for (let i = 0; i < add; i++) pods.push({ version: target, readyAt: tick + STARTUP_TICKS + (i % 2) });
    if (add > 0) changed = true;

    const unreadyOld = pods.filter((p) => p.version !== target && !isReady(p, tick));
    if (unreadyOld.length) {
      pods = pods.filter((p) => !unreadyOld.includes(p));
      changed = true;
    }
    const ready = pods.filter((p) => isReady(p, tick)).length;
    const removable = Math.min(pods.filter((p) => p.version !== target).length, ready - (FLEET - limits.unavailable));
    for (let i = 0; i < removable; i++) {
      const at = pods.findIndex((p) => p.version !== target);
      pods.splice(at, 1);
      changed = true;
    }
  }
  return pods;
}

export type Frame = {
  tick: number;
  time: number;
  pods: Pod[];
  v1Ready: number;
  v1Starting: number;
  v2Ready: number;
  v2Starting: number;
  /** Share of served requests that reach v2. */
  share: number;
  /** Canary weight in percent (0 for other strategies). */
  weight: number;
  capacity: number;
  served: number;
  dropped: number;
  /** Requests hit by v2's bug during this tick. */
  bad: number;
  serviceErrorRate: number;
  serviceP99: number;
  status: string;
  events: string[];
};

export type Summary = {
  badRequests: number;
  dropped: number;
  downtimeS: number;
  peakExtra: number;
  extraInstanceSeconds: number;
  completedAtS: number | null;
  detectedAtS: number | null;
  detectedBy: "gate" | "alert" | null;
  rollbackAtS: number | null;
  /** When v2 stopped receiving traffic after the rollback started. */
  clearedAtS: number | null;
  /** Requests hit by the bug after it was detected. */
  badAfterDetection: number;
};

type Health = { serviceError: number; serviceP99: number; canaryError: number; canaryP99: number; bad: number };

function health(release: Release, share: number, served: number): Health {
  const v2 = served * share * TICK_S;
  switch (release) {
    case "good":
      return { serviceError: 0, serviceP99: FAST_P99_MS, canaryError: 0, canaryP99: FAST_P99_MS, bad: 0 };
    case "errors":
      return { serviceError: share * V2_ERROR_RATE, serviceP99: FAST_P99_MS, canaryError: V2_ERROR_RATE, canaryP99: FAST_P99_MS, bad: v2 * V2_ERROR_RATE };
    case "slow":
      // The service p99 turns slow once more than 1% of requests are slow.
      return { serviceError: 0, serviceP99: share > 0.01 ? SLOW_P99_MS : FAST_P99_MS, canaryError: 0, canaryP99: SLOW_P99_MS, bad: v2 };
    case "incompatible": {
      const rate = mixedFailureRate(share);
      // A v2 pod fails whenever the user's earlier request was served by v1.
      return { serviceError: rate, serviceP99: FAST_P99_MS, canaryError: share > 0 ? 1 - share : 0, canaryP99: FAST_P99_MS, bad: served * rate * TICK_S };
    }
  }
}

const canaryPods = (weight: number) => Math.max(1, Math.ceil((weight / 100) * FLEET));
const pct = (n: number) => Math.round(n * 100) + "%";

export function simulate(variant: Variant): { frames: Frame[]; summary: Summary } {
  const { strategy, release } = variant;
  const limits = ROLLING_OPTIONS[variant.rolling];
  let pods: Pod[] = Array.from({ length: FLEET }, () => ({ version: 1 as Version, readyAt: -1 }));
  let target: Version = 2;
  let active: Version = 1; // blue-green: the colour the router points at
  let switchedAt = -1;
  // Canary: index into CANARY_STEPS (its length means promotion), current weight, ticks of analysis left.
  let step = 0;
  let weight = 0;
  let analysisLeft = 0;
  let stage: "scaling" | "analysing" | "promoted" | "aborted" = "scaling";
  let promotedAt = -1;

  let streak = 0;
  let detectedAt: number | null = null;
  let detectedBy: Summary["detectedBy"] = null;
  let rollbackAt: number | null = null;
  let clearedAt: number | null = null;
  let completedAt: number | null = null;
  let badAfterDetection = 0;
  const frames: Frame[] = [];

  for (let tick = 0; tick < HORIZON; tick++) {
    const events: string[] = [];
    const rollingBack = rollbackAt !== null && tick >= rollbackAt;
    if (tick === rollbackAt) {
      target = 1;
      events.push(strategy === "canary" ? "Analysis failed: weight back to 0%, canary pods removed" : "Rollback to v1 starts");
    }
    if (tick === 0) events.push("Deploy v2");

    // 1. The controller acts.
    if (strategy === "recreate") {
      if (tick === 0 || tick === rollbackAt) {
        pods = Array.from({ length: FLEET }, () => ({ version: target, readyAt: tick + STARTUP_TICKS }));
        events.push(`All v${target === 2 ? 1 : 2} pods stopped, ${FLEET} v${target} pods starting`);
      }
    } else if (strategy === "rolling") {
      pods = reconcileRolling(pods, target, limits, tick);
    } else if (strategy === "blue-green") {
      const have = pods.filter((p) => p.version === target).length;
      for (let i = have; i < FLEET; i++) pods.push({ version: target, readyAt: tick + STARTUP_TICKS });
      if (active !== target && pods.filter((p) => p.version === target && isReady(p, tick)).length === FLEET) {
        active = target;
        switchedAt = tick;
        events.push(`Router switched to ${target === 2 ? "green (v2)" : "blue (v1)"}`);
      }
      const keepFor = rollingBack ? 0 : KEEP_OLD_TICKS;
      if (active === target && tick >= switchedAt + keepFor && pods.some((p) => p.version !== target)) {
        pods = pods.filter((p) => p.version === target);
        events.push(rollingBack ? "Green fleet removed" : "Blue fleet scaled down");
      }
    } else {
      if (tick === rollbackAt) {
        stage = "aborted";
        weight = 0;
        pods = pods.filter((p) => p.version === 1);
      }
      if (stage === "scaling") {
        const want = step < CANARY_STEPS.length ? canaryPods(CANARY_STEPS[step]) : FLEET;
        const have = pods.filter((p) => p.version === 2).length;
        for (let i = have; i < want; i++) pods.push({ version: 2, readyAt: tick + STARTUP_TICKS });
        if (pods.filter((p) => p.version === 2 && isReady(p, tick)).length === want) {
          if (step < CANARY_STEPS.length) {
            weight = CANARY_STEPS[step];
            analysisLeft = ANALYSIS_TICKS;
            stage = "analysing";
            events.push(`Canary weight ${weight}%, analysis running`);
          } else {
            weight = 100;
            stage = "promoted";
            promotedAt = tick;
            events.push("Promoted: 100% of traffic on v2");
          }
        }
      }
      if (stage === "promoted" && tick === promotedAt + KEEP_OLD_TICKS) {
        pods = pods.filter((p) => p.version === 2);
        events.push("Old stable pods scaled down");
      }
    }

    // 2. Traffic for this tick.
    const v1Ready = pods.filter((p) => p.version === 1 && isReady(p, tick)).length;
    const v2Ready = pods.filter((p) => p.version === 2 && isReady(p, tick)).length;
    let share: number;
    let capacity: number;
    if (strategy === "blue-green") {
      share = active === 2 ? 1 : 0;
      capacity = (active === 2 ? v2Ready : v1Ready) * POD_CAPACITY;
    } else {
      share = strategy === "canary" ? weight / 100 : v1Ready + v2Ready ? v2Ready / (v1Ready + v2Ready) : 0;
      capacity = (v1Ready + v2Ready) * POD_CAPACITY;
    }
    const served = Math.min(DEMAND, capacity);
    const h = health(release, share, served);

    // 3. Detection: the canary gate checks the canary's own metrics; an alert watches the whole service.
    if (detectedAt === null) {
      if (strategy === "canary" && stage === "analysing" && (h.canaryError > ERROR_LIMIT || h.canaryP99 > P99_LIMIT_MS)) {
        detectedAt = tick;
        detectedBy = "gate";
        rollbackAt = tick + 1;
        events.push("Canary analysis fails");
      } else {
        streak = h.serviceError > ERROR_LIMIT || h.serviceP99 > P99_LIMIT_MS ? streak + 1 : 0;
        if (streak >= ALERT_TICKS) {
          detectedAt = tick;
          detectedBy = "alert";
          rollbackAt = tick + RESPOND_TICKS;
          events.push("Alert fires; on-call decides to roll back");
        }
      }
    } else if (detectedAt !== null && tick > detectedAt) {
      badAfterDetection += h.bad;
    }
    if (strategy === "canary" && stage === "analysing" && detectedAt === null) {
      analysisLeft--;
      if (analysisLeft === 0) {
        step++;
        stage = "scaling";
      }
    }

    if (rollingBack && clearedAt === null && share === 0) clearedAt = tick;
    if (completedAt === null && !rollingBack && share === 1 && v2Ready === FLEET && pods.filter((p) => p.version === 2).length === FLEET) {
      completedAt = tick;
      if (strategy !== "blue-green" && strategy !== "canary") events.push("Rollout complete");
    }

    const status =
      strategy === "canary"
        ? stage === "aborted" ? "aborted" : stage === "promoted" ? "promoted" : `weight ${weight}%`
        : `v2 gets ${pct(share)}`;
    frames.push({
      tick,
      time: tick * TICK_S,
      pods: [...pods].sort((a, b) => a.version - b.version || a.readyAt - b.readyAt),
      v1Ready,
      v1Starting: pods.filter((p) => p.version === 1).length - v1Ready,
      v2Ready,
      v2Starting: pods.filter((p) => p.version === 2).length - v2Ready,
      share,
      weight: strategy === "canary" ? weight : 0,
      capacity,
      served,
      dropped: DEMAND - served,
      bad: h.bad,
      serviceErrorRate: h.serviceError,
      serviceP99: h.serviceP99,
      status,
      events,
    });
  }

  const sum = (f: (x: Frame) => number) => frames.reduce((s, x) => s + f(x), 0);
  const seconds = (t: number | null) => (t === null ? null : t * TICK_S);
  return {
    frames,
    summary: {
      badRequests: Math.round(sum((f) => f.bad)),
      dropped: sum((f) => f.dropped * TICK_S),
      downtimeS: sum((f) => (f.served === 0 ? TICK_S : 0)),
      peakExtra: Math.max(0, ...frames.map((f) => f.pods.length - FLEET)),
      extraInstanceSeconds: sum((f) => Math.max(0, f.pods.length - FLEET) * TICK_S),
      completedAtS: seconds(completedAt),
      detectedAtS: seconds(detectedAt),
      detectedBy,
      rollbackAtS: seconds(rollbackAt),
      clearedAtS: seconds(clearedAt),
      badAfterDetection: Math.round(badAfterDetection),
    },
  };
}
