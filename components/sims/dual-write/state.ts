import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { dwFrames, type DwFrame, type Run } from "@/lib/sim/dual-write";

const cache = new Map<Run, DwFrame[]>();

/** Every frame of one run, computed once. */
export function runFrames(run: Run): DwFrame[] {
  let frames = cache.get(run);
  if (!frames) {
    frames = dwFrames(run);
    cache.set(run, frames);
  }
  return frames;
}

export type DualWriteState = FramePlayerState<Run>;
export const dualWriteReducer = framePlayerReducer<Run>((r) => runFrames(r).length - 1);
export const initialDualWriteState = (): DualWriteState => initialFramePlayer<Run>("publish-first");
