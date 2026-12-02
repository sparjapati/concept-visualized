/**
 * Load balancing algorithms: a balancer in front of a small fleet picks a backend for each
 * request. Requests of varying cost arrive (a seeded Poisson stream), backends run them on a few
 * workers and queue the rest, and every algorithm sees the same arrivals for the same seed.
 * Pure and step-able: `stepLb` advances one tick, `route` sends one request.
 */
import { createRing, hash, modNOwner, ownerOf, type HashRing } from "./hash-ring";

export const TICK_MS = 100;
/** A typical request: 300–500 ms of work. */
export const BASE_COST_MS = 400;
/** A slow request (a report): about 5 s of work. */
export const SLOW_COST_MS = 5 * 1000;
/** In the "some slow" mix, one request in this many is a slow one. */
export const SLOW_EVERY = 8;
/** In the "hot client" mix, this share of requests comes from one client. */
export const HOT_SHARE = 0.5;
export const CLIENT_COUNT = 20;
export const HOT_CLIENT = "c1";
/** How long a backend that fails fast takes to return its error. */
export const FAIL_FAST_MS = 5;
/** Outlier detection: consecutive errors before a backend is ejected. */
export const EJECT_AFTER_ERRORS = 3;
export const EJECT_MS = 10 * 1000;
/** Outlier detection: ejected when its latency average is this many times its peers' median. */
export const SLOW_OUTLIER_FACTOR = 4;
/** Completions a backend needs (since it was last admitted) before it can be judged slow. */
export const SLOW_OUTLIER_SAMPLES = 5;
/** Completed latencies kept for the percentiles. */
export const LATENCY_WINDOW = 200;
/** Per-tick smoothing of each backend's load (≈ the last 5 s). */
export const LOAD_SMOOTHING = 0.02;
export const EWMA_ALPHA = 0.3;
/** A restarted (cold) backend starts at this share of its speed and warms up over WARMUP_MS. */
export const COLD_SPEED = 0.25;
export const WARMUP_MS = 10 * 1000;
/** Slow start never gives a new backend less than this share of its weight. */
export const MIN_SLOW_START_WEIGHT = 0.05;
export const SLOW_START_MS = 30 * 1000;
export const RING_VNODES = 64;

export const ALGORITHMS = [
  "round-robin",
  "weighted-round-robin",
  "random",
  "least-connections",
  "least-time",
  "p2c",
  "ring-hash",
] as const;
export type Algorithm = (typeof ALGORITHMS)[number];

export const MIXES = ["uniform", "some-slow", "hot-client"] as const;
export type Mix = (typeof MIXES)[number];

export type ServerSpec = {
  name: string;
  /** Requests it runs at once; the rest wait in its queue. */
  workers: number;
  /** 1 = normal; 0.25 = a noisy neighbour or GC storm makes everything take 4× as long. */
  speed: number;
  /** Configured weight (weighted round robin, weighted least connections). */
  weight: number;
  /** Passes its health check but fails every request fast. */
  failing: boolean;
};

const server = (name: string, over: Partial<ServerSpec> = {}): ServerSpec => ({
  name,
  workers: 2,
  speed: 1,
  weight: 1,
  failing: false,
  ...over,
});

export const FLEETS = {
  identical: [server("api-1"), server("api-2"), server("api-3"), server("api-4")],
  /** api-1 is a 4× bigger box, configured with weight 4. */
  "big-box": [server("api-1", { workers: 8, weight: 4 }), server("api-2"), server("api-3"), server("api-4")],
  /** api-2 has turned slow (noisy neighbour, GC storm); its weight still says 1. */
  "slow-node": [server("api-1"), server("api-2", { speed: 0.25 }), server("api-3"), server("api-4")],
  /** api-3 passes /health but fails every request fast. */
  failing: [server("api-1"), server("api-2"), server("api-3", { failing: true }), server("api-4")],
} satisfies Record<string, ServerSpec[]>;
export type Fleet = keyof typeof FLEETS;

export type Job = { id: number; client: string; cost: number; remaining: number; arrivedAt: number };

