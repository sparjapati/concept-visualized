import { AXIS_MS, simulate, type ApiConfig, type ApiResult } from "@/lib/sim/api-gateway-and-api-styles";

/** Model milliseconds the playhead moves per sim-clock millisecond: the ~300 ms model plays in about 3 s. */
export const TIME_SCALE = 0.1;
/** The most time one frame may add, so a frame after a long pause doesn't jump. */
const MAX_FRAME_MS = 250;

export const DEFAULT_CONFIG: ApiConfig = { path: "direct", style: "rest", request: "ok" };

export type ApiState = {
  config: ApiConfig;
  result: ApiResult;
  /** Playhead position on the model's timeline, in model ms. */
  t: number;
  running: boolean;
};

export type ApiAction =
  | { type: "tick"; dtMs: number }
  | { type: "set"; patch: Partial<ApiConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Jumps straight to the end of the run (for a reader who leaves mid-animation). */
  | { type: "finish" }
  /** A prose "show me": loads a configuration from the defaults and plays it. */
  | { type: "demo"; patch: Partial<ApiConfig> };

const fresh = (config: ApiConfig, running: boolean): ApiState => ({ config, result: simulate(config), t: 0, running });

/** Opens on the finished direct-REST run, so the first view already shows the whole waterfall. */
export const initialApiState = (): ApiState => {
  const s = fresh(DEFAULT_CONFIG, false);
  return { ...s, t: s.result.totalMs };
};

export function apiReducer(state: ApiState, action: ApiAction): ApiState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const t = state.t + Math.min(Math.max(action.dtMs, 0), MAX_FRAME_MS) * TIME_SCALE;
      const end = state.result.totalMs;
      return t >= end ? { ...state, t: end, running: false } : { ...state, t };
    }
    case "set":
      return fresh({ ...state.config, ...action.patch }, true);
    case "setRunning": {
      if (!action.on) return { ...state, running: false };
      const done = state.t >= state.result.totalMs;
      return { ...state, t: done ? 0 : state.t, running: true };
    }
    case "reset":
      return { ...state, t: 0, running: false };
    case "finish":
      return { ...state, t: state.result.totalMs, running: false };
    case "demo":
      return fresh({ ...DEFAULT_CONFIG, ...action.patch }, true);
  }
}

export { AXIS_MS };
