import {
  FLEETS,
  TICK_MS,
  createLb,
  stepLb,
  type Algorithm,
  type Fleet,
  type LbConfig,
  type LbState,
  type Mix,
} from "@/lib/sim/load-balancing";

export const ALGORITHM_LABELS: Record<Algorithm, string> = {
  "round-robin": "Round robin",
  "weighted-round-robin": "Weighted RR",
  random: "Random",
  "least-connections": "Least conn",
  "least-time": "Peak EWMA",
  p2c: "P2C",
  "ring-hash": "Ring hash",
};

export const FLEET_LABELS: Record<Fleet, string> = {
  identical: "Identical",
  "big-box": "Big box",
  "slow-node": "Slow node",
  failing: "Failing",
};

export const MIX_LABELS: Record<Mix, string> = {
  uniform: "Uniform",
  "some-slow": "Some slow",
  "hot-client": "Hot client",
};

export const MIN_RATE = 2;
export const MAX_RATE = 14;
export const DEFAULT_RATE = 6;
export const SEED = 7;
/**
 * The most simulated time one frame may advance. A frame after a long pause (hidden tab, sim
 * scrolled away) only moves time this far, so no backlog of arrivals is replayed at once.
 */
export const MAX_FRAME_MS = 250;

export type LbSettings = {
  algorithm: Algorithm;
  fleet: Fleet;
  mix: Mix;
  ratePerSec: number;
  outlierDetection: boolean;
};

export type LbSimState = {
  settings: LbSettings;
  lb: LbState;
  running: boolean;
  /** Frame time not yet spent on a whole TICK_MS step. */
  carryMs: number;
};

export type LbSimAction =
  | { type: "tick"; dtMs: number }
  | { type: "setAlgorithm"; algorithm: Algorithm }
  | { type: "setFleet"; fleet: Fleet }
  | { type: "setMix"; mix: Mix }
  | { type: "setRate"; perSec: number }
  | { type: "setOutlierDetection"; on: boolean }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** From a "show me" button: a fresh run with these settings, started. */
  | { type: "preset"; settings: Partial<LbSettings> };

export const DEFAULT_SETTINGS: LbSettings = {
  algorithm: "round-robin",
  fleet: "identical",
  mix: "uniform",
  ratePerSec: DEFAULT_RATE,
  outlierDetection: false,
};

export function configOf(settings: LbSettings): LbConfig {
  return {
    algorithm: settings.algorithm,
    servers: FLEETS[settings.fleet],
    ratePerSec: settings.ratePerSec,
    mix: settings.mix,
    seed: SEED,
    outlierDetection: settings.outlierDetection,
    slowStartMs: 0,
  };
}

function fresh(settings: LbSettings, running: boolean): LbSimState {
  return { settings, lb: createLb(configOf(settings)), running, carryMs: 0 };
}

export function initialLbSimState(): LbSimState {
  return fresh(DEFAULT_SETTINGS, false);
}

const clampRate = (perSec: number) => Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(perSec)));

/** Changes a setting that keeps the run going (the balancer's config changes in place). */
function adjust(state: LbSimState, change: Partial<LbSettings>): LbSimState {
  const settings = { ...state.settings, ...change };
  return { ...state, settings, lb: { ...state.lb, config: configOf(settings) } };
}

export function lbSimReducer(state: LbSimState, action: LbSimAction): LbSimState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      let carryMs = state.carryMs + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS);
      let lb = state.lb;
      for (; carryMs >= TICK_MS; carryMs -= TICK_MS) lb = stepLb(lb);
      return { ...state, lb, carryMs };
    }
    // Changing what is compared starts a fresh run on the same arrivals, so the numbers compare.
    case "setAlgorithm":
      return fresh({ ...state.settings, algorithm: action.algorithm }, state.running);
    case "setFleet":
      return fresh({ ...state.settings, fleet: action.fleet }, state.running);
    case "setMix":
      return fresh({ ...state.settings, mix: action.mix }, state.running);
    case "setRate":
      return adjust(state, { ratePerSec: clampRate(action.perSec) });
    case "setOutlierDetection":
      return adjust(state, { outlierDetection: action.on });
    case "setRunning":
      return { ...state, running: action.on };
    case "reset":
      return fresh(state.settings, state.running);
    case "preset": {
      const settings = { ...DEFAULT_SETTINGS, ...action.settings };
      return fresh({ ...settings, ratePerSec: clampRate(settings.ratePerSec) }, true);
    }
  }
}
