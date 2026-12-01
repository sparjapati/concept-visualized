"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { resumeSetting } from "@/lib/resume-setting";
import { INITIAL_LEAVE_STATE, decideOnPresence, forgetSim, type Presence } from "@/lib/stop-on-leave";

export type StopOnLeave = {
  /** Whether the sim is animating right now (playing, streaming, mid-transition). */
  running: boolean;
  /** Puts the sim into its visible stopped state: Play button showing, stream switch off, and so on. */
  stop: () => void;
  /** Restarts it the way it was; called on return only when the resume setting is on. */
  resume: () => void;
  /**
   * Called on return when the setting is off, for a sim with no Play control of its own (e.g. a
   * one-shot transition), so it can jump to its end state instead of staying frozen half-way.
   */
  settle?: () => void;
};

type Entry = { current: StopOnLeave };

const sims = new Map<string, Entry>();
let state = INITIAL_LEAVE_STATE;
let presence: Presence = { hidden: false, focused: true };
let detach: (() => void) | null = null;

function evaluate() {
  const running = [...sims].filter(([, e]) => e.current.running).map(([id]) => id);
  const decision = decideOnPresence(state, presence, {
    running,
    registered: [...sims.keys()],
    resumeOnReturn: resumeSetting.get(),
  });
  state = decision.state;
  decision.stop.forEach((id) => sims.get(id)?.current.stop());
  decision.resume.forEach((id) => sims.get(id)?.current.resume());
  decision.settle.forEach((id) => sims.get(id)?.current.settle?.());
}

function attach() {
  presence = { hidden: document.hidden, focused: true };
  const onVisibility = () => {
    // Coming back to a tab normally also fires `focus`, but don't rely on it when the page has focus.
    presence = { hidden: document.hidden, focused: presence.focused || (!document.hidden && document.hasFocus()) };
    evaluate();
  };
  const onBlur = () => {
    presence = { ...presence, focused: false };
    evaluate();
  };
  const onFocus = () => {
    presence = { ...presence, focused: true };
    evaluate();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onFocus);
    state = INITIAL_LEAVE_STATE;
  };
}

/**
 * Registers an auto-running sim so that leaving the page (switching tab, or switching to another
 * app) stops it: `stop` flips the sim's own play/stream state, so its controls show it stopped and
 * it stays stopped until the reader starts it again. If the reader turned on "Resume simulations
 * when I come back", the sims that were running get `resume` once the tab is visible and focused.
 * Scrolling a sim off-screen is not leaving: `useSimClock` only pauses that frame loop.
 */
export function useStopOnLeave(sim: StopOnLeave): void {
  const id = useId();
  const entry = useRef<StopOnLeave>(sim);

  useLayoutEffect(() => {
    entry.current = sim;
  });

  useEffect(() => {
    sims.set(id, entry);
    detach ??= attach();
    return () => {
      sims.delete(id);
      state = forgetSim(state, id);
      if (sims.size === 0) {
        detach?.();
        detach = null;
      }
    };
  }, [id]);
}
