/**
 * Three pods behind a Kubernetes Service, probed by the kubelet once a second of simulated time.
 *
 * The mechanism follows the Kubernetes docs ("Liveness, Readiness, and Startup Probes" and "Pod
 * Lifecycle"): each probe runs every `periodSeconds` from its start, fails when the check errors or
 * takes longer than `timeoutSeconds`, and acts after `failureThreshold` consecutive failures
 * (successThreshold is 1). Readiness failure only removes the pod from the Service's endpoints;
 * liveness or startup failure kills the container, which restarts after the kubelet's back-off. A
 * startup probe holds liveness and readiness back until it has passed once.
 *
 * Load, capacity, start times and latencies are illustrative.
 */

export type Scenario = "none" | "restart" | "db" | "deadlock" | "spike";
/** What a probe checks: nothing, the process's own HTTP endpoint, or an endpoint that also queries the shared database. */
export type CheckKind = "off" | "local" | "deep";
export type ProbeName = "startup" | "liveness" | "readiness";

export type HealthConfig = {
  scenario: Scenario;
  liveness: CheckKind;
  readiness: CheckKind;
  /** A startup probe running the liveness check (local when liveness is off), failureThreshold 30. */
  startup: boolean;
  /** Seconds from container start until the app answers (a JVM warming up). */
  startSeconds: number;
  /** Shared by liveness and readiness here; real pods set each probe separately. */
  period: number;
  timeout: number;
  failureThreshold: number;
  initialDelay: number;
};

export const DEFAULTS: HealthConfig = {
  scenario: "db",
  liveness: "deep",
  readiness: "deep",
  startup: true,
  startSeconds: 60,
  // Kubernetes defaults: periodSeconds 10, timeoutSeconds 1, failureThreshold 3, initialDelaySeconds 0.
  period: 10,
  timeout: 1,
  failureThreshold: 3,
  initialDelay: 0,
};

export const POD_NAMES = ["A", "B", "C"] as const;
/** Each running pod's probes tick at a different offset, as pods started at different moments. */
export const POD_PHASE = [0, 3, 6] as const;
export const DURATION = 180;
export const EVENT_START = 30;
export const EVENT_END = 70;
/** Requests per second the Service receives, and during the spike. */
export const BASE_LOAD = 60;
export const SPIKE_LOAD = 150;
/** Requests per second one pod can answer. */
export const CAPACITY = 40;
export const STARTUP_FAILURE_THRESHOLD = 30;
/** Seconds a check takes. */
export const LOCAL_LATENCY = 0.01;
export const DB_LATENCY = 0.05;
export const DB_SLOW_LATENCY = 3;
/** Added to a probe's answer time while the pod was over capacity in the previous second (queued behind requests). */
export const OVERLOAD_LATENCY = 2;
/** The kubelet's crash back-off: starts at 10 s, doubles, capped at 300 s, reset after 10 minutes of running. */
export const BACKOFF_INITIAL = 10;
export const BACKOFF_MAX = 5 * 60;
export const BACKOFF_RESET = 10 * 60;

/**
 * Delay before a restart, given how many back-offs this container has already had. The first
 * crash restarts at once; then 10 s, 20 s, 40 s … capped at 300 s.
 */
export function backoffDelay(previous: number): number {
  if (previous <= 0) return 0;
  return Math.min(BACKOFF_INITIAL * 2 ** (previous - 1), BACKOFF_MAX);
}

export type ProbeRun = { probe: ProbeName; ok: boolean; fails: number; why: string };

export type PodPhase = "starting" | "running" | "deadlocked" | "backoff";

export type PodFrame = {
  name: string;
  phase: PodPhase;
  /** In the Service's endpoints this second. */
  ready: boolean;
  restarts: number;
  load: number;
  served: number;
  failed: number;
  /** Probes that ran this second. */
  probes: ProbeRun[];
  killed: ProbeName | null;
  /** Seconds of back-off before the pending restart (phase "backoff"). */
  backoff: number;
  /** Second the next container starts, while in back-off. */
  restartAt: number | null;
  startupDone: boolean;
  liveFails: number;
  readyFails: number;
};

export type Frame = {
  t: number;
  offered: number;
  served: number;
  failed: number;
  ready: number;
  dbSlow: boolean;
  spike: boolean;
  pods: PodFrame[];
  totals: { served: number; failed: number; restarts: number };
};

