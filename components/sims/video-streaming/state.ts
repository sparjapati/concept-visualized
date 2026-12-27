import { SESSION_S, type PlaybackConfig } from "@/lib/sim/video-streaming";

/** The player settings plus the replay cursor (null = the whole run is shown). */
export type AbrState = PlaybackConfig & { cursor: number | null; playing: boolean };

export type AbrAction =
  | { type: "set"; patch: Partial<PlaybackConfig> }
  | { type: "play" }
  | { type: "pause" }
  | { type: "reset" }
  /** Jump to the end of the replay (reduced motion, or a return with the resume setting off). */
  | { type: "finish" }
  | { type: "tick"; dtMs: number }
  /** A prose "show me": apply settings and replay from the start. */
  | { type: "demo"; patch: Partial<PlaybackConfig> };

export const DEFAULT_CONFIG: PlaybackConfig = { algo: "throughput", segmentS: 4, trace: "drop", peakKbps: 5_000 };

/** Simulated seconds per real second at 1× sim speed: the 120 s session replays in 15 s. */
export const REPLAY_RATE = 8;

export const initialAbrState = (): AbrState => ({ ...DEFAULT_CONFIG, cursor: null, playing: false });

export function abrReducer(state: AbrState, action: AbrAction): AbrState {
  switch (action.type) {
    case "set":
      // A settings change shows the new run in full; Play replays it.
      return { ...state, ...action.patch, cursor: null, playing: false };
    case "play": {
      const atEnd = state.cursor === null || state.cursor >= SESSION_S;
      return { ...state, playing: true, cursor: atEnd ? 0 : state.cursor };
    }
    case "pause":
      return { ...state, playing: false };
    case "reset":
      return initialAbrState();
    case "finish":
      return { ...state, cursor: null, playing: false };
    case "tick": {
      if (!state.playing || state.cursor === null) return state;
      const cursor = state.cursor + (Math.max(action.dtMs, 0) / 1000) * REPLAY_RATE;
      return cursor >= SESSION_S ? { ...state, cursor: null, playing: false } : { ...state, cursor };
    }
    case "demo":
      return { ...state, ...action.patch, cursor: 0, playing: true };
  }
}
