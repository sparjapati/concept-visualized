import { TICKS_PER_SECOND, runFor, type Fault, type LockStyle } from "@/lib/sim/distributed-locks";

/** Model seconds played per real second at 1× speed. */
export const MODEL_SECONDS_PER_SECOND = 1.5;
/** The most time one frame may add, so a frame after a long pause doesn't jump. */
const MAX_TICK_MS = 250;

export type LockSettings = { style: LockStyle; fault: Fault };

export const DEFAULT_SETTINGS: LockSettings = { style: "ttl", fault: "gc-pause" };

export type LockSimState = {
  settings: LockSettings;
  /** Model ticks elapsed (fractional). */
  tick: number;
  running: boolean;
};

export type LockSimAction =
  | { type: "tick"; dtMs: number }
  | { type: "set"; patch: Partial<LockSettings> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts a fresh run with the settings a paragraph describes, and plays it. */
  | { type: "demo"; patch: Partial<LockSettings> };

export const initialLockSimState = (): LockSimState => ({
  settings: DEFAULT_SETTINGS,
  tick: 0,
  running: false,
});

const endOf = (s: LockSettings) => runFor(s.style, s.fault).end;

export function lockSimReducer(state: LockSimState, action: LockSimAction): LockSimState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const dt = Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS);
      const end = endOf(state.settings);
      const tick = Math.min(state.tick + (dt / 1000) * MODEL_SECONDS_PER_SECOND * TICKS_PER_SECOND, end);
      return { ...state, tick, running: tick < end };
    }
    case "set":
      return { settings: { ...state.settings, ...action.patch }, tick: 0, running: false };
    case "setRunning": {
      if (!action.on) return { ...state, running: false };
      // Play after a finished run starts it again.
      const tick = state.tick >= endOf(state.settings) ? 0 : state.tick;
      return { ...state, tick, running: true };
    }
    case "reset":
      return { ...state, tick: 0, running: false };
    case "demo":
      return { settings: { ...DEFAULT_SETTINGS, ...action.patch }, tick: 0, running: true };
  }
}
