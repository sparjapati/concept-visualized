import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { runRetries, type RetryRun, type Strategy } from "@/lib/sim/retries";

const cache = new Map<Strategy, RetryRun>();

/** One strategy's whole run, computed once. */
export function retryRun(s: Strategy): RetryRun {
  let run = cache.get(s);
  if (!run) {
    run = runRetries(s);
    cache.set(s, run);
  }
  return run;
}

/** Step n shows the first n buckets; the last step shows them all. */
export type RetrySimState = FramePlayerState<Strategy>;
export const retryReducer = framePlayerReducer<Strategy>((s) => retryRun(s).buckets.length);
export const initialRetryState = (): RetrySimState => initialFramePlayer<Strategy>("exponential");
