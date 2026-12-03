import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { raceFrames, type Race, type RaceFrame } from "@/lib/sim/redis-single-threaded";

const cache = new Map<Race, RaceFrame[]>();

/** Every frame of one run, computed once. */
export function raceRunFrames(race: Race): RaceFrame[] {
  let frames = cache.get(race);
  if (!frames) {
    frames = raceFrames(race);
    cache.set(race, frames);
  }
  return frames;
}

export type RaceSimState = FramePlayerState<Race>;
export const raceReducer = framePlayerReducer<Race>((r) => raceRunFrames(r).length - 1);
export const initialRaceState = (): RaceSimState => initialFramePlayer<Race>("get-set");
