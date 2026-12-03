/**
 * Latency percentiles: nearest-rank percentiles over a sample of request latencies, how the mean
 * hides a tail, why percentiles can't be averaged, how histogram buckets bias a reported p99, how
 * fan-out amplifies the tail, and how coordinated omission hides it in a benchmark.
 * Pure: every function returns plain numbers the page renders.
 */

/** pN by nearest rank: the ceil(N% × count)-th value in sorted order. */
export function percentile(sortedMs: number[], p: number): number {
  if (sortedMs.length === 0) throw new RangeError("no samples");
  return sortedMs[rankOf(p, sortedMs.length) - 1];
}

/** The 1-based rank nearest-rank uses for pN over n samples. */
export function rankOf(p: number, n: number): number {
  // Integer arithmetic: (99.9 / 100) * 1000 is 999.0000000000001 in floating point, which would round up to 1000.
  const thousandths = Math.round(p * 1000); // 99.9 → 99900
  return Math.min(n, Math.max(1, Math.ceil((thousandths * n) / 100_000)));
}

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// ——— The main sample ———

export const FAST_MS = 20;
export const MID_MS = 300;
export const SLOW_MS = 8000;
/** The mid group's share is fixed; the slow tail takes its share from the fast group. */
export const MID_SHARE = 0.18;

export const TAIL_SHARES = [0, 0.005, 0.02, 0.05] as const;
export const SAMPLE_SIZES = [10, 50, 100, 1000, 10000] as const;
export const REPORTED = [50, 90, 95, 99, 99.9] as const;

export type Group = { ms: number; count: number };

/** The note's workload scaled to n requests: fast, mid and slow groups, rounded to whole requests. */
export function workload(n: number, tailShare: number): Group[] {
  const slow = Math.round(n * tailShare);
  const mid = Math.round(n * MID_SHARE);
  return [
    { ms: FAST_MS, count: n - mid - slow },
    { ms: MID_MS, count: mid },
    { ms: SLOW_MS, count: slow },
  ];
}

export function expand(groups: Group[]): number[] {
  return groups.flatMap((g) => Array<number>(g.count).fill(g.ms)).sort((a, b) => a - b);
}

export type Summary = {
  n: number;
  mean: number;
  max: number;
  percentiles: { p: number; rank: number; ms: number }[];
  /** No request took within 10% of the mean: it describes nobody. */
  meanDescribesNobody: boolean;
};

export function summarise(sorted: number[]): Summary {
  const m = mean(sorted);
  return {
    n: sorted.length,
    mean: m,
    max: sorted[sorted.length - 1],
    percentiles: REPORTED.map((p) => ({ p, rank: rankOf(p, sorted.length), ms: percentile(sorted, p) })),
    meanDescribesNobody: !sorted.some((x) => Math.abs(x - m) <= m * 0.1),
  };
}

// ——— Averaging percentiles ———

export type Server = { name: string; groups: Group[] };

/** Server A: a million requests with p99 = 100 ms. Server B: ten requests with p99 = 900 ms. */
export const SERVERS: Server[] = [
  { name: "Server A", groups: [{ ms: 40, count: 989_900 }, { ms: 100, count: 10_100 }] },
  { name: "Server B", groups: [{ ms: 200, count: 9 }, { ms: 900, count: 1 }] },
];

/** Nearest-rank percentile straight from (value, count) groups, without expanding them. */
export function groupPercentile(groups: Group[], p: number): number {
  const sorted = [...groups].sort((a, b) => a.ms - b.ms);
  const n = sorted.reduce((s, g) => s + g.count, 0);
  let rank = rankOf(p, n);
  for (const g of sorted) {
    if (rank <= g.count) return g.ms;
    rank -= g.count;
  }
  return sorted[sorted.length - 1].ms;
}

export function averagingReport() {
  const perServer = SERVERS.map((s) => ({ name: s.name, requests: s.groups.reduce((n, g) => n + g.count, 0), p99: groupPercentile(s.groups, 99) }));
  return {
    perServer,
    averaged: mean(perServer.map((s) => s.p99)),
    merged: groupPercentile(SERVERS.flatMap((s) => s.groups), 99),
  };
}

// ——— Histogram buckets ———

/** Prometheus-style histogram_quantile: find the bucket holding the rank, interpolate linearly inside it. */
export function histogramQuantile(edges: number[], samples: number[], q: number): number {
  const counts = edges.map((le) => samples.filter((x) => x <= le).length); // cumulative, like `le` buckets
  const total = samples.length;
  const target = q * total;
  for (let i = 0; i < edges.length; i++) {
    if (counts[i] >= target) {
      const lower = i === 0 ? 0 : edges[i - 1];
      const below = i === 0 ? 0 : counts[i - 1];
      const inBucket = counts[i] - below;
      return lower + ((edges[i] - lower) * (target - below)) / inBucket;
    }
  }
  return edges[edges.length - 1];
}

export const SLO_MS = 200;

/** 1000 latencies: 700 fast, 295 between 100 and 190 ms, 5 over the SLO. The true p99 is under 200 ms. */
export function bucketSample(): number[] {
  const spread = (count: number, from: number, to: number) =>
    Array.from({ length: count }, (_, i) => Math.round(from + ((to - from) * i) / (count - 1)));
  return [...spread(700, 20, 100), ...spread(295, 101, 190), ...spread(5, 210, 245)].sort((a, b) => a - b);
}

export const BUCKET_LAYOUTS = {
  coarse: [50, 100, 250, 500, 1000],
  "slo-edge": [50, 100, 200, 250, 500, 1000],
} as const;
export type BucketLayout = keyof typeof BUCKET_LAYOUTS;

// ——— Fan-out ———

/** Share of user requests that meet at least one slow call, when each makes `calls` calls slow with probability `slow`. */
export function fanOutSlowShare(calls: number, slow: number): number {
  return 1 - (1 - slow) ** calls;
}

// ——— Coordinated omission ———

export const CO_RUN_MS = 10_000;
export const CO_INTERVAL_MS = 10;
export const CO_SERVICE_MS = 1;
export const CO_STALL_AT_MS = 5_000;
export const CO_STALL_MS = 1_000;

/**
 * A load generator meant to send one request every 10 ms for 10 s, against a server that answers
 * in 1 ms but stalls for 1 s once. Closed-loop: the generator waits for each answer before sending
 * the next, so it sends nothing during the stall. Corrected: latency is measured from when each
 * request should have been sent.
 */
export function coordinatedOmission(corrected: boolean): number[] {
  const latencies: number[] = [];
  const stallEnds = CO_STALL_AT_MS + CO_STALL_MS;
  for (let intended = 0; intended < CO_RUN_MS; intended += CO_INTERVAL_MS) {
    const inStall = intended >= CO_STALL_AT_MS && intended < stallEnds;
    if (!inStall) {
      latencies.push(CO_SERVICE_MS);
      continue;
    }
    if (intended === CO_STALL_AT_MS) {
      latencies.push(CO_STALL_MS + CO_SERVICE_MS); // the one request caught by the stall
    } else if (corrected) {
      latencies.push(stallEnds - intended + CO_SERVICE_MS); // should have gone out; waited for the stall to end
    }
    // closed-loop: these requests were never sent, so never measured
  }
  return latencies.sort((a, b) => a - b);
}
