/**
 * The arithmetic behind clock synchronization: one NTP exchange (RFC 5905's four timestamps),
 * ntpd's step-or-slew decision, a clock drifting between polls, a Berkeley averaging round and
 * Spanner's commit wait. The server is the reference clock; every time here is in milliseconds
 * unless the name says seconds.
 */

/** Time the server holds a request between receiving it (t2) and replying (t3). Illustrative. */
export const SERVER_HOLD_MS = 2;

/** ntpd 4.2.8's default step threshold, 0.128 s (RFC 5905's reference STEPT is 0.125 s): larger offsets are stepped, not slewed. */
export const NTPD_STEP_THRESHOLD_MS = 128;

/** The fastest a Unix kernel slews for ntpd: 0.5 ms per second, i.e. 500 ppm (Linux MAX_TICKADJ, ntp.org docs). */
export const NTPD_MAX_SLEW_PPM = 500;

export type NtpParams = {
  /** How far the client's clock is ahead of the server's (negative = behind). */
  trueOffsetMs: number;
  /** One-way delay client → server. */
  outMs: number;
  /** One-way delay server → client. */
  backMs: number;
  /** True (reference) time at which the client sends its request. */
  startMs: number;
};

export type Stamp = "t1" | "t2" | "t3" | "t4";

export type NtpTimestamps = Record<Stamp, number> & {
  /** The reference time at which each event really happened, for drawing it on one time axis. */
  trueAt: Record<Stamp, number>;
};

/** The four timestamps of one exchange: t1 and t4 read on the client's clock, t2 and t3 on the server's. */
export function ntpTimestamps({ trueOffsetMs, outMs, backMs, startMs }: NtpParams): NtpTimestamps {
  const trueAt = {
    t1: startMs,
    t2: startMs + outMs,
    t3: startMs + outMs + SERVER_HOLD_MS,
    t4: startMs + outMs + SERVER_HOLD_MS + backMs,
  };
  return {
    t1: trueAt.t1 + trueOffsetMs,
    t2: trueAt.t2,
    t3: trueAt.t3,
    t4: trueAt.t4 + trueOffsetMs,
    trueAt,
  };
}

export type NtpEstimate = NtpTimestamps & {
  /** θ = ((t2 − t1) + (t3 − t4)) / 2: what to add to the client's clock. */
  theta: number;
  /** δ = (t4 − t1) − (t3 − t2): the round trip, minus the server's hold time. */
  delta: number;
  /** θ minus the correction that was really needed (−trueOffset); equals (out − back) / 2. */
  error: number;
  /** δ / 2: the most the error can be, however the round trip splits between the two directions. */
  bound: number;
};

/** Runs RFC 5905's on-wire formulas on one exchange and compares the answer with the truth. */
export function ntpEstimate(p: NtpParams): NtpEstimate {
  const ts = ntpTimestamps(p);
  const theta = (ts.t2 - ts.t1 + (ts.t3 - ts.t4)) / 2;
  const delta = ts.t4 - ts.t1 - (ts.t3 - ts.t2);
  return { ...ts, theta, delta, error: theta - -p.trueOffsetMs, bound: delta / 2 };
}

export type Correction = {
  kind: "none" | "slew" | "step";
  /** How long a slew takes at the maximum rate; null for a step. */
  slewSeconds: number | null;
};

/** What ntpd, with its defaults, does with an offset: slew it at up to 500 ppm, or step past 128 ms. */
export function ntpCorrection(thetaMs: number): Correction {
  const size = Math.abs(thetaMs);
  if (size === 0) return { kind: "none", slewSeconds: 0 };
  if (size > NTPD_STEP_THRESHOLD_MS) return { kind: "step", slewSeconds: null };
  // ppm = microseconds per second, so 500 ppm corrects 0.5 ms each second.
  return { kind: "slew", slewSeconds: size / (NTPD_MAX_SLEW_PPM / 1000) };
}

export type DriftOptions = {
  /** How fast the client's oscillator runs, in parts per million (positive = fast). */
  driftPpm: number;
  /** Seconds between syncs. */
  pollSeconds: number;
};

export type DriftPoint = { s: number; ms: number };

/** Offset left after a sync applies θ: the estimate's error, (out − back) / 2. */
function residualMs(p: NtpParams): number {
  return p.trueOffsetMs + ntpEstimate(p).theta;
}

/** ppm × seconds = microseconds; returned in milliseconds. */
function driftMs(driftPpm: number, seconds: number): number {
  return (driftPpm * seconds) / 1000;
}

/**
 * The client's offset over `polls` poll intervals: the true offset before the first sync, the
 * residual error right after each sync, then a straight ramp at the drift rate until the next one.
 * Models offset correction only: real ntpd and chrony also learn the frequency error, which
 * shrinks the ramp after a few polls.
 */
export function driftSeries(p: NtpParams, { driftPpm, pollSeconds, polls = 3 }: DriftOptions & { polls?: number }): DriftPoint[] {
  const r = residualMs(p);
  const points: DriftPoint[] = [{ s: 0, ms: p.trueOffsetMs }];
  for (let i = 0; i < polls; i++) {
    points.push({ s: i * pollSeconds, ms: r });
    points.push({ s: (i + 1) * pollSeconds, ms: r + driftMs(driftPpm, pollSeconds) });
  }
  return points;
}

/** The offset furthest from zero between two syncs (either just after one, or just before the next). */
export function peakOffsetMs(p: NtpParams, { driftPpm, pollSeconds }: DriftOptions): number {
  const r = residualMs(p);
  const end = r + driftMs(driftPpm, pollSeconds);
  return Math.abs(end) >= Math.abs(r) ? end : r;
}

export type BerkeleyRound = {
  /** Whether each clock's offset was close enough to the others to count in the average. */
  included: boolean[];
  average: number;
  /** What each machine (the master is index 0) adds to its clock. */
  adjustments: number[];
};

/**
 * One round of the Berkeley algorithm (Gusella and Zatti): the master has measured each clock's
 * offset from its own, averages those within `thresholdMs` of the median (a simplified stand-in for
 * TEMPO's "nonfaulty clocks": those close to the majority), and tells every machine how much to adjust. Nobody consults a reference clock.
 */
export function berkeleyRound(offsetsMs: number[], thresholdMs: number): BerkeleyRound {
  const sorted = [...offsetsMs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const included = offsetsMs.map((o) => Math.abs(o - median) <= thresholdMs);
  const kept = offsetsMs.filter((_, i) => included[i]);
  const average = kept.reduce((sum, o) => sum + o, 0) / kept.length;
  return { included, average, adjustments: offsetsMs.map((o) => average - o) };
}

/**
 * Spanner's commit wait, measured from the true time 0 at which the leader asks TrueTime: it takes
 * s = TT.now().latest = ε, then waits until TT.now().earliest > s, which is true time 2ε.
 */
export function commitWait(epsilonMs: number): { timestamp: number; waitMs: number } {
  return { timestamp: epsilonMs, waitMs: 2 * epsilonMs };
}
