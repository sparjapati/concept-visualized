/**
 * CDN: a pure model of users in four regions requesting objects from one origin, either directly
 * or through a pull CDN (one edge cache per region), optionally with an origin shield (one more
 * cache tier beside the origin that every edge's misses go through).
 *
 * The rules are the real ones: an edge serves a copy while it is fresh (fetched less than the TTL
 * ago), fetches from upstream when it isn't, and stores what comes back. With request collapsing,
 * a request for an object that is already being fetched waits for that fetch instead of sending its
 * own (CloudFront, Cloudflare and Fastly all do this); without it, every miss goes upstream. Behind
 * a shield, an edge's copy expires when the shield's does: the shield's response carries its Age
 * (RFC 9111 §4.2.3), so a copy is not fresh for a whole TTL at each tier. A purge empties every
 * tier at once. The origin slows down as its load approaches capacity, which is what turns a burst
 * of misses into a stampede.
 *
 * Deterministic: requests come from a seeded PRNG, so the same config, seed and actions always give
 * the same run. Every rate, round trip, object count and capacity is illustrative.
 */

export type Setup = "none" | "cdn" | "shield";
export type RegionId = "na" | "eu" | "asia" | "sa";

export type Region = {
  id: RegionId;
  label: string;
  /** Requests per second from this region's users (normal traffic). */
  rps: number;
  /** Round trip from a user to the edge PoP in their region. */
  userEdgeMs: number;
  /** Round trip from a user straight to the origin (no CDN). */
  userOriginMs: number;
  /** Round trip from this region's edge to the origin (and to a shield beside it). */
  edgeOriginMs: number;
};

/** The origin sits in North America. All figures illustrative. */
export const REGIONS: readonly Region[] = [
  { id: "na", label: "N. America", rps: 120, userEdgeMs: 15, userOriginMs: 40, edgeOriginMs: 30 },
  { id: "eu", label: "Europe", rps: 100, userEdgeMs: 15, userOriginMs: 100, edgeOriginMs: 85 },
  { id: "asia", label: "Asia", rps: 80, userEdgeMs: 15, userOriginMs: 220, edgeOriginMs: 200 },
  { id: "sa", label: "S. America", rps: 40, userEdgeMs: 15, userOriginMs: 150, edgeOriginMs: 130 },
];

export const SETUPS: readonly Setup[] = ["none", "cdn", "shield"];
export const TTLS_S = [10, 60, 5 * 60] as const;

export type CdnConfig = {
  setup: Setup;
  /** How long a fetched copy stays fresh at a cache (the response's s-maxage, say). */
  ttlS: number;
  /** Whether simultaneous misses for one object at one cache share a single upstream fetch. */
  collapsing: boolean;
  /** Multiplies every region's traffic by SPIKE_FACTOR (a launch, a viral post, a flood). */
  spike: boolean;
};

/** Distinct objects (pages, images, segments) on the site. */
export const OBJECT_COUNT = 5000;
/** Zipf exponent: object k is requested in proportion to 1 / (k + 1)^s. */
export const ZIPF_S = 1;
export const SPIKE_FACTOR = 5;
/** Time the origin takes to build one response when idle. */
export const ORIGIN_BASE_MS = 100;
/** Requests per second at which the origin saturates. */
export const ORIGIN_CAPACITY_RPS = 1000;
/** The longest the model lets one origin response take (a saturated origin). */
export const ORIGIN_MAX_MS = 2000;
/**
 * The load at which the origin's response time hits ORIGIN_MAX_MS (95% of capacity with these
 * figures): from here on the model calls it overloaded.
 */
export const ORIGIN_OVERLOAD_RPS = ORIGIN_CAPACITY_RPS * (1 - ORIGIN_BASE_MS / ORIGIN_MAX_MS);
/** Round trip between the shield and the origin: same region. */
export const SHIELD_ORIGIN_MS = 2;
/** Seconds of per-second stats kept for windows and the chart. */
export const HISTORY_S = 60;
export const SEED = 20261224;

/** Cumulative Zipf probabilities for objects 0..n-1. */
export function zipfCdf(n: number, s = ZIPF_S): Float64Array {
  const cdf = new Float64Array(n);
  let sum = 0;
  for (let k = 0; k < n; k++) {
    sum += 1 / Math.pow(k + 1, s);
    cdf[k] = sum;
  }
  for (let k = 0; k < n; k++) cdf[k] /= sum;
  return cdf;
}

/** The object a uniform draw u in [0, 1) picks: the first index whose CDF exceeds u. */
export function zipfIndex(cdf: Float64Array, u: number): number {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cdf[mid] > u) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

const CDF = zipfCdf(OBJECT_COUNT);

/**
 * The origin's response time at a given load: M/M/1-style growth, base / (1 - load / capacity),
 * capped once it saturates.
 */
