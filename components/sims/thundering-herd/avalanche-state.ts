import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { runColdCache, type ColdFix, type ColdRun, type ColdScenario } from "@/lib/sim/thundering-herd";

/** One scenario under one fix: what the stampede-vs-avalanche sim steps through. */
export type ColdVariant = { scenario: ColdScenario; fix: ColdFix };

const cache = new Map<string, ColdRun>();

/** One combination's whole run, computed once. */
export function coldRun({ scenario, fix }: ColdVariant): ColdRun {
  const id = `${scenario}|${fix}`;
  let run = cache.get(id);
  if (!run) {
    run = runColdCache(scenario, fix);
    cache.set(id, run);
  }
  return run;
}

/** Step n shows the first n buckets; the last step shows them all. */
export type AvalancheSimState = FramePlayerState<ColdVariant>;
export const avalancheReducer = framePlayerReducer<ColdVariant>((v) => coldRun(v).buckets.length);
export const initialAvalancheState = (): AvalancheSimState => initialFramePlayer<ColdVariant>({ scenario: "stampede", fix: "none" });
