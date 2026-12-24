import {
  DEFAULT_QUORUM_CONFIG,
  FAULTS,
  batchStats,
  findSeed,
  runQuorum,
  type BatchStats,
  type Fault,
  type QuorumConfig,
  type QuorumRun,
} from "@/lib/sim/consistency-and-quorums";

/** Simulated milliseconds per millisecond of the sim clock: a ~250 ms run plays in under 2 s. */
export const SIM_RATE = 0.15;
/** The longest step one tick may advance, so a frame after a long pause doesn't jump. */
export const MAX_TICK_MS = 100;
/** How many random runs the stale-read counter covers. */
export const BATCH_RUNS = 1000;

/** What a "show me" button wants the single animated run to demonstrate. */
export type Want = "stale" | "fresh" | "failed-write-seen" | "repair" | "any";

export type QuorumState = {
  config: QuorumConfig;
  seed: number;
  run: QuorumRun;
  now: number;
  running: boolean;
  stats: BatchStats;
};

export type QuorumAction =
  | { type: "tick"; dtMs: number }
  | { type: "set"; patch: Partial<QuorumConfig> }
  | { type: "cycleFault"; replica: number }
  /** A fresh write and read with the next seed, played from the start. */
  | { type: "go" }
  | { type: "replay" }
  /** Carry on from where it stopped (after leaving the tab, with the resume setting on). */
  | { type: "play" }
  | { type: "stop" }
  /** Jump to the end of the current run. */
  | { type: "settle" }
  /** Apply a preset and play the first run that shows what the paragraph describes. */
  | { type: "demo"; patch: Partial<QuorumConfig>; want?: Want };

function build(config: QuorumConfig, seed: number, running: boolean, stats?: BatchStats): QuorumState {
  return { config, seed, run: runQuorum(config, seed), now: 0, running, stats: stats ?? batchStats(config, BATCH_RUNS) };
}

/** Keeps W and R within 1..N after N changes. */
function clamp(config: QuorumConfig): QuorumConfig {
  return { ...config, w: Math.min(config.w, config.n), r: Math.min(config.r, config.n) };
}

const matches = (want: Want) => (run: QuorumRun) =>
  want === "any" ? true : want === "repair" ? run.repaired.length > 0 : run.outcome === want;

export const initialQuorumState = (): QuorumState => build(DEFAULT_QUORUM_CONFIG, 1, false);

export function quorumReducer(state: QuorumState, action: QuorumAction): QuorumState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const now = Math.min(state.run.endAt, state.now + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS) * SIM_RATE);
      return { ...state, now, running: now < state.run.endAt };
    }
    case "set":
      // New settings are a new experiment: the same seed, shown at rest until the reader runs it.
      return build(clamp({ ...state.config, ...action.patch }), state.seed, false);
    case "cycleFault": {
      const faults: Fault[] = [...state.config.faults];
      faults[action.replica] = FAULTS[(FAULTS.indexOf(faults[action.replica]) + 1) % FAULTS.length];
      return build({ ...state.config, faults }, state.seed, false);
    }
    case "go":
      return build(state.config, state.seed + 1, true, state.stats);
    case "replay":
      return { ...state, now: 0, running: true };
    case "play":
      return { ...state, running: state.now < state.run.endAt };
    case "stop":
      return { ...state, running: false };
    case "settle":
      return { ...state, now: state.run.endAt, running: false };
    case "demo": {
      const config = clamp({ ...DEFAULT_QUORUM_CONFIG, ...action.patch });
      const seed = findSeed(config, matches(action.want ?? "any"), 1) ?? 1;
      return build(config, seed, true);
    }
  }
}