export function originServiceMs(loadRps: number): number {
  const headroom = 1 - loadRps / ORIGIN_CAPACITY_RPS;
  if (headroom <= ORIGIN_BASE_MS / ORIGIN_MAX_MS) return ORIGIN_MAX_MS;
  return Math.round(ORIGIN_BASE_MS / headroom);
}

export function requestsPerSecond(spike: boolean): number {
  return REGIONS.reduce((sum, r) => sum + r.rps * (spike ? SPIKE_FACTOR : 1), 0);
}

/** One cache tier: per object, when the copy arrives (0 = none) and when it stops being fresh. */
export type Tier = { readyAt: Float64Array; expiresAt: Float64Array };

export type SecondStats = {
  /** Start of the second, in sim ms. */
  t: number;
  requests: number;
  /** Served from a fresh copy at the edge. */
  hits: number;
  /** Waited for a fetch already in flight at the edge (CloudFront logs these as hits). */
  collapsed: number;
  /** The edge (or, with no CDN, the user) sent a request upstream. */
  misses: number;
  /** Edge misses the shield answered from its cache or from a fetch it already had in flight. */
  shieldHits: number;
  /** Requests that reached the origin. */
  origin: number;
  /** The origin's response time this second. */
  originMs: number;
  /** Per region (REGIONS order): sum and count of user-seen latency. */
  latencySum: number[];
  latencyCount: number[];
  /** Per region: requests that went upstream from the edge (or, with no CDN, straight to the origin). */
  regionMisses: number[];
};

export type CdnModel = {
  config: CdnConfig;
  nowMs: number;
  seed: number;
  edges: Tier[];
  shield: Tier;
  history: SecondStats[];
  /** Times of purges still inside the history window. */
  purgedAt: number[];
};

const emptyTier = (): Tier => ({ readyAt: new Float64Array(OBJECT_COUNT), expiresAt: new Float64Array(OBJECT_COUNT) });
const copyTier = (t: Tier): Tier => ({ readyAt: t.readyAt.slice(), expiresAt: t.expiresAt.slice() });

export function createModel(config: CdnConfig, seed = SEED): CdnModel {
  return { config, nowMs: 0, seed, edges: REGIONS.map(emptyTier), shield: emptyTier(), history: [], purgedAt: [] };
}

/**
 * Changes settings mid-run. A TTL change applies to the next fetch, as on a real CDN (copies
 * already cached keep the expiry they were stored with); switching the setup starts that tier cold.
 */
export function setConfig(m: CdnModel, patch: Partial<CdnConfig>): CdnModel {
  const config = { ...m.config, ...patch };
  const setupChanged = config.setup !== m.config.setup;
  return {
    ...m,
    config,
    edges: setupChanged ? REGIONS.map(emptyTier) : m.edges,
    shield: setupChanged ? emptyTier() : m.shield,
  };
}

/** Purge everything: every edge and the shield drop every object. */
export function purgeAll(m: CdnModel): CdnModel {
  return { ...m, edges: REGIONS.map(emptyTier), shield: emptyTier(), purgedAt: [...m.purgedAt, m.nowMs] };
}

type Req = { t: number; r: number; obj: number };

/** Advances the model by one simulated second. Pure: the input model is not changed. */
export function stepSecond(m: CdnModel): CdnModel {
  return advance(cloneModel(m));
}

/** Advances the model by `seconds` seconds, copying it once rather than every second. */
export function runSeconds(m: CdnModel, seconds: number): CdnModel {
  const out = cloneModel(m);
  for (let i = 0; i < seconds; i++) advance(out);
  return out;
}

function cloneModel(m: CdnModel): CdnModel {
  return { ...m, edges: m.edges.map(copyTier), shield: copyTier(m.shield), history: [...m.history], purgedAt: [...m.purgedAt] };
}

