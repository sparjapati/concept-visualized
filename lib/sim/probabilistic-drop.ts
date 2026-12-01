/**
 * Probabilistic dropping, as in Uber's control-plane rate limiter: a controller turns global
 * traffic versus capacity into one drop ratio, and every proxy rejects each request
 * independently with that probability.
 */

/** Requests per second over capacity; zero at or under it. */
export function excessRps(incomingRps: number, capacityRps: number): number {
  return Math.max(0, incomingRps - capacityRps);
}

/** The share of requests to drop: excess / incoming (e.g. 200 / 1200 = 16.7%). Zero at or under capacity. */
export function dropRatio(incomingRps: number, capacityRps: number): number {
  if (incomingRps <= 0) return 0;
  return excessRps(incomingRps, capacityRps) / incomingRps;
}

/** A proxy's per-request decision: reject when the random number is below the drop ratio. */
export function shouldReject(random: number, ratio: number): boolean {
  return random < ratio;
}

/** A small seeded PRNG returning numbers in [0, 1), so simulations are repeatable. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Splits a whole number of requests across `parts`, the remainder going to the first ones. */
export function splitEvenly(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const extra = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

/** What an aggregator (per zone) or the controller (across zones) does with reported rates. */
export function sumRates(rates: number[]): number {
  return rates.reduce((sum, r) => sum + r, 0);
}

export type ProxySecond = { incoming: number; dropped: number };

export type SecondResult = {
  ratio: number;
  perProxy: ProxySecond[];
  allowed: number;
  dropped: number;
};

/**
 * One second of traffic spread evenly over `proxies`, each applying the same global drop ratio
 * to its own requests with its own random numbers: no counters or messages shared between them.
 */
export function simulateSecond(cfg: {
  incomingRps: number;
  capacityRps: number;
  proxies: number;
  seed: number;
}): SecondResult {
  const ratio = dropRatio(cfg.incomingRps, cfg.capacityRps);
  const perProxy = splitEvenly(cfg.incomingRps, cfg.proxies).map((incoming, i) => {
    const random = mulberry32(cfg.seed * 7919 + i);
    let dropped = 0;
    for (let r = 0; r < incoming; r++) if (shouldReject(random(), ratio)) dropped++;
    return { incoming, dropped };
  });
  const dropped = sumRates(perProxy.map((p) => p.dropped));
  return { ratio, perProxy, allowed: cfg.incomingRps - dropped, dropped };
}

export type ControlSecond = {
  second: number;
  incoming: number;
  /** The drop ratio the proxies apply during this second. */
  ratio: number;
  /** Expected requests let through: incoming × (1 − ratio). */
  admitted: number;
  overCapacity: number;
  /** Whether the controller computes a new policy at the end of this second. */
  controllerUp: boolean;
};

/**
 * The control loop, one reporting interval (about a second) at a time: proxies apply the
 * policy in force, and at the end of the second the controller, if it's up, computes the next
 * policy from that second's traffic. If it's down, proxies keep using the last policy.
 */
export function simulateControlLoop(cfg: {
  traffic: number[];
  capacity: number;
  initialRatio?: number;
  controllerUp?: boolean[];
}): ControlSecond[] {
  let ratio = cfg.initialRatio ?? 0;
  return cfg.traffic.map((incoming, second) => {
    const controllerUp = cfg.controllerUp?.[second] ?? true;
    const admitted = incoming * (1 - ratio);
    const result = {
      second,
      incoming,
      ratio,
      admitted,
      overCapacity: Math.max(0, admitted - cfg.capacity),
      controllerUp,
    };
    if (controllerUp) ratio = dropRatio(incoming, cfg.capacity);
    return result;
  });
}
