import { framePlayerReducer, initialFramePlayer, type FramePlayerAction, type FramePlayerState } from "@/components/viz/frame-player";
import type { NtpParams } from "@/lib/sim/clock-sync";

/** What the reader sets: the client's true offset, each direction's delay, its drift and the poll interval. */
export type ClockVariant = {
  offsetMs: number;
  outMs: number;
  backMs: number;
  driftPpm: number;
  pollSeconds: number;
};

/** Slider stops (illustrative values; presets must use values from these lists). */
export const OFFSET_OPTIONS = [-300, -200, -150, -100, -60, -40, -20, -10, 0, 10, 20, 40, 60, 100, 150, 200, 300] as const;
export const DELAY_OPTIONS = [1, 2, 5, 10, 20, 30, 50, 80, 120, 200] as const;
export const DRIFT_OPTIONS = [-200, -100, -50, -20, -10, 0, 10, 20, 50, 100, 200] as const;
export const POLL_OPTIONS = [16, 64, 256, 1024] as const;

/** Frames: 0 idle, 1 t1 sent, 2 t2 received, 3 t3 replied, 4 t4 received, 5 θ and δ computed. */
export const LAST_FRAME = 5;

/** Reference time at which the request leaves (illustrative). */
export const START_MS = 1000;

export const PRESETS = {
  symmetric: { offsetMs: 40, outMs: 30, backMs: 30, driftPpm: 20, pollSeconds: 64 },
  slowUplink: { offsetMs: 40, outMs: 120, backMs: 20, driftPpm: 20, pollSeconds: 64 },
  slowDownlink: { offsetMs: 40, outMs: 10, backMs: 80, driftPpm: 20, pollSeconds: 64 },
  highDriftVm: { offsetMs: 10, outMs: 10, backMs: 10, driftPpm: 200, pollSeconds: 1024 },
  farOff: { offsetMs: 300, outMs: 20, backMs: 20, driftPpm: 10, pollSeconds: 64 },
} satisfies Record<string, ClockVariant>;

export type PresetName = keyof typeof PRESETS;

export function toParams(v: ClockVariant): NtpParams {
  return { trueOffsetMs: v.offsetMs, outMs: v.outMs, backMs: v.backMs, startMs: START_MS };
}

export type ClockSimState = FramePlayerState<ClockVariant>;

/** A slider change keeps the current frame (the numbers update in place); a preset restarts the exchange. */
export type ClockSimAction = FramePlayerAction<ClockVariant> | { type: "setParams"; variant: ClockVariant };

const frames = framePlayerReducer<ClockVariant>(() => LAST_FRAME);

export function clockReducer(state: ClockSimState, action: ClockSimAction): ClockSimState {
  if (action.type === "setParams") return { ...state, variant: action.variant };
  return frames(state, action);
}

export const initialClockState = (): ClockSimState => ({ ...initialFramePlayer<ClockVariant>(PRESETS.slowUplink), step: LAST_FRAME });
