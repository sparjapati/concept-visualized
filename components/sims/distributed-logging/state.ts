import { RUN_S, type PipelineConfig } from "@/lib/sim/distributed-logging";

/** The pipeline settings plus the replay cursor (null = the whole run is shown). */
export type PipelineState = PipelineConfig & { cursor: number | null; playing: boolean };

export type PipelineAction =
  | { type: "set"; patch: Partial<PipelineConfig> }
  | { type: "play" }
  | { type: "pause" }
  | { type: "reset" }
  /** Jump to the end of the replay (reduced motion). */
  | { type: "finish" }
  | { type: "tick"; dtMs: number }
  /** A prose "show me": apply settings and replay from the start. */
  | { type: "demo"; patch: Partial<PipelineConfig> };

export const DEFAULT_CONFIG: PipelineConfig = { normalRate: 50_000, burstFactor: 10, partitions: 8, buffer: "memory", policy: "drop-debug" };

/** Simulated seconds per real second at 1× sim speed: the 360 s run replays in 18 s. */
export const REPLAY_RATE = 20;

export const initialPipelineState = (): PipelineState => ({ ...DEFAULT_CONFIG, cursor: null, playing: false });

export function pipelineReducer(state: PipelineState, action: PipelineAction): PipelineState {
  switch (action.type) {
    case "set":
      // A settings change shows the new run in full; Play replays it.
      return { ...state, ...action.patch, cursor: null, playing: false };
    case "play": {
      const atEnd = state.cursor === null || state.cursor >= RUN_S;
      return { ...state, playing: true, cursor: atEnd ? 0 : state.cursor };
    }
    case "pause":
      return { ...state, playing: false };
    case "reset":
      return initialPipelineState();
    case "finish":
      return { ...state, cursor: null, playing: false };
    case "tick": {
      if (!state.playing || state.cursor === null) return state;
      const cursor = state.cursor + (Math.max(action.dtMs, 0) / 1000) * REPLAY_RATE;
      return cursor >= RUN_S ? { ...state, cursor: null, playing: false } : { ...state, cursor };
    }
    case "demo":
      return { ...DEFAULT_CONFIG, ...action.patch, cursor: 0, playing: true };
  }
}
