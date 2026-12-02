import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { outboxScenario, type OutboxScenario, type PipelineFrame } from "@/lib/sim/outbox-inbox";

const cache = new Map<OutboxScenario, PipelineFrame[]>();

/** Every frame of one outbox → inbox scenario, computed once. */
export function outboxFrames(scenario: OutboxScenario): PipelineFrame[] {
  let frames = cache.get(scenario);
  if (!frames) {
    frames = outboxScenario(scenario);
    cache.set(scenario, frames);
  }
  return frames;
}

export type OutboxSimState = FramePlayerState<OutboxScenario>;
export const outboxReducer = framePlayerReducer<OutboxScenario>((s) => outboxFrames(s).length - 1);
export const initialOutboxState = (): OutboxSimState => initialFramePlayer<OutboxScenario>("happy");
