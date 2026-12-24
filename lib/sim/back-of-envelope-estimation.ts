/**
 * Back-of-the-envelope estimation: from daily active users to QPS, storage, bandwidth, cache size
 * and server count, with a verdict from labelled rule-of-thumb thresholds; plus availability of a
 * chain of components in series and redundant groups in parallel, and Little's law.
 *
 * Sizes are decimal (1 KB = 1,000 bytes), as disk and network vendors quote them; the page
 * explains how far that is from the binary 2^10 = 1,024.
 */

// ---------------------------------------------------------------- time

export const SECONDS_PER_DAY = 24 * 60 * 60;
/** A mean (Julian) year: 365.25 days. Google's SRE book uses 365 days, so its 99.99% is 52.56 min, not 52.6. */
export const DAYS_PER_YEAR = 365.25;
export const SECONDS_PER_YEAR = DAYS_PER_YEAR * SECONDS_PER_DAY;
export const SECONDS_PER_MONTH = SECONDS_PER_YEAR / 12;

// ---------------------------------------------------------------- sizes

export const KB = 1_000;
export const MB = 1_000 * KB;
export const GB = 1_000 * MB;
export const TB = 1_000 * GB;
export const PB = 1_000 * TB;

// ---------------------------------------------------------------- thresholds (rules of thumb, not limits)

/**
 * Illustrative capacities used for the verdict. They depend heavily on hardware, schema, query
 * shape and row size; they are orders of magnitude for an interview, not benchmarks.
 */
export const THRESHOLDS = {
  /** Peak writes per second one well-tuned relational primary can take (simple inserts/updates). */
  primaryWritesPerSec: 5_000,
  /** Peak reads per second one primary serves before you add replicas and a cache. */
  primaryReadsPerSec: 10_000,
  /** Peak reads per second replicas plus a cache tier comfortably absorb before you also shard. */
  replicatedReadsPerSec: 200_000,
  /** Data on one node (one copy) that is still comfortable to back up, restore and index. */
  oneNodeBytes: 5 * TB,
  /** Objects this big go to blob storage, with only a metadata row in the database. */
  blobObjectBytes: 100 * KB,
  /** Metadata row kept in the database for each blob (illustrative). */
  metadataBytes: 1 * KB,
  /** Peak egress above this is worth serving from a CDN (1 Gbit/s = 125 MB/s). */
  cdnEgressBytesPerSec: 125 * MB,
} as const;

/** The hot fraction of a day's reads kept in cache (the 80/20 rule: 20% of items get ~80% of reads). */
export const HOT_FRACTION = 0.2;

// ---------------------------------------------------------------- estimate

export type EstimateInput = {
  dau: number;
  /** Writes (new records, posts, uploads) per active user per day. */
  writesPerUser: number;
  /** Reads per write: the read:write ratio. */
  readsPerWrite: number;
  /** Peak QPS ÷ average QPS. */
  peakFactor: number;
  /** Bytes stored per write and returned per read. */
  objectBytes: number;
  retentionYears: number;
  /** Copies of each byte kept (replicas, or the effective factor of erasure coding). */
  replication: number;
  /** Requests per second one app server handles (an assumption, measure yours). */
  perServerQps: number;
  /** Time one request spends in the server, in seconds (for Little's law). */
  latencySec: number;
};

export type Severity = "ok" | "scale" | "shard";

export type Flag = { key: string; severity: Severity; text: string };

export type Estimate = {
  writesPerDay: number;
  readsPerDay: number;
  avgWriteQps: number;
  avgReadQps: number;
  peakWriteQps: number;
  peakReadQps: number;
  /** True when objects are big enough to live in blob storage. */
  blob: boolean;
  /** Bytes written per day, one copy. */
  storagePerDay: number;
  storagePerYear: number;
  /** All copies over the retention period. */
  storageTotal: number;
  /** Bytes the database holds (one copy) over the retention period: the objects, or only their metadata when they're blobs. */
  dbBytes: number;
  avgIngress: number;
  avgEgress: number;
  peakEgress: number;
  /** Bytes to cache the hot 20% of one day's reads. */
  cacheBytes: number;
  servers: number;
  /** Requests in flight at peak (L = λW). */
  inFlight: number;
  flags: Flag[];
  severity: Severity;
  verdict: string;
};

