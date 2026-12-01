/**
 * Pure decisions for "stop simulations when the reader leaves": given where the reader is now,
 * which sims are running and the resume setting, what to stop, resume or settle. The browser
 * wiring (listeners, the registry of sims) lives in `hooks/use-stop-on-leave.ts`.
 */

/** Whether the tab is hidden (tab switch, minimised) and whether the window has focus (app switch). */
export type Presence = { hidden: boolean; focused: boolean };

/** Whether the reader is away, and the sims that were stopped because they left. */
export type LeaveState = { away: boolean; interrupted: readonly string[] };

export const INITIAL_LEAVE_STATE: LeaveState = { away: false, interrupted: [] };

export type LeaveDecision = {
  state: LeaveState;
  /** Running sims to stop now: the reader has left. */
  stop: string[];
  /** Interrupted sims to restart: the reader is back and asked for resuming. */
  resume: string[];
  /** Interrupted sims that stay stopped: the reader is back, resuming is off. */
  settle: string[];
};

export type PresenceEvent = { type: "visibility"; hidden: boolean } | { type: "blur" } | { type: "focus" };

/**
 * Folds one browser event into the reader's presence. `hasFocus` is `document.hasFocus()` at the
 * time: a tab that becomes visible with focus counts as back without waiting for a `focus` event.
 */
export function nextPresence(prev: Presence, event: PresenceEvent, hasFocus: boolean): Presence {
  switch (event.type) {
    case "visibility":
      return { hidden: event.hidden, focused: prev.focused || (!event.hidden && hasFocus) };
    case "blur":
      return { ...prev, focused: false };
    case "focus":
      return { ...prev, focused: true };
  }
}

/** Away once the tab is hidden or the window has lost focus; back only when both hold again. */
export function isAway(presence: Presence): boolean {
  return presence.hidden || !presence.focused;
}

export function decideOnPresence(
  state: LeaveState,
  presence: Presence,
  ctx: { running: readonly string[]; registered: readonly string[]; resumeOnReturn: boolean },
): LeaveDecision {
  const none = { stop: [], resume: [], settle: [] };
  if (isAway(presence)) {
    // A second leave event (blur, then the tab hides) finds those already stopped; anything
    // that somehow started while away is stopped as well, and remembered with the rest.
    const added = ctx.running.filter((id) => !state.interrupted.includes(id));
    return {
      ...none,
      state: { away: true, interrupted: [...state.interrupted, ...added] },
      stop: [...ctx.running],
    };
  }
  if (!state.away) return { ...none, state };
  const back = state.interrupted.filter((id) => ctx.registered.includes(id));
  return {
    ...none,
    state: INITIAL_LEAVE_STATE,
    resume: ctx.resumeOnReturn ? back : [],
    settle: ctx.resumeOnReturn ? [] : back,
  };
}

/** Drops a sim that unmounted, so a later return doesn't try to restart it. */
export function forgetSim(state: LeaveState, id: string): LeaveState {
  return state.interrupted.includes(id) ? { ...state, interrupted: state.interrupted.filter((x) => x !== id) } : state;
}
