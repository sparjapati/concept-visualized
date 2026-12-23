import { DEFAULT_CONFIG, PRESETS, type CfConfig, type PresetKey } from "@/lib/sim/java-completable-future";

/** Real milliseconds a replay of the timeline takes, whatever its length (before the site speed setting). */
export const REPLAY_MS = 4 * 1000;

/** `playhead` is in simulated ms; Infinity shows the whole computed timeline. */
export type CfSimState = { config: CfConfig; playhead: number; playing: boolean };

export type CfAction =
  | { type: "set"; patch: Partial<CfConfig> }
  | { type: "preset"; preset: PresetKey }
  /** Advances the playhead by `dtMs` of real time across a timeline `axisMs` long. */
  | { type: "tick"; dtMs: number; axisMs: number }
  | { type: "setPlaying"; on: boolean }
  | { type: "replay" }
  /** Jumps to the end state (reduced motion, or a one-shot replay settled on return). */
  | { type: "showAll" };

export const initialCfState = (): CfSimState => ({ config: DEFAULT_CONFIG, playhead: Infinity, playing: false });

export function cfReducer(state: CfSimState, action: CfAction): CfSimState {
  switch (action.type) {
    case "set":
      return { config: { ...state.config, ...action.patch }, playhead: 0, playing: true };
    case "preset":
      return { config: PRESETS[action.preset], playhead: 0, playing: true };
    case "tick": {
      if (!state.playing) return state;
      const next = Math.min(state.playhead, action.axisMs) + (Math.max(0, action.dtMs) * action.axisMs) / REPLAY_MS;
      return next >= action.axisMs ? { ...state, playhead: Infinity, playing: false } : { ...state, playhead: next };
    }
    case "setPlaying":
      return { ...state, playing: action.on, playhead: action.on && state.playhead === Infinity ? 0 : state.playhead };
    case "replay":
      return { ...state, playhead: 0, playing: true };
    case "showAll":
      return { ...state, playhead: Infinity, playing: false };
  }
}