const RANK: Record<Severity, number> = { ok: 0, scale: 1, shard: 2 };

export function estimate(i: EstimateInput): Estimate {
  const writesPerDay = i.dau * i.writesPerUser;
  const readsPerDay = writesPerDay * i.readsPerWrite;
  const avgWriteQps = writesPerDay / SECONDS_PER_DAY;
  const avgReadQps = readsPerDay / SECONDS_PER_DAY;
  const peakWriteQps = avgWriteQps * i.peakFactor;
  const peakReadQps = avgReadQps * i.peakFactor;
  const storagePerDay = writesPerDay * i.objectBytes;
  const storagePerYear = storagePerDay * DAYS_PER_YEAR;
  const storageTotal = storagePerYear * i.retentionYears * i.replication;
  const blob = i.objectBytes >= THRESHOLDS.blobObjectBytes;
  const dbBytes = writesPerDay * DAYS_PER_YEAR * i.retentionYears * (blob ? THRESHOLDS.metadataBytes : i.objectBytes);
  const avgIngress = avgWriteQps * i.objectBytes;
  const avgEgress = avgReadQps * i.objectBytes;
  const peakEgress = peakReadQps * i.objectBytes;
  const cacheBytes = HOT_FRACTION * readsPerDay * i.objectBytes;
  const peakTotal = peakWriteQps + peakReadQps;
  const servers = Math.max(1, Math.ceil(peakTotal / i.perServerQps));
  const inFlight = littlesLaw(peakTotal, i.latencySec);

  const t = THRESHOLDS;
  const flags: Flag[] = [];
  if (peakWriteQps > t.primaryWritesPerSec) {
    flags.push({ key: "writes", severity: "shard", text: `Writes ${fmtNum(peakWriteQps)}/s at peak > ${fmtNum(t.primaryWritesPerSec)}/s: shard writes` });
  } else {
    flags.push({ key: "writes", severity: "ok", text: `Writes ${fmtNum(peakWriteQps)}/s at peak ≤ ${fmtNum(t.primaryWritesPerSec)}/s: one primary` });
  }
  if (peakReadQps > t.replicatedReadsPerSec) {
    flags.push({ key: "reads", severity: "shard", text: `Reads ${fmtNum(peakReadQps)}/s > ${fmtNum(t.replicatedReadsPerSec)}/s: cache + shard` });
  } else if (peakReadQps > t.primaryReadsPerSec) {
    flags.push({ key: "reads", severity: "scale", text: `Reads ${fmtNum(peakReadQps)}/s > ${fmtNum(t.primaryReadsPerSec)}/s: replicas + cache` });
  } else {
    flags.push({ key: "reads", severity: "ok", text: `Reads ${fmtNum(peakReadQps)}/s ≤ ${fmtNum(t.primaryReadsPerSec)}/s: one primary` });
  }
  const what = blob ? "Metadata" : "Data";
  if (dbBytes > t.oneNodeBytes) {
    flags.push({ key: "data", severity: "shard", text: `${what} ${fmtBytes(dbBytes)}/copy > ${fmtBytes(t.oneNodeBytes)}: shard` });
  } else {
    flags.push({ key: "data", severity: "ok", text: `${what} ${fmtBytes(dbBytes)}/copy ≤ ${fmtBytes(t.oneNodeBytes)}: one node` });
  }
  if (blob) {
    flags.push({ key: "blob", severity: "scale", text: `Objects ${fmtBytes(i.objectBytes)} ≥ ${fmtBytes(t.blobObjectBytes)}: blob store` });
  }
  if (peakEgress > t.cdnEgressBytesPerSec) {
    flags.push({ key: "cdn", severity: "scale", text: `Egress ${fmtGbit(peakEgress)} at peak > 1 Gbit/s: CDN` });
  }

  const severity = flags.reduce<Severity>((worst, f) => (RANK[f.severity] > RANK[worst] ? f.severity : worst), "ok");
  const verdict =
    severity === "shard"
      ? "Needs sharding (or a store that shards for you)"
      : severity === "scale"
        ? "One primary, plus what is flagged below"
        : "Fits a single Postgres primary (plus a standby for failover)";

  return {
    writesPerDay,
    readsPerDay,
    avgWriteQps,
    avgReadQps,
    peakWriteQps,
    peakReadQps,
    blob,
    storagePerDay,
    storagePerYear,
    storageTotal,
    dbBytes,
    avgIngress,
    avgEgress,
    peakEgress,
    cacheBytes,
    servers,
    inFlight,
    flags,
    severity,
    verdict,
  };
}