export type Server = ServerSpec & {
  running: Job[];
  queue: Job[];
  /** When it (re)started; -Infinity for a backend that has been up all along. */
  startedAt: number;
  /** Just restarted: cold JIT and caches, so it runs slower until it warms up. */
  cold: boolean;
  sent: number;
  errors: number;
  completed: number;
  latencySumMs: number;
  /** Peak-EWMA of its response times. */
  ewmaMs: number;
  consecutiveErrors: number;
  ejectedUntil: number;
  /** Completions since it was last admitted (outlier detection needs a few before judging it slow). */
  samples: number;
  /** In-flight per worker, smoothed over the last few seconds. */
  load: number;
};

export type Decision = { client: string; server: string; reason: string; failed: boolean };

export type LbConfig = {
  algorithm: Algorithm;
  servers: readonly ServerSpec[];
  ratePerSec: number;
  mix: Mix;
  seed: number;
  outlierDetection: boolean;
  /** 0 = off; otherwise a new backend's weight ramps up over this long. */
  slowStartMs: number;
};

export type LbState = {
  config: LbConfig;
  now: number;
  servers: Server[];
  rng: number;
  rrCounter: number;
  /** Smooth weighted round robin's running weights, one per server. */
  wrrCurrent: number[];
  nextId: number;
  /** The last LATENCY_WINDOW successful response times. */
  latencies: number[];
  totalSent: number;
  totalErrors: number;
  totalCompleted: number;
  last: Decision | null;
};

// ── Seeded randomness (mulberry32, its state kept in LbState so steps stay pure) ─────────────

function rngNext(a: number): { value: number; state: number } {
  const state = (a + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state };
}

/** A mutable cursor over the state's random numbers, written back when the step is done. */
type Rng = { state: number; next: () => number };
function cursor(state: number): Rng {
  const rng: Rng = {
    state,
    next: () => {
      const r = rngNext(rng.state);
      rng.state = r.state;
      return r.value;
    },
  };
  return rng;
}

function poisson(mean: number, rng: Rng): number {
  if (mean <= 0) return 0;
  const limit = Math.exp(-mean);
  let k = 0;
  let p = rng.next();
  while (p > limit) {
    k++;
    p *= rng.next();
  }
  return k;
}

// ── Fleet ─────────────────────────────────────────────────────────────────────

function initialServer(spec: ServerSpec): Server {
  return {
    ...spec,
    running: [],
    queue: [],
    startedAt: Number.NEGATIVE_INFINITY,
    cold: false,
    sent: 0,
    errors: 0,
    completed: 0,
    latencySumMs: 0,
    ewmaMs: BASE_COST_MS,
    consecutiveErrors: 0,
    ejectedUntil: 0,
    samples: 0,
    load: 0,
  };
}

export function createLb(config: LbConfig): LbState {
  return {
    config,
    now: 0,
    servers: config.servers.map(initialServer),
    rng: config.seed >>> 0,
    rrCounter: 0,
    wrrCurrent: config.servers.map(() => 0),
    nextId: 1,
    latencies: [],
    totalSent: 0,
    totalErrors: 0,
    totalCompleted: 0,
    last: null,
  };
}

/** Requests running plus queued: the "connections" least-connections counts. */
export function inFlight(s: Server): number {
  return s.running.length + s.queue.length;
}

export function isEjected(s: Server, now: number): boolean {
  return s.ejectedUntil > now;
}

function effectiveSpeed(s: Server, now: number): number {
  if (!s.cold) return s.speed;
  const warm = Math.min(1, (now - s.startedAt) / WARMUP_MS);
  return s.speed * (COLD_SPEED + (1 - COLD_SPEED) * warm);
}

function effectiveWeight(s: Server, now: number, slowStartMs: number): number {
  if (slowStartMs <= 0) return s.weight;
  const ramp = Math.min(1, (now - s.startedAt) / slowStartMs);
  return s.weight * Math.max(MIN_SLOW_START_WEIGHT, ramp);
}

