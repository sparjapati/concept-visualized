import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { mqFrames, type Mode, type MqFrame } from "@/lib/sim/message-queue-vs-pubsub";

const cache = new Map<Mode, MqFrame[]>();

/** Every frame of one delivery mode, computed once. */
export function modeFrames(mode: Mode): MqFrame[] {
  let frames = cache.get(mode);
  if (!frames) {
    frames = mqFrames(mode);
    cache.set(mode, frames);
  }
  return frames;
}

export type DeliveryState = FramePlayerState<Mode>;
export const deliveryReducer = framePlayerReducer<Mode>((m) => modeFrames(m).length - 1);
export const initialDeliveryState = (): DeliveryState => initialFramePlayer<Mode>("queue");