/** Little's law, L = λW: the average number in the system is the arrival rate times the average time each spends in it. */
export function littlesLaw(arrivalsPerSec: number, secondsInSystem: number): number {
  return arrivalsPerSec * secondsInSystem;
}

// ---------------------------------------------------------------- presets

export type PresetId = "small" | "url" | "photo" | "chat";

/** Illustrative inputs for the page's worked examples; none of them is a real company's figure. */
export const PRESETS: Record<PresetId, { label: string; input: EstimateInput }> = {
  small: {
    label: "Small app",
    input: { dau: 10_000, writesPerUser: 5, readsPerWrite: 20, peakFactor: 3, objectBytes: 1 * KB, retentionYears: 5, replication: 2, perServerQps: 1_000, latencySec: 0.05 },
  },
  url: {
    label: "URL shortener",
    input: { dau: 100_000_000, writesPerUser: 1, readsPerWrite: 10, peakFactor: 2, objectBytes: 500, retentionYears: 10, replication: 3, perServerQps: 5_000, latencySec: 0.01 },
  },
  photo: {
    label: "Photo feed",
    input: { dau: 100_000_000, writesPerUser: 0.2, readsPerWrite: 100, peakFactor: 3, objectBytes: 500 * KB, retentionYears: 5, replication: 3, perServerQps: 1_000, latencySec: 0.1 },
  },
  chat: {
    label: "Chat",
    input: { dau: 50_000_000, writesPerUser: 40, readsPerWrite: 2, peakFactor: 2, objectBytes: 200, retentionYears: 5, replication: 3, perServerQps: 5_000, latencySec: 0.02 },
  },
};

export const DEFAULT_PRESET: PresetId = "url";

/** The discrete values each input's slider steps through (log-ish scales). */
export const STEPS = {
  dau: [1_000, 10_000, 100_000, 1_000_000, 10_000_000, 50_000_000, 100_000_000, 500_000_000, 1_000_000_000],
  writesPerUser: [0.01, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 40, 100],
  readsPerWrite: [0.1, 1, 2, 5, 10, 20, 50, 100, 1_000],
  peakFactor: [1, 1.5, 2, 3, 5, 10],
  objectBytes: [100, 200, 500, 1 * KB, 2 * KB, 10 * KB, 100 * KB, 500 * KB, 1 * MB, 5 * MB, 100 * MB],
  retentionYears: [1, 2, 3, 5, 10, 20],
  replication: [1, 2, 3, 5],
  perServerQps: [100, 500, 1_000, 2_000, 5_000, 10_000, 50_000],
  latencySec: [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1],
} as const satisfies Record<keyof EstimateInput, readonly number[]>;

/** Index of the step closest to `value` (on a log scale), so any preset value lands on a slider position. */
export function nearestStep(steps: readonly number[], value: number): number {
  let best = 0;
  for (let k = 1; k < steps.length; k++) {
    if (Math.abs(Math.log(steps[k] / value)) < Math.abs(Math.log(steps[best] / value))) best = k;
  }
  return best;
}

// ---------------------------------------------------------------- formatting

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** The power of ten nearest to n on a log scale, e.g. 11,574 → 4 and 40,000 → 5 (log10 4.6 rounds up). */
export function nearestPow10(n: number): number {
  return n <= 0 ? 0 : Math.round(Math.log10(n));
}

/** "10⁴" for an exponent. */
export function pow10Label(exp: number): string {
  return `10${String(exp)
    .split("")
    .map((c) => SUP[c])
    .join("")}`;
}

/** n rounded to the nearest power of ten, written as one: 11,574 → "10⁴". */
export function approxPow10(n: number): string {
  return pow10Label(nearestPow10(n));
}