const ringCache = new Map<string, HashRing>();
function ringOf(names: string[]): HashRing {
  const key = names.join(",");
  let ring = ringCache.get(key);
  if (!ring) {
    ring = createRing(names, RING_VNODES);
    ringCache.set(key, ring);
  }
  return ring;
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

// ── Picking a backend ─────────────────────────────────────────────────────────

type Pick = { index: number; reason: string; rrCounter: number; wrrCurrent: number[] };

/** Lowest score wins; ties go round the fleet from a rotating start, so idle backends share. */
function lowest(candidates: number[], score: (i: number) => number, rrCounter: number): number {
  let best = -1;
  for (let k = 0; k < candidates.length; k++) {
    const i = candidates[(rrCounter + k) % candidates.length];
    if (best === -1 || score(i) < score(best)) best = i;
  }
  return best;
}

function pick(state: LbState, client: string, rng: Rng): Pick {
  const { servers, now, config } = state;
  let candidates = servers.map((_, i) => i).filter((i) => !isEjected(servers[i], now));
  // Panic mode: with every backend ejected, use them all rather than refuse everything.
  if (candidates.length === 0) candidates = servers.map((_, i) => i);
  const weight = (i: number) => effectiveWeight(servers[i], now, config.slowStartMs);
  const loadScore = (i: number) => (inFlight(servers[i]) + 1) / weight(i);
  const sameWeights = candidates.every((i) => servers[i].weight === servers[candidates[0]].weight);
  const { rrCounter } = state;
  let wrrCurrent = state.wrrCurrent;

  switch (config.algorithm) {
    case "round-robin": {
      const index = candidates[rrCounter % candidates.length];
      return { index, reason: "next in turn", rrCounter: rrCounter + 1, wrrCurrent };
    }
    case "weighted-round-robin": {
      // nginx's smooth weighted round robin: add each weight, pick the largest, subtract the total.
      wrrCurrent = [...wrrCurrent];
      let total = 0;
      let index = candidates[0];
      for (const i of candidates) {
        const w = weight(i);
        total += w;
        wrrCurrent[i] += w;
        if (wrrCurrent[i] > wrrCurrent[index]) index = i;
      }
      wrrCurrent[index] -= total;
      return { index, reason: `next in weighted turn (w ${servers[index].weight})`, rrCounter, wrrCurrent };
    }
    case "random": {
      const index = candidates[Math.floor(rng.next() * candidates.length)];
      return { index, reason: "random pick", rrCounter, wrrCurrent };
    }
    case "least-connections": {
      const index = lowest(candidates, loadScore, rrCounter);
      const reason = sameWeights
        ? `fewest in flight (${inFlight(servers[index])})`
        : `fewest in flight per weight (${inFlight(servers[index])}/${servers[index].weight})`;
      return { index, reason, rrCounter: rrCounter + 1, wrrCurrent };
    }
    case "least-time": {
      const index = lowest(candidates, (i) => servers[i].ewmaMs * loadScore(i), rrCounter);
      return { index, reason: `lowest EWMA × load (${formatMs(servers[index].ewmaMs)})`, rrCounter: rrCounter + 1, wrrCurrent };
    }
    case "p2c": {
      if (candidates.length === 1) return { index: candidates[0], reason: "only backend left", rrCounter, wrrCurrent };
      const a = candidates[Math.floor(rng.next() * candidates.length)];
      const others = candidates.filter((i) => i !== a);
      const b = others[Math.floor(rng.next() * others.length)];
      const index = loadScore(b) < loadScore(a) ? b : a;
      const reason = `${servers[a].name} (${inFlight(servers[a])}) vs ${servers[b].name} (${inFlight(servers[b])})`;
      return { index, reason, rrCounter, wrrCurrent };
    }
    case "ring-hash": {
      const names = candidates.map((i) => servers[i].name);
      const owner = ownerOf(ringOf(names), client);
      return { index: servers.findIndex((s) => s.name === owner), reason: `ring hash of ${client}`, rrCounter, wrrCurrent };
    }
  }
}

function routeWith(state: LbState, job: { client: string; cost: number }, rng: Rng): LbState {
  const choice = pick(state, job.client, rng);
  const target = state.servers[choice.index];
  const full: Job = { id: state.nextId, client: job.client, cost: job.cost, remaining: job.cost, arrivedAt: state.now };
  let updated: Server = { ...target, sent: target.sent + 1 };
  let totalErrors = state.totalErrors;
  if (target.failing) {
    totalErrors++;
    updated = { ...updated, errors: target.errors + 1, consecutiveErrors: target.consecutiveErrors + 1 };
    if (state.config.outlierDetection && updated.consecutiveErrors >= EJECT_AFTER_ERRORS) {
      updated = { ...updated, ejectedUntil: state.now + EJECT_MS, consecutiveErrors: 0, samples: 0 };
    }
  } else if (target.running.length < target.workers) {
    updated = { ...updated, running: [...target.running, full] };
  } else {
    updated = { ...updated, queue: [...target.queue, full] };
  }
  const servers = state.servers.map((s, i) => (i === choice.index ? updated : s));
  return {
    ...state,
    servers,
    nextId: state.nextId + 1,
    rrCounter: choice.rrCounter,
    wrrCurrent: choice.wrrCurrent,
    totalSent: state.totalSent + 1,
    totalErrors,
    last: { client: job.client, server: target.name, reason: choice.reason, failed: target.failing },
  };
}

/** Sends one request through the balancer now; returns the new state and where it went. */
export function route(state: LbState, job: { client: string; cost: number }): { state: LbState; decision: Decision } {
  const rng = cursor(state.rng);
  const next = { ...routeWith(state, job, rng), rng: rng.state };
  return { state: next, decision: next.last! };
}

// ── Time ──────────────────────────────────────────────────────────────────────

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function newJob(mix: Mix, rng: Rng): { client: string; cost: number } {
  const anyClient = () => `c${1 + Math.floor(rng.next() * CLIENT_COUNT)}`;
  const client = mix === "hot-client" && rng.next() < HOT_SHARE ? HOT_CLIENT : anyClient();
  const slow = mix === "some-slow" && rng.next() < 1 / SLOW_EVERY;
  const base = slow ? SLOW_COST_MS : BASE_COST_MS;
  const cost = Math.round((base * (0.75 + 0.5 * rng.next())) / 10) * 10;
  return { client, cost };
}

/** One tick: backends work on what they hold, then this tick's arrivals are routed. */
export function stepLb(state: LbState): LbState {
  const now = state.now + TICK_MS;
  let latencies = state.latencies;
  let totalCompleted = state.totalCompleted;

  let servers = state.servers.map((s) => {
    const work = TICK_MS * effectiveSpeed(s, now);
    const running: Job[] = [];
    let { ewmaMs, completed, latencySumMs, samples } = s;
    for (const job of s.running) {
      const remaining = job.remaining - work;
      if (remaining > 1e-9) {
        running.push({ ...job, remaining });
        continue;
      }
      const latency = now - job.arrivedAt;
      latencies = [...latencies, latency];
      totalCompleted++;
      completed++;
      samples++;
      latencySumMs += latency;
      ewmaMs = latency > ewmaMs ? latency : ewmaMs + EWMA_ALPHA * (latency - ewmaMs);
    }
    const free = s.workers - running.length;
    const starting = s.queue.slice(0, Math.max(0, free));
    return {
      ...s,
      running: [...running, ...starting],
      queue: s.queue.slice(starting.length),
      ewmaMs,
      completed,
      latencySumMs,
      samples,
      consecutiveErrors: completed > s.completed ? 0 : s.consecutiveErrors,
    };
  });
  if (latencies.length > LATENCY_WINDOW) latencies = latencies.slice(-LATENCY_WINDOW);

  // Passive health (outlier detection): eject a backend far slower than its peers.
  if (state.config.outlierDetection) {
    const admitted = servers.filter((s) => !isEjected(s, now) && !s.failing);
    servers = servers.map((s) => {
      if (isEjected(s, now) || s.samples < SLOW_OUTLIER_SAMPLES) return s;
      const peers = admitted.filter((p) => p.name !== s.name).map((p) => p.ewmaMs);
      if (peers.length === 0 || s.ewmaMs <= SLOW_OUTLIER_FACTOR * median(peers)) return s;
      return { ...s, ejectedUntil: now + EJECT_MS, samples: 0, ewmaMs: median(peers) };
    });
  }

  let next: LbState = { ...state, now, servers, latencies, totalCompleted };
  const rng = cursor(state.rng);
  const arrivals = poisson((state.config.ratePerSec * TICK_MS) / 1000, rng);
  for (let k = 0; k < arrivals; k++) next = routeWith(next, newJob(state.config.mix, rng), rng);

  return {
    ...next,
    rng: rng.state,
    servers: next.servers.map((s) => ({ ...s, load: s.load + (inFlight(s) / s.workers - s.load) * LOAD_SMOOTHING })),
  };
}

/** Steps for `ms` of simulated time (whole ticks). */
export function runFor(state: LbState, ms: number): LbState {
  let s = state;
  for (let t = 0; t < Math.round(ms / TICK_MS); t++) s = stepLb(s);
  return s;
}

// ── Readouts ──────────────────────────────────────────────────────────────────

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

export type LbStats = {
  p50: number | null;
  p99: number | null;
  errors: number;
  sent: number;
  /** Busiest backend's smoothed load (in-flight per worker) over the fleet's average; null when idle. */
  imbalance: number | null;
};

export function lbStats(state: LbState): LbStats {
  const sorted = [...state.latencies].sort((a, b) => a - b);
  const loads = state.servers.map((s) => s.load);
  const avg = loads.reduce((a, b) => a + b, 0) / loads.length;
  return {
    p50: percentile(sorted, 0.5),
    p99: percentile(sorted, 0.99),
    errors: state.totalErrors,
    sent: state.totalSent,
    imbalance: avg > 0.02 ? Math.max(...loads) / avg : null,
  };
}

export { formatMs };

/** One line for the sim's caption: who the request came from, where it went, and why. */
export function describeDecision(d: Decision): string {
  return `${d.client} → ${d.server}: ${d.reason}${d.failed ? " · error" : ""}`;
}

// ── Restart and slow start ────────────────────────────────────────────────────

export type RestartBucket = {
  fromSec: number;
  /** The restarted backend's share of the requests sent in this bucket. */
  share: number;
  /** Requests sent to the restarted backend in this bucket. */
  sent: number;
  /** Mean latency of the requests it finished in this bucket (0 when it finished none). */
  meanLatencyMs: number;
};

export const RESTART_BUCKET_MS = 2 * 1000;
export const RESTART_BUCKETS = SLOW_START_MS / RESTART_BUCKET_MS;
/** Bigger backends than the main sim's, so the fleet holds enough in flight for the ramp to show. */
export const RESTART_WORKERS = 8;
export const RESTART_RATE_PER_SEC = 50;

/**
 * Least connections on four identical backends under steady load; api-4 then restarts (empty and
 * cold). Per 2-second bucket after the restart, over SLOW_START_MS: its share of new requests,
 * how many it got and the mean latency of the requests it finished. Without slow start it takes
 * a near-full share while still cold; with slow start its weight ramps over SLOW_START_MS.
 */
export function restartScenario(slowStart: boolean): RestartBucket[] {
  let s = createLb({
    algorithm: "least-connections",
    servers: FLEETS.identical.map((sv) => ({ ...sv, workers: RESTART_WORKERS })),
    ratePerSec: RESTART_RATE_PER_SEC,
    mix: "uniform",
    seed: 11,
    outlierDetection: false,
    slowStartMs: slowStart ? SLOW_START_MS : 0,
  });
  s = runFor(s, 30 * 1000);
  s = {
    ...s,
    servers: s.servers.map((sv, i) =>
      i === 3 ? { ...initialServer(sv), startedAt: s.now, cold: true } : sv,
    ),
  };
  const buckets: RestartBucket[] = [];
  for (let b = 0; b < RESTART_BUCKETS; b++) {
    const before = { total: s.totalSent, sent: s.servers[3].sent, done: s.servers[3].completed, sum: s.servers[3].latencySumMs };
    s = runFor(s, RESTART_BUCKET_MS);
    const node = s.servers[3];
    const done = node.completed - before.done;
    buckets.push({
      fromSec: (b * RESTART_BUCKET_MS) / 1000,
      share: (node.sent - before.sent) / Math.max(1, s.totalSent - before.total),
      sent: node.sent - before.sent,
      meanLatencyMs: done > 0 ? (node.latencySumMs - before.sum) / done : 0,
    });
  }
  return buckets;
}

// ── Random vs two choices vs all n ───────────────────────────────────────────

/** Throws n requests at n backends that never finish them; returns each backend's count. */
export function ballsIntoBins(n: number, strategy: "random" | "two-choices" | "least", seed: number): number[] {
  const rng = cursor(seed >>> 0);
  const bins = Array<number>(n).fill(0);
  for (let ball = 0; ball < n; ball++) {
    if (strategy === "least") {
      bins[bins.indexOf(Math.min(...bins))]++;
      continue;
    }
    const a = Math.floor(rng.next() * n);
    if (strategy === "random") {
      bins[a]++;
      continue;
    }
    const b = Math.floor(rng.next() * n);
    bins[bins[b] < bins[a] ? b : a]++;
  }
  return bins;
}

// ── Hashing ───────────────────────────────────────────────────────────────────

export type Remap = { before: Record<string, string>; after: Record<string, string>; moved: string[] };

/** Where each key goes before and after `removed` leaves: hash mod N, or a consistent-hash ring. */
export function remapOnRemoval(keys: string[], servers: string[], removed: string, method: "mod-n" | "ring"): Remap {
  const remaining = servers.filter((s) => s !== removed);
  const owner = (list: string[], key: string) =>
    method === "mod-n" ? list[modNOwner(key, list.length)] : ownerOf(ringOf(list), key)!;
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const key of keys) {
    before[key] = owner(servers, key);
    after[key] = owner(remaining, key);
  }
  return { before, after, moved: keys.filter((k) => before[k] !== after[k]) };
}

