// Multi-region lab: three regions, four user locations. Routing follows Route 53's latency and
// geolocation rules (with health checks), writes go to one primary or to every region, replication
// is async or sync, and one region can fail. All latencies and rates are illustrative.

export const REGIONS = ["us-east", "eu-west", "ap-south"] as const;
export type Region = (typeof REGIONS)[number];
export type Routing = "latency" | "geo";

/** Illustrative round-trip times between regions, in ms. */
const INTER_RTT: Record<string, number> = {
  "us-east|eu-west": 75,
  "us-east|ap-south": 185,
  "eu-west|ap-south": 115,
};

export function rtt(a: Region, b: Region): number {
  if (a === b) return 0;
  return INTER_RTT[`${a}|${b}`] ?? INTER_RTT[`${b}|${a}`];
}

export type User = {
  id: string;
  name: string;
  /** The geolocation record that matches this user, or null when only the Default record does. */
  geoRecord: { location: string; region: Region } | null;
  /** Illustrative user-to-region round-trip times, in ms. */
  rtt: Record<Region, number>;
  /** Covered by the "EU data stays in the EU" rule. */
  eu: boolean;
};

export const USERS: readonly User[] = [
  { id: "new-york", name: "New York", geoRecord: { location: "North America", region: "us-east" }, rtt: { "us-east": 10, "eu-west": 80, "ap-south": 200 }, eu: false },
  { id: "frankfurt", name: "Frankfurt", geoRecord: { location: "Europe", region: "eu-west" }, rtt: { "us-east": 90, "eu-west": 25, "ap-south": 120 }, eu: true },
  { id: "mumbai", name: "Mumbai", geoRecord: { location: "Asia", region: "ap-south" }, rtt: { "us-east": 190, "eu-west": 120, "ap-south": 10 }, eu: false },
  { id: "sao-paulo", name: "São Paulo", geoRecord: null, rtt: { "us-east": 120, "eu-west": 190, "ap-south": 300 }, eu: false },
];

/** The geolocation Default record, and the single-primary writer's home. */
export const DEFAULT_RECORD: Region = "us-east";
export const PRIMARY: Region = "us-east";
/** Illustrative time to promote a replica to primary. */
export const PROMOTE_S = 60;
/** Illustrative writes per second from each user location. */
export const WRITES_PER_USER = 50;
/** The only region allowed to hold EU data when residency is on. */
export const EU_REGION: Region = "eu-west";

export type Config = {
  routing: Routing;
  writers: "single" | "multi";
  replication: "async" | "sync";
  /** Async replication lag, in seconds. */
  lagS: number;
  residency: boolean;
  failed: Region | "none";
  /** Health check request interval (Route 53: 10 or 30, default 30). */
  intervalS: number;
  /** Consecutive failures before unhealthy (Route 53: 1–10, default 3). */
  threshold: number;
  /** DNS record TTL in seconds. */
  ttlS: number;
};

export const initial: Config = {
  routing: "latency", writers: "single", replication: "async", lagS: 1, residency: false,
  failed: "none", intervalS: 30, threshold: 3, ttlS: 60,
};

const scenarios = {
  healthy: {},
  syncWrites: { replication: "sync" },
  multiWriter: { writers: "multi", failed: "ap-south" },
  latencyFallback: { failed: "ap-south" },
  geoFallback: { routing: "geo", failed: "ap-south" },
  geoNoDefault: { routing: "geo", failed: "us-east" },
  primaryLoss: { failed: "us-east" },
  lagSpike: { failed: "us-east", lagS: 10 },
  slowFailover: { failed: "ap-south", ttlS: 300 },
  residency: { residency: true, routing: "geo", failed: "eu-west" },
} as const satisfies Record<string, Partial<Config>>;
export type Scenario = keyof typeof scenarios;

export function preset(name: Scenario): Config {
  return { ...initial, ...scenarios[name] };
}

export type Action = Partial<Config> | { preset: Scenario };
export function update(s: Config, action: Action): Config {
  return "preset" in action ? preset(action.preset) : { ...s, ...action };
}

/**
 * The region DNS answers with. Latency: lowest RTT among healthy regions (Route 53 backs out to the
 * next-best latency record). Geolocation: the matching location record, else the Default record;
 * when every applicable record is unhealthy Route 53 still answers with the smallest one, which
 * points at a dead region, so the user gets no working answer (null).
 */
export function route(routing: Routing, user: User, healthy: (r: Region) => boolean): Region | null {
  if (routing === "latency") {
    const ranked = [...REGIONS].sort((a, b) => user.rtt[a] - user.rtt[b]);
    return ranked.find(healthy) ?? null;
  }
  const chain = user.geoRecord ? [user.geoRecord.region, DEFAULT_RECORD] : [DEFAULT_RECORD];
  return chain.find(healthy) ?? null;
}

