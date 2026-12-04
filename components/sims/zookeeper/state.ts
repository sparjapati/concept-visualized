import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { zkFrames, type Run, type ZkFrame } from "@/lib/sim/zookeeper";

const cache = new Map<Run, ZkFrame[]>();

/** Every frame of one run, computed once. */
export function runFrames(run: Run): ZkFrame[] {
  let frames = cache.get(run);
  if (!frames) {
    frames = zkFrames(run);
    cache.set(run, frames);
  }
  return frames;
}

export type ElectionState = FramePlayerState<Run>;
export const electionReducer = framePlayerReducer<Run>((r) => runFrames(r).length - 1);
export const initialElectionState = (): ElectionState => initialFramePlayer<Run>("crash");
