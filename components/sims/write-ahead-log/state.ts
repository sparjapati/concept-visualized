import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { walFrames, type WalFrame, type WalRun } from "@/lib/sim/write-ahead-log";

const cache = new Map<WalRun, WalFrame[]>();

/** Every frame of one run, computed once. */
export function walRunFrames(run: WalRun): WalFrame[] {
  let frames = cache.get(run);
  if (!frames) {
    frames = walFrames(run);
    cache.set(run, frames);
  }
  return frames;
}

export type WalSimState = FramePlayerState<WalRun>;
export const walReducer = framePlayerReducer<WalRun>((r) => walRunFrames(r).length - 1);
export const initialWalState = (): WalSimState => initialFramePlayer<WalRun>("wal");