type Pod = {
  /** null while waiting to restart. */
  containerStart: number | null;
  restartAt: number | null;
  backoff: number;
  backoffs: number;
  restarts: number;
  startupDone: boolean;
  startupFails: number;
  /** Liveness and readiness tick at anchor + k × period. */
  anchor: number;
  startupAnchor: number;
  liveFails: number;
  readyFails: number;
  ready: boolean;
  lastLoad: number;
};

const isDue = (t: number, anchor: number, period: number) => t >= anchor && (t - anchor) % period === 0;

export const inEvent = (t: number) => t >= EVENT_START && t < EVENT_END;

export function simulate(cfg: HealthConfig): Frame[] {
  // Pods already running for a long time at t = 0: started, ready, probes on their own phase.
  const pods: Pod[] = POD_PHASE.map((phase) => ({
    containerStart: -BACKOFF_RESET * 2,
    restartAt: null,
    backoff: 0,
    backoffs: 0,
    restarts: 0,
    startupDone: true,
    startupFails: 0,
    anchor: phase,
    startupAnchor: phase,
    liveFails: 0,
    readyFails: 0,
    ready: true,
    lastLoad: 0,
  }));

  const startContainer = (pod: Pod, t: number) => {
    pod.containerStart = t;
    pod.restartAt = null;
    pod.backoff = 0;
    pod.startupDone = !cfg.startup;
    pod.startupFails = 0;
    pod.startupAnchor = t + cfg.initialDelay;
    pod.anchor = t + cfg.initialDelay;
    pod.liveFails = 0;
    pod.readyFails = 0;
    // A container with no readiness probe is Ready once running (and started, if it has a startup probe).
    pod.ready = cfg.readiness === "off" && pod.startupDone;
    pod.lastLoad = 0;
  };

  const kill = (pod: Pod, t: number) => {
    if (t - (pod.containerStart ?? t) >= BACKOFF_RESET) pod.backoffs = 0;
    pod.backoff = backoffDelay(pod.backoffs);
    pod.backoffs += 1;
    pod.restarts += 1;
    pod.restartAt = t + 1 + pod.backoff;
    pod.containerStart = null;
    pod.ready = false;
    pod.lastLoad = 0;
  };

  const frames: Frame[] = [];
  const totals = { served: 0, failed: 0, restarts: 0 };

  for (let t = 0; t <= DURATION; t++) {
    const dbSlow = cfg.scenario === "db" && inEvent(t);
    const spike = cfg.scenario === "spike" && inEvent(t);
    const offered = spike ? SPIKE_LOAD : BASE_LOAD;
    const probeRuns: ProbeRun[][] = pods.map(() => []);
    const killed: (ProbeName | null)[] = pods.map(() => null);

    // 1. Lifecycle: pending restarts start, a rollout replaces B.
    pods.forEach((pod, i) => {
      if (pod.containerStart === null && pod.restartAt !== null && t >= pod.restartAt) startContainer(pod, t);
      if (cfg.scenario === "restart" && i === 1 && t === EVENT_START) startContainer(pod, t);
    });

    const appUp = (pod: Pod) => pod.containerStart !== null && t - pod.containerStart >= cfg.startSeconds;
    const deadlocked = (pod: Pod, i: number) =>
      cfg.scenario === "deadlock" && i === 1 && t >= EVENT_START && pod.containerStart !== null && pod.containerStart < EVENT_START;

    const check = (kind: Exclude<CheckKind, "off">, pod: Pod, i: number): { ok: boolean; why: string } => {
      if (!appUp(pod)) return { ok: false, why: "connection refused: still starting" };
      if (deadlocked(pod, i)) return { ok: false, why: `no answer in ${cfg.timeout}s: deadlocked` };
      const overloaded = pod.lastLoad > CAPACITY;
      const latency = (kind === "deep" ? (dbSlow ? DB_SLOW_LATENCY : DB_LATENCY) : LOCAL_LATENCY) + (overloaded ? OVERLOAD_LATENCY : 0);
      if (latency <= cfg.timeout) return { ok: true, why: `answered in ${latency < 1 ? Math.round(latency * 1000) + "ms" : latency + "s"}` };
      const cause = kind === "deep" && dbSlow ? "database slow" : "queued behind requests";
      return { ok: false, why: `no answer in ${cfg.timeout}s: ${cause}` };
    };

    // 2. The kubelet's probes.
    pods.forEach((pod, i) => {
      if (pod.containerStart === null) return;
      const runs = probeRuns[i];

      if (!pod.startupDone) {
        if (isDue(t, pod.startupAnchor, cfg.period)) {
          const r = check(cfg.liveness === "deep" ? "deep" : "local", pod, i);
          if (r.ok) {
            pod.startupDone = true;
            pod.anchor = t + cfg.initialDelay;
            if (cfg.readiness === "off") pod.ready = true;
          } else pod.startupFails += 1;
          runs.push({ probe: "startup", ok: r.ok, fails: pod.startupFails, why: r.why });
          if (pod.startupFails >= STARTUP_FAILURE_THRESHOLD) {
            killed[i] = "startup";
            kill(pod, t);
            return;
          }
        }
        if (!pod.startupDone) return;
      }

      if (cfg.liveness !== "off" && isDue(t, pod.anchor, cfg.period)) {
        const r = check(cfg.liveness, pod, i);
        pod.liveFails = r.ok ? 0 : pod.liveFails + 1;
        runs.push({ probe: "liveness", ok: r.ok, fails: pod.liveFails, why: r.why });
        if (pod.liveFails >= cfg.failureThreshold) {
          killed[i] = "liveness";
          kill(pod, t);
          return;
        }
      }

      if (cfg.readiness !== "off" && isDue(t, pod.anchor, cfg.period)) {
        const r = check(cfg.readiness, pod, i);
        pod.readyFails = r.ok ? 0 : pod.readyFails + 1;
        if (r.ok) pod.ready = true;
        else if (pod.readyFails >= cfg.failureThreshold) pod.ready = false;
        runs.push({ probe: "readiness", ok: r.ok, fails: pod.readyFails, why: r.why });
      }
    });

    // 3. The Service spreads this second's requests evenly over the ready endpoints.
    const readyPods = pods.filter((p) => p.ready);
    const share = readyPods.length ? offered / readyPods.length : 0;
    const podFrames: PodFrame[] = pods.map((pod, i) => {
      const load = pod.ready ? share : 0;
      const able = appUp(pod) && !deadlocked(pod, i) && !dbSlow;
      const served = able ? Math.min(load, CAPACITY) : 0;
      pod.lastLoad = load;
      const waiting = pod.containerStart === null;
      const phase: PodPhase = waiting ? "backoff" : !appUp(pod) ? "starting" : deadlocked(pod, i) ? "deadlocked" : "running";
      return {
        name: POD_NAMES[i],
        phase,
        ready: pod.ready,
        restarts: pod.restarts,
        load,
        served,
        failed: load - served,
        probes: probeRuns[i],
        killed: killed[i],
        backoff: waiting ? pod.backoff : 0,
        restartAt: waiting ? pod.restartAt : null,
        startupDone: pod.startupDone,
        liveFails: pod.liveFails,
        readyFails: pod.readyFails,
      };
    });

    const served = podFrames.reduce((sum, p) => sum + p.served, 0);
    const failed = offered - served;
    totals.served += served;
    totals.failed += failed;
    totals.restarts = pods.reduce((sum, p) => sum + p.restarts, 0);
    frames.push({ t, offered, served, failed, ready: readyPods.length, dbSlow, spike, pods: podFrames, totals: { ...totals } });
  }
  return frames;
}

