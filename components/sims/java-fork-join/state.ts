import {
  DEFAULT_CONFIG,
  PRESETS,
  advanceView,
  compareModes,
  initialView,
  simulate,
  type Comparison,
  type FjConfig,
  type PresetKey,
  type Run,
  type View,
} from "@/lib/sim/java-fork-join";

/** Real milliseconds one whole run takes to play back, however long it took in simulated time. */
export const PLAY_MS = 7 * 1000;
/** The longest real step one tick may advance, so a frame after a long pause doesn't jump. */
export const MAX_TICK_MS = 100;

export type FjSimState = {
  config: FjConfig;
  run: Run;
  /** The same input run every way, for the comparison bars. */
  compare: Comparison[];
  view: View;
  running: boolean;
};

export type FjAction =
  | { type: "tick"; dtMs: number }
  /** Changes a setting and replays from the start. */
  | { type: "set"; patch: Partial<FjConfig> }
  | { type: "setRunning"; on: boolean }
  | { type: "reset" }
  /** Starts a preset a paragraph describes, and plays it. */
  | { type: "preset"; preset: PresetKey };

function build(config: FjConfig, running: boolean): FjSimState {
  const run = simulate(config);
  return { config, run, compare: compareModes(config), view: initialView(run), running };
}

export const initialFjState = (): FjSimState => build(DEFAULT_CONFIG, false);

/** Simulated ns per real ms of playback. */
export const playRate = (run: Run) => Math.max(run.totalNs, 1) / PLAY_MS;

export function fjReducer(state: FjSimState, action: FjAction): FjSimState {
  switch (action.type) {
    case "tick": {
      if (!state.running) return state;
      const dt = Math.min(Math.max(action.dtMs, 0), MAX_TICK_MS);
      const view = advanceView(state.run, state.view, Math.min(state.run.totalNs, state.view.t + dt * playRate(state.run)));
      return { ...state, view, running: !view.done };
    }
    case "set":
      return build({ ...state.config, ...action.patch }, state.running);
    case "setRunning": {
      // Play after the end starts over.
      if (action.on && state.view.done) return { ...state, view: initialView(state.run), running: true };
      return { ...state, running: action.on };
    }
    case "reset":
      return { ...state, view: initialView(state.run), running: false };
    case "preset":
      return build({ ...DEFAULT_CONFIG, ...PRESETS[action.preset] }, true);
  }
}
