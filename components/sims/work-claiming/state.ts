import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { simulate, type ClaimMode, type ClaimingState } from "@/lib/sim/work-claiming";

const cache = new Map<ClaimMode, ClaimingState[]>();

/** Every tick of one claiming mode, computed once. */
export function claimingFrames(mode: ClaimMode): ClaimingState[] {
  let frames = cache.get(mode);
  if (!frames) {
    frames = simulate(mode);
    cache.set(mode, frames);
  }
  return frames;
}

export type ClaimingSimState = FramePlayerState<ClaimMode>;
export const claimingReducer = framePlayerReducer<ClaimMode>((mode) => claimingFrames(mode).length - 1);
export const initialClaimingState = (): ClaimingSimState => initialFramePlayer<ClaimMode>("for-update");