export { hash as hashKey };

// ── Zones ─────────────────────────────────────────────────────────────────────

export type ZoneMode = "ignore" | "hard-pin" | "spill-over";
type Zone = { replicas: number; traffic: number };

/**
 * Two zones, each with some replicas and a share of the callers. Returns each replica's share of
 * all traffic in each zone, and the share of requests that cross zones.
 */
export function zoneShares(mode: ZoneMode, zones: { local: Zone; remote: Zone }): {
  perReplica: { local: number; remote: number };
  crossZone: number;
} {
  const total = zones.local.replicas + zones.remote.replicas;
  const keepLocal = (z: Zone) => {
    if (mode === "hard-pin") return 1;
    if (mode === "ignore") return z.replicas / total;
    return Math.min(1, z.replicas / total / z.traffic);
  };
  const localStays = zones.local.traffic * keepLocal(zones.local);
  const remoteStays = zones.remote.traffic * keepLocal(zones.remote);
  const localSpill = zones.local.traffic - localStays;
  const remoteSpill = zones.remote.traffic - remoteStays;
  return {
    perReplica: {
      local: (localStays + remoteSpill) / zones.local.replicas,
      remote: (remoteStays + localSpill) / zones.remote.replicas,
    },
    crossZone: localSpill + remoteSpill,
  };
}

