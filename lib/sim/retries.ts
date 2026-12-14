/**
 * Retries, backoff and jitter: CLIENTS clients each make one call to a server that is down for
 * OUTAGE_SEC, then serves at most CAPACITY_PER_SEC (any extra calls in the same slot are rejected
 * with a 503, as an overloaded server would). Each strategy decides how long a client waits before
 * its next attempt. The backoff formulas are the ones in Marc Brooker's AWS backoff simulator
 * (aws-samples/aws-arch-backoff-simulator); randomness is seeded, so a run is deterministic.
 * Pure: `runRetries(strategy)` returns the whole run as time buckets plus a few sample clients.
 */
import { mulberry32 } from "./probabilistic-drop";

export const STRATEGIES = ["none", "immediate", "fixed", "exponential", "full-jitter", "equal-jitter", "decorrelated"] as const;
export type Strategy = (typeof STRATEGIES)[number];

/** Illustrative numbers, picked so a run fits on one chart. */
export const CLIENTS = 100;
export const OUTAGE_SEC = 4;
export const CAPACITY_PER_SEC = 40;
/** The server works in slots this long: up to CAPACITY_PER_SEC × SLOT_SEC calls succeed per slot. */
export const SLOT_SEC = 0.1;
/** Total attempts per client, the first call included. */
export const MAX_ATTEMPTS = 8;
export const FIXED_SEC = 1;
export const BASE_SEC = 0.5;
export const CAP_SEC = 8;
export const DURATION_SEC = 30;
export const BUCKET_SEC = 0.5;
/** The clients' first calls all land in this window: they were all mid-request when it failed. */
export const START_WINDOW_SEC = 0.3;
const SEED = 7;
const SLOT_CAPACITY = Math.round(CAPACITY_PER_SEC * SLOT_SEC);
const SAMPLE_CLIENTS = 12;

/**
 * Seconds to wait before retry number `retry` (0 = the first retry), or null for no retry.
 * `prevSleep` is the previous wait, which only decorrelated jitter uses (start it at BASE_SEC).
 */
export function backoffDelay(strategy: Strategy, retry: number, prevSleep: number, rand: () => number): number | null {
  const expo = Math.min(CAP_SEC, BASE_SEC * 2 ** retry);
  switch (strategy) {
    case "none":
      return null;
    case "immediate":
      return 0;
    case "fixed":
      return FIXED_SEC;
    case "exponential":
      return expo;
    case "full-jitter":
      return rand() * expo;
    case "equal-jitter":
      return expo / 2 + rand() * (expo / 2);
    case "decorrelated":
      return Math.min(CAP_SEC, BASE_SEC + rand() * (prevSleep * 3 - BASE_SEC));
  }
}

/** Calls arriving in [t, t + BUCKET_SEC): served or rejected, and clients that ran out of attempts. */
export type RetryBucket = { t: number; ok: number; failed: number; gaveUp: number };
export type SampleAttempt = { t: number; ok: boolean };
export type SampleClient = { client: number; attempts: SampleAttempt[] };
export type RetryTotals = {
  calls: number;
  succeeded: number;
  gaveUp: number;
  /** Most calls arriving in one bucket, as a rate per second. */
  peakPerSec: number;
  /** The same, counting only buckets after the server is back. */
  peakAfterRecoveryPerSec: number;
  /** When the last client got its answer, or null if none did. */
  lastSuccessAt: number | null;
};
export type RetryRun = { buckets: RetryBucket[]; totals: RetryTotals; samples: SampleClient[] };

type Client = { next: number; attempts: number; prevSleep: number; done: boolean };

/** A whole run of one strategy, in BUCKET_SEC buckets. */
export function runRetries(strategy: Strategy): RetryRun {
  const rand = mulberry32(SEED);
  const clients: Client[] = Array.from({ length: CLIENTS }, () => ({
    next: rand() * START_WINDOW_SEC,
    attempts: 0,
    prevSleep: BASE_SEC,
    done: false,
  }));
  const buckets: RetryBucket[] = Array.from({ length: Math.round(DURATION_SEC / BUCKET_SEC) }, (_, i) => ({ t: i * BUCKET_SEC, ok: 0, failed: 0, gaveUp: 0 }));
  const sampleIds = Array.from({ length: SAMPLE_CLIENTS }, (_, i) => Math.floor((i * CLIENTS) / SAMPLE_CLIENTS));
  const samples = new Map<number, SampleAttempt[]>(sampleIds.map((id) => [id, []]));
  let calls = 0;
  let succeeded = 0;
  let lastSuccessAt: number | null = null;

  const slots = Math.round(DURATION_SEC / SLOT_SEC);
  for (let k = 0; k < slots; k++) {
    const start = k * SLOT_SEC;
    const end = (k + 1) * SLOT_SEC;
    const arriving = clients
      .map((c, id) => ({ c, id }))
      .filter(({ c }) => !c.done && c.next < end)
      .sort((a, b) => a.c.next - b.c.next);
    let served = 0;
    for (const { c, id } of arriving) {
      const t = c.next;
      const bucket = buckets[Math.floor(t / BUCKET_SEC)];
      const ok = start >= OUTAGE_SEC && served < SLOT_CAPACITY;
      c.attempts++;
      calls++;
      samples.get(id)?.push({ t, ok });
      if (ok) {
        served++;
        succeeded++;
        bucket.ok++;
        c.done = true;
        lastSuccessAt = Math.max(lastSuccessAt ?? 0, end);
        continue;
      }
      bucket.failed++;
      const delay = c.attempts < MAX_ATTEMPTS ? backoffDelay(strategy, c.attempts - 1, c.prevSleep, rand) : null;
      if (delay === null) {
        c.done = true;
        bucket.gaveUp++;
        continue;
      }
      c.prevSleep = delay;
      // The 503 comes back at the end of the slot; the wait starts then.
      c.next = end + delay;
    }
  }

  // A client still waiting when the window closes is counted as having given up.
  buckets[buckets.length - 1].gaveUp += clients.filter((c) => !c.done).length;
  const peak = (bs: RetryBucket[]) => Math.max(...bs.map((b) => b.ok + b.failed)) / BUCKET_SEC;
  return {
    buckets,
    totals: {
      calls,
      succeeded,
      gaveUp: CLIENTS - succeeded,
      peakPerSec: peak(buckets),
      peakAfterRecoveryPerSec: peak(buckets.filter((b) => b.t >= OUTAGE_SEC)),
      lastSuccessAt,
    },
    samples: sampleIds.map((client) => ({ client, attempts: samples.get(client) ?? [] })),
  };
}

/** Calls reaching the bottom service for one top-level request when every layer retries. */
export function amplification(layers: number, attemptsPerLayer: number): number {
  return attemptsPerLayer ** layers;
}

/** Expected calls per request when each call fails with probability p and is retried up to maxAttempts in total. */
export function loadFactor(p: number, maxAttempts: number): number {
  let sum = 0;
  for (let k = 0; k < maxAttempts; k++) sum += p ** k;
  return sum;
}

/** The same, with a per-client retry budget: retries may be at most `ratio` of requests (Google SRE: 10%). */
export function budgetedLoadFactor(p: number, maxAttempts: number, ratio: number): number {
  return 1 + Math.min(loadFactor(p, maxAttempts) - 1, ratio);
}
