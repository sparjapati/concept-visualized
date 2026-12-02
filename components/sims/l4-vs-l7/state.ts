import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { scenarioFrames, type Frame, type Layer, type Scenario } from "@/lib/sim/l4-vs-l7";

/** One run: a scenario through one kind of balancer. */
export type L47Variant = { layer: Layer; scenario: Scenario };

const cache = new Map<string, Frame[]>();

/** Every frame of a run, computed once. */
export function l47Frames({ layer, scenario }: L47Variant): Frame[] {
  const key = `${layer}/${scenario}`;
  let frames = cache.get(key);
  if (!frames) {
    frames = scenarioFrames(layer, scenario);
    cache.set(key, frames);
  }
  return frames;
}

export type L47SimState = FramePlayerState<L47Variant>;
export const l47Reducer = framePlayerReducer<L47Variant>((v) => l47Frames(v).length - 1);
export const initialL47State = (): L47SimState => initialFramePlayer<L47Variant>({ layer: "l4", scenario: "path-routing" });