export function summarize(frames: Frame[]) {
  const last = frames[frames.length - 1];
  const failing = frames.filter((f) => f.failed > 0);
  return {
    restarts: last.totals.restarts,
    served: last.totals.served,
    failed: last.totals.failed,
    zeroReadySeconds: frames.filter((f) => f.ready === 0).length,
    lastFailure: failing.length ? failing[failing.length - 1].t : null,
  };
}

export type TimelineEvent = { t: number; pod: string; text: string; tone: "failure" | "success" | "side" | "primary" };

const PROBE_LABEL: Record<ProbeName, string> = { startup: "Startup", liveness: "Liveness", readiness: "Readiness" };

/** The moments worth narrating: kills, back-off, endpoint changes, startup passing, the event itself. */
export function timelineEvents(frames: Frame[], cfg: HealthConfig): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  const eventText: Record<Scenario, [string, string] | null> = {
    none: null,
    restart: ["A rollout replaces B with a new container.", ""],
    db: [`The shared database slows to ${DB_SLOW_LATENCY}s per query.`, "The database is fast again."],
    deadlock: ["B deadlocks: its process is up but every request thread is stuck.", ""],
    spike: [`Traffic jumps to ${SPIKE_LOAD} requests/s, more than ${3 * CAPACITY} the pods can answer.`, `Traffic falls back to ${BASE_LOAD} requests/s.`],
  };
  frames.forEach((f, i) => {
    const prev = frames[i - 1];
    const ev = eventText[cfg.scenario];
    if (ev && f.t === EVENT_START) out.push({ t: f.t, pod: "", text: ev[0], tone: "side" });
    if (ev && ev[1] && f.t === EVENT_END) out.push({ t: f.t, pod: "", text: ev[1], tone: "primary" });
    f.pods.forEach((p, j) => {
      const before = prev?.pods[j];
      const run = p.killed ? p.probes.find((r) => r.probe === p.killed) : undefined;
      if (p.killed && run) {
        const wait = p.backoff ? `CrashLoopBackOff: next start in ${p.backoff}s` : "restarting at once";
        out.push({ t: f.t, pod: p.name, text: `${PROBE_LABEL[p.killed]} failed ${run.fails}× (${run.why}). Kubelet kills ${p.name}, restart #${p.restarts}, ${wait}.`, tone: "failure" });
        return;
      }
      if (before && before.phase === "backoff" && p.phase !== "backoff") out.push({ t: f.t, pod: p.name, text: `${p.name}'s new container starts; the app needs ${cfg.startSeconds}s to warm up.`, tone: "primary" });
      if (before && !before.startupDone && p.startupDone && p.phase !== "backoff" && cfg.startup) out.push({ t: f.t, pod: p.name, text: `${p.name}'s startup probe passes; liveness and readiness take over.`, tone: "success" });
      if (before && before.ready && !p.ready) {
        const r = p.probes.find((x) => x.probe === "readiness");
        out.push({ t: f.t, pod: p.name, text: `${p.name} leaves the endpoints${r ? ` after ${r.fails} readiness failures (${r.why})` : ""}; it keeps running, with no traffic.`, tone: "side" });
      }
      if (before && !before.ready && p.ready) out.push({ t: f.t, pod: p.name, text: `${p.name} is Ready and back in the endpoints.`, tone: "success" });
      if (before && before.failed === 0 && p.failed > 0 && p.ready && !before.killed)
        out.push({ t: f.t, pod: p.name, text: `${p.name} is in the endpoints but fails ${Math.round(p.failed)} requests/s.`, tone: "failure" });
    });
  });
  return out;
}

