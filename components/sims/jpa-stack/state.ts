import { framePlayerReducer, initialFramePlayer, type FramePlayerState } from "@/components/viz/frame-player";
import { DEFAULT_CONFIG, traceOf, type Config } from "@/lib/sim/jpa-stack";

export type StackSimState = FramePlayerState<Config>;
export const stackReducer = framePlayerReducer<Config>((c) => traceOf(c).frames.length - 1);
export const initialStackState = (): StackSimState => initialFramePlayer<Config>({ ...DEFAULT_CONFIG });
