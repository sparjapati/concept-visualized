import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { runScenario, type Scenario, type ScenarioResult } from "@/lib/sim/http-headers";

const cache = new Map<Scenario, ScenarioResult>();

/** One scenario’s nodes and steps, computed once. */
export function scenarioOf(s: Scenario): ScenarioResult {
  let r = cache.get(s);
  if (!r) {
    r = runScenario(s);
    cache.set(s, r);
  }
  return r;
}

export type HeadersState = FramePlayerState<Scenario>;
export const headersReducer = framePlayerReducer<Scenario>((s) => scenarioOf(s).steps.length - 1);
export const initialHeadersState = (): HeadersState => initialFramePlayer<Scenario>("cache");