/** One second of requests, mutating `m` (always a private copy). */
function advance(m: CdnModel): CdnModel {
  const { config } = m;
  const t0 = m.nowMs;
  const ttlMs = config.ttlS * 1000;
  const { edges, shield } = m;

  let seed = m.seed;
  // mulberry32
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  const reqs: Req[] = [];
  REGIONS.forEach((region, r) => {
    const n = region.rps * (config.spike ? SPIKE_FACTOR : 1);
    for (let i = 0; i < n; i++) reqs.push({ t: t0 + rand() * 1000, r, obj: zipfIndex(CDF, rand()) });
  });
  reqs.sort((a, b) => a.t - b.t);

  const prev = m.history[m.history.length - 1];
  const originMs = originServiceMs(prev ? prev.origin : 0);
  const s: SecondStats = {
    t: t0,
    requests: reqs.length,
    hits: 0,
    collapsed: 0,
    misses: 0,
    shieldHits: 0,
    origin: 0,
    originMs,
    latencySum: REGIONS.map(() => 0),
    latencyCount: REGIONS.map(() => 0),
    regionMisses: REGIONS.map(() => 0),
  };

  for (const q of reqs) {
    const region = REGIONS[q.r];
    let latency: number;
    if (config.setup === "none") {
      s.misses++;
      s.regionMisses[q.r]++;
      s.origin++;
      latency = region.userOriginMs + originMs;
    } else {
      const edge = edges[q.r];
      const ready = edge.readyAt[q.obj];
      const pending = q.t < ready;
      if (ready > 0 && !pending && q.t < edge.expiresAt[q.obj]) {
        s.hits++;
        latency = region.userEdgeMs;
      } else if (pending && config.collapsing) {
        s.collapsed++;
        latency = region.userEdgeMs + (ready - q.t);
      } else {
        s.misses++;
        s.regionMisses[q.r]++;
        let upstreamMs: number;
        let expiresAt: number;
        if (config.setup === "shield") {
          const atShield = q.t + region.edgeOriginMs / 2;
          const sReady = shield.readyAt[q.obj];
          const sPending = atShield < sReady;
          if (sReady > 0 && !sPending && atShield < shield.expiresAt[q.obj]) {
            s.shieldHits++;
            upstreamMs = region.edgeOriginMs;
          } else if (sPending && config.collapsing) {
            s.shieldHits++;
            upstreamMs = region.edgeOriginMs + (sReady - atShield);
          } else {
            s.origin++;
            const fetchMs = SHIELD_ORIGIN_MS + originMs;
            if (!sPending) {
              shield.readyAt[q.obj] = atShield + fetchMs;
              shield.expiresAt[q.obj] = atShield + fetchMs + ttlMs;
            }
            upstreamMs = region.edgeOriginMs + fetchMs;
          }
          // The shield's copy carries its Age: the edge's copy goes stale when the shield's does.
          expiresAt = shield.expiresAt[q.obj];
        } else {
          s.origin++;
          upstreamMs = region.edgeOriginMs + originMs;
          expiresAt = q.t + upstreamMs + ttlMs;
        }
        // Keep the earliest fetch in flight; a duplicate (no collapsing) doesn't delay it.
        if (!pending) {
          edge.readyAt[q.obj] = q.t + upstreamMs;
          edge.expiresAt[q.obj] = expiresAt;
        }
        latency = region.userEdgeMs + upstreamMs;
      }
    }
    s.latencySum[q.r] += latency;
    s.latencyCount[q.r]++;
  }

  m.nowMs = t0 + 1000;
  m.seed = seed;
  m.history.push(s);
  if (m.history.length > HISTORY_S) m.history.splice(0, m.history.length - HISTORY_S);
  const oldest = m.history[0].t;
  m.purgedAt = m.purgedAt.filter((p) => p >= oldest);
  return m;
}

export type WindowStats = {
  seconds: number;
  requestRps: number;
  originRps: number;
  /** Share of requests the edge answered without its own upstream fetch (hits + collapsed). */
  hitRatio: number;
  hits: number;
  collapsed: number;
  shieldHits: number;
  /** Per region, mean latency in the window (null before any request). */
  avgLatencyMs: (number | null)[];
  /** Mean over all requests. */
  overallLatencyMs: number | null;
  /** The origin's response time in the latest second. */
  originMs: number;
  /** Any second in the window with the origin saturated (at or over ORIGIN_OVERLOAD_RPS). */
  overloaded: boolean;
};

/** Totals and averages over the last `seconds` seconds of history. */
export function windowStats(m: CdnModel, seconds: number): WindowStats {
  const w = m.history.slice(-seconds);
  const n = Math.max(1, w.length);
  const sum = (f: (s: SecondStats) => number) => w.reduce((a, s) => a + f(s), 0);
  const requests = sum((s) => s.requests);
  const hits = sum((s) => s.hits);
  const collapsed = sum((s) => s.collapsed);
  const latSum = REGIONS.map((_, r) => sum((s) => s.latencySum[r]));
  const latCount = REGIONS.map((_, r) => sum((s) => s.latencyCount[r]));
  const allCount = latCount.reduce((a, b) => a + b, 0);
  return {
    seconds: w.length,
    requestRps: requests / n,
    originRps: sum((s) => s.origin) / n,
    hitRatio: requests === 0 ? 0 : (hits + collapsed) / requests,
    hits,
    collapsed,
    shieldHits: sum((s) => s.shieldHits),
    avgLatencyMs: latSum.map((l, r) => (latCount[r] === 0 ? null : l / latCount[r])),
    overallLatencyMs: allCount === 0 ? null : latSum.reduce((a, b) => a + b, 0) / allCount,
    originMs: w.length ? w[w.length - 1].originMs : ORIGIN_BASE_MS,
    overloaded: w.some((s) => s.origin >= ORIGIN_OVERLOAD_RPS),
  };
}