/** n rounded to one significant figure, the way you round in your head: 1,157 → 1,000 and 23,148 → 20,000. */
export function roundSig1(n: number): number {
  if (n <= 0) return 0;
  const e = Math.floor(Math.log10(n) + 1e-12);
  return Math.round(n / 10 ** e) * 10 ** e;
}

/** One significant figure in scientific notation: 5×10⁷, 10⁹; small numbers stay plain (500). */
export function sci(n: number): string {
  const r = roundSig1(n);
  if (r < 10_000) return fmtNum(r);
  const e = Math.floor(Math.log10(r) + 1e-12);
  const m = Math.round(r / 10 ** e);
  return m === 1 ? pow10Label(e) : `${m}×${pow10Label(e)}`;
}

/** A compact count: 950, 1.2k, 12k, 1.2M, 3.5B. */
export function fmtNum(n: number): string {
  const abs = Math.abs(n);
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "k"],
  ];
  for (const [v, s] of units) {
    if (abs >= v) return `${trim(n / v)}${s}`;
  }
  if (abs >= 10 || abs === 0) return String(Math.round(n));
  return trim(n);
}

/** Rounded for reading: whole numbers from 100, one decimal from 1, two decimals below 1. */
function trim(x: number): string {
  if (Math.abs(x) >= 100) return String(Math.round(x));
  if (Math.abs(x) >= 10) return String(Math.round(x * 10) / 10).replace(/\.0$/, "");
  if (Math.abs(x) >= 1) return String(Math.round(x * 10) / 10);
  return String(Math.round(x * 100) / 100);
}

/** Bytes per second as a bit rate: "278 Gbit/s". */
export function fmtGbit(bytesPerSec: number): string {
  const bits = bytesPerSec * 8;
  if (bits >= 1e12) return `${trim(bits / 1e12)} Tbit/s`;
  if (bits >= 1e9) return `${trim(bits / 1e9)} Gbit/s`;
  return `${trim(bits / 1e6)} Mbit/s`;
}

/** Decimal bytes: 500 B, 1.2 KB, 18 TB, 3.7 PB. */
export function fmtBytes(n: number): string {
  const units: [number, string][] = [
    [1e18, "EB"],
    [PB, "PB"],
    [TB, "TB"],
    [GB, "GB"],
    [MB, "MB"],
    [KB, "KB"],
  ];
  for (const [v, s] of units) {
    if (n >= v) return `${trim(n / v)} ${s}`;
  }
  return `${trim(n)} B`;
}

/** Bytes per second, with the bit rate alongside when it is large: "35 GB/s (280 Gbit/s)". */
export function fmtRate(bytesPerSec: number): string {
  const bits = bytesPerSec * 8;
  const b = fmtBytes(bytesPerSec);
  if (bits < 1e6) return `${b}/s`;
  const [v, s] = bits >= 1e12 ? [bits / 1e12, "Tbit/s"] : bits >= 1e9 ? [bits / 1e9, "Gbit/s"] : [bits / 1e6, "Mbit/s"];
  return `${b}/s (${trim(v)} ${s})`;
}

/** A duration in the largest unit that keeps it readable: "8.77 h", "52.6 min", "26.3 s". */
export function fmtDuration(seconds: number): string {
  const day = SECONDS_PER_DAY;
  if (seconds >= day) return `${sig3(seconds / day)} days`;
  if (seconds >= 3600) return `${sig3(seconds / 3600)} h`;
  if (seconds >= 60) return `${sig3(seconds / 60)} min`;
  if (seconds >= 1) return `${sig3(seconds)} s`;
  return `${sig3(seconds * 1000)} ms`;
}

function sig3(x: number): string {
  return String(Number(x.toPrecision(3)));
}

/** "1.2 h/day" style without extra helpers: ms or seconds for the latency inputs. */
export function fmtLatency(sec: number): string {
  return sec >= 1 ? `${trim(sec)} s` : `${trim(sec * 1000)} ms`;
}

// ---------------------------------------------------------------- availability

/** Downtime in seconds a given availability (0–1) allows over a period. */
export function downtimeSeconds(availability: number, periodSeconds: number = SECONDS_PER_YEAR): number {
  return (1 - availability) * periodSeconds;
}

