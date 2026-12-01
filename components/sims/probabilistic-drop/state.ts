import { simulateSecond, type SecondResult } from "@/lib/sim/probabilistic-drop";

export const PROXIES = 10;
export const DEFAULT_INCOMING = 1200;
export const DEFAULT_CAPACITY = 1000;
export const MIN_INCOMING = 200;
export const MAX_INCOMING = 3000;
export const MIN_CAPACITY = 500;
export const MAX_CAPACITY = 2000;
export const RATE_STEP = 100;
/** Seconds simulated by the "run" button. */
export const RUN_SECONDS = 10;

export type DropSimState = {
  incoming: number;
  capacity: number;
  /** Seconds simulated since the rates were last set; the latest one is `last`. */
  seconds: number;
  last: SecondResult;
  totals: { incoming: number; allowed: number; dropped: number };
};

export type DropAction =
  | { type: "setIncoming"; rps: number }
  | { type: "setCapacity"; rps: number }
  | { type: "preset"; incoming: number; capacity: number }
  | { type: "run"; seconds: number }
  | { type: "reset" };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Second `n` (1-based) always uses the same seed, so the sim is repeatable. */
function second(incoming: number, capacity: number, n: number): SecondResult {
  return simulateSecond({ incomingRps: incoming, capacityRps: capacity, proxies: PROXIES, seed: n });
}

/** A fresh run at these rates: one second already simulated. */
function start(incoming: number, capacity: number): DropSimState {
  const last = second(incoming, capacity, 1);
  return { incoming, capacity, seconds: 1, last, totals: { incoming, allowed: last.allowed, dropped: last.dropped } };
}

export function initialDropState(): DropSimState {
  return start(DEFAULT_INCOMING, DEFAULT_CAPACITY);
}

export function dropReducer(state: DropSimState, action: DropAction): DropSimState {
  switch (action.type) {
    case "setIncoming":
      return start(clamp(action.rps, MIN_INCOMING, MAX_INCOMING), state.capacity);
    case "setCapacity":
      return start(state.incoming, clamp(action.rps, MIN_CAPACITY, MAX_CAPACITY));
    case "preset":
      return start(
        clamp(action.incoming, MIN_INCOMING, MAX_INCOMING),
        clamp(action.capacity, MIN_CAPACITY, MAX_CAPACITY),
      );
    case "run": {
      let next = state;
      for (let i = 0; i < action.seconds; i++) {
        const n = next.seconds + 1;
        const last = second(next.incoming, next.capacity, n);
        next = {
          ...next,
          seconds: n,
          last,
          totals: {
            incoming: next.totals.incoming + next.incoming,
            allowed: next.totals.allowed + last.allowed,
            dropped: next.totals.dropped + last.dropped,
          },
        };
      }
      return next;
    }
    case "reset":
      return initialDropState();
  }
}

/** Requests let through per second, averaged over every second simulated so far. */
export function averageAllowed(state: DropSimState): number {
  return state.totals.allowed / state.seconds;
}
