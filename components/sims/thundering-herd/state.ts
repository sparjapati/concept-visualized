import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { runHerd, type HerdRun, type Mitigation } from "@/lib/sim/thundering-herd";

const cache = new Map<Mitigation, HerdRun>();

/** One mitigation's whole run, computed once. */
export function herdRun(m: Mitigation): HerdRun {
  let run = cache.get(m);
  if (!run) {
    run = runHerd(m);
    cache.set(m, run);
  }
  return run;
}

/** Step n shows the first n buckets; the last step shows them all. */
export type HerdSimState = FramePlayerState<Mitigation>;
export const herdReducer = framePlayerReducer<Mitigation>((m) => herdRun(m).buckets.length);
export const initialHerdState = (): HerdSimState => initialFramePlayer<Mitigation>("none");
