/** The java-synchronized sim's store state, shared by the sim and the page's "show me" buttons. */
import { framePlayerReducer, type FramePlayerAction } from "@/components/viz/frame-player";
import { apply, initialSim, scenarioFrames, type ScenarioId, type Sim, type SimAction } from "@/lib/sim/java-synchronized";

export type Variant = ScenarioId | "free";

/** Frames you can step back through; a move made on an earlier frame branches from it. */
export type SyncStore = { variant: Variant; step: number; playing: boolean; frames: Sim[]; actor: number };

export type SyncAction =
  | FramePlayerAction<Variant>
  | { type: "act"; action: SimAction }
  | { type: "setActor"; actor: number }
  | { type: "scenario"; id: ScenarioId; play?: boolean }
  | { type: "reset" };

/** Oldest frames are dropped past this many, so free play can't grow without bound. */
export const MAX_FRAMES = 80;

export const initialSyncStore = (): SyncStore => ({ variant: "free", step: 0, playing: false, frames: [initialSim()], actor: 0 });

export function syncReducer(state: SyncStore, action: SyncAction): SyncStore {
  switch (action.type) {
    case "act": {
      const base = state.frames.slice(0, state.step + 1);
      const frames = [...base, apply(base[base.length - 1], action.action)].slice(-MAX_FRAMES);
      return { ...state, variant: "free", frames, step: frames.length - 1, playing: false };
    }
    case "setActor":
      return { ...state, actor: action.actor };
    case "scenario":
      return { ...state, variant: action.id, frames: scenarioFrames(action.id), step: 0, playing: action.play ?? true };
    case "reset":
      return { ...initialSyncStore(), actor: state.actor };
    case "setVariant":
      if (action.variant === "free") return { ...initialSyncStore(), actor: state.actor };
      return syncReducer(state, { type: "scenario", id: action.variant, play: action.play });
    default: {
      const player = framePlayerReducer<Variant>(() => state.frames.length - 1);
      const next = player({ variant: state.variant, step: state.step, playing: state.playing }, action);
      return { ...state, step: next.step, playing: next.playing };
    }
  }
}