/** Components that must all be up (a request passes through each): availabilities multiply. */
export function seriesAvailability(availabilities: readonly number[]): number {
  return availabilities.reduce((acc, a) => acc * a, 1);
}

/** Redundant copies where any one is enough: the group is down only when all are down, 1 − Π(1 − aᵢ). Assumes independent failures. */
export function parallelAvailability(availabilities: readonly number[]): number {
  return 1 - availabilities.reduce((acc, a) => acc * (1 - a), 1);
}

/**
 * n identical copies with a share β of each copy's failures coming from a common cause that takes
 * all copies down at once (the beta-factor model of common-cause failure, as in IEC 61508-6):
 * unavailability = β·u + ((1 − β)·u)^n, with u = 1 − a. β = 0 is the independent case.
 */
export function redundantAvailability(a: number, n: number, beta: number = 0): number {
  const u = 1 - a;
  if (n <= 1) return a;
  return 1 - (beta * u + ((1 - beta) * u) ** n);
}

/** The number of nines: −log10(1 − A), so 99.9% → 3 and 99.95% → 3.3. */
export function nines(availability: number): number {
  if (availability >= 1) return Infinity;
  return -Math.log10(1 - availability);
}

/** "99.95%", with as many decimals as the value needs (up to 5). */
export function fmtPercent(availability: number): string {
  const p = availability * 100;
  for (let d = 0; d <= 5; d++) {
    const s = p.toFixed(d);
    if (Math.abs(Number(s) - p) < 1e-9 * 100) return `${s}%`;
  }
  return `${p.toFixed(5)}%`;
}

/** Availability truncated (not rounded up) to `digits` decimals of a percent, so 99.9999% never shows as 100%. */
export function fmtPercentFloor(availability: number, digits = 4): string {
  const f = 10 ** digits;
  return `${(Math.floor(availability * 100 * f) / f).toFixed(digits)}%`;
}

export type ChainComponent = { id: number; name: string; availability: number; copies: number };

export type ChainResult = {
  groups: { id: number; availability: number }[];
  availability: number;
  nines: number;
  downtimeYear: number;
  downtimeMonth: number;
};

/** A request path: each component (or redundant group of copies) in series. */
export function chainAvailability(chain: readonly ChainComponent[], beta: number = 0): ChainResult {
  const groups = chain.map((c) => ({ id: c.id, availability: redundantAvailability(c.availability, c.copies, beta) }));
  const availability = seriesAvailability(groups.map((g) => g.availability));
  return {
    groups,
    availability,
    nines: nines(availability),
    downtimeYear: downtimeSeconds(availability, SECONDS_PER_YEAR),
    downtimeMonth: downtimeSeconds(availability, SECONDS_PER_MONTH),
  };
}

export const AVAILABILITY_LEVELS = [0.99, 0.995, 0.999, 0.9995, 0.9999, 0.99999] as const;

export type ChainPresetId = "single" | "stack" | "redundant";

/** Illustrative per-component availabilities; real ones come from your own SLIs or a provider's SLA. */
export const CHAIN_PRESETS: Record<ChainPresetId, { label: string; chain: ChainComponent[] }> = {
  single: {
    label: "One box",
    chain: [
      { id: 1, name: "App", availability: 0.999, copies: 1 },
      { id: 2, name: "Database", availability: 0.999, copies: 1 },
    ],
  },
  stack: {
    label: "Web stack",
    chain: [
      { id: 1, name: "Load balancer", availability: 0.9999, copies: 1 },
      { id: 2, name: "App", availability: 0.999, copies: 1 },
      { id: 3, name: "Cache", availability: 0.999, copies: 1 },
      { id: 4, name: "Database", availability: 0.999, copies: 1 },
    ],
  },
  redundant: {
    label: "Redundant",
    chain: [
      { id: 1, name: "Load balancer", availability: 0.9999, copies: 1 },
      { id: 2, name: "App", availability: 0.999, copies: 3 },
      { id: 3, name: "Cache", availability: 0.999, copies: 2 },
      { id: 4, name: "Database", availability: 0.999, copies: 2 },
    ],
  },
};

export const MAX_CHAIN = 6;
export const MAX_COPIES = 5;
export const BETA_LEVELS = [0, 0.01, 0.1] as const;
