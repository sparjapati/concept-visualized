import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { patternFrames, type CacheFrame, type Pattern } from "@/lib/sim/caching";

const cache = new Map<Pattern, CacheFrame[]>();

/** Every frame of one pattern's run, computed once. */
export function cachingFrames(pattern: Pattern): CacheFrame[] {
  let frames = cache.get(pattern);
  if (!frames) {
    frames = patternFrames(pattern);
    cache.set(pattern, frames);
  }
  return frames;
}

export type CachingSimState = FramePlayerState<Pattern>;
export const cachingReducer = framePlayerReducer<Pattern>((p) => cachingFrames(p).length - 1);
export const initialCachingState = (): CachingSimState => initialFramePlayer<Pattern>("cache-aside");
