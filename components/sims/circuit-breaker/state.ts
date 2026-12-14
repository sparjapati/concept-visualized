import {
  initialSim,
  runSim,
  setBreakerOn,
  setWindowType,
  type DepMode,
  type SimState,
  type WindowType,
} from "@/lib/sim/circuit-breaker";

/**
 * The longest step one tick may advance simulated time, so a frame after a long pause (hidden tab,
 * sim scrolled away) doesn't replay a backlog of calls.
 */
export const MAX_TICK_MS = 100;

export type BreakerSimState = { sim: SimState; running: boolean };

export type BreakerDemo = {
  mode: DepMode;
  breakerOn: boolean;
  window?: WindowType;
  /** Runs this long in `mode` before the reader sees it, then switches to `thenMode`. */
  prerunMs?: number;
  thenMode?: DepMode;
};

export type BreakerAction =
  | { type: "tick"; dtMs: number }
  | { type: "setMode"; mode: DepMode }
  | { type: "setBreaker"; on: boolean }
  | { type: "setWindow"; window: WindowType }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts fresh and sets up what a paragraph describes, then plays. */
  | { type: "demo"; demo: BreakerDemo };

export const initialBreakerSimState = (): BreakerSimState => ({ sim: initialSim(), running: false });

export function breakerReducer(state: BreakerSimState, action: BreakerAction): BreakerSimState {
  const { sim } = state;
  switch (action.type) {
    case "tick":
      return { ...state, sim: runSim(sim, sim.now + Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS)) };
    case "setMode":
      return { ...state, sim: { ...sim, mode: action.mode } };
    case "setBreaker":
      return { ...state, sim: setBreakerOn(sim, action.on) };
    case "setWindow":
      return { ...state, sim: setWindowType(sim, action.window) };
    case "setRunning":
      return { ...state, running: action.on };
    case "reset": {
      const fresh = initialSim(sim.config.slidingWindowType);
      return { running: false, sim: setBreakerOn({ ...fresh, mode: sim.mode }, sim.breakerOn) };
    }
    case "demo": {
      const d = action.demo;
      let next = setBreakerOn({ ...initialSim(d.window ?? "COUNT_BASED"), mode: d.mode }, d.breakerOn);
      if (d.prerunMs) next = runSim(next, d.prerunMs);
      if (d.thenMode) next = { ...next, mode: d.thenMode };
      return { sim: next, running: true };
    }
  }
}
