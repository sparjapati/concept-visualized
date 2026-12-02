"use client";

import { useEffect, useRef, type ActionDispatch, type RefObject } from "react";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import type { FramePlayerAction, FramePlayerState } from "./frame-player";
import type { StepPlayerState } from "./step-player";

/**
 * Drives a `framePlayerReducer` store: auto-play advances one step every `intervalMs` via
 * `useSimClock` (paused off-screen), and leaving the tab or app stops it (`useStopOnLeave`), so the
 * button shows Play again. Returns the shape `StepPlayer` renders.
 */
export function useFramePlayer<V>(
  store: {
    state: FramePlayerState<V>;
    dispatch: ActionDispatch<[FramePlayerAction<V>]>;
    simRef: RefObject<HTMLDivElement | null>;
  },
  total: number,
  intervalMs = 1100,
): StepPlayerState {
  const { state, dispatch, simRef } = store;
  const lastAdvance = useRef<number | null>(null);

  // Every start (Play, a show-me, a resume) waits one full interval before its first step.
  useEffect(() => {
    if (!state.playing) lastAdvance.current = null;
  }, [state.playing]);

  useSimClock(
    (now) => {
      if (lastAdvance.current === null) {
        lastAdvance.current = now;
        return;
      }
      if (now - lastAdvance.current < intervalMs) return;
      lastAdvance.current = now;
      dispatch({ type: "advance" });
    },
    { running: state.playing, target: simRef },
  );

  useStopOnLeave({
    running: state.playing,
    stop: () => dispatch({ type: "setPlaying", on: false }),
    resume: () => {
      lastAdvance.current = null;
      dispatch({ type: "setPlaying", on: true });
    },
  });

  return {
    step: Math.min(state.step, total),
    total,
    playing: state.playing,
    setStep: (step) => dispatch({ type: "setStep", step }),
    togglePlaying: () => {
      lastAdvance.current = null;
      dispatch({ type: "togglePlaying" });
    },
  };
}