function nearestPeer(region: Region, healthy: (r: Region) => boolean): Region | null {
  const peers = REGIONS.filter((r) => r !== region && healthy(r));
  return peers.sort((a, b) => rtt(region, a) - rtt(region, b))[0] ?? null;
}

export type UserResult = {
  id: string;
  name: string;
  before: Region | null;
  after: Region | null;
  /** Where this user's writes commit after any failover. */
  commit: Region | null;
  status: "ok" | "rerouted" | "down" | "blocked";
  readMs: number | null;
  writeMs: number | null;
  /** Seconds of failed reads; null means until the failed region recovers. */
  outageS: number | null;
  writeOutageS: number | null;
};

export function evaluate(s: Config) {
  const healthy = (r: Region) => r !== s.failed;
  const failed = s.failed === "none" ? null : s.failed;
  const pinned = (u: User) => s.residency && u.eu;
  const detectS = s.intervalS * s.threshold;
  const readOutageS = failed ? detectS + s.ttlS : 0;
  const primaryAfter = s.writers === "multi" ? null : failed === PRIMARY ? nearestPeer(PRIMARY, healthy) : PRIMARY;
  const primaryLost = s.writers === "single" && failed === PRIMARY;

  const users: UserResult[] = USERS.map((u) => {
    const before = route(s.routing, u, () => true);
    const after = route(s.routing, u, healthy);
    const blocked = pinned(u) && after !== EU_REGION;
    const status: UserResult["status"] = after === null ? "down" : blocked ? "blocked" : before === failed ? "rerouted" : "ok";
    if (after === null || blocked) {
      return { id: u.id, name: u.name, before, after, commit: null, status, readMs: null, writeMs: null, outageS: null, writeOutageS: null };
    }
    const commit = pinned(u) ? EU_REGION : s.writers === "multi" ? after : primaryAfter!;
    const peer = nearestPeer(commit, healthy);
    // EU data has no permitted copy outside eu-west, so there is no sync peer for it.
    const syncMs = s.replication === "sync" && !pinned(u) && peer ? rtt(commit, peer) : 0;
    const writeMs = u.rtt[after] + rtt(after, commit) + syncMs;
    const outageS = status === "rerouted" ? readOutageS : 0;
    const writeOutageS = primaryLost && !pinned(u) ? detectS + PROMOTE_S + s.ttlS : outageS;
    return { id: u.id, name: u.name, before, after, commit, status, readMs: u.rtt[after], writeMs, outageS, writeOutageS };
  });

  // Acknowledged writes that never reached a surviving region: the replication-lag window.
  let atRiskWrites = 0;
  if (failed && s.replication === "async") {
    const committedInFailed = USERS.filter((u) => {
      if (pinned(u)) return false; // EU data is stranded in eu-west, not lost to lag.
      return s.writers === "single" ? failed === PRIMARY : route(s.routing, u, () => true) === failed;
    });
    atRiskWrites = committedInFailed.length * WRITES_PER_USER * s.lagS;
  }

  const rejectedWrites = users.reduce((sum, u) => sum + (u.writeOutageS ?? 0) * WRITES_PER_USER, 0);
  const writeOutageS = Math.max(0, ...users.map((u) => u.writeOutageS ?? 0));
  const regions = REGIONS.map((region) => ({
    region,
    down: region === failed,
    role: s.writers === "multi" ? "writer" : region === primaryAfter ? "primary" : "replica",
  }));

  return {
    regions,
    users,
    primaryAfter,
    timing: { detectS, ttlS: failed ? s.ttlS : 0, promoteS: primaryLost ? PROMOTE_S : 0, readOutageS, writeOutageS },
    atRiskWrites,
    rejectedWrites,
    euDataRegions: s.residency ? [EU_REGION] : [...REGIONS],
  };
}

/**
 * Two regions update the same item: us-east at `tUs`, eu-west at `tEu` (seconds). If the second
 * write happens before the first has replicated (within `lagS`), both regions accepted a write
 * without seeing the other and last-writer-wins keeps the later timestamp, silently overwriting the
 * earlier write. Equal timestamps need a system-specific tie-break, so no winner is named.
 */
export function lww(tUs: number, tEu: number, lagS: number) {
  if (tUs === tEu) return { conflict: true, winner: null, overwritten: null };
  const winner: Region = tUs > tEu ? "us-east" : "eu-west";
  const loser: Region = winner === "us-east" ? "eu-west" : "us-east";
  const conflict = Math.abs(tUs - tEu) < lagS;
  return { conflict, winner, overwritten: conflict ? loser : null };
}
