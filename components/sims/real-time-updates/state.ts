import { RUN_MS, buildTrace, type RtConfig, type Trace } from "@/lib/sim/real-time-updates";

/** Simulated milliseconds per millisecond of the sim clock: the two-minute run plays in 30 s at 1× speed. */
export const SIM_RATE = 4;
/**
 * The longest step one tick may advance simulated time, so a frame after a long pause doesn't
 * jump far ahead.
 */
export const MAX_TICK_MS = 100;

export const DEFAULT_CONFIG: RtConfig = {
  technique: "short-poll",
  pattern: "steady",
  pollIntervalMs: 5 * 1000,
  longPollTimeoutMs: 30 * 1000,
  clients: 1,
};

export type UpdatesState = { config: RtConfig; trace: Trace; now: number; running: boolean };

export type UpdatesAction =
  | { type: "tick"; dtMs: number }
  | { type: "set"; patch: Partial<RtConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts a fresh run with the settings a paragraph describes, and plays it. */
  | { type: "demo"; patch: Partial<RtConfig> };

export const initialUpdatesState = (): UpdatesState => ({ config: DEFAULT_CONFIG, trace: buildTrace(DEFAULT_CONFIG), now: 0, running: false });

export function updatesReducer(state: UpdatesState, action: UpdatesAction): UpdatesState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const now = Math.min(RUN_MS, state.now + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS) * SIM_RATE);
      return { ...state, now, running: now < RUN_MS };
    }
    case "set": {
      // A changed setting is a different run, so it restarts from zero (and keeps playing if it was).
      const config = { ...state.config, ...action.patch };
      return { ...state, config, trace: buildTrace(config), now: 0 };
    }
    case "setRunning":
      // Play after a finished run starts it again.
      return { ...state, running: action.on, now: action.on && state.now >= RUN_MS ? 0 : state.now };
    case "reset":
      return { ...state, now: 0, running: false };
    case "demo": {
      const config = { ...DEFAULT_CONFIG, ...action.patch };
      return { config, trace: buildTrace(config), now: 0, running: true };
    }
  }
}
