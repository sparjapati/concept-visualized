"use client";

import { useState, type RefObject } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";

export type StepPlayerState = {
  /** 0 = nothing shown yet, `total` = every step shown. */
  step: number;
  total: number;
  playing: boolean;
  setStep: (step: number) => void;
  togglePlaying: () => void;
};

/**
 * State for a sequenced explanation: a step index in [0, total] plus auto-play that advances
 * one step every `intervalMs`, driven by `useSimClock` (so it pauses while off-screen). Leaving the
 * tab or app stops auto-play (`useStopOnLeave`): the button shows Play again.
 * Starts on `initialStep` (default: everything shown), and starts over (stopped, on
 * `initialStep`) whenever `sequence` changes, e.g. when the reader picks a different input.
 */
export function useStepPlayer(
  total: number,
  opts: { sequence?: string; intervalMs?: number; initialStep?: number; target: RefObject<Element | null> },
): StepPlayerState {
  const { sequence = "", intervalMs = 900, initialStep = total, target } = opts;
  const [step, setStepRaw] = useState(initialStep);
  const [playing, setPlaying] = useState(false);
  const [lastAdvance, setLastAdvance] = useState<number | null>(null);
  const [currentSequence, setCurrentSequence] = useState(sequence);

  // A new sequence restarts the player; adjusting state during render avoids a stale frame.
  if (sequence !== currentSequence) {
    setCurrentSequence(sequence);
    setStepRaw(initialStep);
    setPlaying(false);
  }
  const clamped = Math.min(Math.max(step, 0), total);

  useSimClock(
    (now) => {
      if (lastAdvance === null) {
        setLastAdvance(now);
        return;
      }
      if (now - lastAdvance < intervalMs) return;
      setLastAdvance(now);
      if (clamped + 1 >= total) setPlaying(false);
      setStepRaw(Math.min(clamped + 1, total));
    },
    { running: playing, target },
  );

  useStopOnLeave({
    running: playing,
    stop: () => setPlaying(false),
    resume: () => {
      setLastAdvance(null);
      setPlaying(true);
    },
  });

  return {
    step: clamped,
    total,
    playing,
    setStep: (next) => {
      setPlaying(false);
      setStepRaw(Math.min(Math.max(next, 0), total));
    },
    togglePlaying: () => {
      if (playing) {
        setPlaying(false);
        return;
      }
      if (clamped >= total) setStepRaw(0);
      setLastAdvance(null);
      setPlaying(true);
    },
  };
}

/** Reset / previous / play-pause / next controls plus a "step n of N" readout for `useStepPlayer`. */
export function StepPlayer({ player, label = "Step" }: { player: StepPlayerState; label?: string }) {
  const { step, total, playing, setStep, togglePlaying } = player;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button variant="ghost" size="icon-sm" aria-label="Back to the start" onClick={() => setStep(0)} disabled={step === 0}>
        <RotateCcw />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Previous step" onClick={() => setStep(step - 1)} disabled={step === 0}>
        <SkipBack />
      </Button>
      <Button variant="outline" size="sm" onClick={togglePlaying} aria-pressed={playing}>
        {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        {playing ? "Pause" : "Play"}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Next step" onClick={() => setStep(step + 1)} disabled={step === total}>
        <SkipForward />
      </Button>
      <span className="ml-1 font-mono text-xs text-muted-foreground tabular-nums" aria-live="polite">
        {label} {step} of {total}
      </span>
    </div>
  );
}