// ── Retries ───────────────────────────────────────────────────────────────────

/**
 * Traffic the fleet receives, as a multiple of normal, when each attempt fails with probability
 * `failureRate` and callers retry up to `maxRetries` times; a budget caps retries at that share
 * of normal traffic.
 */
export function retryTraffic(failureRate: number, maxRetries: number, budget: number | null): number {
  let retries = 0;
  for (let k = 1; k <= maxRetries; k++) retries += failureRate ** k;
  return 1 + (budget === null ? retries : Math.min(retries, budget));
}

// ── Stale load data ───────────────────────────────────────────────────────────

/**
 * Sends `requests` new requests while nothing finishes, starting from `inFlightAtStart`. A live view
 * counts each send as it happens; a stale view keeps deciding on the snapshot it started with.
 */
export function staleWindow(
  algorithm: "least-connections" | "p2c" | "random",
  view: "live" | "stale",
  inFlightAtStart: number[],
  requests: number,
  seed: number,
): number[] {
  const rng = cursor(seed >>> 0);
  const sent = inFlightAtStart.map(() => 0);
  const n = inFlightAtStart.length;
  const seen = (i: number) => inFlightAtStart[i] + (view === "live" ? sent[i] : 0);
  for (let r = 0; r < requests; r++) {
    let index: number;
    if (algorithm === "least-connections") {
      index = 0;
      for (let i = 1; i < n; i++) if (seen(i) < seen(index)) index = i;
    } else if (algorithm === "random") {
      index = Math.floor(rng.next() * n);
    } else {
      const a = Math.floor(rng.next() * n);
      const b = (a + 1 + Math.floor(rng.next() * (n - 1))) % n;
      index = seen(b) < seen(a) ? b : a;
    }
    sent[index]++;
  }
  return sent;
}

// ── Long-lived connections ────────────────────────────────────────────────────

/**
 * Request rate each backend ends up with when `connectionRates` (requests/s per connection) are
 * balanced per connection (round robin over connections, which then stay put) or per request.
 */
export function connectionLoads(connectionRates: number[], backends: number, mode: "per-connection" | "per-request"): number[] {
  if (mode === "per-request") {
    const total = connectionRates.reduce((a, b) => a + b, 0);
    return Array<number>(backends).fill(total / backends);
  }
  const loads = Array<number>(backends).fill(0);
  connectionRates.forEach((rate, i) => (loads[i % backends] += rate));
  return loads;
}