/** A sound baseline: local liveness, readiness that checks the database, a startup probe, Kubernetes default numbers. */
export const BASELINE: HealthConfig = { ...DEFAULTS, scenario: "none", liveness: "local", readiness: "deep" };

/** States the page's "show me" buttons put the sim in: a configuration and the second to look at. */
export const PRESETS = {
  cascade: { cfg: DEFAULTS, t: 95 },
  dbReadiness: { cfg: { ...BASELINE, scenario: "db" }, t: 62 },
  noReadiness: { cfg: { ...BASELINE, scenario: "restart", readiness: "off", startup: false, startSeconds: 15 }, t: 38 },
  crashLoop: { cfg: { ...BASELINE, scenario: "restart", startup: false }, t: 150 },
  startupProbe: { cfg: { ...BASELINE, scenario: "restart" }, t: 92 },
  deadlockReadiness: { cfg: { ...BASELINE, scenario: "deadlock", liveness: "off", readiness: "local" }, t: 120 },
  deadlockLiveness: { cfg: { ...BASELINE, scenario: "deadlock", readiness: "local" }, t: 120 },
  spikeCascade: { cfg: { ...BASELINE, scenario: "spike", readiness: "local" }, t: 90 },
  spikeTolerant: { cfg: { ...BASELINE, scenario: "spike", readiness: "local", timeout: 5 }, t: 50 },
} satisfies Record<string, { cfg: HealthConfig; t: number }>;

export type PresetName = keyof typeof PRESETS;
